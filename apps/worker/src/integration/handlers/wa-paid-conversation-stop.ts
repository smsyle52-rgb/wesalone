import { contactInboxService, conversationService } from "@chatbotx.io/business"
import { createMessageRepository } from "@chatbotx.io/database/repositories"
import type { ConversationModel } from "@chatbotx.io/database/types"
import { distributedStore } from "@chatbotx.io/redis"
import { logger } from "../../lib/logger"

/**
 * Wesal: workspaces whose automated flows stop sending in a WhatsApp
 * conversation as soon as Meta bills one of its messages (`pricing.type`
 * `regular`), so a customer who did not come through a Click-to-WhatsApp ad
 * gets one or two welcome messages instead of the whole sequence. The AI
 * agent keeps replying to them. Comma-separated workspace ids in
 * `WA_PAID_STOP_WORKSPACE_IDS`, read on each call so `app.env` switches a
 * workspace on without shipping code.
 */
const ENV_PAID_STOP_WORKSPACE_IDS = "WA_PAID_STOP_WORKSPACE_IDS"

export const isPaidStopWorkspace = (workspaceId: string): boolean =>
  (process.env[ENV_PAID_STOP_WORKSPACE_IDS] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(String(workspaceId))

/** True when Meta reports this status's message as billed. */
export const isBilledStatusPricing = (
  pricing: { type?: string; billable?: boolean } | undefined,
): boolean => pricing?.type === "regular" && pricing.billable !== false

/**
 * Called for a delivered WhatsApp status. Best effort: a failure is logged
 * and never fails the status job (which also records delivery).
 */
export const markConversationIfPaid = async (props: {
  workspaceId: string
  channel: string
  conversationId: string
  messageId: string | undefined
  messageType: string | undefined
  messageCreatedAt?: Date | string | null
  pricing: { type?: string; category?: string; billable?: boolean } | undefined
}): Promise<void> => {
  // A status webhook is only ever about a message the business sent. Its
  // message row may not be found yet (the delivered status of a flow message
  // can arrive before the send writes its wamid), so only a row known to be
  // something else is skipped.
  if (
    props.channel !== "whatsapp" ||
    (props.messageType !== undefined && props.messageType !== "outgoing") ||
    !isPaidStopWorkspace(props.workspaceId)
  ) {
    return
  }
  if (!isBilledStatusPricing(props.pricing)) {
    // Temporary (Dec 2026): what Meta reports on statuses it does not bill,
    // to check the paid detection against real traffic.
    logger.info(
      {
        workspaceId: props.workspaceId,
        conversationId: props.conversationId,
        messageFound: props.messageType !== undefined,
        pricingType: props.pricing?.type,
        pricingCategory: props.pricing?.category,
        billable: props.pricing?.billable,
      },
      "WhatsApp status not billed",
    )
    if (props.pricing?.type) {
      await rememberPrice(props.conversationId, "free")
    }
    return
  }
  try {
    if (await wasSentBeforeAdArrival(props)) {
      logger.info(
        {
          workspaceId: props.workspaceId,
          conversationId: props.conversationId,
          messageId: props.messageId,
        },
        "Ignored a bill for a message sent before the customer's ad message arrived",
      )
      return
    }
    await rememberPrice(props.conversationId, "billed")
    const marked = await conversationService.markPaidConversation({
      workspaceId: props.workspaceId,
      conversationId: props.conversationId,
    })
    if (marked) {
      logger.info(
        {
          workspaceId: props.workspaceId,
          conversationId: props.conversationId,
          messageId: props.messageId,
          pricingCategory: props.pricing?.category,
          messageFound: props.messageType !== undefined,
        },
        "Marked a paid WhatsApp conversation: automated flow messages stop",
      )
    }
  } catch (error) {
    logger.warn(
      {
        err: error,
        workspaceId: props.workspaceId,
        conversationId: props.conversationId,
      },
      "Could not mark a paid WhatsApp conversation",
    )
  }
}

/**
 * What Meta last reported for a conversation in a no-ad-stop workspace. Meta
 * gives a price only on the status of a message already sent, so the first
 * automated message is a probe and the rest wait for its answer.
 *
 * `assumed` is a probe Meta reported nothing about in time: the webhook
 * forwards a billed "sent" status within a second, while a free message is
 * only reported once delivered, which an offline phone can delay for hours.
 */
type ReportedPrice = "free" | "billed" | "assumed"

const priceKey = (conversationId: string) => `wa-price:${conversationId}`
const probeKey = (conversationId: string) => `wa-price-probe:${conversationId}`
/** When the customer's last ad message reached us, in epoch milliseconds. */
const adArrivalKey = (conversationId: string) =>
  `wa-ad-arrival:${conversationId}`

/** Meta's free entry point window; the next message after it is a new probe. */
const FREE_PRICE_TTL_SECONDS = 72 * 60 * 60
/** Covers jobs whose conversation snapshot predates the paid mark. */
const BILLED_PRICE_TTL_SECONDS = 60 * 60
const ASSUMED_PRICE_TTL_SECONDS = 10 * 60
/** How long an unanswered probe holds the others back before a new one. */
const PROBE_TTL_SECONDS = 60
const PROBE_WAIT_MS = 12_000
const PROBE_POLL_MS = 500

/** Best effort: a Redis failure must not fail the status job. */
const rememberPrice = async (
  conversationId: string,
  price: ReportedPrice,
): Promise<void> => {
  try {
    if (price === "free") {
      // Keep the first confirmation's expiry: the free window does not slide.
      const known = await distributedStore.get<ReportedPrice>(
        priceKey(conversationId),
      )
      if (known === "free") {
        return
      }
    }
    await distributedStore.put(
      priceKey(conversationId),
      price,
      {
        free: FREE_PRICE_TTL_SECONDS,
        billed: BILLED_PRICE_TTL_SECONDS,
        assumed: ASSUMED_PRICE_TTL_SECONDS,
      }[price],
    )
  } catch (error) {
    logger.warn(
      { err: error, conversationId, price },
      "Could not store the WhatsApp price Meta reported",
    )
  }
}

/** A status that beats its message's row to the database is seconds old. */
const UNSAVED_SEND_AGE_MS = 10_000

/**
 * Meta keeps reporting on a message it billed (`delivered` can come hours after
 * `sent`). Once the customer's ad message is in, such a late report says
 * nothing about the free window that message opened.
 */
const wasSentBeforeAdArrival = async (props: {
  workspaceId: string
  conversationId: string
  messageCreatedAt?: Date | string | null
}): Promise<boolean> => {
  if (!isNoAdStopWorkspace(props.workspaceId)) {
    return false
  }
  const adArrivedAt = await distributedStore.get<number>(
    adArrivalKey(props.conversationId),
  )
  const sentAt =
    toTime(props.messageCreatedAt) ?? Date.now() - UNSAVED_SEND_AGE_MS
  return adArrivedAt !== null && sentAt < adArrivedAt
}

/** Set on a conversation `markPaidConversation` marked. */
export const isPaidStoppedConversation = (conversation: {
  additionalAttributes?: Record<string, unknown> | null
}): boolean =>
  typeof conversation.additionalAttributes?.wesalPaidStopAt === "string"

/**
 * True when an automated flow's message step must not be sent: the
 * conversation was marked paid and no member sent this flow by hand. A
 * no-ad-stop workspace is left to `holdNoAdAutomatedSend`, which also knows
 * when an old bill no longer counts.
 */
export const shouldSkipPaidFlowMessage = (props: {
  conversation: {
    workspaceId?: string
    additionalAttributes?: Record<string, unknown> | null
  }
  sentByUserId?: string | null
}): boolean =>
  isPaidStoppedConversation(props.conversation) &&
  !props.sentByUserId &&
  !(
    props.conversation.workspaceId &&
    isNoAdStopWorkspace(props.conversation.workspaceId)
  )

/**
 * Wesal: workspaces where the bot talks on WhatsApp only while Meta does not
 * bill it. An ad click opens a free window, but WhatsApp hides the ad (and the
 * message) of about half the ad customers of a coexistence number (error
 * 131060), so a missing ad mark proves nothing: Meta's reported price decides.
 * The Afghani oil workspace is listed in code so the stop holds without an env
 * change; more go in `WA_NO_AD_STOP_WORKSPACE_IDS`.
 */
const NO_AD_STOP_WORKSPACE_IDS = ["11828646285045480"]
const ENV_NO_AD_STOP_WORKSPACE_IDS = "WA_NO_AD_STOP_WORKSPACE_IDS"

export const isNoAdStopWorkspace = (workspaceId: string): boolean =>
  NO_AD_STOP_WORKSPACE_IDS.includes(String(workspaceId)) ||
  (process.env[ENV_NO_AD_STOP_WORKSPACE_IDS] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(String(workspaceId))

/**
 * Wesal: no-ad-stop workspaces that give up the probe too, because Meta bills it
 * whenever the customer did not come from an ad. A customer without an ad mark
 * is left to the team until an ad message arrives. Comma-separated workspace
 * ids, read on each call like the lists above.
 */
const ENV_NO_AD_PROBE_OFF_WORKSPACE_IDS = "WA_NO_AD_PROBE_OFF_WORKSPACE_IDS"

const isProbeOffWorkspace = (workspaceId: string): boolean =>
  (process.env[ENV_NO_AD_PROBE_OFF_WORKSPACE_IDS] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(String(workspaceId))

/** The contact inbox's last touch was a Meta ad (`ContactInbox.referral`). */
export const hasAdReferral = (referral: unknown): boolean =>
  typeof referral === "object" &&
  referral !== null &&
  (referral as { type?: unknown }).type === "ad"

/** Meta's free entry point window after a Click-to-WhatsApp ad click. */
export const WA_AD_FREE_WINDOW_MS = 72 * 60 * 60 * 1000

type NoAdStopContactInbox = {
  channel?: string | null
  referral?: unknown
  createdAt?: Date | string | null
}

type NoAdStopConversation = {
  additionalAttributes?: Record<string, unknown> | null
}

const toTime = (value: unknown): number | undefined => {
  if (!(typeof value === "string" || value instanceof Date)) {
    return
  }
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? undefined : time
}

/**
 * When the customer last arrived from an ad. Referrals stored before
 * `adClickedAt` existed fall back to when the contact inbox was created: for a
 * live contact that is never after its last click, so it can only stop early. A
 * queue job carries a serialized snapshot, so dates may be strings.
 */
const lastAdArrivalAt = (
  contactInbox: NoAdStopContactInbox,
): number | undefined =>
  toTime(
    (contactInbox.referral as { adClickedAt?: unknown } | null | undefined)
      ?.adClickedAt,
  ) ?? toTime(contactInbox.createdAt)

/**
 * A probe is only for a customer who just wrote. Importing a number's history
 * creates thousands of "new" contacts and runs their welcome flow; none of them
 * may be messaged.
 */
export const LIVE_CUSTOMER_MS = 30 * 60 * 1000

type NoAdStopProps = {
  workspaceId: string
  contactInbox: NoAdStopContactInbox & {
    id?: string
    contactId?: string
    lastIncomingMessageAt?: Date | string | null
  }
  conversation: NoAdStopConversation & { id: string }
  sentByUserId?: string | null
  now?: number
}

/** `unproven`: only a probe could tell, and this workspace sends none. */
type NoAdVerdict = "send" | "stop" | "probe" | "unproven"

/** What is already known, without sending anything or waiting. */
const judgeNoAdAutomatedSend = async (
  props: NoAdStopProps,
): Promise<NoAdVerdict> => {
  if (
    props.contactInbox.channel !== "whatsapp" ||
    props.sentByUserId ||
    !isNoAdStopWorkspace(props.workspaceId)
  ) {
    return "send"
  }
  const now = props.now ?? Date.now()
  const price = await distributedStore.get<ReportedPrice>(
    priceKey(props.conversation.id),
  )
  if (price === "billed") {
    return "stop"
  }
  if (price) {
    return "send"
  }

  // The job carries a snapshot, and the ad mark or the message that makes the
  // customer live may have been stored after it was taken.
  const { id, contactId } = props.contactInbox
  const contactInbox =
    (id && contactId
      ? await contactInboxService.findByUncached({ where: { id, contactId } })
      : undefined) ?? props.contactInbox

  const arrivedAt = hasAdReferral(contactInbox.referral)
    ? lastAdArrivalAt(contactInbox)
    : undefined
  const paidAt = toTime(
    props.conversation.additionalAttributes?.wesalPaidStopAt,
  )
  const paidSinceArrival =
    paidAt !== undefined && (arrivedAt === undefined || paidAt >= arrivedAt)
  // A bill holds for one free window: a customer who comes back later may have
  // clicked a new ad that WhatsApp hid, and only a new probe can tell.
  if (paidSinceArrival && now - paidAt < WA_AD_FREE_WINDOW_MS) {
    return "stop"
  }
  if (
    !paidSinceArrival &&
    arrivedAt !== undefined &&
    now - arrivedAt < WA_AD_FREE_WINDOW_MS
  ) {
    return "send"
  }
  const lastIncomingAt = toTime(contactInbox.lastIncomingMessageAt)
  if (
    lastIncomingAt === undefined ||
    now - lastIncomingAt >= LIVE_CUSTOMER_MS
  ) {
    return "stop"
  }
  if (!isProbeOffWorkspace(props.workspaceId)) {
    return "probe"
  }
  // The ad message can be in already while its referral is still being saved.
  const adArrivedAt = await distributedStore.get<number>(
    adArrivalKey(props.conversation.id),
  )
  return adArrivedAt === null ? "unproven" : "send"
}

/** True when a reply would certainly not go out; it claims no probe. */
export const willHoldNoAdAutomatedSend = async (
  props: NoAdStopProps,
): Promise<boolean> => {
  const verdict = await judgeNoAdAutomatedSend(props)
  return verdict === "stop" || verdict === "unproven"
}

/**
 * Stops the conversation the way a bill does, before anything is billed: the
 * agent spends no points on replies that cannot go out, the team sees the
 * customer as theirs, and `resumeAfterAdArrival` brings the bot back. Best
 * effort: the message is held either way.
 */
const stopUnprovenConversation = async (props: {
  workspaceId: string
  conversationId: string
}): Promise<void> => {
  try {
    if (await conversationService.markPaidConversation(props)) {
      logger.info(
        props,
        "Stopped the bot for a WhatsApp customer without an ad mark: no probe",
      )
    }
  } catch (error) {
    logger.warn(
      { err: error, ...props },
      "Could not stop a WhatsApp customer without an ad mark",
    )
  }
}

/**
 * True when an automated WhatsApp message must not go out. Call it right
 * before the send: when nothing is known about the customer, the first caller
 * claims the probe and sends, and the others wait for Meta's price on it. A
 * member's own send always goes out.
 */
export const holdNoAdAutomatedSend = async (
  props: NoAdStopProps,
): Promise<boolean> => {
  const verdict = await judgeNoAdAutomatedSend(props)
  const conversationId = props.conversation.id
  if (verdict === "unproven") {
    await stopUnprovenConversation({
      workspaceId: props.workspaceId,
      conversationId,
    })
    return true
  }
  if (verdict !== "probe") {
    return verdict === "stop"
  }
  if (
    await distributedStore.claimKey(
      probeKey(conversationId),
      "1",
      PROBE_TTL_SECONDS,
    )
  ) {
    logger.info(
      { workspaceId: props.workspaceId, conversationId },
      "Probing Meta's price with one WhatsApp message",
    )
    return false
  }
  const deadline = Date.now() + PROBE_WAIT_MS
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, PROBE_POLL_MS))
    const price = await distributedStore.get<ReportedPrice>(
      priceKey(conversationId),
    )
    if (price) {
      return price === "billed"
    }
  }
  await rememberPrice(conversationId, "assumed")
  return false
}

/**
 * The Afghani oil workspace's second number. Its owner keeps the bot off there:
 * a database trigger (`wesal_afghan_num2_ci`) stops its conversations with the
 * same mark a bill leaves, and an ad message must not undo that.
 */
const BOTLESS_INBOX_IDS = ["11829280854636310"]

/** An employee who wrote this recently is still handling the customer. */
const EMPLOYEE_ACTIVE_MS = 24 * 60 * 60 * 1000

const hasRecentEmployeeReply = async (
  conversation: Pick<ConversationModel, "id" | "workspaceId">,
): Promise<boolean> => {
  const repository = await createMessageRepository()
  const outgoing = await repository.findLastByConversation(conversation.id, {
    limit: 10,
    messageTypes: ["outgoing"],
    sinceTime: new Date(Date.now() - EMPLOYEE_ACTIVE_MS),
    workspaceId: conversation.workspaceId,
  })
  return outgoing.some((message) => message.senderType === "user")
}

/**
 * Wesal: a customer's message that carries an ad mark opens Meta's free window,
 * also for a customer Meta already billed. That happens when WhatsApp first
 * delivered the ad message empty (error 131060) and a reply went out before the
 * real one came, and when a billed customer clicks the ad again. Seen on
 * production: the first reply was billed, the next ones were free.
 *
 * Forgets the bill and turns the bot back on, unless an employee is handling
 * the customer. Call it before the message is saved, and use the conversation
 * it returns: the automations of this very message read it. Best effort: a
 * failure leaves the customer stopped, as before, and never loses the message.
 */
export const resumeAfterAdArrival = async (props: {
  conversation: ConversationModel
  inboxId: string
  referral: unknown
}): Promise<ConversationModel> => {
  const { conversation } = props
  const { id: conversationId, workspaceId } = conversation
  if (
    !(isNoAdStopWorkspace(workspaceId) && hasAdReferral(props.referral)) ||
    BOTLESS_INBOX_IDS.includes(props.inboxId)
  ) {
    return conversation
  }
  try {
    await distributedStore.put(
      adArrivalKey(conversationId),
      Date.now(),
      FREE_PRICE_TTL_SECONDS,
    )
    const price = await distributedStore.get<ReportedPrice>(
      priceKey(conversationId),
    )
    if (price === "billed") {
      await distributedStore.delete([
        priceKey(conversationId),
        probeKey(conversationId),
      ])
    }
    if (
      !isPaidStoppedConversation(conversation) ||
      (await hasRecentEmployeeReply(conversation))
    ) {
      return conversation
    }
    const resumed = await conversationService.clearPaidConversation({
      workspaceId,
      conversationId,
    })
    if (!resumed) {
      return conversation
    }
    logger.info(
      { workspaceId, conversationId },
      "Resumed the bot: the customer's ad message arrived after a Meta bill",
    )
    return { ...conversation, ...resumed }
  } catch (error) {
    logger.warn(
      { err: error, workspaceId, conversationId },
      "Could not resume a WhatsApp customer whose ad message arrived",
    )
    return conversation
  }
}

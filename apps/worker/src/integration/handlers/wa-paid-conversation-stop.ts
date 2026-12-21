import { conversationService } from "@chatbotx.io/business"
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
    return
  }
  try {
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

/** Set on a conversation `markPaidConversation` marked. */
export const isPaidStoppedConversation = (conversation: {
  additionalAttributes?: Record<string, unknown> | null
}): boolean =>
  typeof conversation.additionalAttributes?.wesalPaidStopAt === "string"

/**
 * True when an automated flow's message step must not be sent: the
 * conversation was marked paid and no member sent this flow by hand.
 */
export const shouldSkipPaidFlowMessage = (props: {
  conversation: { additionalAttributes?: Record<string, unknown> | null }
  sentByUserId?: string | null
}): boolean =>
  isPaidStoppedConversation(props.conversation) && !props.sentByUserId

/**
 * Wesal: workspaces where the bot sends nothing on WhatsApp to a customer who
 * did not come through a Click-to-WhatsApp ad in the last 72 hours. Such a conversation is billed
 * from its first business message, and the paid mark above only arrives with
 * that message's status, after the welcome is already out. The Afghani oil
 * workspace is listed in code so the stop holds without an env change; more
 * go in `WA_NO_AD_STOP_WORKSPACE_IDS`.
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
 * True when an automated WhatsApp send must not go out. In a no-ad-stop
 * workspace the bot answers only inside the free window of the customer's last
 * ad click, and stops earlier if Meta billed the conversation after that click.
 * An ad customer whose arrival time is unknown counts as outside the window. A
 * member's own send always goes out.
 */
export const shouldSkipNoAdAutomatedSend = (props: {
  workspaceId: string
  contactInbox: NoAdStopContactInbox
  conversation?: NoAdStopConversation | null
  sentByUserId?: string | null
  now?: number
}): boolean => {
  const { contactInbox } = props
  if (
    contactInbox.channel !== "whatsapp" ||
    props.sentByUserId ||
    !isNoAdStopWorkspace(props.workspaceId)
  ) {
    return false
  }
  if (!hasAdReferral(contactInbox.referral)) {
    return true
  }
  const arrivedAt = lastAdArrivalAt(contactInbox)
  if (
    arrivedAt === undefined ||
    (props.now ?? Date.now()) - arrivedAt >= WA_AD_FREE_WINDOW_MS
  ) {
    return true
  }
  const paidAt = toTime(
    props.conversation?.additionalAttributes?.wesalPaidStopAt,
  )
  return paidAt !== undefined && paidAt >= arrivedAt
}

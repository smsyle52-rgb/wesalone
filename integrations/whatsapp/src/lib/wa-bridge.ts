import { stepTypes } from "@chatbotx.io/flow-config"
import {
  contentTypes,
  getWhatsappCallPermissionRequest,
  isMessageProductEntity,
  isWaBridgeAllMessagesWorkspace,
  isWaBridgeOutOfWindowWorkspace,
  isWaBridgeWorkspace,
  isWaServiceWindowClosed,
  type OutgoingContact,
  type OutgoingMessage,
  type OutgoingSendResult,
  type SendFlowStepData,
  toWaBridgeSourceId,
  WA_CLOUD_API_MAX_MEDIA_BYTES,
} from "@chatbotx.io/sdk"
import {
  waBridgeButtonUrl,
  waBridgeChoiceLines,
  waBridgeStepChoices,
} from "../api/wa-bridge-choices"
import { logger } from "./logger"

/**
 * Wesal: sends an agent's inbox message through the WhatsApp Web bridge
 * (`wa-bridge` container) when the Cloud API cannot carry it. Returns null
 * when the message must stay on the Cloud API — the caller then sends as
 * usual. See `WA_BRIDGE_WORKSPACE_IDS` for the rules.
 */

// Long enough for the bridge to upload a 100MB video to WhatsApp.
const BRIDGE_MEDIA_TIMEOUT_MS = 300_000
// Text needs seconds. The bridge answers within this even with a full queue
// on the number (its per-send timeout x its pending cap), so a hung number
// cannot hold a worker slot for the media timeout on every text message.
const BRIDGE_TEXT_TIMEOUT_MS = 150_000

const PHONE_DIGITS = /^\d{7,15}$/

type BridgeMedia = { url: string; mimeType: string; name?: string | null }

const hasLargeMedia = (message: OutgoingMessage): boolean =>
  (message.attachments ?? []).some(
    (attachment) =>
      attachment.fileType !== "image" &&
      Number(attachment.size) > WA_CLOUD_API_MAX_MEDIA_BYTES,
  )

/** The bridge carries plain text and file attachments only. */
const isBridgeable = (message: OutgoingMessage): boolean =>
  message.contentType === contentTypes.enum.text &&
  !isMessageProductEntity(message.contentAttributes) &&
  !getWhatsappCallPermissionRequest(message.contentAttributes) &&
  Boolean(message.text?.trim() || message.attachments?.length)

export const shouldUseWaBridge = (props: {
  contact: OutgoingContact
  message: OutgoingMessage
  sendFrom?: "inbox" | "api"
}): boolean => {
  const { contact, message, sendFrom } = props
  if (!isWaBridgeWorkspace(message.workspaceId)) {
    return false
  }
  if (!(process.env.WA_BRIDGE_URL && process.env.WA_BRIDGE_TOKEN)) {
    return false
  }
  if (!PHONE_DIGITS.test(contact.sourceId ?? "")) {
    return false
  }
  if (!isBridgeable(message)) {
    return false
  }
  // Meta accepts but never delivers for these workspaces: every bridgeable
  // message (bot, AI agent, flows, inbox) tries the bridge first.
  if (isWaBridgeAllMessagesWorkspace(message.workspaceId)) {
    return true
  }
  if (sendFrom !== "inbox") {
    return false
  }
  return (
    isWaServiceWindowClosed(contact.lastIncomingMessageAt) ||
    hasLargeMedia(message)
  )
}

/**
 * Wesal: in an out-of-window bridge workspace, a message (or flow step) an
 * agent sends by hand after the 24h window closed goes through the bridge:
 * the Cloud API would refuse it.
 */
export const isOutOfWindowBridgeSend = (props: {
  workspaceId?: string | null
  contact: OutgoingContact
  sendFrom?: "inbox" | "api"
}): boolean =>
  Boolean(props.workspaceId) &&
  props.sendFrom !== undefined &&
  isWaBridgeOutOfWindowWorkspace(String(props.workspaceId)) &&
  isWaServiceWindowClosed(props.contact.lastIncomingMessageAt)

/**
 * Wesal: in an out-of-window bridge workspace, a message the Cloud API
 * refused (payment hold, media upload, ...) is sent again at once through the
 * bridge. Null when the bridge cannot carry it or fails too.
 */
export const tryResendMessageViaWaBridge = async (props: {
  contact: OutgoingContact
  message: OutgoingMessage
  fromPhoneNumber?: string | null
}): Promise<OutgoingSendResult | null> => {
  const { contact, message } = props
  if (
    !(
      isWaBridgeOutOfWindowWorkspace(message.workspaceId) &&
      process.env.WA_BRIDGE_URL &&
      process.env.WA_BRIDGE_TOKEN &&
      PHONE_DIGITS.test(contact.sourceId ?? "") &&
      isBridgeable(message)
    )
  ) {
    return null
  }
  try {
    return await sendViaWaBridge(props)
  } catch (error) {
    logger.warn(
      { err: error, messageId: message.id },
      "wa-bridge resend after a Cloud API failure failed",
    )
    return null
  }
}

export const sendViaWaBridge = async (props: {
  contact: OutgoingContact
  message: OutgoingMessage
  /** The inbox's own number (display form is fine); the bridge prefers it. */
  fromPhoneNumber?: string | null
}): Promise<OutgoingSendResult> => {
  const { contact, message, fromPhoneNumber } = props
  return await postToWaBridge({
    workspaceId: message.workspaceId,
    to: contact.sourceId,
    fromPhoneNumber,
    text: message.text ?? "",
    media: (message.attachments ?? [])
      .filter((attachment) => Boolean(attachment.url))
      .map((attachment) => ({
        url: attachment.url,
        mimeType: attachment.mimeType,
        name: attachment.name ?? null,
      })),
    logId: message.id,
  })
}

export const postToWaBridge = async (props: {
  workspaceId: string
  to: string
  fromPhoneNumber?: string | null
  text: string
  media: BridgeMedia[]
  /** The Message id (or flow step id) the logs refer to. */
  logId: string
}): Promise<OutgoingSendResult> => {
  const { workspaceId, to, fromPhoneNumber, text, media, logId } = props
  const from = (fromPhoneNumber ?? "").replace(/\D/g, "")

  const controller = new AbortController()
  const timer = setTimeout(
    () => controller.abort(),
    media.length > 0 ? BRIDGE_MEDIA_TIMEOUT_MS : BRIDGE_TEXT_TIMEOUT_MS,
  )
  let response: Response
  try {
    response = await fetch(`${process.env.WA_BRIDGE_URL}/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-bridge-token": process.env.WA_BRIDGE_TOKEN ?? "",
      },
      body: JSON.stringify({
        workspaceId,
        to,
        from: from || undefined,
        text,
        media,
      }),
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }

  const body = (await response.json().catch(() => ({}))) as {
    ids?: string[]
    from?: string
    error?: string
  }
  if (!response.ok) {
    logger.error(
      { status: response.status, error: body.error, messageId: logId },
      "wa-bridge send failed",
    )
    throw new Error(`WhatsApp Web: ${body.error ?? `HTTP ${response.status}`}`)
  }

  // `wab.<key id>` lets the coexistence echo of this message (a `wamid.`
  // wrapping the same key id) merge into this row instead of duplicating it.
  const messageIds = (body.ids ?? []).map(toWaBridgeSourceId)
  logger.info(
    { messageId: logId, count: messageIds.length, from: body.from },
    "wa-bridge send ok",
  )
  return { messageIds, sentCount: messageIds.length }
}

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  mp4: "video/mp4",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

const mediaFromUrl = (url: string, fallbackMimeType: string): BridgeMedia => {
  const name = url.split("?")[0]?.split("/").pop() || null
  const extension = name?.split(".").pop()?.toLowerCase() ?? ""
  return {
    url,
    mimeType: MIME_BY_EXTENSION[extension] ?? fallbackMimeType,
    name,
  }
}

type StepButton = {
  id?: string
  label: string
  buttonType?: string | null
  beforeStep?: unknown
}

/** Quick replies cannot cross the bridge: list them under the text instead. */
const buttonLines = (buttons: readonly StepButton[] | undefined): string[] =>
  (buttons ?? []).map((button) => `• ${button.label}`)

/**
 * Buttons cannot cross the bridge either: the ones that lead somewhere in the
 * flow are numbered (the contact replies with the number, see
 * `waBridgeStepChoices`), and link buttons are printed with their URL.
 */
const withButtons = (
  text: string,
  buttons: readonly StepButton[] | undefined,
): string =>
  [
    text,
    ...waBridgeChoiceLines(waBridgeStepChoices({ buttons })),
    ...(buttons ?? []).flatMap((button) => {
      const url = waBridgeButtonUrl(button)
      return url ? [`• ${button.label}: ${url}`] : []
    }),
  ]
    .filter(Boolean)
    .join("\n")

/**
 * Wesal: the plain text and files the bridge can carry for a flow step (rich
 * AI replies and flows), or null when the step must stay on the Cloud API
 * (templates, carousels, products, locations, ...).
 */
const flowStepToBridgePayload = (
  step: SendFlowStepData,
): { text: string; media: BridgeMedia[] } | null => {
  switch (step.stepType) {
    case stepTypes.enum.sendText:
      return { text: withButtons(step.text, step.buttons), media: [] }
    case stepTypes.enum.whatsappOptionList:
      return {
        text: [
          step.text,
          waBridgeChoiceLines(waBridgeStepChoices(step)).join("\n"),
        ]
          .filter(Boolean)
          .join("\n\n"),
        media: [],
      }
    case stepTypes.enum.sendVideo:
      return {
        text: withButtons("", step.buttons),
        media: [mediaFromUrl(step.url, "video/mp4")],
      }
    case stepTypes.enum.sendImage:
      return {
        text: withButtons("", step.buttons),
        media: [mediaFromUrl(step.url, "image/jpeg")],
      }
    case stepTypes.enum.sendMultipleImages:
      return {
        text: "",
        media: step.images.map((image: { url: string }) =>
          mediaFromUrl(image.url, "image/jpeg"),
        ),
      }
    case stepTypes.enum.sendFile:
      return {
        text: withButtons("", step.buttons),
        media: [mediaFromUrl(step.url, "application/octet-stream")],
      }
    default:
      return null
  }
}

/**
 * Wesal: sends a flow step (a rich AI reply or a flow message) through the
 * WhatsApp Web bridge for workspaces whose Cloud API Meta no longer delivers
 * (`WA_BRIDGE_ALL_MESSAGES_WORKSPACE_IDS`). Returns null when the step must go
 * to the Cloud API: another workspace, a step the bridge cannot carry, or the
 * bridge failed (the Cloud API is the fallback, as for plain messages).
 */
export const trySendFlowStepViaWaBridge = async (props: {
  workspaceId?: string | null
  contact: OutgoingContact
  step: SendFlowStepData
  quickReplies?: readonly { label: string }[]
  fromPhoneNumber?: string | null
  /**
   * Bridge this step even outside the all-messages list: an out-of-window
   * send, or a resend after the Cloud API refused the step.
   */
  force?: boolean
}): Promise<OutgoingSendResult | null> => {
  const { workspaceId, contact, step, quickReplies, fromPhoneNumber, force } =
    props
  if (
    !(workspaceId && (force || isWaBridgeAllMessagesWorkspace(workspaceId)))
  ) {
    return null
  }
  if (!(process.env.WA_BRIDGE_URL && process.env.WA_BRIDGE_TOKEN)) {
    return null
  }
  if (!PHONE_DIGITS.test(contact.sourceId ?? "")) {
    return null
  }
  const payload = flowStepToBridgePayload(step)
  if (!payload) {
    return null
  }
  const text = [payload.text, ...buttonLines(quickReplies)]
    .filter(Boolean)
    .join("\n")
  if (!(text.trim() || payload.media.length)) {
    return null
  }
  try {
    return await postToWaBridge({
      workspaceId,
      to: contact.sourceId,
      fromPhoneNumber,
      text,
      media: payload.media,
      logId: step.id,
    })
  } catch (error) {
    logger.warn(
      { err: error, stepId: step.id, stepType: step.stepType },
      "wa-bridge flow step send failed — falling back to the Cloud API",
    )
    return null
  }
}

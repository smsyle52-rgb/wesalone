import { UNAVAILABLE_ERROR_CODE, UNAVAILABLE_MESSAGE_TEXT } from "../constants"
import { asString, isRecord } from "./value"

/**
 * Wesal: message items WhatsApp sends with no content of their own, which used
 * to land in the inbox as "Received unsupported" / "Received revoke" /
 * "Received edit" bubbles — thousands a week — and were answered by the AI
 * agent as if the customer had written them.
 *
 * Seen in production webhooks (Dec 2026):
 * - `revoke`: the customer deleted a message (`revoke.original_message_id`).
 * - `unsupported` with `unsupported.type: "album"` (error 131051): the header
 *   of an album; each photo of the album also arrives as its own `image`.
 * - `edit`: the customer edited a message; the new content is in
 *   `edit.message`.
 * - `unsupported` with error 131060 "This message is unavailable": WhatsApp
 *   did not hand the content to the Cloud API (often the first message of an
 *   ad conversation on a coexistence number). The real message usually follows
 *   under the same id, see `isUnavailableMessage`.
 */

/** Items that carry nothing to show or answer: dropped at the webhook. */
export const isIgnoredPlaceholderMessage = (value: unknown): boolean => {
  if (!isRecord(value)) {
    return false
  }
  if (value.type === "revoke") {
    return true
  }
  if (value.type !== "unsupported") {
    return false
  }
  const unsupported = isRecord(value.unsupported) ? value.unsupported : {}
  return unsupported.type === "album"
}

const EDITED_PREFIX = "✏️ "

const readEditText = (edit: unknown): string | null => {
  if (!(isRecord(edit) && isRecord(edit.message))) {
    return null
  }
  const inner = edit.message
  if (isRecord(inner.text)) {
    return asString(inner.text.body)
  }
  for (const key of ["image", "video", "document"] as const) {
    const media = inner[key]
    if (isRecord(media)) {
      return asString(media.caption)
    }
  }
  return null
}

const readErrorCode = (value: Record<string, unknown>): number | null => {
  const first = Array.isArray(value.errors) ? value.errors[0] : undefined
  return isRecord(first) && typeof first.code === "number" ? first.code : null
}

/**
 * The empty copy (131060) of a message Meta could not read yet. The real one,
 * with its text and its ad referral, usually follows under the same id.
 */
export const isUnavailableMessage = (value: unknown): boolean =>
  isRecord(value) &&
  value.type === "unsupported" &&
  readErrorCode(value) === UNAVAILABLE_ERROR_CODE

export const UNSUPPORTED_MESSAGE_TEXT =
  "📩 وصلت رسالة بنوع لا يدعمه واتساب للمنصات (افتحها من تطبيق واتساب للأعمال)"

/**
 * Readable text for a message type no parser handles. `null` keeps the old
 * generic `Received <type>` label for anything not recognised here.
 */
export const describePlaceholderMessage = (value: unknown): string | null => {
  if (!isRecord(value)) {
    return null
  }
  if (value.type === "edit") {
    const text = readEditText(value.edit)
    return text ? `${EDITED_PREFIX}${text}` : null
  }
  if (value.type === "unsupported") {
    return isUnavailableMessage(value)
      ? UNAVAILABLE_MESSAGE_TEXT
      : UNSUPPORTED_MESSAGE_TEXT
  }
  return null
}

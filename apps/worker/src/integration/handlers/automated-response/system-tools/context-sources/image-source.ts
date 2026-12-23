import { createConversationSourceRepository } from "@chatbotx.io/database/repositories"
import type { AttachmentModel } from "@chatbotx.io/database/types"
import { IMAGE_MIME_TYPES } from "@chatbotx.io/sdk"
import type { ResolveConversationSourceInput } from "./types"

const SUPPORTED_IMAGE_MIME_TYPES = new Set<string>(IMAGE_MIME_TYPES)
const IMAGE_ATTACHMENT_LOOKUP_LIMIT = 50

const sourceRepo = createConversationSourceRepository()

function normalizeMimeType(value: string): string {
  return value.toLowerCase().split(";")[0]?.trim() ?? ""
}

export function isSupportedImageMimeType(mimeType: string): boolean {
  return SUPPORTED_IMAGE_MIME_TYPES.has(normalizeMimeType(mimeType))
}

export async function resolveImageAttachment(
  input: ResolveConversationSourceInput,
): Promise<AttachmentModel | null> {
  const allAttachments = await sourceRepo.findAttachmentsByConversation({
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    limit: IMAGE_ATTACHMENT_LOOKUP_LIMIT,
  })

  const attachments = allAttachments.filter((attachment) =>
    isSupportedImageMimeType(attachment.mimeType),
  )

  if (attachments.length === 0) {
    return null
  }

  const triggerMessageAttachment = input.messageId
    ? attachments.find((attachment) => attachment.messageId === input.messageId)
    : null

  return triggerMessageAttachment ?? attachments[0] ?? null
}

/**
 * The image the customer sent in the few minutes before `before`, newest first.
 *
 * An image without text never enters the agent's history, and words sent right
 * after it take over the turn, so the agent answered "is this the original?"
 * without knowing there was a picture.
 */
export async function findImageSentBefore(input: {
  before: Date
  conversationId: string
  workspaceId: string
}): Promise<AttachmentModel | undefined> {
  const attachments = await sourceRepo.findAttachmentsByConversation({
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    limit: IMAGE_ATTACHMENT_LOOKUP_LIMIT,
  })
  const beforeAt = input.before.getTime()
  const recent = attachments.filter((attachment) => {
    const age = beforeAt - new Date(attachment.messageCreatedAt).getTime()
    return (
      isSupportedImageMimeType(attachment.mimeType) &&
      age >= 0 &&
      age <= IMAGE_BURST_WINDOW_MS
    )
  })
  if (recent.length === 0) {
    return
  }
  const incomingIds = await sourceRepo.findIncomingMessageIds({
    workspaceId: input.workspaceId,
    messageIds: [...new Set(recent.map((a) => a.messageId))],
  })
  return recent.find((attachment) => incomingIds.has(attachment.messageId))
}

/** Images a customer sends together (an album, or one after another). */
export const IMAGE_BURST_WINDOW_MS = 3 * 60 * 1000
export const IMAGE_BURST_MAX_IMAGES = 5

/**
 * The image to read plus the other images the customer sent with it.
 *
 * The agent replies once to a burst of images, triggered by the last one, so
 * reading only that one image answered "the residence permit arrived, the
 * passport is still missing" when the passport came seconds before it. This
 * returns the anchor image together with the customer's other images from the
 * few minutes before it, oldest first, capped at IMAGE_BURST_MAX_IMAGES.
 */
export async function resolveImageAttachments(
  input: ResolveConversationSourceInput,
): Promise<AttachmentModel[]> {
  const allAttachments = await sourceRepo.findAttachmentsByConversation({
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    limit: IMAGE_ATTACHMENT_LOOKUP_LIMIT,
  })
  const attachments = allAttachments.filter((attachment) =>
    isSupportedImageMimeType(attachment.mimeType),
  )
  const anchor =
    (input.messageId
      ? attachments.find(
          (attachment) => attachment.messageId === input.messageId,
        )
      : undefined) ?? attachments[0]
  if (!anchor) {
    return []
  }

  const anchorAt = new Date(anchor.messageCreatedAt).getTime()
  const candidates = attachments.filter((attachment) => {
    if (attachment.id === anchor.id) {
      return false
    }
    const at = new Date(attachment.messageCreatedAt).getTime()
    return at <= anchorAt && anchorAt - at <= IMAGE_BURST_WINDOW_MS
  })
  if (candidates.length === 0) {
    return [anchor]
  }

  // Only the customer's own images belong to the burst: a product photo the
  // agent or a teammate sent in between is not something to read back.
  const incomingIds = await sourceRepo.findIncomingMessageIds({
    workspaceId: input.workspaceId,
    messageIds: [...new Set(candidates.map((a) => a.messageId))],
  })
  const burst = candidates
    .filter((attachment) => incomingIds.has(attachment.messageId))
    .sort(
      (left, right) =>
        new Date(left.messageCreatedAt).getTime() -
        new Date(right.messageCreatedAt).getTime(),
    )
    .slice(-(IMAGE_BURST_MAX_IMAGES - 1))
  return [...burst, anchor]
}

import {
  messageService,
  resolveMediaUrl,
  resolveTenantSettings,
} from "@chatbotx.io/business"
import { getPublicFileUrl } from "@chatbotx.io/business/utils"
import { resendFailedMessageViaWaBridge } from "@chatbotx.io/integration-whatsapp/api/wa-bridge-resend"
import { isWaBridgeOutOfWindowWorkspace } from "@chatbotx.io/sdk"
import { logger } from "../../lib/logger"

// The template's own "Delivered" / "Failed" status branches.
const STATUS_BUTTON_LABEL = /^(delivered|failed)$/i

type FailedMessage = {
  id: string
  createdAt: Date | string
  conversationId: string
  messageType?: string | null
}

const buttonLabels = (contentAttributes: unknown): string[] => {
  const payload = (contentAttributes as { payload?: unknown } | null)?.payload
  const buttons = (payload as { buttons?: unknown } | null)?.buttons
  if (!Array.isArray(buttons)) {
    return []
  }
  return buttons
    .map((button) => (button as { label?: unknown })?.label)
    .filter(
      (label): label is string =>
        typeof label === "string" &&
        label.trim().length > 0 &&
        !STATUS_BUTTON_LABEL.test(label.trim()),
    )
    .map((label) => `• ${label}`)
}

/**
 * Wesal: a WhatsApp message Meta reported as failed (payment hold,
 * re-engagement, ...) in an out-of-window bridge workspace is sent again at
 * once through the WhatsApp Web bridge. True when the bridge delivered it:
 * the row then carries the bridge's source id and no send error.
 *
 * Never throws — it runs inside the delivery-status handler, whose retry would
 * send the message a second time.
 */
export const resendFailedWhatsappViaBridge = async (props: {
  workspaceId: string
  channel: string
  to: string
  fromPhoneNumber?: string | null
  message: FailedMessage
}): Promise<boolean> => {
  const { workspaceId, channel, to, fromPhoneNumber, message } = props
  if (
    channel !== "whatsapp" ||
    message.messageType !== "outgoing" ||
    !isWaBridgeOutOfWindowWorkspace(workspaceId)
  ) {
    return false
  }
  try {
    const createdAt = new Date(message.createdAt)
    const stored = await messageService.findWithAttachments({
      id: message.id,
      createdAt,
      workspaceId,
      conversationId: message.conversationId,
    })
    if (!stored) {
      return false
    }
    const { storageUrl } = await resolveTenantSettings({ workspaceId })
    const attachments = stored.attachments ?? []
    const media = (
      await Promise.all(
        attachments.map(async (attachment) => {
          const url = await resolveMediaUrl(
            {
              kind: "attachment",
              workspaceId,
              attachmentId: attachment.id,
              originPath: attachment.originPath,
              channel,
              messageCreatedAt: createdAt,
            },
            (key) => getPublicFileUrl(key, storageUrl),
          )
          return url
            ? {
                url,
                mimeType: attachment.mimeType ?? "application/octet-stream",
                name: attachment.name ?? null,
              }
            : null
        }),
      )
    ).filter((item) => item !== null)

    const text = [stored.text ?? "", ...buttonLabels(stored.contentAttributes)]
      .filter(Boolean)
      .join("\n")

    const result = await resendFailedMessageViaWaBridge({
      workspaceId,
      to,
      fromPhoneNumber,
      text,
      media,
      logId: message.id,
    })
    if (!result) {
      return false
    }
    const sourceId = result.messageIds[0]
    if (sourceId) {
      await messageService.updateSourceId({
        id: message.id,
        createdAt,
        sourceId,
        workspaceId,
      })
    }
    await messageService.updateSendError({
      id: message.id,
      createdAt,
      sendError: null,
      workspaceId,
    })
    logger.info(
      { messageId: message.id, workspaceId },
      "Meta failed the message — sent again through the wa-bridge",
    )
    return true
  } catch (error) {
    logger.warn(
      { err: error, messageId: message.id, workspaceId },
      "wa-bridge resend of a Meta-failed message failed",
    )
    return false
  }
}

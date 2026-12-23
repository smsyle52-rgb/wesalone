import {
  messageService,
  queueWorkspaceRealtimeEvent,
} from "@chatbotx.io/business"
import type {
  ConversationModel,
  MessageModel,
} from "@chatbotx.io/database/types"
import { UNAVAILABLE_MESSAGE_TEXT } from "@chatbotx.io/integration-whatsapp/constants"
import {
  RealtimeEventType,
  routeForConversation,
} from "@chatbotx.io/realtime-protocol"
import type { IncomingMessage } from "@chatbotx.io/sdk"

/**
 * Wesal: WhatsApp delivered this message empty (error 131060), so only a note
 * was stored for it, and `incoming` is the real one that came later under the
 * same id. The webhook holds the empty copy for a minute; this is for a real
 * copy that took longer.
 */
export const isReplacedByRealMessage = (
  stored: Pick<MessageModel, "text">,
  incoming: Pick<IncomingMessage, "messageType" | "text">,
): boolean =>
  stored.text === UNAVAILABLE_MESSAGE_TEXT &&
  incoming.messageType === "incoming" &&
  incoming.text !== UNAVAILABLE_MESSAGE_TEXT

/**
 * Removes the note, so the real message is stored as the new message it is:
 * last in the chat, with its files, and answered by the automations. A failed
 * delete fails the job, and the retry finds the note again.
 */
export const removeUnavailableMessageNote = async (props: {
  conversation: ConversationModel
  note: Pick<MessageModel, "id" | "createdAt">
}): Promise<void> => {
  const { conversation, note } = props
  await messageService.hardDelete({
    id: note.id,
    workspaceId: conversation.workspaceId,
    createdAt: note.createdAt,
    conversationId: conversation.id,
  })
  await queueWorkspaceRealtimeEvent(conversation.workspaceId, {
    eventType: RealtimeEventType.messageRemoved,
    data: { messageIds: [note.id] },
    route: routeForConversation(conversation),
  })
}

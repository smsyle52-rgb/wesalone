import { createConversationSourceRepository } from "@chatbotx.io/database/repositories"
import type { AttachmentModel } from "@chatbotx.io/database/types"
import { logger } from "../../../lib/logger"
import {
  isSupportedAudioAttachment,
  transcribeAudioAttachments,
} from "./audio-transcription"

/** How far back a voice note still belongs to the customer's turn. */
const VOICE_BURST_WINDOW_MS = 10 * 60 * 1000
const VOICE_BURST_MAX_NOTES = 5
const ATTACHMENT_LOOKUP_LIMIT = 50

const sourceRepo = createConversationSourceRepository()

type EarlierVoiceNotesInput = {
  conversationId: string
  /** The messages the agent's memory already holds, heard voice notes included. */
  rememberedMessageIds: ReadonlySet<string | undefined>
  trigger: { createdAt: Date; id: string }
  workspaceId: string
}

type HeardVoiceNote = { createdAt: Date; messageId: string; transcript: string }

/**
 * Wesal: what the customer said by voice just before the triggering message
 * without the agent hearing it, oldest first. A message sent right after a
 * voice note takes over its turn, and a voice note has no text to leave in the
 * history: on 24 Dec 2026 one shop's agent never heard 140 of 663 voice notes.
 */
export async function hearEarlierVoiceNotes(
  input: EarlierVoiceNotesInput,
): Promise<HeardVoiceNote[]> {
  const { conversationId, workspaceId } = input
  try {
    const heard = await Promise.all(
      (await findUnheardVoiceNotes(input)).map(async (attachment) => {
        const transcripts = await transcribeAudioAttachments({
          attachments: [attachment],
          conversationId,
          workspaceId,
        })
        return {
          createdAt: new Date(attachment.messageCreatedAt),
          messageId: attachment.messageId,
          transcript: transcripts.join("\n"),
        }
      }),
    )
    return heard.filter(({ transcript }) => transcript)
  } catch (err) {
    logger.warn(
      { err, conversationId, workspaceId },
      "[automated-response] could not hear the voice notes sent before the message",
    )
    return []
  }
}

async function findUnheardVoiceNotes(
  input: EarlierVoiceNotesInput,
): Promise<AttachmentModel[]> {
  const attachments = await sourceRepo.findAttachmentsByConversation({
    conversationId: input.conversationId,
    limit: ATTACHMENT_LOOKUP_LIMIT,
    workspaceId: input.workspaceId,
  })
  const sentAt = (attachment: AttachmentModel) =>
    new Date(attachment.messageCreatedAt).getTime()
  const unheard = attachments.filter((attachment) => {
    const age = input.trigger.createdAt.getTime() - sentAt(attachment)
    return (
      isSupportedAudioAttachment(attachment) &&
      attachment.messageId !== input.trigger.id &&
      age >= 0 &&
      age <= VOICE_BURST_WINDOW_MS &&
      !input.rememberedMessageIds.has(attachment.messageId)
    )
  })
  if (unheard.length === 0) {
    return []
  }
  // The shop's own voice notes are not the customer's words.
  const incomingIds = await sourceRepo.findIncomingMessageIds({
    messageIds: unheard.map((attachment) => attachment.messageId),
    workspaceId: input.workspaceId,
  })
  return unheard
    .filter((attachment) => incomingIds.has(attachment.messageId))
    .sort((left, right) => sentAt(left) - sentAt(right))
    .slice(-VOICE_BURST_MAX_NOTES)
}

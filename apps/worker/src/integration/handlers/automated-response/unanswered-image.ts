import type { createMessageRepository } from "@chatbotx.io/database/repositories"
import { logger } from "../../../lib/logger"
import { findImageSentBefore } from "./system-tools/context-sources/image-source"

type MessageRepository = Pick<
  Awaited<ReturnType<typeof createMessageRepository>>,
  "findManyByConversation"
>

/**
 * Wesal: the message with an image the customer sent moments before the
 * triggering words, when nothing answered it yet. The words replace the image's
 * own turn, so without this the agent never learns that a picture arrived.
 */
export async function findUnansweredImageMessageId(input: {
  repo: MessageRepository
  conversationId: string
  triggerCreatedAt: Date
  workspaceId: string
}): Promise<string | undefined> {
  try {
    const image = await findImageSentBefore({
      before: input.triggerCreatedAt,
      conversationId: input.conversationId,
      workspaceId: input.workspaceId,
    })
    if (!image) {
      return
    }
    // Up to now, not up to the words: an answer to the image can land while
    // these words wait for their turn. A teammate's answer counts too.
    const answers = await input.repo.findManyByConversation(
      input.conversationId,
      {
        limit: 1,
        messageTypes: ["outgoing"],
        requireCompleteResults: true,
        sinceTime: new Date(image.messageCreatedAt),
        workspaceId: input.workspaceId,
      },
    )
    return answers.length === 0 ? image.messageId : undefined
  } catch (err) {
    logger.warn(
      { err, conversationId: input.conversationId },
      "[automated-response] could not look for an image sent before the message",
    )
    return
  }
}

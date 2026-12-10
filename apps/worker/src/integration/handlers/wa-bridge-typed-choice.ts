import { createMessageRepository } from "@chatbotx.io/database/repositories"
import { encodeButtonPayload } from "@chatbotx.io/flow-config"
import {
  pickWaBridgeChoice,
  waBridgeStepChoices,
} from "@chatbotx.io/integration-whatsapp/api/wa-bridge-choices"
import { isWaBridgeAllMessagesWorkspace } from "@chatbotx.io/sdk"
import { normalizeError } from "universal-error-normalizer"
import { detectFlowVersion } from "../../lib/db"
import { logger } from "../../lib/logger"

/** A menu older than this is no longer what the contact is answering. */
const MENU_MAX_AGE_MS = 24 * 60 * 60 * 1000
/** The menu may be followed by a few more steps of the same node. */
const RECENT_OUTGOING_LIMIT = 5

type FlowStepAttributes = {
  flowId?: unknown
  flowVersionId?: unknown
  stepId?: unknown
}

type LooseNode = {
  data?: { details?: { steps?: unknown } }
}

const findStep = (nodes: unknown, stepId: string): unknown => {
  for (const node of Array.isArray(nodes) ? (nodes as LooseNode[]) : []) {
    const steps = node?.data?.details?.steps
    if (!Array.isArray(steps)) {
      continue
    }
    const step = steps.find(
      (candidate) => (candidate as { id?: unknown })?.id === stepId,
    )
    if (step) {
      return step
    }
  }
  return null
}

/**
 * Wesal: in a workspace whose WhatsApp messages go through the WhatsApp Web
 * bridge, a flow's buttons and list rows arrive as a numbered list (see
 * `waBridgeStepChoices`), so the contact answers by typing. This maps that
 * typed reply — the number or the exact title — back to the button the
 * contact would have tapped, as the postback payload the Cloud API would have
 * delivered. Returns null (the message stays a plain message) when the
 * workspace is not bridged, no recent flow step offered choices, or the reply
 * picks none of them.
 */
export const resolveWaBridgeTypedChoice = async (props: {
  workspaceId: string
  channel: string
  conversationId: string
  text: string | null | undefined
}): Promise<string | null> => {
  const { workspaceId, channel, conversationId, text } = props
  if (
    channel !== "whatsapp" ||
    !text?.trim() ||
    !isWaBridgeAllMessagesWorkspace(workspaceId)
  ) {
    return null
  }
  try {
    const repository = await createMessageRepository()
    const recent = await repository.findLastByConversation(conversationId, {
      workspaceId,
      messageTypes: ["outgoing"],
      limit: RECENT_OUTGOING_LIMIT,
      sinceTime: new Date(Date.now() - MENU_MAX_AGE_MS),
    })
    for (const message of recent) {
      const attributes = (message.contentAttributes ?? {}) as FlowStepAttributes
      if (
        typeof attributes.flowId !== "string" ||
        typeof attributes.stepId !== "string"
      ) {
        // An agent or AI reply came after the menu: it is no longer open.
        return null
      }
      const flowVersionId =
        typeof attributes.flowVersionId === "string"
          ? attributes.flowVersionId
          : undefined
      const { flowVersion } = await detectFlowVersion({
        flowId: attributes.flowId,
        flowVersionId,
        workspaceId,
      })
      const choices = waBridgeStepChoices(
        findStep(flowVersion.nodes, attributes.stepId) as Parameters<
          typeof waBridgeStepChoices
        >[0],
      )
      if (choices.length === 0) {
        continue
      }
      const choice = pickWaBridgeChoice(choices, text)
      return choice
        ? encodeButtonPayload({
            flowId: attributes.flowId,
            flowVersionId,
            buttonId: choice.id,
          })
        : null
    }
    return null
  } catch (error) {
    logger.warn(
      { err: normalizeError(error), workspaceId, conversationId },
      "Could not match a typed reply to a bridged flow menu",
    )
    return null
  }
}

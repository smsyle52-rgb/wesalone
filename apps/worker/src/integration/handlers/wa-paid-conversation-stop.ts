import { conversationService } from "@chatbotx.io/business"
import { logger } from "../../lib/logger"

/**
 * Wesal: workspaces whose automation stops in a WhatsApp conversation as soon
 * as Meta bills one of its messages (`pricing.type` `regular`), so a customer
 * who did not come through a Click-to-WhatsApp ad costs one message instead
 * of a whole welcome sequence and every AI reply after it. Comma-separated
 * workspace ids in `WA_PAID_STOP_WORKSPACE_IDS`, read on each call so
 * `app.env` switches a workspace on without shipping code.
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
export const stopAutomationIfPaidConversation = async (props: {
  workspaceId: string
  channel: string
  conversationId: string
  messageId: string | undefined
  messageType: string | undefined
  pricing: { type?: string; category?: string; billable?: boolean } | undefined
}): Promise<void> => {
  if (
    props.channel !== "whatsapp" ||
    props.messageType !== "outgoing" ||
    !isBilledStatusPricing(props.pricing) ||
    !isPaidStopWorkspace(props.workspaceId)
  ) {
    return
  }
  try {
    const stopped = await conversationService.stopAutomationForPaidConversation(
      {
        workspaceId: props.workspaceId,
        conversationId: props.conversationId,
      },
    )
    if (stopped) {
      logger.info(
        {
          workspaceId: props.workspaceId,
          conversationId: props.conversationId,
          messageId: props.messageId,
          pricingCategory: props.pricing?.category,
        },
        "Stopped automation in a paid WhatsApp conversation",
      )
    }
  } catch (error) {
    logger.warn(
      {
        err: error,
        workspaceId: props.workspaceId,
        conversationId: props.conversationId,
      },
      "Could not stop automation in a paid WhatsApp conversation",
    )
  }
}

/** Set on a conversation whose automation `stopAutomationForPaidConversation` stopped. */
export const isPaidStoppedConversation = (conversation: {
  additionalAttributes?: Record<string, unknown> | null
}): boolean =>
  typeof conversation.additionalAttributes?.wesalPaidStopAt === "string"

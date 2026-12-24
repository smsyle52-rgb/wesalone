import { decisionConnectionService } from "@chatbotx.io/business"
import { normalizeError } from "universal-error-normalizer"
import { env } from "../../env"
import { logger } from "../logger"

/**
 * Wesal One: the OpenRouter key a workspace in
 * `OWN_OPENROUTER_KEY_WORKSPACE_IDS` answers on, with the model it chose. The
 * workspace saves both under Settings → Integrations → Decision connections;
 * disabling that connection puts it back on the platform models. A key that
 * cannot be read never silences the agent: the platform models answer.
 */
export async function findOwnOpenRouterKey(
  workspaceId: string,
): Promise<{ apiKey: string; model: string } | null> {
  const workspaceIds = (env.OWN_OPENROUTER_KEY_WORKSPACE_IDS ?? "").split(",")
  if (!workspaceIds.some((id) => id.trim() === workspaceId)) {
    return null
  }
  try {
    return await decisionConnectionService.findOpenRouterKey(workspaceId)
  } catch (error) {
    logger.error(
      { err: normalizeError(error), workspaceId },
      "[own-openrouter-key] key could not be read; the platform models answer",
    )
    return null
  }
}

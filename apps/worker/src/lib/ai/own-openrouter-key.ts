import { decisionConnectionService } from "@chatbotx.io/business"
import { normalizeError } from "universal-error-normalizer"
import { env } from "../../env"
import { logger } from "../logger"

const KEY_PREFIX = "sk-or-v1-"
const KEY_WITHOUT_PREFIX = /^[0-9a-f]{64}$/i

/**
 * The key as OpenRouter takes it, or null for one it cannot take. Pasted
 * without its prefix, it is refused with "Missing Authentication header".
 */
const toOpenRouterKey = (savedKey: string): string | null => {
  const key = savedKey.trim()
  if (KEY_WITHOUT_PREFIX.test(key)) {
    return `${KEY_PREFIX}${key}`
  }
  return key.startsWith("sk-or-") ? key : null
}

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
    const saved = await decisionConnectionService.findOpenRouterKey(workspaceId)
    if (!saved) {
      return null
    }
    const apiKey = toOpenRouterKey(saved.apiKey)
    if (!apiKey) {
      logger.warn(
        { workspaceId, keyLength: saved.apiKey.length },
        "[own-openrouter-key] not an OpenRouter key; the platform models answer",
      )
      return null
    }
    return { apiKey, model: saved.model }
  } catch (error) {
    logger.error(
      { err: normalizeError(error), workspaceId },
      "[own-openrouter-key] key could not be read; the platform models answer",
    )
    return null
  }
}

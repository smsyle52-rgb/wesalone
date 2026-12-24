import type {
  AIAgentModelConfig,
  AIAgentOpenaiCompatibleProviderModel,
  AIAgentProviderModels,
} from "@chatbotx.io/database/partials"
import { defaultAIModels } from "@chatbotx.io/flow-config"
import { generateText, type LanguageModel } from "ai"
import { aiTimeouts, helpTexts, MAX_SUMMARY_LENGTH } from "../../constants"
import { logger } from "../../logger"
import { aiProviders } from "../../schemas/ai-model"
import { getCachedAIIntegration } from "../cache"
import {
  createAIModelInstance,
  getOpenaiCompatibleAutoReplyIntegrationInDB,
  getOpenaiCompatibleIntegrationInDB,
} from "../factory"
import { createOpenaiCompatibleModelInstance } from "../openai-compatible"
import { getPlatformCapabilityLanguageModelChain } from "../platform-provider"

type ProviderResult =
  | {
      provider: string
      integration: NonNullable<
        Awaited<ReturnType<typeof getCachedAIIntegration>>
      >
      kind: "legacy"
      modelId: string
    }
  | {
      provider: "openaiCompatible"
      integration: NonNullable<
        Awaited<ReturnType<typeof getOpenaiCompatibleAutoReplyIntegrationInDB>>
      >
      kind: "openaiCompatible"
      modelId: string
    }

type LegacyProviderResult = Extract<ProviderResult, { kind: "legacy" }>

export type SummaryModel = { id: string; model: LanguageModel }

type SummaryUsage = {
  inputTokens?: number
  outputTokens?: number
  cachedInputTokens?: number
  reasoningTokens?: number
}

// Reasoning tokens count against these limits, so they leave room above the
// ~1000 characters the prompt asks for.
const SUMMARY_MAX_OUTPUT_TOKENS = 1000
const SHORTENED_SUMMARY_MAX_OUTPUT_TOKENS = 800

export async function summarizeConversation(props: {
  workspaceId: string
  messages: Array<{ role: string; content: unknown }>
  existingSummary?: string
  preferredModels?: AIAgentProviderModels
  /** Tried before every other model, e.g. the workspace's own key. */
  firstModel?: SummaryModel
  onUsage?: (usage: SummaryUsage) => Promise<void>
}): Promise<string> {
  const {
    workspaceId,
    messages,
    existingSummary,
    firstModel,
    preferredModels,
  } = props

  const platformModels =
    await getPlatformCapabilityLanguageModelChain("summarization")

  // 1. Find the best available AI integration, preferring the caller's AI Agent model.
  const preferredProviderResult = await resolvePreferredProviderResult({
    preferredModels,
    workspaceId,
  })

  const legacyProviderResult = await Promise.any(
    aiProviders.options.map(async (provider): Promise<LegacyProviderResult> => {
      const integration = await getCachedAIIntegration({
        workspaceId,
        provider,
        autoReply: true,
      })
      if (!integration) {
        throw new Error(`no integration for ${provider}`)
      }
      return {
        provider,
        integration,
        kind: "legacy",
        modelId: defaultAIModels[provider as keyof typeof defaultAIModels],
      }
    }),
  ).catch(() => null)

  const providerResult: ProviderResult | null =
    preferredProviderResult ??
    legacyProviderResult ??
    (await getOpenaiCompatibleAutoReplyIntegrationInDB({ workspaceId }).then(
      (integration) =>
        integration
          ? {
              provider: "openaiCompatible" as const,
              integration,
              kind: "openaiCompatible" as const,
              modelId: integration.defaultModel,
            }
          : null,
    ))

  const candidates = [
    ...(firstModel ? [firstModel] : []),
    ...resolveSummaryModels(platformModels, providerResult),
  ]

  if (candidates.length === 0) {
    logger.warn(
      { workspaceId },
      "[summarizer] No active AI integration found for summarization",
    )
    return existingSummary || ""
  }

  // 2. Build the prompt
  const messagesToSummarize = messages
    .map((m) => {
      const content =
        typeof m.content === "string" ? m.content : JSON.stringify(m.content)
      return `${m.role}: ${content}`
    })
    .join("\n")

  const prompt = existingSummary
    ? [
        helpTexts.summarizer.previousSummary(existingSummary),
        helpTexts.summarizer.latestMessages,
        messagesToSummarize,
        helpTexts.summarizer.updateSummaryPrompt,
      ].join("\n\n")
    : [
        helpTexts.summarizer.conversationHistory,
        messagesToSummarize,
        helpTexts.summarizer.newSummaryPrompt,
      ].join("\n\n")

  // 3. Take the first model that answers. The caller drops the messages it
  // asked to summarize, so giving up here would make the agent forget them.
  for (const [index, candidate] of candidates.entries()) {
    try {
      return await writeSummary({
        model: candidate.model,
        prompt,
        onUsage: props.onUsage,
      })
    } catch (error) {
      const next = candidates[index + 1]
      if (next) {
        logger.warn(
          {
            workspaceId,
            model: candidate.id,
            fallbackModel: next.id,
            error: error instanceof Error ? error.message : String(error),
          },
          "[summarizer] model failed, retrying with the next model",
        )
      } else {
        logger.error(
          { err: error, workspaceId, provider: candidate.id },
          "[summarizer] Failed to generate summary",
        )
      }
    }
  }

  return existingSummary || ""
}

/**
 * The platform's models when it has any (a proxy model is followed by the
 * Vertex ones), else the workspace's own provider.
 */
function resolveSummaryModels(
  platformModels: SummaryModel[],
  providerResult: ProviderResult | null,
): SummaryModel[] {
  if (platformModels.length > 0) {
    return platformModels
  }
  if (!providerResult) {
    return []
  }
  const model =
    providerResult.kind === "openaiCompatible"
      ? createOpenaiCompatibleModelInstance({
          integration: providerResult.integration,
          modelId: providerResult.modelId,
        })
      : createAIModelInstance({
          model: providerResult.integration,
          provider: providerResult.provider,
          modelId: providerResult.modelId,
        })
  return model ? [{ id: providerResult.provider, model }] : []
}

/** Writes the summary with one model, and shortens it when it is too long. */
async function writeSummary(props: {
  model: LanguageModel
  prompt: string
  onUsage?: (usage: SummaryUsage) => Promise<void>
}): Promise<string> {
  const { model, onUsage } = props
  const abortSignal = AbortSignal.timeout(aiTimeouts.aiStep)

  const write = async (options: {
    prompt: string
    maxOutputTokens: number
    temperature: number
  }): Promise<string> => {
    const { text, usage } = await generateText({
      ...options,
      model,
      abortSignal,
    })
    await onUsage?.({
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cachedInputTokens: usage.inputTokenDetails.cacheReadTokens,
      reasoningTokens: usage.outputTokenDetails.reasoningTokens,
    })
    const written = text.trim()
    if (!written) {
      throw new Error("The model returned an empty summary")
    }
    return written
  }

  const summary = await write({
    prompt: props.prompt,
    maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
    temperature: 0.3,
  })
  if (summary.length <= MAX_SUMMARY_LENGTH) {
    return summary
  }
  return write({
    prompt: helpTexts.summarizer.shortenPrompt(summary),
    maxOutputTokens: SHORTENED_SUMMARY_MAX_OUTPUT_TOKENS,
    temperature: 0.2,
  })
}

async function resolvePreferredProviderResult(props: {
  preferredModels?: AIAgentProviderModels
  workspaceId: string
}): Promise<ProviderResult | null> {
  const { preferredModels, workspaceId } = props
  if (!preferredModels?.length) {
    return null
  }

  for (const preferredModel of preferredModels) {
    if (isOpenaiCompatibleProviderModel(preferredModel)) {
      const integration = await getOpenaiCompatibleIntegrationInDB({
        workspaceId,
        id: preferredModel.integrationId,
        autoReply: true,
      })
      if (integration?.enabled) {
        return {
          provider: "openaiCompatible",
          integration,
          kind: "openaiCompatible",
          modelId: preferredModel.model,
        }
      }
      continue
    }

    const integration = await getCachedAIIntegration({
      workspaceId,
      provider: preferredModel.provider,
      autoReply: true,
    })
    if (integration) {
      return {
        provider: preferredModel.provider,
        integration,
        kind: "legacy",
        modelId: preferredModel.model,
      }
    }
  }

  return null
}

function isOpenaiCompatibleProviderModel(
  providerInfo: AIAgentModelConfig,
): providerInfo is AIAgentOpenaiCompatibleProviderModel {
  return "kind" in providerInfo && providerInfo.kind === "openaiCompatible"
}

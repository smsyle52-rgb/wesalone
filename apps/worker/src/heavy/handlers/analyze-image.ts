import { aiTimeouts } from "@chatbotx.io/ai"
import { getPlatformCapabilityLanguageModelChain } from "@chatbotx.io/ai/server"
import { uploader } from "@chatbotx.io/filesystem"
import type { HeavyJobAnalyzeImage } from "@chatbotx.io/worker-config"
import { generateText, type LanguageModel } from "ai"
import { UnrecoverableError } from "bullmq"
import { normalizeError } from "universal-error-normalizer"
import { env } from "../../env"
import {
  createReplyModel,
  isMerchantKeyProvider,
} from "../../lib/ai/reply-model"
import { logger } from "../../lib/logger"

const IMAGE_READER_MAX_OUTPUT_TOKENS = 800

async function assertImageWithinLimit(data: HeavyJobAnalyzeImage["data"]) {
  if (data.sizeBytes > env.HEAVY_MAX_IMAGE_BYTES) {
    throw new UnrecoverableError("Image is too large for image reader")
  }

  try {
    const head = await uploader.headObject(data.originPath)
    if (
      head.ContentLength != null &&
      head.ContentLength > env.HEAVY_MAX_IMAGE_BYTES
    ) {
      throw new UnrecoverableError("Image is too large for image reader")
    }
  } catch (err) {
    if (err instanceof UnrecoverableError) {
      throw err
    }
    logger.warn(
      {
        err: normalizeError(err),
        originPath: data.originPath,
        workspaceId: data.workspaceId,
      },
      "[image-reader] headObject failed, falling back to byte check",
    )
  }
}

/**
 * The vision chain when the platform has one, else the reply's own model. A
 * reply on the merchant's own key reads its images there first.
 */
async function readImageReaderModels(
  data: HeavyJobAnalyzeImage["data"],
): Promise<{ id: string; model: LanguageModel }[]> {
  const visionModels = await getPlatformCapabilityLanguageModelChain("vision")
  if (visionModels.length > 0 && !isMerchantKeyProvider(data.providerInfo)) {
    return visionModels
  }
  const replyModel = await createReplyModel({
    providerInfo: data.providerInfo,
    workspaceId: data.workspaceId,
  })
  return replyModel
    ? [{ id: "reply-model", model: replyModel.model }, ...visionModels]
    : visionModels
}

export async function analyzeImage(data: HeavyJobAnalyzeImage["data"]) {
  await assertImageWithinLimit(data)

  const image = await uploader.getObject(data.originPath)
  if (image.byteLength > env.HEAVY_MAX_IMAGE_BYTES) {
    throw new UnrecoverableError("Image is too large for image reader")
  }

  // Wesal One: the platform vision models (when configured) read every image,
  // in order, so one provider's capacity error falls through to the next;
  // otherwise the reply's own model does.
  const candidates = await readImageReaderModels(data)
  if (candidates.length === 0) {
    throw new UnrecoverableError("Image reader model is not available")
  }

  const readWith = (model: (typeof candidates)[number]["model"]) =>
    generateText({
      model,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: data.prompt,
            },
            {
              type: "file",
              data: image,
              mediaType: data.mimeType,
            },
          ],
        },
      ],
      maxOutputTokens: IMAGE_READER_MAX_OUTPUT_TOKENS,
      temperature: 0.2,
      timeout: {
        totalMs: aiTimeouts.aiStep,
        stepMs: aiTimeouts.aiStep,
      },
    })

  let result: Awaited<ReturnType<typeof readWith>> | undefined
  let lastError: unknown
  for (const [index, candidate] of candidates.entries()) {
    try {
      result = await readWith(candidate.model)
      break
    } catch (error) {
      lastError = error
      const next = candidates[index + 1]
      if (next) {
        logger.warn(
          {
            model: candidate.id,
            fallbackModel: next.id,
            error: error instanceof Error ? error.message : String(error),
          },
          "[analyze-image] image reader model failed, retrying with the next model",
        )
      }
    }
  }
  if (!result) {
    throw lastError
  }

  return {
    analysis: result.text.trim(),
    usage: {
      inputTokens: result.usage?.inputTokens,
      outputTokens: result.usage?.outputTokens,
      cachedInputTokens: result.usage?.inputTokenDetails?.cacheReadTokens,
      reasoningTokens: result.usage?.outputTokenDetails?.reasoningTokens,
    },
  }
}

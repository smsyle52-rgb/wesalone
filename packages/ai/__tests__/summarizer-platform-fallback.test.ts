import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  getCachedAIIntegration: vi.fn(),
  getPlatformCapabilityLanguageModelChain: vi.fn(),
  loggerError: vi.fn(),
  loggerWarn: vi.fn(),
}))

vi.mock("ai", () => ({
  generateText: mocks.generateText,
}))

vi.mock("../src/logger", () => ({
  logger: { error: mocks.loggerError, warn: mocks.loggerWarn, info: vi.fn() },
}))

vi.mock("../src/server/cache", () => ({
  getCachedAIIntegration: mocks.getCachedAIIntegration,
}))

vi.mock("../src/server/factory", () => ({
  createAIModelInstance: vi.fn(),
  getOpenaiCompatibleAutoReplyIntegrationInDB: vi.fn().mockResolvedValue(null),
  getOpenaiCompatibleIntegrationInDB: vi.fn(),
}))

vi.mock("../src/server/platform-provider", () => ({
  getPlatformCapabilityLanguageModelChain:
    mocks.getPlatformCapabilityLanguageModelChain,
}))

const { summarizeConversation } = await import(
  "../src/server/services/summarizer"
)

const usage = {
  inputTokens: 900,
  outputTokens: 120,
  inputTokenDetails: { cacheReadTokens: 0 },
  outputTokenDetails: { reasoningTokens: 20 },
}

const usageLimit = new Error("The usage limit has been reached")

const summarize = (
  props: Partial<Parameters<typeof summarizeConversation>[0]> = {},
) =>
  summarizeConversation({
    workspaceId: "workspace-1",
    messages: [{ role: "user", content: "I am in Taiz, how much is it?" }],
    existingSummary: "Asked about the price",
    ...props,
  })

describe("summarizeConversation platform models", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.generateText.mockReset()
    mocks.getCachedAIIntegration.mockResolvedValue(null)
    mocks.getPlatformCapabilityLanguageModelChain.mockResolvedValue([
      { id: "proxy:summarization", model: "gpt" },
      { id: "vertex:gemini-3.7-flash", model: "gemini" },
    ])
  })

  test("moves to the next model when the first one is at its limit", async () => {
    mocks.generateText
      .mockRejectedValueOnce(usageLimit)
      .mockResolvedValueOnce({ text: " Lives in Taiz ", usage })
    const onUsage = vi.fn().mockResolvedValue(undefined)

    await expect(summarize({ onUsage })).resolves.toBe("Lives in Taiz")

    expect(mocks.getPlatformCapabilityLanguageModelChain).toHaveBeenCalledWith(
      "summarization",
    )
    expect(mocks.generateText.mock.calls.map(([call]) => call.model)).toEqual([
      "gpt",
      "gemini",
    ])
    expect(onUsage).toHaveBeenCalledTimes(1)
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "proxy:summarization",
        fallbackModel: "vertex:gemini-3.7-flash",
      }),
      "[summarizer] model failed, retrying with the next model",
    )
    expect(mocks.loggerError).not.toHaveBeenCalled()
  })

  test("starts on the caller's own model, the platform models behind it", async () => {
    mocks.generateText
      .mockRejectedValueOnce(usageLimit)
      .mockResolvedValueOnce({ text: "Lives in Taiz", usage })

    await expect(
      summarize({ firstModel: { id: "own", model: "own" as never } }),
    ).resolves.toBe("Lives in Taiz")

    expect(mocks.generateText.mock.calls.map(([call]) => call.model)).toEqual([
      "own",
      "gpt",
    ])
  })

  test("never replaces a summary with an empty answer", async () => {
    mocks.generateText
      .mockResolvedValueOnce({ text: "  ", usage })
      .mockResolvedValueOnce({ text: "Lives in Taiz", usage })

    await expect(summarize()).resolves.toBe("Lives in Taiz")
  })

  test("keeps the previous summary when every model fails", async () => {
    mocks.generateText.mockRejectedValue(usageLimit)

    await expect(summarize()).resolves.toBe("Asked about the price")

    expect(mocks.generateText).toHaveBeenCalledTimes(2)
    expect(mocks.loggerError).toHaveBeenCalledWith(
      expect.objectContaining({ err: usageLimit }),
      "[summarizer] Failed to generate summary",
    )
  })

  test("shortens a summary that is too long with the model that wrote it", async () => {
    mocks.generateText
      .mockResolvedValueOnce({ text: "x".repeat(1001), usage })
      .mockResolvedValueOnce({ text: "short", usage })
    const onUsage = vi.fn().mockResolvedValue(undefined)

    await expect(summarize({ onUsage })).resolves.toBe("short")

    expect(mocks.generateText.mock.calls.map(([call]) => call.model)).toEqual([
      "gpt",
      "gpt",
    ])
    expect(onUsage).toHaveBeenCalledTimes(2)
  })
})

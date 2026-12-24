import type { HeavyJobAnalyzeImage } from "@chatbotx.io/worker-config"
import { beforeEach, describe, expect, test, vi } from "vitest"

vi.mock("@chatbotx.io/business", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@chatbotx.io/business")>()),
  // Wesal One meters AI steps in points; disabled here.
  usageMeteringService: {
    // Plain functions: `vi.resetAllMocks()` must not strip them.
    reserve: async () => ({ enabled: false, operationId: "op-1" }),
    settleLanguage: async () => undefined,
    release: async () => undefined,
  },
}))

const mocks = vi.hoisted(() => ({
  createReplyModel: vi.fn(),
  generateText: vi.fn(),
  visionChain: vi.fn(),
  getObject: vi.fn(),
  headObject: vi.fn(),
}))

vi.mock("@chatbotx.io/ai", () => ({ aiTimeouts: { aiStep: 30_000 } }))
vi.mock("@chatbotx.io/ai/server", () => ({
  getPlatformCapabilityLanguageModelChain: mocks.visionChain,
}))
vi.mock("@chatbotx.io/filesystem", () => ({
  uploader: {
    getObject: mocks.getObject,
    headObject: mocks.headObject,
  },
}))
vi.mock("ai", () => ({ generateText: mocks.generateText }))
vi.mock("../src/env", () => ({
  env: { HEAVY_MAX_IMAGE_BYTES: 1024 * 1024 },
}))
vi.mock("../src/lib/ai/reply-model", () => ({
  createReplyModel: mocks.createReplyModel,
  isMerchantKeyProvider: ({ provider }: { provider?: string }) =>
    provider === "openrouter",
}))
vi.mock("../src/lib/logger", () => ({
  logger: { warn: vi.fn() },
}))

const { analyzeImage } = await import("../src/heavy/handlers/analyze-image")

const jobData: HeavyJobAnalyzeImage["data"] = {
  mimeType: "image/jpeg",
  originPath: "workspace/image.jpg",
  prompt: "Describe the image",
  providerInfo: { model: "gpt-vision", provider: "openai" },
  sizeBytes: 3,
  workspaceId: "workspace-1",
}

describe("analyzeImage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.headObject.mockResolvedValue({ ContentLength: 3 })
    mocks.getObject.mockResolvedValue(new Uint8Array([1, 2, 3]))
    mocks.createReplyModel.mockResolvedValue({ model: "vision-model" })
    mocks.generateText.mockResolvedValue({ text: "  A photo  " })
    mocks.visionChain.mockResolvedValue([])
  })

  test("sends the image as a file part with its exact MIME type", async () => {
    await expect(analyzeImage(jobData)).resolves.toMatchObject({
      analysis: "A photo",
    })

    expect(mocks.generateText).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Describe the image" },
              {
                data: new Uint8Array([1, 2, 3]),
                mediaType: "image/jpeg",
                type: "file",
              },
            ],
          },
        ],
      }),
    )
  })

  test("moves to the next vision model when one fails", async () => {
    mocks.visionChain.mockResolvedValue([
      { id: "gemini-3.7-flash", model: "vertex-primary" },
      { id: "gemini-3.5-flash", model: "vertex-fallback" },
      { id: "proxy-chat", model: "proxy" },
    ])
    mocks.generateText
      .mockRejectedValueOnce(new Error("429 capacity"))
      .mockRejectedValueOnce(new Error("503"))
      .mockResolvedValueOnce({ text: "From the proxy" })

    await expect(analyzeImage(jobData)).resolves.toMatchObject({
      analysis: "From the proxy",
    })
    expect(
      mocks.generateText.mock.calls.map(([options]) => options.model),
    ).toEqual(["vertex-primary", "vertex-fallback", "proxy"])
    expect(mocks.createReplyModel).not.toHaveBeenCalled()
  })

  test("reads on the workspace's own key first, the vision chain behind it", async () => {
    mocks.visionChain.mockResolvedValue([{ id: "a", model: "platform" }])
    mocks.generateText
      .mockRejectedValueOnce(new Error("402 out of credit"))
      .mockResolvedValueOnce({ text: "From the platform" })

    await expect(
      analyzeImage({
        ...jobData,
        providerInfo: {
          model: "google/gemma-4-31b-it",
          provider: "openrouter",
        },
      }),
    ).resolves.toMatchObject({ analysis: "From the platform" })
    expect(
      mocks.generateText.mock.calls.map(([options]) => options.model),
    ).toEqual(["vision-model", "platform"])
  })

  test("throws the last error when every model fails", async () => {
    mocks.visionChain.mockResolvedValue([
      { id: "a", model: "a" },
      { id: "b", model: "b" },
    ])
    mocks.generateText
      .mockRejectedValueOnce(new Error("first"))
      .mockRejectedValueOnce(new Error("last"))

    await expect(analyzeImage(jobData)).rejects.toThrow("last")
  })

  test("uses the reply model when the platform has no vision chain", async () => {
    await analyzeImage(jobData)
    expect(mocks.generateText).toHaveBeenCalledWith(
      expect.objectContaining({ model: "vision-model" }),
    )
  })
})

import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  ensureAttachmentStored: vi.fn(),
  resolveImageAttachments: vi.fn(),
  heavyAdd: vi.fn(),
  loggerError: vi.fn(),
}))

class MediaNotReadyErrorStub extends Error {}

vi.mock("@chatbotx.io/channel-registry/media-hydration", () => ({
  ensureAttachmentStored: mocks.ensureAttachmentStored,
  MediaNotReadyError: MediaNotReadyErrorStub,
}))
vi.mock(
  "../src/integration/handlers/automated-response/system-tools/context-sources/image-source",
  () => ({ resolveImageAttachments: mocks.resolveImageAttachments }),
)
vi.mock("@chatbotx.io/worker-config", () => ({
  HeavyJobAction: { analyzeImage: "analyzeImage" },
  getHeavyJobOptions: () => ({}),
  getHeavyJobCompletionWaitTimeoutMs: () => 1000,
  getQueueEvents: () => ({}),
  queueNames: { enum: { heavy: "heavy" } },
  heavyAnalyzeImageResultSchema: { parse: (value: unknown) => value },
  heavyQueue: { add: mocks.heavyAdd },
  waitForJobCompletionWithRetries: vi.fn(async () => ({
    analysis: "a red car",
  })),
}))
vi.mock("../src/env", () => ({ env: { HEAVY_JOB_WAIT_TIMEOUT_MS: 1000 } }))
// Wesal meters image analysis in points; the meter is irrelevant to storage.
vi.mock("@chatbotx.io/business", () => ({
  usageMeteringService: {
    reserve: vi.fn(async () => ({ operationId: "op-1" })),
    settleLanguage: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
  },
}))
vi.mock("../src/lib/ai/reply-model", () => ({
  getProviderName: () => "provider",
  isMerchantKeyProvider: ({ provider }: { provider?: string }) =>
    provider === "openrouter",
}))
vi.mock("../src/lib/logger", () => ({
  logger: { error: mocks.loggerError, warn: vi.fn(), info: vi.fn() },
}))

const { usageMeteringService } = await import("@chatbotx.io/business")
const { createImageReaderExecutor } = await import(
  "../src/integration/handlers/automated-response/system-tools/image-reader"
)

const attachment = {
  id: "att-1",
  messageCreatedAt: new Date("2026-10-14T01:00:00.000Z"),
  originPath: "https://cdn.example/photo.jpg",
  mimeType: "image/jpeg",
  size: 0,
  name: null,
}

const context = { workspaceId: "ws-1", conversationId: "conv-1" }

const run = (providerInfo: object = {}) =>
  createImageReaderExecutor({
    fileOnlyTrigger: false,
    modelId: "model",
    providerInfo: providerInfo as never,
  })({ query: "what is it?" } as never, context as never)

describe("image reader — ensure stored", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveImageAttachments.mockResolvedValue([attachment])
    mocks.heavyAdd.mockResolvedValue({ waitUntilFinished: vi.fn() })
  })

  it("analyzes the stored object, not the pending URL", async () => {
    mocks.ensureAttachmentStored.mockResolvedValue({
      originPath: "workspace/messenger/ws-1/int-1/2026/10/14/abc.jpg",
      mimeType: "image/jpeg",
      size: 54_321,
    })

    await expect(run()).resolves.toContain("a red car")

    expect(mocks.ensureAttachmentStored).toHaveBeenCalledWith({
      attachmentId: "att-1",
      workspaceId: "ws-1",
      messageCreatedAt: attachment.messageCreatedAt,
      originPath: attachment.originPath,
    })
    expect(mocks.heavyAdd).toHaveBeenCalledWith(
      "analyzeImage",
      {
        type: "analyzeImage",
        data: expect.objectContaining({
          originPath: "workspace/messenger/ws-1/int-1/2026/10/14/abc.jpg",
          mimeType: "image/jpeg",
          sizeBytes: 54_321,
        }),
      },
      expect.anything(),
    )
  })

  it("takes no points for an image read on the workspace's own key", async () => {
    mocks.ensureAttachmentStored.mockResolvedValue({
      originPath: "workspace/messenger/ws-1/int-1/2026/10/14/abc.jpg",
    })

    await expect(run({ provider: "openrouter" })).resolves.toContain(
      "a red car",
    )
    expect(usageMeteringService.reserve).not.toHaveBeenCalled()
    expect(usageMeteringService.settleLanguage).not.toHaveBeenCalled()

    await run()
    expect(usageMeteringService.reserve).toHaveBeenCalledTimes(1)
    expect(usageMeteringService.settleLanguage).toHaveBeenCalledTimes(1)
  })

  it("keeps the row's own metadata when the key was already stored", async () => {
    mocks.ensureAttachmentStored.mockResolvedValue({
      originPath: "workspace/messenger/ws-1/int-1/2026/10/14/abc.jpg",
    })

    await run()

    expect(mocks.heavyAdd).toHaveBeenCalledWith(
      "analyzeImage",
      {
        type: "analyzeImage",
        data: expect.objectContaining({
          mimeType: "image/jpeg",
          sizeBytes: 0,
        }),
      },
      expect.anything(),
    )
  })

  it("treats a permanently unavailable image as absent", async () => {
    mocks.ensureAttachmentStored.mockResolvedValue(null)

    await expect(run()).resolves.toBe(
      "I couldn't find a supported image in this conversation yet.",
    )
    expect(mocks.heavyAdd).not.toHaveBeenCalled()
  })

  it("tells the agent the image is still being fetched instead of failing", async () => {
    mocks.ensureAttachmentStored.mockRejectedValue(
      new MediaNotReadyErrorStub("slow"),
    )

    await expect(run()).resolves.toBe(
      "The image is still being fetched. Please ask again in a moment.",
    )
    expect(mocks.heavyAdd).not.toHaveBeenCalled()
    expect(mocks.loggerError).not.toHaveBeenCalled()
  })
})

describe("image reader — a burst of images", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.heavyAdd.mockResolvedValue({ waitUntilFinished: vi.fn() })
    mocks.ensureAttachmentStored.mockImplementation(
      async ({ originPath }: { originPath: string }) => ({
        originPath,
        mimeType: "image/jpeg",
        size: 10,
      }),
    )
  })

  it("reads every image the customer sent together, in order", async () => {
    mocks.resolveImageAttachments.mockResolvedValue([
      { ...attachment, id: "passport", originPath: "a/passport.jpg" },
      { ...attachment, id: "residence", originPath: "a/residence.jpg" },
    ])

    const output = await run()

    expect(mocks.heavyAdd).toHaveBeenCalledTimes(2)
    const paths = mocks.heavyAdd.mock.calls.map(
      (call) => (call[1] as { data: { originPath: string } }).data.originPath,
    )
    expect(paths).toEqual(["a/passport.jpg", "a/residence.jpg"])
    expect(output).toContain("2 images")
    expect(output).toContain("Image 1/2")
    expect(output).toContain("Image 2/2")
  })
})

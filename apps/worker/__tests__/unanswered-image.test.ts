import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findImageSentBefore: vi.fn(),
  warn: vi.fn(),
}))

vi.mock(
  "../src/integration/handlers/automated-response/system-tools/context-sources/image-source",
  () => ({ findImageSentBefore: mocks.findImageSentBefore }),
)
vi.mock("../src/lib/logger", () => ({ logger: { warn: mocks.warn } }))

const { findUnansweredImageMessageId } = await import(
  "../src/integration/handlers/automated-response/unanswered-image"
)

const imageAt = new Date("2026-12-23T18:39:24.000Z")
const findManyByConversation = vi.fn()
const input = {
  repo: { findManyByConversation },
  conversationId: "conv-1",
  triggerCreatedAt: new Date("2026-12-23T18:39:55.000Z"),
  workspaceId: "ws-1",
}

describe("findUnansweredImageMessageId", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findImageSentBefore.mockResolvedValue({
      messageCreatedAt: imageAt,
      messageId: "msg-image",
    })
    findManyByConversation.mockResolvedValue([])
  })

  it("returns the image nothing answered yet", async () => {
    expect(await findUnansweredImageMessageId(input)).toBe("msg-image")
    expect(findManyByConversation).toHaveBeenCalledWith(
      "conv-1",
      expect.objectContaining({
        messageTypes: ["outgoing"],
        sinceTime: imageAt,
      }),
    )
  })

  it("leaves out an image that was already answered", async () => {
    findManyByConversation.mockResolvedValue([{ id: "msg-answer" }])
    expect(await findUnansweredImageMessageId(input)).toBeUndefined()
  })

  it("looks for no answer when there is no image", async () => {
    mocks.findImageSentBefore.mockResolvedValue(undefined)
    expect(await findUnansweredImageMessageId(input)).toBeUndefined()
    expect(findManyByConversation).not.toHaveBeenCalled()
  })

  it("never stops the reply when the lookup fails", async () => {
    findManyByConversation.mockRejectedValue(new Error("shard down"))
    expect(await findUnansweredImageMessageId(input)).toBeUndefined()
    expect(mocks.warn).toHaveBeenCalledOnce()
  })
})

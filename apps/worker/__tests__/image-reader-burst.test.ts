import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findAttachmentsByConversation: vi.fn(),
  findIncomingMessageIds: vi.fn(),
}))

vi.mock("@chatbotx.io/database/repositories", () => ({
  createConversationSourceRepository: () => ({
    findAttachmentsByConversation: mocks.findAttachmentsByConversation,
    findIncomingMessageIds: mocks.findIncomingMessageIds,
  }),
}))

const { findImageSentBefore, resolveImageAttachments, IMAGE_BURST_MAX_IMAGES } =
  await import(
    "../src/integration/handlers/automated-response/system-tools/context-sources/image-source"
  )

const at = (iso: string) => new Date(`2026-12-07T${iso}.000Z`)
const image = (id: string, time: string, mimeType = "image/jpeg") => ({
  id,
  messageId: `msg-${id}`,
  messageCreatedAt: at(time),
  mimeType,
})

const input = {
  workspaceId: "ws-1",
  conversationId: "conv-1",
  query: "",
}

describe("resolveImageAttachments", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findIncomingMessageIds.mockImplementation(
      async ({ messageIds }: { messageIds: string[] }) => new Set(messageIds),
    )
  })

  it("returns the customer's whole burst, oldest first, ending with the trigger", async () => {
    // newest first, as the repository returns them
    mocks.findAttachmentsByConversation.mockResolvedValue([
      image("residence", "17:27:05"),
      image("photo", "17:27:04"),
      image("passport", "17:27:01"),
      image("old", "15:00:00"),
    ])

    const result = await resolveImageAttachments({
      ...input,
      messageId: "msg-residence",
    })

    expect(result.map((a) => a.id)).toEqual(["passport", "photo", "residence"])
  })

  it("leaves out images the agent or a teammate sent", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      image("customer-2", "17:27:05"),
      image("product", "17:26:00"),
      image("customer-1", "17:25:30"),
    ])
    mocks.findIncomingMessageIds.mockResolvedValue(new Set(["msg-customer-1"]))

    const result = await resolveImageAttachments({
      ...input,
      messageId: "msg-customer-2",
    })

    expect(result.map((a) => a.id)).toEqual(["customer-1", "customer-2"])
  })

  it("keeps a lone image alone without looking up senders", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      image("only", "17:27:05"),
      image("pdf", "17:27:00", "application/pdf"),
    ])

    const result = await resolveImageAttachments({
      ...input,
      messageId: "msg-only",
    })

    expect(result.map((a) => a.id)).toEqual(["only"])
    expect(mocks.findIncomingMessageIds).not.toHaveBeenCalled()
  })

  it("caps the burst and keeps the newest images", async () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      image(`img-${index}`, `17:27:0${index}`),
    ).reverse()
    mocks.findAttachmentsByConversation.mockResolvedValue(many)

    const result = await resolveImageAttachments({
      ...input,
      messageId: "msg-img-7",
    })

    expect(result).toHaveLength(IMAGE_BURST_MAX_IMAGES)
    expect(result.at(-1)?.id).toBe("img-7")
    expect(result[0]?.id).toBe("img-3")
  })

  it("falls back to the newest image when the trigger has none", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      image("latest", "17:27:05"),
    ])

    const result = await resolveImageAttachments({
      ...input,
      messageId: "msg-text",
    })

    expect(result.map((a) => a.id)).toEqual(["latest"])
  })

  it("returns nothing when the conversation has no image", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([])
    expect(await resolveImageAttachments(input)).toEqual([])
  })
})

describe("findImageSentBefore", () => {
  const before = { ...input, before: at("17:27:30") }

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findIncomingMessageIds.mockImplementation(
      async ({ messageIds }: { messageIds: string[] }) => new Set(messageIds),
    )
  })

  it("finds the newest image the customer sent just before their words", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      image("after", "17:28:00"),
      image("newest", "17:27:05"),
      image("first", "17:27:01"),
    ])

    expect((await findImageSentBefore(before))?.id).toBe("newest")
  })

  it("skips a product photo the agent sent", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      image("product", "17:27:20"),
      image("customer", "17:27:05"),
    ])
    mocks.findIncomingMessageIds.mockResolvedValue(new Set(["msg-customer"]))

    expect((await findImageSentBefore(before))?.id).toBe("customer")
  })

  it("ignores old images and other files", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      image("voice", "17:27:20", "audio/ogg"),
      image("old", "17:20:00"),
    ])

    expect(await findImageSentBefore(before)).toBeUndefined()
    expect(mocks.findIncomingMessageIds).not.toHaveBeenCalled()
  })
})

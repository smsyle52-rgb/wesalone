import type { AttachmentModel } from "@chatbotx.io/database/types"
import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findAttachmentsByConversation: vi.fn(),
  findIncomingMessageIds: vi.fn(),
  transcribeAudioAttachments: vi.fn(),
  warn: vi.fn(),
}))

vi.mock("@chatbotx.io/database/repositories", () => ({
  createConversationSourceRepository: () => mocks,
}))
vi.mock(
  "../src/integration/handlers/automated-response/audio-transcription",
  () => ({
    isSupportedAudioAttachment: (attachment: { fileType: string }) =>
      attachment.fileType === "audio",
    transcribeAudioAttachments: mocks.transcribeAudioAttachments,
  }),
)
vi.mock("../src/lib/logger", () => ({ logger: { warn: mocks.warn } }))

const { hearEarlierVoiceNotes } = await import(
  "../src/integration/handlers/automated-response/earlier-voice-notes"
)

const triggerAt = new Date("2026-12-24T18:10:00.000Z")

/** An attachment sent `secondsBefore` the triggering message. */
const sent = (
  messageId: string,
  secondsBefore: number,
  fileType = "audio",
): AttachmentModel =>
  ({
    fileType,
    messageCreatedAt: new Date(triggerAt.getTime() - secondsBefore * 1000),
    messageId,
  }) as unknown as AttachmentModel

const hear = (rememberedMessageIds: string[] = []) =>
  hearEarlierVoiceNotes({
    conversationId: "conv-1",
    rememberedMessageIds: new Set(rememberedMessageIds),
    trigger: { createdAt: triggerAt, id: "msg-trigger" },
    workspaceId: "ws-1",
  })

describe("hearEarlierVoiceNotes", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findIncomingMessageIds.mockImplementation(
      async ({ messageIds }: { messageIds: string[] }) => new Set(messageIds),
    )
    mocks.transcribeAudioAttachments.mockImplementation(
      async ({ attachments }: { attachments: AttachmentModel[] }) =>
        attachments.map(({ messageId }) => `words of ${messageId}`),
    )
  })

  test("hears what a later message overtook, oldest first", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      sent("msg-trigger", 0),
      sent("voice-2", 20),
      sent("picture", 30, "image"),
      sent("voice-1", 45),
    ])

    expect(await hear()).toEqual([
      {
        createdAt: new Date(triggerAt.getTime() - 45_000),
        messageId: "voice-1",
        transcript: "words of voice-1",
      },
      expect.objectContaining({ messageId: "voice-2" }),
    ])
  })

  test("leaves out what was heard, what is old and what the shop sent", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([
      sent("heard", 60),
      sent("from-staff", 90),
      sent("yesterday", 24 * 3600),
    ])
    mocks.findIncomingMessageIds.mockResolvedValue(new Set())

    expect(await hear(["heard"])).toEqual([])
    expect(mocks.findIncomingMessageIds).toHaveBeenCalledWith({
      messageIds: ["from-staff"],
      workspaceId: "ws-1",
    })
    expect(mocks.transcribeAudioAttachments).not.toHaveBeenCalled()
  })

  test("hears the latest five of a long row", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue(
      [1, 2, 3, 4, 5, 6, 7].map((n) => sent(`voice-${n}`, n * 10)),
    )

    expect((await hear()).map(({ messageId }) => messageId)).toEqual([
      "voice-5",
      "voice-4",
      "voice-3",
      "voice-2",
      "voice-1",
    ])
  })

  test("leaves out a voice note that could not be understood", async () => {
    mocks.findAttachmentsByConversation.mockResolvedValue([sent("voice-1", 20)])
    mocks.transcribeAudioAttachments.mockResolvedValue([])

    expect(await hear()).toEqual([])
  })

  test("never stops the reply when the lookup fails", async () => {
    mocks.findAttachmentsByConversation.mockRejectedValue(new Error("db down"))

    expect(await hear()).toEqual([])
    expect(mocks.warn).toHaveBeenCalledOnce()
  })
})

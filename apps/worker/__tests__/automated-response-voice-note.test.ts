import { beforeEach, describe, expect, test, vi } from "vitest"

// A customer's voice note, picture or document reaches the agent through
// `processAutomatedResponse`. What the agent may do in that turn is decided
// there and handed to `runAgentReply`, which is where this file looks.

const mocks = vi.hoisted(() => ({
  appendHistory: vi.fn(async () => undefined),
  findTriggerMessage: vi.fn(),
  findBySourceId: vi.fn(),
  findUnansweredImageMessageId: vi.fn(),
  hearEarlierVoiceNotes: vi.fn(),
  runAgentReply: vi.fn(async () => ({ usedFallbackText: false })),
  transcribeAudioAttachments: vi.fn(),
}))

vi.mock("@chatbotx.io/ai/server", () => ({
  aiContextService: {
    appendHistory: mocks.appendHistory,
    getOrInitContext: vi.fn(async () => ({
      history: [{ content: "أهلًا", messageId: "msg-0", role: "user" }],
      summary: "",
    })),
    mapContextToModelMessages: vi.fn(() => []),
    mapDbMessagesToContext: vi.fn(() => []),
  },
}))

vi.mock("@chatbotx.io/automated-response", () => ({
  automatedResponseService: {
    process: vi.fn(async () => ({ status: "noMatch" })),
  },
}))

const agentTools = [
  "file:1",
  "sys:image_reader",
  "sys:connect_user_to_human",
  "sys:search_products",
]

vi.mock("@chatbotx.io/business", () => ({
  aiAgentService: {
    findDefault: vi.fn(async () => ({
      id: "agent-1",
      workspaceId: "ws-1",
      models: [],
      tools: agentTools,
    })),
  },
  getContactInputAttachments: (message: { attachments: unknown[] }) =>
    message.attachments,
  userQuotaService: { getAccessState: vi.fn() },
  workspaceService: {
    findById: vi.fn(async () => ({ id: "ws-1", language: "ar" })),
    isActiveNow: vi.fn(() => true),
  },
}))

vi.mock("@chatbotx.io/database/errors", () => ({
  isMessageStorageError: () => false,
}))

vi.mock("@chatbotx.io/database/repositories", () => ({
  createMessageRepository: vi.fn(async () => ({
    findAIContextMessages: vi.fn(async () => []),
    findBySourceId: mocks.findBySourceId,
    findTriggerMessage: mocks.findTriggerMessage,
  })),
  findConversationAIContextState: vi.fn(async () => null),
  getSafeSinceTime: vi.fn(() => new Date(0)),
}))

vi.mock("@chatbotx.io/event-bus", () => ({ emit: vi.fn() }))

vi.mock("../src/chat/handlers/send-message", () => ({
  sendTypingToChannel: vi.fn(async () => undefined),
}))

vi.mock("../src/lib/ai/reply-model", () => ({
  createOwnKeyModel: vi.fn(async () => undefined),
}))

vi.mock("../src/lib/db", () => ({
  detectConversationAndContactInbox: vi.fn(async () => ({
    conversation: { id: "conv-1", workspaceId: "ws-1", botEnabled: true },
    contactInbox: { id: "inbox-1", channel: "whatsapp", sourceId: "967" },
  })),
}))

vi.mock("../src/lib/is-bot-message-quota-reached", () => ({
  isBotMessageQuotaReached: vi.fn(async () => false),
}))

vi.mock("../src/integration/handlers/wa-paid-conversation-stop", () => ({
  isNoAdStopWorkspace: () => false,
  willHoldNoAdAutomatedSend: vi.fn(async () => false),
}))

vi.mock(
  "../src/integration/handlers/automated-response/audio-transcription",
  () => ({
    isSupportedAudioAttachment: (attachment: { fileType: string }) =>
      attachment.fileType === "audio",
    transcribeAudioAttachments: mocks.transcribeAudioAttachments,
  }),
)

vi.mock("../src/integration/handlers/automated-response/default-reply", () => ({
  triggerDefaultReplyFlow: vi.fn(),
}))

vi.mock(
  "../src/integration/handlers/automated-response/earlier-voice-notes",
  () => ({ hearEarlierVoiceNotes: mocks.hearEarlierVoiceNotes }),
)

vi.mock("../src/integration/handlers/automated-response/global-router", () => ({
  runGlobalRouter: vi.fn(async () => "noMatch"),
  shouldStopAfterAutomatedResponse: () => false,
  shouldStopAutomatedResponseAfterGlobalRouter: () => false,
}))

vi.mock(
  "../src/integration/handlers/automated-response/product-search",
  () => ({ replyWithMatchingProducts: vi.fn(async () => false) }),
)

vi.mock(
  "../src/integration/handlers/automated-response/run-agent-reply",
  () => ({ runAgentReply: mocks.runAgentReply }),
)

vi.mock("../src/integration/handlers/automated-response/test-contacts", () => ({
  isAgentAllowedForContact: () => true,
}))

vi.mock(
  "../src/integration/handlers/automated-response/unanswered-image",
  () => ({ findUnansweredImageMessageId: mocks.findUnansweredImageMessageId }),
)

const { processAutomatedResponse } = await import(
  "../src/integration/handlers/automated-response"
)

const voiceNote = { fileType: "audio", mimeType: "audio/ogg; codecs=opus" }
const picture = { fileType: "image", mimeType: "image/jpeg" }

/** What the agent is handed when the customer sends this one message. */
async function turnFor(message: {
  attachments: (typeof picture)[]
  contentAttributes?: unknown
  text?: string
}) {
  mocks.findTriggerMessage.mockResolvedValueOnce({
    id: "msg-1",
    createdAt: new Date(),
    senderType: "contact",
    text: null,
    ...message,
  })
  await processAutomatedResponse({
    contactInboxId: "inbox-1",
    conversationId: "conv-1",
    messageId: "msg-1",
  } as Parameters<typeof processAutomatedResponse>[0])
  expect(mocks.runAgentReply).toHaveBeenCalledTimes(1)
  return (mocks.runAgentReply.mock.calls as unknown[][])[0][0] as {
    allowedSystemFunctionIds?: string[]
    fileOnlyTrigger: boolean
    hasImageToRead: boolean
    imageMessageId?: string
    messages: { content: string }[]
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findUnansweredImageMessageId.mockResolvedValue(undefined)
  mocks.hearEarlierVoiceNotes.mockResolvedValue([])
  mocks.transcribeAudioAttachments.mockResolvedValue(["بكم الجناح؟"])
})

describe("a customer's voice note", () => {
  test("leaves the agent every tool once it was understood", async () => {
    const turn = await turnFor({ attachments: [voiceNote] })

    expect(turn.allowedSystemFunctionIds).toBeUndefined()
    expect(turn.fileOnlyTrigger).toBe(false)
    expect(turn.messages.map((message) => message.content)).toEqual([
      expect.stringContaining("بكم الجناح؟"),
      expect.stringContaining("Answer the user's spoken request directly"),
    ])
  })

  test("stays a bare file when it could not be understood", async () => {
    mocks.transcribeAudioAttachments.mockResolvedValue([])

    const turn = await turnFor({ attachments: [voiceNote] })

    expect(turn.allowedSystemFunctionIds).toEqual([])
    expect(turn.fileOnlyTrigger).toBe(true)
  })

  test("comes with the picture sent just before it", async () => {
    mocks.findUnansweredImageMessageId.mockResolvedValue("msg-picture")

    const turn = await turnFor({ attachments: [voiceNote] })

    expect(turn.imageMessageId).toBe("msg-picture")
    expect(turn.hasImageToRead).toBe(true)
    expect(turn.messages.at(-1)?.content).toContain("image_reader")
  })

  test("comes with the picture it replies to", async () => {
    mocks.findBySourceId.mockResolvedValueOnce({ id: "msg-picture" })
    mocks.findTriggerMessage
      .mockResolvedValueOnce({
        id: "msg-1",
        attachments: [voiceNote],
        contentAttributes: { quotedSourceId: "wamid.picture" },
        createdAt: new Date(),
        senderType: "contact",
        text: null,
      })
      .mockResolvedValueOnce({ id: "msg-picture", attachments: [picture] })

    await processAutomatedResponse({
      contactInboxId: "inbox-1",
      conversationId: "conv-1",
      messageId: "msg-1",
    } as Parameters<typeof processAutomatedResponse>[0])

    const [turn] = (mocks.runAgentReply.mock.calls as unknown[][])[0] as [
      { imageMessageId?: string; messages: { content: string }[] },
    ]
    expect(turn.imageMessageId).toBe("msg-picture")
    expect(turn.messages.at(-1)?.content).toContain("image_reader")
  })
})

describe("voice notes a later message overtook", () => {
  const earlier = {
    createdAt: new Date("2026-12-24T18:00:00.000Z"),
    messageId: "msg-earlier",
    transcript: "أشتي حجز ليوم الاثنين",
  }

  test("are answered together with that message and remembered", async () => {
    mocks.hearEarlierVoiceNotes.mockResolvedValue([earlier])

    const turn = await turnFor({ attachments: [voiceNote] })

    expect(turn.messages.map((message) => message.content)).toEqual([
      expect.stringContaining("أشتي حجز ليوم الاثنين"),
      expect.stringContaining("بكم الجناح؟"),
      expect.stringContaining("Answer the user's spoken request directly"),
    ])
    expect(mocks.appendHistory).toHaveBeenCalledWith({
      conversationId: "conv-1",
      newMessages: [
        expect.objectContaining({
          createdAt: earlier.createdAt.getTime(),
          messageId: "msg-earlier",
        }),
        expect.objectContaining({ messageId: "msg-1" }),
      ],
    })
  })

  test("are looked for before a written message too", async () => {
    mocks.hearEarlierVoiceNotes.mockResolvedValue([earlier])

    const turn = await turnFor({ attachments: [], text: "كم السعر" })

    expect(mocks.hearEarlierVoiceNotes).toHaveBeenCalledWith(
      expect.objectContaining({
        rememberedMessageIds: new Set(["msg-0"]),
        trigger: expect.objectContaining({ id: "msg-1" }),
      }),
    )
    expect(turn.messages.at(-1)?.content).toContain("أشتي حجز ليوم الاثنين")
    expect(turn.fileOnlyTrigger).toBe(false)
  })
})

describe("a customer's picture without words", () => {
  test("is a file to read", async () => {
    const turn = await turnFor({ attachments: [picture] })

    expect(turn.allowedSystemFunctionIds).toEqual(["image_reader"])
    expect(turn.fileOnlyTrigger).toBe(true)
  })
})

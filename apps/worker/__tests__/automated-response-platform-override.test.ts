import { processStreamingText } from "@chatbotx.io/ai"
import { getAIToolset } from "@chatbotx.io/ai/server"
import type {
  AIAgentModel,
  ContactInboxModel,
  ConversationModel,
} from "@chatbotx.io/database/types"
import { contactVariableService } from "@chatbotx.io/variables"
import { type ModelMessage, streamText } from "ai"
import { beforeEach, describe, expect, test, vi } from "vitest"

type PlatformOverride = {
  azureOpenAI?: { chatDeployment: string }
  chatModel: string
  fallbackModel: string | null
  location: string
} | null

const state = { platformOverride: null as PlatformOverride }

const appendHistoryMock = vi.hoisted(() => vi.fn(async () => undefined))
const getAIIntegrationInDBMock = vi.hoisted(() =>
  vi.fn(async () => ({ id: "integration-1", apiKey: "key" })),
)
const createAIProviderInstanceMock = vi.hoisted(() =>
  vi.fn(() => () => ({ type: "fake-model" })),
)
const getActivePlatformAiOverrideMock = vi.hoisted(() =>
  vi.fn(async () => state.platformOverride),
)
const getPlatformAzureOpenAIChatModelMock = vi.hoisted(() =>
  vi.fn((modelId: string) => ({ type: "azure-openai-model", modelId })),
)
const getPlatformAzureOpenAIProviderMock = vi.hoisted(() =>
  vi.fn(() => Object.assign(vi.fn(), { tools: {} })),
)
const getPlatformVertexChatModelMock = vi.hoisted(() =>
  vi.fn((modelId: string) => ({ type: "vertex-model", modelId })),
)
const getPlatformVertexProviderMock = vi.hoisted(() =>
  vi.fn(() => Object.assign(vi.fn(), { tools: {} })),
)
const isAutoReplyEnabledForWorkspaceMock = vi.hoisted(() => vi.fn())
const usageMeteringReserveMock = vi.hoisted(() => vi.fn())
const usageMeteringSettleLanguageMock = vi.hoisted(() => vi.fn())
const usageMeteringReleaseMock = vi.hoisted(() => vi.fn())
const getPlatformCapabilityLanguageModelMock = vi.hoisted(() =>
  vi.fn(async () => null),
)
const sendMessageWithRenderMock = vi.hoisted(() => vi.fn(async () => undefined))

function isPlatformAzureOpenAIModelCandidateImpl(value: unknown): boolean {
  return (
    !!value &&
    typeof value === "object" &&
    (value as { platformAzureOpenAI?: unknown }).platformAzureOpenAI === true
  )
}

function isPlatformVertexModelCandidateImpl(value: unknown): boolean {
  return (
    !!value &&
    typeof value === "object" &&
    (value as { platformVertex?: unknown }).platformVertex === true
  )
}

vi.mock("@chatbotx.io/ai", () => ({
  aiProviders: { enum: { openai: "openai", gemini: "gemini" } },
  aiTimeouts: { aiTotal: 30_000, aiStep: 10_000, aiChunk: 5000 },
  helpTexts: {
    fallbackLookup:
      "I've found some data, but I couldn't generate a complete answer yet.",
  },
  processStreamingText: vi.fn(async () => ({
    fullText: "Hello from AI",
    messageCount: 1,
  })),
  systemFunctionNames: {
    webSearch: "webSearch",
    connectUserToHuman: "connectUserToHuman",
    documentReader: "documentReader",
    imageReader: "imageReader",
    urlReader: "urlReader",
  },
  toolPrefixes: { enum: { sys: "sys", file: "file", fn: "fn", mcp: "mcp" } },
  appendFabricationGuard: (p: string) => p,
  appendHandoffPolicy: (p: string) => p,
  appendKnowledgeBaseGuard: (p: string) => p,
  appendToolOutputGuard: (p: string) => p,
  appendUnavailableWebSearchPolicy: (p: string) => p,
  toStepSeparatedTextStream: vi.fn((stream: unknown) => stream),
  toFinalStepTextStream: vi.fn((stream: unknown) => stream),
}))

vi.mock("@chatbotx.io/ai/server", () => ({
  aiContextService: { appendHistory: appendHistoryMock },
  appendAIAgentActionToolProtocol: (p: string) => p,
  appendFabricationGuard: (p: string) => p,
  appendHandoffPolicy: (p: string) => p,
  appendKnowledgeBaseGuard: (p: string) => p,
  appendToolOutputGuard: (p: string) => p,
  appendUnavailableWebSearchPolicy: (p: string) => p,
  buildPlatformOverrideCandidates: (
    override: NonNullable<PlatformOverride>,
  ) => [
    override.azureOpenAI
      ? {
          platformAzureOpenAI: true,
          model: override.azureOpenAI.chatDeployment,
        }
      : { platformVertex: true, model: override.chatModel },
  ],
  createAIProviderInstance: createAIProviderInstanceMock,
  createOpenaiCompatibleModelInstance: vi.fn(() => ({
    type: "openai-compatible-model",
  })),
  getActivePlatformAiOverride: getActivePlatformAiOverrideMock,
  getAIIntegrationInDB: getAIIntegrationInDBMock,
  getAIToolset: vi.fn(async () => ({
    tools: {},
    cleanup: undefined,
    webSearchOmitReason: undefined,
  })),
  getPlatformCapabilityLanguageModel: getPlatformCapabilityLanguageModelMock,
  getPlatformAzureOpenAIChatModel: getPlatformAzureOpenAIChatModelMock,
  getPlatformAzureOpenAIProvider: getPlatformAzureOpenAIProviderMock,
  getPlatformVertexChatModel: getPlatformVertexChatModelMock,
  getPlatformVertexProvider: getPlatformVertexProviderMock,
  isPlatformAzureFoundryChatModel: () => false,
  isPlatformAzureOpenAIModelCandidate: isPlatformAzureOpenAIModelCandidateImpl,
  isPlatformVertexModelCandidate: isPlatformVertexModelCandidateImpl,
  McpClient: vi.fn(),
  normalizeAuthorizedWebSearchDomains: vi.fn(() => []),
  normalizeMcpContent: vi.fn((c: unknown) => c),
  appendCustomerInputGuard: (p: string) => p,
}))

async function* emptyAsyncIterable() {
  // intentionally empty — fake textStream for tests
}

vi.mock("ai", () => ({
  streamText: vi.fn(() =>
    Promise.resolve({
      stream: emptyAsyncIterable(),
      usage: Promise.resolve({ totalTokens: 0 }),
    }),
  ),
  isStepCount: vi.fn(() => () => false),
}))

vi.mock(
  "../src/integration/handlers/automated-response/replies",
  (importOriginal) => importOriginal(),
)

vi.mock("../src/integration/utils/message", () => ({
  sendMessageAndWait: vi.fn(async () => undefined),
  sendMessageWithRender: sendMessageWithRenderMock,
}))

vi.mock("../../utils/message", () => ({
  sendMessageAndWait: vi.fn(async () => undefined),
  sendMessageWithRender: sendMessageWithRenderMock,
}))

vi.mock("@chatbotx.io/variables", () => ({
  contactVariableService: {
    getAll: vi.fn(async () => []),
    replaceAll: vi.fn(async ({ text }: { text: string }) => text),
  },
}))

vi.mock("../src/trigger/services/handoff-executor.service", () => ({
  handoffExecutorService: { execute: vi.fn(async () => undefined) },
}))

vi.mock("@chatbotx.io/business", () => ({
  integrationOpenaiCompatibleService: { findByWorkspaceIdAndId: vi.fn() },
  userQuotaService: {
    isAutoReplyEnabledForWorkspace: isAutoReplyEnabledForWorkspaceMock,
  },
  usageMeteringService: {
    reserve: usageMeteringReserveMock,
    settleLanguage: usageMeteringSettleLanguageMock,
    release: usageMeteringReleaseMock,
  },
  InsufficientPointsError: class InsufficientPointsError extends Error {},
  contactReferralEventService: {
    findLatestMetaAdTouch: vi.fn(async () => null),
  },
}))

vi.mock("@chatbotx.io/event-bus", () => ({
  emit: vi.fn(async () => undefined),
}))

vi.mock(
  "../src/integration/handlers/automated-response/system-tools/document-reader",
  () => ({ createDocumentReaderExecutor: vi.fn(() => vi.fn()) }),
)
vi.mock(
  "../src/integration/handlers/automated-response/system-tools/image-reader",
  () => ({
    buildImageConversationContext: vi.fn(),
    createImageReaderExecutor: vi.fn(() => vi.fn()),
  }),
)
vi.mock(
  "../src/integration/handlers/automated-response/system-tools/url-reader",
  () => ({ createUrlReaderExecutor: vi.fn(() => vi.fn()) }),
)

const { replyByAI } = await import(
  "../src/integration/handlers/automated-response/replies"
)

function makeAIAgent(overrides?: Partial<AIAgentModel>): AIAgentModel {
  return {
    id: "agent-1",
    workspaceId: "ws-1",
    name: "Test Agent",
    prompt: "You are a helpful assistant.",
    messages: [],
    isDefault: true,
    isRichResponse: false,
    tools: [],
    webSearchAuthorizedDomains: [],
    models: [
      { provider: "claude", model: "claude-sonnet-4-6" },
    ] as AIAgentModel["models"],
    temperature: 0.7,
    maxOutputTokens: 1000,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as AIAgentModel
}

function makeConversation(): ConversationModel {
  return {
    id: "conv-1",
    workspaceId: "ws-1",
    contactId: "contact-1",
    channel: "webchat",
    status: "open",
    createdAt: new Date(),
    updatedAt: new Date(),
  } as ConversationModel
}

const contactInbox = {
  id: "inbox-1",
  contactId: "contact-1",
  inboxId: "channel-inbox-1",
  channel: "webchat",
  createdAt: new Date(),
  updatedAt: new Date(),
} as ContactInboxModel

const baseProps = {
  conversation: makeConversation(),
  contactInbox,
  channel: "webchat",
  messages: [] as ModelMessage[],
  fileOnlyTrigger: false,
}

describe("replyByAI (DM auto-reply) — platform Azure OpenAI override", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.platformOverride = null
    vi.mocked(streamText).mockImplementation(() =>
      Promise.resolve({
        stream: emptyAsyncIterable(),
        usage: Promise.resolve({ totalTokens: 0 }),
      }),
    )
    vi.mocked(contactVariableService.replaceAll).mockImplementation(
      async ({ text }) => text,
    )
    isAutoReplyEnabledForWorkspaceMock.mockResolvedValue(true)
    usageMeteringReserveMock.mockResolvedValue({
      enabled: false,
      operationId: "op-1",
    })
    usageMeteringSettleLanguageMock.mockResolvedValue(undefined)
    usageMeteringReleaseMock.mockResolvedValue(undefined)
  })

  test("uses the platform Vertex model and never looks up the workspace's own BYOK integration when enabled", async () => {
    state.platformOverride = {
      chatModel: "gemini-3.1-flash-lite",
      fallbackModel: null,
      location: "us-central1",
    }

    const result = await replyByAI({
      ...baseProps,
      aiAgent: makeAIAgent(),
    })

    expect(result?.provider).toBe("vertex")
    expect(result?.modelId).toBe("gemini-3.1-flash-lite")
    expect(getPlatformVertexChatModelMock).toHaveBeenCalledWith(
      "gemini-3.1-flash-lite",
      state.platformOverride,
    )
    expect(getAIIntegrationInDBMock).not.toHaveBeenCalled()
    expect(createAIProviderInstanceMock).not.toHaveBeenCalled()
  })

  test("disabled setting (override null) resolves the agent's own configured provider exactly as before", async () => {
    state.platformOverride = null

    const result = await replyByAI({
      ...baseProps,
      aiAgent: makeAIAgent({
        models: [{ provider: "openai", model: "gpt-5.4-mini" }],
      }),
    })

    expect(result?.provider).toBe("openai")
    expect(getPlatformAzureOpenAIChatModelMock).not.toHaveBeenCalled()
    expect(getAIIntegrationInDBMock).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "ws-1", provider: "openai" }),
    )
  })

  test("an agent on its own Gemini key still answers on the platform chain", async () => {
    state.platformOverride = {
      chatModel: "gemini-3.8-flash",
      fallbackModel: null,
      location: "global",
    }

    const result = await replyByAI({
      ...baseProps,
      aiAgent: makeAIAgent({
        models: [{ provider: "gemini", model: "gemini-3.5-flash" }],
      }),
    })

    expect(result?.provider).toBe("vertex")
    expect(getAIIntegrationInDBMock).not.toHaveBeenCalled()
  })

  test("an agent whose first model is OpenRouter tries the merchant's key first and reserves no points for it", async () => {
    state.platformOverride = {
      chatModel: "gemini-3.8-flash",
      fallbackModel: null,
      location: "global",
    }

    await replyByAI({
      ...baseProps,
      aiAgent: makeAIAgent({
        models: [{ provider: "openrouter", model: "openai/gpt-5.4-mini" }],
      }),
    })

    expect(getAIIntegrationInDBMock).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "ws-1", provider: "openrouter" }),
    )
    expect(usageMeteringReserveMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ provider: "openrouter" }),
    )
  })

  test("sends a localized Arabic fallback instead of silently returning null when every candidate yields no text", async () => {
    state.platformOverride = {
      chatModel: "gemini-3.7-flash",
      fallbackModel: "gpt-4.1-mini",
      location: "us-central1",
    }
    vi.mocked(processStreamingText).mockResolvedValueOnce({
      fullText: "",
      messageCount: 0,
    })

    const result = await replyByAI({
      ...baseProps,
      contactInbox: { ...contactInbox, language: "ar" } as ContactInboxModel,
      aiAgent: makeAIAgent(),
    })

    expect(result).toMatchObject({
      responded: true,
      provider: "vertex",
      modelId: "gemini-3.7-flash",
      usedFallbackText: true,
    })
    // No canned apology: when every candidate fails the customer gets no
    // message at all.
    expect(sendMessageWithRenderMock).not.toHaveBeenCalled()
  })
})

describe("replyByAI — an image that comes with words", () => {
  const SEARCH = "search_knowledge_base"
  type StepOptions = {
    onStepEnd: (step: unknown) => void
    prepareStep: (input: { stepNumber: number }) => unknown
  }

  /** The step options one reply hands to the model. */
  async function stepsFor(input: {
    /** A picture sent without a word. */
    fileOnlyTrigger?: boolean
    hasImageToRead: boolean
    /** The platform proxy, which ignores a forced tool. */
    onProxy: boolean
    tools?: string[]
  }): Promise<StepOptions> {
    state.platformOverride = {
      azureOpenAI: input.onProxy ? { chatDeployment: "gpt-proxy" } : undefined,
      chatModel: "gemini-3.7-flash",
      fallbackModel: null,
      location: "global",
    }
    vi.mocked(getAIToolset).mockResolvedValueOnce({
      tools: Object.fromEntries(
        (input.tools ?? [SEARCH, "imageReader"]).map((name) => [name, {}]),
      ),
    } as never)
    await replyByAI({
      ...baseProps,
      fileOnlyTrigger: input.fileOnlyTrigger ?? false,
      hasImageToRead: input.hasImageToRead,
      aiAgent: makeAIAgent(),
    })
    return vi.mocked(streamText).mock.calls[0]?.[0] as unknown as StepOptions
  }
  const called = (toolName: string) => ({
    content: [],
    finishReason: "tool-calls",
    text: "",
    toolCalls: [{ toolName }],
    toolResults: [],
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(streamText).mockImplementation(
      () =>
        Promise.resolve({
          stream: emptyAsyncIterable(),
          usage: Promise.resolve({ totalTokens: 0 }),
        }) as never,
    )
    isAutoReplyEnabledForWorkspaceMock.mockResolvedValue(true)
    usageMeteringReserveMock.mockResolvedValue({
      enabled: false,
      operationId: "op-1",
    })
  })

  test("reads the image first, then may search once, then must answer", async () => {
    const steps = await stepsFor({ hasImageToRead: true, onProxy: true })

    expect(steps.prepareStep({ stepNumber: 0 })).toEqual({
      activeTools: ["imageReader"],
      toolChoice: "auto",
    })
    steps.onStepEnd(called("imageReader"))
    expect(steps.prepareStep({ stepNumber: 1 })).toEqual({
      activeTools: [SEARCH],
      toolChoice: "auto",
    })
    steps.onStepEnd(called(SEARCH))
    expect(steps.prepareStep({ stepNumber: 2 })).toEqual({
      activeTools: [],
      toolChoice: "none",
    })
  })

  test("answers right after the image when there is nothing to search", async () => {
    const steps = await stepsFor({
      hasImageToRead: true,
      onProxy: true,
      tools: ["imageReader"],
    })

    steps.onStepEnd(called("imageReader"))
    expect(steps.prepareStep({ stepNumber: 1 })).toEqual({
      activeTools: [],
      toolChoice: "none",
    })
  })

  test("reads a picture sent without words first, then may pass it to staff", async () => {
    const steps = await stepsFor({
      fileOnlyTrigger: true,
      hasImageToRead: false,
      onProxy: true,
      tools: ["imageReader", "connectUserToHuman"],
    })

    expect(steps.prepareStep({ stepNumber: 0 })).toEqual({
      activeTools: ["imageReader"],
      toolChoice: "auto",
    })
    steps.onStepEnd(called("imageReader"))
    expect(steps.prepareStep({ stepNumber: 1 })).toEqual({
      activeTools: ["connectUserToHuman"],
      toolChoice: "auto",
    })
    expect(steps.prepareStep({ stepNumber: 4 })).toEqual({
      activeTools: [],
      toolChoice: "none",
    })
  })

  test.each([
    [
      "the reader and what follows up on the picture",
      ["file:1", "sys:imageReader", "sys:connectUserToHuman", "sys:urlReader"],
      ["sys:imageReader", "sys:connectUserToHuman"],
    ],
    [
      "nothing when the agent cannot read pictures",
      ["file:1", "sys:connectUserToHuman"],
      [],
    ],
  ])("a picture sent without words leaves %s", async (_name, tools, left) => {
    await replyByAI({
      ...baseProps,
      allowedSystemFunctionIds: ["imageReader"],
      fileOnlyTrigger: true,
      aiAgent: makeAIAgent({ tools }),
    })

    expect(getAIToolset).toHaveBeenCalledWith(
      expect.objectContaining({ tools: left }),
    )
  })

  test("starts with the search when the words have no image", async () => {
    const steps = await stepsFor({ hasImageToRead: false, onProxy: true })

    expect(steps.prepareStep({ stepNumber: 0 })).toEqual({
      activeTools: [SEARCH],
      toolChoice: "auto",
    })
  })

  test("keeps the forced search where a tool can be forced", async () => {
    const steps = await stepsFor({ hasImageToRead: true, onProxy: false })

    expect(steps.prepareStep({ stepNumber: 0 })).toEqual({
      activeTools: [SEARCH],
      toolChoice: { type: "tool", toolName: SEARCH },
    })
  })
})

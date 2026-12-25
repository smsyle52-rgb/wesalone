import type {
  AIAgentModel,
  ContactInboxModel,
  ConversationModel,
} from "@chatbotx.io/database/types"
import { type ModelMessage, streamText } from "ai"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  generateAIReplyText,
  replyByAI,
} from "../src/integration/handlers/automated-response/replies"

// ---------------------------------------------------------------------------
// The checks themselves are covered in copied-phone-numbers.test.ts and
// copied-links.test.ts. This file holds that every reply a customer reads goes
// through both, with the stream helpers of @chatbotx.io/ai left real.
// ---------------------------------------------------------------------------

const sendMessageAndWaitMock = vi.hoisted(() => vi.fn(async () => undefined))
const appendHistoryMock = vi.hoisted(() => vi.fn(async () => undefined))

vi.mock("@chatbotx.io/ai/server", () => ({
  aiContextService: { appendHistory: appendHistoryMock },
  getActivePlatformAiOverride: vi.fn(async () => null),
  buildPlatformOverrideCandidates: vi.fn(() => []),
  getPlatformCapabilityLanguageModel: vi.fn(async () => null),
  isPlatformAzureOpenAIModelCandidate: vi.fn(() => false),
  isPlatformVertexModelCandidate: vi.fn(() => false),
  appendAIAgentActionToolProtocol: (p: string) => p,
  appendCustomerInputGuard: (p: string) => p,
  appendFabricationGuard: (p: string) => p,
  appendHandoffPolicy: (p: string) => p,
  appendKnowledgeBaseGuard: (p: string) => p,
  appendToolOutputGuard: (p: string) => p,
  appendUnavailableWebSearchPolicy: (p: string) => p,
  createAIProviderInstance: vi.fn(() => () => ({ type: "fake-model" })),
  createOpenaiCompatibleModelInstance: vi.fn(),
  getAIIntegrationInDB: vi.fn(async () => ({
    id: "integration-1",
    apiKey: "key",
  })),
  getAIToolset: vi.fn(async () => ({ tools: {} })),
  McpClient: vi.fn(),
  normalizeAuthorizedWebSearchDomains: vi.fn(() => []),
  normalizeMcpContent: vi.fn((c: unknown) => c),
}))

vi.mock("@chatbotx.io/business", () => ({
  integrationOpenaiCompatibleService: { findByWorkspaceIdAndId: vi.fn() },
  userQuotaService: {
    isAutoReplyEnabledForWorkspace: vi.fn(async () => true),
  },
  usageMeteringService: {
    reserve: vi.fn(async () => ({ id: "reservation-1" })),
    settleLanguage: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
  },
  InsufficientPointsError: class InsufficientPointsError extends Error {},
}))

vi.mock("ai", () => ({
  streamText: vi.fn(),
  isStepCount: vi.fn(() => () => false),
}))

vi.mock("../src/integration/utils/message", () => ({
  sendMessageAndWait: sendMessageAndWaitMock,
  sendMessageWithRender: vi.fn(async () => undefined),
}))

vi.mock("@chatbotx.io/variables", () => ({
  contactVariableService: {
    getAll: vi.fn(async () => []),
    replaceAll: vi.fn(async ({ text }: { text: string }) =>
      text.replace(
        "{{branches}}",
        "صيدلية أ: wa.me/967733515393 والموقع https://prxyoil.com/branches",
      ),
    ),
  },
}))

vi.mock("../src/trigger/services/handoff-executor.service", () => ({
  handoffExecutorService: { execute: vi.fn(async () => undefined) },
}))

vi.mock("../src/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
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

const REPLY = "الفرع: wa.me/967733515393 https://prxyoil.com/branches"

const props = {
  aiAgent: {
    id: "agent-1",
    workspaceId: "ws-1",
    name: "Test Agent",
    prompt: "أرسل الفروع من هنا: {{branches}}",
    messages: [],
    isDefault: false,
    isRichResponse: false,
    tools: [],
    webSearchAuthorizedDomains: [],
    models: [{ provider: "openai", model: "gpt-4o" }],
    temperature: 0,
    maxOutputTokens: 1000,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as AIAgentModel,
  conversation: {
    id: "conv-1",
    workspaceId: "ws-1",
    contactId: "contact-1",
    channel: "webchat",
    status: "open",
    createdAt: new Date(),
    updatedAt: new Date(),
  } as ConversationModel,
  contactInbox: {
    id: "inbox-1",
    contactId: "contact-1",
    inboxId: "channel-inbox-1",
    channel: "webchat",
    createdAt: new Date(),
    updatedAt: new Date(),
  } as ContactInboxModel,
  messages: [{ role: "user", content: "وين الفرع" }] as ModelMessage[],
}

describe("phone numbers and links of an AI reply", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    // As on production: a web link stays inside its text.
    vi.stubEnv("WESAL_INLINE_TEXT_LINKS", "on")
    vi.mocked(streamText).mockImplementation((() => ({
      stream: (async function* () {
        yield await Promise.resolve({ type: "start-step" })
        yield { type: "text-delta", text: "الفرع: wa.me/96777335" }
        yield { type: "text-delta", text: "15393 https://proxy" }
        yield { type: "text-delta", text: "oil.com/branches" }
        yield { type: "finish-step" }
      })(),
      totalUsage: Promise.resolve({
        inputTokens: 10,
        outputTokens: 5,
        inputTokenDetails: { cacheReadTokens: 0 },
        outputTokenDetails: { reasoningTokens: 0 },
      }),
    })) as unknown as typeof streamText)
  })

  test("are put right in what the customer gets and what the agent remembers", async () => {
    await replyByAI({ ...props, channel: "webchat", fileOnlyTrigger: false })

    expect(sendMessageAndWaitMock).toHaveBeenCalledTimes(1)
    expect(sendMessageAndWaitMock).toHaveBeenCalledWith(
      "conv-1",
      REPLY,
      undefined,
    )
    expect(JSON.stringify(appendHistoryMock.mock.calls)).toContain(REPLY)
  })

  test("are put right in a generated comment reply", async () => {
    const reply = await generateAIReplyText({ ...props, operationId: "op-1" })

    expect(reply?.text).toBe(REPLY)
  })
})

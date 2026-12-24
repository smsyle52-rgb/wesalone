import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  env: {
    OWN_OPENROUTER_KEY_WORKSPACE_IDS: " 7, 8" as string | undefined,
    OWN_OPENROUTER_KEY_THINKING: undefined as string | undefined,
  },
  findOpenRouterKey: vi.fn(),
  getAIIntegrationInDB: vi.fn(),
  loggerError: vi.fn(),
  loggerWarn: vi.fn(),
  openrouter: vi.fn(),
}))

vi.mock("@chatbotx.io/ai", () => ({
  providerSdkFactories: { openrouter: mocks.openrouter },
}))
vi.mock("@chatbotx.io/ai/server", () => ({
  createAIProviderInstance: vi.fn(() => (model: string) => `stored:${model}`),
  getAIIntegrationInDB: mocks.getAIIntegrationInDB,
  isPlatformAzureFoundryChatModel: () => true,
  isPlatformAzureOpenAIModelCandidate: (value: object) =>
    "platformAzureOpenAI" in value,
  isPlatformVertexModelCandidate: (value: object) => "platformVertex" in value,
}))
vi.mock("@chatbotx.io/business", () => ({
  decisionConnectionService: { findOpenRouterKey: mocks.findOpenRouterKey },
  integrationOpenaiCompatibleService: {},
}))
vi.mock("../src/env", () => ({ env: mocks.env }))
vi.mock("../src/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    error: mocks.loggerError,
    warn: mocks.loggerWarn,
  },
}))

const {
  createOwnKeyModel,
  createReplyModel,
  honorsForcedToolChoice,
  replyMaxOutputTokens,
  replyModelMaxRetries,
  resolveReplyProviders,
  withOwnKeyModel,
} = await import("../src/lib/ai/reply-model")

const GEMMA = "google/gemma-4-31b-it"
const KEY = "sk-or-v1-test"
const gemma = { provider: "openrouter" as const, model: GEMMA }
const gemini = { provider: "gemini" as const, model: "gemini-3.7-flash" }
const platform = { platformVertex: true as const, model: "gemini-3.8-flash" }

describe("a workspace on its own OpenRouter key", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.env.OWN_OPENROUTER_KEY_WORKSPACE_IDS = " 7, 8"
    mocks.env.OWN_OPENROUTER_KEY_THINKING = undefined
    mocks.findOpenRouterKey.mockResolvedValue({ apiKey: KEY, model: GEMMA })
    mocks.getAIIntegrationInDB.mockResolvedValue(undefined)
    mocks.openrouter.mockReturnValue((model: string) => `own:${model}`)
  })

  test("answers on its key first, with the platform models behind it", async () => {
    // The agent form stores a default for every provider, OpenRouter included.
    const stored = [
      gemini,
      { provider: "openrouter" as const, model: "openai/gpt-5.4-mini" },
    ]

    const models = await withOwnKeyModel("7", stored)

    expect(models).toEqual([gemma, gemini])
    expect(resolveReplyProviders(models, [platform])).toEqual([gemma, platform])
  })

  test("builds the model from that key without copying it anywhere", async () => {
    await expect(
      createReplyModel({ providerInfo: gemma, workspaceId: "7" }),
    ).resolves.toMatchObject({ model: `own:${GEMMA}` })
    expect(mocks.openrouter).toHaveBeenCalledWith({ apiKey: KEY })
    await expect(createOwnKeyModel("7")).resolves.toEqual({
      id: GEMMA,
      model: `own:${GEMMA}`,
    })
  })

  test("thinks before it answers when told to, with room for both", async () => {
    const ownModel = vi.fn((model: string) => `own:${model}`)
    mocks.openrouter.mockReturnValue(ownModel)

    await createReplyModel({ providerInfo: gemma, workspaceId: "7" })
    expect(ownModel).toHaveBeenLastCalledWith(GEMMA)
    expect(replyMaxOutputTokens(gemma, 3000)).toBe(3000)

    mocks.env.OWN_OPENROUTER_KEY_THINKING = "medium"
    await createReplyModel({ providerInfo: gemma, workspaceId: "7" })
    expect(ownModel).toHaveBeenLastCalledWith(GEMMA, {
      reasoning: { effort: "medium" },
    })
    expect(replyMaxOutputTokens(gemma, 3000)).toBe(6000)
    expect(replyMaxOutputTokens(platform, 3000)).toBe(3000)
  })

  test("accepts a key that was saved without its prefix", async () => {
    const bareKey = "0f".repeat(32)
    mocks.findOpenRouterKey.mockResolvedValue({
      apiKey: ` ${bareKey} `,
      model: GEMMA,
    })

    await createReplyModel({ providerInfo: gemma, workspaceId: "7" })
    expect(mocks.openrouter).toHaveBeenCalledWith({
      apiKey: `sk-or-v1-${bareKey}`,
    })
  })

  test("never tries a key OpenRouter cannot take, nor logs it", async () => {
    mocks.findOpenRouterKey.mockResolvedValue({
      apiKey: "another-service",
      model: GEMMA,
    })

    await expect(withOwnKeyModel("7", [gemini])).resolves.toEqual([gemini])
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      { workspaceId: "7", keyLength: 15 },
      expect.any(String),
    )
  })

  test("keeps a key saved for replies ahead of it", async () => {
    mocks.getAIIntegrationInDB.mockResolvedValue({ id: "integration" })

    await expect(
      createReplyModel({ providerInfo: gemma, workspaceId: "7" }),
    ).resolves.toMatchObject({ model: `stored:${GEMMA}` })
    expect(mocks.findOpenRouterKey).not.toHaveBeenCalled()
  })

  test("leaves every other workspace as it was", async () => {
    await expect(withOwnKeyModel("9", [gemini])).resolves.toEqual([gemini])
    await expect(createOwnKeyModel("9")).resolves.toBeUndefined()
    await expect(
      createReplyModel({ providerInfo: gemma, workspaceId: "9" }),
    ).resolves.toBeNull()

    mocks.env.OWN_OPENROUTER_KEY_WORKSPACE_IDS = undefined
    await expect(withOwnKeyModel("7", [gemini])).resolves.toEqual([gemini])
    expect(mocks.findOpenRouterKey).not.toHaveBeenCalled()
  })

  test("falls back to the platform models when the key cannot be used", async () => {
    mocks.findOpenRouterKey.mockResolvedValueOnce(null)
    await expect(withOwnKeyModel("8", [gemini])).resolves.toEqual([gemini])

    mocks.findOpenRouterKey.mockRejectedValueOnce(new Error("bad key"))
    await expect(withOwnKeyModel("8", [gemini])).resolves.toEqual([gemini])
    expect(mocks.loggerError).toHaveBeenCalledTimes(1)
  })

  test("never forces a tool there and hands a failed call on at once", () => {
    expect(honorsForcedToolChoice("openrouter")).toBe(false)
    expect(replyModelMaxRetries(gemma)).toBe(0)
    expect(replyModelMaxRetries(gemini)).toBeUndefined()
  })
})

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const stopAutomationForPaidConversation = vi.fn()

vi.mock("@chatbotx.io/business", () => ({
  conversationService: { stopAutomationForPaidConversation },
}))
vi.mock("../src/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}))

const {
  isBilledStatusPricing,
  isPaidStoppedConversation,
  isPaidStopWorkspace,
  stopAutomationIfPaidConversation,
} = await import("../src/integration/handlers/wa-paid-conversation-stop")
const { extractWhatsappStatusPricing } = await import(
  "../../../integrations/whatsapp/src/lib/status-pricing"
)

const statusBody = (pricing: unknown) => ({
  entry: [{ changes: [{ value: { statuses: [{ id: "wamid.1", pricing }] } }] }],
})

const base = {
  workspaceId: "111",
  channel: "whatsapp",
  conversationId: "c1",
  messageId: "m1",
  messageType: "outgoing",
}

describe("WhatsApp paid conversation stop", () => {
  beforeEach(() => {
    vi.stubEnv("WA_PAID_STOP_WORKSPACE_IDS", " 111 ,222")
    stopAutomationForPaidConversation.mockReset()
    stopAutomationForPaidConversation.mockResolvedValue(true)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("reads pricing from a status webhook body", () => {
    expect(
      extractWhatsappStatusPricing(
        statusBody({ type: "regular", category: "service", billable: true }),
      ),
    ).toEqual({ type: "regular", category: "service", billable: true })
    expect(extractWhatsappStatusPricing(statusBody(undefined))).toBeUndefined()
    expect(extractWhatsappStatusPricing(null)).toBeUndefined()
    expect(extractWhatsappStatusPricing({ entry: "x" })).toBeUndefined()
  })

  test("only a billed message counts", () => {
    expect(isBilledStatusPricing({ type: "regular", billable: true })).toBe(
      true,
    )
    expect(isBilledStatusPricing({ type: "regular" })).toBe(true)
    expect(isBilledStatusPricing({ type: "regular", billable: false })).toBe(
      false,
    )
    expect(isBilledStatusPricing({ type: "free_entry_point" })).toBe(false)
    expect(isBilledStatusPricing({ type: "free_customer_service" })).toBe(false)
    expect(isBilledStatusPricing(undefined)).toBe(false)
  })

  test("workspaces come from the environment", () => {
    expect(isPaidStopWorkspace("111")).toBe(true)
    expect(isPaidStopWorkspace("222")).toBe(true)
    expect(isPaidStopWorkspace("333")).toBe(false)
  })

  test("stops a listed workspace's billed conversation", async () => {
    await stopAutomationIfPaidConversation({
      ...base,
      pricing: { type: "regular", billable: true },
    })
    expect(stopAutomationForPaidConversation).toHaveBeenCalledWith({
      workspaceId: "111",
      conversationId: "c1",
    })
  })

  test("leaves free, unlisted, incoming and non-WhatsApp statuses alone", async () => {
    const billed = { type: "regular", billable: true }
    await stopAutomationIfPaidConversation({
      ...base,
      pricing: { type: "free_entry_point" },
    })
    await stopAutomationIfPaidConversation({
      ...base,
      workspaceId: "333",
      pricing: billed,
    })
    await stopAutomationIfPaidConversation({
      ...base,
      messageType: "incoming",
      pricing: billed,
    })
    await stopAutomationIfPaidConversation({
      ...base,
      channel: "messenger",
      pricing: billed,
    })
    expect(stopAutomationForPaidConversation).not.toHaveBeenCalled()
  })

  test("a failure never fails the status job", async () => {
    stopAutomationForPaidConversation.mockRejectedValue(new Error("db down"))
    await expect(
      stopAutomationIfPaidConversation({
        ...base,
        pricing: { type: "regular" },
      }),
    ).resolves.toBeUndefined()
  })

  test("flags a stopped conversation", () => {
    expect(
      isPaidStoppedConversation({
        additionalAttributes: { wesalPaidStopAt: "2026-12-17T00:00:00.000Z" },
      }),
    ).toBe(true)
    expect(isPaidStoppedConversation({ additionalAttributes: null })).toBe(
      false,
    )
    expect(isPaidStoppedConversation({})).toBe(false)
  })
})

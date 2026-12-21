import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const markPaidConversation = vi.fn()

vi.mock("@chatbotx.io/business", () => ({
  conversationService: { markPaidConversation },
}))
vi.mock("../src/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}))

const {
  isBilledStatusPricing,
  isPaidStoppedConversation,
  isPaidStopWorkspace,
  markConversationIfPaid,
  shouldSkipNoAdAutomatedSend,
  shouldSkipPaidFlowMessage,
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

describe("WhatsApp paid conversation marking", () => {
  beforeEach(() => {
    vi.stubEnv("WA_PAID_STOP_WORKSPACE_IDS", " 111 ,222")
    markPaidConversation.mockReset()
    markPaidConversation.mockResolvedValue(true)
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

  test("marks a listed workspace's billed conversation", async () => {
    await markConversationIfPaid({
      ...base,
      pricing: { type: "regular", billable: true },
    })
    expect(markPaidConversation).toHaveBeenCalledWith({
      workspaceId: "111",
      conversationId: "c1",
    })
  })

  test("marks a billed status whose message row is not found yet", async () => {
    await markConversationIfPaid({
      ...base,
      messageId: undefined,
      messageType: undefined,
      pricing: { type: "regular", billable: true },
    })
    expect(markPaidConversation).toHaveBeenCalledTimes(1)
  })

  test("leaves free, unlisted, incoming and non-WhatsApp statuses alone", async () => {
    const billed = { type: "regular", billable: true }
    await markConversationIfPaid({
      ...base,
      pricing: { type: "free_entry_point" },
    })
    await markConversationIfPaid({
      ...base,
      workspaceId: "333",
      pricing: billed,
    })
    await markConversationIfPaid({
      ...base,
      messageType: "incoming",
      pricing: billed,
    })
    await markConversationIfPaid({
      ...base,
      channel: "messenger",
      pricing: billed,
    })
    expect(markPaidConversation).not.toHaveBeenCalled()
  })

  test("a failure never fails the status job", async () => {
    markPaidConversation.mockRejectedValue(new Error("db down"))
    await expect(
      markConversationIfPaid({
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

  test("skips automated flow messages in a marked conversation only", () => {
    const marked = {
      additionalAttributes: { wesalPaidStopAt: "2026-12-17T00:00:00.000Z" },
    }
    expect(shouldSkipPaidFlowMessage({ conversation: marked })).toBe(true)
    // A member sending the flow by hand still sends.
    expect(
      shouldSkipPaidFlowMessage({ conversation: marked, sentByUserId: "u1" }),
    ).toBe(false)
    expect(
      shouldSkipPaidFlowMessage({ conversation: { additionalAttributes: {} } }),
    ).toBe(false)
  })
})

describe("WhatsApp no-ad automated send stop", () => {
  const afghan = "11828646285045480"
  const organic = { channel: "whatsapp", referral: null }
  const now = Date.parse("2026-12-21T12:00:00.000Z")
  const hoursAgo = (hours: number) =>
    new Date(now - hours * 3_600_000).toISOString()
  const fromAd = {
    channel: "whatsapp",
    referral: { type: "ad", adId: "1", adClickedAt: hoursAgo(1) },
  }

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("blocks bot sends to a WhatsApp customer who did not come from an ad", () => {
    expect(
      shouldSkipNoAdAutomatedSend({
        workspaceId: afghan,
        contactInbox: organic,
      }),
    ).toBe(true)
  })

  test("lets ad customers, member sends and other channels through", () => {
    expect(
      shouldSkipNoAdAutomatedSend({
        workspaceId: afghan,
        contactInbox: fromAd,
        now,
      }),
    ).toBe(false)
    expect(
      shouldSkipNoAdAutomatedSend({
        workspaceId: afghan,
        contactInbox: organic,
        sentByUserId: "u1",
      }),
    ).toBe(false)
    expect(
      shouldSkipNoAdAutomatedSend({
        workspaceId: afghan,
        contactInbox: { channel: "messenger", referral: null },
      }),
    ).toBe(false)
  })

  test("stops 72 hours after the last ad click, whatever the contact's age", () => {
    const skip = (adClickedAt: string) =>
      shouldSkipNoAdAutomatedSend({
        workspaceId: afghan,
        contactInbox: {
          channel: "whatsapp",
          referral: { type: "ad", adClickedAt },
          createdAt: hoursAgo(500),
        },
        now,
      })
    expect(skip(hoursAgo(71))).toBe(false)
    expect(skip(hoursAgo(72))).toBe(true)
  })

  test("falls back to the contact inbox's creation for older referrals", () => {
    const skip = (createdAt: Date | string | undefined) =>
      shouldSkipNoAdAutomatedSend({
        workspaceId: afghan,
        contactInbox: {
          channel: "whatsapp",
          referral: { type: "ad" },
          createdAt,
        },
        now,
      })
    expect(skip(hoursAgo(10))).toBe(false)
    expect(skip(new Date(hoursAgo(10)))).toBe(false)
    expect(skip(hoursAgo(80))).toBe(true)
    expect(skip(undefined)).toBe(true)
  })

  test("stops when Meta billed after the click, not for an older bill", () => {
    const skip = (wesalPaidStopAt: string) =>
      shouldSkipNoAdAutomatedSend({
        workspaceId: afghan,
        contactInbox: fromAd,
        conversation: { additionalAttributes: { wesalPaidStopAt } },
        now,
      })
    expect(skip(hoursAgo(0.5))).toBe(true)
    expect(skip(hoursAgo(48))).toBe(false)
  })

  test("never limits other workspaces' old ad customers", () => {
    expect(
      shouldSkipNoAdAutomatedSend({
        workspaceId: "999",
        contactInbox: {
          channel: "whatsapp",
          referral: { type: "ad", adClickedAt: hoursAgo(500) },
        },
        now,
      }),
    ).toBe(false)
  })

  test("applies only to listed workspaces", () => {
    expect(
      shouldSkipNoAdAutomatedSend({
        workspaceId: "999",
        contactInbox: organic,
      }),
    ).toBe(false)
    vi.stubEnv("WA_NO_AD_STOP_WORKSPACE_IDS", "999")
    expect(
      shouldSkipNoAdAutomatedSend({
        workspaceId: "999",
        contactInbox: organic,
      }),
    ).toBe(true)
  })
})

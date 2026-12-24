import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const markPaidConversation = vi.fn()
const clearPaidConversation = vi.fn()
const findByUncached = vi.fn()
const findLastByConversation = vi.fn()
const redis = new Map<string, unknown>()
const distributedStore = {
  get: vi.fn((key: string) => Promise.resolve(redis.get(key) ?? null)),
  put: vi.fn((key: string, value: unknown, _ttl?: number) => {
    redis.set(key, value)
    return Promise.resolve()
  }),
  claimKey: vi.fn((key: string) => {
    const claimed = !redis.has(key)
    if (claimed) {
      redis.set(key, "1")
    }
    return Promise.resolve(claimed)
  }),
  delete: vi.fn((keys: string[]) => {
    for (const key of keys) {
      redis.delete(key)
    }
    return Promise.resolve()
  }),
}

vi.mock("@chatbotx.io/business", () => ({
  contactInboxService: { findByUncached },
  conversationService: { markPaidConversation, clearPaidConversation },
}))
vi.mock("@chatbotx.io/database/repositories", () => ({
  createMessageRepository: () => Promise.resolve({ findLastByConversation }),
}))
vi.mock("@chatbotx.io/redis", () => ({ distributedStore }))
vi.mock("../src/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}))

const {
  holdNoAdAutomatedSend,
  isBilledStatusPricing,
  isPaidStoppedConversation,
  isPaidStopWorkspace,
  markConversationIfPaid,
  resumeAfterAdArrival,
  shouldSkipPaidFlowMessage,
  willHoldNoAdAutomatedSend,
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

describe("WhatsApp sends decided by Meta's price", () => {
  const afghan = "11828646285045480"
  const now = Date.parse("2026-12-22T12:00:00.000Z")
  const hoursAgo = (hours: number) =>
    new Date(now - hours * 3_600_000).toISOString()
  const hidden = {
    channel: "whatsapp",
    referral: null,
    lastIncomingMessageAt: new Date(now - 20_000),
  }
  const fromAd = (adClickedAt = hoursAgo(1)) => ({
    channel: "whatsapp",
    referral: { type: "ad", adId: "1", adClickedAt },
    lastIncomingMessageAt: hoursAgo(1),
  })
  const send = (over: Record<string, unknown> = {}) => ({
    workspaceId: afghan,
    contactInbox: hidden,
    conversation: { id: "c1", additionalAttributes: null },
    ...over,
  })
  const status = (pricing: unknown) =>
    markConversationIfPaid({
      ...base,
      workspaceId: afghan,
      pricing: pricing as { type?: string; billable?: boolean },
    })
  const free = { type: "free_entry_point", billable: false }
  const billed = { type: "regular", billable: true }

  beforeEach(() => {
    vi.useFakeTimers({ now })
    vi.stubEnv("WA_PAID_STOP_WORKSPACE_IDS", afghan)
    redis.clear()
    distributedStore.claimKey.mockClear()
    findByUncached.mockReset()
    findByUncached.mockResolvedValue(undefined)
    markPaidConversation.mockReset()
    markPaidConversation.mockResolvedValue(true)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  test("an unmarked customer gets one message, the rest once Meta says free", async () => {
    expect(await holdNoAdAutomatedSend(send())).toBe(false)
    const second = holdNoAdAutomatedSend(send())
    await vi.advanceTimersByTimeAsync(1000)
    await status(free)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await second).toBe(false)
    expect(await holdNoAdAutomatedSend(send())).toBe(false)
    expect(distributedStore.put).toHaveBeenLastCalledWith(
      "wa-price:c1",
      "free",
      72 * 3600,
    )
  })

  test("stops after that one message when Meta bills it", async () => {
    expect(await holdNoAdAutomatedSend(send())).toBe(false)
    const second = holdNoAdAutomatedSend(send())
    await vi.advanceTimersByTimeAsync(500)
    await status(billed)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await second).toBe(true)
    expect(await holdNoAdAutomatedSend(send())).toBe(true)
    expect(markPaidConversation).toHaveBeenCalledTimes(1)
  })

  test("a billed message overrides an earlier free one", async () => {
    await status(free)
    await status(billed)
    expect(await holdNoAdAutomatedSend(send())).toBe(true)
  })

  test("a status without a price decides nothing", async () => {
    await status(undefined)
    expect(redis.size).toBe(0)
  })

  test("goes on when Meta reports no bill in time (free, phone offline)", async () => {
    expect(await holdNoAdAutomatedSend(send())).toBe(false)
    const second = holdNoAdAutomatedSend(send())
    await vi.advanceTimersByTimeAsync(13_000)
    expect(await second).toBe(false)
    await status(billed)
    expect(await holdNoAdAutomatedSend(send())).toBe(true)
  })

  test("never messages an imported or long-silent customer", async () => {
    for (const lastIncomingMessageAt of [hoursAgo(1), hoursAgo(96), null]) {
      const props = send({ contactInbox: { ...hidden, lastIncomingMessageAt } })
      expect(await holdNoAdAutomatedSend(props)).toBe(true)
      expect(await willHoldNoAdAutomatedSend(props)).toBe(true)
    }
    expect(redis.size).toBe(0)
  })

  test("judges on a fresh contact inbox, not the job's snapshot", async () => {
    findByUncached.mockResolvedValue(hidden)
    const contactInbox = {
      ...hidden,
      id: "ci1",
      contactId: "ct1",
      lastIncomingMessageAt: null,
    }
    expect(await holdNoAdAutomatedSend(send({ contactInbox }))).toBe(false)
    expect(findByUncached).toHaveBeenCalledWith({
      where: { id: "ci1", contactId: "ct1" },
    })
  })

  test("a marked ad customer needs no probe inside 72 hours", async () => {
    const contactInbox = fromAd(hoursAgo(71))
    expect(await holdNoAdAutomatedSend(send({ contactInbox }))).toBe(false)
    expect(redis.size).toBe(0)
    expect(
      await holdNoAdAutomatedSend(send({ contactInbox: fromAd(hoursAgo(73)) })),
    ).toBe(true)
  })

  test("a bill stops the customer for 72 hours, or until a newer ad click", async () => {
    const paid = (hours: number) => ({
      id: "c1",
      additionalAttributes: { wesalPaidStopAt: hoursAgo(hours) },
    })
    expect(await holdNoAdAutomatedSend(send({ conversation: paid(48) }))).toBe(
      true,
    )
    expect(
      await holdNoAdAutomatedSend(
        send({ conversation: paid(48), contactInbox: fromAd() }),
      ),
    ).toBe(false)
    expect(
      await holdNoAdAutomatedSend(
        send({ conversation: paid(0.5), contactInbox: fromAd() }),
      ),
    ).toBe(true)
    expect(await holdNoAdAutomatedSend(send({ conversation: paid(80) }))).toBe(
      false,
    )
    expect(redis.has("wa-price-probe:c1")).toBe(true)
  })

  test("asking whether a reply would be held claims no probe", async () => {
    expect(await willHoldNoAdAutomatedSend(send())).toBe(false)
    expect(redis.size).toBe(0)
  })

  test("member sends, other channels and other workspaces are never held", async () => {
    const old = { ...hidden, lastIncomingMessageAt: null }
    for (const over of [
      { contactInbox: old, sentByUserId: "u1" },
      { contactInbox: { ...old, channel: "messenger" } },
      { contactInbox: old, workspaceId: "999" },
    ]) {
      expect(await holdNoAdAutomatedSend(send(over))).toBe(false)
    }
    vi.stubEnv("WA_NO_AD_STOP_WORKSPACE_IDS", "999")
    expect(
      await holdNoAdAutomatedSend(
        send({ contactInbox: old, workspaceId: "999" }),
      ),
    ).toBe(true)
  })

  describe("a workspace that sends no probe", () => {
    const stoppedNow = { workspaceId: afghan, conversationId: "c1" }

    beforeEach(() => {
      vi.stubEnv("WA_NO_AD_PROBE_OFF_WORKSPACE_IDS", ` 999, ${afghan}`)
    })

    test("sends nothing to a customer without an ad mark and stops the bot", async () => {
      expect(await willHoldNoAdAutomatedSend(send())).toBe(true)
      expect(markPaidConversation).not.toHaveBeenCalled()

      expect(await holdNoAdAutomatedSend(send())).toBe(true)
      expect(markPaidConversation).toHaveBeenCalledExactlyOnceWith(stoppedNow)
      expect(distributedStore.claimKey).not.toHaveBeenCalled()
      expect(redis.size).toBe(0)
    })

    test("holds the message even when the stop cannot be saved", async () => {
      markPaidConversation.mockRejectedValue(new Error("db down"))
      expect(await holdNoAdAutomatedSend(send())).toBe(true)
    })

    test("answers an ad customer, also while the ad mark is still being saved", async () => {
      expect(
        await holdNoAdAutomatedSend(send({ contactInbox: fromAd() })),
      ).toBe(false)

      await resumeAfterAdArrival({
        conversation: { id: "c1", workspaceId: afghan },
        inboxId: "11828647525199594",
        referral: { type: "ad", adId: "1" },
      } as never)
      expect(await willHoldNoAdAutomatedSend(send())).toBe(false)
      expect(await holdNoAdAutomatedSend(send())).toBe(false)
      expect(markPaidConversation).not.toHaveBeenCalled()
    })

    test("answers a customer Meta already reported as free", async () => {
      await status(free)
      expect(await holdNoAdAutomatedSend(send())).toBe(false)
    })

    test("leaves an imported customer unmarked", async () => {
      const contactInbox = { ...hidden, lastIncomingMessageAt: hoursAgo(1) }
      expect(await holdNoAdAutomatedSend(send({ contactInbox }))).toBe(true)
      expect(markPaidConversation).not.toHaveBeenCalled()
    })

    test("changes nothing for a no-ad-stop workspace that is not listed", async () => {
      vi.stubEnv("WA_NO_AD_PROBE_OFF_WORKSPACE_IDS", "999")
      expect(await holdNoAdAutomatedSend(send())).toBe(false)
      expect(redis.has("wa-price-probe:c1")).toBe(true)
      expect(markPaidConversation).not.toHaveBeenCalled()
    })
  })

  test("leaves a no-ad-stop workspace's flows to the price", () => {
    const additionalAttributes = { wesalPaidStopAt: hoursAgo(100) }
    expect(
      shouldSkipPaidFlowMessage({
        conversation: { workspaceId: afghan, additionalAttributes },
      }),
    ).toBe(false)
    expect(
      shouldSkipPaidFlowMessage({
        conversation: { workspaceId: "999", additionalAttributes },
      }),
    ).toBe(true)
  })

  describe("a stopped customer whose ad message arrives", () => {
    const attributes = { wesalPaidStopAt: hoursAgo(0.01), other: "kept" }
    const stopped = {
      id: "c1",
      workspaceId: afghan,
      botEnabled: false,
      botResumeAt: null,
      additionalAttributes: attributes,
    }
    const arrive = (over: Record<string, unknown> = {}) =>
      resumeAfterAdArrival({
        conversation: stopped,
        inboxId: "11828647525199594",
        referral: { type: "ad", adId: "1", adClickedAt: hoursAgo(0.02) },
        ...over,
      } as never)
    const bill = (messageCreatedAt?: Date) =>
      markConversationIfPaid({
        ...base,
        workspaceId: afghan,
        messageCreatedAt,
        pricing: billed,
      })

    beforeEach(() => {
      findLastByConversation.mockReset()
      findLastByConversation.mockResolvedValue([{ senderType: "bot" }])
      clearPaidConversation.mockReset()
      clearPaidConversation.mockResolvedValue({
        ...stopped,
        botEnabled: true,
        additionalAttributes: { other: "kept" },
      })
    })

    // The case behind this: the empty copy of an ad message was answered and
    // billed, and the real copy with its ad mark came a moment later.
    test("is answered again, and the bill of the earlier reply no longer counts", async () => {
      const firstReplyAt = new Date(now - 2000)
      await bill(firstReplyAt)
      expect(await willHoldNoAdAutomatedSend(send())).toBe(true)

      const conversation = await arrive()

      expect(clearPaidConversation).toHaveBeenCalledExactlyOnceWith({
        workspaceId: afghan,
        conversationId: "c1",
      })
      expect(conversation.botEnabled).toBe(true)
      expect(isPaidStoppedConversation(conversation)).toBe(false)

      // `delivered` for that first reply comes late, billed again.
      markPaidConversation.mockClear()
      await bill(firstReplyAt)
      await bill()
      expect(markPaidConversation).not.toHaveBeenCalled()
      expect(
        await holdNoAdAutomatedSend(
          send({
            conversation,
            contactInbox: fromAd(hoursAgo(0.02)),
          }) as never,
        ),
      ).toBe(false)
    })

    test("is stopped again when Meta bills a later message", async () => {
      await arrive()
      vi.advanceTimersByTime(60_000)
      await bill(new Date(now + 30_000))
      expect(markPaidConversation).toHaveBeenCalledTimes(1)
      expect(await willHoldNoAdAutomatedSend(send())).toBe(true)
    })

    test("stays with the employee who answered in the last day", async () => {
      findLastByConversation.mockResolvedValue([
        { senderType: "bot" },
        { senderType: "user" },
      ])
      expect(await arrive()).toBe(stopped)
      expect(clearPaidConversation).not.toHaveBeenCalled()
      expect(findLastByConversation).toHaveBeenCalledWith(
        "c1",
        expect.objectContaining({
          messageTypes: ["outgoing"],
          sinceTime: new Date(now - 24 * 3_600_000),
        }),
      )
    })

    test("is left alone without an ad mark, on the second number and in other workspaces", async () => {
      for (const over of [
        { referral: null },
        { referral: { type: "organic" } },
        { inboxId: "11829280854636310" },
        { conversation: { ...stopped, workspaceId: "999" } },
      ]) {
        await arrive(over)
      }
      expect(clearPaidConversation).not.toHaveBeenCalled()
      expect(redis.size).toBe(0)
    })

    test("costs an unstopped customer no database query", async () => {
      const conversation = { ...stopped, additionalAttributes: null }
      expect(await arrive({ conversation })).toBe(conversation)
      expect(findLastByConversation).not.toHaveBeenCalled()
      expect(clearPaidConversation).not.toHaveBeenCalled()
    })

    test("a failure never loses the customer's message", async () => {
      clearPaidConversation.mockRejectedValue(new Error("db down"))
      expect(await arrive()).toBe(stopped)
    })
  })
})

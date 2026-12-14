import { describe, expect, test, vi } from "vitest"

vi.mock("@chatbotx.io/database/repositories", () => ({
  createMessageRepository: vi.fn(),
  findConversationAIContextState: vi.fn(),
  getSafeSinceTime: vi.fn(),
}))
vi.mock("@chatbotx.io/worker-config", () => ({
  AIJobAction: { summarizeConversation: "summarizeConversation" },
  aiAgentQueue: { add: vi.fn() },
}))
vi.mock("../src/server/cache/ai-context-store", () => ({
  aiContextStore: {},
}))
vi.mock("../src/server/services/summarizer", () => ({
  summarizeConversation: vi.fn(),
}))

const { aiContextService } = await import(
  "../src/server/services/ai-context-service"
)
const { toAgentReadableCustomerText } = await import(
  "../src/server/services/placeholder-message-notes"
)

const UNAVAILABLE =
  "📩 وصلت رسالة لم يُظهر واتساب محتواها (افتحها من تطبيق واتساب للأعمال)"
const UNSUPPORTED =
  "📩 وصلت رسالة بنوع لا يدعمه واتساب للمنصات (افتحها من تطبيق واتساب للأعمال)"

describe("toAgentReadableCustomerText", () => {
  test("turns the WhatsApp 'content unavailable' label into a note", () => {
    const note = toAgentReadableCustomerText(UNAVAILABLE)
    expect(note).not.toContain("افتحها")
    expect(note).toContain("Never mention this note")
    expect(note).toContain("ad")
  })

  test("turns the WhatsApp 'unsupported type' label into a note", () => {
    const note = toAgentReadableCustomerText(` ${UNSUPPORTED}\n`)
    expect(note).not.toContain("افتحها")
    expect(note).toContain("Never mention this note")
  })

  test("leaves a customer's own words alone, even when they quote the label", () => {
    expect(toAgentReadableCustomerText("كم سعره")).toBe("كم سعره")
    const quoted = `قلت لي ${UNAVAILABLE}`
    expect(toAgentReadableCustomerText(quoted)).toBe(quoted)
  })
})

describe("aiContextService.mapContextToModelMessages", () => {
  test("gives the agent the note instead of the label, for text and parts", () => {
    const messages = aiContextService.mapContextToModelMessages([
      { role: "user", content: UNAVAILABLE, messageId: "1" },
      {
        role: "user",
        content: [{ type: "text", text: UNSUPPORTED }],
        messageId: "2",
      },
      { role: "assistant", content: UNAVAILABLE, messageId: "3" },
    ])
    expect(messages[0]).toEqual({
      role: "user",
      content: toAgentReadableCustomerText(UNAVAILABLE),
    })
    expect(messages[1]).toEqual({
      role: "user",
      content: [
        { type: "text", text: toAgentReadableCustomerText(UNSUPPORTED) },
      ],
    })
    // The agent's own past replies are replayed as written.
    expect(messages[2]).toEqual({ role: "assistant", content: UNAVAILABLE })
  })
})

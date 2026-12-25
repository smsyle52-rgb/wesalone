import { beforeEach, describe, expect, test, vi } from "vitest"

const { mockSendMessage, mockGetWhatsappClient } = vi.hoisted(() => {
  const sendMessageFn = vi.fn()
  return {
    mockSendMessage: sendMessageFn,
    mockGetWhatsappClient: vi.fn(() => ({ sendMessage: sendMessageFn })),
  }
})

vi.mock("../src/client", () => ({
  getWhatsappClient: mockGetWhatsappClient,
}))

vi.mock("../src/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))

const { sendFlowStep, sendMessage } = await import(
  "../src/handlers/message/outgoing-message"
)

const TEXT_LIMIT = 4096

const ctx = {
  auth: { metadata: { phoneNumber: { id: "pn-1" } } },
  integrationDetail: { registrationStatus: "registered" },
} as never
const contact = { id: "contact-1", sourceId: "84123456789" } as never

const branch = (index: number) =>
  [
    `🏪 اسم الفرع: صيدلية رقم ${index}`,
    `📍 العنوان: شارع ${index}، جوار الجولة، مقابل المحطة`,
    `📞 التواصل: 77000${String(index).padStart(4, "0")}`,
  ].join("\n")
const branches = Array.from({ length: 45 }, (_, index) => branch(index + 1))

const sendText = (text: string) =>
  sendMessage({
    ctx,
    data: { contact, message: { id: "msg-1", contentType: "text", text } },
  } as never)

const sentBodies = (): string[] =>
  mockSendMessage.mock.calls.map(([, , message]) => message.body)

describe("whatsapp text longer than one message", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let sent = 0
    mockSendMessage.mockImplementation(() => {
      sent += 1
      return Promise.resolve({ messages: [{ id: `wamid.${sent}` }] })
    })
  })

  test("sends a text that fits as one message, untouched", async () => {
    const text = ` ${"a".repeat(TEXT_LIMIT - 2)}\n`

    await sendText(text)

    expect(sentBodies()).toEqual([text])
  })

  test.each([
    ["divider lines", "\n➖➖➖\n"],
    ["blank lines", "\n\n"],
  ])("cuts a list between its entries at %s", async (_name, separator) => {
    const result = await sendText(branches.join(separator))

    const bodies = sentBodies()
    expect(bodies.length).toBeGreaterThan(1)
    expect(bodies.every((body) => body.length <= TEXT_LIMIT)).toBe(true)
    expect(bodies.flatMap((body) => body.split(separator))).toEqual(branches)
    expect(result).toEqual({
      messageIds: bodies.map((_body, index) => `wamid.${index + 1}`),
      sentCount: bodies.length,
    })
  })

  test("cuts at a line break when nothing separates the entries", async () => {
    const lines = Array.from(
      { length: 200 },
      (_, index) => `السطر رقم ${index + 1} من القائمة الطويلة`,
    )

    await sendText(lines.join("\n"))

    const bodies = sentBodies()
    expect(bodies.length).toBeGreaterThan(1)
    expect(bodies.every((body) => body.length <= TEXT_LIMIT)).toBe(true)
    expect(bodies.flatMap((body) => body.split("\n"))).toEqual(lines)
  })

  test("cuts a text without line breaks between words", async () => {
    const words = Array.from({ length: 1500 }, (_, index) => `كلمة${index}`)

    await sendText(words.join(" "))

    const bodies = sentBodies()
    expect(bodies.length).toBeGreaterThan(1)
    expect(bodies.every((body) => body.length <= TEXT_LIMIT)).toBe(true)
    expect(bodies.flatMap((body) => body.split(" "))).toEqual(words)
  })

  test("asks for a link preview only on the message with the link", async () => {
    await sendText(`${branches.join("\n\n")}\n\nhttps://example.com/branches`)

    const previews = mockSendMessage.mock.calls.map(
      ([, , message]) => message.preview_url,
    )
    expect(previews.at(-1)).toBe(true)
    expect(previews.slice(0, -1).some(Boolean)).toBe(false)
  })

  test("splits a long flow text too", async () => {
    await sendFlowStep({
      ctx,
      data: {
        contact,
        step: {
          stepType: "sendText",
          text: branches.join("\n\n"),
          buttons: [],
        },
      },
    } as never)

    const bodies = sentBodies()
    expect(bodies.length).toBeGreaterThan(1)
    expect(bodies.flatMap((body) => body.split("\n\n"))).toEqual(branches)
  })
})

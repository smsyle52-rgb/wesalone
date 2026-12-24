import type { ModelMessage } from "ai"
import { afterEach, describe, expect, test, vi } from "vitest"
import { correctCopiedPhoneNumbers } from "../src/integration/handlers/automated-response/copied-phone-numbers"

type Part = { type: string; text?: string; output?: unknown }

const INSTRUCTIONS = [
  "- صيدلية أ | المنصورة | wa.me/967772300951 - wa.me/967733515393",
  "- صيدلية ب | المكلا | wa.me/967777761950 - ثابت 05118240",
  "- صيدلية ج | السبعين | wa.me/967777418206",
  "- صيدلية د | حدة | wa.me/967774418206",
].join("\n")

async function* toStream(parts: Part[]): AsyncIterable<Part> {
  for (const part of parts) {
    yield await Promise.resolve(part)
  }
}

const run = async (
  parts: Part[],
  options: {
    instructions?: string
    messages?: ModelMessage[]
    onCorrected?: () => void
  } = {},
): Promise<Part[]> => {
  const result: Part[] = []
  for await (const part of correctCopiedPhoneNumbers(toStream(parts), {
    instructions: INSTRUCTIONS,
    messages: [],
    ...options,
  })) {
    result.push(part)
  }
  return result
}

/** What the customer reads when the model writes `text`. */
const reply = async (
  text: string,
  options?: Parameters<typeof run>[1],
): Promise<string> =>
  (await run([{ type: "text-delta", text }], options))
    .map((part) => part.text ?? "")
    .join("")

describe("correctCopiedPhoneNumbers", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test.each([
    ["a digit written twice", "9677733515393", "967733515393"],
    [
      "a digit written twice in a run of sevens",
      "9677777761950",
      "967777761950",
    ],
    ["a dropped digit", "96777761950", "967777761950"],
    ["one digit twice and another dropped", "967773351539", "967733515393"],
    ["a changed digit", "967733515398", "967733515393"],
  ])("puts right %s", async (_name, written, meant) => {
    expect(await reply(`📞 التواصل: wa.me/${written}`)).toBe(
      `📞 التواصل: wa.me/${meant}`,
    )
  })

  test("reports every corrected number", async () => {
    const onCorrected = vi.fn()

    await reply("wa.me/9677733515393 - wa.me/967772300951", { onCorrected })

    expect(onCorrected).toHaveBeenCalledTimes(1)
  })

  test("leaves a text whose numbers are all as given", async () => {
    const onCorrected = vi.fn()

    expect(await reply(INSTRUCTIONS, { onCorrected })).toBe(INSTRUCTIONS)
    expect(onCorrected).not.toHaveBeenCalled()
  })

  test("leaves a number that is as close to two given ones", async () => {
    // One digit dropped from either 967777418206 or 967774418206.
    expect(await reply("wa.me/96777418206")).toBe("wa.me/96777418206")
  })

  test.each([
    ["a price", "السعر 17000 ريال"],
    ["a landline", "ثابت 05118241"],
    ["another country's number", "966533515393"],
    ["a number that is nowhere near a given one", "967711223344"],
    ["a record id", "9677335153930001"],
    ["a number without its country code", "733515393"],
  ])("leaves %s", async (_name, text) => {
    expect(await reply(text)).toBe(text)
  })

  test("leaves the customer's own number, however close to a given one", async () => {
    const messages: ModelMessage[] = [
      { role: "user", content: "رقمي 967733515394" },
    ]

    expect(await reply("سجلت رقمك 967733515394", { messages })).toBe(
      "سجلت رقمك 967733515394",
    )
  })

  test("puts right a wrong number the customer quotes back", async () => {
    const messages: ModelMessage[] = [
      {
        role: "user",
        content: [{ type: "text", text: "wa.me/9677733515393 ما يفتح" }],
      },
    ]

    expect(await reply("wa.me/9677733515393", { messages })).toBe(
      "wa.me/967733515393",
    )
  })

  test("puts right a wrong number an earlier reply holds", async () => {
    const messages: ModelMessage[] = [
      { role: "assistant", content: "wa.me/9677733515393" },
      { role: "user", content: "كيف اتواصل معهم" },
    ]

    expect(await reply("wa.me/9677733515393", { messages })).toBe(
      "wa.me/967733515393",
    )
  })

  test("knows a number the instructions write with Arabic digits", async () => {
    const onCorrected = vi.fn()

    expect(
      await reply("967733515394", {
        instructions: "للتواصل: ٩٦٧٧٣٣٥١٥٣٩٤ أو 967733515393",
        onCorrected,
      }),
    ).toBe("967733515394")
    expect(onCorrected).not.toHaveBeenCalled()
  })

  test("reads a number that is cut between two deltas as one", async () => {
    const parts = await run([
      { type: "text-delta", text: "wa.me/96777" },
      { type: "text-delta", text: "33515" },
      { type: "text-delta", text: "393 - " },
      { type: "text-delta", text: "شكرًا" },
    ])

    expect(parts.map((part) => part.text).join("")).toBe(
      "wa.me/967733515393 - شكرًا",
    )
  })

  test("sends the last digits before the step ends, in order", async () => {
    const parts = await run([
      { type: "start-step" },
      { type: "text-delta", text: "wa.me/9677733515393" },
      { type: "finish-step" },
      { type: "text-delta", text: "17000" },
    ])

    expect(parts).toEqual([
      { type: "start-step" },
      { type: "text-delta", text: "wa.me/" },
      { type: "text-delta", text: "967733515393" },
      { type: "finish-step" },
      { type: "text-delta", text: "17000" },
    ])
  })

  test("checks an answer against what a tool returned before it", async () => {
    const parts = await run(
      [
        {
          type: "tool-result",
          output: { files: ["فرع عدن wa.me/967733515393"] },
        },
        { type: "text-delta", text: "wa.me/9677733515393" },
      ],
      { instructions: "ابحث عن الفرع" },
    )

    expect(parts.at(-1)?.text).toBe("967733515393")
  })

  test("passes the stream on untouched when the reply fixes are off", async () => {
    vi.stubEnv("WESAL_REPLY_FIXES", "off")

    expect(await reply("wa.me/9677733515393")).toBe("wa.me/9677733515393")
  })

  test("lets a stream error through", async () => {
    async function* failing(): AsyncIterable<Part> {
      yield await Promise.resolve({ type: "text-delta", text: "أهلًا 96" })
      throw new Error("429")
    }

    await expect(async () => {
      for await (const _part of correctCopiedPhoneNumbers(failing(), {
        instructions: INSTRUCTIONS,
        messages: [],
      })) {
        // Only the failure matters here.
      }
    }).rejects.toThrow("429")
  })
})

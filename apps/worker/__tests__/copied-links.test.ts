import type { ModelMessage } from "ai"
import { afterEach, describe, expect, test, vi } from "vitest"
import { correctCopiedLinks } from "../src/integration/handlers/automated-response/copied-links"

type Part = { type: string; text?: string; output?: unknown }

const PICTURES = "https://cdn.example.com/wesal-public-media-2939515/resort"
const INSTRUCTIONS = [
  "نتائج الفحص: https://prxyoil.com/index.php/proxy-results",
  "صفحتنا: https://facebook.com/Jarefresort، والكتالوج https://wa.me/c/967772300951",
].join("\n")

const catalog: Part = {
  type: "tool-result",
  output: `شاليه VIP — images: ${PICTURES}/chalet-vip-1.jpg ${PICTURES}/chalet-vip-2.jpg`,
}

async function* toStream(parts: Part[]): AsyncIterable<Part> {
  for (const part of parts) {
    yield await Promise.resolve(part)
  }
}

const run = async (
  parts: Part[],
  options: { messages?: ModelMessage[]; onCorrected?: () => void } = {},
): Promise<Part[]> => {
  const result: Part[] = []
  for await (const part of correctCopiedLinks(toStream(parts), {
    instructions: INSTRUCTIONS,
    messages: [],
    ...options,
  })) {
    result.push(part)
  }
  return result
}

/** What the customer reads when the model writes `text` after the tool call. */
const reply = async (
  text: string | string[],
  options?: Parameters<typeof run>[1],
): Promise<string> => {
  const deltas = [text]
    .flat()
    .map((delta) => ({ type: "text-delta", text: delta }))
  const parts = await run([catalog, ...deltas], options)
  return parts.map((part) => part.text ?? "").join("")
}

describe("correctCopiedLinks", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test.each([
    [
      "a digit in place of a letter",
      `${PICTURES.replace("wesal", "wes2l")}/chalet-vip-1.jpg`,
      `${PICTURES}/chalet-vip-1.jpg`,
    ],
    [
      "a name spelled the usual way",
      "https://proxyoil.com/index.php/proxy-results",
      "https://prxyoil.com/index.php/proxy-results",
    ],
    [
      "a changed letter in the page's own name",
      "https://facebook.com/Jarifresort",
      "https://facebook.com/Jarefresort",
    ],
    [
      "a dropped letter",
      `${PICTURES}/chalt-vip-2.jpg`,
      `${PICTURES}/chalet-vip-2.jpg`,
    ],
  ])("puts right %s", async (_name, written, meant) => {
    expect(await reply(`تفضل: ${written}`)).toBe(`تفضل: ${meant}`)
  })

  test("reports every corrected link, and none that is as given", async () => {
    const onCorrected = vi.fn()

    await reply(
      `${PICTURES}/chalet-vip-1.jpg ${PICTURES}/chalot-vip-2.jpg ${INSTRUCTIONS}`,
      { onCorrected },
    )

    expect(onCorrected).toHaveBeenCalledTimes(1)
  })

  test("keeps the text around a corrected link", async () => {
    const written = `![صورة](${PICTURES.replace("wesal", "wes2l")}/chalet-vip-1.jpg)`

    expect(
      await reply(`${written}\nصفحتنا https://facebook.com/Jarifresort.شكرًا`),
    ).toBe(
      `![صورة](${PICTURES}/chalet-vip-1.jpg)\nصفحتنا https://facebook.com/Jarefresort.شكرًا`,
    )
  })

  test.each([
    ["another picture's number", `${PICTURES}/chalet-vip-3.jpg`],
    [
      "a link that is as close to two given ones",
      `${PICTURES}/chalet-vip-.jpg`,
    ],
    ["a phone number in a link", "https://wa.me/c/967772300952"],
    ["a link that is nowhere near a given one", "https://wesal.one/pricing"],
    ["a text without a link", "the http protocol, htt and h"],
  ])("leaves %s", async (_name, text) => {
    expect(await reply(text)).toBe(text)
  })

  test("leaves a page of another name that the conversation holds", async () => {
    const earlier = `${PICTURES}/chalet-vipa-1.jpg`
    const messages: ModelMessage[] = [{ role: "assistant", content: earlier }]

    expect(await reply(earlier, { messages })).toBe(earlier)
  })

  test("puts right a wrong address an earlier reply holds", async () => {
    const wrong = `${PICTURES.replace("wesal", "wes2l")}/chalet-vip-1.jpg`
    const messages: ModelMessage[] = [{ role: "assistant", content: wrong }]

    expect(await reply(wrong, { messages })).toBe(
      `${PICTURES}/chalet-vip-1.jpg`,
    )
  })

  test("reads a link that is cut between deltas as one", async () => {
    const wrong = `${PICTURES.replace("wesal", "wes2l")}/chalet-vip-1.jpg`

    for (const size of [1, 2, 3, 7, 20]) {
      const deltas = `تفضل ${wrong} وهذا`.match(
        new RegExp(`.{1,${size}}`, "gu"),
      )
      expect(await reply(deltas ?? [])).toBe(
        `تفضل ${PICTURES}/chalet-vip-1.jpg وهذا`,
      )
    }
  })

  test("sends the link before the step ends, in order", async () => {
    const parts = await run([
      { type: "text-delta", text: "صفحتنا https://facebook.com/Jarifresort" },
      { type: "finish-step" },
    ])

    expect(parts).toEqual([
      { type: "text-delta", text: "صفحتنا " },
      { type: "text-delta", text: "https://facebook.com/Jarefresort" },
      { type: "finish-step" },
    ])
  })

  test("passes the stream on untouched when the reply fixes are off", async () => {
    vi.stubEnv("WESAL_REPLY_FIXES", "off")

    expect(await reply("https://facebook.com/Jarifresort")).toBe(
      "https://facebook.com/Jarifresort",
    )
  })
})

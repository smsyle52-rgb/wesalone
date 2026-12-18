import { afterEach, describe, expect, test, vi } from "vitest"
import {
  processStreamingText,
  processTextForImagesAndLinks,
  toFinalStepTextStream,
  toStepSeparatedTextStream,
} from "../src/core/stream"

function streamParts(parts: { type: string; text?: string }[]) {
  return ReadableStream.from(parts)
}

async function collect(stream: AsyncIterable<string>) {
  let text = ""
  for await (const delta of stream) {
    text += delta
  }
  return text
}

describe("stream text processing", () => {
  test("keeps image URLs at their text position", () => {
    const parts = processTextForImagesAndLinks(
      [
        "1. *Áo sơ mi nam*",
        "- *Giá:* 340.000đ",
        "https://cdn.example.com/white-shirt.jpg",
        "",
        "2. *Áo thun Navy*",
        "- *Giá:* 230.000đ",
        "https://cdn.example.com/navy-shirt.png",
      ].join("\n"),
    )

    expect(parts).toEqual([
      "1. Áo sơ mi nam\n- Giá: 340.000đ",
      "https://cdn.example.com/white-shirt.jpg",
      "2. Áo thun Navy\n- Giá: 230.000đ",
      "https://cdn.example.com/navy-shirt.png",
    ])
  })

  test("removes markdown emphasis from text parts", () => {
    const parts = processTextForImagesAndLinks(
      "1. **Áo sơ mi nam**\n- *Giá:* 340.000đ",
    )

    expect(parts).toEqual(["1. Áo sơ mi nam\n- Giá: 340.000đ"])
  })

  test("separates text written before and after a tool call", async () => {
    const stream = toStepSeparatedTextStream(
      streamParts([
        { type: "start-step" },
        { type: "text-delta", text: "I'll record your refund request." },
        { type: "tool-call" },
        { type: "tool-result" },
        { type: "finish-step" },
        { type: "start-step" },
        { type: "text-delta", text: "I've noted" },
        { type: "text-delta", text: " your refund request." },
        { type: "finish-step" },
      ]),
    )
    const segments: string[] = []

    const { fullText } = await processStreamingText(stream, (segment) => {
      segments.push(segment)
      return Promise.resolve()
    })

    expect(fullText).toBe(
      "I'll record your refund request.\n\nI've noted your refund request.",
    )
    expect(segments).toEqual([
      "I'll record your refund request.",
      "I've noted your refund request.",
    ])
  })

  test("adds no break when only one step has text", async () => {
    const text = await collect(
      toStepSeparatedTextStream(
        streamParts([
          { type: "start-step" },
          { type: "tool-call" },
          { type: "finish-step" },
          { type: "start-step" },
          { type: "text-delta", text: "Your order ships " },
          { type: "text-delta", text: "tomorrow." },
          { type: "finish-step" },
          { type: "start-step" },
          { type: "finish-step" },
        ]),
      ),
    )

    expect(text).toBe("Your order ships tomorrow.")
  })

  test("sends text written before a tool call only after the tool ran", async () => {
    const events: string[] = []
    const runTool = () => {
      events.push("tool executed")
      return Promise.resolve()
    }
    async function* parts() {
      yield { type: "start-step" }
      yield { type: "text-delta", text: "Checking.\n\nOne moment" }
      await runTool()
      yield { type: "tool-result" }
      yield { type: "finish-step" }
      yield { type: "start-step" }
      yield { type: "text-delta", text: "Done." }
      events.push("next step text")
      yield { type: "finish-step" }
    }

    await processStreamingText(
      toStepSeparatedTextStream(parts()),
      (segment) => {
        events.push(`send: ${segment}`)
        return Promise.resolve()
      },
    )

    expect(events).toEqual([
      "send: Checking.",
      "tool executed",
      "send: One moment",
      "next step text",
      "send: Done.",
    ])
  })
})

describe("toFinalStepTextStream", () => {
  test("drops prose written before a tool call", async () => {
    const text = await collect(
      toFinalStepTextStream(
        streamParts([
          { type: "start-step" },
          { type: "text-delta", text: "I'll analyze your image." },
          { type: "tool-call" },
          { type: "tool-result" },
          { type: "finish-step" },
          { type: "start-step" },
          { type: "text-delta", text: '{"messages":' },
          { type: "text-delta", text: "[]}" },
          { type: "finish-step" },
        ]),
      ),
    )

    expect(text).toBe('{"messages":[]}')
  })

  test("returns the whole text when the model never calls a tool", async () => {
    const text = await collect(
      toFinalStepTextStream(
        streamParts([
          { type: "start-step" },
          { type: "text-delta", text: "Hello " },
          { type: "text-delta", text: "there." },
          { type: "finish-step" },
        ]),
      ),
    )

    expect(text).toBe("Hello there.")
  })

  test("yields nothing when the final step has no text", async () => {
    const text = await collect(
      toFinalStepTextStream(
        streamParts([
          { type: "start-step" },
          { type: "text-delta", text: "Let me check." },
          { type: "tool-call" },
          { type: "finish-step" },
          { type: "start-step" },
          { type: "finish-step" },
        ]),
      ),
    )

    expect(text).toBe("")
  })
})

// Regression guards for the three Wesal fixes. Every case below is real text
// taken from a merchant's live WhatsApp conversation on 27 Aug 2026.
describe("Arabic reply fixes (WESAL_REPLY_FIXES)", () => {
  const PLAY_URL =
    "https://play.google.com/store/apps/details?id=com.bunyan.sanaa.byhands"

  // biome-ignore lint/suspicious/useAwait: processStreamingText takes an AsyncIterable; a fixed list of chunks has nothing to await.
  async function* streamOf(chunks: string[]) {
    for (const chunk of chunks) {
      yield chunk
    }
  }

  test("a link followed straight by an Arabic word stays a working link", () => {
    // The model emitted the URL and then restarted its answer with no space.
    // Upstream swallowed "تقدر" into the href and the customer got a dead link.
    const parts = processTextForImagesAndLinks(`${PLAY_URL}تقدر تحمّل التطبيق`)

    expect(parts[0]).toBe(PLAY_URL)
  })

  test("query strings still survive", () => {
    const parts = processTextForImagesAndLinks(
      "https://example.com/a?b=1&c=2 التفاصيل هنا",
    )

    expect(parts[0]).toBe("https://example.com/a?b=1&c=2")
  })

  test("the same answer emitted twice in one reply is sent once", async () => {
    const sent: string[] = []
    const answer = "عنواننا في صنعاء — جولة ريماس، جوار شواية العولقي"
    const closing = "إذا عندك أي استفسار آخر أنا في الخدمة"

    const { messageCount } = await processStreamingText(
      streamOf([answer, "\n\n", closing, answer, "\n\n", closing]),
      (_segment, parts) => {
        sent.push(...parts)
        return Promise.resolve()
      },
    )

    expect(sent).toEqual([answer, closing])
    expect(messageCount).toBe(2)
  })

  test("a genuinely different second paragraph is still sent", async () => {
    const sent: string[] = []

    await processStreamingText(
      streamOf(["سعر القميص 5000 ريال", "\n\n", "والتوصيل خلال يومين"]),
      (_segment, parts) => {
        sent.push(...parts)
        return Promise.resolve()
      },
    )

    expect(sent).toEqual(["سعر القميص 5000 ريال", "والتوصيل خلال يومين"])
  })

  test("a reply is never emptied — the first part always passes", async () => {
    const sent: string[] = []
    const only = "تم تحويل حالتك للموظف المختص"

    const { messageCount } = await processStreamingText(
      streamOf([only, "\n\n", only, "\n\n", only]),
      (_segment, parts) => {
        sent.push(...parts)
        return Promise.resolve()
      },
    )

    expect(sent).toEqual([only])
    expect(messageCount).toBe(1)
  })

  // Both cases below are verbatim production messages from 31 Aug 2026, after
  // the first dedupe shipped. The answer is welded to itself inside ONE
  // segment — no blank line — so nothing had been sent yet to compare against.
  test("an answer welded to itself in one segment is sent once", async () => {
    const sent: string[] = []
    const answer =
      "أهلاً بك، فول الثريا متوفر كرتون (24 علبة)، والأسعار تتحدث باستمرار ومندوب المبيعات بيعطيك السعر النهائي.\nكم الكمية (الكراتين) اللي تحتاجها؟"

    await processStreamingText(streamOf([answer, answer]), (_s, parts) => {
      sent.push(...parts)
      return Promise.resolve()
    })

    expect(sent).toEqual([answer])
  })

  test("a welded repeat with no line break at all is sent once", async () => {
    const sent: string[] = []
    const answer =
      "وصلت للأخ محمود وبنعدلها في الطباعة القادمة بإذن الله لتكون أوضح للجميع. تسلم وما قصرت."

    await processStreamingText(
      streamOf([`${answer} ${answer}`]),
      (_s, parts) => {
        sent.push(...parts)
        return Promise.resolve()
      },
    )

    expect(sent).toEqual([answer])
  })

  test("a reply that legitimately repeats a phrase is left whole", async () => {
    const sent: string[] = []
    // The catalogue answer repeats "متوفر عندنا" but is not a duplicate.
    const answer =
      "متوفر عندنا زيت الباشا وزيت الثريا. ومتوفر عندنا كذلك زيت نارجيل، أي واحد تحب؟"

    await processStreamingText(streamOf([answer]), (_s, parts) => {
      sent.push(...parts)
      return Promise.resolve()
    })

    expect(sent).toEqual([answer])
  })
})

describe("inline web links (WESAL_INLINE_TEXT_LINKS)", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const branch = [
    "🏪 اسم الفرع: صيدلية النجاة",
    "📍 العنوان: الشرج / مقابل الهايبر",
    "📞 التواصل: https://wa.me/967773842170 - ثابت 05306285",
  ].join("\n")

  test("keeps a branch and its WhatsApp link in one message", () => {
    vi.stubEnv("WESAL_INLINE_TEXT_LINKS", "on")

    expect(processTextForImagesAndLinks(branch)).toEqual([branch])
  })

  test("still splits the link out when the switch is off", () => {
    expect(processTextForImagesAndLinks(branch)).toContain(
      "https://wa.me/967773842170",
    )
  })

  test("still sends an image link as its own part", () => {
    vi.stubEnv("WESAL_INLINE_TEXT_LINKS", "on")

    expect(
      processTextForImagesAndLinks(
        "صورة المنتج https://cdn.example.com/oil.jpg السعر 10000",
      ),
    ).toEqual(["صورة المنتج", "https://cdn.example.com/oil.jpg", "السعر 10000"])
  })

  test("keeps a space between a link and an Arabic word glued to it", () => {
    vi.stubEnv("WESAL_INLINE_TEXT_LINKS", "on")

    expect(
      processTextForImagesAndLinks(
        "شوف النتائج https://prxyoil.com/index.php/proxy-resultsتقدر",
      ),
    ).toEqual(["شوف النتائج https://prxyoil.com/index.php/proxy-results تقدر"])
  })
})

describe("whole-reply messages (WESAL_SPLIT_PARAGRAPHS)", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  // biome-ignore lint/suspicious/useAwait: a fixed list of chunks has nothing to await.
  async function* chunks(list: string[]) {
    for (const chunk of list) {
      yield chunk
    }
  }

  const reply = [
    "🌿 فوائد زيت PROXY® الأفغاني الأصلي 🌿",
    "✨ ينعم الشعر ويمنحه لمعانًا طبيعيًا.",
    "",
    "📸 شوف بنفسك تجارب ونتائج العملاء 👇🔥",
    "https://prxyoil.com/index.php/proxy-results",
  ].join("\n")

  test("sends the reply as one message when the switch is off", async () => {
    vi.stubEnv("WESAL_SPLIT_PARAGRAPHS", "off")
    vi.stubEnv("WESAL_INLINE_TEXT_LINKS", "on")
    const sent: string[] = []

    const { messageCount } = await processStreamingText(
      chunks([reply.slice(0, 40), reply.slice(40)]),
      (_segment, parts) => {
        sent.push(...parts)
        return Promise.resolve()
      },
    )

    expect(messageCount).toBe(1)
    expect(sent).toEqual([reply])
  })

  test("still splits at blank lines by default", async () => {
    const sent: string[] = []

    await processStreamingText(chunks([reply]), (_segment, parts) => {
      sent.push(...parts)
      return Promise.resolve()
    })

    expect(sent.length).toBeGreaterThan(1)
  })
})

import { describe, expect, test } from "vitest"
import {
  showsThinking,
  withoutLeakedThinking,
} from "../src/integration/handlers/automated-response/leaked-thinking"

describe("showsThinking", () => {
  test.each([
    'العميل يسأل عن السعر ("من كم").\nالتعليمات:\n- سعر واحد فقط في كل رد.\nسعره خمسين ريال',
    "سأل العميل عن الفروع ولم يحدد مدينته.سعره خمسين ريال",
    "السياق: العميل من المدينة وسأل عن الفروع.\nالرد: هذي فروعنا",
    'الإدخال: "تمام"\nالتعليمات:\n- كلمتين فقط.\nعلى الرحب',
    "السؤال عن السعر. سياق المحادثة لا يذكر المدينة.\nقواعد السعر:\n- لا تسأل.\nسعره خمسين ريال",
    "Context: The user asked about the price. According to instructions:\n- one price only",
    "The user sent an order.\nWait, let's check the rules for orders:\nنستقبل الطلبات في الفرع",
    "The search result gives the exact answer: ... And rule: one line only.",
    "صورة غامضة: اسأله.\nLet's keep it short.\nWait, rule says: one question.\nوش تقصد بالصورة؟",
    "<think>They want the price</think> 50",
  ])("spots a model thinking out loud: %s", (text) => {
    expect(showsThinking(text)).toBe(true)
  })

  test.each([
    "سعره خمسين ريال 🌿",
    "الأفضل تستخدمه لحاله حسب التعليمات المكتوبة على العبوة",
    "تقدر تشوف تجارب العملاء هنا، والعميل يستلم طلبه خلال يومين",
    "لازم تلتزم بقواعد الاستخدام، وإذا عندك حساسية اسأل طبيبك",
    "هذي فروعنا:\n📍 العنوان: شارع المطار\n📞 التواصل: https://wa.me/967700000000",
    "Let me check: your order leaves today and the customer service team will call you.",
    "Follow the instructions on the box and you should use it twice a week.",
  ])("lets an ordinary answer through: %s", (text) => {
    expect(showsThinking(text)).toBe(false)
  })
})

test("withoutLeakedThinking drops only the agent's leaked messages", () => {
  const customer = { role: "user" as const, content: "العميل سأل قبل شوي" }
  const answer = { role: "assistant" as const, content: "سعره خمسين ريال" }

  expect(
    withoutLeakedThinking([
      customer,
      {
        role: "assistant",
        content: "العميل سأل عن السعر. التعليمات: سطر واحد",
      },
      answer,
    ]),
  ).toEqual([customer, answer])
})

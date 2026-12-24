import type { ModelMessage } from "ai"

const HARAKAT = /[\u0640\u064b-\u0652]/g
const ALEF_FORMS = /[أإآ]/g

/** The customer or the conversation spoken about, in a message to them. */
const ABOUT_THE_CUSTOMER = [
  /(?:العميل|الزبون|المستخدم) (?:هنا |الان |قد |ايضا )?(?:سال|يسال|ذكر|يذكر|قال|يقول|ارسل|استفسر|يستفسر|يريد|يطلب|كتب|يقصد|حدد|كرر|يكرر|لم )/,
  /(?:سال|يسال|استفسر|يستفسر|ذكر|سؤال|استفسار|رسالة|رسائل|محافظة) (?:العميل|الزبون|المستخدم)/,
  /(?:رد|ذكر|سال|ارسل) المساعد|سياق المحادثة|المحادثة السابقة/,
  /\b(?:the|this) (?:user|customer|client)(?:['’]s)? (?:is|has|was|just|now|asked|asks|says|said|wants|sent|wrote|mentioned|provided|did|didn|hasn|message|question|location)\b/i,
]

/** What the model was given to work with, which a customer never hears about. */
const ABOUT_ITS_INSTRUCTIONS = [
  /(?:حسب|بحسب|وفق|وفقا|بناء على|راجع|نراجع|لنراجع|نتبع) (?:ال|لل)?(?:تعليمات|قواعد|قاعدة|اشتراطات|توجيهات)/,
  /(?:تعليمات|قواعد|قاعدة|القاعدة|الاشتراطات|السياق|الاسلوب|النية|الشروط)(?: [^\s:]+)? ?(?::|تقول|تمنع)/,
  /\b(?:according to|per|based on|check|follow|following|verify) (?:the |these |my |our )?(?:\w+ )?(?:instructions?|rules?|guidelines?|system prompt)\b/i,
  /\b(?:instructions?|rules?|system prompt) ?(?::|says?|states?|specif)/i,
  /\b(?:search|retrieved|knowledge base) (?:results?|text)\b/i,
]

/** The model working out what to write. */
const ABOUT_THE_REPLY = [
  /(?:لكن انتظر|انتظر،|دعونا|دعنا|خلونا|لنطبق|لنكتب|لنصيغ|نصيغ|اذن الرد|اذن نرد|الرد (?:يجب|سيكون|المناسب|الانسب)|يجب ان (?:ارد|نرد|يكون الرد)|بما ان (?:السؤال|العميل|الموقع))/,
  /\bwait, |\blet['’]s (?:check|verify|write|use|keep|see|phrase|formulate|look|make|draft|ask|add)\b|\blet me (?:check|think|verify|see|draft|formulate)\b/i,
  /\b(?:i|we|response|reply|answer) (?:should|must|need to) (?:be|answer|reply|respond|ask|check|use)\b/i,
]

/** An order meant for the agent, copied out of its instructions. */
const ORDER_TO_THE_AGENT = [
  /ابحث عن «[^»]+»،? و?ارسل/,
  /ارسل(?:ه|ها) كامل(?:ا|ة)?،? كما (?:هو|هي)/,
  /(?:فروع|سعر) محافظته(?![\u0621-\u064a])/,
  /(?:المحافظة معروفة|الموقع معروف|الموقع غير معروف) ?[:(]/,
  /\b(?:image_reader|search_knowledge_base|apply_ai_agent_actions)\b|السياق الحالي/,
]

const THINKING_TAG = /<\/?think(?:ing)?>|^\s*(?:thought|thinking)\s*[:\n]/i

/** No answer opens by naming its input, its sources or what was asked. */
const OPENS_WITH_NOTES =
  /^[\s"'«*•-]*(?:(?:السياق|الادخال|المدخل|التحليل|النية|التعليمات|الكلمات المفتاحية)\s*:|context(?: says)?\s*:|the (?:search|retrieved|knowledge base) (?:results?|text)\b)/i
const OPENING_LENGTH = 24

const matchesAny = (text: string, patterns: readonly RegExp[]): boolean =>
  patterns.some((pattern) => pattern.test(text))

/**
 * Wesal: true for a text in which a model thinks out loud instead of answering.
 *
 * A thinking model sometimes skips its own thinking channel and writes the
 * draft into the answer: what the customer asked, which rules apply, then the
 * reply. On 24 Dec 2026 gemini-3-flash did so in 124 of 5,003 answers of one
 * shop, and its customers read the agent's instructions; a model without
 * thinking sent one of them as the answer. One sign alone can be a normal
 * sentence, so it takes two kinds of them, an opening that speaks about the
 * customer, or an order that only the agent can have been given.
 */
export const showsThinking = (text: string): boolean => {
  const plain = text.replace(HARAKAT, "").replace(ALEF_FORMS, "ا")
  if (
    THINKING_TAG.test(plain) ||
    OPENS_WITH_NOTES.test(plain) ||
    matchesAny(plain, ORDER_TO_THE_AGENT) ||
    matchesAny(plain.slice(0, OPENING_LENGTH), ABOUT_THE_CUSTOMER)
  ) {
    return true
  }
  const signs = [
    ABOUT_THE_CUSTOMER,
    ABOUT_ITS_INSTRUCTIONS,
    ABOUT_THE_REPLY,
  ].filter((patterns) => matchesAny(plain, patterns))
  return signs.length > 1
}

/**
 * The conversation without the agent's messages that showed its thinking: a
 * model that sees one in the history writes the next answer the same way.
 */
export const withoutLeakedThinking = (
  messages: ModelMessage[],
): ModelMessage[] =>
  messages.filter(
    ({ content, role }) =>
      !(
        role === "assistant" &&
        typeof content === "string" &&
        showsThinking(content)
      ),
  )

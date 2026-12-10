import { stepTypes } from "@chatbotx.io/flow-config"

/**
 * Wesal: a flow step's buttons and list rows cannot cross the WhatsApp Web
 * bridge, so the bridge sends them as a numbered list under the text and the
 * contact answers with the number (or the title). This is the one place that
 * decides which entries are numbered and in which order: the sender renders
 * them, and the worker maps a typed reply back to the same entry.
 */
export type WaBridgeChoice = { id: string; label: string }

type LooseStep = {
  stepType?: unknown
  buttons?: unknown
  options?: unknown
}

type LooseEntry = {
  id?: unknown
  label?: unknown
  title?: unknown
  beforeStep?: unknown
}

/** A link button opens its URL: it is printed with the URL, never numbered. */
export const waBridgeButtonUrl = (button: {
  beforeStep?: unknown
}): string | null => {
  const url = (button.beforeStep as { url?: unknown } | null | undefined)?.url
  return typeof url === "string" && url ? url : null
}

const asEntries = (value: unknown): LooseEntry[] =>
  Array.isArray(value) ? (value as LooseEntry[]) : []

export const waBridgeStepChoices = (
  step: LooseStep | null | undefined,
): WaBridgeChoice[] => {
  if (!step) {
    return []
  }
  if (step.stepType === stepTypes.enum.whatsappOptionList) {
    return asEntries(step.options).flatMap((option) =>
      typeof option.id === "string" && typeof option.title === "string"
        ? [{ id: option.id, label: option.title }]
        : [],
    )
  }
  return asEntries(step.buttons).flatMap((button) =>
    typeof button.id === "string" &&
    typeof button.label === "string" &&
    !waBridgeButtonUrl(button)
      ? [{ id: button.id, label: button.label }]
      : [],
  )
}

const DIGITS: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
}
const EASTERN_DIGIT = /[٠-٩۰-۹]/g
const CHOICE_NUMBER = /^(\d{1,2})\s*[.)-]?$/
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu
const ALEF = /[أإآ]/g
const TEH_MARBUTA = /ة/g
const ALEF_MAKSURA = /ى/g

const normalizeLabel = (value: string): string =>
  value
    .replace(EASTERN_DIGIT, (digit) => DIGITS[digit] ?? digit)
    .replace(ALEF, "ا")
    .replace(TEH_MARBUTA, "ه")
    .replace(ALEF_MAKSURA, "ي")
    .replace(NOT_LETTER_OR_DIGIT, "")
    .toLowerCase()

/** The choice a typed reply picks: its number in the list, or its exact title. */
export const pickWaBridgeChoice = (
  choices: readonly WaBridgeChoice[],
  text: string | null | undefined,
): WaBridgeChoice | null => {
  const typed = (text ?? "")
    .trim()
    .replace(EASTERN_DIGIT, (digit) => DIGITS[digit] ?? digit)
  if (!(typed && choices.length)) {
    return null
  }
  const number = CHOICE_NUMBER.exec(typed)?.[1]
  if (number) {
    return choices[Number(number) - 1] ?? null
  }
  const wanted = normalizeLabel(typed)
  if (!wanted) {
    return null
  }
  return (
    choices.find((choice) => normalizeLabel(choice.label) === wanted) ?? null
  )
}

/** The numbered lines the bridge prints for a step's choices. */
export const waBridgeChoiceLines = (
  choices: readonly WaBridgeChoice[],
): string[] => choices.map((choice, index) => `${index + 1}. ${choice.label}`)

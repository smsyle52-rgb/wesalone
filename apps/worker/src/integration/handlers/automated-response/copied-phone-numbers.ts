import type { ModelMessage } from "ai"

/** International numbers have up to 15 digits; longer runs are record ids. */
const NUMBERS = /(?<!\d)\d{9,15}(?!\d)/g
const LAST_DIGITS = /\d+$/
const ARABIC_DIGITS = /[٠-٩۰-۹]/g

/** Only a number written with its country code replaces another one. */
const MIN_FULL_NUMBER_LENGTH = 11
/** A slip leaves the start alone; with another country code it is no slip. */
const SAME_START_LENGTH = 3
const MAX_SLIPS = 2

type ReplyStreamPart = { type: string; text?: string; output?: unknown }

type CopiedPhoneNumbersOptions = {
  /**
   * The agent's own instructions, with their fields filled in. Not the
   * conversation summary: it can hold a wrong number from an earlier reply.
   */
  instructions: string
  /** The conversation the model answers. */
  messages: ModelMessage[]
  onCorrected?: () => void
}

/**
 * Wesal: passes a reply's stream on with the phone numbers the model copied
 * wrong put right.
 *
 * A model copying a list of numbers sometimes repeats or drops a digit. On
 * 24 Dec 2026 gemini-3-flash put one 7 too many into two of a shop's 57 branch
 * numbers, in about a third of the replies that listed them, and the customer
 * got a WhatsApp link that does not open. No wording in the instructions cured
 * it, so a reply's numbers are checked against the texts they were copied from:
 * the instructions and what the tools returned. `WESAL_REPLY_FIXES=off` switches
 * it off with the other reply fixes.
 */
export async function* correctCopiedPhoneNumbers<Part extends ReplyStreamPart>(
  stream: AsyncIterable<Part>,
  options: CopiedPhoneNumbersOptions,
): AsyncIterable<Part> {
  if (process.env.WESAL_REPLY_FIXES === "off") {
    yield* stream
    return
  }

  const trusted = new Set(findNumbers(options.instructions))
  const customers = new Set(
    options.messages
      .filter(({ role }) => role === "user")
      .flatMap(({ content }) => findNumbers(toText(content))),
  )
  const correct = (text: string): string =>
    text.replace(NUMBERS, (written) => {
      const meant = findMeantNumber(written, trusted, customers)
      if (meant !== written) {
        options.onCorrected?.()
      }
      return meant
    })

  // A number can be cut between two deltas: its digits wait for the rest.
  let lastDelta: Part | undefined
  let heldDigits = ""

  for await (const part of stream) {
    if (part.type === "text-delta" && part.text) {
      const text = heldDigits + part.text
      heldDigits = text.match(LAST_DIGITS)?.[0] ?? ""
      lastDelta = part
      const ready = text.slice(0, text.length - heldDigits.length)
      if (ready) {
        yield { ...part, text: correct(ready) }
      }
      continue
    }
    if (lastDelta && heldDigits) {
      yield { ...lastDelta, text: correct(heldDigits) }
      heldDigits = ""
    }
    if (part.type === "tool-result") {
      for (const number of findNumbers(toText(part.output))) {
        trusted.add(number)
      }
    }
    yield part
  }

  if (lastDelta && heldDigits) {
    yield { ...lastDelta, text: correct(heldDigits) }
  }
}

const toText = (value: unknown): string =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "")

const findNumbers = (text: string): string[] => {
  // Both blocks of Arabic digits start at a multiple of 16.
  const latin = text.replace(ARABIC_DIGITS, (digit) =>
    String(digit.charCodeAt(0) % 16),
  )
  return latin.match(NUMBERS) ?? []
}

const findMeantNumber = (
  written: string,
  trusted: ReadonlySet<string>,
  customers: ReadonlySet<string>,
): string => {
  if (trusted.has(written)) {
    return written
  }
  let meant: string | undefined
  let fewestSlips = MAX_SLIPS + 1
  for (const number of trusted) {
    if (!isSameKindOfNumber(written, number)) {
      continue
    }
    const slips = countSlips(written, number)
    if (slips < fewestSlips) {
      fewestSlips = slips
      meant = number
    } else if (slips === fewestSlips) {
      // As close to two numbers: nobody can tell which one was meant.
      meant = undefined
    }
  }
  if (!meant) {
    return written
  }
  // A customer's own number may be a digit away from a trusted one. With a digit
  // too many or too few it is an earlier slip, quoted back to us.
  const isCustomersOwn =
    customers.has(written) && written.length === meant.length
  return isCustomersOwn ? written : meant
}

const isSameKindOfNumber = (written: string, number: string): boolean =>
  number.length >= MIN_FULL_NUMBER_LENGTH &&
  Math.abs(number.length - written.length) <= MAX_SLIPS &&
  number.slice(0, SAME_START_LENGTH) === written.slice(0, SAME_START_LENGTH)

/** Digits added, dropped or changed between two numbers (edit distance). */
const countSlips = (written: string, number: string): number => {
  let previous = Array.from({ length: number.length + 1 }, (_, index) => index)
  for (const [row, writtenDigit] of [...written].entries()) {
    const current = [row + 1]
    for (const [column, digit] of [...number].entries()) {
      current.push(
        Math.min(
          (previous[column + 1] ?? 0) + 1,
          (current[column] ?? 0) + 1,
          (previous[column] ?? 0) + (digit === writtenDigit ? 0 : 1),
        ),
      )
    }
    previous = current
  }
  return previous.at(-1) ?? 0
}

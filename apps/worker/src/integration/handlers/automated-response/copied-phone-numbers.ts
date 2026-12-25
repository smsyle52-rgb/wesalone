import type { ModelMessage } from "ai"
import {
  correctCopiedText,
  findMeantText,
  type ReplyStreamPart,
  toText,
} from "./copied-text"

/** International numbers have up to 15 digits; longer runs are record ids. */
const NUMBERS = /(?<!\d)\d{9,15}(?!\d)/g
const LAST_DIGITS = /\d+$/
const ARABIC_DIGITS = /[٠-٩۰-۹]/g

/** Only a number written with its country code replaces another one. */
const MIN_FULL_NUMBER_LENGTH = 11
/** A slip leaves the start alone; with another country code it is no slip. */
const SAME_START_LENGTH = 3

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

  yield* correctCopiedText(stream, {
    correct: (text) =>
      text.replace(NUMBERS, (written) => {
        const meant = findMeantNumber(written, trusted, customers)
        if (meant !== written) {
          options.onCorrected?.()
        }
        return meant
      }),
    heldFrom: (text) => LAST_DIGITS.exec(text)?.index ?? text.length,
    onToolOutput: (output) => {
      for (const number of findNumbers(output)) {
        trusted.add(number)
      }
    },
  })
}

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
  const meant = findMeantText(
    written,
    [...trusted].filter((number) => isSameKindOfNumber(written, number)),
  )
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
  number.slice(0, SAME_START_LENGTH) === written.slice(0, SAME_START_LENGTH)

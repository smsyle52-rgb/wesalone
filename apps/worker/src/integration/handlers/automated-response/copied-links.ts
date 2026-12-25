import type { ModelMessage } from "ai"
import {
  correctCopiedText,
  findMeantText,
  type ReplyStreamPart,
  toText,
} from "./copied-text"

/** Only what a web address is written with: an Arabic word after it ends it. */
const LINKS = /https?:\/\/[\w\-.~:/?#@!$&*+,;=%]+/g
/** A link at the end of a text, or the beginning of one ("htt"). */
const OPEN_LINK =
  /(?:https?:\/\/[\w\-.~:/?#@!$&*+,;=%]*|https?:?\/?|h(?:tt?)?)$/
const TRAILING_PUNCTUATION = /[.,;:!?]+$/
const DIGIT = /\d/

type CopiedLinksOptions = {
  /** The agent's own instructions, with their fields filled in. */
  instructions: string
  /** The conversation the model answers. */
  messages: ModelMessage[]
  onCorrected?: () => void
}

/**
 * Wesal: passes a reply's stream on with the web links the model copied wrong
 * put right.
 *
 * On 25 Dec 2026 gemini-3-flash wrote "wes2l" for "wesal" in the address of a
 * resort's picture, and the customer got a link that does not open where the
 * picture belongs. As with phone numbers, a reply's links are checked against
 * the texts they were copied from: the instructions and what the tools
 * returned. `WESAL_REPLY_FIXES=off` switches it off with the other reply fixes.
 */
export async function* correctCopiedLinks<Part extends ReplyStreamPart>(
  stream: AsyncIterable<Part>,
  options: CopiedLinksOptions,
): AsyncIterable<Part> {
  if (process.env.WESAL_REPLY_FIXES === "off") {
    yield* stream
    return
  }

  const trusted = new Set(findLinks(options.instructions))
  const seen = new Set(
    options.messages.flatMap(({ content }) => findLinks(toText(content))),
  )

  yield* correctCopiedText(stream, {
    correct: (text) =>
      text.replace(LINKS, (match) => {
        const written = withoutPunctuation(match)
        const meant = findMeantLink(written, trusted, seen)
        if (meant === written) {
          return match
        }
        options.onCorrected?.()
        return meant + match.slice(written.length)
      }),
    heldFrom: (text) => OPEN_LINK.exec(text)?.index ?? text.length,
    onToolOutput: (output) => {
      for (const link of findLinks(output)) {
        trusted.add(link)
      }
    },
  })
}

const withoutPunctuation = (link: string): string =>
  link.replace(TRAILING_PUNCTUATION, "")

const findLinks = (text: string): string[] =>
  (text.match(LINKS) ?? []).map(withoutPunctuation)

const findMeantLink = (
  written: string,
  trusted: ReadonlySet<string>,
  seen: ReadonlySet<string>,
): string => {
  if (trusted.has(written)) {
    return written
  }
  // A page of another name that the conversation already holds is another page,
  // for example a picture of an earlier answer, however close the two names are.
  const candidates = seen.has(written)
    ? [...trusted].filter((link) => pageName(link) === pageName(written))
    : trusted
  return findMeantText(written, candidates, linkSlipCost) ?? written
}

const pageName = (link: string): string => link.slice(link.lastIndexOf("/") + 1)

/**
 * A digit tells two pages apart ("villa-1.jpg", "villa-2.jpg"), so only a
 * letter takes the place of a digit by a slip, or a digit that of a letter.
 */
const linkSlipCost = (
  written: string | undefined,
  meant: string | undefined,
): number => {
  const isPageNumber =
    (written === undefined || DIGIT.test(written)) &&
    (meant === undefined || DIGIT.test(meant))
  return isPageNumber ? Number.POSITIVE_INFINITY : 1
}

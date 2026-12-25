export type ReplyStreamPart = { type: string; text?: string; output?: unknown }

type CopiedTextOptions = {
  correct: (text: string) => string
  /** Where the end of `text` begins that the next delta may still continue. */
  heldFrom: (text: string) => number
  onToolOutput: (output: string) => void
}

/** Added, dropped or changed characters that still count as a copying slip. */
const MAX_SLIPS = 2

/**
 * Wesal: passes a reply's stream on with `correct` run over its text. What the
 * model copies can be cut between two deltas, so the open end of the text waits
 * for the rest.
 */
export async function* correctCopiedText<Part extends ReplyStreamPart>(
  stream: AsyncIterable<Part>,
  { correct, heldFrom, onToolOutput }: CopiedTextOptions,
): AsyncIterable<Part> {
  let lastDelta: Part | undefined
  let held = ""

  for await (const part of stream) {
    if (part.type === "text-delta" && part.text) {
      const text = held + part.text
      const from = heldFrom(text)
      held = text.slice(from)
      lastDelta = part
      if (from > 0) {
        yield { ...part, text: correct(text.slice(0, from)) }
      }
      continue
    }
    if (lastDelta && held) {
      yield { ...lastDelta, text: correct(held) }
      held = ""
    }
    if (part.type === "tool-result") {
      onToolOutput(toText(part.output))
    }
    yield part
  }

  if (lastDelta && held) {
    yield { ...lastDelta, text: correct(held) }
  }
}

export const toText = (value: unknown): string =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "")

/** What one slip costs; an added or a dropped character has no counterpart. */
type SlipCost = (
  written: string | undefined,
  meant: string | undefined,
) => number

const EVERY_SLIP_COUNTS: SlipCost = () => 1

/** The one candidate `written` was copied from, or nothing when unsure. */
export const findMeantText = (
  written: string,
  candidates: Iterable<string>,
  cost: SlipCost = EVERY_SLIP_COUNTS,
): string | undefined => {
  let meant: string | undefined
  let fewestSlips = MAX_SLIPS + 1
  for (const candidate of candidates) {
    if (Math.abs(candidate.length - written.length) > MAX_SLIPS) {
      continue
    }
    const slips = countSlips(written, candidate, cost)
    if (slips < fewestSlips) {
      fewestSlips = slips
      meant = candidate
    } else if (slips === fewestSlips) {
      // As close to two of them: nobody can tell which one was meant.
      meant = undefined
    }
  }
  return meant
}

/** Characters added, dropped or changed between two texts (edit distance). */
const countSlips = (written: string, meant: string, cost: SlipCost): number => {
  let previous = [0]
  for (const character of meant) {
    previous.push((previous.at(-1) ?? 0) + cost(undefined, character))
  }
  for (const writtenCharacter of written) {
    const current = [(previous[0] ?? 0) + cost(writtenCharacter, undefined)]
    for (const [column, character] of [...meant].entries()) {
      current.push(
        Math.min(
          (previous[column + 1] ?? 0) + cost(writtenCharacter, undefined),
          (current[column] ?? 0) + cost(undefined, character),
          (previous[column] ?? 0) +
            (character === writtenCharacter
              ? 0
              : cost(writtenCharacter, character)),
        ),
      )
    }
    previous = current
  }
  return previous.at(-1) ?? 0
}

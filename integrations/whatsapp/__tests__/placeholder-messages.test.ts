import { describe, expect, test } from "vitest"
import { UNAVAILABLE_MESSAGE_TEXT } from "../src/constants"
import {
  describePlaceholderMessage,
  isIgnoredPlaceholderMessage,
  isUnavailableMessage,
  UNSUPPORTED_MESSAGE_TEXT,
} from "../src/lib/placeholder-messages"

// Shapes copied from production webhooks (ids removed).
const revoke = {
  type: "revoke",
  timestamp: "1796642249",
  revoke: { original_message_id: "wamid.x" },
}
const album = {
  type: "unsupported",
  errors: [{ code: 131_051, title: "Message type unknown" }],
  unsupported: { type: "album" },
}
const unavailable = {
  type: "unsupported",
  errors: [{ code: 131_060, title: "This message is unavailable." }],
  unsupported: { type: "unknown", raw_type: "unknown" },
}
const unknown = {
  type: "unsupported",
  errors: [{ code: 131_051, title: "Message type unknown" }],
  unsupported: { type: "unknown" },
}
const edit = {
  type: "edit",
  edit: {
    original_message_id: "wamid.x",
    message: { type: "text", text: { body: "السعر كم؟" } },
  },
}

describe("WhatsApp placeholder messages", () => {
  test("revoke and album headers are dropped", () => {
    expect(isIgnoredPlaceholderMessage(revoke)).toBe(true)
    expect(isIgnoredPlaceholderMessage(album)).toBe(true)
  })

  test("messages with content are kept", () => {
    expect(isIgnoredPlaceholderMessage(unavailable)).toBe(false)
    expect(isIgnoredPlaceholderMessage(edit)).toBe(false)
    expect(isIgnoredPlaceholderMessage({ type: "text" })).toBe(false)
    expect(isIgnoredPlaceholderMessage(null)).toBe(false)
  })

  test("an edit shows the new text", () => {
    expect(describePlaceholderMessage(edit)).toBe("✏️ السعر كم؟")
  })

  test("an edited caption shows the caption", () => {
    expect(
      describePlaceholderMessage({
        type: "edit",
        edit: { message: { type: "image", image: { caption: "هذا" } } },
      }),
    ).toBe("✏️ هذا")
  })

  test("an edit without text keeps the generic label", () => {
    expect(
      describePlaceholderMessage({ type: "edit", edit: { message: {} } }),
    ).toBeNull()
  })

  test("unsupported messages get a readable note", () => {
    expect(describePlaceholderMessage(unavailable)).toBe(
      UNAVAILABLE_MESSAGE_TEXT,
    )
    expect(describePlaceholderMessage(unknown)).toBe(UNSUPPORTED_MESSAGE_TEXT)
  })

  test("only the empty copy of a message counts as unavailable", () => {
    expect(isUnavailableMessage(unavailable)).toBe(true)
    expect(isUnavailableMessage(unknown)).toBe(false)
    expect(isUnavailableMessage(album)).toBe(false)
    expect(isUnavailableMessage({ type: "text" })).toBe(false)
    expect(isUnavailableMessage(null)).toBe(false)
  })

  test("other types keep the generic label", () => {
    expect(describePlaceholderMessage({ type: "request_welcome" })).toBeNull()
  })
})

import { describe, expect, test } from "vitest"
import {
  getCaptionedImageNote,
  getRecentImageNote,
} from "../src/integration/handlers/automated-response/captioned-image-note"

const captioned = {
  agentTools: ["file:1", "sys:image_reader"],
  hasImage: true,
  isFileOnly: false,
  hasQuotedImage: false,
}

describe("getCaptionedImageNote", () => {
  test("tells the agent to read an image that came with a caption", () => {
    expect(getCaptionedImageNote({ ...captioned, language: "ar" })).toContain(
      "image_reader",
    )
    expect(getCaptionedImageNote({ ...captioned, language: "en" })).toContain(
      "image_reader",
    )
  })

  test("follows the workspace language", () => {
    expect(
      getCaptionedImageNote({ ...captioned, language: "ar-YE" }),
    ).toContain("ملاحظة من النظام")
    expect(getCaptionedImageNote({ ...captioned, language: null })).toContain(
      "System note",
    )
  })

  test("skips an agent that has no image tool", () => {
    expect(
      getCaptionedImageNote({ ...captioned, agentTools: ["file:1"] }),
    ).toBeUndefined()
    expect(
      getCaptionedImageNote({ ...captioned, agentTools: null }),
    ).toBeUndefined()
  })

  test("stays out of messages that already have their own prompt", () => {
    expect(
      getCaptionedImageNote({ ...captioned, hasImage: false }),
    ).toBeUndefined()
    expect(
      getCaptionedImageNote({ ...captioned, isFileOnly: true }),
    ).toBeUndefined()
    expect(
      getCaptionedImageNote({ ...captioned, hasQuotedImage: true }),
    ).toBeUndefined()
  })
})

describe("getRecentImageNote", () => {
  test("names the image tool in the workspace language", () => {
    expect(getRecentImageNote("ar-YE")).toContain("ملاحظة من النظام")
    expect(getRecentImageNote("ar-YE")).toContain("image_reader")
    expect(getRecentImageNote(null)).toContain("System note")
    expect(getRecentImageNote(null)).toContain("image_reader")
  })
})

import { describe, expect, test } from "vitest"
import { maskContactEmailAndPhone } from "../src/contact/utils"

describe("maskContactEmailAndPhone", () => {
  test("blanks the email and phone and keeps everything else", () => {
    const contact = {
      id: "c-1",
      email: "ada@example.com",
      phoneNumber: "+967700000001",
      fullName: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
    }

    expect(maskContactEmailAndPhone(contact)).toEqual({
      ...contact,
      email: null,
      phoneNumber: null,
    })
  })

  test("masks a phone number stored as the name", () => {
    expect(
      maskContactEmailAndPhone({
        email: null,
        phoneNumber: "+967700000001",
        fullName: "967700000001 Ali 700 000 002",
        firstName: "967700000001",
        lastName: "Ali 700 000 002",
      }),
    ).toMatchObject({
      fullName: "••• Ali •••",
      firstName: "•••",
      lastName: "Ali •••",
    })
  })

  test.each([
    null,
    "",
    "967700000001",
  ])("shows a contact named %o as the last digits of its number", (fullName) => {
    expect(
      maskContactEmailAndPhone({
        email: null,
        phoneNumber: "967700000001",
        fullName,
      }).fullName,
    ).toBe("•••0001")
  })

  test("adds no name when there is no number, or no name field", () => {
    expect(
      maskContactEmailAndPhone({
        email: "ada@example.com",
        phoneNumber: null,
        fullName: null,
      }),
    ).toEqual({ email: null, phoneNumber: null, fullName: null })
    expect(
      maskContactEmailAndPhone({ email: null, phoneNumber: "967700000001" }),
    ).toEqual({ email: null, phoneNumber: null })
  })

  test("does not change its input", () => {
    const contact = {
      email: "ada@example.com",
      phoneNumber: "967700000001",
      fullName: null,
    }

    maskContactEmailAndPhone(contact)

    expect(contact).toEqual({
      email: "ada@example.com",
      phoneNumber: "967700000001",
      fullName: null,
    })
  })
})

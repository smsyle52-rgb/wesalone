import { encryptedDataSchema, encryptUtils } from "@chatbotx.io/encryption"
import {
  REDACTED_PHONE_NUMBER,
  redactPhoneNumbers,
} from "@chatbotx.io/utils/has-phone-number"
import { z } from "zod"
import { notFoundException } from "../errors"

/** Digits only, and no longer than a bigint id can be: a longer number would overflow the column and fail in SQL as a 500. */
const NUMERIC_IDENTIFIER = /^\d{1,18}$/

export function parseContactIdentifier(identifier: string) {
  const colonIndex = identifier.indexOf(":")
  const prefix = identifier.slice(0, colonIndex)
  const value = identifier.slice(colonIndex + 1)
  if (colonIndex === -1 || !value) {
    throw notFoundException("Invalid identifier format")
  }
  const where: { id?: string; email?: string; phoneNumber?: string } = {}
  if (prefix === "id") {
    if (!NUMERIC_IDENTIFIER.test(value)) {
      throw notFoundException("Contact not found")
    }
    where.id = value
  } else if (prefix === "email") {
    where.email = value
  } else if (prefix === "phone") {
    where.phoneNumber = value
  } else {
    throw notFoundException(
      "Invalid identifier format. Use id:, email:, or phone: prefix",
    )
  }
  return { prefix, value, where }
}

const TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000 // 1 year

const encryptedPayloadSchema = z.object({
  cid: z.string(),
  wid: z.string(),
  exp: z.number(),
})

const payloadSchema = encryptedPayloadSchema.omit({ exp: true })
type UnsubscribePayload = z.infer<typeof payloadSchema>

export async function buildUnsubscribeUrl(
  appUrl: string,
  contactId: string,
  workspaceId: string,
): Promise<string> {
  return `${appUrl}/unsubscribe?token=${await generateUnsubscribeToken(contactId, workspaceId)}`
}

async function generateUnsubscribeToken(
  contactId: string,
  workspaceId: string,
): Promise<string> {
  const encrypted = await encryptUtils.encryptObject({
    cid: contactId,
    wid: workspaceId,
    exp: Date.now() + TOKEN_TTL_MS,
  })
  return Buffer.from(JSON.stringify(encrypted)).toString("base64url")
}

export async function verifyUnsubscribeToken(
  token: string,
): Promise<UnsubscribePayload> {
  const json = Buffer.from(token, "base64url").toString("utf8")
  const encrypted = encryptedDataSchema.parse(JSON.parse(json))
  const { exp, ...payload } = await encryptUtils.decryptObject(
    encrypted,
    encryptedPayloadSchema,
  )
  if (exp < Date.now()) {
    throw new Error("Unsubscribe token has expired")
  }
  return payload
}

const CONTACT_NAME_FIELDS = ["fullName", "firstName", "lastName"] as const
/** Enough of a hidden number to tell two nameless customers apart, too little to call one. */
const VISIBLE_PHONE_DIGITS = 4

/**
 * Hides a contact's email and phone from a member who may not see them. Imported
 * WhatsApp customers often have no name, or their number as the name: a phone
 * number inside a name is masked too, and a contact left without any name shows
 * as the last digits of its number, so a list of them stays usable.
 */
export function maskContactEmailAndPhone<
  TContact extends { email: string | null; phoneNumber: string | null },
>(contact: TContact): TContact {
  const masked: TContact = { ...contact, email: null, phoneNumber: null }
  const names = masked as Partial<
    Record<(typeof CONTACT_NAME_FIELDS)[number], string | null>
  >
  for (const field of CONTACT_NAME_FIELDS) {
    const name = names[field]
    if (name) {
      names[field] = redactPhoneNumbers(name)
    }
  }
  const visibleName = names.fullName?.replace(REDACTED_PHONE_NUMBER, "").trim()
  if ("fullName" in masked && !visibleName && contact.phoneNumber) {
    names.fullName = `${REDACTED_PHONE_NUMBER}${contact.phoneNumber.slice(-VISIBLE_PHONE_DIGITS)}`
  }
  return masked
}

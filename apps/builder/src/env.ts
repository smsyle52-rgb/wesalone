import { keys as database } from "@chatbotx.io/database/keys"
import { keys as mail } from "@chatbotx.io/mail/keys"
import { keys as partysocket } from "@chatbotx.io/partysocket-config/keys"
import { createEnv } from "@t3-oss/env-nextjs"
import { z } from "zod"
import { clientEnv } from "./lib/client-env"

const editionRule = z
  .enum(["community", "enterprise", "cloud"])
  .default("community")

export const env = createEnv({
  extends: [partysocket(), database(), mail()],
  server: {
    PLATFORM_ADMIN_EMAIL: z.email().optional(),
    BETTER_AUTH_SECRET: z
      .string()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.url(),
    LICENSE_KEY: z.string().optional(),
    WHATSAPP_OVERRIDE_CALLBACK_URI: z.url().optional(),
    // Staging rollout switch for the manual (bank-transfer + admin-review)
    // platform-subscription payment flow. Defaults OFF everywhere — flip
    // explicitly per environment, never inferred from edition/NODE_ENV.
    PLATFORM_SUBSCRIPTION_PAYMENTS_ENABLED: z
      .enum(["true", "false"])
      .optional()
      .default("false"),
    // Same staged-rollout convention as PLATFORM_SUBSCRIPTION_PAYMENTS_ENABLED,
    // for the manual point top-up (Kuraimi/Jawali/bank-transfer/cash) flow.
    PLATFORM_POINT_PURCHASES_ENABLED: z
      .enum(["true", "false"])
      .optional()
      .default("false"),
  },
  client: {
    NEXT_PUBLIC_BUILDER_URL: z.url(),
    // Dedicated, brand-neutral broker host — the canonical provider-facing origin
    // for both OAuth redirect_uris and host-validated webhooks (WhatsApp/Meta,
    // TikTok). The single redirect_uri registered with every provider; callbacks
    // relay back to the originating domain. Optional — falls back to
    // NEXT_PUBLIC_BUILDER_URL via getBrokerUrl().
    NEXT_PUBLIC_BROKER_URL: z.url().optional(),
    NEXT_PUBLIC_EDITION: editionRule,
    NEXT_PUBLIC_INTERNAL_WS_URL: z
      .url()
      .optional()
      .default("http://localhost:1999"),
    NEXT_PUBLIC_INTERNAL_STORAGE_URL: z
      .url()
      .optional()
      .default("http://localhost:9000/chatbotx/"),
    NEXT_PUBLIC_STORAGE_URL: z.url().optional(),
    NEXT_PUBLIC_PANCAKE_CHAT_PAGE_ID: z.string().optional(),
    // Public-site analytics. Both load only after the visitor accepts the
    // matching cookie category (see features/site/components/cookie-consent).
    NEXT_PUBLIC_GA_ID: z.string().optional(),
    NEXT_PUBLIC_META_PIXEL_ID: z.string().optional(),
    NEXT_PUBLIC_ALLOWED_DEV_ORIGINS: z
      .string()
      .optional()
      .transform((val) =>
        val
          ?.split(",")
          .map((v) => v.trim())
          .filter(Boolean),
      ),
  },
  experimental__runtimeEnv: {
    NEXT_PUBLIC_BUILDER_URL:
      clientEnv("NEXT_PUBLIC_BUILDER_URL") || "http://localhost:3123",
    NEXT_PUBLIC_BROKER_URL: clientEnv("NEXT_PUBLIC_BROKER_URL"),
    NEXT_PUBLIC_INTERNAL_WS_URL:
      clientEnv("NEXT_PUBLIC_INTERNAL_WS_URL") || "http://localhost:1999",
    NEXT_PUBLIC_INTERNAL_STORAGE_URL:
      clientEnv("NEXT_PUBLIC_INTERNAL_STORAGE_URL") ||
      "http://localhost:9000/chatbotx/",
    NEXT_PUBLIC_EDITION: clientEnv("NEXT_PUBLIC_EDITION") || "community",
    NEXT_PUBLIC_STORAGE_URL: clientEnv("NEXT_PUBLIC_STORAGE_URL"),
    NEXT_PUBLIC_PANCAKE_CHAT_PAGE_ID: clientEnv(
      "NEXT_PUBLIC_PANCAKE_CHAT_PAGE_ID",
    ),
    NEXT_PUBLIC_ALLOWED_DEV_ORIGINS: clientEnv(
      "NEXT_PUBLIC_ALLOWED_DEV_ORIGINS",
    ),
    NEXT_PUBLIC_GA_ID: clientEnv("NEXT_PUBLIC_GA_ID"),
    NEXT_PUBLIC_META_PIXEL_ID: clientEnv("NEXT_PUBLIC_META_PIXEL_ID"),
  },
  emptyStringAsUndefined: true,
  skipValidation: process.env.SKIP_ENV_CHECK === "true",
})

export const isEnterprise = () => env.NEXT_PUBLIC_EDITION === "enterprise"
export const isCloud = () => env.NEXT_PUBLIC_EDITION === "cloud"
export const isCommunity = () => env.NEXT_PUBLIC_EDITION === "community"
export const isPlatformSubscriptionPaymentsEnabled = () =>
  env.PLATFORM_SUBSCRIPTION_PAYMENTS_ENABLED === "true"
export const isPointPurchasesEnabled = () =>
  env.PLATFORM_POINT_PURCHASES_ENABLED === "true"

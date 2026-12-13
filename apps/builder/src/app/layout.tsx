import { UiProvider } from "@chatbotx.io/ui"
import type { Metadata, Viewport } from "next"
import { headers } from "next/headers"
import { NextIntlClientProvider } from "next-intl"
import { getLocale, getMessages } from "next-intl/server"
import type { ReactNode } from "react"
import { DataTableLabelsBridge } from "@/components/data-table-labels-bridge"
import { FormOptionalLabelBridge } from "@/components/form-optional-label-bridge"
import { MultiSelectLabelsBridge } from "@/components/multi-select-labels-bridge"
import { PublicEnvScript } from "@/components/public-env-script"
import { SupportChatScript } from "@/components/support-chat-script"
import { TimezoneSync } from "@/components/timezone-sync"
import { env } from "@/env"
import { pickSiteClientMessages } from "@/features/site/client-messages"
import { isSitePath } from "@/features/site/data"
import { TemplateInstallIntentGuard } from "@/features/templates/components/template-install-intent-guard"
import { TenantProvider } from "@/features/tenant"
import { getTenantSettings } from "@/features/tenant/utils"
import { getDirection } from "@/i18n/direction"
import { getCurrentUserId } from "@/lib/auth/utils"
import { getDomainFromHeader } from "@/lib/domain"
import { QueryProvider } from "@/lib/query/query-provider"
import { getUserTimezone } from "@/lib/timezone"
import "./globals.css"
import "./themes.css"
import { DirectionProvider } from "@chatbotx.io/ui/components/ui/direction"

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // `cover` lets the page paint under the notch/home indicator so
  // `env(safe-area-inset-*)` reports real values. Fixed mobile chrome
  // (the sidebar's edge handle, the inbox composer) relies on those insets.
  viewportFit: "cover",
}

export async function generateMetadata(): Promise<Metadata> {
  const { name, faviconUrl } = await getTenantSettings()

  return {
    title: name,
    description: name,
    icons: [
      {
        rel: "icon",
        url: faviconUrl ?? "/brand/favicon/favicon-96x96.png",
        type: "image/png",
      },
      {
        rel: "apple-touch-icon",
        url: faviconUrl ?? "/brand/favicon/apple-touch-icon.png",
        sizes: "180x180",
      },
    ],
    manifest: "/brand/favicon/site.webmanifest",
  }
}

/** The request's pathname, from the `x-url` header the middleware sets. */
async function getRequestPathname() {
  const url = (await headers()).get("x-url")
  if (!url) {
    return ""
  }
  try {
    return new URL(url).pathname
  } catch {
    return ""
  }
}

/**
 * Whether this request renders the public marketing site. Wesal One: "/" is
 * the dashboard (workspaces list, account rail) for a signed-in user, so its
 * client components need the whole catalog; trimming it to `site.*` showed
 * the dashboard in English on first open.
 */
async function rendersMarketingSite() {
  const pathname = await getRequestPathname()
  if (!isSitePath(pathname)) {
    return false
  }
  if (pathname !== "/") {
    return true
  }
  return !(await getCurrentUserId())
}

type Props = {
  children: ReactNode
}

export default async function RootLayout({ children }: Props) {
  const locale = await getLocale()
  const dir = getDirection(locale)
  const tenantSettings = await getTenantSettings()
  const timezone = await getUserTimezone()
  const domain = await getDomainFromHeader()
  const isBuilderDomain =
    domain === new URL(env.NEXT_PUBLIC_BUILDER_URL).hostname
  const pancakeChatPageId = env.NEXT_PUBLIC_PANCAKE_CHAT_PAGE_ID
  // Public site pages send only the site's messages to the browser; every
  // other page inherits the whole catalog (undefined = inherit).
  const clientMessages = (await rendersMarketingSite())
    ? pickSiteClientMessages(await getMessages())
    : undefined

  return (
    <html dir={dir} lang={locale} suppressHydrationWarning>
      <head>
        <link href="https://fonts.googleapis.com" rel="preconnect" />
        <link
          crossOrigin="anonymous"
          href="https://fonts.gstatic.com"
          rel="preconnect"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=Tajawal:wght@400;500;700;800&display=swap"
          rel="stylesheet"
        />
        <PublicEnvScript />
        {isBuilderDomain && pancakeChatPageId && (
          <SupportChatScript pageId={pancakeChatPageId} />
        )}
      </head>
      <body
        className={
          tenantSettings.theme
            ? `theme-${tenantSettings.theme.toLowerCase()}`
            : undefined
        }
        suppressHydrationWarning
      >
        <TenantProvider settings={tenantSettings}>
          <DirectionProvider direction={dir}>
            <UiProvider>
              <NextIntlClientProvider messages={clientMessages}>
                <FormOptionalLabelBridge>
                  <DataTableLabelsBridge>
                    <MultiSelectLabelsBridge>
                      <QueryProvider>
                        <TimezoneSync timezone={timezone} />
                        <TemplateInstallIntentGuard />
                        {children}
                      </QueryProvider>
                    </MultiSelectLabelsBridge>
                  </DataTableLabelsBridge>
                </FormOptionalLabelBridge>
              </NextIntlClientProvider>
            </UiProvider>
          </DirectionProvider>
        </TenantProvider>
      </body>
    </html>
  )
}

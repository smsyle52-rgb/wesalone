"use client"

import {
  SiInstagram,
  SiMessenger,
  SiWhatsapp,
} from "@icons-pack/react-simple-icons"
import { BadgeCheck, Check } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import type { ReactNode } from "react"
import { LanguageGlobe } from "@/components/language-globe"
import { AuroraBackground } from "@/components/velora/aurora-background"
import { BorderBeam } from "@/components/velora/border-beam"
import { GridPattern } from "@/components/velora/grid-pattern"

const channelIcons = [
  { Icon: SiWhatsapp, background: "#25D366" },
  {
    Icon: SiInstagram,
    background: "linear-gradient(135deg,#F58529,#DD2A7B,#515BD4)",
  },
  { Icon: SiMessenger, background: "#0084FF" },
] as const

export function WesalAuthShell({ children }: { children: ReactNode }) {
  const t = useTranslations()
  const pathname = usePathname()
  const isSignUp = pathname?.startsWith("/auth/sign-up")

  const visual = isSignUp
    ? {
        badge: t("auth.signUpVisual.trialBadge"),
        title: t("auth.signUpVisual.title"),
        subtitle: t("auth.signUpVisual.subtitle"),
        bullets: [0, 1, 2].map((index) =>
          t(`auth.signUpVisual.bullets.${index}`),
        ),
      }
    : {
        badge: null,
        title: t("auth.signInVisual.title"),
        subtitle: t("auth.signInVisual.subtitle"),
        bullets: [0, 1, 2].map((index) =>
          t(`auth.signInVisual.bullets.${index}`),
        ),
      }

  return (
    <main
      className="legacy-wesal-auth grid min-h-svh overflow-hidden lg:grid-cols-2"
      dir="rtl"
    >
      <section className="legacy-auth-form order-1 flex min-w-0 flex-col px-6 py-6 sm:px-10 sm:py-10 lg:px-14">
        <header className="mb-8 flex items-center justify-between gap-4">
          <Link className="shrink-0" href="/">
            <Image
              alt={t("site.brand")}
              className="h-14 w-auto object-contain"
              height={80}
              priority
              src="/assets/wesal/wesal-logo.png"
              width={271}
            />
          </Link>
          {/* No theme switcher here: legacy-wesal-auth.css has no light
              branch, so these pages are dark whatever the theme says. The
              control changed nothing and rendered as a white square, because
              its trigger carries data-slot="dropdown-menu-trigger" rather than
              the button slot the shell overrides. */}
          <div className="flex items-center gap-2">
            <LanguageGlobe />
            <Link
              className="legacy-auth-site-link hidden sm:inline-flex"
              href="/"
            >
              {t("actions.back")}
            </Link>
          </div>
        </header>

        <div className="grid flex-1 place-items-center py-6">
          <div className="legacy-auth-card w-full max-w-md">{children}</div>
        </div>

        <footer className="legacy-auth-footer mt-8 text-center text-[11px]">
          <span>{t("site.footer.rights")}</span>
          <span aria-hidden="true"> · </span>
          <Link href="/privacy">{t("site.footer.privacy")}</Link>
          <span aria-hidden="true"> · </span>
          <Link href="/data-deletion">{t("site.footer.dataDeletion")}</Link>
          <span aria-hidden="true"> · </span>
          <Link href="/terms">{t("site.footer.terms")}</Link>
        </footer>
      </section>

      <aside className="wesal-site relative order-2 hidden min-h-svh overflow-hidden lg:flex lg:flex-col">
        <AuroraBackground intensity="vivid" />
        <GridPattern
          className="absolute inset-0 stroke-white/5 [mask-image:radial-gradient(70%_60%_at_50%_40%,white,transparent)]"
          height={56}
          width={56}
        />
        <div className="relative flex flex-1 flex-col justify-center p-10 lg:p-14">
          <div className="relative max-w-md overflow-hidden rounded-3xl border border-white/10 bg-background/50 p-8 backdrop-blur-xl">
            <div className="flex gap-3">
              {channelIcons.map(({ Icon, background }) => (
                <span
                  className="grid size-11 place-items-center rounded-2xl border border-white/10 shadow-xl"
                  key={Icon.displayName}
                  style={{ background }}
                >
                  <Icon className="size-5" color="white" />
                </span>
              ))}
            </div>
            {visual.badge && (
              <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-3 py-1.5 font-semibold text-brand text-xs">
                {visual.badge}
              </span>
            )}
            <h2 className="mt-6 font-bold text-3xl text-white leading-snug">
              {visual.title}
            </h2>
            <p className="mt-3 text-muted-foreground leading-7">
              {visual.subtitle}
            </p>
            <ul className="mt-6 space-y-3">
              {visual.bullets.map((bullet, index) => (
                <li
                  className="flex items-center gap-2.5 text-sm text-white/90"
                  key={String(index)}
                >
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand/20 text-brand">
                    <Check className="size-3" />
                  </span>
                  {bullet}
                </li>
              ))}
            </ul>
            <p className="mt-8 inline-flex items-center gap-2 text-brand text-sm">
              <BadgeCheck aria-hidden className="size-4" />
              {t("site.footer.metaBadge")}
            </p>
            <BorderBeam duration={10} size={140} />
          </div>
        </div>
      </aside>
    </main>
  )
}

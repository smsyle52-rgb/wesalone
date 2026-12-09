"use client"

import { Menu, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { type ReactNode, useEffect, useState } from "react"
import { SiteLink } from "@/features/site/components/site-link"
import { cn } from "@/lib/utils"
import { LanguageSwitch } from "./language-switch"
import { ThemeSwitch } from "./theme-switch"

const links = [
  { href: "/features", key: "features" },
  { href: "/sectors", key: "sectors" },
  { href: "/pricing", key: "pricing" },
  { href: "/trust", key: "trust" },
  { href: "/about", key: "about" },
] as const

export function SiteNavbar({ logo }: { logo: ReactNode }) {
  const t = useTranslations("site.nav")
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  return (
    <header
      className={cn(
        "sticky top-0 z-50 transition-[padding] duration-500",
        scrolled && !open ? "lg:px-5 lg:pt-3" : "",
        open && "border-border border-b bg-background/90 backdrop-blur-xl",
      )}
    >
      {/* Velora's resizable navbar: full width at the top, a floating pill once you scroll. */}
      <nav
        className={cn(
          "mx-auto flex h-16 items-center gap-6 border px-5 transition-all duration-500 ease-out lg:px-8",
          scrolled && !open
            ? "max-w-5xl border-border bg-background/70 shadow-foreground/5 shadow-xl backdrop-blur-xl lg:rounded-full"
            : "max-w-7xl border-transparent",
          scrolled && !open && "max-lg:border-x-0 max-lg:border-t-0",
        )}
      >
        {logo}
        <ul className="hidden flex-1 items-center gap-1 lg:flex">
          {links.map((link) => (
            <li key={link.href}>
              <SiteLink
                className="rounded-full px-3 py-2 text-muted-foreground text-sm transition-colors hover:text-foreground"
                href={link.href}
              >
                {t(link.key)}
              </SiteLink>
            </li>
          ))}
        </ul>
        <div className="ms-auto hidden items-center gap-3 lg:flex">
          <ThemeSwitch />
          <LanguageSwitch />
          <SiteLink
            className="px-2 font-medium text-sm hover:text-brand"
            href="/auth/sign-in"
          >
            {t("signIn")}
          </SiteLink>
          <SiteLink
            className="rounded-full bg-brand px-4 py-2 font-semibold text-brand-foreground text-sm shadow-brand/30 shadow-lg transition hover:brightness-110"
            href="/auth/sign-up"
          >
            {t("start")}
          </SiteLink>
        </div>
        <button
          aria-expanded={open}
          aria-label={open ? t("closeMenu") : t("openMenu")}
          className="ms-auto rounded-lg p-2 lg:hidden"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </nav>
      {open && (
        <div className="border-border border-t px-5 pb-6 lg:hidden">
          <ul className="flex flex-col py-3">
            {links.map((link) => (
              <li key={link.href}>
                <SiteLink
                  className="block rounded-lg px-2 py-3 font-medium"
                  href={link.href}
                  onClick={() => setOpen(false)}
                >
                  {t(link.key)}
                </SiteLink>
              </li>
            ))}
            <li>
              <SiteLink
                className="block rounded-lg px-2 py-3 font-medium"
                href="/contact"
                onClick={() => setOpen(false)}
              >
                {t("contact")}
              </SiteLink>
            </li>
          </ul>
          <div className="flex flex-col gap-3">
            <SiteLink
              className="rounded-full bg-brand px-4 py-3 text-center font-semibold text-brand-foreground"
              href="/auth/sign-up"
            >
              {t("start")}
            </SiteLink>
            <SiteLink
              className="rounded-full border border-border px-4 py-3 text-center font-medium"
              href="/auth/sign-in"
            >
              {t("signIn")}
            </SiteLink>
            <div className="flex items-center justify-center gap-3">
              <ThemeSwitch />
              <LanguageSwitch />
            </div>
          </div>
        </div>
      )}
    </header>
  )
}

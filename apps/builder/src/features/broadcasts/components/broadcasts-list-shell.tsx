"use client"

import { useIsMobile } from "@chatbotx.io/ui/hooks/use-mobile"
import { useTranslations } from "next-intl"
import { type ReactNode, useState } from "react"
import { setClientCookie } from "@/lib/cookies"
import {
  BROADCASTS_PANEL_COOKIE,
  BROADCASTS_PANEL_COOKIE_MAX_AGE,
} from "../lib/broadcast-status"
import { BroadcastStatusPanel } from "./broadcast-status-panel"
import { BroadcastsToolbar } from "./broadcasts-toolbar"

export function BroadcastsListShell({
  defaultPanelOpen,
  children,
}: {
  defaultPanelOpen: boolean
  children: ReactNode
}) {
  const t = useTranslations()
  const isMobile = useIsMobile()
  const [panelOpen, setPanelOpen] = useState(defaultPanelOpen)
  // On a phone the panel is a drawer over the list, closed by default and
  // never written to the cookie, so it does not change the desktop layout.
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)
  const open = isMobile ? mobilePanelOpen : panelOpen

  const updatePanel = (next: boolean) => {
    if (isMobile) {
      setMobilePanelOpen(next)
      return
    }
    setPanelOpen(next)
    setClientCookie(
      BROADCASTS_PANEL_COOKIE,
      String(next),
      BROADCASTS_PANEL_COOKIE_MAX_AGE,
    )
  }

  return (
    <div className="relative -m-4 flex min-h-0 flex-1 md:-m-6">
      {isMobile && mobilePanelOpen && (
        <button
          aria-label={t("broadcasts.panel.collapse")}
          className="absolute inset-0 z-20 bg-black/30"
          onClick={() => setMobilePanelOpen(false)}
          type="button"
        />
      )}
      <BroadcastStatusPanel
        className={
          isMobile ? "absolute inset-y-0 start-0 z-30 shadow-lg" : undefined
        }
        onOpenChange={updatePanel}
        onSelect={isMobile ? () => setMobilePanelOpen(false) : undefined}
        open={open}
      />
      <section className="flex min-w-0 flex-1 flex-col">
        <BroadcastsToolbar
          onOpenPanel={() => updatePanel(true)}
          panelOpen={open}
        />
        <div className="flex min-h-0 flex-1 flex-col overflow-auto">
          {children}
        </div>
      </section>
    </div>
  )
}

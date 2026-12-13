"use client"

import { MultiSelectDefaultsProvider } from "@chatbotx.io/ui/components/ui/sersavan/multi-select"
import { useTranslations } from "next-intl"
import { type ReactNode, useMemo } from "react"

/**
 * Feeds translated defaults to every `MultiSelect` of packages/ui, which has no
 * i18n of its own: without it the placeholder, search box, empty state and
 * Close/Clear buttons showed in English. A `placeholder` or `labels` prop on a
 * MultiSelect still wins.
 */
export function MultiSelectLabelsBridge({ children }: { children: ReactNode }) {
  const t = useTranslations()

  const value = useMemo(
    () => ({
      placeholder: t("fields.selectOptionsPlaceholder"),
      labels: {
        searchPlaceholder: t("fields.search.placeholder"),
        empty: t("messages.noResults"),
        clear: t("analytics.filters.clear"),
        close: t("analytics.filters.close"),
        selectAll: () => `(${t("actions.selectAll")})`,
      },
    }),
    [t],
  )

  return (
    <MultiSelectDefaultsProvider value={value}>
      {children}
    </MultiSelectDefaultsProvider>
  )
}

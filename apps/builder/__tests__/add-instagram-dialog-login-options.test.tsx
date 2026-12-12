// @vitest-environment jsdom

import type { ReactNode } from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))
vi.mock("@chatbotx.io/ui/components/ui/dialog", () => {
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>
  return {
    Dialog: Pass,
    DialogContent: Pass,
    DialogHeader: Pass,
    DialogTitle: Pass,
    DialogTrigger: () => null,
  }
})

const { AddInstagramDialog } = await import(
  "@/features/integration-instagram/components/add-instagram-dialog"
)
const { InstagramLoginTypesProvider } = await import(
  "@/features/integration-instagram/components/instagram-login-types"
)

const WORKSPACE = "workspace-1"
const UNIFIED_HREF = `/channels/create?channel=instagram-direct&login=unified&workspaceId=${WORKSPACE}`
const FACEBOOK_HREF = `/channels/create?channel=instagram-facebook&workspaceId=${WORKSPACE}`

describe("AddInstagramDialog login options", () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const render = (node: ReactNode) => {
    act(() => root.render(node))
  }
  const optionTitles = () =>
    Array.from(container.querySelectorAll("h3")).map(
      (title) => title.textContent,
    )
  const optionHrefs = () =>
    Array.from(container.querySelectorAll("a")).map((link) =>
      link.getAttribute("href"),
    )

  // Wesal One: the plain Instagram-login card is never offered (the app has
  // no Instagram app id / instagram_business_* review), so "direct" drops out.
  test("a Unified Login credential keeping its Instagram app offers Meta Business and Facebook", () => {
    render(
      <AddInstagramDialog
        loginTypes={["unified", "direct"]}
        open
        workspaceId={WORKSPACE}
      />,
    )

    expect(optionTitles()).toEqual([
      "fields.instagram.metaBusinessLoginTitlefields.instagram.metaBusinessLoginTitleNote",
      "fields.instagram.facebookLoginTitle",
    ])
    expect(optionHrefs()).toEqual([UNIFIED_HREF, FACEBOOK_HREF])
  })

  test("the Meta Business button shows the title without its note", () => {
    render(
      <AddInstagramDialog
        loginTypes={["unified"]}
        open
        workspaceId={WORKSPACE}
      />,
    )

    expect(container.querySelector("a")?.textContent).toBe(
      "fields.instagram.metaBusinessLoginTitle",
    )
  })

  test("a Unified Login credential without an Instagram app offers Meta Business and Facebook", () => {
    render(
      <AddInstagramDialog
        loginTypes={["unified"]}
        open
        workspaceId={WORKSPACE}
      />,
    )

    expect(optionHrefs()).toEqual([UNIFIED_HREF, FACEBOOK_HREF])
  })

  test("an Instagram Login credential offers Facebook only", () => {
    render(
      <AddInstagramDialog
        loginTypes={["direct"]}
        open
        workspaceId={WORKSPACE}
      />,
    )

    expect(optionTitles()).toEqual(["fields.instagram.facebookLoginTitle"])
  })

  test("without the prop the page's provider decides", () => {
    render(
      <InstagramLoginTypesProvider loginTypes={["unified"]}>
        <AddInstagramDialog open workspaceId={WORKSPACE} />
      </InstagramLoginTypesProvider>,
    )

    expect(optionHrefs()).toEqual([UNIFIED_HREF, FACEBOOK_HREF])
  })

  test("without the prop or a provider it offers Facebook only", () => {
    render(<AddInstagramDialog open workspaceId={WORKSPACE} />)

    expect(optionHrefs()).toEqual([FACEBOOK_HREF])
  })
})

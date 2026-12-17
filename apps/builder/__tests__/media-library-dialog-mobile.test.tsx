import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))
vi.mock("next-safe-action/hooks", () => ({
  useAction: () => ({ execute: vi.fn(), isPending: false }),
}))
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span data-image={alt} />,
}))
vi.mock("@chatbotx.io/ui/components/uploader/direct-upload-button", () => ({
  DirectUploadButton: () => null,
}))
const action = vi.hoisted(() => ({ bind: () => () => undefined }))
vi.mock("@/features/media-library/actions/create-file.action", () => ({
  createMediaLibraryFileAction: action,
}))
vi.mock("@/features/media-library/actions/create-folder.action", () => ({
  createMediaLibraryFolderAction: action,
}))
vi.mock("@/features/media-library/actions/delete-file.action", () => ({
  deleteMediaLibraryFileAction: action,
}))
vi.mock("@/features/media-library/actions/delete-folder.action", () => ({
  deleteMediaLibraryFolderAction: action,
}))
vi.mock("@/features/media-library/actions/move-files.action", () => ({
  moveMediaLibraryFilesAction: action,
}))
vi.mock("@/features/media-library/actions/record-access.action", () => ({
  recordMediaLibraryFileAccessAction: action,
}))
vi.mock("@/features/media-library/actions/rename-folder.action", () => ({
  renameMediaLibraryFolderAction: action,
}))
vi.mock("@/features/media-library/actions/toggle-favourite.action", () => ({
  toggleMediaLibraryFavouriteAction: action,
}))

let mobile = true
vi.mock("@chatbotx.io/ui/hooks/use-mobile", () => ({
  useIsMobile: () => mobile,
}))

const { MediaLibraryDialog } = await import(
  "@/features/media-library/components/media-library-dialog"
)

const folders = [
  { id: "f1", name: "Bedrooms", fileCount: 1, createdAt: new Date() },
] as never
const files = [
  {
    id: "1",
    name: "bed.jpg",
    url: "https://example.com/bed.jpg",
    mimeType: "image/jpeg",
  },
] as never

let root: Root | null = null

function render() {
  const container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root?.render(
      <MediaLibraryDialog
        files={files}
        folders={folders}
        open
        workspaceId="w1"
      />,
    )
  })
}

const sidebar = () =>
  Array.from(document.querySelectorAll("div")).find((el) =>
    el.className.includes("w-[280px]"),
  )
const byLabel = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ""
})

describe("MediaLibraryDialog on a phone", () => {
  test("opens on the files, with the folder list closed", () => {
    mobile = true
    render()
    expect(sidebar()).toBeUndefined()
    expect(document.querySelector('[data-image="bed.jpg"]')).not.toBeNull()
  })

  test("the folder list opens over the files and closes on a pick", () => {
    mobile = true
    render()
    act(() => byLabel("expand")?.click())
    expect(sidebar()?.className).toContain("absolute")
    const folder = Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Bedrooms"),
    )
    act(() => folder?.click())
    expect(sidebar()).toBeUndefined()
  })

  test("the backdrop closes the folder list", () => {
    mobile = true
    render()
    act(() => byLabel("expand")?.click())
    expect(sidebar()).toBeDefined()
    const backdrop = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        'button[aria-label="collapse"]',
      ),
    ).find((b) => b.className.includes("inset-0"))
    act(() => backdrop?.click())
    expect(sidebar()).toBeUndefined()
  })
})

describe("MediaLibraryDialog on a computer", () => {
  test("keeps the folder list open beside the files", () => {
    mobile = false
    render()
    expect(sidebar()?.className).not.toContain("absolute")
  })
})

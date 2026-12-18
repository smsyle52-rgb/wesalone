import { Readable } from "node:stream"
import { uploader } from "@chatbotx.io/filesystem"
import { type NextRequest, NextResponse } from "next/server"
import { httpLogger } from "@/lib/log"

export const runtime = "nodejs"

type RouteContext = { params: Promise<{ path: string[] }> }

// Only objects under `public/` are served: the media library, flow images and
// channel attachments the platform links to by URL. Everything else (AI
// knowledge files, exports) stays private behind presigned links.
const PUBLIC_PREFIX = "public/"

const notFound = () => new NextResponse("Not found", { status: 404 })

/**
 * Serves `/storage/public/...` from object storage with the server's own
 * credentials. Replaces the plain rewrite to `${S3_ENDPOINT}/${bucket}` for
 * buckets that cannot expose a single prefix publicly (Google Cloud Storage
 * refuses a conditional public grant), so the rest of the bucket stays private.
 */
export const GET = async (_request: NextRequest, context: RouteContext) => {
  const { path } = await context.params
  const key = path.map((segment) => decodeURIComponent(segment)).join("/")
  if (!key.startsWith(PUBLIC_PREFIX) || key.split("/").includes("..")) {
    return notFound()
  }

  try {
    const head = await uploader.headObject(key)
    const { stream, contentLength } = await uploader.getObjectStream(key)
    const headers = new Headers({
      "Cache-Control": "public, max-age=86400",
      "Content-Type": head.ContentType ?? "application/octet-stream",
    })
    const length = contentLength ?? head.ContentLength
    if (length) {
      headers.set("Content-Length", String(length))
    }
    return new NextResponse(
      Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>,
      { status: 200, headers },
    )
  } catch (error) {
    httpLogger.warn({ err: error, key }, "storage: public object not served")
    return notFound()
  }
}

export const HEAD = async (_request: NextRequest, context: RouteContext) => {
  const { path } = await context.params
  const key = path.map((segment) => decodeURIComponent(segment)).join("/")
  if (!key.startsWith(PUBLIC_PREFIX) || key.split("/").includes("..")) {
    return notFound()
  }
  try {
    const head = await uploader.headObject(key)
    return new NextResponse(null, {
      status: 200,
      headers: {
        "Content-Type": head.ContentType ?? "application/octet-stream",
        ...(head.ContentLength
          ? { "Content-Length": String(head.ContentLength) }
          : {}),
      },
    })
  } catch {
    return notFound()
  }
}

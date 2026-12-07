import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { parseVariantWidth, resizeImageToWidth } from "@/lib/image";
import { sniffImageType } from "@/lib/media";
import { getMediaFile, getMediaMeta } from "@/lib/media-store";

export const runtime = "nodejs";

/**
 * سرو فایل‌های آپلودشده — نسخه‌ی دیتابیسی.
 *
 * ترتیب:
 *  ۱) جدول `media_files` (منبع حقیقت؛ همه‌ی آپلودهای جدید فقط اینجا هستند)
 *  ۲) دیسک `public/uploads` برای فایل‌های legacy که هنوز ایمپورت نشده‌اند
 *
 * نکته: فایل‌های legacy که «زمان بوت» در public بوده‌اند ممکن است مستقیم توسط
 * خود Next (بدون این route) سرو شوند؛ آن رفتار دست‌نخورده است. اما آپلودهای
 * جدید روی دیسک نیستند، پس همیشه از همین handler با Content-Type درست و
 * ETag پایدار سرو می‌شوند.
 *
 * امنیت: فقط یک یا دو سگمنت تخت (حرف/عدد/-/_/.) مجاز است؛ هیچ مسیر دیگری
 * خوانده نمی‌شود (ضد path traversal). PDF و هر چیز غیرتصویری با attachment
 * می‌رود تا در origin سایت اجرا نشود.
 */

const CONTENT_TYPES: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  avif: "image/avif",
  pdf: "application/pdf",
};

const INLINE_SAFE = /^image\/(webp|png|jpeg|gif|avif)$/;
const SAFE_NAME = /^[\w][\w.-]{0,120}$/i;

type CacheHeaders = Record<string, string>;

function buildCacheHeaders(etag: string, lastModified: string): CacheHeaders {
  return {
    "Cache-Control": "public, max-age=31536000, immutable",
    "CDN-Cache-Control": "max-age=31536000",
    "Cloudflare-CDN-Cache-Control": "max-age=31536000",
    "Surrogate-Control": "max-age=31536000",
    Expires: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toUTCString(),
    ETag: etag,
    "Last-Modified": lastModified,
  };
}

function isNotModified(request: Request, etag: string, lastModifiedMs: number): boolean {
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) {
    return ifNoneMatch.split(",").map((v) => v.trim()).includes(etag);
  }
  const ifModifiedSince = request.headers.get("if-modified-since");
  if (!ifModifiedSince) return false;
  const since = Date.parse(ifModifiedSince);
  return Number.isFinite(since) && since >= Math.floor(lastModifiedMs / 1000) * 1000;
}

function fileResponse(params: {
  data: Buffer;
  contentType: string;
  etag: string;
  lastModified: string;
  fileName: string;
  cacheHeaders: CacheHeaders;
}): Response {
  const inlineSafe = INLINE_SAFE.test(params.contentType);
  return new Response(new Uint8Array(params.data), {
    headers: {
      ...params.cacheHeaders,
      "Content-Type": params.contentType,
      "Content-Length": String(params.data.byteLength),
      "Content-Disposition": inlineSafe
        ? "inline"
        : `attachment; filename="${encodeURIComponent(params.fileName)}"`,
      ...(inlineSafe ? {} : { "Content-Security-Policy": "default-src 'none'; sandbox" }),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;

  if (!segments || segments.length < 1 || segments.length > 2) {
    return new Response("Not found", { status: 404 });
  }
  if (!segments.every((segment) => SAFE_NAME.test(segment))) {
    return new Response("Not found", { status: 404 });
  }

  const fileName = segments[segments.length - 1];
  const mediaPath = segments.join("/");
  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  const fallbackContentType = CONTENT_TYPES[ext];
  if (!fallbackContentType) {
    return new Response("Not found", { status: 404 });
  }

  // نسخه ۴.۰.۱ — نسخه‌ی عرض‌دار (?w=960) برای کاور کارت‌ها و لوگو. فقط
  // عرض‌های مجاز قبول می‌شوند و تصویر اصلی هیچ‌وقت بازنویسی نمی‌شود.
  const width = parseVariantWidth(new URL(request.url).searchParams.get("w"));

  // ---------- ۱) دیتابیس ----------
  const meta = await getMediaMeta(mediaPath);
  if (meta) {
    const etag = width ? `"${meta.sha256}-w${width}"` : `"${meta.sha256}"`;
    const lastModifiedMs = meta.createdAt.getTime();
    const cacheHeaders = buildCacheHeaders(etag, new Date(lastModifiedMs).toUTCString());
    if (isNotModified(request, etag, lastModifiedMs)) {
      return new Response(null, { status: 304, headers: cacheHeaders });
    }

    const file = await getMediaFile(mediaPath);
    if (!file) return new Response("Not found", { status: 404 });

    const sniffed = sniffImageType(file.data);
    const contentType = sniffed?.mime ?? meta.mimeType ?? fallbackContentType;
    const resized = width ? await resizeImageToWidth(file.data, width, `upload:${mediaPath}`) : null;
    return fileResponse({
      data: resized ?? file.data,
      contentType: resized ? "image/webp" : contentType,
      etag,
      lastModified: new Date(lastModifiedMs).toUTCString(),
      fileName,
      cacheHeaders,
    });
  }

  // ---------- ۲) دیسک (legacy) ----------
  const filePath = path.join(process.cwd(), "public", "uploads", ...segments);
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return new Response("Not found", { status: 404 });

    const baseTag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const etag = width ? `"${baseTag}-w${width}"` : baseTag;
    const cacheHeaders = buildCacheHeaders(etag, new Date(info.mtimeMs).toUTCString());
    if (isNotModified(request, etag, info.mtimeMs)) {
      return new Response(null, { status: 304, headers: cacheHeaders });
    }

    const data = await readFile(filePath);
    const sniffed = sniffImageType(data);
    const contentType = sniffed?.mime ?? fallbackContentType;
    const resized = width ? await resizeImageToWidth(data, width, `upload:${mediaPath}`) : null;
    return fileResponse({
      data: resized ?? data,
      contentType: resized ? "image/webp" : contentType,
      etag,
      lastModified: new Date(info.mtimeMs).toUTCString(),
      fileName,
      cacheHeaders,
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

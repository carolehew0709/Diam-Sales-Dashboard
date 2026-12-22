import { ApiError, currentUser, sameOrigin } from "@/lib/auth";
import { canAccessSuppliersPortal } from "@/lib/permissions";
import { supplierFeedback } from "@/lib/supplier-feedback";
import { suppliersRuntimePath } from "@/lib/suppliers-portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
};

const inlineAttachmentTypes = new Set([
  "image/jpeg", "image/png", "image/gif", "image/webp", "image/avif",
]);

function failure(status: number, error: string) {
  return Response.json({ ok: false, error }, { status, headers: privateHeaders });
}

async function proxy(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const user = await currentUser();
    if (!canAccessSuppliersPortal(user))
      throw new ApiError(403, "common.noAccess");
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    if (hasBody) {
      if (!request.headers.get("origin"))
        throw new ApiError(403, "Origin required.");
      sameOrigin(request);
    }

    const { path } = await params;
    if (path.some((part) => !/^[\w.\-]+$/.test(part) || part === "." || part === ".."))
      return failure(404, "Not found.");
    const relative = "/" + path.map(encodeURIComponent).join("/");
    const route = relative.toLowerCase();
    if (["/api/login", "/api/logout", "/login.html"].includes(route))
      return failure(404, "Not found.");

    const secret = process.env.DIAM_SUPPLIER_PROXY_SECRET;
    const port = process.env.DIAM_SUPPLIER_PORT ?? "4317";
    if (!secret || !/^[a-f\d]{64}$/i.test(secret) ||
        !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
      return failure(503, "Suppliers Portal is not configured.");

    const url = new URL("http://127.0.0.1:" + port);
    url.pathname = relative;
    url.search = new URL(request.url).search;
    const headers = new Headers({
      Authorization: "Bearer " + secret,
      "X-DIAM-Supplier-Actor": Buffer.from(user.name).toString("base64url"),
    });
    const contentType = request.headers.get("content-type");
    if (hasBody && contentType) headers.set("Content-Type", contentType);

    const options: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(120_000),
    };
    if (hasBody && request.body) {
      options.body = request.body;
      options.duplex = "half";
    }
    const upstream = await fetch(url, options);
    const responseHeaders = new Headers(privateHeaders);
    for (const key of ["content-type", "content-disposition"]) {
      const value = upstream.headers.get(key);
      if (value) responseHeaders.set(key, value);
    }
    const location = upstream.headers.get("location");
    if (location) {
      if (!location.startsWith("/") || location.startsWith("//") || location.includes("\\"))
        return failure(502, "Suppliers Portal returned an invalid redirect.");
      const destination = new URL(location, url);
      if (destination.origin !== url.origin) return failure(502, "Suppliers Portal returned an invalid redirect.");
      responseHeaders.set("Location", suppliersRuntimePath + destination.pathname + destination.search + destination.hash);
    }
    if (route.startsWith("/uploads/") || route.startsWith("/api/file/")) {
      const media = responseHeaders.get("content-type")?.split(";")[0].toLowerCase() ?? "";
      if (!inlineAttachmentTypes.has(media)) {
        const disposition = responseHeaders.get("content-disposition");
        responseHeaders.set("Content-Type", "application/octet-stream");
        responseHeaders.set("Content-Disposition", disposition?.replace(/^inline/i, "attachment") ?? "attachment");
      }
    }
    if (request.method === "GET" && upstream.ok &&
        ["/admin.js", "/detail.js", "/form.js"].includes(route) &&
        responseHeaders.get("Content-Type")?.includes("javascript")) {
      return new Response(supplierFeedback(route, await upstream.text()), {
        status: upstream.status, headers: responseHeaders,
      });
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    if (error instanceof ApiError) return failure(error.status, error.message);
    return failure(502, "Suppliers Portal is temporarily unavailable.");
  }
}

export { proxy as GET, proxy as HEAD, proxy as POST, proxy as DELETE };

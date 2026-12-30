// GET /files/* -- streams a previously uploaded file back out of R2.
// Catch-all route (Cloudflare Pages' [[path]] convention) so nested folder
// keys like "proofs/<uuid>.png" resolve correctly.
export async function onRequestGet({ request, env, params }) {
  const key = Array.isArray(params.path) ? params.path.join("/") : params.path;
  const obj = await env.UPLOADS.get(key);
  if (!obj) return new Response("Not found", { status: 404 });

  const etag = obj.httpEtag;
  if (request.headers.get("If-None-Match") === etag) {
    return new Response(null, { status: 304, headers: { etag } });
  }

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  const type = (headers.get("content-type") || "").toLowerCase();
  // Anything that isn't a known image/video (e.g. files uploaded before the
  // allowlist existed) is forced to download and can never render as a page.
  const safe = /^(image\/(jpeg|png|webp|gif|heic|heif)|video\/(mp4|quicktime|webm))$/.test(type);
  if (!safe) {
    headers.set("content-type", "application/octet-stream");
    headers.set("Content-Disposition", "attachment");
  }
  headers.set("etag", etag);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "sandbox; default-src 'none'");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(obj.body, { headers });
}

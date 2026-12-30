// POST /api/upload -- accepts multipart/form-data with a `file` field (and
// an optional `folder` field), stores it in R2 and returns a same-origin URL.
// Public on purpose (customers upload deposit screenshots and reference
// photos without accounts), so it only accepts images and short videos --
// anything else (html, svg, js...) would be served from this origin by
// /files/* and could run script on the site.
const ALLOWED = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "image/heic": "heic", "image/heif": "heif",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
};
const json = (body, status = 200) => Response.json(body, { status });

export async function onRequestPost({ request, env }) {
  let formData;
  try {
    formData = await request.formData();
  } catch {
    return json({ error: "Invalid upload" }, 400);
  }
  const file = formData.get("file");
  if (!file || typeof file === "string") return json({ error: "Missing file" }, 400);

  const MAX_BYTES = 25 * 1024 * 1024;
  if (file.size > MAX_BYTES) return json({ error: "File too large (25MB max)" }, 413);

  const ext = ALLOWED[(file.type || "").toLowerCase()];
  if (!ext) return json({ error: "Only photos and videos can be uploaded" }, 415);

  const folderRaw = formData.get("folder");
  const folder = (typeof folderRaw === "string" ? folderRaw : "uploads").replace(/[^a-z0-9_-]/gi, "").slice(0, 32) || "uploads";
  // Extension comes from the validated type, never from the client's filename.
  const key = `${folder}/${crypto.randomUUID()}.${ext}`;

  await env.UPLOADS.put(key, file.stream(), { httpMetadata: { contentType: file.type.toLowerCase() } });
  return json({ file_url: `/files/${key}` });
}

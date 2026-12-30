import { notifyBookingCreated } from "../_lib/notify.js";
import { slotProblem, ACTIVE_STATUSES } from "../_lib/slots.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HAIR_TYPES = ["human_hair", "synthetic_hair", "curly_extensions", "straight_extensions", "body_wave_hair"];
const HAIR_SIZES = ["extra_small", "small", "small_medium", "medium", "large", "extra_large"];
const HAIR_LENGTHS = ["shoulder", "mid_back", "waist", "hip", "custom"];
const oneOf = (v, list) => (list.includes(v) ? v : null);
const clip = (v, n) => (v == null ? null : String(v).slice(0, n));
const fail = (error, status = 400) => Response.json({ error }, { status });

// GET /api/bookings -- public, read-only. Used only to compute which time
// slots are already taken on a given date (see DateTimeSelector.jsx). This
// endpoint is intentionally restricted to non-identifying columns only --
// bookings also stores customer_name/email/phone/notes, which must never be
// exposed on a public endpoint. Replaces base44.entities.Booking.filter(...).
export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    "SELECT appointment_date, appointment_time, status FROM bookings"
  ).all();

  return Response.json(results, {
    headers: { "Cache-Control": "public, max-age=10" },
  });
}

const REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I -- avoids ambiguity when read aloud/typed
function generateReference() {
  let ref = "CQ-";
  for (let i = 0; i < 6; i++) ref += REF_CHARS[Math.floor(Math.random() * REF_CHARS.length)];
  return ref;
}

// POST /api/bookings -- creates a booking. Deposit is paid by Interac
// e-Transfer (manual, not Stripe) before this is called; PaymentProof.jsx
// uploads the screenshot via /api/upload first and passes the resulting URL
// here as payment_proof_url. Status starts "pending" -- staff confirm the
// deposit manually (within 24h, per the UI copy) via the admin panel, which
// is separate, not-yet-migrated work.
export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400 });
  }

  const {
    hairstyle_id, hairstyle_name, hair_type, hair_size, hair_length,
    inspiration_link, inspiration_media, appointment_date, appointment_time,
    customer_name, customer_email, customer_phone, notes, total_price,
    requires_quote, extension_products, extension_source, payment_proof_url,
  } = body;

  if (!hairstyle_name || !appointment_date || !appointment_time || !customer_name || !customer_email) {
    return fail("Missing required booking fields");
  }
  if (!EMAIL_RE.test(String(customer_email).trim())) return fail("Please enter a valid email address");

  const { results: availRows } = await env.DB.prepare(
    "SELECT specific_date, start_time, end_time, is_blocked, day_of_week, is_available FROM availability"
  ).all();
  const rows = availRows.map((r) => ({ ...r, is_blocked: !!r.is_blocked, is_available: !!r.is_available }));
  const problem = slotProblem(appointment_date, appointment_time, rows);
  if (problem) return fail(problem, 409);

  const taken = await env.DB
    .prepare(`SELECT 1 FROM bookings WHERE appointment_date = ? AND appointment_time = ? AND status IN (${ACTIVE_STATUSES.map(() => "?").join(",")})`)
    .bind(appointment_date, appointment_time, ...ACTIVE_STATUSES)
    .first();
  if (taken) return fail("Sorry, that time was just booked. Please pick another.", 409);

  const price = Number(total_price);
  const safePrice = Number.isFinite(price) ? Math.min(Math.max(price, 0), 10000) : 0;

  const id = crypto.randomUUID();
  let reference_number = generateReference();
  // Collision is astronomically unlikely (33^6 combos) but cheap to guard anyway.
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await env.DB
      .prepare("SELECT 1 FROM bookings WHERE reference_number = ?")
      .bind(reference_number)
      .first();
    if (!existing) break;
    reference_number = generateReference();
  }

  try {
    await env.DB.prepare(
      `INSERT INTO bookings (
        id, reference_number, hairstyle_id, hairstyle_name, hair_type, hair_size, hair_length,
        inspiration_link, inspiration_media, appointment_date, appointment_time,
        customer_name, customer_email, customer_phone, notes, total_price, requires_quote,
        status, payment_status, payment_proof_url, extension_products, extension_source
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(
      id, reference_number, hairstyle_id || null, clip(hairstyle_name, 200),
      oneOf(hair_type, HAIR_TYPES), oneOf(hair_size, HAIR_SIZES), oneOf(hair_length, HAIR_LENGTHS),
      clip(inspiration_link, 500), JSON.stringify(Array.isArray(inspiration_media) ? inspiration_media.slice(0, 10) : []),
      appointment_date, appointment_time,
      clip(customer_name, 120), String(customer_email).trim().slice(0, 200), clip(customer_phone, 40), clip(notes, 2000),
      safePrice, requires_quote ? 1 : 0,
      "pending", "unpaid", clip(payment_proof_url, 500),
      JSON.stringify(Array.isArray(extension_products) ? extension_products.slice(0, 20) : []), clip(extension_source, 200)
    ).run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e?.message))) return fail("Sorry, that time was just booked. Please pick another.", 409);
    return fail("Could not save your booking. Please try again.", 500);
  }

  const row = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  context.waitUntil(notifyBookingCreated(env, row));

  return Response.json({ ref: reference_number });
}

import { notifyOrderCreated } from "../_lib/notify.js";

// POST /api/orders -- creates an order after Interac e-Transfer payment
// (manual, not Stripe) with an uploaded proof screenshot, same pattern as
// bookings. Replaces base44.functions.invoke('saveOrderDeposit', ...).
const ORDER_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
function generateOrderNumber() {
  let n = "ORD-";
  for (let i = 0; i < 6; i++) n += ORDER_CHARS[Math.floor(Math.random() * ORDER_CHARS.length)];
  return n;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const fail = (error, status = 400) => Response.json({ error }, { status });
const safeParse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400 });
  }

  const { items, customerInfo, payment_proof_image } = body;

  if (!Array.isArray(items) || items.length === 0 || !customerInfo?.name || !customerInfo?.email) {
    return new Response(
      JSON.stringify({ error: "Missing required order fields" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  if (items.length > 50) return fail("Too many items");
  if (!EMAIL_RE.test(String(customerInfo.email).trim())) return fail("Please enter a valid email address");

  // Never trust prices from the browser: rebuild each line from the products table.
  const cleanItems = [];
  for (const it of items) {
    const qty = Number(it?.quantity ?? 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) return fail("Invalid quantity");
    const p = it?.product_id
      ? await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(it.product_id).first()
      : null;
    if (!p || !p.is_active) return fail("An item in your cart is no longer available");
    const lengthPrices = safeParse(p.length_prices, null);
    let unit;
    if (lengthPrices && Object.keys(lengthPrices).length) {
      unit = lengthPrices[it.selected_length];
      if (unit == null) return fail("Please re-select a length for an item in your cart");
    } else {
      unit = p.sale_price && p.sale_price < p.price ? p.sale_price : p.price;
    }
    unit = Number(unit);
    if (!Number.isFinite(unit) || unit < 0) return fail("An item in your cart has an invalid price");
    cleanItems.push({ ...it, product_name: p.name, price: unit, quantity: qty });
  }
  const subtotal = Math.round(cleanItems.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100;

  const id = crypto.randomUUID();
  let order_number = generateOrderNumber();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await env.DB
      .prepare("SELECT 1 FROM orders WHERE order_number = ?")
      .bind(order_number)
      .first();
    if (!existing) break;
    order_number = generateOrderNumber();
  }

  await env.DB.prepare(
    `INSERT INTO orders (
      id, order_number, customer_name, customer_email, customer_phone,
      items, subtotal, total, status, payment_status, payment_proof_image
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(
    id, order_number, String(customerInfo.name).slice(0, 120), String(customerInfo.email).trim().slice(0, 200), customerInfo.phone ? String(customerInfo.phone).slice(0, 40) : null,
    JSON.stringify(cleanItems), subtotal, subtotal, "pending", "unpaid", payment_proof_image || null
  ).run();

  const row = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  context.waitUntil(notifyOrderCreated(env, row));

  return Response.json({ order_number });
}

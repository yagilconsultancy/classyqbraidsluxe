// GET /api/products -- public, read-only. Replaces base44.entities.Product
// for the public pages (Shop, HeroSection). Returns every row; the frontend
// filters is_active/category/product_type client-side, same as before.
const safeParse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM products ORDER BY created_date DESC"
  ).all();

  const products = results.map((row) => ({
    ...row,
    images: safeParse(row.images, []),
    length_prices: safeParse(row.length_prices, null),
    lengths: safeParse(row.lengths, []),
    colors: safeParse(row.colors, []),
    is_active: !!row.is_active,
    featured: !!row.featured,
  }));

  return Response.json(products, {
    headers: { "Cache-Control": "public, max-age=60" },
  });
}

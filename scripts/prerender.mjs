// Runs after `vite build`. Writes real HTML for every public page into dist/ so search engines
// can read titles, descriptions, styles, prices and booking info without running JavaScript.
// Data comes from the live public API when reachable, else from seo/snapshot.json.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const meta = JSON.parse(readFileSync("src/seo/pages.json", "utf8"));
const { site, pages } = meta;
const LOGO = `${site.url}/files/assets/750723589_Gemini_Generated_Image_sgit5asgit5asgit1.png`;

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (n) => `$${Number(n).toFixed(Number(n) % 1 ? 2 : 0)}`;

async function loadData() {
  const snap = JSON.parse(readFileSync("seo/snapshot.json", "utf8"));
  const get = async (path) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetch(`${site.url}${path}`, { signal: ctrl.signal });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  };
  let hairstyles = snap.hairstyles, products = snap.products, source = "snapshot";
  try {
    const [h, p] = await Promise.all([get("/api/hairstyles"), get("/api/products")]);
    if (Array.isArray(h) && h.length) { hairstyles = h.filter((x) => x.is_active !== false); products = (Array.isArray(p) ? p : []).filter((x) => x.is_active !== false); source = "live"; }
  } catch (e) { console.warn(`prerender: live data unavailable (${e.message}), using snapshot`); }
  console.log(`prerender: data from ${source}: ${hairstyles.length} styles, ${products.length} products`);
  return { hairstyles, products };
}

const productPrice = (p) => {
  const lens = p.length_prices ? Object.values(p.length_prices).map(Number).filter(Boolean) : [];
  return lens.length ? Math.min(...lens) : (p.sale_price || p.price);
};
const abs = (u) => (u ? (u.startsWith("http") ? u : site.url + u) : undefined);

function salon(extra = {}) {
  return {
    "@context": "https://schema.org",
    "@type": "HairSalon",
    "@id": `${site.url}/#business`,
    name: site.name,
    url: site.url,
    image: LOGO,
    logo: LOGO,
    telephone: site.phone,
    email: site.email,
    description: pages["/"].description,
    address: { "@type": "PostalAddress", addressLocality: site.locality, addressRegion: site.region, addressCountry: site.country },
    areaServed: { "@type": "City", name: "London, Ontario" },
    sameAs: [site.instagram, site.tiktok],
    ...extra,
  };
}

const nav = `<nav aria-label="Main"><a href="/">Home</a> <a href="/styles">Styles</a> <a href="/book">Book</a> <a href="/shop">Shop</a> <a href="/about">About</a> <a href="/contact">Contact</a></nav>`;
const footer = `<footer><p>${esc(site.name)}, ${esc(site.locality)}, Ontario. <a href="tel:${site.phone}">${esc(site.phoneDisplay)}</a> · <a href="mailto:${site.email}">${esc(site.email)}</a></p><p><a href="/privacy-policy">Privacy Policy</a> · <a href="/terms-of-service">Terms of Service</a></p></footer>`;

const styleList = (list) => `<ul>${list.map((s) => `<li><a href="/book?style=${esc(s.id)}"><strong>${esc(s.name)}</strong></a>${s.starting_price != null ? ` — from ${money(s.starting_price)}` : ""}${s.description ? `<br>${esc(s.description)}` : ""}</li>`).join("")}</ul>`;
const cap = (c) => String(c || "other").replace(/[-_]/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

function bodyFor(route, { hairstyles, products }) {
  const top = `<header><p><a href="/"><strong>${esc(site.name)}</strong></a></p>${nav}</header>`;
  let main = "";
  if (route === "/") {
    main = `<h1>Luxury braiding salon in London, Ontario</h1>
<p>${esc(pages["/"].description)}</p>
<p><a href="/book">Book an appointment</a> · <a href="/shop">Shop hair extensions</a></p>
<h2>Popular styles</h2>${styleList(hairstyles.slice(0, 8))}<p><a href="/styles">See every style and price</a></p>
<h2>How booking works</h2><ol><li>Choose your style.</li><li>Pick size, length and extensions.</li><li>Choose a date and time.</li><li>Add your details and pay the $30 deposit, which is deducted from your final price.</li><li>Get your confirmation and reminders by email.</li></ol>
<h2>Hair extensions</h2><p>Premium pre-stretched braiding hair and extensions, available in our <a href="/shop">online shop</a>.</p>`;
  } else if (route === "/styles") {
    const cats = [...new Set(hairstyles.map((s) => s.category || "other"))];
    main = `<h1>Braiding styles and prices in London, Ontario</h1><p>Prices start at the smallest size and increase with size and length. Choose a style to book it.</p>` +
      cats.map((c) => `<h2>${esc(cap(c))}</h2>${styleList(hairstyles.filter((s) => (s.category || "other") === c))}`).join("");
  } else if (route === "/book") {
    main = `<h1>Book a braiding appointment</h1>
<p>Book online in London, Ontario. No account needed.</p>
<ol><li>Style: choose from our menu.</li><li>Size and length: set the details that match your hair goals.</li><li>Extensions: bring your own or add ours.</li><li>Date and time: pick an available slot.</li><li>Your info: name, email and phone.</li><li>Review and confirm.</li></ol>
<p>A $30 deposit is due when you book. It reserves your spot and is deducted from your final price. Styles that need a custom quote are priced over WhatsApp before your appointment. You receive a confirmation by email.</p>
<h2>Styles you can book</h2>${styleList(hairstyles)}`;
  } else if (route === "/shop") {
    main = `<h1>Hair extensions and braiding hair</h1><p>Premium braiding hair chosen by our London, Ontario salon.</p><ul>${products.map((p) => `<li><strong>${esc(p.name)}</strong>${productPrice(p) != null ? ` — ${p.length_prices ? "from " : ""}${money(productPrice(p))}` : ""}${p.description ? `<br>${esc(String(p.description).slice(0, 300))}` : ""}</li>`).join("")}</ul>`;
  } else if (route === "/about") {
    main = `<h1>About ${esc(site.name)}</h1>
<p>ClassyqBraidsLuxe was born from a passion for the art of hair braiding and a commitment to elevating it to a luxury experience. Based in London, Ontario, it has grown from a personal journey into protective styling into a destination for women who want excellence.</p>
<p>Every braid blends traditional technique with contemporary style. Beyond braiding, we curate premium hair extensions chosen for quality, longevity and a natural look.</p>
<h2>Our mission</h2><p>To redefine the hair braiding experience by merging artistry with luxury, and to help every woman express her unique beauty through premium styling services and products.</p>`;
  } else if (route === "/contact") {
    main = `<h1>Contact ${esc(site.name)}</h1><p>Questions about a style, a quote or an order? Reach us in London, Ontario.</p>
<ul><li>Phone: <a href="tel:${site.phone}">${esc(site.phoneDisplay)}</a></li><li>Email: <a href="mailto:${site.email}">${esc(site.email)}</a></li><li>Location: London, Ontario</li><li>Instagram: <a href="${site.instagram}">@classyqbraids.ca</a></li><li>TikTok: <a href="${site.tiktok}">@classyqbraids</a></li></ul>`;
  } else if (route === "/privacy-policy") {
    main = `<h1>Privacy Policy</h1><p>${esc(pages[route].description)}</p>`;
  } else {
    main = `<h1>Terms of Service</h1><p>${esc(pages[route].description)}</p>`;
  }
  return `<div id="seo-static" style="max-width:760px;margin:0 auto;padding:24px 20px;font:16px/1.6 system-ui,sans-serif;color:#1a1a1a">${top}<main>${main}</main>${footer}</div>`;
}

function jsonLdFor(route, { hairstyles, products }) {
  const url = site.url + (route === "/" ? "/" : route);
  const out = [salon()];
  out.push({ "@context": "https://schema.org", "@type": "WebPage", name: pages[route].title, description: pages[route].description, url, isPartOf: { "@id": `${site.url}/#business` } });
  if (route === "/styles") {
    out.push({ "@context": "https://schema.org", "@type": "OfferCatalog", name: "Braiding styles", itemListElement: hairstyles.filter((s) => s.starting_price != null).map((s) => ({ "@type": "Offer", priceCurrency: site.currency, price: String(s.starting_price), priceSpecification: { "@type": "PriceSpecification", priceCurrency: site.currency, minPrice: s.starting_price }, itemOffered: { "@type": "Service", name: s.name, serviceType: cap(s.category), provider: { "@id": `${site.url}/#business` }, areaServed: "London, Ontario", ...(s.images?.[0] ? { image: abs(s.images[0]) } : {}) } })) });
  }
  if (route === "/shop") {
    out.push({ "@context": "https://schema.org", "@type": "ItemList", itemListElement: products.filter((p) => productPrice(p) != null).map((p, i) => ({ "@type": "ListItem", position: i + 1, item: { "@type": "Product", name: p.name, ...(p.description ? { description: String(p.description).slice(0, 300) } : {}), ...(p.images?.[0] ? { image: abs(p.images[0]) } : {}), offers: { "@type": "Offer", priceCurrency: site.currency, price: String(productPrice(p)), availability: "https://schema.org/InStock", url: `${site.url}/shop` } } })) });
  }
  return out;
}

function headFor(route, data) {
  const m = pages[route];
  const url = site.url + (route === "/" ? "/" : route);
  const ld = jsonLdFor(route, data).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n    ");
  return `<title>${esc(m.title)}</title>
    <meta name="description" content="${esc(m.description)}" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${esc(site.name)}" />
    <meta property="og:title" content="${esc(m.title)}" />
    <meta property="og:description" content="${esc(m.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${LOGO}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${esc(m.title)}" />
    <meta name="twitter:description" content="${esc(m.description)}" />
    ${ld}`;
}

const template = readFileSync("dist/index.html", "utf8");
if (!template.includes("<title>") || !template.includes('<div id="root"></div>')) throw new Error("prerender: unexpected dist/index.html shape");
const data = await loadData();

for (const route of Object.keys(pages)) {
  const html = template
    .replace(/<title>[^<]*<\/title>/, headFor(route, data))
    .replace('<div id="root"></div>', `<div id="root">${bodyFor(route, data)}</div>`);
  const dir = route === "/" ? "dist" : `dist${route}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/index.html`, html);
}

const urls = Object.keys(pages).map((r) => `  <url><loc>${site.url}${r === "/" ? "/" : r}</loc></url>`).join("\n");
writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
writeFileSync("dist/robots.txt", `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\nDisallow: /api/\nDisallow: /shop/cart\nDisallow: /shop/order-confirmed\nDisallow: /payment-proof\n\nSitemap: ${site.url}/sitemap.xml\n`);
console.log(`prerender: wrote ${Object.keys(pages).length} pages, sitemap.xml, robots.txt`);

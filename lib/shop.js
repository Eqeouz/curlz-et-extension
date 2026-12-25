// Everything behind the shop: the product list, uploaded photos, and saving from My Shop.
// Products live in one Firestore document. Saving uses the signed-in person's own
// Google token, so firestore.rules decides who may change anything.
import crypto from "node:crypto";
import { SHOP, CATEGORIES, PRODUCTS } from "./starting-products.js";
import config from "../firebase-config.json" with { type: "json" };

// for tests only: point at a pretend database
const testing = process.env.FIRESTORE_TEST_HOST;
const cfg = testing ? { projectId: "demo-curlz", apiKey: "fake", authDomain: "localhost", appId: "1:1:web:1" } : config.projectId && config.apiKey ? config : null;
const FS_HOST = testing || "https://firestore.googleapis.com";
const docUrl = (name, query = "") => `${FS_HOST}/v1/projects/${cfg.projectId}/databases/${encodeURIComponent(cfg.firestoreDatabaseId || "(default)")}/documents/${name}?key=${cfg.apiKey}${query}`;

class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }
async function firestore(method, name, { token, fields, query, wait = 8000 } = {}) {
  const res = await fetch(docUrl(name, query), {
    method, signal: AbortSignal.timeout(wait),
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: fields && JSON.stringify({ fields }),
  });
  if (res.ok) return res.json();
  if (res.status === 404 && method !== "PATCH") return null;
  if (res.status === 401) throw new Refused(401, "Please sign in again.");
  if (res.status === 403) throw new Refused(403, "This account can't make changes.");
  if (res.status === 409 || res.status === 400 && /FAILED_PRECONDITION/.test(await res.clone().text())) throw new Refused(409, "busy");
  throw new Refused(502, "The shop's storage didn't answer. Please try again.");
}

let list = PRODUCTS, version = null;
async function readCatalog(wait) {
  const doc = await firestore("GET", "shop/catalog", { wait });
  if (doc) { list = JSON.parse(doc.fields.products.stringValue); version = doc.updateTime; } else { list = PRODUCTS; version = null; }
}

// change = function that edits a copy of the newest list. Retries if someone else saved first.
async function changeCatalog(token, change) {
  for (let tries = 0; ; tries++) {
    await readCatalog();
    const next = structuredClone(list); change(next);
    const guard = version ? `&currentDocument.updateTime=${encodeURIComponent(version)}` : "&currentDocument.exists=false";
    try {
      const doc = await firestore("PATCH", "shop/catalog", { token, query: guard, fields: { products: { stringValue: JSON.stringify(next) } } });
      list = next; version = doc.updateTime; return;
    } catch (e) { if (e.status !== 409 || tries > 2) throw e.status === 409 ? new Refused(409, "Someone else just saved. Please try again.") : e; }
  }
}

// ---- checking what the form sends
const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const many = v => (Array.isArray(v) ? v : []).map(x => text(x, 40)).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 20);
function clean(p) {
  const name = text(p.name, 60); if (!name) throw new Refused(400, "Please add a name.");
  const cat = CATEGORIES.find(c => c.id === p.cat && c.id !== "all")?.id; if (!cat) throw new Refused(400, "Please choose a category.");
  const price = p.price === null || p.price === "" || p.price === undefined ? null : Number(p.price);
  if (price !== null && !(Number.isInteger(price) && price > 0 && price <= 100_000_000)) throw new Refused(400, "Please check the price.");
  return { name, cat, note: text(p.note, 80), price, unit: text(p.unit, 30), colors: many(p.colors), lengths: many(p.lengths), inStock: p.inStock !== false };
}
function photoType(b) {
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}
const uploaded = img => /^\/photo\/([a-f0-9]{24})$/.exec(img || "")?.[1];
async function savePhoto(token, base64) {
  const b = Buffer.from(String(base64), "base64");
  if (b.length > 150_000 || !photoType(b)) throw new Refused(400, "That photo couldn't be used. Please try another one.");
  const id = crypto.randomBytes(12).toString("hex");
  await firestore("PATCH", `photos/${id}`, { token, query: "&currentDocument.exists=false", fields: { data: { stringValue: b.toString("base64") } } });
  return `/photo/${id}`;
}
const dropPhoto = async (token, img) => { const id = uploaded(img); if (id) await firestore("DELETE", `photos/${id}`, { token }).catch(() => {}); };

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const inScript = v => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

// ---- public: the product list the shop page loads. The CDN keeps a copy, and saving clears it.
async function productsJs() {
  let fresh = true;
  if (cfg) { try { await readCatalog(3000); } catch (e) { fresh = false; console.error("Using the last known list:", e.message); } }
  return new Response(`const SHOP=${inScript(SHOP)};\nconst CATEGORIES=${inScript(CATEGORIES)};\nconst PRODUCTS=${inScript(list)};\n`, { headers: {
    "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate",
    "netlify-cdn-cache-control": fresh ? "public, durable, s-maxage=300, stale-while-revalidate=600" : "public, s-maxage=10", "netlify-cache-tag": "products" } });
}
async function photo(id) {
  const doc = cfg && await firestore("GET", `photos/${id}`); if (!doc) return new Response(null, { status: 404 });
  const b = Buffer.from(doc.fields.data.stringValue, "base64");
  return new Response(b, { headers: { "content-type": photoType(b), "x-content-type-options": "nosniff", "cache-control": "public, max-age=31536000, immutable", "netlify-cdn-cache-control": "public, durable, max-age=31536000, immutable" } });
}

// ---- My Shop
async function save(token, id, body) {
  const fields = clean(body), fresh = id === "new", img = body.photo ? await savePhoto(token, body.photo) : null;
  if (fresh && !img) throw new Refused(400, "Please add a photo.");
  let old = null;
  try {
    await changeCatalog(token, all => {
      if (fresh) return void all.unshift({ id: "p" + crypto.randomBytes(5).toString("hex"), ...fields, img });
      const i = all.findIndex(p => p.id === id); if (i < 0) throw new Refused(404, "That product was already deleted.");
      old = all[i].img; all[i] = { ...all[i], ...fields, img: img || old };
    });
  } catch (e) { if (img) await dropPhoto(token, img); throw e; }
  if (img) await dropPhoto(token, old);
}
const stock = (token, id, body) => changeCatalog(token, all => {
  const p = all.find(p => p.id === id); if (!p) throw new Refused(404, "That product was already deleted.");
  p.inStock = body.inStock === true;
});
async function remove(token, id) {
  let img; await changeCatalog(token, all => { const i = all.findIndex(p => p.id === id); if (i >= 0) img = all.splice(i, 1)[0].img; });
  await dropPhoto(token, img);
}

// one function answers /products.js, /photo/… and /api/…  (purge clears the CDN's copy of the list)
export async function handle(req, purge = async () => {}) {
  const { pathname } = new URL(req.url), m = req.method;
  try {
    if (m === "GET" && pathname === "/products.js") return await productsJs();
    const pic = /^\/photo\/([a-f0-9]{24})$/.exec(pathname); if (m === "GET" && pic) return await photo(pic[1]);
    if (m === "GET" && pathname === "/api/firebase") return json(200, cfg);
    const route = /^\/api\/shop(?:\/([\w-]{1,60}))?$/.exec(pathname); if (!route) return json(404, { error: "Not found" });
    if (!cfg) throw new Refused(503, "Firebase isn't connected yet.");
    const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") || "")?.[1]; if (!token) throw new Refused(401, "Please sign in.");
    await firestore("GET", "private/access", { token }); // refused by firestore.rules unless the email is on the list
    const id = route[1];
    if (m === "GET" && !id) await readCatalog();
    else {
      if (!id || !["PUT", "PATCH", "DELETE"].includes(m)) return json(405, { error: "Not allowed" });
      let body = {}; if (m !== "DELETE") { const raw = await req.text(); if (raw.length > 300_000) throw new Refused(413, "That photo is too large."); try { body = JSON.parse(raw) || {}; } catch { throw new Refused(400, "That couldn't be read. Please try again."); } }
      await (m === "PUT" ? save(token, id, body) : m === "PATCH" ? stock(token, id, body) : remove(token, id));
      await purge().catch(e => console.error("Could not clear the CDN copy:", e.message));
    }
    return json(200, { products: list, categories: CATEGORIES.filter(c => c.id !== "all") });
  } catch (e) {
    if (!(e instanceof Refused)) console.error(e);
    return json(e.status || 502, { error: e instanceof Refused ? e.message : "Something went wrong. Please try again." });
  }
}

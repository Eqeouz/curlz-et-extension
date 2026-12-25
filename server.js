// Serves the shop, the private My Shop page (/manage), and the product list.
// Products live in one Firestore document. Saving uses the signed-in person's own
// Google token, so firestore.rules decides who may change anything.
import express from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const prod = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT) || 3000;
const file = (...p) => path.join(root, ...p);

// ---- the supplied list: used until the first save, and whenever Firestore can't be reached
const original = new Function(fs.readFileSync(file("public/products.js"), "utf8") + "\nreturn {SHOP,CATEGORIES,PRODUCTS};")();

// ---- Firebase settings, written by AI Studio when Firebase is connected
function firebaseConfig() {
  try { const c = JSON.parse(fs.readFileSync(file("firebase-applet-config.json"), "utf8")); return c.projectId && c.apiKey ? c : null; }
  catch { return null; }
}
const cfg = firebaseConfig();
const FS_HOST = process.env.FIRESTORE_TEST_HOST || "https://firestore.googleapis.com";
const docUrl = (name, query = "") => `${FS_HOST}/v1/projects/${cfg.projectId}/databases/${encodeURIComponent(cfg.firestoreDatabaseId || "(default)")}/documents/${name}?key=${cfg.apiKey}${query}`;

class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }
async function firestore(method, name, { token, fields, query } = {}) {
  const res = await fetch(docUrl(name, query), {
    method, signal: AbortSignal.timeout(8000),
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

// ---- product list, kept in memory so the shop page never waits for the database
let list = original.PRODUCTS, version = null, readAt = 0, reading = null;
async function readCatalog() {
  if (!cfg) return;
  const doc = await firestore("GET", "shop/catalog");
  if (doc) { list = JSON.parse(doc.fields.products.stringValue); version = doc.updateTime; } else version = null;
  readAt = Date.now();
}
function refresh() {
  if (!cfg || Date.now() - readAt < 30_000) return Promise.resolve();
  return reading ||= readCatalog().catch(e => { readAt = Date.now() - 20_000; console.error("Using the last known list:", e.message); }).finally(() => { reading = null; });
}
const inScript = v => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

// change = function that edits a copy of the newest list. Retries if someone else saved first.
async function changeCatalog(token, change) {
  for (let tries = 0; ; tries++) {
    await readCatalog();
    const next = structuredClone(list); change(next);
    const guard = version ? `&currentDocument.updateTime=${encodeURIComponent(version)}` : "&currentDocument.exists=false";
    try {
      const doc = await firestore("PATCH", "shop/catalog", { token, query: guard, fields: { products: { stringValue: JSON.stringify(next) } } });
      list = next; version = doc.updateTime; readAt = Date.now(); return;
    } catch (e) { if (e.status !== 409 || tries > 2) throw e.status === 409 ? new Refused(409, "Someone else just saved. Please try again.") : e; }
  }
}

// ---- checking what the form sends
const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const many = v => (Array.isArray(v) ? v : []).map(x => text(x, 40)).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 20);
function clean(p) {
  const name = text(p.name, 60); if (!name) throw new Refused(400, "Please add a name.");
  const cat = original.CATEGORIES.find(c => c.id === p.cat && c.id !== "all")?.id; if (!cat) throw new Refused(400, "Please choose a category.");
  const price = p.price === null || p.price === "" || p.price === undefined ? null : Number(p.price);
  if (price !== null && !(Number.isInteger(price) && price > 0 && price <= 100_000_000)) throw new Refused(400, "Please check the price.");
  return { name, cat, note: text(p.note, 80), price, unit: text(p.unit, 30), colors: many(p.colors), lengths: many(p.lengths), inStock: p.inStock !== false };
}
function photoType(b) {
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}
const photos = new Map();
const uploaded = img => /^\/photo\/([a-f0-9]{24})$/.exec(img || "")?.[1];
async function savePhoto(token, base64) {
  const b = Buffer.from(String(base64), "base64");
  if (b.length > 150_000 || !photoType(b)) throw new Refused(400, "That photo couldn't be used. Please try another one.");
  const id = crypto.randomBytes(12).toString("hex");
  await firestore("PATCH", `photos/${id}`, { token, query: "&currentDocument.exists=false", fields: { data: { stringValue: b.toString("base64") } } });
  return `/photo/${id}`;
}
const dropPhoto = (token, img) => { const id = uploaded(img); if (id) firestore("DELETE", `photos/${id}`, { token }).then(() => photos.delete(id)).catch(() => {}); };

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "300kb" }));

// ---- public
app.get("/products.js", async (req, res) => {
  if (!readAt) await Promise.race([refresh(), new Promise(r => setTimeout(r, 1500))]); else refresh();
  res.type("text/javascript").set("cache-control", "no-cache")
    .send(`const SHOP=${inScript(original.SHOP)};\nconst CATEGORIES=${inScript(original.CATEGORIES)};\nconst PRODUCTS=${inScript(list)};\n`);
});
app.get("/photo/:id([a-f0-9]{24})", async (req, res) => {
  try {
    const { id } = req.params;
    let b = photos.get(id);
    if (!b) {
      const doc = cfg && await firestore("GET", `photos/${id}`); if (!doc) return res.status(404).end();
      b = Buffer.from(doc.fields.data.stringValue, "base64");
      if (photos.size > 200) photos.delete(photos.keys().next().value);
      photos.set(id, b);
    }
    res.type(photoType(b)).set({ "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" }).send(b);
  } catch { res.status(502).end(); }
});

// ---- My Shop
app.get("/api/firebase", (req, res) => res.json(cfg));
const owner = run => async (req, res) => {
  res.set("cache-control", "no-store");
  try {
    if (!cfg) throw new Refused(503, "Firebase isn't connected yet.");
    const token = /^Bearer (\S+)$/.exec(req.get("authorization") || "")?.[1]; if (!token) throw new Refused(401, "Please sign in.");
    await firestore("GET", "private/access", { token }); // refused by firestore.rules unless the email is on the list
    await run(req, token);
    if (req.method === "GET") await readCatalog();
    res.json({ products: list, categories: original.CATEGORIES.filter(c => c.id !== "all") });
  } catch (e) {
    if (!(e instanceof Refused)) console.error(e);
    res.status(e.status || 502).json({ error: e instanceof Refused ? e.message : "Something went wrong. Please try again." });
  }
};
app.get("/api/shop", owner(() => {}));
app.put("/api/shop/:id", owner(async (req, token) => {
  const { id } = req.params, fields = clean(req.body), fresh = id === "new";
  const img = req.body.photo ? await savePhoto(token, req.body.photo) : null;
  if (fresh && !img) throw new Refused(400, "Please add a photo.");
  let old = null;
  try {
    await changeCatalog(token, all => {
      if (fresh) return void all.unshift({ id: "p" + crypto.randomBytes(5).toString("hex"), ...fields, img });
      const i = all.findIndex(p => p.id === id); if (i < 0) throw new Refused(404, "That product was already deleted.");
      old = all[i].img; all[i] = { ...all[i], ...fields, img: img || old };
    });
  } catch (e) { if (img) dropPhoto(token, img); throw e; }
  if (img) dropPhoto(token, old);
}));
app.patch("/api/shop/:id", owner((req, token) => changeCatalog(token, all => {
  const p = all.find(p => p.id === req.params.id); if (!p) throw new Refused(404, "That product was already deleted.");
  p.inStock = req.body.inStock === true;
})));
app.delete("/api/shop/:id", owner(async (req, token) => {
  let img; await changeCatalog(token, all => { const i = all.findIndex(p => p.id === req.params.id); if (i >= 0) img = all.splice(i, 1)[0].img; });
  dropPhoto(token, img);
}));
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// ---- pages
if (prod) {
  app.get(["/manage", "/manage/"], (req, res) => res.set("x-robots-tag", "noindex").sendFile(file("dist/manage.html")));
  app.use("/assets", express.static(file("dist/assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(file("dist"), { maxAge: "1d", setHeaders: (res, f) => f.endsWith(".html") && res.set("cache-control", "no-cache") }));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ root, server: { middlewareMode: true, hmr: false, allowedHosts: true }, appType: "mpa" });
  app.get(["/manage", "/manage/"], async (req, res, next) => {
    try { res.type("html").send(await vite.transformIndexHtml("/manage.html", fs.readFileSync(file("manage.html"), "utf8"))); } catch (e) { next(e); }
  });
  app.use(vite.middlewares);
}
app.use((err, req, res, next) => res.status(err.type === "entity.too.large" ? 413 : 400).json({ error: "That was too large or couldn't be read." }));
app.listen(PORT, "0.0.0.0", () => console.log(`Curlz et Extension on port ${PORT}${cfg ? "" : " (Firebase not connected: showing the original products)"}`));
refresh();

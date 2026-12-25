// For working on your own computer only. Netlify runs netlify/functions/shop.mjs instead.
import http from "node:http";
import { createServer } from "vite";
import { handle } from "./lib/shop.js";
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "mpa" });
http.createServer(async (req, res) => {
  if (!/^\/(products\.js|photo\/|api\/)/.test(req.url)) { if (/^\/manage\/?$/.test(req.url)) req.url = "/manage.html"; return vite.middlewares(req, res); }
  const parts = []; for await (const p of req) parts.push(p);
  const out = await handle(new Request("http://localhost" + req.url, { method: req.method, headers: req.headers, body: parts.length ? Buffer.concat(parts) : undefined }));
  res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer()));
}).listen(Number(process.env.PORT) || 3000, () => console.log("http://localhost:" + (process.env.PORT || 3000)));

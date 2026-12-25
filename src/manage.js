import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";

const $ = id => document.getElementById(id), naira = n => "₦" + n.toLocaleString("en-NG");
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let auth, products = [], categories = [], editing = null, photo = null, busy = false;

function gate(title, message, button) {
  $("shop").hidden = true; $("gate").hidden = false; $("gh").textContent = title; $("gp").textContent = message;
  $("in").hidden = !button; if (button) $("in").textContent = button;
}
let hide;
function toast(message, bad) {
  const t = $("toast"); t.textContent = message; t.className = bad ? "bad" : ""; if (t.matches(":popover-open")) t.hidePopover(); t.showPopover();
  clearTimeout(hide); hide = setTimeout(() => t.hidePopover(), 3500);
}
async function call(method, id = "", body) {
  let res;
  try {
    res = await fetch("/api/shop" + (id && "/" + encodeURIComponent(id)), { method, headers: { authorization: "Bearer " + await auth.currentUser.getIdToken(), "content-type": "application/json" }, body: body && JSON.stringify(body) });
  } catch { throw new Error("No internet connection. Please try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong. Please try again."), { status: res.status });
  products = data.products; categories = data.categories; draw();
}

function draw() {
  $("rows").replaceChildren(...products.map(p => {
    const sw = make("button", { className: "sw", type: "button" }, make("i"), p.inStock ? "In stock" : "Sold out");
    sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", p.inStock); sw.setAttribute("aria-label", p.name + " in stock");
    sw.onclick = async () => { sw.disabled = true; try { await call("PATCH", p.id, { inStock: !p.inStock }); toast(`${p.name} is now ${p.inStock ? "sold out" : "in stock"}`); } catch (e) { sw.disabled = false; toast(e.message, true); } };
    const open = make("button", { className: "open", type: "button", onclick: () => edit(p) },
      make("img", { src: p.img, alt: "", loading: "lazy" }),
      make("span", {}, make("b", { textContent: p.name }), make("span", { textContent: p.price == null ? "Ask for price" : naira(p.price) }), make("u", { textContent: "Change" })));
    return make("div", { className: "row" + (p.inStock ? "" : " sold") }, open, sw);
  }));
}

const words = v => v.split(",").map(x => x.trim()).filter(Boolean);
function frame(src) { $("frame").replaceChildren(src ? make("img", { src, alt: "" }) : "+"); $("pl").textContent = src ? "Change photo" : "Choose photo"; }
function edit(p) {
  editing = p; photo = null; $("file").value = ""; $("err").textContent = "";
  $("dh").textContent = p ? "Change hair" : "Add new hair"; frame(p?.img);
  $("name").value = p?.name || ""; $("price").value = p?.price ? p.price.toLocaleString("en-NG") : ""; $("unit").value = p?.unit || ""; $("note").value = p?.note || "";
  $("colors").value = (p?.colors || []).join(", "); $("lengths").value = (p?.lengths || []).join(", ");
  $("cat").replaceChildren(...(p ? [] : [make("option", { value: "", textContent: "Choose one" })]), ...categories.map(c => make("option", { value: c.id, textContent: c.label }))); $("cat").value = p?.cat || "";
  $("del").hidden = !p; armed(false); $("dlg").showModal(); $("form").scrollIntoView(); $("dlg").scrollTop = 0;
}
$("price").addEventListener("input", e => { const n = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9); e.target.value = n ? Number(n).toLocaleString("en-NG") : ""; });

// crop to the shop's 4:5 shape, shrink, and compress until it is light
async function shrink(file) {
  const img = make("img", { src: URL.createObjectURL(file) });
  try { await img.decode(); } catch { throw new Error("That photo couldn't be opened. Please try another one."); }
  const w = img.naturalWidth, h = img.naturalHeight, r = Math.min(w / 540, h / 675), cw = 540 * r, ch = 675 * r;
  const c = make("canvas", { width: 540, height: 675 }), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.fillStyle = "#F0C8AA"; x.fillRect(0, 0, 540, 675);
  x.drawImage(img, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 540, 675); URL.revokeObjectURL(img.src);
  const blob = (type, q) => new Promise(done => c.toBlob(done, type, q));
  let out; const type = (await blob("image/webp", .8))?.type === "image/webp" ? "image/webp" : "image/jpeg"; // older iPhones can't make WebP
  for (let q = .82; q > .3; q -= .08) { out = await blob(type, q); if (out.size <= 60_000) break; }
  return new Promise(done => { const f = new FileReader(); f.onload = () => done(f.result); f.readAsDataURL(out); });
}
$("file").onchange = async e => { const f = e.target.files[0]; if (!f) return; $("err").textContent = ""; try { photo = await shrink(f); frame(photo); } catch (x) { $("err").textContent = x.message; } };

function working(on, label) { busy = on; $("save").disabled = $("del").disabled = $("cancel").disabled = on; $("save").textContent = on ? label : "Save"; }
$("form").onsubmit = async e => {
  e.preventDefault(); if (busy) return; const price = $("price").value.replace(/\D/g, "");
  const miss = !editing && !photo ? "Please add a photo." : !$("name").value.trim() ? "Please add a name." : !$("cat").value ? "Please choose a category." : "";
  $("err").textContent = miss; if (miss) return;
  working(true, "Saving…");
  try {
    await call("PUT", editing?.id || "new", { name: $("name").value, price: price ? Number(price) : null, unit: $("unit").value, cat: $("cat").value, colors: words($("colors").value), lengths: words($("lengths").value), note: $("note").value, inStock: editing ? editing.inStock : true, photo: photo?.split(",")[1] });
    $("dlg").close(); toast("Saved. It's live on your site.");
  } catch (x) { $("err").textContent = x.message; }
  working(false);
};
let sure = false; const armed = on => { sure = on; $("del").textContent = on ? "Tap again to delete it for good" : "Delete this hair"; };
$("del").onclick = async () => {
  if (!sure) { armed(true); return; } working(true, "Deleting…");
  try { const { id, name } = editing; await call("DELETE", id); $("dlg").close(); toast(name + " was deleted"); } catch (x) { $("err").textContent = x.message; }
  working(false); armed(false);
};
$("cancel").onclick = () => $("dlg").close();
$("dlg").addEventListener("cancel", e => { if (busy) e.preventDefault(); });
$("add").onclick = () => edit(null);

$("in").onclick = async () => {
  $("in").disabled = true;
  try { if (auth.currentUser) await signOut(auth); const g = new GoogleAuthProvider(); g.setCustomParameters({ prompt: "select_account" }); await signInWithPopup(auth, g); }
  catch (e) { if (!/popup-closed|cancelled-popup/.test(e.code)) gate("My Shop", e.code === "auth/unauthorized-domain" ? "This web address isn't allowed to sign in yet. Add it to Authorized domains in Firebase." : e.code === "auth/popup-blocked" ? "Your browser blocked the sign-in window. Allow pop-ups, then try again." : "Sign in didn't work. Please try again.", "Sign in with Google"); }
  $("in").disabled = false;
};
$("out").onclick = () => signOut(auth);

try {
  const config = await (await fetch("/api/firebase")).json();
  if (!config) gate("Almost ready", "Firebase isn't connected to this app yet, so nobody can sign in.");
  else {
    auth = getAuth(initializeApp(config));
    onAuthStateChanged(auth, async user => {
      $("out").hidden = !user; if (!user) return gate("My Shop", "Sign in to change your prices, photos and stock.", "Sign in with Google");
      gate("My Shop", "Opening your shop…");
      try { await call("GET"); $("gate").hidden = true; $("shop").hidden = false; }
      catch (e) { e.status === 403 ? gate("Not allowed", `${user.email} can't open this page. Sign in with the email the shop was set up with.`, "Use another account") : gate("My Shop", e.message, "Try again"); }
    });
  }
} catch { gate("My Shop", "This page couldn't load. Check your internet and refresh."); }

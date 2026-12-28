// Insurance screenshots via CDP (headless Chrome, no deps).
// Seeds a full workflow through the API (quote -> approval -> policy -> claim),
// then photographs login, dashboard, quotes, policies and claims into
// docs/assets/screenshots/.
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Configurable via env so this runs on any machine with a Chrome/Chromium
// install. Defaults: backend on :8011, frontend on :5174, output into this
// repo's docs/assets/screenshots/.
const API = process.env.API_URL ?? "http://127.0.0.1:8011";
// Use "localhost", not 127.0.0.1: Vite may bind IPv6 (::1) only.
const BASE = process.env.FRONTEND_URL ?? "http://localhost:5174/";
const CDP = Number(process.env.CDP_PORT ?? 9374);
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = process.env.SHOTS_OUT ?? join(ROOT, "docs", "assets", "screenshots");
await mkdir(OUT, { recursive: true });

const CANDIDATES = process.env.CHROME_BIN ? [process.env.CHROME_BIN] : [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  `${process.env.HOME}/.cache/ms-playwright/chromium-1260/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
];
const { access } = await import("node:fs/promises");
const BIN = CANDIDATES.find((p) => p && p !== "undefined" && p !== "null")
  ? (await Promise.all(CANDIDATES.map(async (p) => {
      try { await access(p); return p; } catch { return null; }
    }))).find(Boolean)
  : null;
if (!BIN) {
  console.error("No Chrome/Chromium found. Set CHROME_BIN to a Chrome binary and re-run.");
  process.exit(1);
}
const chrome = spawn(BIN, [
  `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/ins-shots-${Date.now()}`,
  "--no-first-run", "--headless=new", "--force-color-profile=srgb",
  "--window-size=1280,900", BASE,
], { stdio: "ignore" });

let page;
for (let i = 0; i < 40; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
    page = list.find((t) => t.type === "page");
    if (page) break;
  } catch {}
  await sleep(250);
}
if (!page) { console.error("no page target"); chrome.kill(); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const mid = ++id;
  pending.set(mid, resolve);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
await send("Page.enable");
await send("Runtime.enable");
const ev = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  return r.result?.result?.value;
};
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(join(OUT, name), Buffer.from(r.result.data, "base64"));
  console.log("saved", name);
};
const clickText = async (text, tag = "button") => ev(`
  (() => { const el = [...document.querySelectorAll('${tag}')].find(e => e.textContent.trim() === ${JSON.stringify(text)});
    if (!el) return 'missing: ' + ${JSON.stringify(text)}; el.click(); return 'ok'; })()`);
const fill = async (selector, value) => ev(`
  (() => { const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return 'missing input ' + ${JSON.stringify(selector)};
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);

// ---- Seed data through the API -------------------------------------------
const login = async (email) => {
  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "secret123" }),
  });
  return (await res.json()).token;
};
const call = async (token, path, method, body) => {
  const res = await fetch(`${API}${path}`, {
    method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
};

const broker = await login("broker@demo.test");
const underwriter = await login("underwriter@demo.test");
const ops = await login("ops@demo.test");
const intake = await login("intake@demo.test");
const assessor = await login("assessor@demo.test");

const q = await call(broker, "/api/quotes", "POST", {
  product_version_code: "MOTOR-COMP-V1", customer_name: "Meera Kapoor",
  customer_email: "meera@example.com", asset_make: "Maruti Swift",
  asset_registration: "DL 8S AX 2041", asset_age_years: 2, claims_last_3_years: 0,
});
await call(broker, `/api/quotes/${q.id}/submit`, "POST");
await call(underwriter, `/api/quotes/${q.id}/decision`, "POST", { decision: "approved", reason_code: "STANDARD" });
const policy = await call(ops, "/api/policies/issue", "POST", { quote_id: q.id });

// Mid-term incident date derived from the issued policy (UTC vs local
// "today" mismatches were putting the incident before the term started).
const incident = new Date(`${policy.start_date}T12:00:00Z`);
incident.setUTCDate(incident.getUTCDate() + 30);
const claim = await call(intake, "/api/claims", "POST", {
  policy_id: policy.id, incident_date: incident.toISOString().slice(0, 10), incident_location: "Connaught Place, New Delhi",
  description: "Rear-ended at a traffic light; bumper and tail-lamp damaged.",
  claimant_name: "Meera Kapoor", claimed_amount_cents: 420000,
});
await call(assessor, `/api/claims/${claim.id}/assess`, "POST", {
  assessed_amount_cents: 400000, recommendation: "approve", reason_code: "COVERED",
});
console.log("seeded quote", q.id, "policy", policy.policy_number, "claim", claim.reference);

// ---- Login screen ----------------------------------------------------------
await sleep(1500);
let mounted = false;
for (let i = 0; i < 240; i++) {
  if (await ev(`document.readyState === 'complete' && [...document.querySelectorAll('button')].some(e => e.textContent.trim() === 'Sign in')`)) { mounted = true; break; }
  await sleep(250);
}
if (!mounted) { console.error("login never mounted"); chrome.kill(); process.exit(1); }
await shot("01-login.png");

await fill("input[type='email']", "broker@demo.test");
await fill("input[type='password']", "secret123");
await ev(`document.querySelector('form').requestSubmit(); 'ok'`);
await sleep(1800);
console.log("after login:", await ev("document.body.innerText.slice(0, 100)"));
await shot("02-dashboard.png");

await clickText("Products");
await sleep(1200);
await shot("03-products.png");

await clickText("Quotes");
await sleep(1200);
await shot("04-quotes.png");

await clickText("Policies");
await sleep(1200);
await shot("05-policies.png");

await clickText("Claims");
await sleep(1500);
await shot("06-claims.png");

await clickText("Audit");
await sleep(1200);
await shot("07-audit.png");

ws.close();
chrome.kill();
console.log("done");

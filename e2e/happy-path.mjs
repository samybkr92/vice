/**
 * End-to-end happy path against a production build, with the deterministic fixture provider.
 *   npm run build && npm run e2e
 * Starts its own server on a temp data dir. Screenshots go to e2e/.artifacts.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "e2e/.artifacts");
fs.mkdirSync(out, { recursive: true });
const PORT = 3917;
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-e2e-"));
const fixtures = fs.readdirSync(path.join(root, "tests/fixtures")).map((f) => path.join(root, "tests/fixtures", f));

const server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: root, env: { ...process.env, DATA_DIR: dataDir, AI_PROVIDER: "fixture", NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"] });
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));

const results = [];
let failed = false;
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(`  ok   ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed = true;
    results.push(`  FAIL ${name}: ${String(e.message).split("\n")[0]}`);
    throw e;
  }
}
const pageFetch = (pg, url) => pg.evaluate(async (u) => { const r = await fetch(u, { credentials: "include" }); return { status: r.status, text: await r.text(), csp: r.headers.get("content-security-policy") }; }, url);
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

async function main() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE + "/login")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  let guideUrl = "";

  await step("marketing page renders, text is semantic, no horizontal overflow", async () => {
    await page.goto(BASE + "/");
    await page.getByRole("heading", { level: 1 }).waitFor();
    assert((await page.locator("h2").count()) >= 5, "expected section headings");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "horizontal overflow on desktop");
    await page.mouse.wheel(0, 2400);
    await page.waitForTimeout(400);
    assert((await page.evaluate(() => window.scrollY)) > 1500, "page did not scroll freely (scroll hijack?)");
    await page.screenshot({ path: path.join(out, "01-landing.png") });
  });

  await step("guest preferences persist locally on the sample page", async () => {
    await page.goto(BASE + "/sample");
    await page.getByRole("tab", { name: "Look" }).click();
    await page.locator("#theme").selectOption("dark");
    await page.getByText("Saved in this browser").waitFor();
    await page.reload();
    await page.getByRole("tab", { name: "Look" }).click();
    assert((await page.locator("#theme").inputValue()) === "dark", "guest theme not restored");
  });

  await step("sign up, guest preferences migrate, onboarding can be skipped", async () => {
    await page.goto(BASE + "/signup");
    await page.getByLabel("Name").fill("Amina Test");
    await page.getByLabel("Email").fill("amina@example.com");
    await page.getByLabel("Password").fill("correct horse battery");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/onboarding");
    await page.getByText("now saved to your account").waitFor();
    await page.getByRole("button", { name: "Skip for now" }).click();
    await page.waitForURL("**/app");
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark", null, { timeout: 5000 }).catch(() => assert(false, "migrated theme not applied"));
    await page.getByText("Fixture provider active").waitFor();
  });

  await step("create a project", async () => {
    await page.getByRole("link", { name: "Create your first project" }).click();
    await page.getByLabel("Module name").fill("Algorithmique");
    await page.getByLabel(/Exam date/).fill("2031-01-20");
    await page.getByRole("button", { name: /Create project/ }).click();
    await page.waitForURL("**/app/projects/prj_*");
  });

  await step("upload files and review the inventory", async () => {
    await page.locator("#file-input").setInputFiles([...fixtures, fixtures.find((f) => f.endsWith("TD2-graphes.txt"))]);
    await page.waitForFunction(() => document.querySelectorAll("table.data tbody tr").length >= 8 && document.querySelectorAll("table.data .pill-ok").length >= 7 && document.querySelectorAll("table.data .pill-warn").length >= 1 && !document.querySelector("table.data .pill-muted, table.data .pill-accent"), null, { timeout: 40000 });
    const body = await page.locator("main").innerText();
    assert(/Identical to another file/.test(body), "duplicate not flagged with a reason");
    assert(/No correction found for exam year/.test(body), "coverage gaps missing");
    // correct a classification by hand, and see that it sticks
    const row = page.locator("tr", { hasText: "interro-2023.txt" });
    await row.getByLabel(/Type of/).selectOption("exam");
    await row.getByText("Set by you").waitFor();
    await row.getByLabel(/Type of/).selectOption("interro");
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, "02-inventory.png"), fullPage: true });
  });

  await step("run and review the evidence analysis, edit, approve", async () => {
    await page.getByRole("button", { name: /run analysis/i }).click();
    await page.waitForURL("**/analysis", { timeout: 20000 });
    await page.getByRole("heading", { name: /Strategic Priority Matrix/ }).waitFor({ timeout: 20000 });
    const text = await page.locator("main").innerText();
    assert(/15 questions/.test(text), "question count missing");
    assert(/Validated by papers/.test(text), "validation state missing");
    await page.getByLabel("Priority of Tables de hachage").selectOption("high");
    await page.getByRole("button", { name: "Save and approve" }).click();
    await page.getByText(/Analysis approved/).first().waitFor();
    assert(/Set by you/.test(await page.locator("main").innerText()), "manual priority not shown as set by the student");
    await page.screenshot({ path: path.join(out, "03-analysis.png"), fullPage: true });
  });

  await step("customise (project settings persist) and generate", async () => {
    await page.getByRole("link", { name: /Continue to customise/ }).click();
    await page.waitForURL("**/generate");
    await page.getByRole("tab", { name: "Language & style" }).click();
    await page.locator("#lang2").selectOption("ar");
    await page.getByText("Saved for this project").waitFor();
    await page.reload();
    await page.getByRole("tab", { name: "Language & style" }).click();
    assert((await page.locator("#lang2").inputValue()) === "ar", "project setting lost on reload");
    await page.getByRole("button", { name: /^Generate/ }).click();
    // With the fixture provider the job can finish before the processing centre is even painted.
    await page.screenshot({ path: path.join(out, "04-generate.png") });
    await page.getByText("A guide is ready").waitFor({ timeout: 90000 });
  });

  await step("open the guide, navigate, search, mark progress; it persists", async () => {
    await page.getByRole("link", { name: /Open your guides/ }).first().click();
    await page.getByRole("link", { name: "Read", exact: true }).click();
    await page.waitForURL("**/app/guides/gde_*");
    guideUrl = page.url().split("?")[0];
    await page.getByRole("heading", { level: 1, name: /Overview/ }).waitFor();
    assert((await page.locator("svg.diagram-svg").count()) >= 1, "overview diagram missing");
    await page.getByRole("navigation", { name: "Table of contents" }).getByRole("link", { name: /Chapter 1 — Algorithmes de tri/ }).click();
    await page.getByRole("heading", { level: 1, name: /Chapter 1/ }).waitFor();
    assert((await page.locator('[dir="rtl"][lang="ar"]').count()) >= 1, "Arabic block not RTL");
    assert((await page.locator("math").count()) >= 1, "math not rendered");
    await page.keyboard.press("ArrowRight");
    await page.getByRole("heading", { level: 1, name: /Drill bank/ }).waitFor();
    assert((await page.locator("article.problem").count()) >= 20, "fewer than 20 drills");
    assert(!(await page.locator("details.solution").first().evaluate((d) => d.open)), "answers should start collapsed");
    await page.locator("details.solution summary").first().click();
    await page.getByRole("button", { name: "Mark as done" }).first().click();
    await page.getByRole("button", { name: "Mark section done" }).click();
    await page.getByText("Progress saved").waitFor();
    await page.keyboard.press("/");
    await page.getByLabel("Search this guide").fill("Dijkstra");
    await page.keyboard.press("Enter");
    await page.locator(".panel a.card-link").first().waitFor();
    await page.keyboard.press("Escape");
    await page.reload();
    await page.getByRole("heading", { level: 1, name: /Drill bank/ }).waitFor(); // reopened where we left off
    await page.getByRole("button", { name: /Section done/ }).waitFor();
    await page.getByRole("button", { name: /Done — undo/ }).first().waitFor();
    await page.screenshot({ path: path.join(out, "05-reader.png") });
    await page.getByRole("button", { name: /^Checks/ }).click();
    await page.getByText("All source questions accounted for").waitFor();
    await page.screenshot({ path: path.join(out, "06-verification.png") });
  });

  await step("practice: timed attempt, self-marking, history", async () => {
    await page.goto(guideUrl + "/practice");
    await page.getByRole("link", { name: /Mock exam 1 \(generated\)/ }).first().click();
    await page.getByText("generated practice paper").waitFor();
    await page.getByRole("button", { name: "Start" }).click();
    assert((await page.getByText("Solution", { exact: true }).count()) === 0, "solutions visible before finishing");
    await page.getByRole("button", { name: "Finish and mark my work" }).click();
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Save my score" }).click();
    await page.getByText("Score saved").waitFor();
    await page.goto(guideUrl + "/practice");
    await page.getByRole("heading", { name: "Attempt history" }).waitFor();
    await page.screenshot({ path: path.join(out, "07-practice.png"), fullPage: true });
  });

  await step("account settings autosave and survive a new session (cross-device)", async () => {
    await page.goto(BASE + "/app/settings");
    await page.getByRole("tab", { name: "Look" }).click();
    await page.locator("#font").selectOption("sans");
    await page.getByText("Saved to your account").waitFor();
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await p2.goto(BASE + "/login");
    await p2.getByLabel("Email").fill("amina@example.com");
    await p2.getByLabel("Password").fill("correct horse battery");
    await p2.getByRole("button", { name: "Sign in" }).click();
    await p2.waitForURL("**/app");
    await p2.goto(BASE + "/app/settings");
    await p2.getByRole("tab", { name: "Look" }).click();
    assert((await p2.locator("#font").inputValue()) === "sans", "setting did not sync to the second session");
    await p2.goto(guideUrl + "?s=chapter:ch1");
    assert(/ui-sans-serif/.test(await p2.locator("main.guide").evaluate((el) => getComputedStyle(el).fontFamily)), "typeface setting did not change the reader");
    await other.close();
  });

  await step("bring your own key: providers listed with Claude first, bad keys refused, nothing echoed", async () => {
    await page.goto(BASE + "/app/settings/ai");
    const names = await page.locator("main .stack > article h3").allInnerTexts();
    assert(names.slice(0, 3).join("|") === "Instance default|Claude|Google Gemini", "provider order wrong: " + names.join("|"));
    assert(["Kimi (Moonshot AI)", "Groq", "OpenRouter", "Mistral", "DeepSeek"].every((n) => names.includes(n)), "provider missing");
    await page.locator("article", { hasText: "Google Gemini" }).getByRole("button", { name: "Add key" }).click();
    await page.getByText(/commonly reserve the right/).waitFor();
    await page.locator("#ai-gemini-key").fill("not a key with spaces");
    await page.getByRole("button", { name: "Test and save" }).click();
    await page.getByRole("alert").filter({ hasText: "does not look like an API key" }).waitFor();
    const shown = await page.locator("main").evaluate((m) => [...m.querySelectorAll("p, .note, .pill, [role=alert]")].map((e) => e.textContent).join(" "));
    assert(!shown.includes("not a key with spaces"), "typed key repeated in server feedback");
    assert((await page.locator("#ai-gemini-key").getAttribute("type")) === "password", "key field is not masked");
  });

  await step("exports: standalone HTML has no scripts", async () => {
    const id = guideUrl.split("/").pop();
    const res = await pageFetch(page, `/api/guides/${id}/export?view=1`);
    const html = res.text;
    assert(res.status === 200, `export returned ${res.status}: ${html.slice(0, 200)}`);
    assert(!/<script/i.test(html), "export contains a script tag");
    assert(/default-src 'none'/.test(res.csp ?? ""), "export CSP header missing");
    fs.writeFileSync(path.join(out, "guide-export.html"), html);
  });

  await step("another account cannot open the guide, its export, or the files", async () => {
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await p2.goto(BASE + "/signup");
    await p2.getByLabel("Name").fill("Eve");
    await p2.getByLabel("Email").fill("eve@example.com");
    await p2.getByLabel("Password").fill("another long password");
    await p2.getByRole("button", { name: "Create account" }).click();
    await p2.waitForURL("**/onboarding");
    await p2.getByRole("button", { name: "Skip for now" }).click();
    await p2.waitForURL("**/app");
    const id = guideUrl.split("/").pop();
    const r1 = await p2.goto(guideUrl);
    assert(r1.status() === 404, `guide page returned ${r1.status()} for another user`);
    for (const url of [`/api/guides/${id}/export`, `/api/guides/${id}/progress`, `/api/guides/${id}/search?q=tri`]) assert((await pageFetch(p2, url)).status === 404, `${url} leaked`);
    // anonymous requests are refused
    const anon = await browser.newContext();
    assert((await anon.request.get(`${BASE}/api/guides/${id}/export`)).status() === 401, "anonymous export not refused");
    // a signed-in browser session making a cross-origin write is refused (CSRF), even with a valid cookie
    const cookie = (await other.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const csrf = await anon.request.put(`${BASE}/api/preferences`, { headers: { origin: "https://evil.example", cookie }, data: { prefs: {}, baseRevision: 0 } });
    assert(csrf.status() === 403, `cross-origin write returned ${csrf.status()}`);
    const same = await anon.request.put(`${BASE}/api/preferences`, { headers: { origin: BASE, cookie }, data: { prefs: {}, baseRevision: 0 } });
    assert(same.status() !== 403, "same-origin write wrongly refused");
    await anon.close();
    await other.close();
  });

  await step("mobile: study flow fits a phone, contents drawer works", async () => {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 800 }, storageState: await ctx.storageState(), reducedMotion: "reduce" });
    const m = await mobile.newPage();
    await m.goto(guideUrl + "?s=chapter:ch1");
    assert(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "horizontal overflow in reader on mobile");
    await m.getByRole("button", { name: "Contents" }).click();
    await m.getByRole("link", { name: /Tips, traps/ }).click();
    await m.getByRole("heading", { level: 1, name: /Tips/ }).waitFor();
    await m.screenshot({ path: path.join(out, "08-mobile-reader.png") });
    await m.goto(BASE + "/");
    assert(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "horizontal overflow on mobile landing");
    assert(await m.evaluate(() => [...document.querySelectorAll(".reveal")].every((el) => getComputedStyle(el).opacity === "1")), "content hidden under reduced motion");
    await m.screenshot({ path: path.join(out, "09-mobile-landing.png") });
    await mobile.close();
  });

  await step("keyboard: skip link and settings tabs are operable", async () => {
    await page.goto(BASE + "/app/settings");
    await page.keyboard.press("Tab");
    assert((await page.evaluate(() => document.activeElement?.textContent)) === "Skip to content", "skip link is not first in tab order");
    await page.getByRole("tab", { name: "Guide size" }).focus();
    await page.keyboard.press("ArrowRight");
    assert((await page.evaluate(() => document.activeElement?.getAttribute("aria-selected"))) === "true", "arrow keys do not move between tabs");
  });

  assert(errors.length === 0, "browser errors: " + errors.slice(0, 3).join(" | "));
  await browser.close();
}

main()
  .catch((e) => {
    failed = true;
    console.error(e.message);
    console.error(serverLog.split("\n").filter((l) => /error|Error/.test(l)).slice(-8).join("\n"));
  })
  .finally(() => {
    console.log(results.join("\n"));
    console.log(failed ? "E2E FAILED" : "E2E PASSED");
    server.kill("SIGTERM");
    fs.rmSync(dataDir, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
  });

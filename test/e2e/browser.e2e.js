"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const ROOT = path.join(__dirname, "..", "..");
const ORIGIN = "https://identityforge.test";
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const SHOTS = process.env.E2E_SCREENSHOT_DIR || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".woff": "font/woff" };

function cdnFile(url) {
  const m = url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/(bootstrap(?:-icons)?)@[\d.]+\/(.+?)(?:\?.*)?$/);
  return m ? path.join(ROOT, "node_modules", m[1], m[2]) : null;
}

async function setup(apiHandler) {
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const problems = [];
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push("console: " + m.text()); });
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(ORIGIN + "/")) {
      let rel = new URL(url).pathname.replace(/^\//, "") || "index.html";
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
    }
    const cdn = cdnFile(url);
    if (cdn && fs.existsSync(cdn)) {
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(cdn)], headers: { "access-control-allow-origin": "*" }, body: fs.readFileSync(cdn) });
    }
    if (url.startsWith("https://api.github.com/")) return apiHandler(route, url);
    return route.abort();
  });
  await page.goto(ORIGIN + "/index.html");
  return { browser, page, problems };
}

async function waitUntil(page, fn, timeout = 10000) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await page.evaluate(fn)) return;
    if (Date.now() > end) throw new Error("waitUntil timed out: " + fn.toString().slice(0, 80));
    await page.waitForTimeout(50);
  }
}

const ghOk = (route, url) => {
  const login = decodeURIComponent(url.split("/users/")[1]);
  if (login === "johndoe") {
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ login, html_url: "https://github.com/" + login, name: "<b>J</b>", public_repos: 3, followers: 1, avatar_url: "https://avatars.githubusercontent.com/u/1" }) });
  }
  return route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" });
};

test("E2E: full workflow under enforced CSP and SRI", { timeout: 60000 }, async () => {
  const { browser, page, problems } = await setup(ghOk);
  try {
    assert.equal(await page.evaluate(() => typeof window.bootstrap), "object", "Bootstrap blocked (SRI/CSP)");
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".bi-search"), "::before").fontFamily.includes("bootstrap-icons")), true, "icons CSS blocked");

    await page.click("#goBtn");
    await page.waitForSelector(".alert-warning");
    assert.equal(await page.getAttribute("#first", "aria-invalid"), "true");
    assert.equal(await page.evaluate(() => document.activeElement.id), "first");

    await page.fill("#first", "John");
    await page.fill("#last", "Doe");
    await page.press("#last", "Enter");
    await page.waitForSelector("#names-table tbody tr");
    assert.equal(await page.getAttribute("#first", "aria-invalid"), null);
    assert.equal((await page.textContent("#names-table tbody tr td")).trim(), "95 John Doe");

    await page.click("#tab-logins");
    await page.waitForSelector("#pane-logins.show.active");

    await page.click("#tab-grav");
    await waitUntil(page, () => /N\/A/.test(document.querySelector("#pane-grav").textContent));

    await page.click("#tab-live");
    await page.click("#liveBtn");
    assert.equal(await page.isDisabled("#liveBtn"), true, "button not disabled while running");
    await waitUntil(page, () => /^Done\./.test(document.getElementById("live-status").textContent), 30000);
    const found = await page.$$eval("#live-tbody tr", (rows) => rows.filter((r) => /Found/.test(r.children[1].textContent)).map((r) => r.children[2].innerHTML));
    assert.equal(found.length, 1);
    assert.ok(found[0].includes("&lt;b&gt;J&lt;/b&gt;"), "API name not escaped");
    assert.equal(await page.isDisabled("#liveBtn"), false);

    await page.click("#tab-un");
    await page.click("[data-action=load-unlogin]");
    await page.waitForSelector("#unlogin img", { state: "attached" });

    await page.click("[data-action=copy-names]");
    await page.waitForSelector("#if-toast.show");

    const before = await page.getAttribute("#themeBtn", "aria-label");
    await page.click("#themeBtn");
    assert.notEqual(await page.getAttribute("#themeBtn", "aria-label"), before);
    assert.equal(await page.getAttribute("html", "data-bs-theme"), "dark");

    await page.click("#tab-names");
    await page.keyboard.press("Tab");
    if (SHOTS) {
      await page.screenshot({ path: path.join(SHOTS, "e2e-dark.png"), fullPage: false });
      await page.click("#themeBtn");
      await page.screenshot({ path: path.join(SHOTS, "e2e-light.png"), fullPage: false });
    }

    assert.deepEqual(problems.filter((p) => /Refused|Content Security Policy|integrity/i.test(p) || p.startsWith("pageerror")), []);
  } finally {
    await browser.close();
  }
});

test("E2E: rate limit stops checks and is reported", { timeout: 30000 }, async () => {
  let calls = 0;
  const { browser, page } = await setup((route) => { calls++; return route.fulfill({ status: 403, headers: { "access-control-allow-origin": "*" }, body: "{}" }); });
  try {
    await page.fill("#first", "John");
    await page.fill("#last", "Doe");
    await page.click("#goBtn");
    await page.click("#tab-live");
    await page.click("#liveBtn");
    await waitUntil(page, () => /rate limit/i.test(document.getElementById("live-status").textContent));
    await page.waitForTimeout(800);
    assert.equal(calls, 1);
    assert.ok((await page.$$eval("#live-tbody tr", (r) => r.map((x) => x.children[1].textContent))).slice(1).every((s) => s === "Skipped"));
  } finally {
    await browser.close();
  }
});

test("E2E: CSP blocks injected inline script (control is real)", { timeout: 30000 }, async () => {
  const { browser, page, problems } = await setup(ghOk);
  try {
    await page.evaluate(() => {
      document.getElementById("resultArea").innerHTML = '<img src="x" onerror="window.__pwned=1"><a id="pw" href="#" onclick="window.__pwned=2">x</a>';
      document.getElementById("pw").click();
    });
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__pwned), undefined);
    assert.ok(problems.some((p) => /Content Security Policy/i.test(p)), "expected a CSP violation report");
  } finally {
    await browser.close();
  }
});

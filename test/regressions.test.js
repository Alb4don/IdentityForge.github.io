"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { blobText, boot, generate, tick, waitFor, read, jsonResponse } = require("./harness");

const statusBadge = (env, label) => [...env.doc.querySelectorAll("#live-tbody td:nth-child(2) .badge")].find((b) => b.textContent.trim() === label);

function liveClick(env) {
  const btn = env.doc.getElementById("liveBtn");
  assert.ok(btn, "live button exists");
  btn.click();
}

test("F01 JSON export: pattern field holds only the pattern, not the score badge", async () => {
  const env = await boot();
  generate(env);
  const btn = [...env.doc.querySelectorAll("#pane-names button")].find((b) => b.textContent.trim() === "JSON");
  btn.click();
  const blob = env.downloads.at(-1);
  const data = JSON.parse(await blobText(env, blob));
  const names = data.map((r) => r.name);
  assert.ok(names.includes("John Doe"), "got " + JSON.stringify(names.slice(0, 3)));
});

test("F02 no inline event-handler attributes in generated markup", async () => {
  const env = await boot();
  const out = generate(env);
  const bad = [...out.querySelectorAll("*")].filter((el) => [...el.attributes].some((a) => /^on/i.test(a.name)));
  assert.equal(bad.length, 0, "inline handlers: " + bad.slice(0, 3).map((e) => e.outerHTML.slice(0, 80)).join(" | "));
});

test("F03 CSP: no 'unsafe-inline' scripts, no plain-http images, connect-src restricted", async () => {
  const html = read("index.html");
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  const dir = Object.fromEntries(csp.split(";").map((s) => s.trim()).filter(Boolean).map((s) => { const [k, ...v] = s.split(/\s+/); return [k, v]; }));
  assert.ok(!dir["script-src"].includes("'unsafe-inline'"), "script-src allows unsafe-inline");
  assert.ok(!dir["img-src"].includes("http:"), "img-src allows http:");
  assert.ok(!dir["connect-src"].includes("https:"), "connect-src allows any https origin");
});

test("F04 live discovery: untrusted API fields cannot inject markup or unsafe URLs", async () => {
  const fetchImpl = async () => jsonResponse(200, {
    login: "john",
    html_url: "javascript:alert(1)",
    avatar_url: "javascript:alert(2)",
    name: "<b>x</b>",
    bio: "<img src=x>",
    public_repos: '<img src=x id="pwn-repos">',
    followers: '<svg id="pwn-followers">',
  });
  const env = await boot({ fetchImpl });
  generate(env);
  liveClick(env);
  await waitFor(() => statusBadge(env, "Found"));
  const tbody = env.doc.getElementById("live-tbody");
  assert.equal(tbody.querySelector("#pwn-repos"), null, "public_repos injected markup");
  assert.equal(tbody.querySelector("#pwn-followers"), null, "followers injected markup");
  for (const a of tbody.querySelectorAll("a")) assert.ok(!/^javascript:/i.test(a.getAttribute("href")), "javascript: href rendered");
  for (const i of tbody.querySelectorAll("img")) assert.ok(/^https:\/\//.test(i.getAttribute("src")), "non-https avatar rendered");
});

test("F05 live discovery: stops after a rate-limit response instead of continuing to hit the API", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return jsonResponse(403, {}); };
  const env = await boot({ fetchImpl });
  generate(env);
  liveClick(env);
  await waitFor(() => /rate limit/i.test(env.doc.getElementById("live-status").textContent));
  await tick(1200);
  assert.equal(calls, 1, "fetch called " + calls + " times after rate limit");
});

test("F06 live discovery: regenerating cancels the old run and a new run can start", async () => {
  const urls = [];
  const fetchImpl = (u) => { urls.push(u); return new Promise(() => {}); };
  const env = await boot({ fetchImpl });
  generate(env, { first: "John", last: "Doe" });
  liveClick(env);
  await waitFor(() => urls.length === 1);
  generate(env, { first: "Alice", last: "Smith" });
  liveClick(env);
  await tick(50);
  assert.ok(urls.some((u) => /alice|smith/i.test(u)), "second run never started: " + urls.join(", "));
});

test("F07 live discovery: only syntactically valid GitHub logins are queried", async () => {
  const urls = [];
  const fetchImpl = async (u) => { urls.push(u); return jsonResponse(404, {}); };
  const env = await boot({ fetchImpl });
  generate(env);
  liveClick(env);
  await waitFor(() => /done/i.test(env.doc.getElementById("live-status").textContent), 15000);
  const names = urls.map((u) => decodeURIComponent(u.split("/users/")[1]));
  const valid = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
  const invalid = names.filter((n) => !valid.test(n));
  assert.deepEqual(invalid, [], "queried invalid logins");
  assert.ok(names.length > 0);
});

test("F08 login patterns contain no whitespace or apostrophes", async () => {
  const env = await boot();
  generate(env, { first: "Mary Ann", last: "O'Brien" });
  const rows = env.doc.querySelectorAll("#logins-table tbody tr");
  const values = [...rows].map((r) => r.querySelector("td").textContent.replace(/^\d+\s/, ""));
  const bad = values.filter((v) => /[\s'’]/.test(v));
  assert.deepEqual(bad, []);
});

test("F09a generating patterns never writes target names to localStorage", async () => {
  const env = await boot();
  generate(env, { first: "Jane", last: "Roe" });
  const all = Object.keys(env.w.localStorage).map((k) => env.w.localStorage.getItem(k)).join("|");
  assert.ok(!/Jane|Roe/.test(all), "localStorage holds target name: " + all);
});

test("F09b legacy history written by older versions is cleared on load", async () => {
  const env = await boot({ beforeScripts: (w) => w.localStorage.setItem("if-history", JSON.stringify([{ f: "Old", l: "Target" }])) });
  assert.equal(env.w.localStorage.getItem("if-history"), null);
});

test("F10 CSV export neutralises spreadsheet formula prefixes", async () => {
  const env = await boot();
  generate(env, { first: "-2", last: "-3" });
  const btn = [...env.doc.querySelectorAll("#resultArea button")].find((b) => b.textContent.trim() === "CSV logins");
  btn.click();
  const text = await blobText(env, env.downloads.at(-1));
  const cells = text.split("\n").slice(1).map((l) => l.slice(1, l.lastIndexOf('"')));
  const dangerous = cells.filter((c) => /^[=+\-@\t\r]/.test(c));
  assert.deepEqual(dangerous, []);
});

test("F11 every link and button in the results has an accessible name", async () => {
  const env = await boot();
  const out = generate(env);
  const unnamed = [...out.querySelectorAll("a,button")].filter((el) => !el.textContent.trim() && !el.getAttribute("aria-label") && !el.querySelector("img[alt]:not([alt=''])"));
  assert.equal(unnamed.length, 0, unnamed.length + " unnamed, e.g. " + (unnamed[0] && unnamed[0].outerHTML.slice(0, 120)));
});

test("F12 table headers are exposed to assistive tech (not display:none)", async () => {
  const env = await boot();
  const out = generate(env);
  for (const tr of out.querySelectorAll("thead tr")) assert.notEqual(tr.style.display, "none");
});

test("F13 status updates are announced (aria-live) and toast is a status region", async () => {
  const env = await boot();
  generate(env);
  assert.ok(env.doc.getElementById("live-status").getAttribute("aria-live"));
  env.doc.querySelector("#resultArea button").click();
  await tick(20);
  const toast = env.doc.getElementById("if-toast");
  assert.ok(toast && toast.getAttribute("role") === "status");
});

test("F14 every third-party stylesheet/script has SRI", async () => {
  const html = read("index.html");
  const tags = html.match(/<(link|script)\b[^>]*(href|src)="https:[^"]+"[^>]*>/g) || [];
  const missing = tags.filter((t) => !/integrity="sha384-/.test(t));
  assert.deepEqual(missing, []);
});

"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Live = require("../live.js");

const gh = Live.get("github");
const resp = (status, body, bad) => ({ status, json: async () => { if (bad) throw new SyntaxError("x"); return body; } });

test("provider registry rejects malformed providers and freezes registered ones", () => {
  assert.throws(() => Live.register({ id: "x" }), TypeError);
  assert.ok(Object.isFrozen(gh));
});

test("GitHub login validation matches GitHub rules", () => {
  for (const ok of ["a", "john-doe", "j0hn", "a".repeat(39)]) assert.ok(gh.accepts(ok), ok);
  for (const bad of ["john.doe", "john_doe", "-john", "john-", "jo--hn", "a".repeat(40), "", "jöhn", null]) assert.ok(!gh.accepts(bad), String(bad));
});

test("selectTargets keeps score order and caps at max", () => {
  const items = [{ v: "john.doe", s: 94 }, { v: "johndoe", s: 92 }, { v: "jdoe", s: 91 }, { v: "j_doe", s: 85 }, { v: "doe", s: 70 }];
  const sel = Live.selectTargets(gh, items, 2);
  assert.deepEqual(sel.targets.map((t) => t.v), ["johndoe", "jdoe"]);
  assert.equal(sel.rejected, 2);
});

test("check maps HTTP statuses and normalises untrusted body", async () => {
  const mk = (r) => ({ fetch: async () => r, signal: new AbortController().signal });
  assert.equal((await gh.check("x", mk(resp(404)))).status, "not_found");
  assert.equal((await gh.check("x", mk(resp(403)))).status, "rate_limited");
  assert.equal((await gh.check("x", mk(resp(429)))).status, "rate_limited");
  assert.deepEqual(await gh.check("x", mk(resp(500))), { status: "error", reason: "http_500" });
  assert.deepEqual(await gh.check("x", mk(resp(200, null, true))), { status: "error", reason: "bad_json" });
  const r = await gh.check("john", mk(resp(200, { login: "<x>", html_url: "javascript:1", avatar_url: "https://evil.example/a.png", public_repos: "9", followers: 3.5, name: 7 })));
  assert.equal(r.login, "john");
  assert.equal(r.url, "https://github.com/john");
  assert.equal(r.avatar, "");
  assert.equal(r.repos, null);
  assert.equal(r.followers, null);
  assert.equal(r.name, "");
});

test("check sends a credential-less request to the fixed API origin", async () => {
  let seen;
  await gh.check("john-doe", { fetch: async (u, o) => { seen = { u, o }; return resp(404); }, signal: new AbortController().signal });
  assert.equal(seen.u, "https://api.github.com/users/john-doe");
  assert.equal(seen.o.credentials, "omit");
});

const items = (n) => Array.from({ length: n }, (_, i) => ({ v: "u" + i, s: 90 - i }));

test("run stops at first rate limit and marks the rest skipped", async () => {
  let calls = 0;
  const provider = { label: "T", check: async () => (++calls === 2 ? { status: "rate_limited" } : { status: "not_found" }) };
  const out = [];
  const s = await Live.run({ provider, targets: items(5), delayMs: 0, timeoutMs: 1000, fetch: null, onResult: (i, it, r) => out.push(i + ":" + r.status) });
  assert.equal(calls, 2);
  assert.ok(s.rateLimited);
  assert.deepEqual(out, ["0:not_found", "1:rate_limited", "2:skipped", "3:skipped", "4:skipped"]);
});

test("run times out a hung request and continues", async () => {
  const provider = { label: "T", check: (l, ctx) => new Promise((_, rej) => ctx.signal.addEventListener("abort", () => rej(new Error("abort")))) };
  const out = [];
  const t0 = Date.now();
  await Live.run({ provider, targets: items(2), delayMs: 0, timeoutMs: 50, onResult: (i, it, r) => out.push(r) });
  assert.deepEqual(out.map((r) => r.reason), ["timeout", "timeout"]);
  assert.ok(Date.now() - t0 < 1000);
});

test("run is cancellable and emits nothing after abort", async () => {
  const ctrl = new AbortController();
  const provider = { label: "T", check: (l, ctx) => new Promise((_, rej) => ctx.signal.addEventListener("abort", () => rej(new Error("abort")))) };
  const out = [];
  const p = Live.run({ provider, targets: items(3), delayMs: 0, timeoutMs: 10000, signal: ctrl.signal, onResult: (i) => out.push(i) });
  setTimeout(() => ctrl.abort(), 20);
  const s = await p;
  assert.ok(s.cancelled);
  assert.deepEqual(out, []);
});

test("run converts a network failure into an error result", async () => {
  const provider = { label: "T", check: async () => { throw new TypeError("Failed to fetch"); } };
  const out = [];
  await Live.run({ provider, targets: items(1), delayMs: 0, timeoutMs: 1000, onResult: (i, it, r) => out.push(r) });
  assert.deepEqual(out, [{ status: "error", reason: "network" }]);
});

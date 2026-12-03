"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../core.js");

test("escapeHtml neutralises all HTML metacharacters", () => {
  assert.equal(C.escapeHtml(`<a href="x" onclick='y'>&</a>`), "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  assert.equal(C.escapeHtml(null), "");
  assert.equal(C.escapeHtml(undefined), "");
  assert.equal(C.escapeHtml(0), "0");
});

test("sanitizeName strips markup, controls and caps length; keeps unicode letters", () => {
  assert.equal(C.sanitizeName("<script>Jo\u0000ão</script>"), "scriptJoãoscript");
  assert.equal(C.sanitizeName("O’Neil-Smith Jr."), "O’Neil-Smith Jr.");
  assert.equal(C.sanitizeName("x".repeat(500)).length, 80);
  assert.equal(C.sanitizeName(42), "");
});

test("sanitizeDomain accepts hostnames only", () => {
  assert.equal(C.sanitizeDomain(" Proton.ME "), "proton.me");
  for (const bad of ["localhost", "-a.com", "a..com", "javascript:alert(1)", ""]) assert.equal(C.sanitizeDomain(bad), "", bad);
  assert.equal(C.sanitizeDomain("a.com/"), "a.com");
});

test("resolveDomains falls back per slot", () => {
  assert.deepEqual(C.resolveDomains(["proton.me", "bad domain!", "", undefined]), ["proton.me", "yahoo.com", "hotmail.com", "msn.com"]);
});

test("generate rejects missing and letterless names", () => {
  assert.equal(C.generate({ first: "", last: "Doe" }).error, "missing_name");
  assert.equal(C.generate({ first: "'", last: "Doe" }).error, "invalid_name");
  assert.equal(C.generate({ first: "...", last: "-" }).error, "invalid_name");
});

test("generate: scores sorted, deduplicated case-insensitively, scores in range", () => {
  const r = C.generate({ first: "John", middle: "Q", last: "Doe", num: "1985" });
  assert.ok(r.ok);
  for (const list of [r.names, r.logins]) {
    const keys = list.map((i) => i.v.toLowerCase());
    assert.equal(new Set(keys).size, keys.length);
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].s >= list[i].s);
    for (const i of list) assert.ok(i.s >= 5 && i.s <= 99);
  }
  assert.equal(r.names[0].v, "John Doe");
  assert.equal(r.logins[0].v, "john.doe");
  assert.ok(r.logins.some((i) => i.v === "johndoe1984") && r.logins.some((i) => i.v === "johndoe1987"));
});

test("generate: middle name without letters is ignored", () => {
  const r = C.generate({ first: "John", middle: "-", last: "Doe" });
  assert.equal(r.input.middle, "");
  assert.ok(!r.logins.some((i) => i.v === "-" || i.v === "john-doe-"));
  assert.ok(!r.names.some((i) => i.v === "- Doe"));
});

test("root-aware mode triggers on handle-like input", () => {
  assert.equal(C.generate({ first: "jdoe_99", last: "Smith" }).rootAware, true);
  assert.equal(C.generate({ first: "John", last: "Smith" }).rootAware, false);
});

test("year variants only for plausible years", () => {
  assert.deepEqual(C.yearVariants("1985"), ["1985", "1984", "1986", "1983", "1987"]);
  assert.deepEqual(C.yearVariants("1234"), []);
  assert.deepEqual(C.yearVariants("7"), ["7"]);
  assert.deepEqual(C.yearVariants(""), []);
});

test("csvCell neutralises formula prefixes and quotes", () => {
  assert.equal(C.csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(C.csvCell("@SUM"), `"'@SUM"`);
  assert.equal(C.csvCell('a"b'), `"a""b"`);
  assert.equal(C.csvCell("john.doe"), `"john.doe"`);
});

test("buildMarkdown truncates notes and is deterministic with fixed clock", () => {
  const md = C.buildMarkdown([{ v: "John Doe", s: 95 }], [{ v: "jdoe", s: 91 }], "n".repeat(5000), "x", new Date(0));
  assert.match(md, /Generated: 1970-01-01T00:00:00.000Z/);
  assert.equal((md.match(/n+/g) || []).sort((a, b) => b.length - a.length)[0].length, 2000);
});

test("safeHttpsUrl allows only https on allowlisted hosts without credentials", () => {
  assert.equal(C.safeHttpsUrl("https://github.com/x", ["github.com"]), "https://github.com/x");
  for (const bad of ["javascript:alert(1)", "http://github.com/x", "https://evil.com/x", "https://u:p@github.com/x", "//github.com", 5, null]) {
    assert.equal(C.safeHttpsUrl(bad, ["github.com"]), "", String(bad));
  }
});

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x ^= x << 13), (x ^= x >>> 17), (x ^= x << 5), (x >>> 0) / 4294967296);
}

test("fuzz: arbitrary input never throws and never yields unsafe characters", () => {
  const r = rng(0xC0FFEE);
  const pool = ["<", ">", '"', "'", "&", "’", " ", "\t", "\n", "\u0000", "/", "\\", "=", "+", "-", "@", ".", "_", "a", "Z", "9", "ç", "é", "日", "‮", "😀", "%", "`", "$", "{", "}"];
  const rand = (n) => Array.from({ length: Math.floor(r() * n) }, () => pool[Math.floor(r() * pool.length)]).join("");
  for (let i = 0; i < 3000; i++) {
    const res = C.generate({ first: rand(120), middle: rand(40), last: rand(120), num: rand(20) });
    if (!res.ok) { assert.ok(["missing_name", "invalid_name"].includes(res.error)); continue; }
    for (const it of res.names.concat(res.logins)) {
      assert.ok(!/[<>"&`\u0000-\u001F]/.test(it.v), "unsafe char in " + JSON.stringify(it.v));
      assert.ok(it.v.length <= 260);
    }
    for (const it of res.logins) assert.ok(!/[\s'’]/.test(it.v), "space/quote in login " + JSON.stringify(it.v));
    const csv = C.buildCsv(res.logins);
    for (const line of csv.split("\n").slice(1)) assert.ok(!/^"[=+\-@\t\r]/.test(line), line);
  }
});

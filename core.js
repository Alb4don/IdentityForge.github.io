(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IFCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const LIMITS = Object.freeze({ name: 80, domain: 60, num: 12, notes: 2000 });
  const DEFAULT_DOMAINS = Object.freeze(["icloud.com", "yahoo.com", "hotmail.com", "msn.com"]);

  function escapeHtml(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function encodeQ(s) {
    return encodeURIComponent(String(s == null ? "" : s));
  }

  function sanitizeName(raw) {
    if (typeof raw !== "string") return "";
    // eslint-disable-next-line no-control-regex -- strips C0/DEL control characters from untrusted input
    let t = raw.trim().replace(/[\u0000-\u001F\u007F]/g, "");
    t = t.replace(/[^\p{L}\p{N}\s\-.'’]/gu, "");
    return t.substring(0, LIMITS.name);
  }

  function sanitizeNum(raw) {
    if (typeof raw !== "string") return "";
    return raw.trim().replace(/[^\d]/g, "").substring(0, LIMITS.num);
  }

  function sanitizeDomain(raw) {
    if (typeof raw !== "string") return "";
    let t = raw.trim().toLowerCase().replace(/[^a-z0-9.-]/g, "");
    if (t.length > LIMITS.domain) t = t.substring(0, LIMITS.domain);
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(t)) return "";
    return t;
  }

  function hasAlnum(s) {
    return /[\p{L}\p{N}]/u.test(s || "");
  }

  function loginPart(s) {
    return String(s || "").toLowerCase().replace(/[\s'’]/g, "");
  }

  function isLikelyHandle(s) {
    if (!s || s.length < 3) return false;
    return !/\s/.test(s) && (/[0-9_\-.]/.test(s) || s === s.toLowerCase());
  }

  function uniqueScored(arr) {
    const seen = new Map();
    for (const item of arr) {
      if (!item || typeof item.v !== "string" || !item.v) continue;
      const k = item.v.toLowerCase();
      if (k.length < 2) continue;
      const prev = seen.get(k);
      if (!prev || item.s > prev.s) seen.set(k, item);
    }
    return Array.from(seen.values()).sort((a, b) => b.s - a.s || a.v.localeCompare(b.v));
  }

  function leet(s) {
    return s.replace(/a/gi, "4").replace(/e/gi, "3").replace(/i/gi, "1").replace(/o/gi, "0").replace(/s/gi, "5");
  }

  function yearVariants(n) {
    if (n.length === 4) {
      const y = parseInt(n, 10);
      if (y >= 1900 && y <= 2030) return [y, y - 1, y + 1, y - 2, y + 2].map(String);
      return [];
    }
    return n.length > 0 ? [n] : [];
  }

  function generateNames(f, m, l, rootAware) {
    const raw = [
      { v: f + " " + l, s: 95 },
      { v: f.charAt(0) + ". " + l, s: 88 },
      { v: l + " " + f, s: 90 },
      { v: l + " " + f.charAt(0) + ".", s: 82 },
      { v: l, s: 65 },
    ];
    if (m.length > 0) {
      raw.push(
        { v: f + " " + m + " " + l, s: 93 },
        { v: f.charAt(0) + ". " + m.charAt(0) + ". " + l, s: 80 },
        { v: f + " " + m.charAt(0) + ". " + l, s: 84 },
        { v: l + " " + f + " " + m, s: 86 },
        { v: l + " " + f.charAt(0) + ". " + m.charAt(0) + ".", s: 78 },
        { v: m + " " + l, s: 70 }
      );
    }
    if (rootAware) {
      if (f.length >= 3) raw.push({ v: f, s: 88 });
      if (l.length >= 3) raw.push({ v: l, s: 85 });
    }
    return uniqueScored(raw);
  }

  function generateLogins(f, m, l, n, rootAware) {
    const fl = loginPart(f);
    const ll = loginPart(l);
    const ml = loginPart(m);
    const f0 = fl.charAt(0);
    const l0 = ll.charAt(0);
    const raw = [];
    const add = (v, s) => raw.push({ v: v, s: s });
    add(fl + "." + ll, 94); add(ll + "." + fl, 88); add(f0 + "." + ll, 90); add(ll + "." + f0, 82);
    add(fl + ll, 92); add(ll + fl, 86); add(f0 + ll, 91); add(ll + f0, 80);
    add(fl + l0, 78); add(fl + "." + l0, 76); add(fl + "_" + ll, 89); add(ll + "_" + fl, 84);
    add(fl + "-" + ll, 87); add(ll + "-" + fl, 83); add(f0 + "_" + ll, 85); add(ll + "_" + f0, 79);
    add(f0 + "-" + ll, 81); add(ll + "-" + f0, 77); add(fl, 72); add(ll, 70);
    if (rootAware) {
      if (fl.length >= 3) add(fl, 90);
      if (ll.length >= 3) add(ll, 88);
    }
    const years = yearVariants(n);
    years.forEach((yr) => {
      add(fl + "." + ll + yr, 86); add(ll + "." + fl + yr, 80); add(f0 + "." + ll + yr, 84);
      add(fl + ll + yr, 88); add(ll + fl + yr, 82); add(f0 + ll + yr, 85);
      add(fl + "_" + ll + yr, 83); add(fl + "-" + ll + yr, 81); add(fl + yr, 74); add(ll + yr, 72);
    });
    if (ml.length > 0) {
      const m0 = ml.charAt(0);
      add(fl + ml + ll, 88); add(ll + fl + ml, 82); add(fl + m0 + ll, 86); add(f0 + m0 + ll, 84);
      add(ll + f0 + m0, 78); add(ml + ll, 75); add(ll + ml, 73); add(ml, 68);
      years.forEach((yr) => {
        add(fl + ml + ll + yr, 84); add(fl + m0 + ll + yr, 80); add(f0 + m0 + ll + yr, 78); add(ml + ll + yr, 72);
      });
    }
    uniqueScored(raw).slice(0, 8).forEach((item) => {
      const lt = leet(item.v);
      if (lt !== item.v && lt.length >= 3) add(lt, Math.max(40, item.s - 18));
    });
    return uniqueScored(raw);
  }

  function generate(input) {
    const f = sanitizeName(input && input.first);
    const m = sanitizeName(input && input.middle);
    const l = sanitizeName(input && input.last);
    const n = sanitizeNum(input && input.num);
    if (!f || !l) return { ok: false, error: "missing_name" };
    if (!hasAlnum(f) || !hasAlnum(l) || !loginPart(f) || !loginPart(l)) return { ok: false, error: "invalid_name" };
    const mm = hasAlnum(m) ? m : "";
    const rootAware = isLikelyHandle(f) || isLikelyHandle(l) || isLikelyHandle(mm);
    return {
      ok: true,
      input: { first: f, middle: mm, last: l, num: n },
      rootAware: rootAware,
      names: generateNames(f, mm, l, rootAware),
      logins: generateLogins(f, mm, l, n, rootAware),
    };
  }

  function resolveDomains(rawList) {
    return DEFAULT_DOMAINS.map((d, i) => sanitizeDomain(rawList && rawList[i]) || d);
  }

  function emailsFor(login, domains) {
    return [login + "@gmail.com", login + "@outlook.com"].concat(domains.map((d) => login + "@" + d));
  }

  function csvCell(v) {
    let s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function buildCsv(list) {
    const lines = ["pattern,score"];
    (list || []).forEach((i) => lines.push(csvCell(i.v) + "," + Number(i.s)));
    return lines.join("\n");
  }

  function buildMarkdown(names, logins, notes, version, now) {
    const ts = (now || new Date()).toISOString();
    let md = "# IdentityForge Investigation Report\n\nGenerated: " + ts + "\nVersion: " + version + "\n\n";
    const n = String(notes || "").substring(0, LIMITS.notes);
    if (n) md += "## Analyst Notes\n\n" + n + "\n\n";
    md += "## Name Patterns\n\n";
    (names || []).forEach((i) => (md += "- `" + i.v + "` (score " + i.s + ")\n"));
    md += "\n## Login / Username Patterns\n\n";
    (logins || []).forEach((i) => (md += "- `" + i.v + "` (score " + i.s + ")\n"));
    md += "\n---\n*For authorized OSINT use only. Verify all leads manually.*\n";
    return md;
  }

  function safeHttpsUrl(raw, allowedHosts) {
    if (typeof raw !== "string" || raw.length > 2048) return "";
    let u;
    try {
      u = new URL(raw);
    } catch (e) {
      return "";
    }
    if (u.protocol !== "https:" || u.username || u.password) return "";
    if (allowedHosts && allowedHosts.indexOf(u.hostname) === -1) return "";
    return u.href;
  }

  function scoreClass(s) {
    return s >= 85 ? "bg-success" : s >= 70 ? "bg-primary" : "bg-secondary";
  }

  return Object.freeze({
    LIMITS,
    DEFAULT_DOMAINS,
    escapeHtml,
    encodeQ,
    sanitizeName,
    sanitizeNum,
    sanitizeDomain,
    loginPart,
    isLikelyHandle,
    uniqueScored,
    leet,
    yearVariants,
    generate,
    resolveDomains,
    emailsFor,
    csvCell,
    buildCsv,
    buildMarkdown,
    safeHttpsUrl,
    scoreClass,
  });
});

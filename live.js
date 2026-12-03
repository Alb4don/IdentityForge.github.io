(function (root, factory) {
  "use strict";
  const core = typeof module === "object" && module.exports ? require("./core.js") : root.IFCore;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IFLive = api;
})(typeof self !== "undefined" ? self : this, function (core) {
  "use strict";

  const STATUS = Object.freeze({
    PENDING: "pending",
    FOUND: "found",
    NOT_FOUND: "not_found",
    RATE_LIMITED: "rate_limited",
    SKIPPED: "skipped",
    ERROR: "error",
  });

  const providers = new Map();

  function register(provider) {
    if (!provider || typeof provider.id !== "string" || typeof provider.accepts !== "function" || typeof provider.check !== "function") {
      throw new TypeError("invalid live-check provider");
    }
    providers.set(provider.id, Object.freeze(Object.assign({}, provider)));
  }

  function get(id) {
    return providers.get(id) || null;
  }

  function clip(v, max) {
    return typeof v === "string" ? v.substring(0, max) : "";
  }

  function count(v) {
    return Number.isSafeInteger(v) && v >= 0 ? v : null;
  }

  const GH_LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

  function normalizeGitHubUser(data, requested) {
    const d = data && typeof data === "object" ? data : {};
    const login = typeof d.login === "string" && GH_LOGIN.test(d.login) ? d.login : requested;
    return {
      status: STATUS.FOUND,
      login: login,
      url: core.safeHttpsUrl(d.html_url, ["github.com"]) || "https://github.com/" + encodeURIComponent(login),
      name: clip(d.name, 120),
      bio: clip(d.bio, 120),
      avatar: core.safeHttpsUrl(d.avatar_url, ["avatars.githubusercontent.com"]),
      repos: count(d.public_repos),
      followers: count(d.followers),
    };
  }

  register({
    id: "github",
    label: "GitHub",
    endpointOrigin: "https://api.github.com",
    accepts: (login) => typeof login === "string" && GH_LOGIN.test(login),
    check: async function (login, ctx) {
      const res = await ctx.fetch("https://api.github.com/users/" + encodeURIComponent(login), {
        method: "GET",
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: ctx.signal,
      });
      if (res.status === 200) {
        let data = null;
        try {
          data = await res.json();
        } catch (e) {
          return { status: STATUS.ERROR, reason: "bad_json" };
        }
        return normalizeGitHubUser(data, login);
      }
      if (res.status === 404) return { status: STATUS.NOT_FOUND };
      if (res.status === 403 || res.status === 429) return { status: STATUS.RATE_LIMITED };
      return { status: STATUS.ERROR, reason: "http_" + Number(res.status) };
    },
  });

  function sleep(ms, signal) {
    return new Promise((resolve) => {
      if (signal && signal.aborted) return resolve();
      const t = setTimeout(resolve, ms);
      if (signal) signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
    });
  }

  function selectTargets(provider, items, max) {
    const accepted = [];
    let rejected = 0;
    for (const item of items || []) {
      if (provider.accepts(item.v)) {
        if (accepted.length < max) accepted.push(item);
      } else rejected++;
    }
    return { targets: accepted, rejected: rejected };
  }

  async function checkOne(provider, login, opts) {
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    if (opts.signal) opts.signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
    try {
      return await provider.check(login, { fetch: opts.fetch, signal: ctrl.signal });
    } catch (e) {
      if (opts.signal && opts.signal.aborted) return null;
      return { status: STATUS.ERROR, reason: ctrl.signal.aborted ? "timeout" : "network" };
    } finally {
      clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
    }
  }

  async function run(opts) {
    const o = Object.assign({ delayMs: 450, timeoutMs: 10000 }, opts);
    const provider = o.provider;
    const summary = { checked: 0, found: 0, rateLimited: false, cancelled: false };
    for (let i = 0; i < o.targets.length; i++) {
      if (o.signal && o.signal.aborted) { summary.cancelled = true; return summary; }
      const item = o.targets[i];
      const result = await checkOne(provider, item.v, o);
      if (result === null || (o.signal && o.signal.aborted)) { summary.cancelled = true; return summary; }
      summary.checked++;
      if (result.status === STATUS.FOUND) summary.found++;
      o.onResult(i, item, result);
      if (result.status === STATUS.RATE_LIMITED) {
        summary.rateLimited = true;
        for (let j = i + 1; j < o.targets.length; j++) o.onResult(j, o.targets[j], { status: STATUS.SKIPPED });
        return summary;
      }
      if (i < o.targets.length - 1) await sleep(o.delayMs, o.signal);
    }
    return summary;
  }

  return Object.freeze({ STATUS, register, get, selectTargets, run, normalizeGitHubUser, GH_LOGIN });
});

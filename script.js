(function () {
  "use strict";
  const C = window.IFCore;
  const Live = window.IFLive;
  const VERSION = "2.3.0";
  const LIVE_MAX = 12;
  const LIVE_DELAY_MS = 450;
  const LIVE_TIMEOUT_MS = 10000;
  const LIVE_PROVIDER = "github";
  const escapeHtml = C.escapeHtml;
  const encodeQ = C.encodeQ;
  const sanitizeName = C.sanitizeName;
  const sanitizeNum = C.sanitizeNum;

  const state = {
    generation: 0,
    names: [],
    logins: [],
    groups: {},
    unLogin: "",
    unEmail: "",
    liveCtrl: null,
  };

  try { localStorage.removeItem("if-history"); } catch (e) {}

  function icon(cls) {
    return '<i class="' + cls + '" aria-hidden="true"></i>';
  }

  function ext(href, inner, label) {
    const aria = label ? ' aria-label="' + escapeHtml(label) + '" title="' + escapeHtml(label) + '"' : "";
    return '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer"' + aria + ">" + inner + "</a>";
  }

  function badge(score) {
    return '<span class="badge ' + C.scoreClass(score) + ' badge-score" aria-label="score ' + score + '">' + score + "</span>";
  }

  function td(html) {
    return "<td>" + html + "</td>";
  }

  const PHONE_Q = "+AND+(%E2%9C%86+OR+%E2%98%8E+OR+%E2%98%8F+OR+%F0%9F%93%B1+OR+%F0%9F%93%9E)";
  const MAIL_Q = "+AND+(%F0%9F%93%A7+OR+%F0%9F%93%A8+OR+%F0%9F%93%A9+OR+%E2%9C%89)";

  function emtools(value) {
    const e = encodeQ(value);
    return (
      ext("https://epieos.com/?q=" + e, "Epieos", "Epieos: " + value) + "<br>" +
      ext("https://predictasearch.com/?q=" + e, "Predicta", "Predicta: " + value) + "<br>" +
      ext("https://www.google.com/search?q=%22" + e + "%22", icon("bi-google"), "Google: " + value) + " / " +
      ext("https://www.google.com/search?q=%22" + e + "%22&tbm=isch", icon("bi bi-person-square"), "Google Images: " + value) + "<br>" +
      ext("https://www.bing.com/search?q=%22" + e + "%22", "Bing", "Bing: " + value) + " / " +
      ext("https://yandex.com/search/?text=%22" + e + "%22", "Yandex", "Yandex: " + value) + " / " +
      ext("https://duckduckgo.com/?q=%22" + e + "%22", "DDG", "DuckDuckGo: " + value)
    );
  }

  function buildNameRow(item, f, l, isFirst) {
    const v = item.v;
    const e = encodeQ(v);
    const q = "%22" + e + "%22";
    let row = '<tr><td style="width:20%" data-value="' + escapeHtml(v) + '">' + badge(item.s) + " " + escapeHtml(v) + "</td>";
    row += td(ext("https://www.google.com/search?q=" + q, icon("bi-google"), "Google: " + v));
    row += td(ext("https://duckduckgo.com/?q=" + q, "DDG", "DuckDuckGo: " + v));
    row += td(ext("https://search.brave.com/search?q=" + q, "Brave", "Brave: " + v));
    row += td(ext("https://www.google.com/search?q=" + q + "&tbs=itp:face&tbm=isch", icon("bi bi-person-square"), "Face images: " + v));
    row += td(ext("https://www.google.com/search?q=" + q + PHONE_Q, icon("bi bi-telephone-fill"), "Phone mentions: " + v));
    row += td(ext("https://www.google.com/search?q=" + q + MAIL_Q, icon("bi bi-envelope"), "Email mentions: " + v));
    row += td(ext("https://www.google.com/maps/search/" + q, icon("bi bi-map"), "Maps: " + v));
    row += td(ext("https://www.google.com/search?q=" + q + "+ext:pdf", icon("bi bi-filetype-pdf"), "PDF documents: " + v));
    row += td(ext("https://www.bing.com/search?q=" + q, "Bing", "Bing: " + v));
    row += td(ext("https://yandex.com/search/?text=" + q, "Yandex", "Yandex: " + v));
    row += td(ext("https://www.reddit.com/search/?q=" + q, "Reddit", "Reddit: " + v));
    row += td(ext("https://github.com/search?q=" + e + "&type=users", "GH", "GitHub user search: " + v));
    row += td(ext("https://web.archive.org/web/*/" + e, "Archive", "Wayback Machine: " + v));
    row += td(ext("https://www.facebook.com/public/" + e, icon("bi-facebook"), "Facebook: " + v));
    row += td(ext("https://x.com/search?q=" + e + "&src=typed_query&f=user", icon("bi-twitter-x"), "X: " + v));
    row += td(ext("https://www.tiktok.com/search/user?q=" + q, icon("bi-tiktok"), "TikTok: " + v));
    row += td(ext("https://www.flickr.com/search/people/?username=" + q, icon("bi-camera2"), "Flickr: " + v));
    row += td(ext("https://vk.com/search?c%5Bname%5D=1&c%5Bper_page%5D=40&c%5Bq%5D=" + e + "&c%5Bsection%5D=people", "vk", "VK: " + v));
    row += "<td>";
    if (isFirst) {
      row += ext("https://www.linkedin.com/pub/dir?firstName=" + encodeQ(f) + "&lastName=" + encodeQ(l), icon("bi-linkedin"), "LinkedIn directory: " + f + " " + l);
    }
    row += "</td></tr>";
    return row;
  }

  function groupLink(key, inner, label) {
    return '<a href="#" role="button" data-action="open-group" data-group="' + key + '" aria-label="' + escapeHtml(label) + '" title="' + escapeHtml(label) + '">' + inner + "</a>";
  }

  function buildAllRow(names) {
    const or = encodeQ(names.map((i) => '"' + i.v + '"').join(" OR "));
    let row = '<tr class="table-success"><td style="width:20%;font-weight:600" data-value="ALL">ALL <span title="Allow pop-ups">' + icon("bi-info-circle") + '<span class="visually-hidden">(opens several tabs; allow pop-ups)</span></span></td>';
    row += td(ext("https://www.google.com/search?q=" + or, icon("bi-google"), "Google: all names"));
    row += td(ext("https://duckduckgo.com/?q=" + or, "DDG", "DuckDuckGo: all names"));
    row += td(ext("https://search.brave.com/search?q=" + or, "Brave", "Brave: all names"));
    row += td(ext("https://www.google.com/search?q=" + or + "&tbs=itp:face&tbm=isch", icon("bi bi-person-square"), "Face images: all names"));
    row += td(ext("https://www.google.com/search?q=(" + or + ")" + PHONE_Q, icon("bi bi-telephone-fill"), "Phone mentions: all names"));
    row += td(ext("https://www.google.com/search?q=(" + or + ")" + MAIL_Q, icon("bi bi-envelope"), "Email mentions: all names"));
    row += td(ext("https://www.google.com/maps/search/" + or, icon("bi bi-map"), "Maps: all names"));
    row += td(ext("https://www.google.com/search?q=(" + or + ")+ext:pdf", icon("bi bi-filetype-pdf"), "PDF documents: all names"));
    row += td(ext("https://www.bing.com/search?q=" + or, "Bing", "Bing: all names"));
    row += td(ext("https://yandex.com/search/?text=" + or, "Yandex", "Yandex: all names"));
    row += td(ext("https://www.reddit.com/search/?q=" + or, "Reddit", "Reddit: all names"));
    row += td(ext("https://github.com/search?q=" + or + "&type=users", "GH", "GitHub user search: all names"));
    row += td(ext("https://web.archive.org/web/*/", "Archive", "Wayback Machine"));
    row += td(groupLink("fb", icon("bi-facebook"), "Facebook: open all names"));
    row += td(groupLink("tw", icon("bi-twitter-x"), "X: open all names"));
    row += td(groupLink("tt", icon("bi-tiktok"), "TikTok: open all names"));
    row += td(groupLink("fl", icon("bi-camera2"), "Flickr: open all names"));
    row += td(groupLink("vk", "vk", "VK: open all names"));
    row += td(ext("https://www.google.com/search?q=" + or + "+site:pastebin.com", icon("bi bi-file-earmark-binary"), "Pastebin: all names"));
    return row + "</tr>";
  }

  function buildGroups(names) {
    return {
      fb: names.map((i) => "https://www.facebook.com/public/" + encodeQ(i.v)),
      tw: names.map((i) => "https://x.com/search?q=" + encodeQ(i.v) + "&src=typed_query&f=user"),
      tt: names.map((i) => "https://www.tiktok.com/search/user?q=" + encodeQ(i.v)),
      fl: names.map((i) => "https://www.flickr.com/search/people/?username=" + encodeQ(i.v)),
      vk: names.map((i) => "https://vk.com/search?c%5Bname%5D=1&c%5Bper_page%5D=40&c%5Bq%5D=" + encodeQ(i.v) + "&c%5Bsection%5D=people"),
    };
  }

  function buildLoginRow(item, emails) {
    const v = item.v;
    const e = encodeQ(v);
    const q = "%22" + e + "%22";
    let row = '<tr><td style="width:16%" data-value="' + escapeHtml(v) + '">' + badge(item.s) + " " + escapeHtml(v) + "</td>";
    row += td(ext("https://www.google.com/search?q=" + q, "Google", "Google: " + v));
    row += td(ext("https://duckduckgo.com/?q=" + q, "DDG", "DuckDuckGo: " + v));
    row += td(ext("https://www.bing.com/search?q=" + q, "Bing", "Bing: " + v));
    row += td(ext("https://yandex.com/search/?text=" + q, "Yandex", "Yandex: " + v));
    row += td(ext("https://www.google.com/search?q=" + emails.map((m) => "%22" + encodeQ(m) + "%22").join("+OR+"), icon("bi-google") + " emails", "Google: common emails for " + v));
    row += td(ext("https://www.facebook.com/" + e, icon("bi-facebook"), "Facebook profile: " + v));
    row += td(ext("https://x.com/" + e, icon("bi-twitter-x"), "X profile: " + v));
    row += td(ext("https://instagram.com/" + e, icon("bi-instagram"), "Instagram profile: " + v));
    row += td(ext("https://www.tiktok.com/@" + e, icon("bi-tiktok"), "TikTok profile: " + v));
    row += td(ext("https://www.twitch.tv/" + e, icon("bi-twitch"), "Twitch profile: " + v));
    row += td(ext("https://github.com/" + e, icon("bi-github"), "GitHub profile: " + v));
    row += td(ext("https://seintpl.github.io/imagstodon/?u=" + e, icon("bi bi-mastodon"), "Mastodon lookup: " + v));
    row += td(ext("https://whatsmyname.app/?q=" + e, "WMN", "WhatsMyName: " + v));
    return row + "</tr>";
  }

  function tableToJson(table) {
    const data = [];
    if (!table) return data;
    const headers = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent.trim());
    table.querySelectorAll("tbody tr").forEach((row) => {
      const rowData = {};
      row.querySelectorAll("td").forEach((cell, index) => {
        if (index >= headers.length) return;
        const link = cell.querySelector("a");
        if (cell.hasAttribute("data-value")) rowData[headers[index]] = cell.getAttribute("data-value");
        else rowData[headers[index]] = link ? link.getAttribute("href") || "" : cell.textContent.trim();
      });
      data.push(rowData);
    });
    return data;
  }

  function downloadBlob(content, fileName, mime) {
    try {
      const blob = new Blob([content], { type: mime || "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 120);
      showToast("Download started");
    } catch (err) {
      showToast("Download failed", true);
    }
  }

  function downloadJson(tablename) {
    const table = document.getElementById(tablename + "-table");
    if (!table) return;
    downloadBlob(JSON.stringify(tableToJson(table), null, 2), "IdentityForge-" + tablename + "-results.json", "application/json");
  }

  function downloadCsv(list, prefix) {
    if (!list || !list.length) return;
    downloadBlob(C.buildCsv(list), "IdentityForge-" + prefix + ".csv", "text/csv;charset=utf-8");
  }

  function downloadMd(names, logins, notes) {
    downloadBlob(C.buildMarkdown(names, logins, notes, VERSION), "IdentityForge-report.md", "text/markdown;charset=utf-8");
  }

  function copyText(txt) {
    const done = () => showToast("Copied");
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(() => fallbackCopy(txt));
        return;
      }
    } catch (e) {}
    fallbackCopy(txt);
  }

  function fallbackCopy(txt) {
    try {
      const ta = document.createElement("textarea");
      ta.value = txt;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      showToast(ok ? "Copied" : "Copy failed", !ok);
    } catch (e) {
      showToast("Copy failed", true);
    }
  }

  let toastTimer = 0;
  function showToast(msg, isError) {
    let t = document.getElementById("if-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "if-toast";
      t.className = "if-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.toggle("if-toast-error", !!isError);
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }

  function nogh(img) {
    try {
      if (img && img.parentNode) {
        img.onerror = null;
        img.parentNode.innerHTML = icon("bi bi-github") + " N/A";
      }
    } catch (e) {}
    return true;
  }

  function openGroup(urls) {
    if (!Array.isArray(urls)) return;
    let i = 0;
    const step = () => {
      if (i >= urls.length) return;
      try { window.open(urls[i], "_blank", "noopener,noreferrer"); } catch (e) {}
      i++;
      if (i < urls.length) setTimeout(step, 350);
    };
    step();
  }

  const LIVE_BADGES = {
    pending: ["bg-secondary", "Checking…"],
    found: ["bg-success", "Found"],
    not_found: ["bg-dark", "Not found"],
    rate_limited: ["bg-warning text-dark", "Rate limited"],
    skipped: ["bg-light text-dark border", "Skipped"],
    error: ["bg-danger", "Error"],
  };

  function renderLiveRow(index, username, score, result) {
    const st = LIVE_BADGES[result && result.status] || LIVE_BADGES.error;
    let detail = "";
    if (result && result.status === "found") {
      detail = ext(result.url, escapeHtml(result.login), "GitHub profile: " + result.login);
      if (result.name) detail += " · " + escapeHtml(result.name);
      if (result.repos !== null) detail += " · repos " + result.repos;
      if (result.followers !== null) detail += " · followers " + result.followers;
      if (result.avatar) detail += ' <img src="' + escapeHtml(result.avatar) + '" class="avatar-sm ms-1" alt="" loading="lazy" referrerpolicy="no-referrer">';
      if (result.bio) detail += '<div class="small text-muted">' + escapeHtml(result.bio) + "</div>";
    } else if (result && result.status === "error" && result.reason === "timeout") {
      detail = '<span class="small text-muted">Timed out</span>';
    }
    return '<tr id="live-row-' + index + '"><td>' + badge(score) + " " + escapeHtml(username) + '</td><td><span class="badge ' + st[0] + '">' + st[1] + "</span></td><td>" + detail + "</td></tr>";
  }

  function replaceRow(index, html) {
    const row = document.getElementById("live-row-" + index);
    if (!row) return;
    const tmp = document.createElement("tbody");
    tmp.innerHTML = html;
    if (tmp.firstElementChild) row.replaceWith(tmp.firstElementChild);
  }

  function setLiveBusy(busy) {
    const btn = document.getElementById("liveBtn");
    if (!btn) return;
    btn.disabled = busy;
    btn.setAttribute("aria-busy", busy ? "true" : "false");
    btn.innerHTML = busy
      ? '<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Checking…'
      : icon("bi bi-radar me-1") + "Check top logins on GitHub";
  }

  function cancelLive() {
    if (state.liveCtrl) {
      state.liveCtrl.abort();
      state.liveCtrl = null;
    }
  }

  function runLiveDiscovery() {
    if (state.liveCtrl) return;
    if (!state.logins.length) {
      showToast("Generate patterns first");
      return;
    }
    const provider = Live.get(LIVE_PROVIDER);
    const tbody = document.getElementById("live-tbody");
    const statusEl = document.getElementById("live-status");
    if (!provider || !tbody) return;
    const sel = Live.selectTargets(provider, state.logins, LIVE_MAX);
    const setStatus = (t) => { if (statusEl) statusEl.textContent = t; };
    if (!sel.targets.length) {
      setStatus("None of the generated logins are valid " + provider.label + " usernames.");
      return;
    }
    const ctrl = new AbortController();
    const gen = state.generation;
    state.liveCtrl = ctrl;
    tbody.innerHTML = sel.targets.map((item, i) => renderLiveRow(i, item.v, item.s, { status: "pending" })).join("");
    setLiveBusy(true);
    const skippedNote = sel.rejected ? " " + sel.rejected + " patterns skipped (not valid " + provider.label + " usernames)." : "";
    setStatus("Checking " + sel.targets.length + " usernames on " + provider.label + " (sequential, rate-aware)…" + skippedNote);
    Live.run({
      provider: provider,
      targets: sel.targets,
      fetch: (u, o) => window.fetch(u, o),
      delayMs: LIVE_DELAY_MS,
      timeoutMs: LIVE_TIMEOUT_MS,
      signal: ctrl.signal,
      onResult: (i, item, result) => {
        if (gen === state.generation) replaceRow(i, renderLiveRow(i, item.v, item.s, result));
      },
    }).then((summary) => {
      if (summary.cancelled || gen !== state.generation) return;
      state.liveCtrl = null;
      setLiveBusy(false);
      if (summary.rateLimited) setStatus(provider.label + " rate limit reached; remaining checks were skipped. Try again later.");
      else setStatus("Done. " + summary.found + " of " + summary.checked + " found. Only " + provider.label + " is checked directly from the browser; other platforms require external tools or manual review." + skippedNote);
    }).catch(() => {
      if (gen !== state.generation) return;
      state.liveCtrl = null;
      setLiveBusy(false);
      setStatus("Live check failed unexpectedly. Try again.");
    });
  }

  function showInputError(out, message, fieldIds) {
    out.innerHTML = '<div class="alert alert-warning alert-safe" role="alert">' + icon("bi bi-exclamation-triangle me-2") + escapeHtml(message) + "</div>";
    fieldIds.forEach((id) => { const el = document.getElementById(id); if (el) el.setAttribute("aria-invalid", "true"); });
    const first = fieldIds.length && document.getElementById(fieldIds[0]);
    if (first) first.focus();
  }

  function clearInputErrors() {
    ["first", "middle", "last", "num"].forEach((id) => { const el = document.getElementById(id); if (el) el.removeAttribute("aria-invalid"); });
  }

  function val(id) {
    const el = document.getElementById(id);
    return el ? String(el.value || "") : "";
  }

  function th(labels) {
    return '<thead class="visually-hidden"><tr>' + labels.map((l) => "<th scope=\"col\">" + l + "</th>").join("") + "</tr></thead>";
  }

  function actionBtn(action, cls, inner, extra) {
    return '<button type="button" class="btn ' + cls + ' btn-sm" data-action="' + action + '"' + (extra || "") + ">" + inner + "</button>";
  }

  function render(result, domains) {
    const f = result.input.first;
    const l = result.input.last;
    const names = result.names;
    const logins = result.logins;
    let namesBody = "";
    names.forEach((item, i) => { namesBody += buildNameRow(item, f, l, i === 0); });
    const allRow = buildAllRow(names);

    let loginsBody = "";
    let emRows = "";
    let permall = "";
    const domHeads = ["gmail.com", "outlook.com"].concat(domains);
    let grall = '<thead><tr class="table-secondary"><th scope="col">Login</th><th scope="col">GitHub<br>avatar</th>' + domHeads.map((d) => '<th scope="col">Gravatar<br>@' + escapeHtml(d) + "</th>").join("") + "</tr></thead><tbody>";
    let unLogin = '<thead><tr class="table-secondary"><th scope="col">username</th><th scope="col">possible avatar (unavatar.io)</th></tr></thead><tbody>';
    let unEmail = '<thead><tr class="table-secondary"><th scope="col">@</th>' + domHeads.map((d) => '<th scope="col">' + escapeHtml(d) + "</th>").join("") + "</tr></thead><tbody>";
    const md5 = typeof window.md5 === "function" ? window.md5 : () => "";
    logins.forEach((item) => {
      const emails = C.emailsFor(item.v, domains);
      const sv = escapeHtml(item.v);
      const ev = encodeQ(item.v);
      loginsBody += buildLoginRow(item, emails);
      emRows += '<tr><th scope="row" style="width:14%;vertical-align:middle" class="fw-normal">' + sv + "</th>" + emails.map((m) => td(emtools(m))).join("") + "</tr>";
      grall += '<tr><th scope="row" style="width:14%;vertical-align:middle" class="fw-normal">' + sv + '</th><td style="vertical-align:middle">' +
        ext("https://github.com/" + ev, '<img src="https://github.com/' + ev + '.png" class="avatar-img" data-fallback="github" alt="GitHub avatar for ' + sv + '" loading="lazy" referrerpolicy="no-referrer">', "") + "</td>" +
        emails.map((m) => '<td><img src="https://s.gravatar.com/avatar/' + md5(m) + '" class="avatar-sm" alt="" loading="lazy" referrerpolicy="no-referrer"></td>').join("") + "</tr>";
      unLogin += '<tr><th scope="row" style="width:20%;vertical-align:middle" class="fw-normal">' + sv + '</th><td><img src="https://unavatar.io/' + ev + '" style="width:160px;max-width:100%;border-radius:8px" alt="" loading="lazy" referrerpolicy="no-referrer"></td></tr>';
      unEmail += '<tr><th scope="row" style="width:14%;vertical-align:middle" class="fw-normal">' + sv + "</th>" + emails.map((m) => '<td><img src="https://unavatar.io/' + encodeQ(m) + '" class="avatar-sm" alt="" loading="lazy" referrerpolicy="no-referrer"></td>').join("") + "</tr>";
      permall += emails.map((m) => "<tr><td>" + escapeHtml(m) + "</td></tr>").join("");
    });
    grall += "</tbody>";
    unLogin += "</tbody>";
    unEmail += "</tbody>";

    const tab = (id, label, count, active) =>
      '<li class="nav-item" role="presentation"><button class="nav-link' + (active ? " active" : "") + '" id="tab-' + id + '" data-bs-toggle="tab" data-bs-target="#pane-' + id + '" type="button" role="tab" aria-controls="pane-' + id + '" aria-selected="' + (active ? "true" : "false") + '">' + label + (count != null ? ' <span class="badge bg-primary">' + count + "</span>" : "") + "</button></li>";
    const pane = (id, inner, active) => '<div class="tab-pane fade' + (active ? " show active" : "") + '" id="pane-' + id + '" role="tabpanel" aria-labelledby="tab-' + id + '" tabindex="0">' + inner + "</div>";
    const card = (header, body) => '<div class="card-section"><div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">' + header + "</div>" + body + "</div>";
    const tableWrap = (inner) => '<div class="table-responsive">' + inner + "</div>";

    let html = '<div class="d-flex flex-wrap gap-2 mb-3 align-items-center" role="toolbar" aria-label="Export">';
    html += actionBtn("copy-names", "btn-outline-secondary", icon("bi bi-clipboard me-1") + "Copy names");
    html += actionBtn("copy-logins", "btn-outline-secondary", icon("bi bi-clipboard me-1") + "Copy logins");
    html += actionBtn("csv-names", "btn-outline-primary", "CSV names");
    html += actionBtn("csv-logins", "btn-outline-primary", "CSV logins");
    html += actionBtn("markdown", "btn-outline-success", icon("bi bi-markdown me-1") + "Markdown report");
    if (result.rootAware) html += '<span class="badge bg-info text-dark">Root-aware mode active</span>';
    html += '<span class="badge bg-dark ms-auto">v' + VERSION + "</span></div>";
    html += '<ul class="nav nav-tabs mb-3" id="ifTabs" role="tablist">';
    html += tab("names", "Names", names.length, true) + tab("logins", "Logins", logins.length) + tab("live", "Live Discovery") + tab("emails", "Email tools") + tab("grav", "Avatars") + tab("un", "Unavatar") + tab("perm", "Permutator");
    html += '</ul><div class="tab-content">';
    html += pane("names", card("<span>Name patterns (scored &amp; sorted)</span>" + actionBtn("json-names", "btn-outline-primary", "JSON"),
      tableWrap('<table class="table table-sm table-hover mb-0" id="names-table">' + th(["name", "google", "ddg", "brave", "images", "phone", "email", "maps", "pdf", "bing", "yandex", "reddit", "github", "archive", "facebook", "x", "tiktok", "flickr", "vk", "other"]) + "<tbody>" + namesBody + allRow + "</tbody></table>")), true);
    html += pane("logins", card("<span>Login patterns (scored, root-aware, leet on top)</span>" + actionBtn("json-logins", "btn-outline-primary", "JSON"),
      tableWrap('<table class="table table-sm table-hover mb-0" id="logins-table">' + th(["login", "google", "ddg", "bing", "yandex", "common_emails", "facebook", "x", "instagram", "tiktok", "twitch", "github", "mastodon", "whatsmyname"]) + "<tbody>" + loginsBody + "</tbody></table>")));
    html += pane("live", card("<span>Live account discovery</span>" + actionBtn("live", "btn-success", icon("bi bi-radar me-1") + "Check top logins on GitHub", ' id="liveBtn"'),
      '<div class="p-3"><p class="small text-muted mb-2">Direct existence checks are limited to platforms that allow browser requests. GitHub public user API is checked here. Facebook, Instagram, X, TikTok and most others block cross-origin access; use the Logins tab links or external tools (WhatsMyName, Sherlock, Maigret) for those. Checks run sequentially with delay to respect rate limits and stop at the first rate-limit response. The top ' + LIVE_MAX + ' scored logins that are valid GitHub usernames are tested.</p><p class="small mb-2" id="live-status" role="status" aria-live="polite">Click the button to start.</p>' +
      tableWrap('<table class="table table-sm table-hover mb-0"><thead><tr><th scope="col">Username</th><th scope="col">Status</th><th scope="col">Details</th></tr></thead><tbody id="live-tbody"><tr><td colspan="3" class="text-muted">No checks run yet</td></tr></tbody></table>') + "</div>"));
    html += pane("emails", card("Email search tools", tableWrap('<table class="table table-sm table-hover mb-0"><tbody>' + emRows + "</tbody></table>")));
    html += pane("grav", card("GitHub &amp; Gravatar (client-side image checks)", tableWrap('<table class="table table-sm table-hover mb-0">' + grall + "</table>")));
    html += pane("un", card("Unavatar (rate-limited)", '<div class="p-3"><p class="small text-muted mb-2">Unavatar limit ~300/24h. Use sparingly. Full live multi-platform enumeration requires external tools (Sherlock, Maigret, WhatsMyName).</p>' +
      actionBtn("load-unlogin", "btn-success me-2 mb-2", "Load by login") + actionBtn("load-unemail", "btn-success mb-2", "Load by email") +
      '<div class="table-responsive mt-2"><table class="table table-sm" id="unlogin"><tbody><tr><td class="text-muted">Click to load</td></tr></tbody></table></div><div class="table-responsive mt-3"><table class="table table-sm" id="unemail"><tbody><tr><td class="text-muted">Click to load</td></tr></tbody></table></div></div>'));
    html += pane("perm", card("Email permutator", tableWrap('<table class="table table-sm table-hover mb-0"><tbody>' + permall + "</tbody></table>")));
    html += "</div>";
    return { html: html, unLogin: unLogin, unEmail: unEmail };
  }

  function mashup() {
    const out = document.getElementById("resultArea");
    if (!out) return;
    try {
      cancelLive();
      state.generation++;
      clearInputErrors();
      const domainInputs = ["dom1", "dom2", "dom3", "dom4"];
      const domains = C.resolveDomains(domainInputs.map(val));
      domainInputs.forEach((id, i) => { const el = document.getElementById(id); if (el) el.value = domains[i]; });
      const result = C.generate({ first: val("first"), middle: val("middle"), last: val("last"), num: val("num") });
      if (!result.ok) {
        const missing = ["first", "last"].filter((id) => !sanitizeName(val(id)));
        if (result.error === "missing_name") showInputError(out, "Enter at least a first and last name.", missing);
        else showInputError(out, "First and last name must contain at least one letter or digit.", ["first", "last"]);
        return;
      }
      const view = render(result, domains);
      state.names = result.names;
      state.logins = result.logins;
      state.groups = buildGroups(result.names);
      state.unLogin = view.unLogin;
      state.unEmail = view.unEmail;
      out.innerHTML = view.html;
      window.__if_fb = state.groups.fb;
      window.__if_tw = state.groups.tw;
      window.__if_tt = state.groups.tt;
      window.__if_fl = state.groups.fl;
      window.__if_vk = state.groups.vk;
      window.__if_nameList = result.names.map((i) => i.v).join("\n");
      window.__if_loginList = result.logins.map((i) => i.v).join("\n");
      window.__if_names = result.names;
      window.__if_logins = result.logins;
    } catch (err) {
      out.innerHTML = '<div class="alert alert-danger" role="alert">' + icon("bi bi-x-circle me-2") + "Generation failed. Check inputs and try again.</div>";
      if (window.console && console.error) console.error("IdentityForge: generation failed", err && err.name);
    }
  }

  const ACTIONS = {
    "copy-names": () => copyText(state.names.map((i) => i.v).join("\n")),
    "copy-logins": () => copyText(state.logins.map((i) => i.v).join("\n")),
    "csv-names": () => downloadCsv(state.names, "names"),
    "csv-logins": () => downloadCsv(state.logins, "logins"),
    markdown: () => downloadMd(state.names, state.logins, val("notes")),
    "json-names": () => downloadJson("names"),
    "json-logins": () => downloadJson("logins"),
    live: () => runLiveDiscovery(),
    "open-group": (el) => openGroup(state.groups[el.getAttribute("data-group")]),
    "load-unlogin": () => { const t = document.getElementById("unlogin"); if (t) t.innerHTML = state.unLogin; },
    "load-unemail": () => { const t = document.getElementById("unemail"); if (t) t.innerHTML = state.unEmail; },
  };

  function onResultClick(ev) {
    const el = ev.target.closest("[data-action]");
    if (!el || !ev.currentTarget.contains(el)) return;
    const fn = Object.prototype.hasOwnProperty.call(ACTIONS, el.getAttribute("data-action")) ? ACTIONS[el.getAttribute("data-action")] : null;
    if (!fn) return;
    ev.preventDefault();
    fn(el);
  }

  function onResultImgError(ev) {
    const img = ev.target;
    if (img && img.tagName === "IMG" && img.getAttribute("data-fallback") === "github") nogh(img);
  }

  function domdefault() {
    C.DEFAULT_DOMAINS.forEach((d, i) => { const el = document.getElementById("dom" + (i + 1)); if (el) el.value = d; });
  }

  function initFromUrl() {
    try {
      const p = new URLSearchParams(window.location.search);
      if (p.has("f")) document.getElementById("first").value = sanitizeName(p.get("f") || "");
      if (p.has("m")) document.getElementById("middle").value = sanitizeName(p.get("m") || "");
      if (p.has("l")) document.getElementById("last").value = sanitizeName(p.get("l") || "");
      if (p.has("n")) document.getElementById("num").value = sanitizeNum(p.get("n") || "");
    } catch (e) {}
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-bs-theme", theme);
    const btn = document.getElementById("themeBtn");
    if (btn) {
      btn.innerHTML = theme === "dark" ? icon("bi bi-sun") : icon("bi bi-moon-stars");
      btn.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
      btn.setAttribute("title", btn.getAttribute("aria-label"));
    }
  }

  function toggleTheme() {
    const next = (document.documentElement.getAttribute("data-bs-theme") || "light") === "light" ? "dark" : "light";
    applyTheme(next);
    try { localStorage.setItem("if-theme", next); } catch (e) {}
  }

  function loadTheme() {
    let saved = null;
    try { saved = localStorage.getItem("if-theme"); } catch (e) {}
    if (saved !== "dark" && saved !== "light") {
      saved = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    applyTheme(saved);
  }

  document.addEventListener("DOMContentLoaded", function () {
    loadTheme();
    initFromUrl();
    const go = document.getElementById("goBtn");
    if (go) go.addEventListener("click", mashup);
    const def = document.getElementById("domDefaultBtn");
    if (def) def.addEventListener("click", domdefault);
    const thb = document.getElementById("themeBtn");
    if (thb) thb.addEventListener("click", toggleTheme);
    const out = document.getElementById("resultArea");
    if (out) {
      out.addEventListener("click", onResultClick);
      out.addEventListener("error", onResultImgError, true);
    }
    document.querySelectorAll("#first,#middle,#last,#num,#dom1,#dom2,#dom3,#dom4").forEach((el) => {
      el.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); mashup(); } });
    });
    const ver = document.getElementById("verBadge");
    if (ver) ver.textContent = "v" + VERSION;
  });

  window.openGroup = openGroup;
  window.downloadJson = downloadJson;
  window.downloadCsv = downloadCsv;
  window.downloadMd = downloadMd;
  window.copyText = copyText;
  window.nogh = nogh;
  window.runLiveDiscovery = runLiveDiscovery;
  Object.defineProperty(window, "unloginall", { get: () => state.unLogin });
  Object.defineProperty(window, "unemailall", { get: () => state.unEmail });
})();

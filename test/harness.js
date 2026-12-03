"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

function localScripts(html) {
  const out = [];
  const re = /<script\s+src="([^"]+)"[^>]*><\/script>/g;
  let m;
  while ((m = re.exec(html))) if (!/^https?:/.test(m[1])) out.push(m[1]);
  return out;
}

async function boot({ fetchImpl, url = "https://example.test/", beforeScripts } = {}) {
  const html = read("index.html");
  const dom = new JSDOM(html.replace(/<script\b[\s\S]*?<\/script>/g, ""), {
    url,
    runScripts: "dangerously",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  const downloads = [];
  w.URL.createObjectURL = (blob) => {
    downloads.push(blob);
    return "blob:test/" + downloads.length;
  };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {};
  w.fetch = fetchImpl || (() => new Promise(() => {}));
  w.AbortController = globalThis.AbortController;
  if (beforeScripts) beforeScripts(w);
  for (const src of localScripts(html)) w.eval(read(src));
  w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
  return { dom, w, doc: w.document, downloads, html };
}

function generate(env, { first = "John", middle = "", last = "Doe", num = "" } = {}) {
  const d = env.doc;
  d.getElementById("first").value = first;
  d.getElementById("middle").value = middle;
  d.getElementById("last").value = last;
  d.getElementById("num").value = num;
  d.getElementById("goBtn").click();
  return d.getElementById("resultArea");
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 4000) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("waitFor timed out");
    await tick(10);
  }
}

function blobText(env, blob) {
  return new Promise((res, rej) => {
    const r = new env.w.FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsText(blob);
  });
}

function jsonResponse(status, body) {
  return { status, ok: status >= 200 && status < 300, json: async () => body };
}

module.exports = { blobText, boot, generate, tick, waitFor, read, jsonResponse, ROOT };

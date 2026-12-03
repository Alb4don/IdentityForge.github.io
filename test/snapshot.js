"use strict";
const { boot, generate } = require("./harness");
async function collect() {
  const env = await boot();
  const out = generate(env, { first: "John", middle: "Quincy", last: "Doe", num: "1985" });
  const links = [...out.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
  const imgs = [...out.querySelectorAll("img[src]")].map((i) => i.getAttribute("src"));
  const rows = (id) => [...out.querySelectorAll("#" + id + " tbody tr")].map((r) => r.querySelector("td").textContent.replace(/^\d+\s+/, "").trim());
  const groups = ["__if_fb", "__if_tw", "__if_tt", "__if_fl", "__if_vk"].map((k) => env.w[k]);
  const un = env.w.unloginall + env.w.unemailall;
  const unImgs = [...un.matchAll(/src="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  return { links, imgs, names: rows("names-table"), logins: rows("logins-table"), groups, unImgs };
}
module.exports = { collect };
if (require.main === module) collect().then((s) => process.stdout.write(JSON.stringify(s, null, 1)));

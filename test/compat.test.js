"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { collect } = require("./snapshot");
const baseline = require("./fixtures/baseline-urls.json");

test("C01 generated URLs, images, patterns and pop-up groups match v2.2.0 output", async () => {
  const now = JSON.parse(JSON.stringify(await collect()));
  now.names = now.names.map((n) => n.replace(/^ALL \(.*\)$/, "ALL"));
  for (const k of Object.keys(baseline)) assert.deepEqual(now[k], baseline[k], k + " changed");
});

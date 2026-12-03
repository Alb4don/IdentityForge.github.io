"use strict";
const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  { ignores: ["node_modules/**", "md5.js"] },
  js.configs.recommended,
  {
    files: ["core.js", "live.js", "script.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "script", globals: { ...globals.browser, module: "readonly", require: "readonly" } },
    rules: { "no-empty": ["error", { allowEmptyCatch: true }], "no-unused-vars": ["error", { caughtErrors: "none" }], eqeqeq: ["error", "smart"], "no-implied-eval": "error", "no-new-func": "error" },
  },
  {
    files: ["test/**/*.js", "eslint.config.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "commonjs", globals: { ...globals.node, ...globals.browser } },
    rules: { "no-unused-vars": ["error", { caughtErrors: "none" }], "no-control-regex": "off" },
  },
];

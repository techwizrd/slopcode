// @ts-check

const test = require("node:test");
const assert = require("node:assert/strict");
const siteRules = require("../src/site-rules.js");

test("isSiteEnabled defaults to true for missing hostname", () => {
  assert.equal(siteRules.isSiteEnabled("", { "example.com": true }), true);
});

test("isSiteEnabled respects exact-host disabled list", () => {
  const disabled = { "example.com": true, "sub.example.com": true };

  assert.equal(siteRules.isSiteEnabled("example.com", disabled), false);
  assert.equal(siteRules.isSiteEnabled("sub.example.com", disabled), false);
  assert.equal(siteRules.isSiteEnabled("another.example.com", disabled), false);
  assert.equal(siteRules.isSiteEnabled("another-site.test", disabled), true);
});

test("normalizeDisabledSites keeps only truthy entries", () => {
  const normalized = siteRules.normalizeDisabledSites({
    "on.com": true,
    "UPPER.COM": true,
    "off.com": false,
    "one.com": 1,
    "zero.com": 0
  });

  assert.deepEqual(normalized, {
    "on.com": true,
    "upper.com": true,
    "one.com": true
  });
});

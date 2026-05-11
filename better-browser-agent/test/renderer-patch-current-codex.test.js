"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

process.env.BETTER_BROWSER_TEST = "1";

const {
  __test: {
    patchAppShell,
    patchReviewRuntimeBridge,
  },
} = require("../index");

test("review runtime bridge patch supports current browser plus-menu minifier variant", () => {
  const source = [
    "let A=k,M;t[5]!==c||t[6]!==s?(M=c&&!s.some(Tr),t[5]=c,t[6]=s,t[7]=M):M=t[7];",
    "function Tr(e){return e.tabId===d.BROWSER}",
    "function find(){if(!n||e!==d.BROWSER)return!1;}",
    "let p=i?.tabId!==d.BROWSER||!a||o;",
  ].join("");

  const patched = patchReviewRuntimeBridge(source);

  assert.ok(patched.includes("M=c&&s.filter(Tr).length<25"));
  assert.ok(
    patched.includes(
      'function Tr(e){return e.tabId===d.BROWSER||typeof e.tabId==="string"&&e.tabId.startsWith(d.BROWSER+":")}',
    ),
  );
  assert.ok(
    patched.includes(
      'if(!n||!(e===d.BROWSER||typeof e==="string"&&e.startsWith(d.BROWSER+":")))return!1;',
    ),
  );
});

test("app shell patch supports current close-active-tab minifier variant", () => {
  const source = [
    "function an(){",
    "let m=s?.tabId===l.BROWSER?u:null;",
    "s?.tabId===l.BROWSER&&j.closeTab(n,s.tabId)",
    "}",
  ].join("");

  const patched = patchAppShell(source);

  assert.ok(
    patched.includes(
      'm=(s?.tabId===l.BROWSER||typeof s?.tabId==="string"&&s.tabId.startsWith(l.BROWSER+":"))?u:null',
    ),
  );
  assert.ok(
    patched.includes(
      '(s?.tabId===l.BROWSER||typeof s?.tabId==="string"&&s.tabId.startsWith(l.BROWSER+":"))&&j.closeTab(n,s.tabId)',
    ),
  );
});

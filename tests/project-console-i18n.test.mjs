import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LOCALE, DICTS, detectLocale, localeFromLanguages, localeFromTag, parseAppleLanguages, t, tn,
} from "../mods/project-console/i18n.js";
import {
  eventMeta, groupInbox, kindMeta, memberMeta, recordLabel, shortMachine, statusText, verdictText,
} from "../mods/project-console/console-core.js";

const CJK = /[\u3400-\u9fff]/;
const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

test("locale follows the first preferred system language; failure falls back to English", () => {
  assert.equal(localeFromTag("en-US"), "en");
  assert.equal(localeFromTag("zh-Hans-US"), "zh");
  assert.equal(localeFromTag("zh-Hant"), "zh");
  assert.equal(localeFromTag(""), null);
  assert.equal(localeFromLanguages(["en-US", "zh-Hans-US"]), "en");
  assert.equal(localeFromLanguages(["zh-Hans-US", "en-US"]), "zh");
  assert.equal(localeFromLanguages(["fr-FR", "zh-Hans-US"]), "en");
  assert.equal(localeFromLanguages([]), "en");
  assert.equal(localeFromLanguages(null), "en");
  assert.equal(parseAppleLanguages('(\n    "en-US",\n    "zh-Hans-US"\n)'), "en");
  assert.equal(parseAppleLanguages('(\n    "zh-Hans-US",\n    "en-US"\n)'), "zh");
  assert.equal(parseAppleLanguages(""), "en");
  assert.equal(parseAppleLanguages("not a language list"), "en");
  assert.equal(parseAppleLanguages("(\n    \"fr-FR\",\n    \"zh-Hans-US\"\n)"), "en");
  const detected = detectLocale();
  assert.ok(detected === "en" || detected === "zh" || detected === null);
  assert.equal(DEFAULT_LOCALE, "en");
});

test("zh and en dictionaries have the same keys, placeholders and no Chinese in English", () => {
  const zh = Object.keys(DICTS.zh).sort(), en = Object.keys(DICTS.en).sort();
  assert.deepEqual(zh, en);
  for (const key of zh) {
    assert.ok(String(DICTS.zh[key]).trim(), `zh ${key} is empty`);
    assert.ok(String(DICTS.en[key]).trim(), `en ${key} is empty`);
    assert.equal(vars(DICTS.en[key]), vars(DICTS.zh[key]), `placeholders differ for ${key}`);
    assert.equal(CJK.test(DICTS.en[key]), false, `English ${key} contains Chinese: ${DICTS.en[key]}`);
  }
  assert.equal(t("en", "nav.projects"), "Projects");
  assert.equal(t("zh", "nav.projects"), "项目");
  assert.equal(t("en", "missing.key"), "missing.key");
  assert.equal(tn("en", 1, "v2.pool.ledeOne", "v2.pool.ledeMany", { n: 1 }), "1 unassigned live agent.");
  assert.equal(tn("en", 3, "v2.pool.ledeOne", "v2.pool.ledeMany", { n: 3 }), "3 unassigned live agents.");
  assert.equal(tn("zh", 1, "v2.pool.ledeOne", "v2.pool.ledeMany", { n: 1 }), "1 个未归属的在线 Agent。");
  assert.equal(t("en", "overview.calm"), "All quiet.");
  assert.equal(t("zh", "overview.calm"), "一切安静。");
  assert.equal(t("en", "v2.hub.countEnd"), ".");
  assert.equal(t("zh", "v2.hub.countEnd"), "。");
  assert.equal(t("en", "compose.review"), "Review");
  assert.equal(t("zh", "compose.review"), "检查并发送");
  assert.equal(/→/.test(t("en", "compose.review") + t("zh", "compose.review")), false, "primary buttons have no trailing arrow");
  assert.equal(/—/.test(t("en", "overview.calm") + t("zh", "overview.calm")), false, "no decorative em dash");
});

test("no decorative punctuation baked into localized strings", () => {
  for (const locale of ["en", "zh"]) {
    for (const [key, value] of Object.entries(DICTS[locale])) {
      assert.equal(String(value).includes("·"), false, `baked · separator in ${locale} ${key}`);
      assert.equal(String(value).includes("—"), false, `decorative em dash in ${locale} ${key}`);
    }
  }
});

test("no all-uppercase labels (no fake small caps)", () => {
  for (const locale of ["en", "zh"]) {
    for (const [key, value] of Object.entries(DICTS[locale])) {
      const chars = String(value).replace(/[^A-Za-z]/g, "");
      if (!chars) continue;
      assert.notEqual(String(value), String(value).toUpperCase(), `all-uppercase label ${locale} ${key}: ${value}`);
    }
  }
});

test("console-core labels are fully localizable for English", () => {
  assert.equal(kindMeta("decision", "en").label, "Decide");
  assert.equal(kindMeta("accept", "en").label, "Confirm");
  assert.equal(kindMeta("deviation", "en").label, "Off plan");
  assert.equal(kindMeta("overdue", "en").label, "No reply");
  assert.equal(kindMeta("handoff_blocked", "en").label, "Handoff stuck");
  assert.equal(kindMeta("exception", "en").label, "Problem");
  assert.deepEqual(groupInbox([{ kind: "decision" }, { kind: "exception" }], "en").map((g) => g.label), ["Needs your call", "Worth a look"]);
  assert.equal(recordLabel("decision", "en"), "Save decision");
  assert.equal(recordLabel("accept", "en"), "Save confirmation");
  assert.equal(recordLabel("deviation", "en"), "Save resolution");
  assert.equal(statusText("working", "en"), "Working");
  assert.equal(statusText("blocked", "en"), "Stuck");
  assert.equal(shortMachine("Mission Control", "en"), "local");
  assert.equal(shortMachine("Mission Control", "zh"), "本机");
  assert.equal(memberMeta({ agent: "claude-code", machine: "Mission Control", space: "Workspace", tab: "项目" }, "en"),
    "claude-code · local · Workspace / 项目");
  assert.deepEqual(eventMeta({ type: "brief", summary: "small sample" }, "en"), { label: "Task", tone: "accent", text: "small sample" });
  assert.deepEqual(eventMeta({ type: "report", summary: "done" }, "en"), { label: "Reply", tone: "working", text: "done" });
  assert.deepEqual(eventMeta({ type: "decision.resolve", choice: "A", note: "try A" }, "en"),
    { label: "Decided", tone: "done", text: "Chose A · try A" });
  assert.deepEqual(eventMeta({ type: "receipt", status: "acked", note: "Received" }, "en"),
    { label: "Confirmed", tone: "done", text: "Received" });
  assert.deepEqual(eventMeta({ type: "receipt", status: "blocked", note: "no data" }, "en"),
    { label: "Confirmed", tone: "blocked", text: "Stuck · no data" });
  assert.deepEqual(eventMeta({ type: "handoff", from: "A", to: "B", summary: "ok" }, "en"),
    { label: "Handoff", tone: "accent", text: "A → B · ok" });
  assert.deepEqual(eventMeta({ type: "decision", kind: "decision", summary: "pick one" }, "en"),
    { label: "Decide", tone: "blocked", text: "pick one" });
  assert.equal(verdictText({ kind: "decision", project: "Demo", id: "D-1", summary: "Pick" }, "A", "first pass", "en"),
    "Decide · Demo · D-1\nPick\nDecision: A\nNote: first pass");
  // The default stays Chinese so older callers/tests keep their wording.
  assert.equal(kindMeta("decision").label, "等你决定");
  assert.equal(kindMeta("decision", "en").tone, "blocked");
});

import { record, apply } from "./index.js";
import { isPeak } from "./lib/pricing.js";
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.DSH_HOME = mkdtempSync(join(tmpdir(), "stack-test-"));
try {
  const t = (h) => Date.parse("2026-12-21T" + h + ":00+08:00");
  for (const [h, expect] of Object.entries({
    "08:59": false,
    "09:00": true,
    "12:00": false,
    "14:00": true,
    "18:00": false,
  }))
    assert.equal(isPeak(t(h) / 1000), expect);
  for (const day of ["2026-12-20", "2027-02-08"])
    assert.equal(isPeak(Date.parse(day + "T10:00:00+08:00") / 1000), false);
  const sample = (time, n) => record("demo", "CNY", n, t(time));
  sample("08:00", 50);
  sample("08:58", 47);
  sample("09:01", 45);
  assert.deepEqual(sample("09:15", 44), {
    start: t("08:00"),
    valley: 5,
    peak: 1,
    unknown: 0,
  });
  assert.equal(sample("09:16", 100).peak, 1);
  sample("11:59", 99);
  assert.equal(sample("12:00", 98).peak, 3);
  assert.equal(sample("12:01", 97).valley, 6);
  sample("13:59", 96);
  assert.equal(sample("14:00", 95).valley, 8);
  assert.equal(sample("18:00", 94).peak, 4);
  assert.equal(record("demo", "CNY", 90, t("00:00") + 86400000).peak, 0);
  let handler;
  apply({
    effect: (f) => f(),
    webServer: { register: (r) => (handler = r.handler) },
    get: () => undefined,
    credentials: { resolve: async () => ({ value: "test-secret" }) },
  });
  global.fetch = async (url) =>
    Response.json(
      url.includes("deepseek.com")
        ? { balance_infos: [{ currency: "CNY", total_balance: "0" }] }
        : {
            Result: {
              AFPFiveHour: { Quota: "100", Used: "0" },
              AFPMonthly: { Used: 50, Quota: 200 },
            },
          },
    );
  await handler(
    { url: "/quota-stack/data?ds&ark", method: "GET" },
    {
      writeHead: (code) => assert.equal(code, 200),
      end: (s) => {
        assert(!s.includes("test-secret"));
        const r = JSON.parse(s);
        assert.equal(r.ds.total, 0);
        assert.deepEqual(
          r.ark.bars.map((b) => b?.percent),
          [0, undefined, 25],
        );
      },
    },
  );
  console.log("PASS");
} finally {
  rmSync(process.env.DSH_HOME, { recursive: true, force: true });
}

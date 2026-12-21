import { agentPlan } from "./lib/ark.js";
import { isPeak } from "./lib/pricing.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

export const name = "ds-balance-display";
export const inject = ["webServer", "credentials"];
let savedAk = "";
let savedSk = "";
const day = (t) => new Date(t + 28800000).toISOString().slice(0, 10);
export function record(key, currency, total, now = Date.now()) {
  const dir = join(process.env.DSH_HOME || join(homedir(), ".dsh"), name);
  const file = join(
    dir,
    createHash("sha256")
      .update(key + ":" + currency)
      .digest("hex") + ".json",
  );
  let log;
  try {
    log = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (!log || day(log.at) !== day(now)) {
    log = { start: now, peak: 0, valley: 0, unknown: 0 };
  } else if (log.last > total) {
    // Settle each balance decrease against the price tier of the preceding sample.
    log[isPeak(log.at / 1000) ? "peak" : "valley"] += log.last - total;
  }
  log.at = now;
  log.last = total;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file + ".tmp", JSON.stringify(log), { mode: 0o600 });
  renameSync(file + ".tmp", file);
  return {
    start: log.start,
    peak: log.peak,
    valley: log.valley,
    unknown: log.unknown,
  };
}
export function apply(ctx) {
  async function secret(ref) {
    if (ref === "ARK_QUOTA_ACCESS_KEY" && savedAk) return savedAk;
    if (ref === "ARK_QUOTA_SECRET_KEY" && savedSk) return savedSk;
    let v;
    try {
      v = (await ctx.credentials.resolve(ref))?.value;
    } catch {}
    return (v || process.env[ref] || "").trim();
  }
  async function deepseek() {
    const key = await secret("DEEPSEEK_API_KEY");
    if (!key) return { error: "未配置 DEEPSEEK_API_KEY" };
    const sampledAt = Date.now();
    const res = await fetch("https://api.deepseek.com/user/balance", {
      headers: { Authorization: "Bearer " + key },
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return { error: "余额查询失败 · HTTP " + res.status };
    const data = await res.json(),
      infos = data.balance_infos || [];
    const info = infos.find((x) => x.currency === "CNY") || infos[0];
    if (
      !info ||
      !String(info.total_balance ?? "").trim() ||
      !Number.isFinite(+info.total_balance)
    )
      throw Error();
    const total = +info.total_balance,
      currency = info.currency;
    try {
      return { total, currency, ...record(key, currency, total, sampledAt) };
    } catch {
      return { total, currency, error: "本地用量记录不可用" };
    }
  }
  async function ark() {
    const ak = await secret("ARK_QUOTA_ACCESS_KEY"),
      sk = await secret("ARK_QUOTA_SECRET_KEY");
    if (!ak || !sk) return { error: "缺少 AK/SK · 套餐 API Key 无法查余量" };
    const bars = await agentPlan(ak, sk);
    return bars.some(Boolean) ? { bars } : { error: "未返回个人套餐数据" };
  }
  function cached(query, error) {
    let task,
      at = 0;
    return () => {
      if (
        !task ||
        Date.now() - at >= 10000 ||
        Math.floor(at / 3600000) !== Math.floor(Date.now() / 3600000)
      ) {
        at = Date.now();
        task = (task || Promise.resolve())
          .then(query)
          .catch(() => ({ error }))
          .then((data) => ({ ...data, at: Date.now() }));
      }
      return task;
    };
  }
  const ds = cached(deepseek, "余额查询失败，请检查网络和密钥");
  const volcano = cached(ark, "查询失败，请检查个人套餐与查询权限");
  ctx.effect(
    () =>
      ctx.webServer.register({
          kind: "exact",
          path: "/quota-stack/credentials",
          async handler(req, res) {
            const send = (code, value) => {
              res.writeHead(code, {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store",
              });
              res.end(JSON.stringify(value));
            };
            if (
              ctx.get("connection")?.requestRejection?.({ headers: req.headers }) !==
              undefined
            )
              return send(403, {});
            if (req.method === "GET")
              return send(200, { configured: Boolean(savedAk && savedSk) });
            if (req.method !== "POST") return send(405, {});
            let body = "";
            for await (const chunk of req) body += chunk;
            try {
              const value = JSON.parse(body || "{}");
              savedAk = String(value.ak || "").trim();
              savedSk = String(value.sk || "").trim();
              return send(200, { ok: true });
            } catch {
              return send(400, { ok: false });
            }
          },
        }),
    "quota-stack: credentials",
  );
  ctx.effect(
    () =>
      ctx.webServer.register({
          kind: "exact",
          path: "/quota-stack/data",
          async handler(req, res) {
            const send = (code, value) => {
              res.writeHead(code, {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store",
              });
              res.end(JSON.stringify(value));
            };
            if (req.method !== "GET") return send(405, {});
            if (
              ctx
                .get("connection")
                ?.requestRejection?.({ headers: req.headers }) !== undefined
            )
              return send(403, {});
            const p = new URL(req.url, "http://localhost").searchParams;
            const [d, a] = await Promise.all([
              p.has("ds") ? ds() : null,
              p.has("ark") ? volcano() : null,
            ]);
            send(200, { ds: d, ark: a, peak: isPeak(Date.now() / 1000) });
          },
        }),
    "quota-stack: snapshot",
  );
}

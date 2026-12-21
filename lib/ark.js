import { createHash, createHmac } from "node:crypto";
const TIMEOUT_MS = 12_000;

/** V4 签名：与火山官方 SDK 的 Authorization 逐字节一致。`date` 仅用于测试注入。 */
function signRequest({
  accessKeyId,
  secretAccessKey,
  host,
  region,
  service,
  action,
  version,
  body = "{}",
  date = new Date(),
}) {
  const xDate = date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  const shortDate = xDate.slice(0, 8);
  const query = `Action=${action}&Version=${version}`;
  const payloadHash = createHash("sha256").update(body).digest("hex");
  const signedHeaders = "host;x-content-sha256;x-date";
  const canonicalHeaders = `host:${host}\nx-content-sha256:${payloadHash}\nx-date:${xDate}\n`;
  const canonicalRequest = [
    "POST",
    "/",
    query,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${shortDate}/${region}/${service}/request`;
  const stringToSign = [
    "HMAC-SHA256",
    xDate,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const hmac = (key, value) => createHmac("sha256", key).update(value).digest();
  const signingKey = hmac(
    hmac(hmac(hmac(secretAccessKey, shortDate), region), service),
    "request",
  );
  const signature = createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");
  return {
    url: `https://${host}/?${query}`,
    headers: {
      "Content-Type": "application/json",
      Host: host,
      "X-Date": xDate,
      "X-Content-Sha256": payloadHash,
      Authorization: `HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

const num = (value) => {
  const parsed =
    typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : null;
};

function toBar({ label, used, total, percent, resetAt }) {
  const u = num(used);
  const t = num(total);
  let p = num(percent);
  if (p === null && u !== null && t !== null && t > 0) p = (u / t) * 100;
  if (p !== null) p = Math.max(0, Math.min(100, p));
  return {
    label,
    used: u,
    total: t,
    percent: p === null ? null : Math.round(p * 10) / 10,
    resetAt: typeof resetAt === "number" && resetAt > 0 ? resetAt : null,
  };
}

async function callOpenApi({
  accessKeyId,
  secretAccessKey,
  host,
  region,
  service,
  action,
  version,
  body: payload = {},
}) {
  const body = JSON.stringify(payload ?? {});
  const signed = signRequest({
    accessKeyId,
    secretAccessKey,
    host,
    region,
    service,
    action,
    version,
    body,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await fetch(signed.url, {
      redirect: "error",
      method: "POST",
      headers: signed.headers,
      body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  const text = await response.text();
  let json;
  try {
    json = text === "" ? {} : JSON.parse(text);
  } catch {
    throw new Error(
      `返回不是 JSON（HTTP ${response.status}）：${text.slice(0, 200)}`,
    );
  }
  const meta = json?.ResponseMetadata;
  if (meta?.Error)
    throw new Error(
      `${meta.Error.Code ?? "OpenApiError"}: ${meta.Error.Message ?? "请求失败"}`,
    );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return json?.Result ?? json;
}

function readAfpUsage(result) {
  const buckets = [
    ["AFPFiveHour", "近 5 小时用量"],
    ["AFPWeekly", "近一周用量"],
    ["AFPMonthly", "近一月用量"],
  ];
  const bars = [];
  for (const [key, label] of buckets) {
    const bucket = result?.[key];
    if (!bucket) {
      bars.push(null);
      continue;
    }
    const used = num(bucket.Used);
    const total = num(bucket.Quota) ?? num(bucket.Total);
    const percent = total > 0 && used !== null ? null : num(bucket.Percent);
    if (used === null && total === null && percent === null) {
      bars.push(null);
      continue;
    }
    let reset = num(bucket.ResetTime) ?? num(bucket.ResetTimestamp);
    if (reset !== null && reset < 1e12) reset *= 1000;
    bars.push(toBar({ label, used, total, percent, resetAt: reset }));
  }
  const rawTier = [result?.PlanType, result?.Tier].find(
    (value) => typeof value === "string" && value.trim() !== "",
  );
  const tier = rawTier
    ? rawTier.trim().replace(/^./, (c) => c.toUpperCase())
    : null;
  return { bars, tier };
}
export async function agentPlan(accessKeyId, secretAccessKey) {
  const result = await callOpenApi({
    accessKeyId,
    secretAccessKey,
    host: "ark.cn-beijing.volcengineapi.com",
    region: "cn-beijing",
    service: "ark",
    action: "GetAFPUsage",
    version: "2024-01-01",
  });
  return readAfpUsage(result).bars;
}

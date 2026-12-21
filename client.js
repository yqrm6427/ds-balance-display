window.__ModuleLoader__.load({
  id: "ds-balance-display",
  factory(require) {
    const R = require("react"),
      h = R.createElement,
      { useState, useEffect, useRef } = R;
    let portal;
    try {
      portal = require("react-dom").createPortal;
    } catch {}
    /**
     * Peak/valley calendar and the official CNY price table.
     *
     * Shared by the tracker (which prices each settled turn) and the snapshot
     * (which shows the current window), so both always agree on what "peak" means.
     */

    /** Ledger amounts are stored as plain CNY numbers; the legacy ledger uses 1e-8 units. */
    const LEGACY_UNIT = 1e8;

    /** Peak windows in Beijing local hours: [startHour, endHour). */
    const PEAK_HOURS = [
      [9, 12],
      [14, 18],
    ];

    /**
     * Weekend valley pricing was introduced on Beijing 2026-08-23 00:00; earlier
     * buckets in a legacy ledger were charged by the old all-week rule.
     */
    const WEEKEND_VALLEY_FROM_SEC = Math.floor(
      Date.UTC(2026, 7, 22, 16, 0, 0) / 1000,
    );

    /** Statutory holidays are valley-priced all day since Beijing 2026-09-19 00:00. */
    const HOLIDAY_VALLEY_FROM_SEC = Math.floor(
      Date.UTC(2026, 8, 18, 16, 0, 0) / 1000,
    );

    /**
     * Days that are holidays for billing (only days off need listing: make-up
     * working weekends are already valley under the weekend rule).
     * Includes the 2027 holiday calendar.
     */
    const HOLIDAY_VALLEY = {
      "2026-01-01": 1,
      "2026-01-02": 1,
      "2026-01-03": 1,
      "2026-02-15": 1,
      "2026-02-16": 1,
      "2026-02-17": 1,
      "2026-02-18": 1,
      "2026-02-19": 1,
      "2026-02-20": 1,
      "2026-02-21": 1,
      "2026-02-22": 1,
      "2026-02-23": 1,
      "2026-04-04": 1,
      "2026-04-05": 1,
      "2026-04-06": 1,
      "2026-05-01": 1,
      "2026-05-02": 1,
      "2026-05-03": 1,
      "2026-05-04": 1,
      "2026-05-05": 1,
      "2026-06-19": 1,
      "2026-06-20": 1,
      "2026-06-21": 1,
      "2026-09-25": 1,
      "2026-09-26": 1,
      "2026-09-27": 1,
      "2026-10-01": 1,
      "2026-10-02": 1,
      "2026-10-03": 1,
      "2026-10-04": 1,
      "2026-10-05": 1,
      "2026-10-06": 1,
      "2026-10-07": 1,
    };

    /** Beijing local hour/weekday/date for an epoch-second instant, read through UTC. */
    function beijingParts(sec) {
      const bj = new Date(sec * 1000 + 8 * 3600 * 1000);
      return {
        hour: bj.getUTCHours(),
        dow: bj.getUTCDay(),
        day: bj.toISOString().slice(0, 10),
      };
    }

    /**
     * True when the instant is billed at peak price.
     *
     * @param sec - epoch seconds.
     */
    function isPeak(sec) {
      if (!Number.isFinite(sec)) return false;
      const { hour, dow, day } = beijingParts(sec);
      if (sec >= WEEKEND_VALLEY_FROM_SEC && (dow === 0 || dow === 6))
        return false;
      if (sec >= HOLIDAY_VALLEY_FROM_SEC && HOLIDAY_VALLEY[day] === 1)
        return false;
      return PEAK_HOURS.some(([start, end]) => hour >= start && hour < end);
    }

    for (const [m, first, last] of [
      [1, 1, 3],
      [2, 5, 13],
      [4, 3, 5],
      [5, 1, 5],
      [6, 9, 9],
      [9, 15, 15],
      [10, 1, 7],
    ]) {
      for (let d = first; d <= last; d++)
        HOLIDAY_VALLEY[
          new Date(Date.UTC(2027, m - 1, d)).toISOString().slice(0, 10)
        ] = 1;
    }

    const storage = "quota-stack.v1";
    const css = `
.qs1{position:fixed;right:18px;bottom:22px;z-index:10010;width:min(330px,calc(100vw - 36px));max-height:calc(100dvh - 44px);overflow:auto;pointer-events:auto;background:#f5f7fb;color:#1d2a43;border:1px solid #d9e0ec;border-radius:20px;box-shadow:0 12px 40px #11284922;font:13px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums;text-align:left;padding:12px;box-sizing:border-box;color-scheme:light}
.qs1 *{box-sizing:border-box}
.qs1 button,.qs1 select,.qs1 input{font:inherit;color:inherit;cursor:pointer;pointer-events:auto}
.qs1 button{padding:5px 8px;background:transparent;border:none;border-radius:9px;line-height:1.4}
.qs1 button:hover{background:#dfe6f4}
.qs1 .line,.qs1 label{display:flex;align-items:center;justify-content:space-between;gap:6px}
.qs1 section{background:white;border:1px solid #e6ebf4;border-radius:14px;margin:9px 0;padding:12px 14px}
.qs1 b{font-weight:650;font-size:14px}
.qs1 .title{font-weight:700;font-size:15px;display:flex;align-items:center;gap:7px}
.qs1 .title:before{content:'';width:5px;height:15px;background:var(--accent);border-radius:4px}
.qs1 small{font-size:11px;color:#64748b}
.qs1 .badge{background:#e4f7f1;color:#116b58;padding:2px 8px;border-radius:20px;font-size:11px;font-weight:600}
.qs1 .hot{color:#ab4315;background:#fff0de}
.qs1 .alert{color:#be3b29}
.qs1 .meter{height:5px;background:#edf1f6;border-radius:9px;margin-top:5px;overflow:hidden}
.qs1 .fill{height:100%;border-radius:9px;background:var(--accent)}
.qs1 .item{margin-top:11px}
.qs1 .amount{font-size:24px;font-weight:700;letter-spacing:-.6px}
.qs1 label{padding:8px 0}
.qs1 input[type=number],.qs1 select{width:92px;padding:4px;border:1px solid #ccd6e6;border-radius:6px;background:white}
.qs1 input[type=checkbox]{width:16px;height:16px;accent-color:#3367dd}
.qs1 .band{border-block:1px solid #8699ad33;margin:10px 0;padding:10px 0}
.qs1 .split{display:flex;height:7px;margin:8px 0}
.qs1 .blue,.qs1 .orange{font-size:12px;font-weight:600;overflow-wrap:anywhere}
.qs1 .blue{color:#225fca}.qs1 .orange{color:#b64d0b}.qs1 .hours{font-size:12px}
@media(prefers-color-scheme:dark){.qs1 .blue{color:#85baff}.qs1 .orange{color:#ffae61}}
.qs1 .tip{display:block;margin-top:9px}.qs1 .reset{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qs1 .save{background:#2458c4;color:white;width:100%;padding:9px;margin-top:8px}
.qs1 .save:hover{background:#174398}
@media(prefers-color-scheme:dark){.qs1{background:#182131;color:#eef4ff;border-color:#36465c;color-scheme:dark}.qs1 section,.qs1 select,.qs1 input[type=number]{background:#202e43;border-color:#3c4e65}.qs1 small{color:#b2c2d7}.qs1 .meter,.qs1 button:hover{background:#38475f}.qs1 .alert{color:#ff9a89}}

.qs1.small{width:76px;height:76px;padding:0;border:none;background:transparent;overflow:visible;border-radius:50%;box-shadow:0 5px 18px #15263726}
.qs1.small,.qs1 button.orb{corner-shape:round!important;border-radius:50%!important;clip-path:circle(50%)}
.qs1 button.orb{position:relative;display:flex;align-items:center;justify-content:center;flex-direction:column;width:76px;height:76px;border:3px solid #ffffffdc;border-radius:50%;background:radial-gradient(circle at 35% 20%,#ffffff30,transparent 60%),var(--tone);color:white;gap:2px;padding:0;box-shadow:inset 0 -6px 14px #0b27491f}
.qs1 button.orb:hover{filter:brightness(1.07)}
.qs1 .orb span{font-weight:600;font-size:11px;line-height:15px}
.qs1 .orb b{line-height:19px;letter-spacing:-.25px;font-size:16px}
.qs1 .columns{display:grid;grid-template-columns:1fr 2fr 1fr;align-items:center;text-align:center;min-height:24px;line-height:20px}
.qs1 .columns>*{font-size:12px;overflow-wrap:anywhere;text-align:center}
.qs1 .columns b{font-size:13px}
.qs1 .columns .alert{color:#cc5906}
.qs1 .count{font-weight:650;letter-spacing:.1px}
.qs1 .blue{color:#087757}
.qs1 .remaining{display:flex;align-items:center;justify-content:space-between;gap:4px}
.qs1 button:disabled{opacity:.45;cursor:default}
.qs1 .nav{display:flex;gap:1px}
.qs1 .nav button{padding:5px 6px}
.qs1 .item .meter{margin-top:6px}
.qs1 .clock{display:flex;align-items:center;gap:7px}
@media(prefers-color-scheme:dark){.qs1 .blue{color:#5adeb5}.qs1 .columns .alert{color:#ffac67}}
`;
    const el = (tag, cls, ...children) =>
      h(tag, { className: cls }, ...children);
    const line = (...kids) => el("div", "line", ...kids);
    const note = (t) => el("small", "tip", t);
    const btn = (t, onClick, title) =>
      h("button", { type: "button", onClick, title }, t);
    const fmt = (n) =>
      !Number.isFinite(n)
        ? "—"
        : n.toLocaleString("zh-CN", { maximumFractionDigits: 4 });
    const remain = (ms) => {
      const sec = Math.max(0, Math.ceil(ms / 1000));
      const d = Math.floor(sec / 86400),
        h = Math.floor((sec % 86400) / 3600),
        m = Math.floor((sec % 3600) / 60),
        s = sec % 60;
      if (d > 0)
        return `${d}天${h}小时${String(m).padStart(2, "0")}分${String(s).padStart(2, "0")}秒`;
      if (h > 0)
        return `${h}小时${String(m).padStart(2, "0")}分${String(s).padStart(2, "0")}秒`;
      return `${m}分${String(s).padStart(2, "0")}秒`;
    };
    const date = (t) =>
      new Date(t).toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    const init = () => {
      try {
        return JSON.parse(localStorage.getItem(storage)) || {};
      } catch {
        return {};
      }
    };
    function SettingsForm({ opt, save }) {
      const [editingCredentials, setEditingCredentials] = useState(
        !(opt.ak && opt.sk),
      );
      return h(
        "form",
        {
          onSubmit: async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ak = editingCredentials
              ? String(f.get("ak") || "").trim()
              : opt.ak || "";
            const sk = editingCredentials
              ? String(f.get("sk") || "").trim()
              : opt.sk || "";
            if (editingCredentials) {
              try {
                await fetch("/quota-stack/credentials", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ ak, sk }),
                });
              } catch {}
            }
            save({
              ak,
              sk,
              interval: +f.get("interval"),
              threshold: +f.get("threshold"),
              low: +f.get("low"),
              position: f.get("position"),
              ballQuota: f.get("ballQuota"),
              ballValue: f.get("ballValue"),
            });
          },
        },
        h(
          "section",
          null,
          h(
            "div",
            { className: "line" },
            h("b", null, "AK/SK设置"),
            h(
              "button",
              {
                type: "button",
                onClick: () => setEditingCredentials(!editingCredentials),
              },
              editingCredentials ? "取消" : "修改",
            ),
          ),
          editingCredentials
            ? h(
                R.Fragment,
                null,
                h("label", null, "Access Key ID", h("input", { name: "ak", type: "text", autoComplete: "off", placeholder: "AK", defaultValue: opt.ak || "" })),
                h("label", null, "Secret Access Key", h("input", { name: "sk", type: "password", autoComplete: "new-password", placeholder: "SK", defaultValue: opt.sk || "" })),
              )
            : h("small", { className: "tip" }, "AK/SK 已保存到本机"),
          h(
            "label",
            null,
            "自动刷新",
            h(
              "select",
              { name: "interval", defaultValue: opt.interval },
              ...[0, 15, 30, 60, 120, 300, 600].map((v) =>
                h("option", { key: v, value: v }, v ? v + " 秒" : "手动"),
              ),
            ),
          ),
          h(
            "label",
            null,
            "火山预警 · 已用 %",
            h(
              "span",
              { className: "remaining" },
              h("input", { name: "threshold", type: "number", min: 1, max: 100, required: true, defaultValue: opt.threshold }),
              h("b", null, "%"),
            ),
          ),
          h(
            "label",
            null,
            "DeepSeek余额预警",
            h(
              "span",
              { className: "remaining" },
              h("input", { name: "low", type: "number", min: 0, max: 1000000, step: 0.01, required: true, defaultValue: opt.low }),
              h("b", null, "¥"),
            ),
          ),
          h(
            "label",
            null,
            "球是否固定",
            h(
              "select",
              { name: "position", defaultValue: opt.position },
              h("option", { value: "left" }, "左下角"),
              h("option", { value: "right" }, "右下角"),
              h("option", { value: "free" }, "随意移动"),
            ),
          ),
          h(
            "label",
            null,
            "圆球显示火山限额",
            h(
              "select",
              { name: "ballQuota", defaultValue: opt.ballQuota },
              h("option", { value: "5h" }, "5小时"),
              h("option", { value: "7d" }, "7天"),
              h("option", { value: "month" }, "月"),
            ),
          ),
          h(
            "label",
            null,
            "圆球显示 DeepSeek",
            h(
              "select",
              { name: "ballValue", defaultValue: opt.ballValue },
              h("option", { value: "balance" }, "剩余额度"),
              h("option", { value: "today" }, "今天已用额度"),
            ),
          ),
          h("button", { className: "save", type: "submit" }, "保存设置"),
        ),
      );
    }
    function panel() {
      const [opt, set] = useState(() => ({
        ds: true,
        ark: true,
        interval: 60,
        threshold: 90,
        low: 5,
        position: "right",
        ballQuota: "5h",
        ballValue: "balance",
        ak: "",
        sk: "",
        ...init(),
      }));
      const [data, put] = useState({}),
        [busy, spin] = useState(true),
        [version, refresh] = useState(0);
      const [edit, toggle] = useState(false),
        [small, fold] = useState(true);
      const drag = useRef(null);
      const dragged = useRef(false);
      const beginDrag = (event, surface) => {
        if (opt.position !== "free" || event.button !== 0) return;
        if (event.target?.closest?.("button,input,select,textarea")) return;
        const rect = surface.getBoundingClientRect();
        drag.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          left: rect.left,
          top: rect.top,
          moved: false,
        };
        surface.setPointerCapture?.(event.pointerId);
      };
      const onSurfacePointerDown = (event) => beginDrag(event, event.currentTarget);
      const onOrbPointerDown = (event) =>
        beginDrag(event, event.currentTarget.parentElement);
      const onPointerMove = (event) => {
        if (!drag.current || drag.current.id !== event.pointerId) return;
        if (
          Math.abs(event.clientX - drag.current.x) +
            Math.abs(event.clientY - drag.current.y) >
          4
        ) {
          drag.current.moved = true;
          dragged.current = true;
        }
        const left = Math.max(
          4,
          Math.min(
            window.innerWidth - 82,
            drag.current.left + event.clientX - drag.current.x,
          ),
        );
        const top = Math.max(
          4,
          Math.min(
            window.innerHeight - 82,
            drag.current.top + event.clientY - drag.current.y,
          ),
        );
        persist({ freePos: { left, top } });
      };
      const onPointerUp = () => {
        if (drag.current?.moved) dragged.current = true;
        drag.current = null;
      };
      const source = opt.source === "ark" ? "ark" : "ds";
      function persist(values) {
        const next = { ...opt, ...values };
        try {
          localStorage.setItem(storage, JSON.stringify(next));
        } catch {}
        set(next);
      }
      useEffect(() => {
        if (!opt.ak && !opt.sk) return;
        fetch("/quota-stack/credentials", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ak: opt.ak || "", sk: opt.sk || "" }),
        }).catch(() => {});
      }, [opt.ak, opt.sk]);
      useEffect(() => {
        if (opt.position !== "free") return;
        const resetToRight = () => persist({ position: "right", freePos: null });
        window.addEventListener("resize", resetToRight);
        return () => window.removeEventListener("resize", resetToRight);
      }, [opt.position]);
      useEffect(() => {
        let stop = false,
          timer,
          controller;
        async function load() {
          spin(true);
          controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 18000);
          try {
            const url = "/quota-stack/data?" + "ds=1&ark=1";
            const res = await fetch(url, {
              signal: controller.signal,
              cache: "no-store",
            });
            if (!res.ok) throw Error();
            const val = await res.json();
            if (!stop) put(val);
          } catch {
            if (!stop) put({ error: "连接失败，请刷新" });
          } finally {
            clearTimeout(timeout);
            if (!stop) {
              spin(false);
              if (opt.interval) timer = setTimeout(load, opt.interval * 1000);
            }
          }
        }
        load();
        return () => {
          stop = true;
          clearTimeout(timer);
          controller?.abort();
        };
      }, [opt.ds, opt.ark, opt.interval, version]);
      const [now, tick] = useState(Date.now);
      useEffect(() => {
        let timer,
          hour = Math.floor(Date.now() / 3600000);
        function clock() {
          clearTimeout(timer);
          const n = Date.now(),
            current = Math.floor(n / 3600000);
          tick(n);
          if (hour !== current && opt.ds) refresh((v) => v + 1);
          hour = current;
          timer = setTimeout(clock, 1000 - (n % 1000) + 5);
        }
        clock();
        document.addEventListener("visibilitychange", clock);
        return () => {
          clearTimeout(timer);
          document.removeEventListener("visibilitychange", clock);
        };
      }, [opt.ds]);
      const hour = Math.floor(now / 3600000);
      const next = R.useMemo(() => {
        for (let n = hour + 1; n <= hour + 24 * 31; n++) {
          if (isPeak(n * 3600) !== isPeak(hour * 3600)) return n * 3600000;
        }
      }, [hour]);
      const seconds = Math.ceil((next - now) / 1000);
      const countdown =
        Math.floor(seconds / 3600) +
        "小时" +
        String(Math.floor(seconds / 60) % 60).padStart(2, "0") +
        "分" +
        String(seconds % 60).padStart(2, "0") +
        "秒";
      const peak = isPeak(now / 1000);
      const d = data.ds,
        a = data.ark;
      const money = (v) =>
        v == null
          ? "—"
          : (d.currency === "CNY" ? "¥" : d.currency + " ") + fmt(v);
      const low = d?.total != null && d.total <= opt.low;

      const active =
        d?.start &&
        beijingParts(now / 1000).day === beijingParts(d.start / 1000).day;
      const spent = active ? d.peak + d.valley + (d.unknown ?? 0) : null;
      const ds = h(
        "section",
        { style: { "--accent": "#4577ed" } },
        line(
          el("span", "title", "DeepSeek"),
          el(
            "span",
            "badge" + (peak ? " hot" : ""),
            peak ? "高峰时段" : "空闲时段",
          ),
        ),
        el(
          "div",
          "item",
          line(
            el("span", low ? "alert" : "", "余额"),
            el("span", "amount" + (low ? " alert" : ""), money(d?.total)),
          ),
        ),
        el(
          "div",
          "band",
          line("今日已用 · 估算", el("b", "", money(spent))),
          el(
            "div",
            "meter split",
            ...["valley", "peak", "unknown"].map((k, i) =>
              h("div", {
                key: k,
                style: {
                  background: ["#12aa81", "#f78b37", "#94a3b8"][i],
                  width: (spent ? ((d[k] ?? 0) / spent) * 100 : 0) + "%",
                },
              }),
            ),
          ),
          line(
            el("span", "blue", "● 空闲 " + money(active ? d.valley : null)),
            el("span", "orange", "● 高峰 " + money(active ? d.peak : null)),
          ),
          active && d.unknown > 0 ? note("上版未分类 " + money(d.unknown)) : null,
        ),
        el(
          "div",
          "remaining",
          el("span", "", peak ? "距空闲" : "距高峰"),
          el("b", "count", countdown),
        ),
        note("高峰 09:00–12:00 · 14:00–18:00（工作日，北京时间）"),
      );
      const at = (source === "ark" ? a : d)?.at;
      const refreshText =
        at && opt.interval
          ? "下次刷新约 " + remain(at + opt.interval * 1000 - now)
          : "自动刷新已关闭";
      const ark = h(
        "section",
        { style: { "--accent": "#0caa94" } },
        line(
          el("span", "title", "火山方舟"),
          el("small", "", "Agent Plan · 已用 AFP"),
        ),
        ...["5 小时", "7 天", "月限额"].map((label, i) => {
          const b = a?.bars?.[i],
            p = b?.percent,
            hot = p != null && p >= opt.threshold;
          return h(
            "div",
            {
              key: i,
              className: "item",
              title: b?.resetAt ? "重置时间 " + date(b.resetAt) : "",
            },
            el(
              "div",
              "columns",
              el("span", "", label),
              el("small", "", b ? fmt(b.used) + " / " + fmt(b.total) : "— / —"),
              el("b", hot ? "alert" : "", p == null ? "—" : fmt(p) + "%"),
            ),
            el(
              "div",
              "meter",
              h("div", {
                className: "fill",
                style: {
                  width: (p || 0) + "%",
                  background: hot ? "#ef8428" : undefined,
                },
              }),
            ),
            el(
              "small",
              "tip reset",
              b?.resetAt
                ? b.resetAt > now
                  ? "距重置 " + remain(b.resetAt - now)
                  : "已到重置时间"
                : "重置时间暂不可用",
            ),
          );
        }),
        a?.error ? note(a.error) : null,
      );
      const quotaIndex =
        opt.ballQuota === "7d" ? 1 : opt.ballQuota === "month" ? 2 : 0;
      const pct = a?.bars?.[quotaIndex]?.percent;
      const isArk = source === "ark";
      const tone =
        !source || (isArk && pct == null)
          ? "#65748a"
          : (isArk ? pct >= opt.threshold : peak)
            ? "#db630d"
            : "#00805f";
      const amount = d?.total;
      const dsBallAmount = opt.ballValue === "today" ? spent : amount;
      const ballText = isArk
        ? pct == null
          ? "—"
          : fmt(pct) + "%"
        : !source
          ? "设置"
          : dsBallAmount == null
            ? "—"
            : (d.currency === "CNY" ? "¥" : d.currency === "USD" ? "$" : "") +
              new Intl.NumberFormat("zh-CN", {
                notation: "compact",
                maximumFractionDigits: 2,
              }).format(dsBallAmount);
      const orb = h(
        "button",
        {
          type: "button",
          className: "orb",
          style: { "--tone": tone },
          title: isArk
            ? "火山 · " +
              (opt.ballQuota === "7d"
                ? "7天"
                : opt.ballQuota === "month"
                  ? "月"
                  : "5小时") +
              "已用 " +
              ballText
            : source
              ? "DeepSeek " +
                (opt.ballValue === "today" ? "今天已用 " : "余额 ") +
                money(dsBallAmount) +
                (peak ? " · 高峰" : " · 空闲")
              : "打开设置",
          onPointerDown: onOrbPointerDown,
          onPointerMove,
          onPointerUp,
          onPointerCancel: onPointerUp,
          onClick: (event) => {
            if (dragged.current) {
              dragged.current = false;
              event.preventDefault();
              return;
            }
            fold(false);
            toggle(!source);
          },
        },
        el(
          "span",
          "",
          isArk
            ? "火山 " +
              (opt.ballQuota === "7d"
                ? "7天"
                : opt.ballQuota === "month"
                  ? "月"
                  : "5h")
            : source
              ? peak
                ? "DS 高峰"
                : "DS 空闲"
              : "额度",
        ),
        h(
          "b",
          { style: { fontSize: Math.min(16, 96 / ballText.length) } },
          ballText,
        ),
      );
      const nav = line(
        el("b", "", edit ? "设置" : "DS余额显示"),
        el(
          "div",
          "nav",
          h(
            "button",
            {
              type: "button",
              disabled: false,
              title: "切换来源",
              onClick: () => {
                persist({ source: isArk ? "ds" : "ark" });
                toggle(false);
              },
            },
            "切换",
          ),
          btn(edit ? "返回" : "设置", () => toggle(!edit)),
          btn("收起", () => {
            toggle(false);
            fold(true);
          }),
        ),
      );
      const tree = h(
        "div",
        {
          className: "qs1" + (small ? " small" : ""),
          onPointerDown: onSurfacePointerDown,
          onPointerMove,
          onPointerUp,
          onPointerCancel: onPointerUp,
          style:
            opt.position === "left"
              ? { left: 286, right: "auto", bottom: 18 }
              : opt.position === "free" && opt.freePos
                ? {
                    left: opt.freePos.left,
                    top: opt.freePos.top,
                    right: "auto",
                    bottom: "auto",
                  }
                : { right: 18, bottom: 18 },
        },
        h("style", null, css),
        small
          ? orb
          : h(
              R.Fragment,
              null,
              nav,
              edit
                ? h( SettingsForm, {
                    opt,
                    save: (v) => {
                      persist(v);
                      toggle(false);
                    },
                  })
                : h(
                    R.Fragment,
                    null,
                    isArk ? ark : ds,
                    line(
                      el(
                        "small",
                        "",
                        busy
                          ? "正在查询…"
                          : data.error ||
                              (at
                                ? "更新于 " + date(at) + " · " + refreshText
                                : refreshText),
                      ),
                      btn(
                        "刷新 ↻",
                        () => {
                          if (!busy) refresh((v) => v + 1);
                        },
                        "手动刷新",
                      ),
                    ),
                  ),
            ),
      );
      return portal ? portal(tree, document.body) : tree;
    }
    const Panel = R.memo(panel);
    return {
      inject: ["slots"],
      apply(ctx) {
        ctx.slots.inject("shell.overlay", () =>
          ctx.slots.register(
            { name: "shell.overlay", id: "ds-balance-display", order: 60 },
            () => h(Panel),
          ),
        );
      },
    };
  },
});

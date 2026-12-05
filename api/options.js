'use strict';

/**
 * 期权实时行情代理
 * ---------------------------------------------------------------
 * 浏览器无法直接访问 CBOE（无 CORS 头），这里做一层服务端代理：
 *   1. 拉取 CBOE 官方延迟行情（15 分钟延迟，免费、无速率限制）
 *   2. 把 1.5MB 的原始期权链压缩成「每张合约一行数组」
 *   3. 用 Vercel 边缘缓存兜住重复请求
 *
 * 用法：
 *   GET /api/options?symbols=AAPL,NVDA,SPY
 *   指数用 _SPX / _NDX，也可以直接写 SPX / NDX（自动映射）
 */

const CBOE_BASE = 'https://cdn-api.cboe.com/api/global/delayed_quotes/options/';
const MAX_SYMBOLS = 8;      // 单次最多标的数，配合前端分批实现「无上限」
const MIN_DTE = 1;
const MAX_DTE = 75;         // 扫描以近月为主，远月用 LEAPS 单独查
const MAX_EXPIRIES = 12;    // 每个标的只保留最近的 12 个到期日
const STRIKE_BAND = 0.40;   // 只保留现价 ±40% 的行权价
const MIN_ABS_DELTA = 0.02;
const MAX_ABS_DELTA = 0.985;
const FETCH_TIMEOUT = 12000;

/**
 * CBOE 的限流特性（实测结论）：
 *   - 瞬时并发 >20 → 整批 429，恢复要 45 秒
 *   - 并发 ≤8 → 稳定 200
 *   - 串行 + 0.5s 间隔 → 连续 19 个全 200
 *   - 总量本身不是问题，**瞬时并发**才是
 * 所以这里做三层保护：
 *   1. 全局并发闸门（最多 3 个同时打上游）
 *   2. 相邻请求之间至少间隔 220ms（均匀铺开，避免脉冲）
 *   3. 429 时指数退避重试
 */
const UPSTREAM_CONCURRENCY = 3;
const MIN_GAP_MS = 220;
const RETRY_DELAYS = [800, 2000, 4000, 7000];   // 四次重试，合计约 14 秒

let activeFetches = 0;
let lastStartAt = 0;
const waitingQueue = [];

function acquireSlot() {
  if (activeFetches < UPSTREAM_CONCURRENCY) {
    activeFetches++;
    return Promise.resolve();
  }
  return new Promise((resolve) => waitingQueue.push(resolve));
}

function releaseSlot() {
  const next = waitingQueue.shift();
  if (next) next();          // 名额直接移交给等待者，activeFetches 不变
  else activeFetches--;
}

/** 把请求均匀铺开，避免同一瞬间打出脉冲 */
async function pace() {
  const wait = lastStartAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastStartAt = Date.now();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 函数实例内的短期缓存（延迟行情本身 15 分钟才更新，20 秒缓存完全安全）
const MEMO = new Map();
const MEMO_TTL = 90000;   // 延迟行情 15 分钟才更新，90 秒缓存完全安全

// 指数代码在 CBOE 用下划线前缀
const INDEX_MAP = {
  SPX: '_SPX', NDX: '_NDX', RUT: '_RUT', VIX: '_VIX',
  DJX: '_DJX', XSP: '_XSP', OEX: '_OEX', MRUT: '_MRUT'
};

const OPTION_RE = /^([A-Z0-9.\-]+?)(\d{6})([CP])(\d{8})$/;

function normalizeSymbol(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/^\^/, '');
  if (!s) return null;
  if (!/^[A-Z0-9.\-]{1,12}$/.test(s)) return null;
  return INDEX_MAP[s] || s;
}

/** 纽约当前日期（期权到期日按美东算） */
function nyDateString() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

function daysBetween(isoA, isoB) {
  const a = Date.UTC(+isoA.slice(0, 4), +isoA.slice(5, 7) - 1, +isoA.slice(8, 10));
  const b = Date.UTC(+isoB.slice(0, 4), +isoB.slice(5, 7) - 1, +isoB.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

function expiryToIso(yymmdd) {
  const yy = Number(yymmdd.slice(0, 2));
  const full = yy >= 70 ? 1900 + yy : 2000 + yy;
  return `${full}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
}

async function fetchJson(url) {
  let lastErr = null;

  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    await acquireSlot();
    await pace();
    let res;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
      try {
        res = await fetch(url, {
          signal: ctrl.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
            'Accept': 'application/json'
          }
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
      continue;
    } finally {
      releaseSlot();
    }

    if (res.ok) return await res.json();

    // 429 / 5xx 才重试，404 之类直接失败
    if (res.status === 429 || res.status >= 500) {
      lastErr = new Error(`HTTP ${res.status}`);
      if (attempt < RETRY_DELAYS.length) {
        // 加上抖动，避免所有请求同步重试
        await sleep(RETRY_DELAYS[attempt] + Math.random() * 400);
        continue;
      }
    } else {
      throw new Error(`HTTP ${res.status}`);
    }
  }

  throw lastErr || new Error('upstream failed');
}

/**
 * 把单个标的的期权链压缩成
 *   { symbol, spot, chg, iv30, iv30Change, volume, chain: { "YYYY-MM-DD": [[type,K,bid,ask,iv,delta,oi,vol]] } }
 * type: 0 = Call, 1 = Put
 */
function compactChain(raw, today) {
  const data = raw && raw.data;
  if (!data || !Array.isArray(data.options)) throw new Error('empty chain');

  const spot = Number(data.current_price) || 0;
  const lo = spot * (1 - STRIKE_BAND);
  const hi = spot * (1 + STRIKE_BAND);
  const chain = {};
  let kept = 0;

  for (let i = 0; i < data.options.length; i++) {
    const o = data.options[i];
    const m = OPTION_RE.exec(o.option);
    if (!m) continue;

    const type = m[3] === 'C' ? 0 : 1;
    const K = parseInt(m[4], 10) / 1000;
    if (!(K >= lo && K <= hi)) continue;

    const exp = expiryToIso(m[2]);
    const dte = daysBetween(today, exp);
    if (dte < MIN_DTE || dte > MAX_DTE) continue;

    const bid = Number(o.bid) || 0;
    const ask = Number(o.ask) || 0;
    if (bid <= 0 && ask <= 0) continue;

    const delta = Number(o.delta) || 0;
    const absDelta = Math.abs(delta);
    if (absDelta < MIN_ABS_DELTA || absDelta > MAX_ABS_DELTA) continue;

    const oi = Number(o.open_interest) || 0;
    const vol = Number(o.volume) || 0;
    if (oi < 1 && vol < 1) continue;

    const iv = Number(o.iv) || 0;
    if (iv <= 0 || iv > 5) continue;

    if (!chain[exp]) chain[exp] = [];
    // [type, K, bid, ask, iv, delta, oi, vol]
    chain[exp].push([type, K, bid, ask, Math.round(iv * 1000) / 1000, Math.round(delta * 1000) / 1000, Math.round(oi), Math.round(vol)]);
    kept++;
  }

  if (!kept) throw new Error('no liquid contracts');

  // 只保留最近的 MAX_EXPIRIES 个到期日，避免远月把 payload 撑爆
  const expiries = Object.keys(chain).sort().slice(0, MAX_EXPIRIES);
  const trimmed = {};
  for (const exp of expiries) trimmed[exp] = chain[exp];

  return {
    symbol: String(data.symbol || '').replace(/^\^/, ''),
    spot: Math.round(spot * 100) / 100,
    chg: Math.round((Number(data.price_change_percent) || 0) * 100) / 100,
    iv30: Math.round((Number(data.iv30) || 0) * 100) / 100,
    iv30Change: Math.round((Number(data.iv30_change) || 0) * 100) / 100,
    volume: Number(data.volume) || 0,
    chain: trimmed
  };
}

async function buildPayload(symbols) {
  const today = nyDateString();
  const out = { asof: null, today, symbols: {}, errors: {}, stale: [] };

  // 缓存策略：
  //   - 90 秒内视为新鲜，直接用
  //   - 超过 90 秒但上游 429 了，退回旧数据并标记 stale
  //     （延迟行情 15 分钟才更新，几十分钟前的链子依然有参考价值，好过整页空白）
  const now = Date.now();
  const results = await Promise.allSettled(
    symbols.map(async (sym) => {
      const hit = MEMO.get(sym);
      if (hit && now - hit.at < MEMO_TTL) return { value: hit.value, stale: false };

      try {
        const raw = await fetchJson(CBOE_BASE + encodeURIComponent(sym) + '.json');
        const value = compactChain(raw, today);
        MEMO.set(sym, { at: Date.now(), value });
        return { value, stale: false };
      } catch (err) {
        if (hit) return { value: hit.value, stale: true };
        throw err;
      }
    })
  );

  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      out.symbols[symbols[i]] = r.value.value;
      if (r.value.stale) out.stale.push(symbols[i]);
      if (!out.asof) out.asof = new Date().toISOString();
    } else {
      out.errors[symbols[i]] = String((r.reason && r.reason.message) || r.reason || 'fetch failed');
    }
  });

  return out;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  const url = new URL(req.url, 'http://localhost');
  const rawList = (url.searchParams.get('symbols') || '').split(',');

  const seen = new Set();
  const symbols = [];
  for (const item of rawList) {
    const sym = normalizeSymbol(item);
    if (!sym || seen.has(sym)) continue;
    seen.add(sym);
    symbols.push(sym);
    if (symbols.length >= MAX_SYMBOLS) break;
  }

  if (!symbols.length) {
    res.status(400).json({ error: 'missing symbols, e.g. /api/options?symbols=AAPL,NVDA' });
    return;
  }

  try {
    const payload = await buildPayload(symbols);
    // 延迟行情本身 15 分钟更新一次，缓存 30 秒足够，也能挡住重复刷新
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
    res.status(200).json(payload);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'upstream failed', detail: String(err && err.message || err) });
  }
};

module.exports.buildPayload = buildPayload;
module.exports.compactChain = compactChain;
module.exports.normalizeSymbol = normalizeSymbol;
module.exports.MAX_SYMBOLS = MAX_SYMBOLS;

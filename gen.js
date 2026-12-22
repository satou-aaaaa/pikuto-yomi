// ピクトグラムよみの問題を作る（ブラウザと node の両方で使う）。データは data.js（PIKUTO_DATA）。
// 問題の札（tag）は "種類|記号の番号|種"。同じ札なら、どの端末でも同じ問題（選び肢・並び）になる。
// 乱数 R は呼ぶ回数が毎回同じになるように使う（sort の比較の中では引かない）。
(function (root) {
  "use strict";
  const D = typeof module !== "undefined" && module.exports ? require("./data.js") : root.PIKUTO_DATA;
  const { CATS, SYMS, PAIRS, LIST } = D, KG = D.K, KC = D.KC;
  // 今日の5問・上級に使う記号の数。記号を足してもここを変えなければ、過去の日の問題は変わらない
  const DAILY_N = 45;
  const EPOCH = "2026-11-07";
  const LV = ["やさしい", "ふつう", "むずかしい"];
  // 種類：g0 記号→名前・b1 名前→記号・g2 なかまの色（記号の色と形が、案内・禁止・注意・指示・安全のどれかを選ぶ）
  const KINDS = [
    { id: "g0", lv: 0, name: "記号よみ", how: "記号を見て、何を表すかを当てる" },
    { id: "b1", lv: 1, name: "記号さがし", how: "名前から、記号を選ぶ" },
    { id: "g2", lv: 2, name: "なかまの色", how: "記号の色と形が伝えることを当てる" },
  ];
  const BY = Object.fromEntries(KINDS.map((k) => [k.id, k]));

  function seedOf(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const shuffle = (R, arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickN = (R, arr, n) => shuffle(R, arr).slice(0, n);

  const poolOf = (i) => (i < DAILY_N ? SYMS.slice(0, DAILY_N) : SYMS);
  const paired = (a, b) => PAIRS.some(([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id));
  // なかまの色の問題は、どの記号でも作れる（なかま k は data.js の K）
  const hasWhy = (s) => !!s.k;
  // 色のあるなかま（禁止・注意・指示・安全・防火）。今日の5問のなかまの色と上級は、なるべくこれから出す
  const colored = (s) => s.g !== "A";

  function make(tag) {
    const [kind, si] = String(tag).split("|"), s = SYMS[+si], K = BY[kind];
    if (!s || !K) throw new Error("知らない札: " + tag);
    const R = rng(seedOf(tag)), pool = poolOf(s.i);
    const P = { tag, kind, lv: K.lv, name: K.name, s, ans: s.i };
    // 答えと、なかまの近い3つ（よく似た組・なかまの同じものは入れない）
    const ok = pool.filter((x) => x.i !== s.i && !paired(x, s) && (kind !== "g2" || (x.k !== s.k)));
    const near = [...shuffle(R, ok.filter((x) => x.c === s.c)), ...shuffle(R, ok.filter((x) => x.c !== s.c))];
    const pick = [];
    for (const x of near) { if (pick.length >= 3) break; if (!pick.some((y) => paired(x, y) || (kind === "g2" && y.k === x.k))) pick.push(x); }
    P.opts = shuffle(R, [s.i, ...pick.map((x) => x.i)]);
    P.look = kind === "g2" ? "まわりの色と形（丸・三角・四角・斜線）を見てみましょう。" : `「${CATS[s.c]}」のなかまの記号です。`;
    return P;
  }

  // 今日の5問：全部の記号を種で並べた列を、1日5つずつ前から使う（1周するまで同じ記号は出ない）
  const dayIndex = (date) => Math.round((Date.parse(date) - Date.parse(EPOCH)) / 864e5);
  // 周のつなぎ目の日に前の周の記号が重なるときは、新しい周の中で後ろの記号と入れかえる（どの周も45個を1回ずつ出す）
  const cyc = {};
  function cycle(c) {
    if (cyc[c]) return cyc[c];
    const a = shuffle(rng(seedOf("cycle:" + c)), [...Array(DAILY_N).keys()]);
    const start = c * DAILY_N, head = (5 - (start % 5)) % 5;
    if (c > 0 && head > 0) {
      const prev = cycle(c - 1), old = prev.slice(DAILY_N - (5 - head));
      for (let j = 0; j < head; j++) if (old.includes(a[j])) {
        const k = a.findIndex((w, i) => i >= head && !old.includes(w));
        [a[j], a[k]] = [a[k], a[j]];
      }
    }
    return (cyc[c] = a);
  }
  function dailySyms(date) {
    const n = Math.max(0, dayIndex(date)), out = [];
    for (let p = n * 5; p < n * 5 + 5; p++) out.push(cycle(Math.floor(p / DAILY_N))[p % DAILY_N]);
    return out;
  }
  // 2026-12-24 から（v2）：なかまの色の答えのなかまを、日ごとに「してはいけない」ばかりにならないようにならす。
  // 前は色のあるなかまの記号の数でそのまま決まり、答えの47%が「してはいけない」で、「してはいけない」を選ぶだけで6割当たった（2026-12-22 に測った）。
  // 過去の日（V2 より前）は前のまま。
  const V2 = "2026-12-24";
  const kindGroups = (skip) => { const g = new Map(); for (const s of SYMS.slice(0, DAILY_N)) if (colored(s) && hasWhy(s) && !skip.includes(s.i)) { if (!g.has(s.k)) g.set(s.k, []); g.get(s.k).push(s.i); } return [...g.values()]; };
  const kindWeight = () => 1; // なかま1つにつき同じ重さ（記号の数が少ないなかまも同じ回数）
  // 5つのうち、色のあるなかまの最後の1つ（無ければ最後の1つ）をむずかしいに。残りを前から記号よみ2・記号さがし2
  function dailyTags(date) {
    let ws = dailySyms(date);
    let h = -1; for (let j = ws.length - 1; j >= 0; j--) if (colored(SYMS[ws[j]])) { h = j; break; }
    if (h < 0) h = ws.length - 1;
    let g2 = ws[h];
    if (date >= V2 && h >= 0 && colored(SYMS[ws[h]])) {
      // なかまの種類を先に決め（なかまは同じ重さ）、その種類の記号をなかまの色に出す。今日の5つにその種類が無ければ、色の問題の記号だけ入れかえる
      const R = rng(seedOf("gk:" + date)), gs = kindGroups([]), tot = gs.reduce((a, g) => a + kindWeight(g), 0);
      let x = R() * tot, g = gs[gs.length - 1]; for (const c of gs) { x -= kindWeight(c); if (x < 0) { g = c; break; } }
      const have = g.filter((i) => ws.includes(i));
      g2 = have.length ? have[Math.floor(R() * have.length)] : g[Math.floor(R() * g.length)];
      if (have.length) h = ws.indexOf(g2);
    }
    const rest = ws.filter((_, j) => j !== h), kinds = ["g0", "g0", "b1", "b1", "g0"];
    const tags = rest.map((w, j) => `${kinds[j]}|${w}|${date}`);
    if (h >= 0) tags.push(`g2|${g2}|${date}`);
    return tags;
  }
  // 上級：今日の5つと重ねず、色のあるなかまの記号から3つ（v2 からは、ちがうなかまの記号を3つ）
  function hardTags(date) {
    if (date >= V2) {
      const today = dailyTags(date).map((t) => +t.split("|")[1]), R = rng(seedOf("hard2:" + date));
      const gs = kindGroups(today), keyed = gs.map((g) => [Math.pow(R(), 1 / kindWeight(g)), g]).sort((p, q) => q[0] - p[0] || 0);
      const out = []; for (const [, g] of keyed) { if (out.length >= 3) break; out.push(g[Math.floor(R() * g.length)]); }
      return out.map((w) => `g2|${w}|h${date}`);
    }
    const today = dailySyms(date), R = rng(seedOf("hard:" + date));
    const cand = SYMS.slice(0, DAILY_N).filter((s) => colored(s) && !today.includes(s.i)).map((s) => s.i);
    return pickN(R, cand, 3).map((w) => `g2|${w}|h${date}`);
  }
  // 練習・とことんで出せる組（種類と記号）。なかまの色は hasWhy の記号だけ
  const combos = (kind) => SYMS.filter((s) => kind !== "g2" || hasWhy(s)).map((s) => s.i);

  const PIKUTO = { CATS, K: KG, KC, SYMS, PAIRS, LIST, KINDS, BY, LV, DAILY_N, EPOCH, seedOf, rng, shuffle, pickN, make, dailySyms, dailyTags, hardTags, hasWhy, colored, combos, paired };
  if (typeof module !== "undefined" && module.exports) module.exports = PIKUTO;
  else root.PIKUTO = PIKUTO;
})(typeof self !== "undefined" ? self : this);

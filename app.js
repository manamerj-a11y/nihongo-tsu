/* ============================================================
 * 日語通 — 離線中日翻譯 PWA
 * 翻譯引擎：詞典最長匹配斷詞 + 常用句完全比對 + 數字轉換
 * ============================================================ */

"use strict";

/* ---------- 索引建立 ---------- */
const zhMap = new Map(); // 中文 → 詞條
const jaMap = new Map(); // 日文(漢字/假名) → 詞條

for (const p of PHRASES) {
  const entry = { ja: p.ja, kana: "", romaji: p.romaji, zh: [p.zh], isPhrase: true };
  const zhKey = normalizeZh(p.zh.replace(/（.*?）/g, ""));
  if (zhKey && !zhMap.has(zhKey)) zhMap.set(zhKey, entry);
  if (!jaMap.has(p.ja)) jaMap.set(p.ja, { ...entry, zhDisplay: p.zh });
}
// 數字的假名讀音（に、ご、せん…）太短，會污染日→中斷詞，只索引漢字
const NUM_KANJI = new Set(["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "百", "千", "万"]);
for (const w of DICT) {
  for (const z of w.zh) {
    const key = normalizeZh(z);
    if (!zhMap.has(key)) zhMap.set(key, w);
  }
  if (!jaMap.has(w.ja)) jaMap.set(w.ja, w);
  if (w.kana && !NUM_KANJI.has(w.ja) && !jaMap.has(w.kana)) jaMap.set(w.kana, w);
}
const zhMaxLen = Math.max(...[...zhMap.keys()].map((k) => k.length));
const jaMaxLen = Math.max(...[...jaMap.keys()].map((k) => k.length));

function normalizeZh(s) {
  return s
    .replace(/[，。！？、；：「」『』\s.!?,;:'"()（）]/g, "")
    .toLowerCase();
}

/* ---------- 語言偵測 ---------- */
function detectLang(text) {
  if (/[぀-ゟ゠-ヿ]/.test(text)) return "ja"; // 含假名
  return "zh";
}

/* ---------- 數字 → 日語讀法 ---------- */
const DIGIT_KANA = ["ゼロ", "いち", "に", "さん", "よん", "ご", "ろく", "なな", "はち", "きゅう"];
function numToJa(numStr) {
  const n = parseInt(numStr, 10);
  if (isNaN(n) || n < 0 || n > 99999999) return null;
  if (n === 0) return { ja: "〇", kana: "ゼロ" };
  const units = [
    [10000000, null], // handled via 万 recursion
  ];
  function below10000(x) {
    let kanji = "", kana = "";
    const sen = Math.floor(x / 1000), hyaku = Math.floor((x % 1000) / 100),
      juu = Math.floor((x % 100) / 10), ichi = x % 10;
    if (sen) {
      kanji += (sen > 1 ? "一二三四五六七八九"[sen - 1] : "") + "千";
      kana += sen === 1 ? "せん" : sen === 3 ? "さんぜん" : sen === 8 ? "はっせん" : DIGIT_KANA[sen] + "せん";
    }
    if (hyaku) {
      kanji += (hyaku > 1 ? "一二三四五六七八九"[hyaku - 1] : "") + "百";
      kana += hyaku === 1 ? "ひゃく" : hyaku === 3 ? "さんびゃく" : hyaku === 6 ? "ろっぴゃく" : hyaku === 8 ? "はっぴゃく" : DIGIT_KANA[hyaku] + "ひゃく";
    }
    if (juu) {
      kanji += (juu > 1 ? "一二三四五六七八九"[juu - 1] : "") + "十";
      kana += juu === 1 ? "じゅう" : DIGIT_KANA[juu] + "じゅう";
    }
    if (ichi) {
      kanji += "一二三四五六七八九"[ichi - 1];
      kana += DIGIT_KANA[ichi];
    }
    return { kanji, kana };
  }
  const man = Math.floor(n / 10000), rest = n % 10000;
  let kanji = "", kana = "";
  if (man) {
    const m = below10000(man);
    kanji += (man === 1 ? "一" : m.kanji) + "万";
    kana += (man === 1 ? "いち" : m.kana) + "まん";
  }
  if (rest) {
    const r = below10000(rest);
    kanji += r.kanji;
    kana += r.kana;
  }
  return { ja: kanji, kana };
}

/* ---------- 翻譯核心：最長匹配斷詞 ---------- */
function translate(input, forceLang) {
  const lang = forceLang || detectLang(input);
  const map = lang === "zh" ? zhMap : jaMap;
  const maxLen = lang === "zh" ? zhMaxLen : jaMaxLen;
  const text = lang === "zh" ? normalizeZh(input) : input.replace(/[\s。、！？!?.,]/g, "");

  // 1) 整句常用句完全比對
  if (map.has(text)) {
    const e = map.get(text);
    return {
      lang,
      output: lang === "zh" ? e.ja : (e.zhDisplay || e.zh[0]),
      sub: lang === "zh" ? (e.kana ? `${e.kana}｜${e.romaji}` : e.romaji) : e.ja,
      segments: [{ src: input.trim(), entry: e }],
      full: true,
    };
  }

  // 2) 最長匹配斷詞
  const segments = [];
  let i = 0;
  while (i < text.length) {
    // 數字（中→日才轉換）
    if (lang === "zh") {
      const m = text.slice(i).match(/^\d+/);
      if (m) {
        const conv = numToJa(m[0]);
        if (conv) {
          segments.push({ src: m[0], entry: { ja: conv.ja, kana: conv.kana, romaji: "", zh: [m[0]], isNum: true } });
          i += m[0].length;
          continue;
        }
      }
    }
    let matched = null, matchLen = 0;
    for (let len = Math.min(maxLen, text.length - i); len >= 1; len--) {
      const piece = text.substr(i, len);
      if (map.has(piece)) { matched = map.get(piece); matchLen = len; break; }
    }
    if (matched) {
      segments.push({ src: text.substr(i, matchLen), entry: matched });
      i += matchLen;
    } else {
      segments.push({ src: text[i], entry: null });
      i += 1;
    }
  }

  const parts = segments.map((s) => {
    if (s.entry) return lang === "zh" ? s.entry.ja : (s.entry.zhDisplay || s.entry.zh[0]);
    return s.src;
  });
  const output = parts.join(lang === "zh" ? "" : "");
  const matchedCount = segments.filter((s) => s.entry).length;
  return { lang, output, sub: "", segments, full: false, coverage: matchedCount / segments.length };
}

/* ---------- 儲存（收藏 / 歷史）---------- */
const store = {
  get(key, def) {
    try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; }
  },
  set(key, val) { localStorage.setItem(key, JSON.stringify(val)); },
};
let favorites = store.get("favorites", []);
let history = store.get("history", []);

function addHistory(item) {
  history = [item, ...history.filter((h) => h.zh !== item.zh || h.ja !== item.ja)].slice(0, 50);
  store.set("history", history);
}
function toggleFav(item) {
  const idx = favorites.findIndex((f) => f.zh === item.zh && f.ja === item.ja);
  if (idx >= 0) favorites.splice(idx, 1);
  else favorites.unshift(item);
  store.set("favorites", favorites);
  renderFavTab();
  return idx < 0;
}
function isFav(item) {
  return favorites.some((f) => f.zh === item.zh && f.ja === item.ja);
}

/* ---------- 語音（TTS）---------- */
function speak(text, lang) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === "ja" ? "ja-JP" : "zh-TW";
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

/* ---------- DOM 輔助 ---------- */
const $ = (sel) => document.querySelector(sel);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* ---------- 分頁切換 ---------- */
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-page").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $("#" + btn.dataset.tab).classList.add("active");
    if (btn.dataset.tab === "tab-fav") renderFavTab();
  });
});

/* ---------- 翻譯分頁 ---------- */
const input = $("#trans-input");
const resultBox = $("#trans-result");

function renderResult(r, srcText, box) {
  box = box || resultBox;
  box.innerHTML = "";
  if (!r) return;

  const card = el("div", "result-card");
  const main = el("div", "result-main", r.output || "（無法翻譯）");
  card.appendChild(main);
  if (r.sub) card.appendChild(el("div", "result-sub", r.sub));

  const actions = el("div", "result-actions");
  const jaText = r.lang === "zh" ? r.output : srcText;
  const speakBtn = el("button", "action-btn", "🔊 日語發音");
  speakBtn.addEventListener("click", () => speak(jaText, "ja"));
  actions.appendChild(speakBtn);

  const copyBtn = el("button", "action-btn", "📋 複製");
  copyBtn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(r.output); copyBtn.textContent = "✅ 已複製"; }
    catch { copyBtn.textContent = "❌ 無法複製"; }
    setTimeout(() => (copyBtn.textContent = "📋 複製"), 1500);
  });
  actions.appendChild(copyBtn);

  const favItem = r.lang === "zh"
    ? { zh: srcText.trim(), ja: r.output, sub: r.sub }
    : { zh: r.output, ja: srcText.trim(), sub: r.sub };
  const favBtn = el("button", "action-btn", isFav(favItem) ? "⭐ 已收藏" : "☆ 收藏");
  favBtn.addEventListener("click", () => {
    favBtn.textContent = toggleFav(favItem) ? "⭐ 已收藏" : "☆ 收藏";
  });
  actions.appendChild(favBtn);
  card.appendChild(actions);
  box.appendChild(card);

  // 逐詞對照
  if (!r.full && r.segments.length > 1) {
    const bd = el("div", "breakdown");
    bd.appendChild(el("div", "breakdown-title", "逐詞對照"));
    for (const s of r.segments) {
      const row = el("div", "breakdown-row" + (s.entry ? "" : " miss"));
      row.appendChild(el("span", "bd-src", s.src));
      if (s.entry) {
        row.appendChild(el("span", "bd-arrow", "→"));
        row.appendChild(el("span", "bd-dst", r.lang === "zh" ? s.entry.ja : (s.entry.zhDisplay || s.entry.zh[0])));
        const note = s.entry.kana && s.entry.kana !== s.entry.ja ? `${s.entry.kana} ${s.entry.romaji}` : s.entry.romaji;
        if (note) row.appendChild(el("span", "bd-note", note));
      } else {
        row.appendChild(el("span", "bd-note", "未收錄（原樣保留）"));
      }
      bd.appendChild(row);
    }
    box.appendChild(bd);
    if (r.coverage < 0.6) {
      box.appendChild(el("div", "hint", "💡 詞典未完全涵蓋這句話，建議改用較短的詞或到「常用句」找相近的句子。"));
    }
  }

  // 相關詞條建議
  const q = srcText.trim();
  if (q.length >= 1) {
    const related = DICT.filter((w) =>
      w.zh.some((z) => z.includes(q)) || w.ja.includes(q) || w.kana.includes(q)
    ).slice(0, 8);
    if (related.length > 1) {
      const sec = el("div", "breakdown");
      sec.appendChild(el("div", "breakdown-title", "相關詞條"));
      for (const w of related) {
        const row = el("div", "breakdown-row");
        row.appendChild(el("span", "bd-src", w.zh[0]));
        row.appendChild(el("span", "bd-arrow", "→"));
        row.appendChild(el("span", "bd-dst", w.ja));
        row.appendChild(el("span", "bd-note", `${w.kana} ${w.romaji}`));
        row.addEventListener("click", () => speak(w.ja, "ja"));
        sec.appendChild(row);
      }
      box.appendChild(sec);
    }
  }
}

function doTranslate() {
  const text = input.value.trim();
  if (!text) { resultBox.innerHTML = ""; return; }
  const r = translate(text);
  renderResult(r, text);
  if (r.output && r.output !== text) {
    addHistory(r.lang === "zh" ? { zh: text, ja: r.output, sub: r.sub } : { zh: r.output, ja: text, sub: r.sub });
  }
}

$("#trans-btn").addEventListener("click", doTranslate);
input.addEventListener("input", () => {
  clearTimeout(input._t);
  input._t = setTimeout(doTranslate, 300);
});
$("#clear-btn").addEventListener("click", () => {
  input.value = "";
  resultBox.innerHTML = "";
  input.focus();
});

/* ---------- 常用句分頁 ---------- */
const cats = [...new Set(PHRASES.map((p) => p.cat))];
const catBar = $("#cat-bar");
let activeCat = cats[0];

for (const c of cats) {
  const b = el("button", "cat-btn" + (c === activeCat ? " active" : ""), c);
  b.addEventListener("click", () => {
    activeCat = c;
    document.querySelectorAll(".cat-btn").forEach((x) => x.classList.toggle("active", x.textContent === c));
    renderPhrases();
  });
  catBar.appendChild(b);
}

function phraseCard(p) {
  const card = el("div", "phrase-card");
  card.appendChild(el("div", "phrase-zh", p.zh));
  card.appendChild(el("div", "phrase-ja", p.ja));
  card.appendChild(el("div", "phrase-romaji", p.romaji));
  const actions = el("div", "result-actions");
  const sp = el("button", "action-btn", "🔊 發音");
  sp.addEventListener("click", (e) => { e.stopPropagation(); speak(p.ja, "ja"); });
  actions.appendChild(sp);
  const item = { zh: p.zh, ja: p.ja, sub: p.romaji };
  const fv = el("button", "action-btn", isFav(item) ? "⭐" : "☆");
  fv.addEventListener("click", (e) => {
    e.stopPropagation();
    fv.textContent = toggleFav(item) ? "⭐" : "☆";
  });
  actions.appendChild(fv);
  card.appendChild(actions);
  return card;
}

function renderPhrases() {
  const list = $("#phrase-list");
  list.innerHTML = "";
  const q = $("#phrase-search").value.trim();
  const items = q
    ? PHRASES.filter((p) => p.zh.includes(q) || p.ja.includes(q) || p.romaji.includes(q.toLowerCase()))
    : PHRASES.filter((p) => p.cat === activeCat);
  if (!items.length) list.appendChild(el("div", "hint", "找不到符合的句子"));
  for (const p of items) list.appendChild(phraseCard(p));
}
$("#phrase-search").addEventListener("input", renderPhrases);
renderPhrases();

/* ---------- 五十音分頁 ---------- */
let kanaMode = "hira";
function renderKana() {
  const grid = $("#kana-grid");
  grid.innerHTML = "";
  const render = (rows) => {
    for (const [h, k, r] of rows) {
      const cell = el("div", "kana-cell" + (h ? "" : " empty"));
      if (h) {
        cell.appendChild(el("div", "kana-char", kanaMode === "hira" ? h : k));
        cell.appendChild(el("div", "kana-romaji", r));
        cell.addEventListener("click", () => speak(kanaMode === "hira" ? h : k, "ja"));
      }
      grid.appendChild(cell);
    }
  };
  render(KANA_ROWS);
  const sep = el("div", "kana-sep", "濁音・半濁音");
  grid.appendChild(sep);
  render(KANA_DAKUON);
}
$("#kana-hira").addEventListener("click", () => {
  kanaMode = "hira";
  $("#kana-hira").classList.add("active");
  $("#kana-kata").classList.remove("active");
  renderKana();
});
$("#kana-kata").addEventListener("click", () => {
  kanaMode = "kata";
  $("#kana-kata").classList.add("active");
  $("#kana-hira").classList.remove("active");
  renderKana();
});
renderKana();

/* ---------- 收藏 / 歷史分頁 ---------- */
function favCard(item, removable) {
  const card = el("div", "phrase-card");
  card.appendChild(el("div", "phrase-zh", item.zh));
  card.appendChild(el("div", "phrase-ja", item.ja));
  if (item.sub) card.appendChild(el("div", "phrase-romaji", item.sub));
  const actions = el("div", "result-actions");
  const sp = el("button", "action-btn", "🔊 發音");
  sp.addEventListener("click", () => speak(item.ja, "ja"));
  actions.appendChild(sp);
  if (removable) {
    const rm = el("button", "action-btn", "🗑 移除");
    rm.addEventListener("click", () => { toggleFav(item); });
    actions.appendChild(rm);
  }
  card.appendChild(actions);
  return card;
}

function renderFavTab() {
  const favList = $("#fav-list");
  favList.innerHTML = "";
  if (!favorites.length) favList.appendChild(el("div", "hint", "還沒有收藏。在翻譯結果或常用句按 ☆ 即可收藏。"));
  for (const f of favorites) favList.appendChild(favCard(f, true));

  const histList = $("#hist-list");
  histList.innerHTML = "";
  if (!history.length) histList.appendChild(el("div", "hint", "尚無翻譯紀錄"));
  for (const h of history.slice(0, 20)) histList.appendChild(favCard(h, false));
}
$("#hist-clear").addEventListener("click", () => {
  history = [];
  store.set("history", history);
  renderFavTab();
});
renderFavTab();

/* ---------- 掃描翻譯分頁（離線 OCR）---------- */
const scanState = { lang: "jpn", worker: null, workerLang: null, busy: false };

const OCR_STATUS_ZH = {
  "loading tesseract core": "載入辨識引擎…",
  "initializing tesseract": "初始化引擎…",
  "initialized tesseract": "引擎就緒",
  "loading language traineddata": "載入語言模型…",
  "loading language traineddata (from cache)": "載入語言模型（快取）…",
  "loaded language traineddata": "語言模型就緒",
  "initializing api": "準備辨識…",
  "initialized api": "準備完成",
  "recognizing text": "辨識文字中…",
};

function scanStatus(text, pct) {
  $("#scan-progress").style.display = text ? "block" : "none";
  $("#scan-status").textContent = text || "";
  $("#scan-bar").style.width = (pct != null ? Math.round(pct * 100) : 0) + "%";
}

async function getOcrWorker(lang) {
  if (scanState.worker && scanState.workerLang === lang) return scanState.worker;
  if (scanState.worker) {
    await scanState.worker.terminate().catch(() => {});
    scanState.worker = null;
  }
  const base = new URL(".", location.href).href.replace(/\/$/, "");
  const worker = await Tesseract.createWorker(lang, 1, {
    workerPath: base + "/vendor/worker.min.js",
    corePath: base + "/vendor",
    langPath: base + "/tessdata",
    logger: (m) => scanStatus(OCR_STATUS_ZH[m.status] || m.status, m.progress),
  });
  scanState.worker = worker;
  scanState.workerLang = lang;
  return worker;
}

function fileToCanvas(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const MAX = 1600; // 降低解析度以加快辨識（實測放大小圖反而降低準確率）
      const scale = Math.min(1, MAX / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c);
    };
    img.onerror = () => reject(new Error("無法讀取圖片"));
    img.src = URL.createObjectURL(file);
  });
}

function cleanOcrText(raw) {
  const CJK = "\\u2E80-\\u9FFF\\u3000-\\u30FF\\uF900-\\uFAFF\\uFF00-\\uFFEF";
  const between = new RegExp(`([${CJK}])[ \\t]+(?=[${CJK}])`, "g");
  return raw
    .split("\n")
    .map((line) => line.replace(between, "$1").trim())
    .filter((l) => l)
    .join("\n");
}

function translateScanText() {
  const text = $("#scan-text").value.trim();
  const box = $("#scan-result");
  if (!text) { box.innerHTML = ""; return; }
  const forceLang = scanState.lang === "jpn" ? "ja" : "zh";
  const oneLine = text.replace(/\n+/g, "。");
  const r = translate(oneLine, forceLang);
  renderResult(r, oneLine, box);
  if (r.output && r.output !== oneLine) {
    addHistory(r.lang === "zh" ? { zh: oneLine, ja: r.output, sub: r.sub } : { zh: r.output, ja: oneLine, sub: r.sub });
  }
}

async function runScan(file) {
  if (scanState.busy) return;
  scanState.busy = true;
  const box = $("#scan-result");
  box.innerHTML = "";
  $("#scan-text-wrap").style.display = "none";
  try {
    const canvas = await fileToCanvas(file);
    const preview = $("#scan-preview");
    preview.innerHTML = "";
    canvas.className = "scan-canvas";
    preview.appendChild(canvas);
    const worker = await getOcrWorker(scanState.lang);
    const { data } = await worker.recognize(canvas);
    scanStatus("", null);
    const text = cleanOcrText(data.text || "");
    if (!text) {
      box.appendChild(el("div", "hint", "沒有辨識到文字。請靠近一點、對正焦距、確保光線充足後再試一次。"));
      return;
    }
    $("#scan-text").value = text;
    $("#scan-text-wrap").style.display = "block";
    translateScanText();
  } catch (err) {
    scanStatus("", null);
    box.innerHTML = "";
    box.appendChild(el("div", "hint", "辨識失敗：" + (err && err.message ? err.message : err)));
  } finally {
    scanState.busy = false;
  }
}

for (const id of ["scan-camera", "scan-file"]) {
  $("#" + id).addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) runScan(f);
    e.target.value = "";
  });
}
document.querySelectorAll(".scan-lang-btn").forEach((b) => {
  b.addEventListener("click", () => {
    scanState.lang = b.dataset.lang;
    document.querySelectorAll(".scan-lang-btn").forEach((x) => x.classList.toggle("active", x === b));
    if ($("#scan-text").value.trim()) translateScanText();
  });
});
$("#scan-text").addEventListener("input", () => {
  clearTimeout(scanState._t);
  scanState._t = setTimeout(translateScanText, 400);
});

/* ---------- 離線狀態指示 ---------- */
function updateOnlineBadge() {
  const b = $("#net-badge");
  if (navigator.onLine) { b.textContent = "線上"; b.className = "badge online"; }
  else { b.textContent = "離線可用"; b.className = "badge offline"; }
}
window.addEventListener("online", updateOnlineBadge);
window.addEventListener("offline", updateOnlineBadge);
updateOnlineBadge();

/* ---------- Service Worker 註冊 ---------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

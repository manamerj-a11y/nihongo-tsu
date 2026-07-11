# 日語通 訳 — 離線日文翻譯 App（PWA）

一個**完全離線**運作的中日翻譯手機 App，使用 PWA（漸進式網頁應用）技術：
用手機瀏覽器開啟一次、加入主畫面後，之後**沒有網路也能使用**，就像原生 App 一樣全螢幕執行。

## 功能

| 分頁 | 說明 |
|------|------|
| 🈯 翻譯 | 中↔日雙向翻譯，自動偵測語言方向，顯示假名・羅馬拼音與逐詞對照；阿拉伯數字自動轉成日語讀法（如 `1500` → 千五百／せんごひゃく） |
| 📷 掃描 | 拍照或選相簿照片，**離線 OCR** 辨識日文／中文印刷文字（菜單、招牌、告示）並自動翻譯；辨識結果可手動修正後重新翻譯 |
| 💬 常用句 | 110+ 句旅遊常用句，分為問候寒暄／基本會話／用餐／購物／交通／住宿／觀光／緊急求助／數字時間，可搜尋 |
| 🔤 五十音 | 平假名・片假名對照表（含濁音・半濁音），點擊即發音 |
| ⭐ 收藏 | 收藏常用翻譯與句子，自動保留最近 50 筆翻譯紀錄（存在手機本機） |

其他：🔊 日語真人語音發音（使用手機內建 TTS）、📋 一鍵複製、深色模式自動切換、離線狀態指示。

## 手機安裝方式

### 1. 開啟網址

**https://manamerj-a11y.github.io/nihongo-tsu/**

（push 到 `main` 分支會自動重新部署——見 `.github/workflows/deploy-pages.yml`）

### 2. 加入主畫面

- **iPhone（Safari）**：開啟網址 → 分享按鈕 → 「加入主畫面」
- **Android（Chrome）**：開啟網址 → 右上選單 ⋮ → 「安裝應用程式」／「加入主畫面」

### 3. 離線使用

第一次開啟時 Service Worker 會把整個 App（含詞典）快取到手機。
之後開飛航模式也能翻譯、查句子、看五十音。

> 🔊 發音功能使用手機內建的日文語音合成。iPhone 內建支援；
> Android 部分機型需在「設定 → 系統 → 語言 → 文字轉語音」下載日文語音包後即可離線發音。

## 技術說明

- **零 build**：純 HTML / CSS / JavaScript，不需要 build、無任何外部 CDN
- **離線 OCR**：內建 [Tesseract.js](https://github.com/naptha/tesseract.js)（`vendor/`，Apache-2.0）
  與 tessdata_fast 日文／繁中辨識模型（`tessdata/`，約 3.7 MB gz），照片辨識完全在手機本機執行，不上傳任何資料
- **離線核心**：`sw.js` Service Worker 採 cache-first 策略，所有資源（含 OCR 引擎與模型，共約 12 MB）皆本機快取
- **翻譯引擎**：內建約 250 詞條的中日詞典 + 常用句庫，採「整句比對 → 最長匹配斷詞」演算法，
  未收錄的漢字原樣保留（中日漢字大量共通，通常仍可讀懂），並附逐詞對照與覆蓋率提示
- **資料儲存**：收藏與紀錄存於 `localStorage`，完全不離開手機

## 檔案結構

```
nihongo-tsu/
├── index.html      # UI 與樣式
├── app.js          # 翻譯引擎、OCR 掃描、分頁邏輯、TTS、收藏
├── data.js         # 中日詞典（DICT）、常用句（PHRASES）、五十音（KANA_*）
├── sw.js           # Service Worker（離線快取）
├── manifest.json   # PWA 安裝資訊
├── icons/          # App 圖示
├── vendor/         # Tesseract.js OCR 引擎（含 WASM 核心）
└── tessdata/       # 日文・繁中辨識模型（gzip）
```

## 擴充詞典

直接編輯 `data.js`：

```js
// 加單詞
{ ja: "抹茶", kana: "まっちゃ", romaji: "matcha", zh: ["抹茶"] },

// 加常用句
{ cat: "用餐", zh: "請給我熱茶", ja: "温かいお茶をください", romaji: "atatakai ocha o kudasai" },
```

存檔後把 `sw.js` 裡的 `CACHE` 版本號 `nihongo-tsu-v1` 改成 `v2`，使用者重新整理即可更新。

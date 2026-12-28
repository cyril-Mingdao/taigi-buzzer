/*! 台語線頂答題 — © 2026 詹宗龍（臺中明道中學）保留一切權利。 */
/**
 * core.js — 三個頁面共用：Firebase 初始化、登入、教室碼、班級清單、伺服器時間、小工具。
 *
 * 身分模型：
 *   - 教師：Google 登入，信箱必須在 TEACHERS（與 taigi-quiz 收件程式 CONFIG.TEACHERS 相同）。
 *     真正擋得住的是 database.rules.json 的同一份白名單，這裡只是前端提示。
 *   - 學生：匿名登入（不限學校帳號）。匿名 uid 會存在瀏覽器裡，重新整理身分不變。
 *     學生頁用獨立的 Firebase app 名稱，才不會跟同一台電腦上的教師登入狀態互相覆蓋。
 */

import { spellPoints, spellText, isSpellCode } from './spell.js?v=56';

const SDK = 'https://www.gstatic.com/firebasejs/10.12.5';
/** 網站版本：改版時連同各頁 import 的 ?v= 一起調高，手機才不會讀到快取舊檔 */
export const APP_VERSION = '56';

export const TEACHERS = [
  'cyril@ms.mingdao.edu.tw',
  'peichi.liu@ms.mingdao.edu.tw',
  'suyu.chang@ms.mingdao.edu.tw',
  'mike.hsu@ms.mingdao.edu.tw',
];
export const isTeacherEmail = (email) => TEACHERS.includes(String(email || '').toLowerCase());

/* ── 教室碼：6 碼，去掉 0/O/1/I/L（沿用電子白板的字母表，抄在黑板上不會認錯） ── */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const newRoomId = () => Array.from({ length: 6 }, () => ALPHABET[(Math.random() * ALPHABET.length) | 0]).join('');
export const normalizeRoom = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);

/* ── 班級清單（與 taigi-quiz 的 DEPARTMENTS 一致，另加「其他」給非本校學生） ── */
const range = (prefix, n) => Array.from({ length: n }, (_, i) => prefix + (i + 1));
export const DEPARTMENTS = [
  { name: '高中部', classes: range('高一', 12) },
  { name: '技高部', classes: [...range('商二', 4), ...range('餐二', 3), ...range('廣二', 3), ...range('美二', 2),
    ...range('英二', 2), ...range('訊二', 2), ...range('子二', 2), ...range('觀二', 1)] },
  { name: '國中部', classes: [...range('國一', 20), ...range('國二', 20)] },
  { name: '國際部', classes: ['701', '702', '1001', '1002'] },
];
export const OTHER_CLASS = '其他';

/* ── 教室預設值 ── */
export const DEFAULT_META = {
  phase: 'lobby',        // lobby：大 QR 等人加入；game：進入搶答；ended：活動結束（公開頁顯示頒獎台）
  state: 'idle',         // idle：準備（此時按＝偷跑）；open：開放搶答；locked：鎖定
  round: '1',            // 字串，因為規則裡要跟路徑 $round 比對
  countdownSec: 0,       // 作答／搶答倒數秒數；0 = 不限（老師在設定裡選）
  penaltySec: 3,         // 偷跑鎖幾秒；-1 = 本題不能搶；0 = 不處罰
  groupMode: 'cap',      // none 個人賽｜first 一組只算第一個按的｜each 每人各自計算｜single 一組只限一台手機｜double 一組只限兩台手機｜cap 每組作答數由老師輸入（v34 預設）
  groupCap: 2,           // v34：每組允許幾台手機作答（groupMode 'cap' 時使用，預設 2）
  groupCount: 8,         // v33 預設 8 組
  joinMode: 'approve',   // approve 老師核准｜auto 自動核准
  qtype: 'abcd',         // v35 預設選擇 A–D。buzz 搶答（比速度，搶到者口頭回答，老師按 ✓／✗）｜tf 是非｜ab 選擇 A–B｜abcd 選擇 A–D｜af 選擇 A–F｜aj 選擇 A–J｜spell 拼音（聲母＋韻母＋聲調）｜sort 排序（1–6 排順序）
  wrongPts: 0,           // 搶答答錯扣幾分（0 或負數）
  // answer：是非／選擇題老師選的標準答案（未公布時不存在）
};
export const QTYPES = { buzz: '搶答', tf: '是非', ab: '選擇 A–B', abcd: '選擇 A–D', af: '選擇 A–F', aj: '選擇 A–J', spell: '拼音', sort: '排序 1–6' };
/** 作答題（是非／選擇／拼音）：學生寫 answers，老師公布標準答案後計分。 */
export const isChoice = (m) => m.qtype !== 'buzz';
/** 拼音題：學生選聲母＋韻母＋聲調，答案存成 ts|iah|8（見 spell.js）。 */
export const isSpell = (m) => m.qtype === 'spell';
/** 排序題（v27，沿用「排序舉牌」網頁）：學生把 1–6 色塊拖曳排好順序（v28 起可按 ✖ 移除不要的選項），答案存成 1～6 碼數字串，例如 315264、3152；全對才給分。
    正解可以不只一種：標準答案存成逗號分隔，例如 315264,315246，學生符合其中任一個就算對。 */
export const isSort = (m) => m.qtype === 'sort';
export const SORT_N = 6;
/** 排序舉牌網頁的 1–6 色塊顏色（底色、字色）。 */
export const SORT_COLORS = { 1: ['#e74c3c', '#fff'], 2: ['#3498db', '#fff'], 3: ['#2ecc71', '#fff'], 4: ['#f1c40f', '#333'], 5: ['#9b59b6', '#fff'], 6: ['#1abc9c', '#fff'] };
/** 是不是合法的排序答案：1～6 個 1–6 的數字、不重複（v28 起可以移除部分選項）。 */
export const isSortCode = (c) => typeof c === 'string' && c.length >= 1 && c.length <= SORT_N && /^[1-6]+$/.test(c) && new Set(c).size === c.length;
/** 排序答案的小色塊（mark：與標準答案逐位比對，位置對的打勾樣式、不對的變暗）。 */
export function sortChipsHTML(c, { key = null, cls = '' } = {}) {
  if (key && String(key).includes(',')) key = closestKey(c, key);
  return `<span class="sort-chips ${cls}">${String(c).split('').map((d, i) => {
    const [bg, fg] = SORT_COLORS[d] || ['#555', '#fff'];
    const off = key && key[i] !== d ? ' off' : '';
    return `<span class="sc${off}" style="background:${bg};color:${fg}">${d}</span>`;
  }).join('')}</span>`;
}
/** 多個正解時，挑跟學生答案位置相同最多的那一個來比對（標出哪幾格放錯）。 */
export function closestKey(c, key) {
  const same = (k) => k.split('').filter((d, i) => c[i] === d).length;
  return String(key).split(',').reduce((best, k) => (same(k) > same(best) ? k : best));
}
/** 有「單選／複選」之分的題型：選擇題（是非、拼音除外）。 */
const hasMode = (m) => isChoice(m) && m.qtype !== 'tf' && !isSpell(m) && !isSort(m);
/** 複選：選擇題（是非題除外）且 meta.multi 為 true。答案存成排序後的字母串，例如 "AC"；全對才給分。 */
export const isMulti = (m) => !!m.multi && hasMode(m);
/** 題型標籤：選擇題後面標「單選／複選」。 */
export const qtypeLabel = (m) => `${QTYPES[m.qtype] || ''}${hasMode(m) ? (isMulti(m) ? '・複選' : '・單選') : ''}`;
/** 各題型的選項；舊版 qtype 'answer' 依 options 欄位相容。 */
export function optionList(m) {
  if (m.qtype === 'tf') return ['O', 'X'];
  if (m.qtype === 'ab') return ['A', 'B'];
  if (m.qtype === 'abcd') return ['A', 'B', 'C', 'D'];
  if (m.qtype === 'af') return ['A', 'B', 'C', 'D', 'E', 'F'];
  if (m.qtype === 'aj') return 'ABCDEFGHIJ'.split('');
  if (m.qtype === 'answer') return m.options === 'OX' ? ['O', 'X'] : String(m.options || 'ABCD').split('');
  return [];
}

/* ── 計分：答對 10 分；是非／選擇題答對者依交卷先後再加 +5、+4、+3、+2、+1 ── */
export const CORRECT_PTS = 10;
export const SPEED_BONUS = [5, 4, 3, 2, 1];
/** 學生答案 c 是否符合標準答案 key（排序題的 key 可能是逗號分隔的多個正解；其他題型不含逗號，等同 c === key）。 */
export const answerMatches = (c, key) => !!key && String(key).split(',').includes(c);
/** 某一題的得分表 { uid: 分數 }（key＝標準答案；answers＝{ uid: { c, at } }）。 */
export function choicePoints(answers, key) {
  const pts = {};
  if (!key) return pts;
  Object.entries(answers || {})
    .filter(([, a]) => a && answerMatches(a.c, key))
    .sort((a, b) => a[1].at - b[1].at || (a[0] < b[0] ? -1 : 1))
    .forEach(([uid], i) => { pts[uid] = CORRECT_PTS + (SPEED_BONUS[i] || 0); });
  return pts;
}
/** 依題型計分：拼音題聲母、韻母、聲調分開給分（spell.js），其餘題型全對才給分。 */
export const roundPoints = (m, answers, key) => (isSpell(m) ? spellPoints : choicePoints)(answers, key);

/** 成績存到 Google 雲端硬碟用的 Apps Script 網頁應用程式網址（apps-script/Code.gs 部署後填入）。 */
export const SAVE_ENDPOINT = 'https://script.google.com/macros/s/AKfycbzkrq6hIPQiatK3I03FvGaifjOWV7mBowm_8bJWkm7vm-GndJeTx7jyHB2lvwarwn1P6Q/exec';
export const optionText = (c) => (String(c).includes(',') ? String(c).split(',').map(optionText).join(' 或 ')
  : isSpellCode(c) ? spellText(c) : isSortCode(c) ? c.split('').join('→') : { O: '⭕', X: '❌' }[c] || c);
export const GROUP_MODES = {
  none: '個人賽（不分組）',
  first: '分組：一組只算第一個按的人',
  each: '分組：每人各自計算',
  single: '分組：一組只限一台手機',
  double: '分組：一組只限兩台手機',
  cap: '分組：每組作答數自訂',
};
/** 一組最多幾台手機（single 1 台、double 2 台；其他模式不限）。 */
export const GROUP_CAP = { single: 1, double: 2 };
export const groupCap = (m) => (m.groupMode === 'cap' ? Math.max(1, Number(m.groupCap) || 2) : GROUP_CAP[m.groupMode] || 0);
/** 以「組」為計分與搶答單位的模式：同組只算最早按的一筆、排行榜以組加總。 */
export const groupScored = (m) => ['first', 'single', 'double', 'cap'].includes(m.groupMode);
export const PENALTIES = { 0: '不處罰', 3: '鎖 3 秒', 5: '鎖 5 秒', '-1': '本題不能搶' };

/* ── Firebase ── */
let fb = null;
export async function loadFirebase({ appName } = {}) {
  // 本機測試：?mock=1 改用 tests/mock-firebase.js（tests/ 不部署，正式站上這段不會生效）
  try {
    const q = new URL(location.href).searchParams.get('mock');
    if (q === '1') localStorage.setItem('buzz.mock', '1');
    if (q === '0') localStorage.removeItem('buzz.mock');
    if (localStorage.getItem('buzz.mock') === '1') {
      const { createMock } = await import('../tests/mock-firebase.js');
      fb = createMock(appName || 'default');
      return fb;
    }
  } catch {}
  let cfg;
  try {
    cfg = await import('../config/firebase-config.js?v=19');
  } catch {
    throw Object.assign(new Error('NO_CONFIG'), { code: 'NO_CONFIG' });
  }
  const [appMod, authMod, dbMod] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-database.js`),
  ]);
  const app = appMod.initializeApp(cfg.firebaseConfig, appName || '[DEFAULT]');
  const auth = authMod.getAuth(app);
  const db = dbMod.getDatabase(app);
  fb = { app, auth, db, ...authMod, ...dbMod };

  // 伺服器時間差：倒數與偷跑鎖定都以伺服器時間計，避免學生手機時鐘不準
  fb.onValue(fb.ref(db, '.info/serverTimeOffset'), (s) => { serverOffset = s.val() || 0; });
  return fb;
}
let serverOffset = 0;
export const serverNow = () => Date.now() + serverOffset;

/** 等第一次 auth 狀態回報（含從瀏覽器還原的登入）。 */
export function currentUser() {
  return new Promise((resolve) => {
    const off = fb.onAuthStateChanged(fb.auth, (u) => { off(); resolve(u); });
  });
}

/** 存成績前重新驗證一次教師身分，取得 Google access token（Apps Script 用它確認是教師）。 */
export async function googleAccessToken() {
  const provider = new fb.GoogleAuthProvider();
  provider.addScope('email');
  provider.setCustomParameters({ login_hint: fb.auth.currentUser.email || '' });
  const res = await fb.reauthenticateWithPopup(fb.auth.currentUser, provider);
  const cred = fb.GoogleAuthProvider.credentialFromResult(res);
  return cred && cred.accessToken;
}

export async function googleSignIn() {
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ hd: 'ms.mingdao.edu.tw', prompt: 'select_account' });
  // 只用彈出視窗：轉址登入在 github.io ≠ firebaseapp.com 時會被瀏覽器的第三方儲存限制吃掉登入結果
  return (await fb.signInWithPopup(fb.auth, provider)).user;
}

export function authErrorText(e) {
  const c = e && e.code;
  if (c === 'auth/popup-closed-by-user') return '登入視窗被關掉了，再按一次試試。';
  if (c === 'auth/popup-blocked') return '瀏覽器擋住了登入視窗，請允許此網站的彈出式視窗後再按一次。';
  if (c === 'auth/unauthorized-domain') return `這個網址還沒加進 Firebase「已授權網域」：${location.hostname}`;
  if (c === 'auth/operation-not-allowed') return 'Firebase Console 還沒啟用這種登入方式（Authentication → Sign-in method）。';
  if (c === 'auth/admin-restricted-operation') return 'Firebase Console 還沒啟用「匿名」登入（Authentication → Sign-in method → 匿名）。';
  if (c === 'PERMISSION_DENIED' || /permission/i.test(e && e.message)) return '資料庫拒絕這個動作（權限不足）。';
  return `發生錯誤：${(e && (e.code || e.message)) || e}`;
}

/* ── 小工具 ── */
export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const groupLabel = (g) => (g ? `第 ${g} 組` : '');
/** 教室班級名稱（老師建房時輸入）；去掉檔名不能用的字元。 */
export const cleanClassName = (v) => String(v || '').replace(/[\\/:*?"<>|\r\n]/g, '').trim().slice(0, 20);
/** 民國日期，例如 1151014 */
export const rocDate = (d = new Date()) => `${d.getFullYear() - 1911}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
export const playerLabel = (p) => [p.cls && p.cls !== OTHER_CLASS ? p.cls : '', p.name].filter(Boolean).join(' ');
/** v37：從「5號 王小明」取出座號（沒有座號回傳 Infinity，排在最後）。 */
export const seatOf = (p) => { const mt = /^(\d{1,2})號 /.exec(String(p?.name || '')); return mt ? Number(mt[1]) : Infinity; };
/** v37：依 組別 → 座號 → 加入時間 排序（沒有組別的排最後）。用在 [uid, player] 陣列。 */
export const byGroupSeat = (a, b) => (Number(a[1].group) || Infinity) - (Number(b[1].group) || Infinity)
  || seatOf(a[1]) - seatOf(b[1]) || (a[1].joinedAt || 0) - (b[1].joinedAt || 0);
/** v41：個人模式（不分組）只依 座號 → 加入時間 排序；分組時用 byGroupSeat。 */
export const bySeat = (a, b) => seatOf(a[1]) - seatOf(b[1]) || (a[1].joinedAt || 0) - (b[1].joinedAt || 0);
export const playerSorter = (m) => (m && m.groupMode === 'none' ? bySeat : byGroupSeat);

export function toast(msg, ms = 2600) {
  let box = $('#toast');
  if (!box) { box = document.createElement('div'); box.id = 'toast'; document.body.appendChild(box); }
  box.textContent = msg;
  box.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => box.classList.remove('show'), ms);
}

/**
 * 頁內對話框，取代瀏覽器的 confirm()／prompt()（那種「網站顯示」視窗會被部分瀏覽器封鎖或勾選停用）。
 * 回傳 Promise：確認框 → true/false；有 input 時 → 輸入字串或 null（取消）。
 * v38：alt＝第三個按鈕文字，按下回傳 'alt'（altDanger 為紅色）。
 */
export function ask({ title = '', message = '', ok = '確定', cancel = '取消', danger = false, input = null, maxlength = 20, alt = '', altDanger = false } = {}) {
  return new Promise((resolve) => {
    const m = document.createElement('div');
    m.className = 'modal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.innerHTML = `
      <div class="card dialog">
        ${title ? `<h3>${esc(title)}</h3>` : ''}
        ${message ? `<p>${esc(message)}</p>` : ''}
        ${input != null ? `<input class="dlg-input" maxlength="${maxlength}" value="${esc(input)}" autocomplete="off">` : ''}
        <div class="dlg-actions">
          <button class="btn" data-r="0">${esc(cancel)}</button>
          ${alt ? `<button class="btn ${altDanger ? 'btn-danger' : ''}" data-r="2">${esc(alt)}</button>` : ''}
          <button class="btn ${danger ? 'btn-danger' : 'btn-yellow'}" data-r="1">${esc(ok)}</button>
        </div>
      </div>`;
    const inp = m.querySelector('.dlg-input');
    const done = (v) => { document.removeEventListener('keydown', onKey, true); m.remove(); resolve(v); };
    const yes = () => done(inp ? inp.value : true);
    const no = () => done(inp ? null : false);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); no(); }
      if (e.key === 'Enter') { e.preventDefault(); yes(); }
    };
    m.addEventListener('click', (e) => {
      if (e.target === m) return no();
      const b = e.target.closest('[data-r]');
      if (b && b.dataset.r === '2') return done('alt');
      if (b) (b.dataset.r === '1' ? yes : no)();
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(m);
    if (inp) { inp.focus(); inp.select(); } else m.querySelector('[data-r="1"]').focus();
  });
}

/** 沒有 config/firebase-config.js 時顯示設定說明。 */
export function showSetupNeeded(root) {
  root.innerHTML = `
    <div class="card center narrow">
      <h2>尚未設定 Firebase</h2>
      <p>請把 <code>config/firebase-config.example.js</code> 複製成 <code>config/firebase-config.js</code>，
      填入 Firebase 專案設定，並把 <code>database.rules.json</code> 貼到 Realtime Database 規則。
      詳細步驟見 README.md。</p>
    </div>`;
}

/**
 * 搶答順序：依伺服器時間排序；分組模式 first/single/double 時同組只留最早的一筆。
 * 回傳 [{ uid, at, player, unit }]，unit 是畫面顯示與計分的單位名稱。
 */
export function rankBuzzes(buzzes, players, meta) {
  const list = Object.entries(buzzes || {})
    .filter(([uid]) => players[uid])       // 被移除的人不列入（也不佔同組名額）
    .map(([uid, b]) => ({ uid, at: b.at, player: players[uid] }))
    .sort((a, b) => a.at - b.at || (a.uid < b.uid ? -1 : 1));
  const grouped = groupScored(meta);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const g = grouped && item.player.group ? item.player.group : 0;
    if (g) {
      if (seen.has(g)) continue;
      seen.add(g);
    }
    out.push(item);
  }
  return out;
}

/** v53：被老師移除的學生改存成 players/gone_{原 uid}（approved:false），分數與作答仍算進小組並寫進成績檔。
    讀教室資料時一律先用 splitPlayers 分開，名單、名額、核准都只看 players。 */
export const GONE = 'gone_';
/** v55：小組換算的最低／最高分存在 players/cfg_scale 的 name（例 '60~100'），投影頁、手機遙控、成績檔共用同一組數字；
    放在 players 底下是因為現行 Firebase 規則不允許 meta 加新欄位。它不是學生，splitPlayers 會挑出來。 */
export const SCALE_KEY = 'cfg_scale';
export const DEFAULT_SCALE = { lo: 60, hi: 100 };
export const validScale = (lo, hi) => Number.isInteger(lo) && Number.isInteger(hi) && lo >= 0 && hi <= 100 && lo <= hi;
export function splitPlayers(all) {
  const players = {}, removed = {};
  let scale = DEFAULT_SCALE;
  for (const [k, p] of Object.entries(all || {})) {
    if (k === SCALE_KEY) {
      const [lo, hi] = String(p.name || '').split('~').map(Number);
      if (validScale(lo, hi)) scale = { lo, hi };
    } else if (k.startsWith(GONE)) removed[k.slice(GONE.length)] = p; else players[k] = p;
  }
  return { players, removed, scale };
}

/** v53：小組總分 → 換算分數（線性）：最低分的組＝lo，最高分的組＝hi，四捨五入到整數；各組同分時都給 hi。
    totals＝{ 組別: 總分 }，回傳 { 組別: 換算分數 }。 */
export function scaleGroups(totals, lo, hi) {
  const v = Object.values(totals);
  const min = Math.min(...v), max = Math.max(...v);
  return Object.fromEntries(Object.entries(totals).map(([g, t]) => [g, max === min ? hi : Math.round(lo + ((t - min) / (max - min)) * (hi - lo))]));
}

/** 排行榜：分組模式（each 除外）以組加總，其餘以個人計。removed＝被移除者，分組時分數仍算在該組。 */
export function leaderboard(players, meta, removed = {}) {
  const byGroup = groupScored(meta);
  const units = new Map();
  for (const [uid, p] of Object.entries(players || {})) {
    if (!p.approved) continue;
    const key = byGroup && p.group ? `g${p.group}` : uid;
    const name = byGroup && p.group ? groupLabel(p.group) : playerLabel(p);
    const u = units.get(key) || { key, name, score: 0, members: [] };
    u.score += p.score || 0;
    u.members.push(p);
    units.set(key, u);
  }
  if (byGroup) for (const p of Object.values(removed)) {
    if (!p.group || !p.score) continue;
    const key = `g${p.group}`;
    const u = units.get(key) || { key, name: groupLabel(p.group), score: 0, members: [] };
    u.score += p.score;
    units.set(key, u);
  }
  // v37：成員依座號排序，存成「5號 王小明」字串供名次顯示
  for (const u of units.values()) u.members = u.members.sort((a, b) => seatOf(a) - seatOf(b)).map((p) => p.name);
  return [...units.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'zh-Hant'));
}

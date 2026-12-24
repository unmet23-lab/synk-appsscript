'use strict';
/**
 * 틱톡 9개 채널 댓글 소통 — 프로필 정본 · 시각 해석 · 결정적 댓글 키 · Ego 스크립트(수집 · 안전 답글) 생성과 실행(2026-12-08).
 *
 * 실측 화면: https://www.tiktok.com/tiktokstudio/comment (2026-12-09 Profile 8 라이브 실측 선택자).
 * 안전 원칙
 *   - 화면에 들어가면 먼저 페이지 안에서 /passport/web/account/info/의 username을 읽어 기대 핸들과 다르면 아무것도 읽거나 쓰지 않는다.
 *   - 답글은 「답글 없음」 필터를 건 뒤 (작성자, 본문)이 정확히 하나로 맞을 때만 단다. 둘 이상이면 영상 설명 머리까지 대 보고,
 *     그래도 하나가 아니면 AMBIGUOUS_COMMENT로 멈춘다(엉뚱한 댓글에 답글을 다는 사고를 막는다).
 *   - 틱톡 답글 입력창은 maxlength 150(유니코드 코드포인트)이라 넘는 답글은 자르지 않고 만들지도 않는다.
 *   - 핸들 · 작성자 · 본문 · 답글 같은 동적 문자열은 모두 JSON.stringify로만 스크립트에 넣는다(코드 주입 차단).
 *   - 제출 단추를 누른 뒤에 생긴 오류는 올라갔는지 알 수 없으므로 늘 uncertain: true로 돌려 다시 보내지 않게 한다.
 */
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const STUDIO_COMMENT_URL = 'https://www.tiktok.com/tiktokstudio/comment';
const RESULT_MARKER = '__TIKTOK_RESULT__';
const TIKTOK_MAX_REPLY_CHARS = 150;
const DEFAULT_TIMEOUT_MS = 120_000;

/** Ego 전용 프로필 9개 정본(핸들 · 페르소나) */
const TIKTOK_PROFILES = Object.freeze([
  { profileId: 'Profile 8', handle: 'synk.mn', personaId: 'lab-mn' },
  { profileId: 'Profile 9', handle: 'synklab.mm', personaId: 'lab-mm' },
  { profileId: 'Profile 10', handle: 'synkbrief', personaId: 'synkbrief' },
  { profileId: 'Profile 11', handle: 'synklab.vn', personaId: 'lab-vn' },
  { profileId: 'Profile 12', handle: 'synklab.mx', personaId: 'lab-mx' },
  { profileId: 'Profile 13', handle: 'synklab.kz', personaId: 'lab-kz' },
  { profileId: 'Profile 14', handle: 'synklab.th', personaId: 'lab-th' },
  { profileId: 'Profile 15', handle: 'synklab.id', personaId: 'lab-id' },
  { profileId: 'Profile 24', handle: 'synklab.kh', personaId: 'lab-kh' },
].map((p) => Object.freeze(p)));

/** 핸들 비교 열쇠 — 앞의 @ · 공백 · 대소문자만 맞춘다(「.」 · 「_」은 남긴다) */
const handleKey = (s) => String(s ?? '').normalize('NFKC').trim().toLowerCase().replace(/^@+/, '');

/** 핸들(@ 있어도 됨) 또는 Ego 프로필 id → 정본 항목(없으면 null) */
function resolveProfile(handleOrProfileId) {
  const raw = String(handleOrProfileId ?? '').trim();
  if (!raw) return null;
  const byProfile = TIKTOK_PROFILES.find((p) => p.profileId.toLowerCase() === raw.toLowerCase());
  if (byProfile) return byProfile;
  const k = handleKey(raw);
  return TIKTOK_PROFILES.find((p) => p.handle === k) || null;
}

const 코드포인트수 = (text) => [...String(text ?? '')].length;
/** 틱톡 답글 길이 — 비어 있지 않고 코드포인트 150자 이하 */
function fitsTikTokLimit(text) {
  const n = 코드포인트수(text);
  return n > 0 && n <= TIKTOK_MAX_REPLY_CHARS;
}

// ───────── 시각 ─────────

const 단위ms = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 7 * 86_400_000 };
const 영어단위 = (u) => {
  const x = u.toLowerCase();
  if (/^(s|sec|secs|second|seconds)$/.test(x)) return 's';
  if (/^(m|min|mins|minute|minutes)$/.test(x)) return 'm';
  if (/^(h|hr|hrs|hour|hours)$/.test(x)) return 'h';
  if (/^(d|day|days)$/.test(x)) return 'd';
  if (/^(w|wk|wks|week|weeks)$/.test(x)) return 'w';
  return null;
};
const 한국어단위 = { 초: 's', 분: 'm', 시간: 'h', 일: 'd', 주: 'w' };
// 날짜만 보이는 댓글은 어느 시간대인지 모른다 — 가장 이른 시간대(UTC+14)의 그날 0시로 잡아 72시간 창을 넉넉히 넘기게 한다(fail-closed)
const 가장이른시간대ms = 14 * 3_600_000;

function 날짜시각(y, m, d) {
  const t = Date.UTC(y, m - 1, d);
  const v = new Date(t);
  if (v.getUTCFullYear() !== y || v.getUTCMonth() !== m - 1 || v.getUTCDate() !== d) return null; // 2월 30일 같은 날짜
  return t - 가장이른시간대ms;
}

/**
 * 틱톡 스튜디오의 상대 · 절대 시각 글 → ISO 문자열. 읽지 못하면 null(그 댓글은 자동 게시하지 않는다).
 *   Just now · 방금 · 방금 전 → nowMs / 41m ago · 2h ago · 3d ago · 1w ago · 41분 전 · 2시간 전 → 정확한 시각
 *   2026-12-08 · 2026.12.08 · 12-8 · 12-08(올해, 미래면 작년)
 */
function parseRelativeTime(raw, nowMs = Date.now()) {
  if (!Number.isFinite(nowMs)) return null;
  const s = String(raw ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (/^(just now|now|방금|방금 전|방금전)$/i.test(s)) return new Date(nowMs).toISOString();
  let m = /^(\d{1,4}) ?([a-z]+) ago$/i.exec(s);
  if (m) {
    const u = 영어단위(m[2]);
    return u ? new Date(nowMs - Number(m[1]) * 단위ms[u]).toISOString() : null;
  }
  m = /^(\d{1,4}) ?(초|분|시간|일|주) ?전$/.exec(s);
  if (m) return new Date(nowMs - Number(m[1]) * 단위ms[한국어단위[m[2]]]).toISOString();
  m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(s);
  if (m) {
    const t = 날짜시각(Number(m[1]), Number(m[2]), Number(m[3]));
    return t === null ? null : new Date(t).toISOString();
  }
  m = /^(\d{1,2})[-./](\d{1,2})\.?$/.exec(s);
  if (m) {
    const year = new Date(nowMs).getUTCFullYear();
    let t = 날짜시각(year, Number(m[1]), Number(m[2]));
    // 올해로 읽은 날짜가 지금보다 앞서면 작년 댓글이다(날짜시각은 이미 UTC+14 자정이라 t > nowMs면 지구 어디서도 미래다)
    if (t !== null && t > nowMs) t = 날짜시각(year - 1, Number(m[1]), Number(m[2]));
    return t === null ? null : new Date(t).toISOString();
  }
  return null;
}

/**
 * 틱톡 상대·절대 시각의 보수적 최대 경과 ms(상한).
 * 틱톡은 내림(floor)으로 표시하므로 `1d ago`는 최대 48시간, `2d ago`는 최대 72시간, `3d ago`는 최대 96시간으로 본다.
 * 읽지 못하면 null.
 */
function parseMaxAgeMs(raw, nowMs = Date.now()) {
  if (!Number.isFinite(nowMs)) return null;
  const s = String(raw ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (/^(just now|now|방금|방금 전|방금전)$/i.test(s)) return 60_000;
  let m = /^(\d{1,4}) ?([a-z]+) ago$/i.exec(s);
  if (m) {
    const u = 영어단위(m[2]);
    return u ? (Number(m[1]) + 1) * 단위ms[u] : null;
  }
  m = /^(\d{1,4}) ?(초|분|시간|일|주) ?전$/.exec(s);
  if (m) return (Number(m[1]) + 1) * 단위ms[한국어단위[m[2]]];
  const iso = parseRelativeTime(s, nowMs);
  return iso ? Math.max(0, nowMs - Date.parse(iso)) : null;
}

// ───────── 댓글 키 ─────────

/** 같은 댓글에 두 번 답하지 않도록 정하는 결정적 키 → tiktok:<handle>:<16-hex> */
function commentKey(handle, author, text, videoCaptionPrefix = '') {
  const 원문 = `${handleKey(author)}\0${String(text ?? '').trim()}\0${String(videoCaptionPrefix ?? '').trim().slice(0, 60)}`;
  const hex = crypto.createHash('sha256').update(원문, 'utf8').digest('hex').slice(0, 16);
  return `tiktok:${handleKey(handle)}:${hex}`;
}

/** 본문 해시(16-hex) — 원문을 원장에 남기지 않고 영상 설명 수정 뒤 unknown·sending 재전송만 막는 데 쓴다 */
function textHash(text) {
  return crypto.createHash('sha256').update(String(text ?? '').trim(), 'utf8').digest('hex').slice(0, 16);
}

// ───────── Ego 안에서 도는 코드 ─────────
// 아래 함수들은 toString으로 스크립트에 넣는다. 바깥 이름을 쓰지 않고, 페이지 함수(페이지…)는 p.evaluate로 브라우저에서 돈다.

/* eslint-disable no-undef */
async function 에고계정확인(p, expected) {
  const info = await p.evaluate(async () => {
    try {
      const r = await fetch('/passport/web/account/info/', { credentials: 'include' });
      const j = await r.json().catch(() => null);
      const d = (j && j.data) || {};
      return { username: typeof d.username === 'string' ? d.username : '', userId: d.user_id_str != null ? String(d.user_id_str) : '' };
    } catch (e) {
      return { username: '', userId: '' };
    }
  });
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/^@+/, '');
  if (!info || !norm(info.username)) return { ok: false, errorCode: 'NOT_LOGGED_IN' };
  if (norm(info.username) !== norm(expected)) return { ok: false, errorCode: 'ACCOUNT_MISMATCH' };
  return { ok: true, userId: info.userId };
}

async function 에고화면대기(p) {
  for (let i = 0; i < 36; i += 1) {
    const ready = await p.evaluate(() => {
      if (document.readyState === 'loading') return false;
      if (document.querySelector('[data-tt="components_CommentCell_FlexColumn"]')) return true;
      if (document.querySelector('[data-tt="components_Popover_Container_14"]')) return true;
      if (String(location.pathname || '').includes('/login')) return true;
      const txt = String((document.body && document.body.innerText) || '');
      return /No comments|댓글이 없|All comments|모든 댓글|Log in|로그인/i.test(txt);
    }).catch(() => false);
    if (ready) {
      await p.waitForTimeout(1000);
      return true;
    }
    await p.waitForTimeout(500);
  }
  return false;
}

async function 에고누르기(p, sel) {
  const cssSel = sel.startsWith('css:') ? sel : 'css:' + sel;
  const rawSel = sel.replace(/^css:/, '');
  try {
    await p.click(cssSel, { timeout: 5000 });
    return true;
  } catch (e) {
    // 필터 · 답글 열기 단추만 이 길로 다시 누른다(제출 단추는 이 함수를 쓰지 않는다)
    return p.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; el.click(); return true; }, rawSel).catch(() => false);
  }
}

async function 에고미답변필터(p) {
  const 표시 = await p.evaluate(() => {
    const clean = (e) => String(e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim();
    const 가장안쪽 = (re) => {
      const c = Array.from(document.querySelectorAll('button, [role="button"], div, span')).filter((e) => re.test(clean(e)));
      return c.filter((e) => !c.some((o) => o !== e && e.contains(o)));
    };
    document.querySelectorAll('[data-synk-filter]').forEach((e) => e.removeAttribute('data-synk-filter'));
    let t = document.querySelector('[data-tt="components_Popover_Container_14"]');
    if (!t) t = 가장안쪽(/^(All comments|모든 댓글)$/i)[0] || null;
    if (!t) return { found: false };
    t.setAttribute('data-synk-filter', 'trigger');
    return { found: true, text: clean(t) };
  });
  const 답글없음 = /(Not replied|답글 없음|미답변)/i;
  if (!표시 || !표시.found) return { applied: false, reason: 'trigger_missing' };
  if (답글없음.test(표시.text) && !/(All comments|모든 댓글)/i.test(표시.text)) return { applied: true, already: true };
  await 에고누르기(p, '[data-synk-filter="trigger"]');
  await p.waitForTimeout(800);
  const 고름 = await p.evaluate(() => {
    const clean = (e) => String(e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim();
    const 보임 = (e) => e.getClientRects().length > 0;
    const c = Array.from(document.querySelectorAll('*')).filter((e) => /^(Not replied|답글 없음|미답변)$/i.test(clean(e)) && 보임(e) && !e.closest('[data-synk-filter="trigger"]'));
    const leaf = c.filter((e) => !c.some((o) => o !== e && e.contains(o)));
    if (!leaf.length) return false;
    leaf[0].setAttribute('data-synk-filter', 'option');
    return true;
  });
  if (!고름) return { applied: false, reason: 'option_missing' };
  await 에고누르기(p, '[data-synk-filter="option"]');
  await p.waitForTimeout(2000);
  const 지금 = await p.evaluate(() => {
    const t = document.querySelector('[data-tt="components_Popover_Container_14"]') || document.querySelector('[data-synk-filter="trigger"]');
    return t ? String(t.innerText || t.textContent || '').replace(/\s+/g, ' ').trim() : '';
  });
  const applied = 답글없음.test(지금) && !/(All comments|모든 댓글)/i.test(지금);
  return applied ? { applied: true } : { applied: false, reason: 'not_confirmed' };
}

function 에고시각해석(raw, nowMs) {
  if (!Number.isFinite(nowMs)) return null;
  const s = String(raw ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (/^(just now|now|방금|방금 전|방금전)$/i.test(s)) return new Date(nowMs).toISOString();
  const 단위 = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 7 * 86_400_000 };
  let m = /^(\d{1,4}) ?([a-z]+) ago$/i.exec(s);
  if (m) {
    const x = m[2].toLowerCase();
    const u = /^(s|sec|secs|second|seconds)$/.test(x) ? 's'
      : /^(m|min|mins|minute|minutes)$/.test(x) ? 'm'
      : /^(h|hr|hrs|hour|hours)$/.test(x) ? 'h'
      : /^(d|day|days)$/.test(x) ? 'd'
      : /^(w|wk|wks|week|weeks)$/.test(x) ? 'w' : null;
    return u ? new Date(nowMs - Number(m[1]) * 단위[u]).toISOString() : null;
  }
  m = /^(\d{1,4}) ?(초|분|시간|일|주) ?전$/.exec(s);
  if (m) {
    const k = { 초: 's', 분: 'm', 시간: 'h', 일: 'd', 주: 'w' }[m[2]];
    return new Date(nowMs - Number(m[1]) * 단위[k]).toISOString();
  }
  const 날짜 = (y, mo, d) => {
    const t = Date.UTC(y, mo - 1, d);
    const v = new Date(t);
    if (v.getUTCFullYear() !== y || v.getUTCMonth() !== mo - 1 || v.getUTCDate() !== d) return null;
    return t - 14 * 3_600_000;
  };
  m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(s);
  if (m) {
    const t = 날짜(Number(m[1]), Number(m[2]), Number(m[3]));
    return t === null ? null : new Date(t).toISOString();
  }
  m = /^(\d{1,2})[-./](\d{1,2})\.?$/.exec(s);
  if (m) {
    const year = new Date(nowMs).getUTCFullYear();
    let t = 날짜(year, Number(m[1]), Number(m[2]));
    if (t !== null && t > nowMs) t = 날짜(year - 1, Number(m[1]), Number(m[2]));
    return t === null ? null : new Date(t).toISOString();
  }
  return null;
}

function 에고최대경과ms(raw, nowMs) {
  if (!Number.isFinite(nowMs)) return null;
  const s = String(raw ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (/^(just now|now|방금|방금 전|방금전)$/i.test(s)) return 60_000;
  const 단위 = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 7 * 86_400_000 };
  let m = /^(\d{1,4}) ?([a-z]+) ago$/i.exec(s);
  if (m) {
    const x = m[2].toLowerCase();
    const u = /^(s|sec|secs|second|seconds)$/.test(x) ? 's'
      : /^(m|min|mins|minute|minutes)$/.test(x) ? 'm'
      : /^(h|hr|hrs|hour|hours)$/.test(x) ? 'h'
      : /^(d|day|days)$/.test(x) ? 'd'
      : /^(w|wk|wks|week|weeks)$/.test(x) ? 'w' : null;
    return u ? (Number(m[1]) + 1) * 단위[u] : null;
  }
  m = /^(\d{1,4}) ?(초|분|시간|일|주) ?전$/.exec(s);
  if (m) {
    const k = { 초: 's', 분: 'm', 시간: 'h', 일: 'd', 주: 'w' }[m[2]];
    return (Number(m[1]) + 1) * 단위[k];
  }
  const iso = 에고시각해석(s, nowMs);
  return iso ? Math.max(0, nowMs - Date.parse(iso)) : null;
}

async function 에고댓글해시(row) {
  if (!globalThis.crypto || !globalThis.crypto.subtle) return '';
  const author = String(row.author || '').normalize('NFKC').trim().toLowerCase().replace(/^@+/, '');
  const 원문 = `${author}\0${String(row.text || '').trim()}\0${String(row.caption || '').trim().slice(0, 60)}`;
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(원문));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/** 페이지 함수: 댓글 행을 읽는다. target을 주면 정확히 맞는 행의 답글 단추에 표시를 달고 결과만 돌려준다. */
function 페이지댓글(target) {
  const clean = (e) => (e ? String(e.innerText || e.textContent || '').trim() : '');
  const norm = (s) => String(s || '').normalize('NFKC').trim().toLowerCase().replace(/^@+/, '');
  const cells = Array.from(document.querySelectorAll('[data-tt="components_CommentCell_FlexColumn"]')).filter((c) => clean(c));
  const rows = cells.map((c, i) => {
    const a = c.querySelector('a[data-tt="components_MessageCell_a"]');
    const href = a ? String(a.getAttribute('href') || '') : '';
    const hm = /\/@([^/?#]+)/.exec(href);
    let fromHref = '';
    if (hm) { try { fromHref = decodeURIComponent(hm[1]); } catch (e) { fromHref = hm[1]; } }
    const author = (fromHref || clean(a)).replace(/^@+/, '');
    const timeRaw = clean(c.querySelector('span[data-tt="components_MessageCell_span_20"]'));
    const truncs = Array.from(c.querySelectorAll('span[data-tt="components_MessageCell_TruncateText"]'));
    const textEl = c.querySelector('span[data-tt="components_TUXTextWithMention_TUXText"]') || truncs[0] || null;
    const text = clean(textEl);
    const last = truncs.length ? clean(truncs[truncs.length - 1]) : '';
    const caption = last && last !== text ? last.slice(0, 200) : '';
    const replyBtn = Array.from(c.querySelectorAll('[data-tt="components_MessageCell_Container"]')).find((e) => /^(Reply|답글)$/i.test(clean(e))) || null;
    return { i, author, text, timeRaw, caption, hasReplyButton: Boolean(replyBtn), _btn: replyBtn, _cell: c };
  });
  const 바깥 = (r) => ({ author: r.author, text: r.text, timeRaw: r.timeRaw, caption: r.caption, hasReplyButton: r.hasReplyButton });
  if (!target) return { count: cells.length, rows: rows.filter((r) => r.author && r.text).map(바깥) };
  document.querySelectorAll('[data-synk-reply]').forEach((e) => e.removeAttribute('data-synk-reply'));
  document.querySelectorAll('[data-synk-cell]').forEach((e) => e.removeAttribute('data-synk-cell'));
  const cap = String(target.caption || '').trim().slice(0, 60).trim();
  const hits = rows.filter((r) => r.author && norm(r.author) === norm(target.author) && r.text === String(target.text || '').trim() && r.caption.trim().slice(0, 60).trim() === cap);
  if (!hits.length) return { match: 'none', count: cells.length };
  if (hits.length > 1) return { match: 'many', count: cells.length };
  if (!hits[0]._btn) return { match: 'no_button', count: cells.length };
  hits[0]._btn.setAttribute('data-synk-reply', target.nonce);
  hits[0]._cell.setAttribute('data-synk-cell', target.nonce);
  return { match: 'one', count: cells.length, timeRaw: hits[0].timeRaw };
}

/** 페이지 함수: 마지막 댓글 행을 화면에 들여 다음 묶음을 불러온다 */
function 페이지더보기() {
  const cells = document.querySelectorAll('[data-tt="components_CommentCell_FlexColumn"]');
  const last = cells[cells.length - 1];
  if (last && last.scrollIntoView) last.scrollIntoView({ block: 'end' });
  else window.scrollBy(0, 1200);
  return cells.length;
}

async function 에고누적수집(p, max, skipHashes) {
  const seen = new Set();
  const skip = new Set(Array.isArray(skipHashes) ? skipHashes : []);
  const rows = [];
  const skippedHashes = [];
  let scanned = 0;
  const maxScanned = Math.max(400, Math.max(1, max) * 10);
  for (let round = 0; round < 25; round += 1) {
    const r = await p.evaluate(페이지댓글);
    const list = r && Array.isArray(r.rows) ? r.rows : [];
    let added = 0;
    for (const row of list) {
      const k = `${String(row.author || '').toLowerCase()}\0${String(row.text || '')}\0${String(row.caption || '').slice(0, 60)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      added += 1;
      scanned += 1;
      const h = skip.size ? await 에고댓글해시(row) : '';
      if (h && skip.has(h)) {
        skippedHashes.push(h);
      } else {
        rows.push(row);
      }
      if (rows.length >= max || scanned >= maxScanned) return { comments: rows, skippedCount: skippedHashes.length, skippedHashes };
    }
    if (!list.length || (round > 0 && added === 0)) return { comments: rows, skippedCount: skippedHashes.length, skippedHashes };
    await p.evaluate(페이지더보기);
    await p.waitForTimeout(1500);
  }
  return { comments: rows, skippedCount: skippedHashes.length, skippedHashes };
}

async function 에고댓글찾기(p, target) {
  let prevSig = '';
  for (let round = 0; round < 25; round += 1) {
    const hit = await p.evaluate(페이지댓글, target);
    if (hit && hit.match && hit.match !== 'none') return hit;
    const cur = await p.evaluate(페이지댓글);
    const list = cur && Array.isArray(cur.rows) ? cur.rows : [];
    const sig = list.map((r) => `${r.author}\0${r.text}\0${String(r.caption || '').slice(0, 60)}`).join('\n');
    if (!list.length || (round > 0 && sig === prevSig)) return hit || { match: 'none', count: 0 };
    prevSig = sig;
    await p.evaluate(페이지더보기);
    await p.waitForTimeout(1500);
  }
  return { match: 'none', count: 0 };
}

async function 에고수집(a, out) {
  let task = null;
  let p = null;
  try {
    task = await taskSpace(a.spaceName, { profileId: a.profileId });
    p = task.page('p1');
    await p.goto(a.url, { waitUntil: 'commit', timeout: 30000 });
    await 에고화면대기(p);
    const who = await 에고계정확인(p, a.handle);
    if (!who.ok) { out(who); return; }
    let filter = { applied: false, reason: 'not_requested' };
    if (a.onlyUnreplied) filter = await 에고미답변필터(p);
    const gotList = await 에고누적수집(p, a.maxComments, a.skipHashes);
    out({ ok: true, userId: who.userId, filterApplied: filter.applied === true, filterReason: filter.reason || null, comments: gotList.comments, skippedCount: gotList.skippedCount, skippedHashes: gotList.skippedHashes });
  } catch (e) {
    out({ ok: false, errorCode: 'SCRIPT_ERROR', uncertain: false, message: String((e && e.message) || e).slice(0, 200) });
  } finally {
    if (p) await p.close().catch(() => {});
    if (task) await task.finish({ keep: [] }).catch(() => {});
  }
}

async function 에고답글(a, out) {
  let task = null;
  let p = null;
  let 눌렀음 = false;
  let 관찰설치 = false;
  try {
    task = await taskSpace(a.spaceName, { profileId: a.profileId });
    p = task.page('p1');
    await p.goto(a.url, { waitUntil: 'commit', timeout: 30000 });
    await 에고화면대기(p);
    const who = await 에고계정확인(p, a.handle);
    if (!who.ok) { out({ ...who, uncertain: false }); return; }
    const filter = await 에고미답변필터(p);
    if (!filter.applied) { out({ ok: false, errorCode: 'FILTER_UNAVAILABLE', uncertain: false }); return; }
    const target = { author: a.author, text: a.text, caption: a.videoCaptionPrefix, nonce: a.nonce };
    const hit = await 에고댓글찾기(p, target);
    if (!hit || hit.match === 'none') { out({ ok: false, errorCode: 'NOT_FOUND', uncertain: false }); return; }
    if (hit.match === 'many') { out({ ok: false, errorCode: 'AMBIGUOUS_COMMENT', uncertain: false }); return; }
    if (hit.match !== 'one') { out({ ok: false, errorCode: 'REPLY_BUTTON_MISSING', uncertain: false }); return; }
    // 답글 직전 화면 시각의 보수적 상한 나이를 확인한다(예: 1d ago는 최대 48h, 2d ago는 최대 72h, 3d ago는 최대 96h)
    const 시각초과인가 = (rawTime) => {
      if (!Number.isFinite(a.maxAgeHours) || a.maxAgeHours <= 0) return null;
      const nowMs = Date.now();
      const lim = a.maxAgeHours * 3_600_000;
      if (Number.isFinite(a.createdAtMs) && nowMs - a.createdAtMs >= lim) return 'OLDER_THAN_WINDOW';
      const maxAge = 에고최대경과ms(rawTime, nowMs);
      if (maxAge === null) return 'TIME_UNKNOWN';
      if (maxAge > lim) return 'OLDER_THAN_WINDOW';
      return null;
    };
    const 첫시각오류 = 시각초과인가(hit.timeRaw);
    if (첫시각오류) { out({ ok: false, errorCode: 첫시각오류, uncertain: false }); return; }
    if ([...String(a.replyText || '')].length > 150 || ![...String(a.replyText || '')].length) { out({ ok: false, errorCode: 'TOO_LONG', uncertain: false }); return; }
    const 미리열림 = await p.evaluate(() => Boolean(document.querySelector('textarea#comment-input'))).catch(() => false);
    const 열기누름 = await 에고누르기(p, '[data-synk-reply="' + a.nonce + '"]');
    if (!열기누름) { out({ ok: false, errorCode: 'REPLY_CLICK_FAILED', uncertain: false }); return; }
    await p.waitForTimeout(1000);
    const 창 = await p.evaluate((nonce) => {
      const t = document.querySelector('textarea#comment-input');
      const cell = document.querySelector('[data-synk-cell="' + nonce + '"]');
      return t ? { open: true, maxLength: Number(t.getAttribute('maxlength') || 0), value: String(t.value || ''), inCell: Boolean(cell && cell.contains(t)) } : { open: false };
    }, a.nonce);
    if (!창.open) { out({ ok: false, errorCode: 'INPUT_MISSING', uncertain: false }); return; }
    if (미리열림 && !창.inCell) { out({ ok: false, errorCode: 'STALE_INPUT_OPEN', uncertain: false }); return; }
    if (창.value) { out({ ok: false, errorCode: 'INPUT_NOT_EMPTY', uncertain: false }); return; }
    if (typeof p.fill === 'function') await p.fill('css:textarea#comment-input', a.replyText);
    else {
      await p.evaluate((v) => {
        const t = document.querySelector('textarea#comment-input');
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        set.call(t, v);
        t.dispatchEvent(new Event('input', { bubbles: true }));
      }, a.replyText);
    }
    await p.waitForTimeout(500);
    const 준비 = await p.evaluate(({ v, nonce }) => {
      const t = document.querySelector('textarea#comment-input');
      if (!t || t.value !== v) return { ok: false, errorCode: 'INPUT_MISMATCH' };
      const cell = document.querySelector('[data-synk-cell="' + nonce + '"]');
      const timeEl = cell ? cell.querySelector('span[data-tt="components_MessageCell_span_20"]') : null;
      const liveTimeRaw = timeEl ? String(timeEl.innerText || timeEl.textContent || '').trim() : null;
      document.querySelectorAll('[data-synk-submit]').forEach((e) => e.removeAttribute('data-synk-submit'));
      const 켜짐 = Array.from(document.querySelectorAll('button[data-tt="components_CommentInputEditor_TUXButton"]'))
        .filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.getClientRects().length > 0);
      const 취소 = /^(Cancel|Close|Discard|Back|취소|닫기|돌아가기)$/i;
      const 이름 = /^(Post|Reply|Send|Comment|게시|답글|보내기|전송|등록)$/i;
      const 고름 = 켜짐.filter((b) => {
        const label = String(b.innerText || b.getAttribute('aria-label') || '').trim();
        if (label) return !취소.test(label) && 이름.test(label);
        // 실측 틱톡 스튜디오 제출 단추는 글자가 없는 아이콘 전용 TUXButton--primary다
        return /TUXButton--primary/i.test(String(b.className || '')) || Boolean(b.querySelector && b.querySelector('svg'));
      });
      if (고름.length !== 1) return { ok: false, errorCode: 'SUBMIT_DISABLED' };
      고름[0].setAttribute('data-synk-submit', '1');
      return { ok: true, liveTimeRaw };
    }, { v: a.replyText, nonce: a.nonce });
    if (!준비.ok) { out({ ok: false, errorCode: 준비.errorCode, uncertain: false }); return; }
    // 제출 클릭 직전(입력·대기 뒤)에도 화면 표시 시각이 창을 넘기지 않았는지 다시 확인한다
    const 제출전시각오류 = 시각초과인가(준비.liveTimeRaw !== null ? 준비.liveTimeRaw : hit.timeRaw);
    if (제출전시각오류) { out({ ok: false, errorCode: 제출전시각오류, uncertain: false }); return; }
    // 제출 POST 응답을 읽기 전용으로 관찰한다(요청·응답 내용은 건드리지 않는다)
    관찰설치 = await p.evaluate(() => {
      if (window.__synkNetRestore) window.__synkNetRestore();
      const events = [];
      window.__synkNetEvents = events;
      const isReplyUrl = (u) => /comment.*(publish|reply|create|post)|\/api\/.*comment/i.test(String(u || ''));
      const record = (url, status, text) => {
        if (!isReplyUrl(url)) return;
        let j = null;
        try { j = text ? JSON.parse(text) : null; } catch (e) { j = null; }
        const sc = j && typeof j.status_code === 'number' ? j.status_code : j && typeof j.statusCode === 'number' ? j.statusCode : null;
        const msg = String((j && (j.status_msg || j.statusMsg || j.message)) || '').slice(0, 200);
        const ok = status >= 200 && status < 300 && (sc === 0 || (sc === null && Boolean(j && (j.comment || j.data))));
        events.push({ url: String(url).slice(0, 160), status, statusCode: sc, statusMsg: msg, ok });
      };
      const origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
      if (origFetch) {
        window.fetch = function (...args) {
          const req = args[0];
          const url = typeof req === 'string' ? req : (req && req.url) || '';
          const method = String((args[1] && args[1].method) || (req && req.method) || 'GET').toUpperCase();
          const pr = origFetch(...args);
          if (method === 'POST' && isReplyUrl(url)) {
            pr.then((res) => res.clone().text().then((txt) => record(url, res.status, txt)).catch(() => record(url, res.status, '')))
              .catch(() => events.push({ url: String(url).slice(0, 160), status: 0, statusCode: null, statusMsg: 'network_error', ok: false }));
          }
          return pr;
        };
      }
      const origOpen = typeof XMLHttpRequest === 'function' ? XMLHttpRequest.prototype.open : null;
      const origSend = typeof XMLHttpRequest === 'function' ? XMLHttpRequest.prototype.send : null;
      if (origOpen && origSend) {
        XMLHttpRequest.prototype.open = function (m, u, ...rest) {
          this.__synkM = String(m || 'GET').toUpperCase();
          this.__synkU = String(u || '');
          return origOpen.call(this, m, u, ...rest);
        };
        XMLHttpRequest.prototype.send = function (...rest) {
          if (this.__synkM === 'POST' && isReplyUrl(this.__synkU)) {
            this.addEventListener('load', () => {
              try { record(this.__synkU, this.status, typeof this.responseText === 'string' ? this.responseText : ''); } catch (e) {}
            });
            this.addEventListener('error', () => {
              events.push({ url: String(this.__synkU).slice(0, 160), status: 0, statusCode: null, statusMsg: 'network_error', ok: false });
            });
            this.addEventListener('abort', () => {
              events.push({ url: String(this.__synkU).slice(0, 160), status: 0, statusCode: null, statusMsg: 'network_abort', ok: false });
            });
            this.addEventListener('timeout', () => {
              events.push({ url: String(this.__synkU).slice(0, 160), status: 0, statusCode: null, statusMsg: 'network_timeout', ok: false });
            });
          }
          return origSend.call(this, ...rest);
        };
      }
      window.__synkNetRestore = () => {
        if (origFetch) window.fetch = origFetch;
        if (origOpen) XMLHttpRequest.prototype.open = origOpen;
        if (origSend) XMLHttpRequest.prototype.send = origSend;
        delete window.__synkNetRestore;
      };
      return true;
    }).catch(() => false);
    const isErrToast = (t) => /\bnot posted\b|couldn't post|couldn’t post|unable to|failed to|오류|실패|제한|blocked|too fast/i.test(t || '');
    const isOkToast = (t) => Boolean(t) && !isErrToast(t) && !/\b(not|no|can't|cannot|unable|fail|error)\b|못|안 됨|실패|오류/i.test(t)
      && /^(replied|posted|reply posted|reply sent|comment posted|답글이 등록|답글을 달았|게시되었|게시됨)\b/i.test(String(t).trim());
    // 여기부터는 눌렀을 수 있다 — 실패해도 올라갔는지 모른다(uncertain)
    눌렀음 = true;
    await p.click('css:[data-synk-submit="1"]', { timeout: 5000 });
    let 뒤 = { toast: '', inputOpen: true, inputValue: a.replyText, net: [] };
    for (let step = 0; step < 9; step += 1) {
      await p.waitForTimeout(500);
      뒤 = await p.evaluate(() => {
        const 토스트 = Array.from(document.querySelectorAll('[role="alert"], [role="status"], [class*="toast" i], [data-tt*="Toast"]'))
          .map((e) => String(e.innerText || e.textContent || '').trim()).filter(Boolean).join(' | ');
        const t = document.querySelector('textarea#comment-input');
        const net = Array.isArray(window.__synkNetEvents) ? window.__synkNetEvents.slice(-5) : [];
        return { toast: 토스트.slice(0, 300), inputOpen: Boolean(t), inputValue: t ? String(t.value || '') : '', net };
      });
      const errToast = isErrToast(뒤.toast);
      const netDone = Array.isArray(뒤.net) && 뒤.net.length > 0;
      const inputDone = !뒤.inputOpen || !뒤.inputValue;
      const positive = (뒤.net || []).some((e) => e.ok) || isOkToast(뒤.toast);
      if (errToast || (netDone && (뒤.net || []).some((e) => !e.ok))) break;
      if (inputDone && positive && step >= 3) break;
    }
    const 오류토스트 = isErrToast(뒤.toast);
    const 실패응답 = (뒤.net || []).find((e) => !e.ok);
    if (오류토스트 || 실패응답) {
      const msg = `${뒤.toast || ''} ${(실패응답 && 실패응답.statusMsg) || ''}`;
      const code = /blocked|제한|policy|spam/i.test(msg) ? 'POLICY_BLOCKED'
        : (/too fast|rate|limit/i.test(msg) || (실패응답 && 실패응답.status === 429)) ? 'RATE_LIMITED' : 'POST_ERROR';
      out({ ok: false, errorCode: code, uncertain: true });
      return;
    }
    const 입력닫힘 = !뒤.inputOpen || !뒤.inputValue;
    // 페이지 리로드·리렌더로 셀만 사라진 오탐을 막기 위해 실제 POST 성공 응답 또는 부정어 없는 명시적 성공 토스트만 긍정 증거로 인정한다
    const 긍정증거 = (뒤.net || []).some((e) => e.ok) || isOkToast(뒤.toast);
    out({ ok: true, verified: Boolean(입력닫힘 && 긍정증거) });
  } catch (e) {
    out({ ok: false, errorCode: 눌렀음 ? 'SUBMIT_UNCERTAIN' : 'SCRIPT_ERROR', uncertain: 눌렀음, message: String((e && e.message) || e).slice(0, 200) });
  } finally {
    if (p && 관찰설치) await p.evaluate(() => { if (window.__synkNetRestore) window.__synkNetRestore(); }).catch(() => {});
    if (p) await p.close().catch(() => {});
    if (task) await task.finish({ keep: [] }).catch(() => {});
  }
}
/* eslint-enable no-undef */

// ───────── 스크립트 만들기 ─────────

const 공간이름 = (kind, handle) => `synk-tiktok-${kind}-${handleKey(handle).replace(/[^a-z0-9._-]/g, '')}-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;

function 프로필확인(profileId, handle) {
  const p = resolveProfile(profileId);
  if (!p || handleKey(p.handle) !== handleKey(handle)) throw Object.assign(new Error(`정본에 없는 틱톡 프로필과 핸들 짝이다(${String(profileId)} · ${String(handle)})`), { code: 'BAD_PROFILE' });
  return p;
}

// U+2028 · U+2029는 JSON에선 글자지만 줄 끝으로도 읽히므로 이스케이프해 인자가 늘 한 줄에 머물게 한다
const 안전JSON = (v) => JSON.stringify(v).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

function 스크립트(main, args, helpers) {
  return [
    `const __a = ${안전JSON(args)};`,
    `const __out = (v) => { console.log(${JSON.stringify(RESULT_MARKER)} + JSON.stringify(v)); };`,
    ...helpers.map((f) => f.toString()),
    main.toString(),
    `await ${main.name}(__a, __out);`,
    'await new Promise((r) => setTimeout(r, 100));',
    'process.exit(0);',
    '',
  ].join('\n');
}

/** 읽기 전용 수집 스크립트(Ego stdin용 JS 글) */
function buildCollectScript({ profileId, handle, maxComments = 20, onlyUnreplied = true, spaceName, skipHashes = [] } = {}) {
  const p = 프로필확인(profileId, handle);
  const n = Math.min(100, Math.max(1, Math.floor(Number(maxComments) || 20)));
  const cleanSkip = Array.isArray(skipHashes) ? [...new Set(skipHashes.filter((h) => typeof h === 'string' && /^[0-9a-f]{16}$/.test(h)))].slice(0, 1000) : [];
  const args = {
    kind: 'collect', url: STUDIO_COMMENT_URL, profileId: p.profileId, handle: p.handle, maxComments: n, onlyUnreplied: onlyUnreplied !== false,
    spaceName: spaceName || 공간이름('collect', p.handle), ...(cleanSkip.length ? { skipHashes: cleanSkip } : {}),
  };
  return 스크립트(에고수집, args, [에고계정확인, 에고화면대기, 에고누르기, 에고미답변필터, 에고댓글해시, 페이지댓글, 페이지더보기, 에고누적수집]);
}

/** 댓글 한 건에 답글을 다는 스크립트(Ego stdin용 JS 글) */
function buildReplyScript({ profileId, handle, author, text, videoCaptionPrefix = '', replyText, spaceName, nonce, maxAgeHours = 72, createdAtMs = null } = {}) {
  const p = 프로필확인(profileId, handle);
  if (!String(author || '').trim() || !String(text || '').trim()) throw Object.assign(new Error('답글을 달 댓글의 작성자와 본문이 있어야 한다'), { code: 'BAD_TARGET' });
  if (!fitsTikTokLimit(replyText)) throw Object.assign(new Error(`틱톡 답글은 1자 이상 ${TIKTOK_MAX_REPLY_CHARS}자 이하여야 한다`), { code: 'TOO_LONG' });
  const age = Number.isFinite(Number(maxAgeHours)) && Number(maxAgeHours) > 0 ? Math.min(720, Number(maxAgeHours)) : 72;
  const args = {
    kind: 'reply', url: STUDIO_COMMENT_URL, profileId: p.profileId, handle: p.handle,
    author: String(author), text: String(text).trim(), videoCaptionPrefix: String(videoCaptionPrefix || '').trim().slice(0, 60),
    replyText: String(replyText), nonce: nonce && /^[a-f0-9]{8,32}$/.test(nonce) ? nonce : crypto.randomBytes(8).toString('hex'),
    spaceName: spaceName || 공간이름('reply', p.handle), maxAgeHours: age,
    ...(Number.isFinite(createdAtMs) ? { createdAtMs } : {}),
  };
  return 스크립트(에고답글, args, [에고계정확인, 에고화면대기, 에고누르기, 에고미답변필터, 에고시각해석, 에고최대경과ms, 페이지댓글, 페이지더보기, 에고댓글찾기]);
}

/** Ego 출력에서 마지막 결과 줄을 읽는다(없거나 깨지면 null) */
function parseEgoResult(stdout) {
  const lines = String(stdout ?? '').split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const at = lines[i].indexOf(RESULT_MARKER);
    if (at < 0) continue;
    try {
      const v = JSON.parse(lines[i].slice(at + RESULT_MARKER.length));
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * 스크립트를 ego-browser nodejs의 표준 입력으로 넘겨 돌린다 → 결과 객체.
 * 시간 초과 · 결과 없음은 { ok: false, uncertain: true }(답글 단계라면 올라갔을 수 있다), 실행기를 못 찾으면 uncertain: false.
 */
function runEgoScript(scriptText, { timeoutMs = DEFAULT_TIMEOUT_MS, spawnImpl = spawnSync, platform = process.platform } = {}) {
  const bin = platform === 'win32' ? 'ego-browser.exe' : 'ego-browser';
  if (spawnImpl === spawnSync && platform === 'win32') require('../../lib/브라우저시작.cjs').prepareEgoSync();
  const r = spawnImpl(bin, ['nodejs'], { input: scriptText, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
  const said = `${r?.stdout || ''}\n${r?.stderr || ''}`;
  if (r?.error?.code === 'ENOENT') return { ok: false, errorCode: 'EGO_NOT_FOUND', uncertain: false };
  const parsed = parseEgoResult(r?.stdout) || parseEgoResult(r?.stderr);
  if (parsed) return parsed;
  if (r?.error?.code === 'ETIMEDOUT' || r?.signal) return { ok: false, errorCode: 'EGO_TIMEOUT', uncertain: true, timedOut: true };
  if (r?.error && r?.pid == null) return { ok: false, errorCode: 'EGO_SPAWN_FAILED', uncertain: false, detail: String(r.error.message || r.error.code || '').slice(0, 200) };
  if (/user control|handed.off|delegated.to.user|requires human/i.test(said)) return { ok: false, errorCode: 'USER_CONTROL', uncertain: true };
  return { ok: false, errorCode: r?.error ? 'EGO_FAILED' : 'NO_RESULT', uncertain: true, detail: said.replace(/\s+/g, ' ').slice(-200) };
}

module.exports = {
  STUDIO_COMMENT_URL, RESULT_MARKER, TIKTOK_MAX_REPLY_CHARS, TIKTOK_PROFILES, DEFAULT_TIMEOUT_MS,
  handleKey, resolveProfile, fitsTikTokLimit, parseRelativeTime, parseMaxAgeMs, commentKey, textHash,
  buildCollectScript, buildReplyScript, parseEgoResult, runEgoScript,
};

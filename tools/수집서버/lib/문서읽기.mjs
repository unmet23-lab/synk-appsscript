// docs 줄: Gemini 앱 태스크가 쓴 구글 문서를 gws로 읽기만 한다(설계 6-1 · 6-3). AI를 부르지 않는다.
// gws는 05:00 조사의 docs-io.py run_gws와 같게 부른다: 셸 없이, 90초, 정한 환경만, 오류 원문은 남기지 않는다(계정 정보가 섞일 수 있다).
import os from 'node:os';
import path from 'node:path';
import { 실행 } from './실행.mjs';

export const gws기본 = '/opt/synk-google-workspace-cli/0.22.5-musl/bin/gws';
const 문서id꼴 = /^[A-Za-z0-9_-]{20,100}$/;

export function gws환경(홈) {
  const env = {
    HOME: 홈, PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8',
    GOOGLE_WORKSPACE_CLI_CONFIG_DIR: path.join(홈, '.config', 'gws-docs'),
    GOOGLE_WORKSPACE_CLI_KEYRING_BACKEND: 'file',
  };
  if (process.env.USER) env.USER = process.env.USER;
  for (const k of ['SystemRoot', 'windir']) if (process.env[k]) env[k] = process.env[k]; // 시험(Windows)에서만 있다
  return env;
}

// 인증이 풀린 실패(로그인 다시 필요)는 「못 읽음」과 갈라 LOGIN_EXPIRED로 낸다. 오류 글은 이 자리에서 가르기만 하고 남기지 않는다.
const 인증글 = /\b401\b|UNAUTHENTICATED|invalid_grant|invalid[_ ]credentials|unauthori[sz]ed|token (?:has been |is )?(?:expired|revoked)|not (?:logged|signed) in|log ?in (?:again|required)|re-?authenticat|auth(?:entication)? (?:failed|required)/i;
const 인증오류인가 = (e) => Boolean(e) && typeof e === 'object' && (Number(e.code) === 401 || /UNAUTHENTICATED/i.test(String(e.status || '')));

/** 문서 하나를 읽는다 → { 됨, code, 문서 }. code: DOC_ID · DOC_TIMEOUT · DOC_UNREADABLE · DOC_TOO_LARGE · LOGIN_EXPIRED. */
export async function 문서가져오기({ 문서id, bin, 홈, 시간ms = 90e3 }) {
  if (typeof 문서id !== 'string' || !문서id꼴.test(문서id)) return { 됨: false, code: 'DOC_ID' };
  const args = ['docs', 'documents', 'get', '--params', JSON.stringify({ documentId: 문서id, includeTabsContent: true })];
  const r = await 실행(bin || gws기본, args, { env: gws환경(홈), cwd: os.tmpdir(), 시간ms, 출력한도: 9 * 1024 * 1024, 오류한도: 4096 });
  if (r.끊김) return { 됨: false, code: 'DOC_TIMEOUT' };
  if (r.code !== 0) {
    let 오류 = null;
    try { 오류 = JSON.parse(r.out)?.error; } catch { /* 글로 온 오류 */ }
    return { 됨: false, code: 인증오류인가(오류) || 인증글.test(`${r.err}\n${r.out.slice(-4096)}`) ? 'LOGIN_EXPIRED' : 'DOC_UNREADABLE' };
  }
  if (Buffer.byteLength(r.out, 'utf8') > 8 * 1024 * 1024) return { 됨: false, code: 'DOC_TOO_LARGE' };
  let v; try { v = JSON.parse(r.out); } catch { return { 됨: false, code: 'DOC_UNREADABLE' }; }
  if (v && typeof v === 'object' && !Array.isArray(v) && 'error' in v) return { 됨: false, code: 인증오류인가(v.error) ? 'LOGIN_EXPIRED' : 'DOC_UNREADABLE' };
  if (!v || typeof v !== 'object' || Array.isArray(v) || (v.documentId && v.documentId !== 문서id)) return { 됨: false, code: 'DOC_UNREADABLE' };
  return { 됨: true, code: null, 문서: v };
}

/**
 * 문서 JSON을 글로 편다(탭 · 하위 탭 · 표 안의 글까지) → { 글, 조각 }. 줄 안 줄바꿈(\u000b)은 줄바꿈으로(길이는 같다).
 * 조각마다 글 안 자리 · 길이와 문서 색인(UTF-16), 어느 탭의 어느 본문인지를 적는다 — 글 자리를 문서 색인으로 바꿀 때 쓴다.
 */
function 펼치기(doc) {
  const 글들 = [], 조각 = [];
  let 자리 = 0;
  const 내용 = (content, 탭id, 몸) => {
    for (const block of Array.isArray(content) ? content : []) {
      if (block?.paragraph) for (const el of block.paragraph.elements || []) {
        const t = el?.textRun?.content;
        if (typeof t !== 'string') continue;
        글들.push(t);
        조각.push({ 자리, 길이: t.length, 시작: Number.isInteger(el.startIndex) ? el.startIndex : null, 끝: Number.isInteger(el.endIndex) ? el.endIndex : null, 탭id, 몸 });
        자리 += t.length;
      }
      if (block?.table) for (const row of block.table.tableRows || []) for (const cell of row.tableCells || []) 내용(cell.content, 탭id, 몸);
      if (block?.tableOfContents) 내용(block.tableOfContents.content, 탭id, 몸);
    }
  };
  const 탭 = (tabs) => {
    for (const t of Array.isArray(tabs) ? tabs : []) {
      const 몸 = t?.documentTab?.body?.content;
      내용(몸, typeof t?.tabProperties?.tabId === 'string' ? t.tabProperties.tabId : null, 몸);
      탭(t?.childTabs);
    }
  };
  if (Array.isArray(doc?.tabs) && doc.tabs.length) 탭(doc.tabs); else 내용(doc?.body?.content, null, doc?.body?.content);
  return { 글: 글들.join('').replace(/\u000b/g, '\n'), 조각 };
}

export const 문서글 = (doc) => 펼치기(doc).글;

/**
 * 글 자리 끝자리(그 앞까지 지운다)를 그 탭 본문의 맨 앞부터 지우는 범위로 바꾼다 → { startIndex: 1, endIndex, tabId? } 또는 null.
 * Docs API deleteContentRange가 거절하는 꼴을 피한다: 본문 마지막 줄바꿈은 남기고, 표 · 차례는 통째로만 지우며(걸치면 그 앞에서 자른다),
 * 표 · 차례 · 구역 나눔 바로 앞의 줄바꿈은 남긴다. 색인이 없거나 지울 것이 없으면 null.
 */
export function 지울범위(doc, 끝자리) {
  const p = 펼치기(doc).조각.find((x) => x.자리 < 끝자리 && 끝자리 <= x.자리 + x.길이);
  if (!p || p.시작 == null || p.끝 == null || p.끝 - p.시작 !== p.길이 || !Array.isArray(p.몸) || !p.몸.length) return null;
  const 몸끝 = p.몸.at(-1)?.endIndex;
  if (!Number.isInteger(몸끝)) return null;
  let 끝 = Math.min(p.시작 + (끝자리 - p.자리), 몸끝 - 1);
  for (let 바뀜 = true; 바뀜 && 끝 > 1;) {
    바뀜 = false;
    for (const el of p.몸) {
      const a = Number.isInteger(el?.startIndex) ? el.startIndex : 0, b = el?.endIndex;
      if (!Number.isInteger(b)) return null;
      const 통째 = Boolean(el.table || el.tableOfContents);
      if (통째 && a < 끝 && 끝 < b) { 끝 = a; 바뀜 = true; }
      if ((통째 || el.sectionBreak) && a === 끝) { 끝 = a - 1; 바뀜 = true; }
    }
  }
  return 끝 > 1 ? { startIndex: 1, endIndex: 끝, ...(p.탭id ? { tabId: p.탭id } : {}) } : null;
}

/**
 * 문서 앞을 지운다(오래된 블록 정리) → { 됨, code }. code: DOC_ID · DOC_TRIM_SHAPE · DOC_TRIM_TIMEOUT · DOC_TRIM_FAILED · LOGIN_EXPIRED.
 * requiredRevisionId로 읽은 판에만 쓴다 — 그사이 Gemini가 문서를 고쳤으면 거절되고, 다음 바퀴에 다시 읽어 다시 잰다.
 */
export async function 문서앞지우기({ 문서id, revisionId, 범위, bin, 홈, 시간ms = 90e3 }) {
  if (typeof 문서id !== 'string' || !문서id꼴.test(문서id)) return { 됨: false, code: 'DOC_ID' };
  if (typeof revisionId !== 'string' || !revisionId || !범위) return { 됨: false, code: 'DOC_TRIM_SHAPE' };
  const body = { writeControl: { requiredRevisionId: revisionId }, requests: [{ deleteContentRange: { range: 범위 } }] };
  const args = ['docs', 'documents', 'batchUpdate', '--params', JSON.stringify({ documentId: 문서id }), '--json', JSON.stringify(body)];
  const r = await 실행(bin || gws기본, args, { env: gws환경(홈), cwd: os.tmpdir(), 시간ms, 출력한도: 1024 * 1024, 오류한도: 4096 });
  if (r.끊김) return { 됨: false, code: 'DOC_TRIM_TIMEOUT' };
  let v = null;
  try { v = JSON.parse(r.out); } catch { /* 글로 온 답 */ }
  if (r.code === 0 && v && typeof v === 'object' && !Array.isArray(v) && !('error' in v)) return { 됨: true, code: null };
  const 오류 = v && typeof v === 'object' ? v.error : null;
  return { 됨: false, code: 인증오류인가(오류) || 인증글.test(`${r.err}\n${r.out.slice(-4096)}`) ? 'LOGIN_EXPIRED' : 'DOC_TRIM_FAILED' };
}

const 회차id꼴 = /^([a-z0-9-]{2,60})@(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d)$/;
export const 회차id풀기 = (id) => { const m = 회차id꼴.exec(id || ''); return m ? { 일: m[1], 날: m[2], 때: m[3] } : null; };

/** 블록 몸에서 JSON 하나를 꺼낸다(울타리 안을 먼저, 그다음 첫 { 부터 끝 } 까지, 마지막으로 굽은 따옴표를 곧게). */
export function 블록JSON(몸) {
  const 후보 = [];
  const 울 = /```(?:json)?\s*([\s\S]*?)```/i.exec(몸);
  if (울) 후보.push(울[1]);
  const i = 몸.indexOf('{'), j = 몸.lastIndexOf('}');
  if (i >= 0 && j > i) 후보.push(몸.slice(i, j + 1));
  for (const c of [...후보, ...후보.map((c) => c.replace(/[“”„‟]/g, '"'))]) {
    try { const v = JSON.parse(c.trim()); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* 다음 후보 */ }
  }
  return null;
}

// 표식은 줄 머리에 있을 때만 친다 — 줄 앞에는 빈칸과 문서가 붙이는 사용자 정의 · 서식 문자(코드 블록의 U+EC03 · U+EC02 따위)만 올 수 있다.
// JSON 문자열 안의 표식 글은 줄 머리에 올 수 없다(문자열 안 줄바꿈은 \n으로 적힌다).
const 줄머리 = /^[\s\p{Co}\p{Cf}]*$/u;
const 줄머리인가 = (글, i) => 줄머리.test(글.slice(글.lastIndexOf('\n', i - 1) + 1, i));
const 끝표뒤 = /[\p{Co}\p{Cf}]*(?:\s|$)/uy;

/**
 * 글에서 끝난 블록들을 찾는다 → [{ 회차id, 몸, JSON, 끝자리 }]. 줄 머리의 `SYNK-COLLECT-BEGIN <회차 id>` 뒤, 다음 BEGIN 줄보다 앞에
 * 같은 id의 `SYNK-COLLECT-END <회차 id>` 줄이 있어야 끝난 블록이다(태스크가 아직 쓰는 중이면 END가 없다 → 건너뛴다).
 * 끝자리는 END 줄 끝(줄바꿈 다음)의 글 자리다(문서 앞 지우기가 쓴다).
 */
export function 블록찾기(글) {
  const 시작들 = [];
  const 시작꼴 = /SYNK-COLLECT-BEGIN[^\S\n]+([^\s\p{Co}\p{Cf}]+)/gu;
  for (let m; (m = 시작꼴.exec(글));) if (줄머리인가(글, m.index)) 시작들.push({ id: m[1], 자리: m.index, 몸시작: m.index + m[0].length });
  const out = [];
  시작들.forEach(({ id, 몸시작 }, k) => {
    const 끝표 = 'SYNK-COLLECT-END ' + id;
    const 다음시작 = k + 1 < 시작들.length ? 시작들[k + 1].자리 : 글.length;
    let 끝 = 글.indexOf(끝표, 몸시작);
    for (; 끝 >= 0 && 끝 < 다음시작; 끝 = 글.indexOf(끝표, 끝 + 1)) {
      끝표뒤.lastIndex = 끝 + 끝표.length;
      if (줄머리인가(글, 끝) && 끝표뒤.test(글)) break;
    }
    if (끝 < 0 || 끝 >= 다음시작) return;
    const 몸 = 글.slice(몸시작, 끝);
    const 줄끝 = 글.indexOf('\n', 끝 + 끝표.length);
    out.push({ 회차id: id, 몸, JSON: 블록JSON(몸), 끝자리: 줄끝 < 0 ? 글.length : 줄끝 + 1 });
  });
  return out;
}

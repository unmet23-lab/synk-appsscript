#!/usr/bin/env node
// 1호 책 주간 업데이트가 빠졌는지 본다(2026-12-19). 크몽과 Gumroad 판매 글이 「매주 월요일」을 약속하는데 12월 14일 주가 조용히 비었다.
//   아침 점검(tools/아침점검.js)이 매일 부른다. 월요일은 올리는 날이라 조용하고, 화요일 아침부터 그 주 글이 없으면 날마다 알린다.
//   ① 한국어와 영어 원본(experiences/synk-ai-manual/src/data)에 이번 주 글이 있는지
//   ② 라이브 웹북(synk.im/ai/manual/)이 원본의 가장 새 글을 싣고 있는지(글만 쓰고 안 올린 것을 잡는다). 못 읽음은 둘째 날부터 알린다.
//   읽기만 하고 로그인, 브라우저, AI를 쓰지 않는다.
//   node tools/책업데이트점검.mjs [--json]   지금 상태를 보인다(기록은 쓰지 않는다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 자료 = path.join(여기, '..', 'experiences', 'synk-ai-manual', 'src', 'data');
export const 기본판들 = [
  { id: 'ko', 이름: '한국어', 파일: path.join(자료, 'patchnotes.json') },
  { id: 'en', 이름: '영어', 파일: path.join(자료, 'patchnotes.en.json') },
];
export const 라이브 = 'https://synk.im/ai/manual/';
const 하루ms = 86_400_000;
const 날꼴 = /^\d{4}-\d\d-\d\d$/;

export const 기본상태파일 = (env = process.env) =>
  path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '책업데이트점검.json');
export const 한국날 = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const 날말 = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const 날더하기 = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 하루ms).toISOString().slice(0, 10);
/** 그날이 든 주의 월요일 */
export function 그주월요일(날) {
  const 요일 = new Date(`${날}T00:00:00Z`).getUTCDay();
  return 날더하기(날, -((요일 + 6) % 7));
}

const 공백없이 = (s) => String(s ?? '').replace(/\s+/g, '');
const 태그빼기 = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');

export function 판읽기(판) {
  const j = JSON.parse(fs.readFileSync(판.파일, 'utf8'));
  const 주 = j?.weeks?.[0];
  if (!날꼴.test(주?.week || '') || !주?.verdict?.headline) throw Object.assign(new Error('주간 글 꼴'), { code: 'SHAPE_CHANGED' });
  return { ...판, 주: 주.week, 제목: 주.verdict.headline };
}

/** 원본에서 올해야 할 주. 월요일은 올리는 날이라 지난주까지만 있으면 된다. */
export function 있어야할주(지금) {
  const 오늘 = 한국날(지금);
  const 월 = 그주월요일(오늘);
  return 오늘 === 월 ? 날더하기(월, -7) : 월;
}

export function 원본판정({ 지금, 판들 }) {
  const 기준 = 있어야할주(지금);
  const 늦음 = 판들.filter((p) => p.주 < 기준);
  if (!늦음.length) return [];
  const 주수 = (p) => Math.round((Date.parse(기준) - Date.parse(p.주)) / (7 * 하루ms));
  return [{ id: 'book-update-missing', kind: 'book_update', needs_attention: true, notify: true,
    title: `책 주간 업데이트가 비었어요(${날말(기준)} 주)`,
    detail: `${늦음.map((p) => `${p.이름}판은 ${날말(p.주)} 주가 마지막이라 ${주수(p)}주 밀렸어요`).join(', ')}. 판매 글이 매주 월요일을 약속해요. `
      + '쓰는 법은 experiences/synk-ai-manual/README.md의 「매주 하는 일」에 있어요.' }];
}

/** 라이브가 원본의 새 글을 싣고 있나. 사전예약 판은 쪽 글에 제목이 있고, 본편은 data/patchnotes.json에 있다. */
export async function 라이브보기(판, 받기 = fetch) {
  const 얻기 = async (url) => {
    const r = await 받기(url, { signal: AbortSignal.timeout(15_000), headers: { 'cache-control': 'no-cache' } });
    return { 상태: r.status, 글: r.ok ? await r.text() : '' };
  };
  const 쪽 = await 얻기(라이브);
  if (쪽.상태 !== 200) throw Object.assign(new Error('라이브 쪽'), { code: `HTTP_${쪽.상태}` });
  if (공백없이(태그빼기(쪽.글)).includes(공백없이(판.제목))) return true;
  const 자료글 = await 얻기(`${라이브}data/patchnotes.json?t=${Date.now()}`);
  if (자료글.상태 === 404) return false;
  if (자료글.상태 !== 200) throw Object.assign(new Error('라이브 자료'), { code: `HTTP_${자료글.상태}` });
  try { return JSON.parse(자료글.글)?.weeks?.[0]?.week === 판.주; } catch { return false; }
}

const 상태읽기 = (f) => { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; } };

export async function 점검({ 지금 = Date.now(), 쓰기 = false, 판들 = 기본판들, 받기 = fetch, 상태파일 = 기본상태파일() } = {}) {
  const 읽은판 = 판들.map(판읽기);
  const 이벤트들 = 원본판정({ 지금, 판들: 읽은판 });
  const 오늘 = 한국날(지금);
  const 전 = 상태읽기(상태파일);
  const 다음 = { 못읽은첫날: null };
  const ko = 읽은판.find((p) => p.id === 'ko');
  let 실림 = null;
  try {
    실림 = await 라이브보기(ko, 받기);
    // 월요일에 쓴 글을 그날 올릴 수 있게, 글의 주가 시작된 다음 날부터 본다
    if (!실림 && 오늘 > ko.주) {
      이벤트들.push({ id: 'book-update-not-live', kind: 'book_update', needs_attention: true, notify: true,
        title: '책 주간 업데이트를 써 두고 안 올렸어요',
        detail: `${날말(ko.주)} 주 글이 저장소에는 있는데 ${라이브} 에는 아직 없어요.` });
    }
  } catch (e) {
    다음.못읽은첫날 = 날꼴.test(전.못읽은첫날 || '') ? 전.못읽은첫날 : 오늘;
    if (다음.못읽은첫날 < 오늘) {
      이벤트들.push({ id: 'book-update-live-unread', kind: 'book_update', needs_attention: true, notify: true,
        title: '책 웹북 화면을 이틀째 못 읽었어요',
        detail: `${라이브} (${String(e?.code || e?.name || 'UNKNOWN').slice(0, 40)}). 구매자가 들어가는 주소라 직접 열어 봐 주세요.` });
    }
  }
  if (쓰기) {
    fs.mkdirSync(path.dirname(상태파일), { recursive: true });
    fs.writeFileSync(상태파일, `${JSON.stringify(다음)}\n`);
  }
  return { 이벤트들, 판들: 읽은판.map(({ id, 주, 제목 }) => ({ id, 주, 제목 })), 있어야할주: 있어야할주(지금), 라이브에있음: 실림 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await 점검({});
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    for (const p of r.판들) console.log(`${p.id} ${p.주} ${p.제목}`);
    console.log(`있어야 할 주 ${r.있어야할주} · 라이브에 새 글 ${r.라이브에있음 === null ? '못 읽음' : r.라이브에있음 ? '있음' : '없음'}`);
    for (const e of r.이벤트들) console.log(`알림: ${e.title}\n  ${e.detail}`);
  }
}

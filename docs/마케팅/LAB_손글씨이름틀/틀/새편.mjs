#!/usr/bin/env node
// LAB 손글씨이름 한 편 세우기(2026-12-07) — 몽골 칸 「몽골 이름 → 한글 손글씨」 전용 편틀. 칸 시각은 sns-계정.json이 정한다(2026-12-25부터 수 · 일 한국 13:00).
//
//   node docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs <편 폴더> --이름 <몽골이름> [--한글 <한글>] [--슬롯 YYYY-MM-DD]
//        [--다음이름] [--후보파일 <경로>] [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기 | --보충] [--실행] [--json]
//        [--언어 mn|vi|ja|uz|pt-BR|en] [--변주 단독|TOP3|뜻풀이] [--이름들 a,b,c] [--뜻 <현지어 뜻>] [--여는장면 쓰기먼저|완성먼저|조립|없음] [--두번소리]
//
// 2026-12-22 여는 장면(첫 2초): 이름표가 멈춘 채 시작하는 같은 첫 화면을 되풀이하자 인스타 3초 유지가 55%에서 23%까지 떨어졌다.
//   쓰기먼저(펜이 0초부터 첫 글자를 화면 가득 쓴다) · 완성먼저(마지막 획을 마무리한 종이가 쓸려 나가고 빈 이름표에 처음부터 쓴다) · 조립(원래 말 조각이 한글로 뒤집힌다).
//   몽골 단독 · 뜻풀이 새 편은 주지 않아도 같은 언어의 앞뒤 편과 겹치지 않게 고른다. 다른 언어는 줄 때만 넣고, TOP3에는 넣지 않는다. 「없음」이면 예전 화면 그대로다.
// 2026-12-22 --두번소리: 모음 사이 л을 한글에서 ㄹ 두 번으로 적는 이름(Хулан → 훌란)에 「한 번만 적으면 р로 읽힌다」 비교 장면을 넣는다(config.ts double). 규칙 목소리도 그 문장으로 받는다.
//
// 2026-12-09 다국어 · 3변주(하위 호환 — --언어 · --변주를 주지 않으면 예전 mn 단독 그대로):
//   --언어: 후보 장부(손글씨이름_후보_<언어>.json) · 대상 계정 · 현지 칸 시각(docs/마케팅/sns-계정.json 그날 「손글씨이름」 칸) · 화면 문구(remotion/src/name/locale.ts LOCALE_UI) ·
//           대본 초안(검문/대본_<언어>.txt) · 준비.json(「언어」 · 「손글씨변주」 · 「nameRequestPost」: true)을 그 언어로 세운다. 이름 변환은 tools/lib/다국어이름한글.js.
//   --변주 TOP3: --이름들 a,b,c(그 차례로 쓴다 — 화면 카운트다운 3 · 2 · 1) 또는 --다음이름(장부 미제작 상위 3 — 요청 1위가 마지막 「1」) · 뜻풀이: --이름 + --뜻(없으면 카드에 이름 → 한글만).
//   mn 밖 언어 · 몽골 칸 밖 날은 그날 그 계정들에 「손글씨이름」 칸이 열려 있어야 한다(--슬롯을 주면 아니면 멈춤, 안 주면 폴더 날짜 다음 날부터 열린 날을 찾는다).
// 기본은 미리 보기(아무것도 쓰지 않는다). --실행이면 쓴다.
// --다음이름: tools/손글씨이름수집.js 「다음후보」에서 아직 만들지 않은 1순위 이름 · 한글을 가져온다(댓글 요청 순).
// --이름만 주면 tools/lib/몽골이름한글.js로 한글 · 음절을 만든다. 안전 필터(LAB.md 43줄 — 전체 이름 · 유명인 · 연락처 등)에 걸리면 멈춘다.
//
// 만드는 것(편 폴더 아래):
//   remotion/        — 틀 원천(이 폴더의 remotion/ — 첫 편 LAB_몽골이름한글2_mn_20261207의 검증된 한글 획순 엔진) 사본,
//                      src/name/config.ts(이번 편 { mongolian, hangul, syllables, slotDate }), .gitignore(node_modules · out),
//                      public/fonts(docs/브랜드_폰트에서 — 틀에는 글꼴을 두지 않는다), node_modules(tools/새편.js 부품 자리가 깔려 있으면 junction)
//   기획.md          — 18~20초 기획표 초안
//   게시/준비.json   — LAB · 손글씨이름 · 원장 칸 시각(+09:00) 4계정 판 + lab-telegram 빠진판 · 「손글씨이름」 칸(이름 · 한글 · 음절) · 「여는장면」
//   검문/대본_mn.txt — 몽골어 해설 초안(원어민 검문 전)
// 이미 있는 게시/준비.json은 --덮어쓰기 없이 덮지 않는다(미리 보기도 멈춘다 — fail-closed).
// 그 밖에 이미 있는 파일(remotion/* · config.ts · .gitignore · 기획.md · 대본 등)도 --덮어쓰기 없이는 덮지 않는다 —
//   미리 보기는 「덮어쓸것」으로 알리고, --실행은 아무것도 쓰지 않고 멈춘다(2026-12-07 교차 검수 GA1 · CA2 · CA5).
// --실행은 os.tmpdir()/synk-template-locks/ 아래 OS잠금으로 편 폴더를(--다음이름이면 후보 장부도) 잠근다(GA2 · GA8). 잠금 열쇠는 실경로다.
// --보충: 빠진 파일(틀 원천 · 글꼴 · 정적 자산)만 채운다 — 이미 있는 config.ts · 기획.md · 검문/대본_mn.txt · 게시/준비.json은 절대 건드리지 않는다(2026-12-07 GA1 · CA2).
// --실행은 모든 쓰기 자리를 먼저 검증하고(상위가 파일이거나 링크가 편 폴더 밖이면 멈춤), 임시 파일 → 바꿔 끼우기로 쓴다.
//   덮어쓰기가 아니면 그 사이 생긴 파일도 덮지 않고, 중간에 실패하면 놓은 파일을 걷고 옛 파일을 되돌린다(GA3 · GA4).
// 2026-12-09 핵심 등급 반영: 같은 폴더(--마케팅폴더 · 편 부모)의 다른 손글씨이름 편이 쥔 (언어, 슬롯)은 자동 선택이 건너뛰고 명시 --슬롯이면 멈춘다(GB3).
//   틀 원천 · 다른 전용 형식 폴더와 폴더 언어 조각 ≠ --언어는 멈춘다(GB4 · GB9). 예약 · 게시 상태와 깨진 준비.json · config.ts는 어느 모드든 멈춘다(B2 · GB1 · GB2).
//   --실행은 잠금 안에서 이 편의 이름 · 언어 · 변주 · 슬롯을 다시 읽고 정한다(GB5). mn도 원장의 몽골 4계정 「손글씨이름」 칸을 확인한다(GB10).
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
export const 틀폴더 = path.dirname(fileURLToPath(import.meta.url));
export const 뿌리 = path.resolve(틀폴더, '..', '..', '..', '..');
const 원천 = path.join(틀폴더, 'remotion');
const 이름한글 = require(path.join(뿌리, 'tools', 'lib', '몽골이름한글.js'));
const 수집 = require(path.join(뿌리, 'tools', '손글씨이름수집.js'));
const 다국어 = require(path.join(뿌리, 'tools', 'lib', '다국어이름한글.js'));
const 계정시간 = require(path.join(뿌리, 'tools', 'lib', '계정시간.js'));
const 편틀개인정보 = require(path.join(뿌리, 'tools', 'lib', '편틀개인정보.js'));
const { OS잠금 } = require(path.join(뿌리, 'tools', 'lib', 'OS잠금.js'));

export const 계정들 = Object.freeze(['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']);
// 틀 원천에서 그대로 찍는 파일(.gitignore · 글꼴 · config.ts는 여기서 따로 만든다)
export const 틀파일들 = Object.freeze([
  'package.json', 'remotion.config.ts', 'tsconfig.json',
  'src/index.ts', 'src/Root.tsx', 'src/lib/fonts.ts',
  'src/film/geo.ts', 'src/film/hangul.ts', 'src/film/timeline.ts',
  'src/name/Film.tsx', 'src/name/Opening.tsx', 'src/name/timeline.ts', 'src/name/locale.ts', 'src/name/Top3Film.tsx', 'src/name/top3.ts',
]);
export const 기트무시 = 'node_modules\nout/\n';
/** 변주(TOP3 · 다국어) 전용 틀 파일 — 옛 몽골 편 보충에서는 채우지 않는다(GA2).
 * TOP3 화면은 Top3Film.tsx다 — Top3.tsx로 두면 대소문자를 가리지 않는 Windows에서 top3.ts와 부딪혀 tsc가 깨진다(2026-12-09 GA1) */
export const 변주전용파일 = Object.freeze(['remotion/src/name/Top3Film.tsx', 'remotion/src/name/top3.ts', 'remotion/src/name/locale.ts']);
/** LANG · VARIANT를 내보내지 않는 옛 Film.tsx인가(없는 파일은 거짓) */
export function 옛필름인가(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch { return false; }
  return !/export const VARIANT\b/.test(글) || !/export const LANG\b/.test(글);
}
/** 여는 장면(Opening.tsx)을 부르지 않는 앞선 판 Film.tsx인가(없는 파일은 거짓) — 이런 편을 --보충할 때 Opening.tsx만 넣으면 timeline.ts와 어긋나 타입 검사가 깨진다 */
export function 여는장면없는필름인가(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch { return false; }
  return !/from '\.\/Opening'/.test(글);
}
// 첫 편(이 틀 엔진의 원본)의 public/ — Film.tsx가 읽는 정적 자산을 여기서 복사한다(없으면 남은일에 빠진 목록)
export const 자산원천기본 = path.join(뿌리, 'docs', '마케팅', 'LAB_몽골이름한글2_mn_20261207', 'remotion', 'public');
export const 정적자산 = Object.freeze([
  'img/desk.jpg', 'img/marker.png', 'bgm.wav', 'sfx/pencil_a.wav', 'sfx/pencil_b.wav',
  'sfx_cc0/pop.wav', 'sfx_cc0/sparkle.wav', 'sfx_cc0/whoosh.wav', 'sfx_cc0/chime.wav',
]);
/** 편마다 새로 받는 소리(정적 자산 밖) — vo/pick/s1~sN.wav · full.wav · vo_<언어> 3줄. TOP3는 이름마다 t<차례>_s<음절> · t<차례>_full과 훅 · 끝 두 줄 */
export const 편소리 = (n, 언어 = 'mn', { 변주 = '단독', 음절수들 = null } = {}) => {
  if (변주 === 'TOP3') {
    const 수들 = Array.isArray(음절수들) && 음절수들.length ? 음절수들 : [n];
    return [...수들.flatMap((m, i) => [...Array.from({ length: m }, (_, k) => `vo/pick/t${i + 1}_s${k + 1}.wav`), `vo/pick/t${i + 1}_full.wav`]), `vo_${언어}/${언어}_hook.wav`, `vo_${언어}/${언어}_cta.wav`];
  }
  return [...Array.from({ length: n }, (_, k) => `vo/pick/s${k + 1}.wav`), 'vo/pick/full.wav', `vo_${언어}/${언어}_hook.wav`, `vo_${언어}/${언어}_rule.wav`, `vo_${언어}/${언어}_cta.wav`];
};

class 편틀오류 extends Error {}
export { 편틀오류 };
// --뜻에 들어가는 개인정보 꼴(이메일 · 링크 · 단축링크 · @핸들 · 7자리 이상 번호, 전각 숫자 포함) — 보이면 멈춘다(2026-12-10 GB13)
export function 뜻개인정보꼴(글) {
  return 편틀개인정보.개인정보찾기(글) !== null; // r3 A5~A8: 참여그래픽틀과 같은 구조적 검사(tools/lib/편틀개인정보.js)
}

// ── 다국어 · 변주(2026-12-09) ──
export const 지원언어 = Object.freeze(['mn', 'vi', 'ja', 'uz', 'pt-BR', 'en']);
export const 변주들 = Object.freeze(['단독', 'TOP3', '뜻풀이']);
export const 이름카드안내줄 = '페이스북 본문과 틱톡 첫 댓글은 이름 카드 줄로(docs/마케팅/기획장부/LAB.md 「이름 편의 첫 댓글」)';
/** 여는 장면(첫 2초) 셋 — remotion/src/name/Opening.tsx가 그린다. 차례는 아직 아무 편도 쓰지 않았을 때 고르는 차례다 */
export const 여는장면들 = Object.freeze(['쓰기먼저', '완성먼저', '조립']);
/** --여는장면 값 → 여는 장면 이름 · 「없음」(예전 화면) · null(주지 않음). 모르는 값은 멈춘다 */
export function 여는장면확인(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const s = String(v).trim().normalize('NFC');
  if (s === '없음' || 여는장면들.includes(s)) return s;
  throw new 편틀오류(`모르는 여는 장면: ${String(v).slice(0, 20)} — ${여는장면들.join(' · ')} · 없음`);
}
/** 앞뒤 편과 겹치지 않는 여는 장면 — 슬롯에서 가장 가까운 같은 장면까지의 날수가 가장 먼 것(아직 안 쓴 것이 먼저) */
export function 여는장면고르기(쓴편들, 슬롯) {
  const 날 = (d) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
  const 멀기 = (k) => Math.min(Infinity, ...쓴편들.filter((x) => x.여는장면 === k).map((x) => Math.abs(날(x.슬롯) - 날(슬롯))));
  return 여는장면들.map((k, i) => ({ k, i, 거리: 멀기(k) })).sort((a, b) => (a.거리 === b.거리 ? a.i - b.i : b.거리 - a.거리))[0].k;
}
/** 언어마다 손글씨이름 칸을 가진 계정(docs/마케팅/sns-계정.json dailyWeekdayFormats 「손글씨이름」 · 「참여그래픽」) */
export const 언어계정 = Object.freeze({
  mn: 계정들,
  vi: Object.freeze(['lab-vn-instagram', 'lab-vn-youtube']),
  ja: Object.freeze(['lab-jp-instagram', 'lab-jp-youtube']),
  uz: Object.freeze(['lab-uz-instagram', 'lab-uz-youtube']),
  'pt-BR': Object.freeze(['lab-br-youtube']),
  en: Object.freeze(['lab-us-youtube']),
});
export const 나라이름 = Object.freeze({ mn: '몽골', vi: '베트남', ja: '일본', uz: '우즈베키스탄', 'pt-BR': '브라질', en: '미국' });
/** 작업실(인스타 · 유튜브 API) 자동 등록을 끄는 언어 — @synklabusa는 손으로 올린다(publisher manual-only) */
export const 작업실등록끔 = Object.freeze(['en']);

/** --언어 값 → 정규 코드(mn · vi · ja · uz · pt-BR · en, 다국어이름한글 별칭 jp · vn · pt 등 포함). 빈 값은 mn, 모르는 값은 멈춘다 */
export function 언어확인(v) {
  if (v === undefined || v === null || v === '') return 'mn';
  const l = 다국어.언어정규화(v);
  if (!l || !지원언어.includes(l)) throw new 편틀오류(`--언어는 ${지원언어.join('|')} 가운데 하나: ${v}`);
  return l;
}
/** --변주 값 → 단독 · TOP3 · 뜻풀이(대소문자 무시). 빈 값은 단독, 모르는 값은 멈춘다 */
export function 변주확인(v) {
  if (v === undefined || v === null || v === '') return '단독';
  const f = 변주들.find((x) => x.toLowerCase() === String(v).trim().toLowerCase());
  if (!f) throw new 편틀오류(`--변주는 ${변주들.join('|')} 가운데 하나: ${v}`);
  return f;
}

/** remotion/src/name/locale.ts의 확정 문구 두 표(LOCALE_UI · VARIANT_BADGE)를 그대로 읽는다 — 문구 사본을 이 파일에 두지 않는다 */
export function 화면문구읽기(글 = fs.readFileSync(path.join(원천, 'src', 'name', 'locale.ts'), 'utf8')) {
  const 떼기 = (이름) => {
    const m = new RegExp(`export const ${이름}[^=]*= (\\{[\\s\\S]*?\\n\\});`).exec(글);
    if (!m) throw new 편틀오류(`remotion/src/name/locale.ts에 ${이름} 표가 없다`);
    return new Function(`return ${m[1]};`)();
  };
  return { LOCALE_UI: 떼기('LOCALE_UI'), VARIANT_BADGE: 떼기('VARIANT_BADGE') };
}

// sns-계정.json 계정표 — 칸 시각(현지 시각 · 시간대 오프셋)을 계정마다 그날 열린 칸에서 정한다
export const 계정표파일 = path.join(뿌리, 'docs', '마케팅', 'sns-계정.json');
export function 계정표읽기(파일 = 계정표파일) {
  let j;
  try { j = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new 편틀오류(`계정 원장(sns-계정.json)을 읽지 못했다 — 칸을 가릴 수 없어 멈춘다: ${path.basename(파일)} (${e.code || e.message})`); }
  return j && typeof j.accounts === 'object' && j.accounts ? j.accounts : {};
}
/**
 * 그날(현지 날짜) 그 계정들에 열린 「형식」 칸 → { 판시각: { 계정: 'YYYY-MM-DDTHH:MM:00±hh:mm' }, 현지, 시간대 } 또는 null(한 계정이라도 그 칸이 없다).
 * 칸 셈은 올리기전검사 slotTimeFindings와 같은 tools/lib/계정시간.js slotsOn(요일별 형식 · 형식별 여는 날 · 줄 여는 날)이다.
 * 표기시간대를 주면 그 시간대로 적는다(몽골 편은 예전처럼 한국 시각 +09:00).
 */
export function 칸시각찾기(계정목록, 형식, 슬롯, { 계정표 = null, 표기시간대 = null } = {}) {
  const 표 = 계정표 || 계정표읽기();
  const 판시각 = {};
  let 현지 = null;
  let 시간대 = null;
  for (const 계정 of 계정목록) {
    const a = 표[계정];
    if (!a) throw new 편틀오류(`docs/마케팅/sns-계정.json에 계정이 없다: ${계정}`);
    const 칸 = 계정시간.slotsOn(a, 슬롯).find((x) => x.format === 형식);
    if (!칸) return null;
    const tz = 계정시간.tzOf(a);
    판시각[계정] = 계정시간.isoAt(계정시간.zonedMs(슬롯, 칸.time, tz), 표기시간대 || tz);
    현지 = 현지 || 칸.time;
    시간대 = 시간대 || tz;
  }
  return { 판시각, 현지, 시간대 };
}
const 요일글 = (d) => ['일', '월', '화', '수', '목', '금', '토'][new Date(`${d}T00:00:00Z`).getUTCDay()];
/** --슬롯을 주면 그날 칸이 열려 있어야 하고(아니면 멈춘다), 안 주면 시작날부터 21일 안에서 그 칸이 열린 첫 날을 고른다 */
export function 슬롯칸고르기(계정목록, 형식, { 슬롯 = null, 시작 = null, 계정표 = null, 표기시간대 = null, 건너뛸 = null } = {}) {
  const 표 = 계정표 || 계정표읽기();
  if (슬롯) {
    const r = 칸시각찾기(계정목록, 형식, 슬롯, { 계정표: 표, 표기시간대 });
    if (!r) throw new 편틀오류(`${슬롯}(${요일글(슬롯)}) — ${계정목록.join(' · ')}에 그날 「${형식}」 칸이 열려 있지 않다(sns-계정.json dailyWeekdayFormats · dailyFormatsFrom). 칸이 열린 날을 --슬롯으로 준다`);
    return { 슬롯, ...r };
  }
  for (let i = 0; i < 21; i++) {
    const d = 날짜더하기(시작, i);
    if (건너뛸 && 건너뛸.has(d)) continue; // 다른 편이 이미 쥔 날(GB3)
    const r = 칸시각찾기(계정목록, 형식, d, { 계정표: 표, 표기시간대 });
    if (r) return { 슬롯: d, ...r };
  }
  throw new 편틀오류(`${시작}부터 21일 안에 ${계정목록.join(' · ')}의 「${형식}」 칸이 열린 날이 없다 — sns-계정.json을 본다`);
}

// ── 안전 쓰기(2026-12-07 GA3 · GA4 · GB3 · GB5) ──
const 경로열쇠 = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
/** 있는 가장 가까운 상위까지 realpath로 풀고 나머지 마디를 잇는다 — 정션 · 심볼릭 링크를 거친 경로도 실제 자리와 같은 값이 된다 */
export function 실경로(p) {
  const 절대 = path.resolve(p);
  const 남은 = [];
  let 지금 = 절대;
  for (;;) {
    try { return path.join(fs.realpathSync.native(지금), ...남은.reverse()); } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; }
    const 위 = path.dirname(지금);
    if (위 === 지금) return 절대;
    남은.push(path.basename(지금));
    지금 = 위;
  }
}
/** 대상이 뿌리 안(같은 자리 포함)인가 — 「..보관」 같은 이름은 밖으로 치지 않는다(GA8) */
export function 안쪽인가(뿌리자리, 대상) {
  const 상대 = path.relative(경로열쇠(뿌리자리), 경로열쇠(대상));
  return 상대 === '' || (상대 !== '..' && !상대.startsWith(`..${path.sep}`) && !path.isAbsolute(상대));
}
/**
 * 쓰기 · 지우기 대상(편 폴더 기준 상대 경로)을 쓰기 전에 모두 검증한다 — 상위 마디가 일반 파일이거나,
 * 심볼릭 링크 · 정션이 편 폴더 밖을 가리키거나, 대상 자리가 폴더 · 밖을 가리키는 링크면 아무것도 쓰지 않고 멈춘다.
 */
export function 쓰기대상검증(편폴더, 안들) {
  const 편 = path.resolve(편폴더);
  if (fs.existsSync(편) && !fs.statSync(편).isDirectory()) throw new 편틀오류(`편 폴더 자리가 폴더가 아니다: ${path.basename(편)}`);
  const 편실 = 실경로(편);
  for (const 안 of 안들) {
    const 마디 = 안.split('/').filter(Boolean);
    let 지금 = 편;
    for (let i = 0; i < 마디.length; i++) {
      지금 = path.join(지금, 마디[i]);
      const 끝 = i === 마디.length - 1;
      let st;
      try { st = fs.lstatSync(지금); } catch (e) { if (e.code === 'ENOENT') break; throw e; }
      if (st.isSymbolicLink()) {
        let 실;
        try { 실 = fs.realpathSync.native(지금); } catch { throw new 편틀오류(`끊어진 링크 자리에는 쓰지 않는다: ${안}`); }
        if (!안쪽인가(편실, 실)) throw new 편틀오류(`링크(정션)가 편 폴더 밖을 가리킨다 — 쓰지 않는다: ${마디.slice(0, i + 1).join('/')}`);
        st = fs.statSync(지금);
      }
      if (!끝 && !st.isDirectory()) throw new 편틀오류(`쓰기 대상의 상위가 폴더가 아니다(일반 파일): ${마디.slice(0, i + 1).join('/')}`);
      if (끝 && st.isDirectory()) throw new 편틀오류(`파일 자리에 폴더가 있다 — 지우지 않는다: ${안}`);
    }
    if (!안쪽인가(편실, 실경로(path.join(편, ...마디)))) throw new 편틀오류(`쓰기 대상이 편 폴더 밖이다: ${안}`);
  }
}
/**
 * 계획([[상대경로, 내용]…])을 임시 파일에 모두 쓴 뒤 바꿔 끼운다. 덮어쓰기가 거짓이면 이미 있는 자리를 절대 덮지 않고(하드링크 · COPYFILE_EXCL),
 * 참이면 옛 파일을 백업해 두고 바꾼다. 지울것(상대경로)도 백업으로 옮긴다. 중간에 하나라도 실패하면 이번에 놓은 파일을 걷고
 * 백업을 제자리로 돌린 뒤(새로 만든 폴더도 걷는다) 오류를 다시 던진다. 시험고리(안)는 시험이 중간 실패를 끼우는 자리다.
 */
export function 원자쓰기(편폴더, 계획, { 덮어쓰기 = false, 지울것 = [], 시험고리 = null } = {}) {
  const 편 = path.resolve(편폴더);
  const 꼬리 = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const 만든폴더 = [];
  const 임시들 = [];
  const 한일 = [];
  const 자리 = (안) => path.join(편, ...안.split('/'));
  const 곁 = (f, 끝) => path.join(path.dirname(f), `.${path.basename(f)}.${꼬리}.${끝}`);
  try {
    const 준비된 = 계획.map(([안, 내용]) => {
      const f = 자리(안);
      const 첫 = fs.mkdirSync(path.dirname(f), { recursive: true });
      if (첫) 만든폴더.push(첫);
      const 임시 = 곁(f, 'tmp');
      fs.writeFileSync(임시, 내용, { flag: 'wx' });
      임시들.push(임시);
      return { 안, f, 임시 };
    });
    for (const { 안, f, 임시 } of 준비된) {
      if (시험고리) 시험고리(안);
      const 일 = { f, 백업: null, 놓음: false };
      한일.push(일);
      if (덮어쓰기) {
        if (fs.existsSync(f)) { 일.백업 = 곁(f, 'bak'); fs.renameSync(f, 일.백업); }
        fs.renameSync(임시, f);
        일.놓음 = true;
      } else {
        try { fs.linkSync(임시, f); } catch (e) {
          if (e.code === 'EEXIST') throw new 편틀오류(`그 사이 다른 실행이 만든 파일 — 덮지 않는다: ${안}`);
          try { fs.copyFileSync(임시, f, fs.constants.COPYFILE_EXCL); } catch (e2) { if (e2.code === 'EEXIST') throw new 편틀오류(`그 사이 다른 실행이 만든 파일 — 덮지 않는다: ${안}`); throw e2; }
        }
        일.놓음 = true;
        fs.rmSync(임시, { force: true });
      }
    }
    for (const 안 of 지울것) {
      const f = 자리(안);
      if (!fs.existsSync(f)) continue;
      const 일 = { f, 백업: 곁(f, 'bak'), 놓음: false };
      fs.renameSync(f, 일.백업);
      한일.push(일);
    }
  } catch (e) {
    for (const 일 of 한일.reverse()) {
      try { if (일.놓음) fs.rmSync(일.f, { force: true }); if (일.백업) fs.renameSync(일.백업, 일.f); } catch { /* 되돌리기는 끝까지 이어 간다 */ }
    }
    for (const 임시 of 임시들) fs.rmSync(임시, { force: true });
    // 이번에 만든 폴더는 비어 있을 때만 걷는다 — 그 사이 다른 실행이 넣은 파일은 지우지 않는다
    const 빈폴더걷기 = (d) => {
      let 들 = [];
      try { 들 = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const x of 들) if (x.isDirectory()) 빈폴더걷기(path.join(d, x.name));
      try { fs.rmdirSync(d); } catch { /* 비어 있지 않으면 둔다 */ }
    };
    for (const d of 만든폴더.reverse()) 빈폴더걷기(d);
    throw e;
  }
  for (const 일 of 한일) if (일.백업) fs.rmSync(일.백업, { force: true });
  for (const 임시 of 임시들) fs.rmSync(임시, { force: true });
}


const 코드포인트 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const 날짜꼴 = /^\d{4}-\d{2}-\d{2}$/;
/** 실제 달력 날짜인가(2026-02-30 같은 없는 날은 거짓) */
export const 달력날짜인가 = (s) => { if (typeof s !== 'string' || !날짜꼴.test(s)) return false; const t = new Date(`${s}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s; };
const 날짜더하기 = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const 오늘KST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const 폴더날짜 = (이름) => { const m = /_(\d{4})(\d{2})(\d{2})$/.exec(이름); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const posix = (p) => p.split(path.sep).join('/');

/** 편 안 파일을 준비.json에 적을 경로 — 저장소 안이면 저장소 기준, 밖(시험 · 임시)이면 docs/마케팅/<편>/… 꼴 */
function 적을경로(편폴더, 안) {
  const 상대 = path.relative(뿌리, 편폴더);
  const 안쪽 = 상대 !== '' && 안쪽인가(뿌리, 편폴더); // 「..보관」 같은 이름을 밖으로 치지 않는다(GA8)
  return 안쪽 ? posix(path.join(상대, 안)) : `docs/마케팅/${path.basename(편폴더)}/${안}`;
}

// 한글 자모 — 엔진(src/film/hangul.ts)이 획을 아는 자모인지 미리 본다(모르면 렌더 때 「획을 적지 않은 자모」로 멈춘다)
const 초성표 = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const 중성표 = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const 종성표 = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const 아래모음 = 'ㅗㅛㅜㅠㅡ';
export function 자모나누기(음절) {
  const c = 음절.codePointAt(0) - 0xac00;
  if ([...음절].length !== 1 || c < 0 || c > 11171) return null;
  return { 초성: 초성표[Math.floor(c / 588)], 중성: 중성표[Math.floor((c % 588) / 28)], 종성: 종성표[c % 28] };
}
/**
 * 엔진이 아는 자모(hangul.ts JAMO 표의 열쇠)와 견줘 렌더 전에 고칠 자리를 낸다.
 * 겹받침은 엔진 CLUSTER 표가 두 자음으로 나누면 그 두 자음을 본다(표에 없으면 겹받침 자체가 모르는 자모).
 * 아래 모음 + 받침 꼴은 엔진 layout이 「아래 모음 + 받침 꼴은 아직 없다」로 멈출 때만 없는 꼴이다.
 */
export function 획점검(음절들, { 엔진글 = fs.readFileSync(path.join(원천, 'src', 'film', 'hangul.ts'), 'utf8') } = {}) {
  const 표 = /const JAMO[^{]*\{([\s\S]*?)\n\};/.exec(엔진글);
  // 획이 하나도 없는 자모(「ㄱ: []」)는 아는 자모로 치지 않는다 — 렌더하면 빈 칸이 된다(2026-12-07 GC18)
  const 빈 = new Set(표 ? [...표[1].matchAll(/^\s{2}([ㄱ-ㅣ]):\s*\[\s*\]/gm)].map((m) => m[1]) : []);
  const 아는 = new Set(표 ? [...표[1].matchAll(/^\s{2}([ㄱ-ㅣ]):/gm)].map((m) => m[1]).filter((k) => !빈.has(k)) : []);
  const 겹표 = /const CLUSTER[^{]*\{([\s\S]*?)\n\};/.exec(엔진글);
  const 겹 = new Map(겹표 ? [...겹표[1].matchAll(/^\s{2}([ㄱ-ㅣ]):\s*\['([ㄱ-ㅣ])',\s*'([ㄱ-ㅣ])'\]/gm)].map((m) => [m[1], [m[2], m[3]]]) : []);
  const 아래받침없음 = /아래 모음 \+ 받침 꼴은 아직 없다/.test(엔진글);
  const 모름 = new Set();
  const 꼴 = [];
  for (const s of 음절들) {
    const j = 자모나누기(s);
    if (!j) continue;
    const 받침들 = j.종성 && !아는.has(j.종성) && 겹.has(j.종성) ? 겹.get(j.종성) : [j.종성];
    for (const k of [j.초성, j.중성, ...받침들]) if (k && !아는.has(k)) 모름.add(k);
    if (아래받침없음 && j.종성 && 아래모음.includes(j.중성)) 꼴.push(s);
  }
  return { 모르는자모: [...모름].sort(코드포인트), 없는꼴: 꼴 };
}

// 몽골어 음절 묶음(화면 알약 「Монгол хэлээр N үе」) — 모음 덩이(겹모음 · 장모음은 하나)마다 한 음절, 사이 자음은 마지막 하나만 뒤 음절로 보낸다. 초안이다
const 몽골모음 = /[аэиоуөүеёюяыАЭИОУӨҮЕЁЮЯЫ]/;
const 반모음 = /[яеёюЯЕЁЮ]/; // 모음 뒤의 я · е · ё · ю는 й + 모음 — 새 음절을 연다(Ба-яр)
export function 몽골음절(이름) {
  const 조각들 = [];
  for (const 낱 of String(이름).split('-')) {
    const 글 = [...낱];
    const 덩이 = [];
    for (let i = 0; i < 글.length;) {
      if (몽골모음.test(글[i])) { let j = i + 1; while (j < 글.length && 몽골모음.test(글[j]) && !반모음.test(글[j])) j++; 덩이.push([i, j]); i = j; } else i++;
    }
    if (!덩이.length) { 조각들.push(낱); continue; }
    let 시작 = 0;
    덩이.forEach(([a, b], k) => {
      if (k === 덩이.length - 1) { 조각들.push(글.slice(시작).join('')); return; }
      const 끝 = Math.max(b, 덩이[k + 1][0] - 1); // 사이 자음은 마지막 하나만 다음 음절로
      조각들.push(글.slice(시작, 끝).join(''));
      시작 = 끝;
    });
  }
  return 조각들.filter(Boolean);
}

/**
 * 한글 음절마다 그 소리의 키릴 조각(화면의 「소리 출처」 초안) — Батбаяр → ['ба', 'т', 'ба', 'я', 'р'] (2026-12-07 GA12).
 * 키릴을 「자음 + 모음 덩이」 · 홀로 남은 자음 · 홀로 선 모음 조각으로 나눈 뒤, 한글 음절 하나에 조각 하나를 대고
 * 받침이 있는 음절은 바로 뒤의 홀자음 조각을 붙인다. 조각이 남으면 마지막 음절에 붙이고, 모자라면 한글 음절을 그대로 둔다. 초안이다.
 */
export function 키릴조각(이름, 음절들) {
  // 하이픈 이름(Мөнх-Эрдэнэ)은 파트마다 따로 조각을 나눈다 — 조각이 파트 경계를 넘어 「хэ」처럼 붙지 않는다(2026-12-07 GA5)
  const 모음 = /[аэиоуөүеёюяы]/;
  const 조각 = [];
  String(이름).toLowerCase().split('-').forEach((파트, 몇째) => {
    const 글 = [...파트.replace(/[^а-яёөү]/g, '')];
    const 첫 = 조각.length;
    for (let i = 0; i < 글.length;) {
      const c = 글[i];
      if (/[ьъ]/.test(c)) { if (조각.length > 첫) 조각[조각.length - 1].글 += c; i++; continue; }
      if (모음.test(c)) {
        let j = i + 1;
        while (j < 글.length && 모음.test(글[j]) && !반모음.test(글[j])) j++;
        조각.push({ 글: 글.slice(i, j).join(''), 홀자음: false, 파트: 몇째 }); i = j; continue;
      }
      if (i + 1 < 글.length && 모음.test(글[i + 1])) {
        let j = i + 2;
        while (j < 글.length && 모음.test(글[j]) && !반모음.test(글[j])) j++;
        조각.push({ 글: 글.slice(i, j).join(''), 홀자음: false, 파트: 몇째 }); i = j; continue;
      }
      조각.push({ 글: c, 홀자음: true, 파트: 몇째 }); i++;
    }
  });
  const 결과 = [];
  let p = 0;
  for (const s of 음절들) {
    if (p >= 조각.length) { 결과.push(s); continue; }
    const 앞 = 조각[p++];
    let 글조각 = 앞.글;
    const j = 자모나누기(s);
    // 받침은 같은 파트의 바로 뒤 홀자음만 붙인다(다음 파트 첫 자음을 끌어오지 않는다)
    if (j && j.종성 && p < 조각.length && 조각[p].홀자음 && 조각[p].파트 === 앞.파트) 글조각 += 조각[p++].글;
    결과.push(글조각);
  }
  if (p < 조각.length && 결과.length) 결과[결과.length - 1] += 조각.slice(p).map((x) => x.글).join('');
  // 모음 사이 л은 한글에서 ㄹ을 두 번 적는다(Хулан → 훌 · 란) — 「훌」 위에 「ху」만 두면 글자와 소리 조각이 어긋나 보인다(2026-12-22)
  for (let k = 0; k + 1 < 결과.length; k += 1) {
    if (자모나누기(음절들[k])?.종성 === 'ㄹ' && 자모나누기(음절들[k + 1])?.초성 === 'ㄹ' && !결과[k].endsWith('л') && 결과[k + 1].startsWith('л')) 결과[k] += 'л';
  }
  return 결과;
}

/**
 * 두 번 적는 소리 — 모음 사이 л 하나를 한글은 ㄹ 받침과 첫소리로 두 번 적고, 한 번만 적으면 р로 읽힌다(Хулан → 훌란 · 한 번이면 후란 → Хуран).
 * 그런 자리가 딱 하나일 때만 { mark, jamo, right, wrong, at }를 준다(config.ts double). at은 규칙 목소리에서 둘째 문장이 시작하는 때(초) 초안이다.
 */
export function 두번소리찾기(이름, 음절들) {
  const 글 = [...String(이름)];
  const 낮 = 글.map((c) => c.toLowerCase());
  const л자리 = 낮.flatMap((c, i) => (c === 'л' && /[аэиоуөүеёюяы]/.test(낮[i - 1] || '') && /[аэиоуөүеёюяы]/.test(낮[i + 1] || '') ? [i] : []));
  const 짝 = 음절들.flatMap((x, k) => (자모나누기(x)?.종성 === 'ㄹ' && 자모나누기(음절들[k + 1] || '')?.초성 === 'ㄹ' ? [k] : []));
  if (л자리.length !== 1 || 짝.length !== 1) return null;
  const 코드 = 음절들[짝[0]].charCodeAt(0);
  const 한번 = 음절들.map((x, k) => (k === 짝[0] ? String.fromCharCode(코드 - ((코드 - 0xAC00) % 28)) : x)).join('');
  return { mark: 'л', jamo: 'ㄹ', right: [음절들.join(''), 글.join('')], wrong: [한번, 글.map((c, i) => (i === л자리[0] ? 'р' : c)).join('')], at: 2.78 };
}

/** 몽골어에 없던 음절 — 받침 없이 ㅡ가 붙어 새로 생긴 음절(Батбаяр → 바「트」바야「르」) */
export const 새음절인가 = (음절) => { const j = 자모나누기(음절); return Boolean(j && j.중성 === 'ㅡ' && !j.종성 && j.초성 !== 'ㅇ'); };

// ── mn 밖 언어의 원래 음절 · 소리 조각(화면 알약 · 칩 초안 — 원어민 검문 전, 2026-12-09) ──
const 라틴모음표 = Object.freeze({ vi: 'aeiouy', en: 'aeiouy', 'pt-BR': 'aeiouy', uz: 'aeiou', ja: 'aeiou' });
const 라틴겹자음표 = Object.freeze({
  vi: ['ngh', 'ng', 'nh', 'ch', 'tr', 'th', 'ph', 'kh', 'gh', 'gi', 'qu'],
  en: ['ch', 'sh', 'th', 'ph', 'ck', 'wh', 'qu'],
  'pt-BR': ['ch', 'lh', 'nh', 'rr', 'ss', 'qu', 'gu', 'th'],
  uz: ['sh', 'ch', 'ng'],
  ja: ['sh', 'ch', 'ts', 'ky', 'gy', 'ny', 'hy', 'by', 'py', 'my', 'ry'],
});
const 바탕글자 = (c) => c.normalize('NFD')[0].toLowerCase();
const 붙는표 = /[ʻʼ'’`]/;
/** 라틴 낱말 → 소리 단위([{ 글, 모음 }]) — 겹자음(ng · sh …)은 한 단위, ʻ · ʼ는 앞 단위에 붙는다. en · pt-BR의 y는 뒤에 모음이 오면 자음 */
function 라틴단위(낱말, 언어) {
  const 글 = [...String(낱말).normalize('NFC')];
  const 모음글 = 라틴모음표[언어] || 'aeiou';
  const 모음인가 = (i) => {
    const b = 바탕글자(글[i]);
    if (!모음글.includes(b)) return false;
    if (b === 'y' && 언어 !== 'vi') return !(i + 1 < 글.length && 'aeiou'.includes(바탕글자(글[i + 1]))) && i > 0;
    return true;
  };
  const 겹 = [...(라틴겹자음표[언어] || [])].sort((a, b) => b.length - a.length);
  const 단위 = [];
  for (let i = 0; i < 글.length;) {
    if (붙는표.test(글[i])) { if (단위.length) 단위[단위.length - 1].글 += 글[i]; i++; continue; }
    if (!/\p{L}/u.test(글[i])) { i++; continue; }
    if (모음인가(i)) { 단위.push({ 글: 글[i], 모음: true }); i++; continue; }
    const 앞 = 글.slice(i).map(바탕글자).join('');
    // pt-BR의 gu · qu는 e · i 앞에서만 한 자음(guerra · quilo) — a · o · 자음 앞은 g · q + 모음 u(Gus-ta-vo · Au-gus-to, 2026-12-09 B4)
    const d = 겹.find((x) => 앞.startsWith(x) && !(언어 === 'pt-BR' && (x === 'gu' || x === 'qu') && !'ei'.includes(앞[2] ?? '')));
    const n = d ? d.length : 1;
    단위.push({ 글: 글.slice(i, i + n).join(''), 모음: false });
    i += n;
  }
  return 단위;
}
/** en에서 두 음절로 갈리는 모음 연쇄(이중모음이 아니다) */
const 영어갈림모음 = new Set(['ia', 'io', 'iu', 'eo', 'ua', 'uo', 'oa']);
/** 라틴 이름의 원래 음절 초안 — 모음 덩이마다 한 음절, 사이 자음은 마지막 하나만 뒤로(몽골음절과 같은 셈). en은 끝 묵음 e를 앞 음절에 붙인다 */
export function 라틴음절(이름, 언어) {
  const out = [];
  for (const 낱 of String(이름).split(/[\s-]+/).filter(Boolean)) {
    const u = 라틴단위(낱, 언어);
    const 덩이 = [];
    for (let i = 0; i < u.length;) { if (u[i].모음) { let j = i + 1; while (j < u.length && u[j].모음) j++; 덩이.push([i, j]); i = j; } else i++; }
    // en은 두 음절로 갈리는 모음 연쇄(Mi-a · Li-am · No-ah · O-li-vi-a)를 나눈다(2026-12-09 GPT r1 GA7)
    if (언어 === 'en') {
      const 나뉜 = [];
      for (const [a, b] of 덩이) {
        let 시작 = a;
        for (let k = a + 1; k < b; k++) if (영어갈림모음.has(바탕글자(u[k - 1].글) + 바탕글자(u[k].글))) { 나뉜.push([시작, k]); 시작 = k; }
        나뉜.push([시작, b]);
      }
      덩이.splice(0, 덩이.length, ...나뉜);
    }
    if (언어 === 'en' && 덩이.length >= 2) {
      const [a, b] = 덩이[덩이.length - 1];
      if (b === u.length && b - a === 1 && 바탕글자(u[a].글) === 'e' && a > 0 && !u[a - 1].모음) 덩이.pop();
    }
    if (!덩이.length) { out.push(낱); continue; }
    let 시작 = 0;
    덩이.forEach(([, b], k) => {
      if (k === 덩이.length - 1) { out.push(u.slice(시작).map((x) => x.글).join('')); return; }
      const 끝 = Math.max(b, 덩이[k + 1][0] - 1);
      out.push(u.slice(시작, 끝).map((x) => x.글).join(''));
      시작 = 끝;
    });
  }
  return out.filter(Boolean);
}
/** 소리 조각 목록을 한글 음절에 하나씩 댄다(받침 음절은 같은 파트 바로 뒤 홀자음을 붙이고, 남으면 마지막에 붙인다) — 키릴조각과 같은 셈 */
function 조각대기(조각, 음절들) {
  const 결과 = [];
  let p = 0;
  for (const s of 음절들) {
    if (p >= 조각.length) { 결과.push(s); continue; }
    const 앞 = 조각[p++];
    let 글조각 = 앞.글;
    const j = 자모나누기(s);
    if (j && j.종성 && p < 조각.length && 조각[p].홀자음 && 조각[p].파트 === 앞.파트) 글조각 += 조각[p++].글;
    결과.push(글조각);
  }
  if (p < 조각.length && 결과.length) 결과[결과.length - 1] += 조각.slice(p).map((x) => x.글).join('');
  return 결과;
}
export function 라틴조각(이름, 음절들, 언어) {
  const 조각 = [];
  String(이름).split(/[\s-]+/).filter(Boolean).forEach((낱, 몇째) => {
    const u = 라틴단위(낱.toLowerCase(), 언어);
    for (let i = 0; i < u.length;) {
      // en 갈림 모음(Mi-a · Li-am)은 라틴음절과 같은 자리에서 조각을 나눈다(2026-12-09 GB12)
      const 갈림 = (j) => 언어 === 'en' && j > 0 && u[j - 1].모음 && 영어갈림모음.has(바탕글자(u[j - 1].글) + 바탕글자(u[j].글));
      const 뒤모음 = (k) => { let j = k; while (j < u.length && u[j].모음 && !갈림(j)) j++; return j; };
      if (u[i].모음) { const j = 뒤모음(i + 1); 조각.push({ 글: u.slice(i, j).map((x) => x.글).join(''), 홀자음: false, 파트: 몇째 }); i = j; continue; }
      if (i + 1 < u.length && u[i + 1].모음) { const j = 뒤모음(i + 2); 조각.push({ 글: u.slice(i, j).map((x) => x.글).join(''), 홀자음: false, 파트: 몇째 }); i = j; continue; }
      조각.push({ 글: u[i].글, 홀자음: true, 파트: 몇째 }); i++;
    }
  });
  return 조각대기(조각, 음절들);
}
const 가나꼴 = /[\u3041-\u3096\u30A1-\u30FA\u30FC]/;
const 작은가나 = /[ゃゅょぁぃぅぇぉャュョァィゥェォ]/;
const 오단 = 'おこごそぞとどのほぼぽもよろをょオコゴソゾトドノホボポモヨロヲョ';
const 우단 = 'うくぐすずつづぬふぶぷむゆるゅウクグスズツヅヌフブプムユルュ';
const 에단 = 'えけげせぜてでねへべぺめれエケゲセゼテデネヘベペメレ';
/** 가나 이름의 글자(日本語 N文字 — 작은 가나 · ー도 한 글자) */
export const 가나글자 = (가나) => [...String(가나 || '')].filter((c) => 가나꼴.test(c));
/** 가나 → 한글 음절마다 그 소리의 가나 조각(요음은 앞 글자에, 장음 ー · 오단/우단 뒤 う · 에단 뒤 い는 앞 조각에, ん · っ는 받침 음절에) */
export function 가나조각(가나, 음절들) {
  const 단위 = [];
  for (const c of 가나글자(가나)) {
    const 앞 = 단위[단위.length - 1];
    const 끝글 = 앞 ? [...앞.글].pop() : '';
    if (앞 && (작은가나.test(c) || c === 'ー' || (/[うウ]/.test(c) && (오단 + 우단).includes(끝글)) || (/[いイ]/.test(c) && 에단.includes(끝글)))) { 앞.글 += c; continue; }
    단위.push({ 글: c, 홀자음: /[んンっッ]/.test(c), 파트: 0 });
  }
  return 조각대기(단위, 음절들);
}

const 조각모음꼴 = /[aeiouyаеёиоуыэюяўөүі]/i;
const 받침가나 = /[んンっッ]/;
/** 소리 조각에 원래 말의 모음이 있나 — 라틴 · 키릴은 모음 글자(ư · ơ 같은 덧표는 바탕 글자로), 가나는 ん · っ 밖의 글자 */
const 조각에모음 = (조각) => [...String(조각 || '').normalize('NFD')].some((c) => 조각모음꼴.test(c) || (가나꼴.test(c) && !받침가나.test(c)));
/**
 * 붉게 강조할 음절(hot) — 원래 말에 없던 새 음절.
 * mn은 예전 새음절인가 그대로(받침 없이 ㅡ로 끝난 음절). mn 밖 언어는 한글 글자 수가 원래 음절 수보다 실제로 많을 때만,
 * ㅡ로 끝난 음절 가운데 맞댄 소리 조각에 원래 모음이 없는(자음만 떨어져 나온) 음절을 강조한다 —
 * 일본어 う단(스즈키 ← すずき) · 베트남어 ư(트 ← Thư)처럼 원어에 있는 모음 음절은 강조하지 않는다(2026-12-09 Fable 검토 P1-1).
 */
export function 음절강조({ 음절, 원래음절 = [], 조각 = [] }, 언어 = 'mn') {
  if (언어 === 'mn') return 음절.map(새음절인가);
  if (음절.length <= 원래음절.length) return 음절.map(() => false);
  const 후보 = 음절.map(새음절인가);
  // 원어 모음이 맞닿은 음절(Phương → 프엉의 프)은 강조하지 않는다 — 모두 거짓이어도 후보로 되돌리지 않는다(2026-12-09 GPT r1 GA6)
  return 후보.map((h, k) => h && !조각에모음(조각[k]));
}

export function 설정글({ mongolian, hangul, syllables, slotDate, lang = 'mn', variant = '단독', display = null, meaning = null, items = null, mnSyllables = null, pieces = null, rule = null, hot: hot입력 = null, opening = null, double = null }) {
  const hot = Array.isArray(hot입력) ? hot입력.map(Boolean) : syllables.map(새음절인가);
  const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n')}'`;
  const 줄 = (a) => `[${a.map(q).join(', ')}]`;
  const 규칙 = rule || (double ? [`Энэ нэрийн «${double.mark.toUpperCase()}» үсгийг`, 'хоёр удаа бичнэ!'] : hot.some(Boolean) ? ['Зарим гийгүүлэгч', 'тусдаа нэг үе болно!'] : ['Үе бүр', 'нэг нүдэнд бичигдэнэ!']);
  const 항목글 = Array.isArray(items) && items.length
    ? `  items: [\n${items.map((x) => `    { name: ${q(x.name)}, ${x.display ? `display: ${q(x.display)}, ` : ''}hangul: ${q(x.hangul)}, syllables: ${줄(x.syllables)}, origSyllables: ${줄(x.origSyllables)}, pieces: ${줄(x.pieces)}, hot: [${(Array.isArray(x.hot) ? x.hot.map(Boolean) : x.syllables.map(새음절인가)).join(', ')}], vo: { syl: [${x.syllables.map(() => '0.48').join(', ')}], full: 1.4 } },`).join('\n')}\n  ],\n`
    : '';
  return `// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/name/config.ts).
// mnSyllables · pieces · rule · vo는 초안이다 — 원어민 검문과 TTS 실측 뒤 고친다.
// lang: 화면 언어(mn 밖은 locale.ts LOCALE_UI) · variant: 단독 · TOP3 · 뜻풀이 · mnSyllables: 원래 말의 음절(mn 밖 언어도 같은 칸) · items: TOP3 세 이름(쓰는 순서)
// opening: 여는 장면 쓰기먼저 · 완성먼저 · 조립(Opening.tsx) — 없으면 이름표가 그대로 서 있는 예전 화면
export type NameItem = {
  name: string;
  display?: string;
  hangul: string;
  syllables: string[];
  origSyllables: string[];
  pieces: string[];
  hot: boolean[];
  vo?: { syl: number[]; full: number };
};

// 두 번 적는 소리(새편.mjs --두번소리) — л이 모음 사이에 있으면 한글은 ㄹ을 받침과 첫소리로 두 번 적는다(한 번이면 р로 읽힌다).
// mark: 원래 말 글자 · jamo: 한글 자모 · right · wrong: [한글, 읽히는 소리] · at: 규칙 목소리에서 둘째 문장이 시작하는 때(초, 실측으로 고친다)
export type DoubleSound = { mark: string; jamo: string; right: [string, string]; wrong: [string, string]; at: number };

export type NameConfig = {
  mongolian: string;
  hangul: string;
  syllables: string[];
  slotDate: string;
  mnSyllables: string[];
  pieces: string[];
  hot: boolean[];
  sylIds: string[];
  rule: string[];
  vo: { hook: number; syl: number[]; full: number; rule: number; cta: number };
  theme?: number;
  lang?: string;
  variant?: string;
  display?: string;
  meaning?: string | null;
  opening?: string;
  double?: DoubleSound;
  items?: NameItem[];
};

export const CONFIG: NameConfig = {
  mongolian: ${q(mongolian)},
  hangul: ${q(hangul)},
  syllables: ${줄(syllables)},
  slotDate: ${q(slotDate)},
  mnSyllables: ${줄(mnSyllables || 몽골음절(mongolian))},
  pieces: ${줄(pieces || 키릴조각(mongolian, syllables))},
  hot: [${hot.join(', ')}],
  sylIds: ${줄(syllables.map((_, k) => `s${k + 1}`))},
  rule: ${줄(규칙)},
  vo: { hook: 2.8, syl: [${syllables.map(() => '0.48').join(', ')}], full: 1.4, rule: 4.6, cta: 4.0 },
  lang: ${q(lang)},
  variant: ${q(variant)},
${opening ? `  opening: ${q(opening)},\n` : ''}${double ? `  double: { mark: ${q(double.mark)}, jamo: ${q(double.jamo)}, right: ${줄(double.right)}, wrong: ${줄(double.wrong)}, at: ${double.at} },\n` : ''}${display ? `  display: ${q(display)},\n` : ''}${meaning ? `  meaning: ${q(meaning)},\n` : ''}${항목글}};
`;
}

function 기획글({ 편이름, 이름, 한글, 음절, 슬롯, 출처, 획, 편폴더, 칸글, 여는줄 = null, 두번 = null }) {
  const n = 음절.length;
  const 편길 = 적을경로(편폴더, '').replace(/\/$/, '');
  const 원천길 = posix(path.relative(뿌리, 자산원천기본));
  return `# ${편이름} — 손글씨이름(몽골 ${칸글} 칸)

- 형식: 손글씨이름 · 칸: ${슬롯} ${칸글}(KST) · 목표 길이 18~20초
- 이름: ${이름} → ${한글} (${n}음절: ${음절.join(' · ')}) · 한글 표기 출처: ${출처}
- 틀: docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs (엔진: 첫 편 LAB_몽골이름한글2_mn_20261207)
- 개인정보: 댓글 이름은 이름 한 어절만 쓴다 — 작성자 · 핸들 · 프로필은 적지 않는다(LAB.md 43줄)

## 칸표

| 칸 | 초 | 길이 | 크기 | 구도 | 새로 일어나는 일 | 말(몽골어) | 글 |
|---|---|---|---|---|---|---|---|
| 1 | 0.0 | 2.8 | ${여는줄 ? 여는줄.join(' | ') : `가까이 | 이름표 정면 | 이름표 「САЙН УУ / миний нэр ${이름}」가 붙는다`} | 훅 — 이 이름을 한글로 쓰면? | Монгол нэрээ солонгос үсгээр бичвэл? |
| 2 | 2.4 | ${(n * 0.55 + 1).toFixed(1)} | 아주 가까이 | 펜 끝 | 마커가 ${음절.join(' · ')}를 한 음절씩 쓴다 · 음절마다 한국어 소리 | (한국어 음절 소리) | 번호 1~${n} |
| 3 | ${(3 + n * 0.55).toFixed(1)} | 1.5 | 가까이 | 이름표 전체 | ${한글} 전체를 한 번에 읽는다 · 「→ ${n} үе!」 알약 | (한국어 이름 전체) | → Солонгос үсгээр ${n} үе! |
| 4 | ${(4.7 + n * 0.55).toFixed(1)} | ${두번 ? `5.2 | 가까이에서 넓게 | 이름표에서 위아래 큰 카드 두 장으로 | ㄹ 두 자리가 차례로 물들고, 위 카드에는 「${두번.right[0]}」이 옮겨 가고 아래 카드에는 「${두번.wrong[0]}」을 펜이 써서 견준다 | 두 번 적는다, 한 번이면 ${두번.wrong[1]}이 된다 | ${두번.mark.toUpperCase()} × 2 ${두번.right.join(' → ')} ✓ / ${두번.mark.toUpperCase()} × 1 ${두번.wrong.join(' → ')} ✗` : '4.6 | 가까이 | 이름표 + 강조 음절 | 몽골어에 없던 음절이 붉게 뛴다 | 규칙 한 줄 | 규칙 두 줄'} |
| 5 | ${(9.5 + n * 0.55).toFixed(1)} | 4.0 | 넓게 | 빈 이름표 + 물음표 | 빈 이름표에 물음표를 쓴다 · 댓글 안내 | 당신 이름은 몇 음절? 댓글에 | Нэрээ сэтгэгдэлд бичээрэй ↓ |

## 체크리스트

- [ ] 원어민 몽골어 대본 검문(검문/대본_mn.txt) — 맞춤법 · 존댓말 · 이름 발음
- [ ] 정적 자산(remotion/public/ — 첫 편 \`${원천길}/\`에서 복사, 없으면 그 자리에 먼저 놓는다): ${정적자산.map((x) => `\`${x}\``).join(' · ')}
- [ ] 이 편 소리(remotion/public/): ${편소리(n).map((x) => `\`${x}\``).join(' · ')}
- [ ] TTS 받은 뒤 src/name/config.ts 「vo」 실측 길이로 고치기 · pieces(키릴 조각 초안) 확인
- [ ] 렌더(npx remotion render name-mn out/video.mp4) 뒤 -14.5 LUFS 음량 마감(tools/음량마감.mjs)
- [ ] 게시 전 \`node tools/올리기전검사.js ${편길}\`
- [ ] 다음 이름: node tools/손글씨이름수집.js 다음후보
${획.모르는자모.length || 획.없는꼴.length ? `\n## 엔진 확장 필요\n\n- src/film/hangul.ts JAMO에 획이 없는 자모: ${획.모르는자모.join(' · ') || '없음'}\n- 아래 모음 + 받침 꼴(엔진에 자리 없음): ${획.없는꼴.join(' · ') || '없음'}\n` : ''}`;
}

function 대본글({ 이름, 한글, 음절, 슬롯, 두번 = null }) {
  const n = 음절.length;
  // 끝 문장은 그날 끝 화면 문구를 그대로 읽는다 — 눈과 귀에 다른 물음이 들어오지 않게(2026-12-22 검수)
  const 끝 = 끝문구표[테마번호(슬롯)];
  return `# 손글씨이름 대본 초안(몽골어) — 원어민 검문 전
# 이름: ${이름} → ${한글} (${n} үе)

[훅] ${이름} гэдэг нэрийг солонгос үсгээр бичвэл ямар болох вэ?
[음절] ${음절.join(' / ')}
[전체] ${한글}
[규칙] ${두번 ? `Энэ нэрийн эл үсгийг хоёр удаа бичнэ! Ганц бичвэл ${두번.wrong[1]} болчихно.` : `Монгол хэлээр ${몽골음절(이름).length} үе, солонгос үсгээр ${n} үе болж байна.`}
[끝] ${끝.ask.join(' ')} ${끝.comment.replace(/\s*↓$/, '')}!
`;
}

/** mn 밖 언어 · 변주 편의 화면 문구 묶음 — mn은 Film.tsx 몽골어 문구(끝 문구는 끝문구표 테마), 그 밖은 locale.ts LOCALE_UI 그대로 */
export function 편문구({ 언어 = 'mn', 변주 = '단독', 슬롯 = null, hot = false, 원래수 = 0, 한글수 = 0, 문구표 = 화면문구읽기() } = {}) {
  const 머리 = 문구표.VARIANT_BADGE[언어]?.[변주] ?? '';
  if (언어 === 'mn') {
    const 끝 = 끝문구표[테마번호(슬롯)];
    return { 머리, 제목: ['Монгол нэрээ', 'солонгос үсгээр бичвэл?'], 규칙: hot ? ['Зарим гийгүүлэгч', 'тусдаа нэг үе болно!'] : ['Үе бүр', 'нэг нүдэнд бичигдэнэ!'],
      원래줄: `Монгол хэлээр ${원래수} үе`, 한글줄: `→ Солонгос үсгээр ${한글수} үе!`, 물음: [...끝.ask], 댓글: 끝.comment, 인사: 'САЙН УУ', 내이름: 'миний нэр', 고리: 'synk.im/name' };
  }
  const L = 문구표.LOCALE_UI[언어];
  return { 머리, 제목: [...L.title], 규칙: [...(hot ? L.ruleHot : L.rulePlain)], 원래줄: L.origSyl(원래수), 한글줄: L.koSyl(한글수), 물음: [...L.ask], 댓글: L.comment, 인사: L.hello, 내이름: L.myName, 고리: L.link };
}

/** 여는 장면 칸표 한 줄(크기 · 구도 · 새로 일어나는 일) */
export function 여는장면줄(여는장면, { 한글, 음절, 조각 }) {
  if (여는장면 === '쓰기먼저') return ['아주 가까이', '화면 가득 당긴 이름표', `펜이 0초부터 첫 글자 「${음절[0]}」를 크게 쓰고 이름표로 물러난다`];
  if (여는장면 === '완성먼저') return ['아주 가까이', '화면 가득 당긴 이름표', `펜이 「${한글}」의 마지막 획을 마무리하고, 다 쓴 종이가 쓸려 나가며 밑에서 빈 이름표가 나타난다`];
  if (여는장면 === '조립') return ['아주 가까이', '화면 가득 당긴 이름표', `원래 말 조각 ${조각.join(' · ')}이 하나씩 뒤집혀 ${음절.join(' · ')}이 된다`];
  return null;
}

/** mn 밖 언어 · 변주 편 기획표 — 「이름 → 한글」 줄은 tools/손글씨이름수집.js가 제작된 이름으로 다시 읽는다(TOP3 세 이름 모두) */
function 기획글다국어({ 편이름, 언어, 변주, 항목들, 슬롯, 칸, 획, 편폴더, 뜻, 문구, 여는줄 = null }) {
  const 편길 = 적을경로(편폴더, '').replace(/\/$/, '');
  const 원천길 = posix(path.relative(뿌리, 자산원천기본));
  const 이름줄 = 항목들.map((x, i) => `- 이름${항목들.length > 1 ? ` ${i + 1}(화면 숫자 ${항목들.length - i})` : ''}: ${x.이름}${x.표시 && x.표시 !== x.이름 ? `(${x.표시})` : ''} → ${x.한글} (${x.음절.length}음절: ${x.음절.join(' · ')} · 원래 ${x.원래음절.length}음절: ${x.원래음절.join(' · ')}) · 한글 표기 출처: ${x.출처}`).join('\n');
  const 첫 = 항목들[0];
  const 칸표 = 변주 === 'TOP3'
    ? [
      `| 1 | 0.0 | 1.6 | 가까이 | 이름표 정면 | 머리표 「${문구.머리}」 · 제목 두 줄 | 훅 | ${문구.제목.join(' / ')} |`,
      ...항목들.map((x, i) => `| ${i + 2} | ~${(1.6 + i * 4.6).toFixed(1)} | ~4.6 | 아주 가까이 | 펜 끝 | 숫자 ${항목들.length - i}가 붙고 마커가 ${x.음절.join(' · ')}를 쓴다 · 음절마다 한국어 소리 · 이름 전체 | (한국어 음절 · 이름) | ${x.표시 || x.이름} · 음절 줄 · 한글 글자 수 |`),
      `| ${항목들.length + 2} | 끝 | 4.0 | 넓게 | 빈 이름표 + 물음표 | 댓글 안내 · 링크 | 끝 안내 | ${문구.물음.join(' / ')} · ${문구.댓글} |`,
    ]
    : [
      `| 1 | 0.0 | 2.8 | ${여는줄 ? 여는줄.join(' | ') : `가까이 | 이름표 정면 | 이름표 「${문구.인사} / ${문구.내이름} ${첫.표시 || 첫.이름}」`}${문구.머리 ? ` · 머리표 「${문구.머리}」` : ''} | 훅 | ${문구.제목.join(' / ')} |`,
      `| 2 | 2.4 | ${(첫.음절.length * 0.55 + 1).toFixed(1)} | 아주 가까이 | 펜 끝 | 마커가 ${첫.음절.join(' · ')}를 한 음절씩 쓴다 · 음절마다 한국어 소리 | (한국어 음절 소리) | 번호 1~${첫.음절.length} |`,
      `| 3 | ${(3 + 첫.음절.length * 0.55).toFixed(1)} | 1.5 | 가까이 | 이름표 전체 | 이름 전체를 한 번에 읽는다 | (한국어 이름 전체) | ${문구.원래줄} · ${문구.한글줄} |`,
      변주 === '뜻풀이'
        ? `| 4 | ${(4.7 + 첫.음절.length * 0.55).toFixed(1)} | 4.6 | 가까이 | 이름표 + 뜻 카드 | 이름 뜻 카드(이름 → 한글${뜻 ? ' · 뜻' : ''}) | 규칙 · 뜻 | ${문구.규칙.join(' / ')}${뜻 ? ` · ${뜻}` : ''} |`
        : `| 4 | ${(4.7 + 첫.음절.length * 0.55).toFixed(1)} | 4.6 | 가까이 | 이름표 + 강조 음절 | 새로 생긴 음절이 붉게 뛴다 | 규칙 한 줄 | ${문구.규칙.join(' / ')} |`,
      `| 5 | ${(9.5 + 첫.음절.length * 0.55).toFixed(1)} | 4.0 | 넓게 | 빈 이름표 + 물음표 | 빈 이름표에 물음표 · 댓글 안내 | 끝 안내 | ${문구.물음.join(' / ')} · ${문구.댓글} |`,
    ];
  const 소리 = 편소리(첫.음절.length, 언어, { 변주, 음절수들: 항목들.map((x) => x.음절.length) });
  const 구성 = `name-${언어}`;
  return `# ${편이름} — 손글씨이름(${나라이름[언어]} · ${변주})

- 형식: 손글씨이름 · 변주: ${변주} · 언어: ${언어} · 칸: ${슬롯} 현지 ${칸.현지}(${칸.시간대}) · 목표 길이 ${변주 === 'TOP3' ? '20~24초' : '18~20초'}
${이름줄}
${변주 === '뜻풀이' ? `- 이름 뜻(카드): ${뜻 || '미지정 — 카드에는 이름 → 한글만 보인다(--뜻으로 현지어 뜻을 넣는다)'}\n` : ''}- 틀: docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs (화면 문구: remotion/src/name/locale.ts 확정 문구 · 엔진: 첫 편 LAB_몽골이름한글2_mn_20261207)
- 개인정보: 댓글 이름은 이름 한 어절만 쓴다 — 작성자 · 핸들 · 프로필은 적지 않는다(LAB.md 43줄)

## 칸표

| 칸 | 초 | 길이 | 크기 | 구도 | 새로 일어나는 일 | 말 | 글 |
|---|---|---|---|---|---|---|---|
${칸표.join('\n')}

## 체크리스트

- [ ] 원어민 대본 검문(검문/대본_${언어}.txt) — 맞춤법 · 이름 발음
- [ ] 정적 자산(remotion/public/ — 첫 편 \`${원천길}/\`에서 복사): ${정적자산.map((x) => `\`${x}\``).join(' · ')}
- [ ] 이 편 소리(remotion/public/): ${소리.map((x) => `\`${x}\``).join(' · ')}
- [ ] TTS 받은 뒤 src/name/config.ts 「vo」 실측 길이로 고치기 · pieces(소리 조각 초안) · mnSyllables(원래 음절 초안) 확인
- [ ] 렌더(npx remotion render ${구성} out/video.mp4) 뒤 -14.5 LUFS 음량 마감(tools/음량마감.mjs)
- [ ] 게시 전 \`node tools/올리기전검사.js ${편길}\`
- [ ] 다음 이름: node tools/손글씨이름수집.js 다음후보 --언어 ${언어}
${획.모르는자모.length || 획.없는꼴.length ? `\n## 엔진 확장 필요\n\n- src/film/hangul.ts JAMO에 획이 없는 자모: ${획.모르는자모.join(' · ') || '없음'}\n- 아래 모음 + 받침 꼴(엔진에 자리 없음): ${획.없는꼴.join(' · ') || '없음'}\n` : ''}`;
}

/** mn 밖 언어 · 변주 편 대본 초안 — 문구는 화면 확정 문구(locale.ts · Film.tsx)에서만 가져온다(새 문장을 짓지 않는다) */
function 대본글다국어({ 언어, 변주, 항목들, 뜻, 문구 }) {
  const 첫 = 항목들[0];
  const 줄 = [`# 손글씨이름 대본 초안(${나라이름[언어]} · ${언어} · 변주 ${변주}) — 원어민 검문 전`, `# 이름: ${항목들.map((x) => `${x.이름} → ${x.한글}`).join(' · ')}`, ''];
  if (문구.머리) 줄.push(`[머리] ${문구.머리}`);
  줄.push(`[훅] ${문구.제목.join(' ')}`);
  if (변주 === 'TOP3') {
    항목들.forEach((x, i) => { 줄.push(`[이름 ${항목들.length - i}] ${x.표시 || x.이름} → ${x.한글} (${x.음절.join(' / ')})`); });
  } else {
    줄.push(`[음절] ${첫.음절.join(' / ')}`, `[전체] ${첫.한글}`, `[규칙] ${문구.원래줄} ${문구.한글줄} ${문구.규칙.join(' ')}`);
    if (변주 === '뜻풀이') 줄.push(`[뜻] ${뜻 || '(미지정 — --뜻으로 현지어 뜻을 넣는다)'}`);
  }
  줄.push(`[끝] ${문구.물음.join(' ')} ${문구.댓글.replace(/\s*↓$/, '')}`);
  return `${줄.join('\n')}\n`;
}

// 엔드카드 문구표 — remotion/src/name/Film.tsx의 THEMES 6종(yourName · ask · comment)과 같은 순서 · 같은 글자다. 한쪽만 고치지 않는다.
// 슬롯 날짜의 UTC 일수(1970-01-01 기준)로 고르므로 월·연 경계(12-31 → 01-01 포함)까지 이웃한 날의 끝줄이 겹치지 않는다(Film.tsx pickTheme과 같은 셈).
export const 끝문구표 = Object.freeze([
  { ask: ['Таны нэр', 'хэдэн үе болох бол?'], comment: 'Нэрээ сэтгэгдэлд бичээрэй ↓' },
  { ask: ['Энэ удаад хэний нэрийг', 'бичүүлэх вэ?'], comment: 'Доор бичээд үлдээгээрэй ↓' },
  { ask: ['Таны нэр солонгосоор', 'яаж бичигдэх бол?'], comment: 'Нэрээ доор үлдээгээрэй ↓' },
  { ask: ['Дараагийн дугаарт', 'таны нэр орох уу?'], comment: 'Сэтгэгдэлд нэрээ бичээрэй ↓' },
  { ask: ['Солонгос үсгээр нэрээ', 'харж үзмээр байна уу?'], comment: 'Доор нэрээ бичээрэй ↓' },
  { ask: ['Таны нэр хэдэн', 'үсгээр бичигдэх вэ?'], comment: 'Нэрээ коммент дээр бичээрэй ↓' },
].map((r) => Object.freeze({ ask: Object.freeze([...r.ask]), comment: r.comment })));
export const 테마번호 = (슬롯, theme) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(슬롯 ?? ''));
  const dayIndex = m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : 0;
  const base = typeof theme === 'number' && Number.isFinite(theme) ? Math.trunc(theme) : dayIndex;
  const n = 끝문구표.length;
  return ((base % n) + n) % n;
};
export const 끝줄고르기 = (슬롯, theme) => {
  const { ask, comment } = 끝문구표[테마번호(슬롯, theme)];
  return `${ask.join(' ')} / ${comment.replace(/\s*↓$/, '')}`;
};

function 준비글({ 편폴더, 이름, 한글, 음절, 날짜, 슬롯, 칸 }) {
  const 경로 = (안) => 적을경로(편폴더, 안);
  const 영상 = 경로('게시/01-ig-fb-mn/video.mp4');
  const 표지 = 경로('게시/01-ig-fb-mn/cover.png');
  const 판 = 계정들.map((계정) => {
    const 시각 = 칸.판시각[계정];
    const 플 = 계정.replace(/^lab-/, '');
    if (계정 === 'lab-youtube') return { 계정, 파일: 영상, 시각, 게시글: 경로('게시/02-youtube-mn/게시문안.txt'), 표지, AI표시: false, 원고: 경로('게시/02-youtube-mn/원고.json') };
    return { 계정, 파일: 영상, 시각, 게시글: 경로(`게시/01-ig-fb-mn/캡션_mn_${플}.txt`), 첫댓글: 경로('게시/01-ig-fb-mn/첫댓글_mn.txt'), 표지, AI표시: false };
  });
  return {
    브랜드: 'LAB',
    날짜,
    슬롯,
    성격: '상시',
    역할: '유입',
    형식: '손글씨이름',
    포맷: '손글씨이름',
    시한: null,
    상태: '제작 중',
    제목: `몽골 이름 한글 손글씨 — ${이름}(${몽골음절(이름).length}음절) → ${한글}(${음절.length}음절) · 댓글 참여형(${슬롯} ${칸.한국} 칸)`,
    기획: 경로('기획.md'),
    손글씨이름: { 이름, 한글, 음절 },
    최종본: [영상],
    판,
    미룰편: [],
    끝줄: 끝줄고르기(슬롯),
    빠진판: { 'lab-telegram': '2026-12-03 발행 중단' },
  };
}

/** 언어 · 변주 편 준비.json — mn 단독은 준비글 그대로에 「언어」 · 「손글씨변주」 · 「nameRequestPost」만 더한다 */
function 준비글다국어({ 편폴더, 언어, 변주, 항목들, 날짜, 슬롯, 칸, 뜻, 문구, 여는장면 = null }) {
  const 첫 = 항목들[0];
  let 준비;
  if (언어 === 'mn') {
    준비 = 준비글({ 편폴더, 이름: 첫.이름, 한글: 첫.한글, 음절: 첫.음절, 날짜, 슬롯, 칸 });
  } else {
    const 경로 = (안) => 적을경로(편폴더, 안);
    const 영상 = 경로(`게시/01-${언어}/video.mp4`);
    const 표지 = 경로(`게시/01-${언어}/cover.png`);
    const 판 = 언어계정[언어].map((계정) => {
      const 시각 = 칸.판시각[계정];
      if (/youtube$/.test(계정)) return { 계정, 파일: 영상, 시각, 게시글: 경로(`게시/02-youtube-${언어}/게시문안.txt`), 표지, AI표시: false, 원고: 경로(`게시/02-youtube-${언어}/원고.json`), 언어 };
      const 플 = 계정.replace(/^lab-[a-z]+-/, '');
      return { 계정, 파일: 영상, 시각, 게시글: 경로(`게시/01-${언어}/캡션_${언어}_${플}.txt`), 첫댓글: 경로(`게시/01-${언어}/첫댓글_${언어}.txt`), 표지, AI표시: false, 언어 };
    });
    준비 = {
      브랜드: 'LAB', 날짜, 슬롯, 성격: '상시', 역할: '유입', 형식: '손글씨이름', 포맷: '손글씨이름', 시한: null, 상태: '제작 중', 제목: '', 기획: 경로('기획.md'),
      손글씨이름: { 이름: 첫.이름, 한글: 첫.한글, 음절: 첫.음절 }, 최종본: [영상], 판, 미룰편: [], 끝줄: `${문구.물음.join(' ')} / ${문구.댓글.replace(/\s*↓$/, '')}`,
    };
  }
  const 칸글 = 언어 === 'mn' ? `${슬롯} ${칸.한국} 칸` : `${슬롯} 현지 ${칸.현지} 칸`;
  const 나라 = `${나라이름[언어]} 이름 한글 손글씨`;
  if (변주 === 'TOP3') {
    준비.제목 = `${나라} TOP3 — ${항목들.map((x) => `${x.이름} → ${x.한글}`).join(' · ')} · 댓글 참여형(${칸글})`;
    // 원래이름(サクラ 등 이름과 다른 원래 표기)도 적는다 — 다시 세울 때 화면 표기를 되살린다(2026-12-09 B3 · GB13)
    준비.손글씨이름 = { 이름: 첫.이름, 한글: 첫.한글, 음절: 첫.음절, 이름들: 항목들.map((x) => ({ 이름: x.이름, 한글: x.한글, 음절: x.음절, ...(언어 !== 'mn' && x.원래이름 && x.원래이름 !== x.이름 ? { 원래이름: x.원래이름 } : {}) })) };
  } else if (언어 !== 'mn' || 변주 === '뜻풀이') {
    준비.제목 = `${나라}${변주 === '뜻풀이' ? ' 뜻풀이' : ''} — ${첫.이름}(${첫.원래음절.length}음절) → ${첫.한글}(${첫.음절.length}음절) · 댓글 참여형(${칸글})`;
  }
  if (변주 === '뜻풀이' && 뜻) 준비.손글씨이름 = { ...준비.손글씨이름, 뜻 };
  if (언어 !== 'mn' && 첫.원래이름 && 첫.원래이름 !== 첫.이름 && 변주 !== 'TOP3') 준비.손글씨이름 = { ...준비.손글씨이름, 원래이름: 첫.원래이름 };
  if (언어 === 'mn' && 변주 !== '단독') 준비.끝줄 = 끝줄고르기(슬롯);
  준비.언어 = 언어;
  준비.손글씨변주 = 변주;
  if (여는장면) 준비.여는장면 = 여는장면;
  준비.nameRequestPost = true;
  if (작업실등록끔.includes(언어)) 준비.작업실등록 = false;
  return 준비;
}

/** 이름 하나의 화면 자료(원래 음절 · 소리 조각 · 화면 이름) — mn은 키릴 셈 그대로 */
export function 항목만들기(정함, 언어 = 'mn') {
  const 강조붙이기 = (x) => ({ ...x, 강조: 음절강조(x, 언어) });
  const { 이름, 음절 } = 정함;
  if (언어 === 'mn') return 강조붙이기({ ...정함, 표시: null, 원래음절: 몽골음절(이름), 조각: 키릴조각(이름, 음절) });
  if (언어 === 'ja') {
    const 원 = String(정함.원래이름 || '');
    const 표시 = 가나꼴.test(원) && 가나글자(원).length === [...원].length ? 원 : (다국어.로마자를가나로(이름) || null);
    const 가나 = 가나글자(표시);
    return 강조붙이기({ ...정함, 표시, 원래음절: 가나.length ? 가나 : 라틴음절(이름, 'ja'), 조각: 가나.length ? 가나조각(표시, 음절) : 라틴조각(이름, 음절, 'ja') });
  }
  const 원래음절 = 언어 === 'vi' ? String(이름).split(/[\s-]+/).filter(Boolean) : 라틴음절(이름, 언어);
  return 강조붙이기({ ...정함, 표시: null, 원래음절, 조각: 라틴조각(이름, 음절, 언어) });
}

/** 이름 · 한글 · 음절을 정한다(--다음이름 → 후보 장부, --이름 → 변환, --한글이 있으면 그 표기) */
export function 이름정하기({ 이름 = null, 한글 = null, 한글출처 = null, 다음이름 = false, 후보파일, 마케팅폴더, 자기이름 = null, 자기한글 = null, 더볼폴더들 = [], 언어 = 'mn', 원래이름: 원래이름입력 = null } = {}) {
  let 출처 = '';
  const 장부언어 = 언어; // mn도 'mn'으로 넘겨 다른 나라 장부(언어 칸)를 섞어 읽지 않는다(2026-12-09 Fable 검토 P1-2)
  const 장부파일 = 후보파일 || 수집.기본후보파일경로(언어);
  // --다음이름 --덮어쓰기로 이 편을 다시 세우면, 이 편 준비.json(없으면 config.ts)에 적힌 자기 이름을 장부의 제작됨 여부와 상관없이 그대로 쓴다 —
  // 다른 후보로 바뀌어 이미 받은 vo/pick/s1.wav와 어긋나지 않는다(CA6 · 2026-12-07 GA2)
  if (다음이름 && !이름 && 자기이름) {
    이름 = 자기이름;
    let 항목 = null;
    try { 항목 = (수집.장부읽기(장부파일, 장부언어).후보 || []).find((x) => x && x.이름 === 자기이름) || null; } catch { /* 장부가 없어도 자기 이름은 지킨다 */ }
    if (!한글) 한글 = 자기한글 || 항목?.한글 || null;
    출처 = `이 편 다시 세움(자기 이름 유지${항목 ? ` · 요청 ${항목.요청수 ?? 0}건` : ''})`;
  }
  if (다음이름 && !이름) {
    // --마케팅폴더를 따로 주지 않았으면 편 폴더의 부모(저장소 밖 임시 자리 포함)에 이미 만든 편도 제작됨으로 친다(GA9)
    if (!fs.existsSync(장부파일)) throw new 편틀오류(`손글씨이름 후보 장부가 없다(${언어}): ${path.basename(장부파일)} — node tools/손글씨이름수집.js --언어 ${언어} 수집 으로 먼저 만든다`);
    const 더본 = new Set();
    for (const d of 더볼폴더들) for (const n of 수집.제작된이름들(d, 언어)) 더본.add(String(n).toLowerCase());
    const 후보 = 다음후보모음({ 수: 더본.size ? 1e6 : 1, 언어, 자기이름, 후보파일, 마케팅폴더 }).filter((x) => !더본.has(String(x.이름).toLowerCase()));
    if (!후보.length) throw new 편틀오류(`다음 이름 후보가 없다(${언어} 장부 소진) — node tools/손글씨이름수집.js --언어 ${언어} 수집 으로 댓글 요청을 먼저 모은다`);
    이름 = 후보[0].이름;
    if (!한글) 한글 = 후보[0].한글;
    출처 = `손글씨이름 후보 장부 1순위(요청 ${후보[0].요청수}건)`;
  }
  if (!이름) throw new 편틀오류('--이름 <몽골이름> 또는 --다음이름이 필요하다');
  const 결과 = 언어 === 'mn' ? 이름한글.변환하기(이름) : 다국어.변환하기(String(이름), { 언어, 이름게시물: true });
  if (!결과.허용) throw new 편틀오류(`안전 필터에 걸려 멈춘다 — ${결과.사유}`);
  const 키릴 = 결과.이름;
  if (한글) {
    한글 = String(한글).trim();
    if (!/^[가-힣]{1,12}$/.test(한글)) throw new 편틀오류(`--한글은 완성형 한글 음절만(1~12자): ${한글}`);
    if (!출처) 출처 = 한글출처 || '직접 입력(--한글)';
  } else {
    한글 = 결과.한글;
    출처 = `${언어 === 'mn' ? 'tools/lib/몽골이름한글.js' : 'tools/lib/다국어이름한글.js'} ${결과.출처}`;
  }
  // 이 편에 저장된 원래 표기(サクラ 등)를 넘겨받으면 그대로 지킨다(2026-12-09 B3 · GB13)
  const 원래 = typeof 원래이름입력 === 'string' && 원래이름입력.trim() ? 원래이름입력.trim() : null;
  return { 이름: 키릴, 한글, 음절: [...한글], 출처, 후보: 결과.후보 || [], 원래이름: 원래 || 결과.원래이름 || 키릴 };
}

/** 장부의 다음 후보(언어 · 자기 이름 제외) — tools/손글씨이름수집.js 다음후보 */
function 다음후보모음({ 수, 언어, 자기이름 = null, 후보파일, 마케팅폴더 }) {
  return 수집.다음후보({ 수, 언어, ...(자기이름 ? { 제외: [].concat(자기이름) } : {}), ...(후보파일 ? { 후보파일 } : {}), ...(마케팅폴더 ? { 마케팅폴더 } : {}) });
}

/**
 * TOP3 세 이름 — --이름들(쓰는 차례 그대로) 또는 --다음이름(장부 미제작 상위 3, 화면 숫자 1이 요청 1위가 되게 3위부터 쓴다).
 * --덮어쓰기 · --보충으로 다시 세우면 준비.json의 세 이름을 그대로 지킨다. 후보가 셋이 안 되면 멈춘다.
 */
export function 세이름정하기({ 이름들 = null, 다음이름 = false, 후보파일, 마케팅폴더, 자기이름들 = null, 자기항목들 = null, 더볼폴더들 = [], 언어 = 'mn' } = {}) {
  // 목록 낱은 이름 글이거나 { 이름, 한글 } — 한글이 있으면 검문 표기 그대로 쓴다(재변환으로 덮지 않는다, 2026-12-09 GPT r1 GA5)
  const 낱다듬기 = (x) => (x && typeof x === 'object'
    ? { 이름: String(x.이름 ?? '').trim(), 한글: typeof x.한글 === 'string' && x.한글.trim() ? x.한글.trim() : null, 원래이름: typeof x.원래이름 === 'string' && x.원래이름.trim() ? x.원래이름.trim() : null }
    : { 이름: String(x).trim(), 한글: null, 원래이름: null });
  let 목록 = Array.isArray(이름들) ? 이름들 : typeof 이름들 === 'string' ? 이름들.split(',') : null;
  if (목록) 목록 = 목록.map(낱다듬기).filter((x) => x.이름);
  let 출처 = '직접 입력(--이름들)';
  let 한글출처 = '이 편에 저장된 검문 표기';
  if (!목록 && 다음이름 && Array.isArray(자기이름들) && 자기이름들.length === 3) { 목록 = 자기이름들.map(낱다듬기); 출처 = '이 편 다시 세움(세 이름 유지)'; }
  if (!목록 && 다음이름) {
    const 장부파일 = 후보파일 || 수집.기본후보파일경로(언어);
    if (!fs.existsSync(장부파일)) throw new 편틀오류(`손글씨이름 후보 장부가 없다(${언어}): ${path.basename(장부파일)} — node tools/손글씨이름수집.js --언어 ${언어} 수집 으로 먼저 만든다`);
    const 더본 = new Set();
    for (const d of 더볼폴더들) for (const n of 수집.제작된이름들(d, 언어)) 더본.add(String(n).toLowerCase());
    const 후보 = 다음후보모음({ 수: 1e6, 언어, 후보파일, 마케팅폴더 }).filter((x) => !더본.has(String(x.이름).toLowerCase())).slice(0, 3);
    if (후보.length < 3) throw new 편틀오류(`TOP3에 쓸 미제작 후보가 ${후보.length}개뿐이다(${언어} 장부 소진) — node tools/손글씨이름수집.js --언어 ${언어} 수집 으로 댓글 요청을 더 모으거나 --이름들 a,b,c를 준다`);
    // 후보는 제자리에서 뒤집지 않는다 — 목록과 출처 요청수 모두 같은 역순(3위 → 2위 → 1위, 마지막이 1위)으로 적는다(2026-12-09 B5 · GB14)
    const 역순 = [...후보].reverse();
    목록 = 역순.map((x) => ({ 이름: String(x.이름), 한글: typeof x.한글 === 'string' && x.한글 ? x.한글 : null, 원래이름: null }));
    출처 = `손글씨이름 후보 장부 상위 3(요청 ${역순.map((x) => x.요청수).join(' · ')}건 — 마지막이 1위)`;
    한글출처 = '후보 장부 표기';
  }
  if (!목록) throw new 편틀오류('--변주 TOP3에는 --이름들 a,b,c 또는 --다음이름이 필요하다');
  if (목록.length !== 3) throw new 편틀오류(`--이름들은 쉼표로 이름 셋: ${목록.map((x) => (typeof x === 'string' ? x : x.이름)).join(',')}`);
  // 이 편에 저장된 같은 이름의 검문 표기(준비.json · config.ts)는 명시 --이름들에도 지킨다
  const 저장된 = (Array.isArray(자기항목들) ? 자기항목들 : []).filter((x) => x && x.이름);
  const 저장 = new Map(저장된.filter((x) => x.한글).map((x) => [String(x.이름).toLowerCase(), String(x.한글)]));
  // 이 편에 저장된 원래 표기(サクラ 등)도 같은 이름(이름 · 원래이름 어느 쪽으로 주어도)이면 지킨다(B3 · GB13)
  const 저장원래 = new Map();
  for (const x of 저장된) if (x.원래이름) for (const k of [x.이름, x.원래이름]) 저장원래.set(String(k).toLowerCase(), { 이름: String(x.이름), 원래이름: String(x.원래이름) });
  const 정함 = 목록.map((n) => {
    const 옛 = 저장원래.get(n.이름.toLowerCase()) || null;
    const 한글 = n.한글 || 저장.get(n.이름.toLowerCase()) || (옛 ? 저장.get(옛.이름.toLowerCase()) : null) || null;
    return 이름정하기({ 이름: 옛 ? 옛.이름 : n.이름, 한글, 한글출처: n.한글 ? 한글출처 : '이 편에 저장된 검문 표기', 언어, 원래이름: n.원래이름 || 옛?.원래이름 || null });
  });
  const 겹 = new Set(정함.map((x) => x.이름.toLowerCase()));
  if (겹.size !== 3) throw new 편틀오류(`TOP3 세 이름이 겹친다: ${정함.map((x) => x.이름).join(', ')}`);
  return 정함.map((x) => ({ ...x, 출처: x.출처 && 출처.startsWith('직접') ? x.출처 : `${출처} · ${x.출처}` }));
}

function 노드모듈잇기(사본, { 부품자리 = undefined, 실행 }) {
  const 모듈 = path.join(사본, 'node_modules');
  if (fs.existsSync(모듈)) return '이미 있음';
  let 상태;
  try {
    const 새편 = require(path.join(뿌리, 'tools', '새편.js'));
    상태 = 새편.부품상태(부품자리 ? { 자리: 부품자리 } : {});
  } catch (e) { return `부품 자리를 못 읽었다(${e.message}) — node tools/새편.js 부품 --실행 뒤 이 편 remotion/에 node_modules를 잇는다`; }
  if (!상태.깔림) return '부품 자리가 아직 깔리지 않았다 — node tools/새편.js 부품 --실행 뒤 node tools/새편.js <편 폴더> --실행 으로 잇는다';
  if (!실행) return '부품 자리로 연결할 예정(junction)';
  fs.symlinkSync(상태.모듈, 모듈, 'junction');
  return '부품 자리로 연결함(junction)';
}

/** 잠금 파일 자리 — os.tmpdir()/synk-template-locks/<실경로 지문>.lock.sqlite(저장소 밖 · Windows는 대소문자 무시) */
// SYNK_TEMPLATE_LOCK_DIR — 시험이 CLI 자식 실행까지 시험 전용 잠금 폴더를 쓰게 하는 자리(2026-12-07 CC10)
export function 잠금경로(대상, { 잠금폴더 = process.env.SYNK_TEMPLATE_LOCK_DIR || path.join(os.tmpdir(), 'synk-template-locks') } = {}) {
  const 열쇠 = 경로열쇠(실경로(대상)); // 정션 · 심볼릭 링크를 거친 경로도 같은 잠금(GA4)
  return path.join(잠금폴더, `${crypto.createHash('sha256').update(열쇠).digest('hex').slice(0, 24)}.lock.sqlite`);
}
function 잠그기(대상, 뜻, { 잠금폴더, 기다림ms }) {
  const 잠금 = OS잠금(잠금경로(대상, 잠금폴더 ? { 잠금폴더 } : {}), { 기다림ms });
  if (잠금.busy) throw new 편틀오류(`다른 실행이 ${뜻}을(를) 잠그고 있다 — 끝난 뒤 다시 실행한다`);
  return 잠금;
}

/** config.ts의 따옴표 글자(작은 · 큰따옴표, 설정글 q의 \\ · \' · \n 이스케이프)를 푼다 — 열쇠 뒤 첫 글자만 읽는다 */
const 설정따옴표 = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"`;
function 설정글자풀기(글) {
  if (typeof 글 !== 'string' || 글.length < 2) return null;
  const 안 = 글.slice(1, -1);
  return 안.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, c) => (c[0] === 'u' && c.length === 5 ? String.fromCharCode(parseInt(c.slice(1), 16)) : c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c));
}
function 설정값(글, 열쇠) {
  const m = new RegExp(`(?:^|[\\s{,])${열쇠}\\s*:\\s*(${설정따옴표})`, 'm').exec(글);
  return m ? 설정글자풀기(m[1]) : null;
}
function 설정줄(글, 열쇠) {
  const m = new RegExp(`(?:^|[\\s{,])${열쇠}\\s*:\\s*\\[([^\\]]*)\\]`, 'm').exec(글);
  return m ? [...m[1].matchAll(new RegExp(설정따옴표, 'g'))].map((x) => 설정글자풀기(x[0])) : null;
}
/**
 * config.ts의 items: [ { … }, … ] 안 객체 블록들 — 따옴표 글자 · 중괄호 · 대괄호 깊이를 세며 맨 위 { … } 블록만 떼어 낸다.
 * 한 줄 꼴이든 여러 줄로 줄바꿈한 정상 TypeScript 꼴이든 같은 블록을 낸다(2026-12-09 GB7). items가 없으면 null.
 */
function 설정항목블록(글) {
  const m = /(?:^|[\s{,])items\s*:\s*\[/m.exec(글);
  if (!m) return null;
  const 블록 = [];
  let 깊이 = 0; // 중괄호 깊이
  let 괄호 = 0; // items 안 대괄호 깊이
  let 시작 = -1;
  let 따옴 = null;
  const 처음 = m.index + m[0].length;
  for (let i = 처음; i < 글.length; i++) {
    const c = 글[i];
    if (따옴) { if (c === '\\') i++; else if (c === 따옴) 따옴 = null; continue; }
    if (c === "'" || c === '"' || c === '`') { 따옴 = c; continue; }
    if (c === '/' && 글[i + 1] === '/') { const 끝 = 글.indexOf('\n', i); i = 끝 < 0 ? 글.length : 끝; continue; }
    if (c === '{') { if (깊이 === 0 && 괄호 === 0) 시작 = i; 깊이++; continue; }
    if (c === '}') { 깊이--; if (깊이 === 0 && 괄호 === 0 && 시작 >= 0) { 블록.push(글.slice(시작, i + 1)); 시작 = -1; } continue; }
    if (c === '[') { 괄호++; continue; }
    if (c === ']') { if (깊이 === 0 && 괄호 === 0) return { 블록, 범위: [m.index, i + 1] }; 괄호--; continue; }
  }
  return { 블록, 범위: [m.index, 글.length] };
}
/**
 * config.ts에서 이 편을 되살린다(준비.json이 없을 때 — 2026-12-09 GPT r1 GA3 · GA4) —
 * mongolian · hangul · slotDate · lang · variant · meaning · display(원래이름)와 TOP3 items({ name, display, hangul, syllables } — 여러 줄 꼴 포함)를 읽는다.
 */
export function 설정읽기(글) {
  const 항목 = 설정항목블록(글);
  // 맨 위 칸은 items 블록을 걷어 낸 글에서 읽는다 — 항목의 hangul · display를 맨 위 값으로 잘못 읽지 않는다
  const 위글 = 항목 ? 글.slice(0, 항목.범위[0]) + 글.slice(항목.범위[1]) : 글;
  const 이름 = 설정값(위글, 'mongolian');
  if (!이름) return null;
  const 항목들 = 항목 ? 항목.블록.map((블) => {
    const 한글 = 설정값(블, 'hangul');
    const 원래이름 = 설정값(블, 'display');
    return { 이름: 설정값(블, 'name'), 한글, 음절: 설정줄(블, 'syllables') || (한글 ? [...한글] : []), ...(원래이름 ? { 원래이름 } : {}) };
  }).filter((x) => x.이름) : null;
  return { 이름, 한글: 설정값(위글, 'hangul'), 슬롯: 설정값(위글, 'slotDate'), 언어: 설정값(위글, 'lang'), 변주: 설정값(위글, 'variant'), 뜻: 설정값(위글, 'meaning'), 여는장면: 설정값(위글, 'opening'), 두번소리: /^\s*double:\s*\{/m.test(위글),
    원래이름: 설정값(위글, 'display'), 항목들: 항목들 && 항목들.length ? 항목들 : null };
}

/**
 * 이 편 폴더가 이미 가진 이름 · 원래이름 · 한글 · 언어 · 변주 · 뜻 · 슬롯 · TOP3 항목(준비.json 손글씨이름 → 없으면 config.ts) — 없으면 { 이름: null, 한글: null }.
 * 준비.json에 슬롯이 없으면 config.ts slotDate를 쓴다. 출처는 '준비' · '설정'.
 * 파일이 실제로 있는데 읽거나 풀지 못하면 삼키지 않고 멈춘다 — 없는 파일(ENOENT)만 빈 값이다(2026-12-09 GB2 · B2).
 */
export function 자기이름읽기(편폴더) {
  const 편이름 = path.basename(편폴더);
  const 읽기 = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw new 편틀오류(`${path.relative(편폴더, f).split(path.sep).join('/')}을 읽지 못했다 — 이 편의 이름을 가릴 수 없어 멈춘다: ${편이름} (${e.code || e.message})`); } };
  const 설정글 = 읽기(path.join(편폴더, 'remotion', 'src', 'name', 'config.ts'));
  let 설정 = null;
  if (설정글 !== null) {
    let 오류 = null;
    try { 설정 = 설정읽기(설정글); } catch (e) { 설정 = null; 오류 = e; }
    // mongolian 칸을 적은 config.ts인데 풀지 못하면(따옴표가 끊김 등) 멈춘다 — 칸이 아예 없는 손글(주석뿐)은 이름이 없는 편으로 본다
    if (!설정 && (오류 || /(?:^|[\s{,])mongolian\s*:/m.test(설정글))) throw new 편틀오류(`remotion/src/name/config.ts를 풀지 못했다(mongolian 칸) — 이 편의 이름을 가릴 수 없어 멈춘다: ${편이름}${오류 ? ` (${오류.message})` : ''}`);
  }
  const 날짜만 = (v) => (달력날짜인가(v) ? v : null);
  const 준비글 = 읽기(path.join(편폴더, '게시', '준비.json'));
  if (준비글 !== null) {
    let j;
    try { j = JSON.parse(준비글.replace(/^\uFEFF/, '')); } catch (e) { throw new 편틀오류(`게시/준비.json을 풀지 못했다 — 이 편의 이름을 가릴 수 없어 멈춘다: ${편이름} (${e.message})`); }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new 편틀오류(`게시/준비.json이 객체가 아니다 — 이 편의 이름을 가릴 수 없어 멈춘다: ${편이름}`);
    if (j?.손글씨이름?.이름) {
      const 항목들 = Array.isArray(j.손글씨이름.이름들)
        ? j.손글씨이름.이름들.map((x) => ({ 이름: String(x?.이름 ?? ''), 한글: typeof x?.한글 === 'string' ? x.한글 : null, 음절: Array.isArray(x?.음절) ? x.음절.map(String) : null,
          ...(typeof x?.원래이름 === 'string' && x.원래이름 ? { 원래이름: x.원래이름 } : {}) })).filter((x) => x.이름)
        : null;
      // 준비.json에 원래이름이 없는 TOP3 항목은 config.ts items display에서 채운다
      if (항목들 && 설정?.항목들) for (const x of 항목들) if (!x.원래이름) { const y = 설정.항목들.find((z) => z.이름.toLowerCase() === x.이름.toLowerCase()); if (y?.원래이름) x.원래이름 = y.원래이름; }
      const 원래이름 = typeof j.손글씨이름.원래이름 === 'string' && j.손글씨이름.원래이름 ? j.손글씨이름.원래이름
        : 설정 && 설정.이름.toLowerCase() === String(j.손글씨이름.이름).toLowerCase() ? 설정.원래이름 : null;
      return { 출처: '준비', 이름: String(j.손글씨이름.이름), 원래이름: 원래이름 || null, 한글: typeof j.손글씨이름.한글 === 'string' ? j.손글씨이름.한글 : null,
        이름들: 항목들 ? 항목들.map((x) => x.이름) : null, 항목들,
        언어: typeof j.언어 === 'string' ? j.언어 : null, 변주: typeof j.손글씨변주 === 'string' ? j.손글씨변주 : null, 뜻: typeof j.손글씨이름.뜻 === 'string' ? j.손글씨이름.뜻 : null,
        여는장면: typeof j.여는장면 === 'string' ? j.여는장면 : 설정?.여는장면 || null, 두번소리: Boolean(설정?.두번소리), 슬롯: 날짜만(j.슬롯) || 날짜만(설정?.슬롯) };
    }
  }
  if (설정) {
    return { 출처: '설정', 이름: 설정.이름, 원래이름: 설정.원래이름 || null, 한글: 설정.한글, 이름들: 설정.항목들 ? 설정.항목들.map((x) => x.이름) : null, 항목들: 설정.항목들,
      언어: 설정.언어, 변주: 설정.변주, 뜻: 설정.뜻, 여는장면: 설정.여는장면 || null, 두번소리: Boolean(설정.두번소리), 슬롯: 날짜만(설정.슬롯) };
  }
  return { 이름: null, 한글: null };
}

/**
 * 이미 예약 · 게시된 편인가(2026-12-09 GPT r1 GB4) — 준비.json 상태 · 판마다 상태 · 게시/게시결과.json 판 상태에 「예약됨」 · 「게시됨」이 있으면
 * --덮어쓰기여도 멈춘다. 있는 파일을 읽지 못하면 가릴 수 없으니 멈춘다(fail-closed).
 */
export const 게시된상태 = /예약됨|게시됨/;
export function 게시상태막기(편폴더) {
  const 편이름 = path.basename(편폴더);
  const 걸림 = [];
  const 보기 = (안, 쪽) => {
    const f = path.join(편폴더, '게시', 안);
    if (!fs.existsSync(f)) return;
    let j;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new 편틀오류(`게시/${안}을 읽지 못했다 — 예약 · 게시 여부를 가릴 수 없어 멈춘다: ${편이름} (${e.message})`); }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new 편틀오류(`게시/${안}이 객체가 아니다 — 예약 · 게시 여부를 가릴 수 없어 멈춘다: ${편이름}`);
    // 판이 배열이 아니면 판마다 예약 · 게시 상태를 볼 수 없다 — 손상된 게시 기록으로 멈춘다(2026-12-09 GB1)
    if (j.판 !== undefined && !Array.isArray(j.판)) throw new 편틀오류(`게시/${안}의 판이 배열이 아니다 — 손상된 게시 기록이라 예약 · 게시 여부를 가릴 수 없어 멈춘다: ${편이름}`);
    if (쪽 === '준비' && typeof j.상태 === 'string' && 게시된상태.test(j.상태)) 걸림.push(`준비.json 상태 「${j.상태.slice(0, 20)}」`);
    for (const p of Array.isArray(j.판) ? j.판 : []) if (p && typeof p.상태 === 'string' && 게시된상태.test(p.상태)) 걸림.push(`${안} 판 ${p.계정 || '?'} 「${p.상태.slice(0, 20)}」`);
  };
  보기('준비.json', '준비');
  보기('게시결과.json', '결과');
  if (걸림.length) throw new 편틀오류(`이미 예약 · 게시된 편이다 — --덮어쓰기로도 다시 세우지 않는다(새 편 폴더로 세운다): ${편이름} — ${걸림.slice(0, 3).join(' · ')}`);
}

/**
 * 편 세우기. 돌려주는 값: { 편폴더, 편이름, 이름, 한글, 음절, 슬롯, 실행, 쓸것: [상대경로…], 덮어쓸것: […], 경고: […], 남은일: […], 획, 준비 }
 * 실행이 거짓이면 아무것도 쓰지 않는다. 이미 있는 게시/준비.json은 덮어쓰기 없이 오류(편틀오류).
 * 이미 있는 다른 파일은 미리 보기에서 덮어쓸것으로 알리고, 실행이면 덮어쓰기 없이 아무것도 쓰지 않고 멈춘다.
 * 실행이면 편 폴더(--다음이름이면 후보 장부도 먼저) OS잠금을 쥔 채로 고르고 쓴다.
 */
/** 다른 전용 편틀이 쓰는 폴더 접두 — 손글씨이름 편틀로 덮지 않는다(2026-12-09 GB4) */
export const 다른전용접두 = /^LAB_(참여그래픽|댓글참여|오팔린|리벳|녹틴|PULSE_|윤슬_|노아_|시우_|노래_|퀴즈_)/;
/**
 * 편을 세우면 안 되는 자리 — 편틀 원천 폴더(LAB_*틀 · 이름이 「틀」 · tools/편틀 안)나 다른 전용 형식 폴더면 경고가 아니라 멈춘다(2026-12-09 GB4).
 * 저장소 안이면 저장소 기준 마디 모두를, 밖(시험 · 임시)이면 편 폴더 이름만 본다.
 */
export function 위험폴더막기(편폴더) {
  const 편 = path.resolve(편폴더);
  const 이름 = path.basename(편);
  const 원천틀꼴 = (x) => x === '틀' || /^LAB_.+틀$/.test(x);
  const 상대 = path.relative(뿌리, 편);
  const 마디들 = 상대 !== '' && 안쪽인가(뿌리, 편) ? 상대.split(path.sep) : [이름];
  const 편틀원천 = path.join(뿌리, 'tools', '편틀');
  if (원천틀꼴(이름) || 마디들.some(원천틀꼴) || 안쪽인가(편틀원천, 편) || 안쪽인가(실경로(편틀원천), 실경로(편))) {
    throw new 편틀오류(`편틀 원천 폴더에는 편을 세우지 않는다(틀 원천을 덮는다): ${이름}`);
  }
  if (다른전용접두.test(이름)) throw new 편틀오류(`다른 전용 형식 폴더다 — 손글씨이름 편틀로 덮지 않는다(LAB_손글씨이름_<이름>_<언어>_YYYYMMDD로 세운다): ${이름}`);
}

/** 입력 이름이 이 편의 이름과 같은가 — 이름 · 원래이름(サクラ)과 견주고, 변환기가 낸 이름(サクラ → Sakura)으로도 견준다(2026-12-09 B3 · GB13) */
export function 이름같은가(입력, 자기, 언어 = 'mn') {
  if (!입력 || !자기 || !자기.이름) return false;
  const 꼴 = (v) => String(v).trim().normalize('NFC').toLowerCase();
  const 옛 = new Set([자기.이름, 자기.원래이름].filter((v) => typeof v === 'string' && v.trim()).map(꼴));
  if (옛.has(꼴(입력))) return true;
  let 바뀐 = null;
  try { 바뀐 = (언어 === 'mn' ? 이름한글.변환하기(String(입력)) : 다국어.변환하기(String(입력), { 언어, 이름게시물: true }))?.이름; } catch { 바뀐 = null; }
  return typeof 바뀐 === 'string' && 옛.has(꼴(바뀐));
}

/** 슬롯 충돌을 볼 폴더 — --마케팅폴더(주었으면)와 편 폴더의 부모(실경로가 같으면 하나) */
export function 슬롯폴더들(편폴더, 마케팅폴더 = null) {
  const 들 = [];
  const 본 = new Set();
  for (const d of [마케팅폴더 ? path.resolve(마케팅폴더) : null, path.dirname(path.resolve(편폴더))]) {
    if (!d) continue;
    const k = 경로열쇠(실경로(d));
    if (본.has(k)) continue;
    본.add(k);
    들.push(d);
  }
  return 들;
}
/**
 * 이미 다른 손글씨이름 편(LAB_손글씨이름_* · LAB_몽골이름*)이 쥔 (언어, 슬롯) — Map(`언어|YYYY-MM-DD` → [편 이름]).
 * 여는들 배열을 주면 같은 자리에서 읽은 여는 장면({ 편, 언어, 슬롯, 여는장면 })을 담아 준다(여는장면고르기).
 * 자기 편 폴더(실경로)는 뺀다. 버린 편(상태 「버림」)은 칸을 쥐지 않는다. 깨진 준비.json · 슬롯 · 언어는 가릴 수 없으니 멈춘다(2026-12-09 GB3).
 */
export function 손글씨점유(폴더들, { 제외 = null, 여는들 = null } = {}) {
  const 제외열쇠 = 제외 ? 경로열쇠(실경로(제외)) : null;
  const 점유 = new Map();
  for (const 폴더 of 폴더들) {
    let 이름들;
    try { 이름들 = fs.readdirSync(폴더, { withFileTypes: true }).filter((d) => d.isDirectory() && /^LAB_(손글씨이름_|몽골이름)/.test(d.name)).map((d) => d.name).sort(코드포인트); } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw new 편틀오류(`폴더를 읽지 못했다 — 슬롯 충돌을 가릴 수 없어 멈춘다: ${path.basename(폴더)} (${e.code || e.message})`);
    }
    for (const 이름 of 이름들) {
      const 편 = path.join(폴더, 이름);
      if (제외열쇠 && 경로열쇠(실경로(편)) === 제외열쇠) continue;
      let 글;
      try { 글 = fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'); } catch (e) {
        if (e.code === 'ENOENT') continue;
        throw new 편틀오류(`준비.json을 읽지 못했다 — 슬롯 충돌을 가릴 수 없어 멈춘다: ${이름}/게시/준비.json (${e.code || e.message})`);
      }
      let j;
      try { j = JSON.parse(글.replace(/^\uFEFF/, '')); if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('객체가 아니다'); } catch (e) {
        throw new 편틀오류(`깨진 준비.json — 슬롯 충돌을 가릴 수 없어 멈춘다(고친 뒤 다시 실행): ${이름}/게시/준비.json (${e.message})`);
      }
      if (typeof j.상태 === 'string' && /버림/.test(j.상태)) continue;
      if (j.슬롯 === undefined || j.슬롯 === null) continue;
      if (!달력날짜인가(j.슬롯)) throw new 편틀오류(`깨진 준비.json 슬롯(${String(j.슬롯).slice(0, 20)}) — 슬롯 충돌을 가릴 수 없어 멈춘다: ${이름}/게시/준비.json`);
      const 원 = typeof j.언어 === 'string' && j.언어 ? j.언어 : 수집.폴더언어(이름);
      let 언어 = 'mn';
      if (원) { try { 언어 = 언어확인(원); } catch { throw new 편틀오류(`깨진 준비.json 언어(${String(원).slice(0, 20)}) — 슬롯 충돌을 가릴 수 없어 멈춘다: ${이름}/게시/준비.json`); } }
      const 열쇠 = `${언어}|${j.슬롯}`;
      점유.set(열쇠, [...(점유.get(열쇠) || []), 이름]);
      if (여는들 && 여는장면들.includes(j.여는장면)) 여는들.push({ 편: 이름, 언어, 슬롯: j.슬롯, 여는장면: j.여는장면 });
    }
  }
  return 점유;
}

/**
 * 편 세우기. 돌려주는 값: { 편폴더, 편이름, 이름, 한글, 음절, 슬롯, 실행, 쓸것: [상대경로…], 덮어쓸것: […], 경고: […], 남은일: […], 획, 준비 }
 * 실행이 거짓이면 아무것도 쓰지 않는다. 이미 있는 게시/준비.json은 덮어쓰기 없이 오류(편틀오류).
 * 이미 있는 다른 파일은 미리 보기에서 덮어쓸것으로 알리고, 실행이면 덮어쓰기 없이 아무것도 쓰지 않고 멈춘다.
 * 실행이면 후보 장부(--다음이름) → 슬롯 폴더(마케팅 폴더 · 편 부모) → 편 폴더 OS잠금을 쥔 채로, 잠금 안에서 게시 상태 · 이 편의 이름 · 언어 · 변주 · 슬롯을 다시 읽고 정한다(2026-12-09 GB5).
 */
export function 편세우기(opts = {}) {
  const { 편폴더: 편, 실행 = false, 다음이름 = false, 이름 = null, 잠금폴더 = undefined, 잠금기다림ms = 10000 } = opts;
  if (!편) throw new 편틀오류('<편 폴더>가 필요하다');
  const 편폴더 = path.resolve(편);
  위험폴더막기(편폴더); // 틀 원천 · 다른 전용 형식 폴더는 아무것도 잠그지 않고 멈춘다(GB4)
  // 잠그기 전에는 후보 장부 잠금 자리(언어)만 가늠한다 — 모르는 언어 · 변주는 아무것도 잠그지 않고 멈춘다. 결정은 잠금 안에서 다시 한다(GB5)
  const 가늠 = opts.보충 || opts.덮어쓰기 ? 자기이름읽기(편폴더) : {};
  const 언어 = 언어확인(opts.언어 ?? 가늠.언어 ?? null);
  변주확인(opts.변주 ?? 가늠.변주 ?? null);
  const 잠금들 = [];
  try {
    if (!실행) return 편세우기안(opts);
    const 장부잠금 = 다음이름 && !이름 && !opts.이름들;
    if (장부잠금) 잠금들.push(잠그기(opts.후보파일 || 수집.기본후보파일경로(언어), '손글씨이름 후보 장부', { 잠금폴더, 기다림ms: 잠금기다림ms }));
    // 같은 폴더에 같은 슬롯 두 편이 동시에 서지 않게 슬롯 폴더를 잠근다(GB3) — 잠금 자리 차례로 잡아 서로 기다리다 막히지 않는다
    const 슬롯잠금들 = 슬롯폴더들(편폴더, opts.마케팅폴더).map((d) => ({ d, 자리: path.join(d, '.손글씨슬롯') })).sort((x, y) => 코드포인트(잠금경로(x.자리), 잠금경로(y.자리)));
    for (const { d, 자리 } of 슬롯잠금들) 잠금들.push(잠그기(자리, `폴더 ${path.basename(d)} 손글씨이름 슬롯`, { 잠금폴더, 기다림ms: 잠금기다림ms }));
    잠금들.push(잠그기(편폴더, `편 폴더 ${path.basename(편폴더)}`, { 잠금폴더, 기다림ms: 잠금기다림ms }));
    return 편세우기안({ ...opts, 잠긴장부언어: 장부잠금 ? 언어 : null });
  } finally {
    for (const 잠금 of 잠금들.reverse()) 잠금.풀기();
  }
}

function 편세우기안(opts) {
  const { 편폴더: 편, 슬롯: 슬롯입력 = null, 실행 = false, 덮어쓰기 = false, 보충 = false, 기준건너뜀 = false, 부품자리 = undefined, 글꼴뿌리 = path.join(뿌리, 'docs', '브랜드_폰트'),
    자산원천 = 자산원천기본, 기준impl = null, 시험고리 = null, 뜻: 뜻입력 = null, 이름들: 이름들입력 = null, 계정표 = null } = opts;
  const 편폴더 = path.resolve(편);
  const 편이름 = path.basename(편폴더);
  const 준비파일 = path.join(편폴더, '게시', '준비.json');
  위험폴더막기(편폴더);
  if (보충 && 덮어쓰기) throw new 편틀오류('--보충과 --덮어쓰기는 함께 쓰지 않는다(보충은 이미 있는 파일을 건드리지 않는다)');
  if (fs.existsSync(준비파일) && !덮어쓰기 && !보충) throw new 편틀오류(`이미 있는 게시/준비.json — 덮지 않는다(정말 다시 세우려면 --덮어쓰기): ${편이름}/게시/준비.json`);
  // 예약 · 게시된 편 · 손상된 게시 기록은 --덮어쓰기 · --보충 · 새로 세우기 모두 멈춘다(2026-12-09 B2 · GB1) — --실행이면 편 폴더 잠금 안이다(GB5)
  게시상태막기(편폴더);
  // 이 편의 이름 · 언어 · 변주 · 슬롯도 잠금 안에서 다시 읽고 정한다(GB5) — 주지 않으면 --보충 · --덮어쓰기는 이 편 준비.json의 값을, 새 편은 mn · 단독
  const 읽은 = 덮어쓰기 || 보충 ? 자기이름읽기(편폴더) : { 이름: null, 한글: null };
  const 언어 = 언어확인(opts.언어 ?? 읽은.언어 ?? null);
  const 변주 = 변주확인(opts.변주 ?? 읽은.변주 ?? null);
  if (opts.잠긴장부언어 && opts.잠긴장부언어 !== 언어) throw new 편틀오류(`잠그는 사이 이 편의 언어가 바뀌었다(${opts.잠긴장부언어} → ${언어}) — 다시 실행한다`);
  // 변주와 옵션 짝 — 맞지 않는 짝은 바로 멈춘다
  if (변주 === 'TOP3' && opts.이름) throw new 편틀오류('--변주 TOP3는 --이름 대신 --이름들 a,b,c(또는 --다음이름)를 쓴다');
  if (변주 === 'TOP3' && opts.한글) throw new 편틀오류('--한글은 --변주 TOP3에 쓰지 않는다(세 이름은 각자 변환한다)');
  if (변주 !== 'TOP3' && 이름들입력 !== null && 이름들입력 !== undefined) throw new 편틀오류('--이름들은 --변주 TOP3에서만 쓴다');
  if (변주 !== '뜻풀이' && 뜻입력 !== null && 뜻입력 !== undefined) throw new 편틀오류('--뜻은 --변주 뜻풀이에서만 쓴다');
  const 여는입력 = 여는장면확인(opts.여는장면);
  if (변주 === 'TOP3' && 여는입력 && 여는입력 !== '없음') throw new 편틀오류('--여는장면은 단독 · 뜻풀이에서만 쓴다(TOP3는 세 이름을 차례로 쓰는 화면이라 따로 연다)');
  let 뜻 = 뜻입력 === null || 뜻입력 === undefined ? null : String(뜻입력).trim();
  if (뜻 !== null && (!뜻 || [...뜻].length > 80 || /[\r\n]/.test(뜻))) throw new 편틀오류('--뜻은 한 줄 1~80자');
  if (뜻 !== null && 뜻개인정보꼴(뜻)) throw new 편틀오류('--뜻에 이메일 · 링크 · @핸들 · 전화번호 같은 개인정보를 넣지 않는다');
  if (슬롯입력 !== null && !달력날짜인가(String(슬롯입력))) throw new 편틀오류(`--슬롯은 실제 달력 날짜 YYYY-MM-DD: ${슬롯입력}`);
  const 폴더날 = 폴더날짜(편이름);
  if (폴더날 && !달력날짜인가(폴더날)) throw new 편틀오류(`편 폴더 이름의 날짜가 달력에 없다: ${편이름}`);
  const 경고 = [];
  if (!편이름.startsWith('LAB_손글씨이름_')) 경고.push(`편 폴더 이름이 LAB_손글씨이름_으로 시작하지 않는다(${편이름}) — tools/새편.js 다른틀 · 제작 이름 장부가 이 편을 못 알아볼 수 있다`);
  const 폴더언어 = 수집.폴더언어(편이름);
  // 폴더 이름에 적힌 언어와 --언어가 다르면 경고가 아니라 멈춘다(_vi_ 폴더를 --언어 없이 mn으로 세우지 않는다, 2026-12-09 GB9)
  if (폴더언어 !== null && 폴더언어 !== 언어) throw new 편틀오류(`편 폴더 이름의 언어 조각(_${폴더언어}_)이 --언어 ${언어}와 다르다 — --언어 ${폴더언어}로 주거나 폴더 이름을 LAB_손글씨이름_<이름>_${언어}_YYYYMMDD로 맞춘다`);
  if (폴더언어 === null && 언어 !== 'mn') 경고.push(`편 폴더 이름에 언어 조각이 없다 — 제작 이름 장부가 이 편을 ${언어} 편으로 못 센다(LAB_손글씨이름_<이름>_${언어}_YYYYMMDD)`);
  // --보충은 이 편 준비.json 그대로 빠진 파일만 채운다 — 준비.json과 다른 --슬롯 · --뜻 · --한글 · --언어 · --변주를 주면 섞이니 멈춘다(2026-12-09 GB6)
  if (보충 && 읽은.출처 === '준비') {
    const 다름 = [];
    if (슬롯입력 !== null && String(슬롯입력) !== (읽은.슬롯 ?? null)) 다름.push(`--슬롯 ${슬롯입력}(이 편 ${읽은.슬롯 ?? '없음'})`);
    if (뜻 !== null && 뜻 !== (typeof 읽은.뜻 === 'string' ? 읽은.뜻.trim() : null)) 다름.push(`--뜻(이 편 ${읽은.뜻 ?? '없음'})`);
    if (opts.한글 && String(opts.한글).trim() !== (읽은.한글 ?? null)) 다름.push(`--한글 ${String(opts.한글).trim()}(이 편 ${읽은.한글 ?? '없음'})`);
    if (opts.언어 !== null && opts.언어 !== undefined && opts.언어 !== '' && 언어 !== (읽은.언어 || 'mn')) 다름.push(`--언어 ${언어}(이 편 ${읽은.언어 || 'mn'})`);
    if (opts.변주 !== null && opts.변주 !== undefined && opts.변주 !== '' && 변주 !== (읽은.변주 || '단독')) 다름.push(`--변주 ${변주}(이 편 ${읽은.변주 || '단독'})`);
    if (여는입력 && 여는입력 !== (읽은.여는장면 || '없음')) 다름.push(`--여는장면 ${여는입력}(이 편 ${읽은.여는장면 || '없음'})`);
    if (다름.length) throw new 편틀오류(`--보충은 이 편 준비.json 그대로 빠진 파일만 채운다 — 준비.json과 다른 옵션을 주지 않는다(바꾸려면 --덮어쓰기): ${다름.join(' · ')}`);
  }
  // 옛 준비.json(언어 · 변주 칸 없음)은 mn · 단독 편이다
  const 같은편꼴 = (읽은.언어 || 'mn') === 언어 && (읽은.변주 || '단독') === 변주;
  if (보충 && 읽은.이름 && !같은편꼴) throw new 편틀오류(`--보충은 이 편의 언어 · 변주(${읽은.언어 || 'mn'} · ${읽은.변주 || '단독'})로만 채운다: ${언어} · ${변주}`);
  const 자기 = 같은편꼴 ? 읽은 : { 이름: null, 한글: null };
  // --슬롯을 주지 않은 --보충 · --덮어쓰기는 이 편이 이미 가진 슬롯(준비.json 슬롯 → config.ts slotDate)을 지킨다(2026-12-09 GPT r1 GA4)
  const 슬롯쓸것 = 슬롯입력 !== null ? 슬롯입력 : (읽은.슬롯 && (읽은.언어 || 'mn') === 언어 ? 읽은.슬롯 : null);
  let 이름opts = { ...opts };
  if (보충 && 자기.이름 && 변주 !== 'TOP3') {
    // 보충은 이 편의 이름 그대로 — 다른 이름을 주면 빠진 파일만 다른 이름으로 채워 섞이므로 멈춘다(サクラ ↔ Sakura는 같은 이름, B3 · GB13)
    if (opts.이름 && !이름같은가(opts.이름, 자기, 언어)) throw new 편틀오류(`--보충은 이 편의 이름(${자기.이름})으로만 채운다: ${opts.이름}`);
    이름opts = { ...opts, 이름: 자기.이름, 원래이름: 자기.원래이름 || null, 한글: opts.한글 || 자기.한글, 한글출처: opts.한글 ? null : '이 편에 저장된 검문 표기', 다음이름: false };
  } else if (덮어쓰기 && 자기.이름 && opts.이름 && 이름같은가(opts.이름, 자기, 언어)) {
    // 같은 이름으로 다시 세우면 이 편의 원래 표기(サクラ)와 저장된 검문 표기를 지킨다(GA5 · B3)
    이름opts = { ...opts, 이름: 자기.이름, 원래이름: 자기.원래이름 || null, ...(자기.한글 && !opts.한글 ? { 한글: 자기.한글, 한글출처: '이 편에 저장된 검문 표기' } : {}) };
  }
  // --마케팅폴더 없이 --다음이름이면 편 폴더의 부모 폴더도 이미 만든 편 스캔에 넣는다(GA9)
  const 부모 = path.dirname(편폴더);
  const 더볼폴더들 = !opts.마케팅폴더 && 경로열쇠(실경로(부모)) !== 경로열쇠(실경로(path.join(뿌리, 'docs', '마케팅'))) ? [부모] : [];
  let 항목들;
  if (변주 === 'TOP3') {
    let 이름들 = 이름들입력;
    // 이 편에 저장된 세 이름(준비.json 이름들 → 없으면 config.ts items)은 저장된 한글 표기와 함께 넘긴다(GA3 · GA5)
    const 자기세 = Array.isArray(자기.항목들) && 자기.항목들.length === 3 ? 자기.항목들 : null;
    if (보충 && 자기세) {
      if (이름들입력) throw new 편틀오류(`--보충은 이 편의 세 이름(${자기세.map((x) => x.이름).join(', ')})으로만 채운다 — --이름들을 주지 않는다`);
      이름들 = 자기세;
    }
    항목들 = 세이름정하기({ 이름들, 다음이름: opts.다음이름, 후보파일: opts.후보파일, 마케팅폴더: opts.마케팅폴더, 자기이름들: 자기세, 자기항목들: 자기.항목들, 더볼폴더들, 언어 }).map((x) => 항목만들기(x, 언어));
    // 이미 받은 순번 음성(vo/pick/t1~t3_*)이 있으면 이 편에 적힌 세 이름 순서와 같아야 한다 — 다르면 음성과 화면 이름이 뒤바뀐다(2026-12-09 GB8)
    const 소리폴더 = path.join(편폴더, 'remotion', 'public', 'vo', 'pick');
    let 순번소리 = [];
    try { 순번소리 = fs.readdirSync(소리폴더).filter((f) => /^t[123]_/i.test(f)); } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw new 편틀오류(`remotion/public/vo/pick을 읽지 못했다 — 순번 음성을 가릴 수 없어 멈춘다 (${e.code || e.message})`); }
    if (순번소리.length) {
      const 옛순서 = Array.isArray(읽은.항목들) && 읽은.항목들.length === 3 ? 읽은.항목들.map((x) => String(x.이름).toLowerCase()) : null;
      const 새순서 = 항목들.map((x) => String(x.이름).toLowerCase());
      if (!옛순서 || 옛순서.join('\n') !== 새순서.join('\n')) {
        throw new 편틀오류(`이미 받은 순번 음성(${순번소리.slice(0, 3).join(' · ')}${순번소리.length > 3 ? ' …' : ''})이 있는데 세 이름 순서가 ${옛순서 ? `이 편(${읽은.항목들.map((x) => x.이름).join(' → ')})과` : '이 편 기록에 없어'} 다르다(${항목들.map((x) => x.이름).join(' → ')}) — 음성과 화면 이름이 뒤바뀌니 멈춘다(같은 순서로 주거나 vo/pick/t*_ 음성을 치운 뒤 다시 세운다)`);
      }
    }
  } else {
    항목들 = [항목만들기(이름정하기({ ...이름opts, 자기이름: 자기.이름, 자기한글: 자기.한글, 더볼폴더들, 언어 }), 언어)];
  }
  const 정함 = 항목들[0];
  // --덮어쓰기 · --보충으로 같은 이름의 뜻풀이 편을 다시 세우며 --뜻을 다시 주지 않으면 준비.json의 뜻을 지킨다(2026-12-09 Fable 검토 P2-2)
  if (변주 === '뜻풀이' && 뜻 === null && typeof 자기.뜻 === 'string' && 자기.뜻.trim() && 자기.이름 && String(자기.이름).toLowerCase() === String(정함.이름).toLowerCase()) {
    const 옛뜻 = 자기.뜻.trim();
    // r3 A5 · GA11: 복원한 기존 뜻도 개인정보 검사를 거친다(오염된 준비.json · config.ts의 뜻을 다시 내보내지 않는다)
    if (뜻개인정보꼴(옛뜻)) throw new 편틀오류('이 편에 남은 기존 --뜻에 이메일 · 링크 · @핸들 · 전화번호 같은 개인정보가 있다 — --뜻을 새로 준다');
    if ([...옛뜻].length <= 80 && !/[\r\n]/.test(옛뜻)) 뜻 = 옛뜻;
  }
  const 날짜 = 폴더날 || 오늘KST();
  // 같은 폴더(마케팅 폴더 · 편 부모)의 다른 손글씨이름 편이 쥔 (언어, 슬롯)은 건너뛰고, 명시 --슬롯이 쥐인 날이면 --덮어쓰기여도 멈춘다(2026-12-09 GB3)
  const 여는들 = [];
  const 점유 = 손글씨점유(슬롯폴더들(편폴더, opts.마케팅폴더), { 제외: 편폴더, 여는들 });
  const 쥔날 = new Set([...점유.keys()].filter((k) => k.startsWith(`${언어}|`)).map((k) => k.slice(언어.length + 1)));
  if (슬롯쓸것 && 쥔날.has(슬롯쓸것)) throw new 편틀오류(`같은 슬롯(${언어} ${슬롯쓸것})에 이미 손글씨이름 편이 있다 — 한 칸에 두 편을 세우지 않는다(--덮어쓰기는 이 편 폴더만 다시 세운다, 다른 날을 --슬롯으로 준다): ${점유.get(`${언어}|${슬롯쓸것}`).join(', ')}`);
  // 칸: 원장(sns-계정.json)에서 그날 「손글씨이름」 칸이 열려 있는지 보고 그 시각을 그대로 적는다(2026-12-09 GB10 · 2026-12-22 — 몽골 편도 09:00을 박지 않는다).
  // 몽골 편은 한국 시각(+09:00)으로, 그 밖은 현지 시각 · 시간대 오프셋으로 적는다
  let 슬롯, 칸;
  if (언어 === 'mn') {
    칸 = 슬롯칸고르기(계정들, '손글씨이름', { 슬롯: 슬롯쓸것, 시작: 날짜더하기(날짜, 1), 계정표, 표기시간대: 'Asia/Seoul', 건너뛸: 쥔날 });
    칸.한국 = 칸.판시각[계정들[0]].slice(11, 16);
    슬롯 = 칸.슬롯;
  } else {
    칸 = 슬롯칸고르기(언어계정[언어], '손글씨이름', { 슬롯: 슬롯쓸것, 시작: 날짜더하기(날짜, 1), 계정표, 건너뛸: 쥔날 });
    슬롯 = 칸.슬롯;
  }
  const 획 = 획점검(항목들.flatMap((x) => x.음절));
  const 기본편 = 언어 === 'mn' && 변주 === '단독';
  // 여는 장면 — 준 값 → 이 편에 적힌 값 → (몽골 단독 · 뜻풀이 새 편) 앞뒤 편과 겹치지 않는 것. --보충은 적힌 것이 없으면 넣지 않는다(이미 있는 config.ts를 지킨다)
  const 읽은여는 = 여는장면들.includes(읽은.여는장면) ? 읽은.여는장면 : null;
  const 고른여는 = 변주 === 'TOP3' ? null
    : 여는입력 ? (여는입력 === '없음' ? null : 여는입력)
      : 읽은여는 || (언어 === 'mn' && !보충 ? 여는장면고르기(여는들.filter((x) => x.언어 === 언어), 슬롯) : null);
  const 여는줄 = 고른여는 ? 여는장면줄(고른여는, 정함) : null;
  // 두 번 적는 소리 이야기 — 준 때나 이 편에 이미 적힌 때만. 이름이 맞지 않으면 멈춘다
  let 두번 = null;
  if (opts.두번소리 || (읽은.두번소리 && 기본편)) {
    if (!기본편) throw new 편틀오류('--두번소리는 몽골 단독 편에서만 쓴다');
    두번 = 두번소리찾기(정함.이름, 정함.음절);
    if (!두번) throw new 편틀오류(`--두번소리를 쓸 수 없는 이름이다 — 모음 사이 л 하나를 한글에서 ㄹ 받침과 첫소리로 두 번 적는 이름만 된다(Хулан → 훌란): ${정함.이름} → ${정함.한글}`);
  }
  const 문구 = 기본편 ? null : 편문구({ 언어, 변주, 슬롯, hot: 정함.강조.some(Boolean), 원래수: 정함.원래음절.length, 한글수: 정함.음절.length });
  const 준비 = 준비글다국어({ 편폴더, 언어, 변주, 항목들, 날짜, 슬롯, 칸, 뜻, 문구, 여는장면: 고른여는 });

  // 쓸 계획을 먼저 모두 모은다(실행 전 덮어쓸 자리를 한 번에 본다)
  const 계획 = [];
  const 남은일 = [];
  const 넣기 = (안, 내용) => 계획.push([안, 내용]);
  const 사본 = path.join(편폴더, 'remotion');
  for (const 안 of 틀파일들) 넣기(`remotion/${안}`, fs.readFileSync(path.join(원천, ...안.split('/'))));
  넣기('remotion/src/name/config.ts', 설정글({ mongolian: 정함.이름, hangul: 정함.한글, syllables: 정함.음절, slotDate: 슬롯, lang: 언어, variant: 변주, display: 정함.표시,
    meaning: 변주 === '뜻풀이' ? 뜻 : null,
    items: 변주 === 'TOP3' ? 항목들.map((x) => ({ name: x.이름, display: x.표시, hangul: x.한글, syllables: x.음절, origSyllables: x.원래음절, pieces: x.조각, hot: x.강조 })) : null,
    hot: 정함.강조, opening: 고른여는, double: 두번,
    mnSyllables: 언어 === 'mn' ? null : 정함.원래음절, pieces: 언어 === 'mn' ? null : 정함.조각, rule: 언어 === 'mn' ? null : 문구.규칙 }));
  넣기('remotion/.gitignore', 기트무시);
  // 글꼴 — tools/편틀/틀.json 「글꼴」 표 그대로(docs/브랜드_폰트 원천)
  const 글꼴표 = JSON.parse(fs.readFileSync(path.join(뿌리, 'tools', '편틀', '틀.json'), 'utf8')).글꼴 || {};
  for (const [안, 원] of Object.entries(글꼴표).sort(([a], [b]) => 코드포인트(a, b))) {
    const 원파일 = path.join(글꼴뿌리, path.relative(path.join('docs', '브랜드_폰트'), 원));
    if (!fs.existsSync(원파일)) { 남은일.push(`글꼴 원천이 없다: ${posix(path.relative(뿌리, 원파일))}`); continue; }
    넣기(`remotion/${안}`, fs.readFileSync(원파일));
  }
  // Film.tsx가 읽는 정적 자산 — 첫 편 public/에 있으면 복사, 없으면 남은일에 빠진 목록(GA4 · CA1)
  const 빠진자산 = [];
  for (const 안 of 정적자산) {
    const 원파일 = path.join(자산원천, ...안.split('/'));
    if (fs.existsSync(원파일)) 넣기(`remotion/public/${안}`, fs.readFileSync(원파일));
    else if (!fs.existsSync(path.join(사본, 'public', ...안.split('/')))) 빠진자산.push(안);
  }
  if (기본편) {
    넣기('기획.md', 기획글({ 편이름, ...정함, 슬롯, 획, 편폴더, 칸글: 칸.한국, 여는줄, 두번 }));
    넣기('검문/대본_mn.txt', 대본글({ ...정함, 슬롯, 두번 }));
  } else {
    넣기('기획.md', 기획글다국어({ 편이름, 언어, 변주, 항목들, 슬롯, 칸, 획, 편폴더, 뜻, 문구, 여는줄 }));
    넣기(`검문/대본_${언어}.txt`, 대본글다국어({ 언어, 변주, 항목들, 뜻, 문구 }));
  }
  넣기('게시/준비.json', JSON.stringify(준비, null, 2) + '\n');

  // 옛 몽골 편(LANG · VARIANT를 내지 않는 옛 Film.tsx)을 --보충하면 변주 전용 파일(Top3 · top3 · locale)은 채우지 않는다 —
  // 옛 Film.tsx · config.ts와 섞여 타입 검사가 깨지고, 새 Root.tsx는 옛 Film.tsx만으로 name-mn을 그린다(2026-12-09 GPT r1 GA2)
  const 옛필름 = 보충 && 옛필름인가(path.join(사본, 'src', 'name', 'Film.tsx'));
  if (옛필름) for (let i = 계획.length - 1; i >= 0; i--) if (변주전용파일.includes(계획[i][0]) && !fs.existsSync(path.join(편폴더, ...계획[i][0].split('/')))) 계획.splice(i, 1);
  // 여는 장면을 모르는 앞선 판 Film.tsx 편을 --보충하면 Opening.tsx도 채우지 않는다(timeline.ts에 OPENING · T.open이 없다)
  const 여는파일 = 'remotion/src/name/Opening.tsx';
  if (보충 && 여는장면없는필름인가(path.join(사본, 'src', 'name', 'Film.tsx')) && !fs.existsSync(path.join(편폴더, ...여는파일.split('/')))) for (let i = 계획.length - 1; i >= 0; i--) if (계획[i][0] === 여는파일) 계획.splice(i, 1);
  const 있는것 = 계획.map(([안]) => 안).filter((안) => fs.existsSync(path.join(편폴더, ...안.split('/'))));
  // --보충: 이미 있는 파일은 계획에서 빼고 빠진 것만 쓴다(GA1 · CA2)
  const 남긴것 = 보충 ? 있는것 : [];
  if (보충) for (let i = 계획.length - 1; i >= 0; i--) if (남긴것.includes(계획[i][0])) 계획.splice(i, 1);
  const 덮어쓸것 = 보충 ? [] : 있는것;
  if (실행 && 덮어쓸것.length && !덮어쓰기) {
    throw new 편틀오류(`이미 있는 파일 ${덮어쓸것.length}개 — 덮지 않는다(정말 다시 세우려면 --덮어쓰기, 빠진 것만 채우려면 --보충): ${덮어쓸것.slice(0, 5).join(', ')}${덮어쓸것.length > 5 ? ' …' : ''}`);
  }
  const 쓸것 = 계획.map(([안]) => 안);
  if (실행) {
    // 쓰기 전에 모든 자리를 검증하고(GA3), 임시 파일 → 바꿔 끼우기 · 실패 시 되돌리기로 쓴다(GA4)
    쓰기대상검증(편폴더, [...쓸것, 'remotion/public/vo/pick/.keep']);
    원자쓰기(편폴더, 계획, { 덮어쓰기, 시험고리 });
    fs.mkdirSync(path.join(사본, 'public', 'vo', 'pick'), { recursive: true });
  }
  if (옛필름) 남은일.push(`보충 — 옛 Film.tsx(LANG · VARIANT 없음)라 변주 전용 파일(${변주전용파일.map((x) => x.replace(/^remotion\/src\/name\//, '')).join(' · ')})은 채우지 않았다(name-mn 단독만 그린다)`);
  if (남긴것.length) 남은일.push(`보충 — 이미 있는 파일 ${남긴것.length}개는 그대로 둔다(설정 · 기획 · 대본 · 준비.json 포함)`);
  if (덮어쓸것.length && !덮어쓰기) 남은일.push(`이미 있는 파일 ${덮어쓸것.length}개 — --실행은 --덮어쓰기 없이 멈춘다: ${덮어쓸것.join(', ')}`);
  for (const 줄 of 경고) 남은일.push(`경고: ${줄}`);
  if (고른여는) 남은일.push(`여는 장면 「${고른여는}」 — ${여는입력 ? '정해 준 대로' : 읽은여는 ? '이 편에 적힌 대로' : '같은 언어의 앞뒤 편과 겹치지 않게 골랐다'}(바꾸려면 --여는장면 ${여는장면들.join(' | ')} | 없음)`);
  if (두번) 남은일.push(`두 번 적는 소리 — 규칙 목소리를 받은 뒤 config.ts double.at을 둘째 문장이 시작하는 때(초)로 고친다. 앞 손글씨 두 편이 같은 이야기면 쓰지 않는다`);
  남은일.push(`node_modules: ${노드모듈잇기(사본, { 부품자리, 실행 })}`);
  if (빠진자산.length) 남은일.push(`정적 자산이 없다 — ${posix(path.relative(뿌리, 자산원천))}/ 또는 이 편 remotion/public/에 놓는다: ${빠진자산.join(' · ')}`);
  남은일.push(`이 편 소리를 remotion/public/에 놓는다: ${편소리(정함.음절.length, 언어, { 변주, 음절수들: 항목들.map((x) => x.음절.length) }).join(' · ')}`);
  if (변주 === '뜻풀이' && !뜻) 남은일.push('뜻풀이 — --뜻(현지어 이름 뜻)을 주지 않아 카드에 이름 → 한글만 보인다(기본 안내 문구는 확정 문구표에 없어 넣지 않았다)');
  if (언어 === 'ja') 남은일.push('일본어 가나 — 틀 글꼴(SUIT · Inter Tight)에 가나 글리프가 없으면 렌더 PC의 시스템 글꼴로 대체된다 — 렌더 전 화면 확인');
  if (획.모르는자모.length) 남은일.push(`렌더 전 엔진 확장 — src/film/hangul.ts JAMO에 획이 없는 자모: ${획.모르는자모.join(' · ')}`);
  if (획.없는꼴.length) 남은일.push(`렌더 전 엔진 확장 — 아래 모음 + 받침 꼴: ${획.없는꼴.join(' · ')}`);
  남은일.push(언어 === 'mn' ? '원어민 몽골어 대본 검문 · TTS 실측 뒤 config.ts 「vo」 고치기 · 렌더 · 음량 마감 · 올리기전검사' : `원어민(${나라이름[언어]}) 대본 검문 · TTS 실측 뒤 config.ts 「vo」 고치기 · 렌더(name-${언어}) · 음량 마감 · 올리기전검사`);
  if (언어 === 'mn') 남은일.push(이름카드안내줄);
  if (실행 && !기준건너뜀) {
    const 기준 = 기준impl || ((dir) => require(path.join(뿌리, 'tools', '영상기준.js')).main([dir]));
    if (기준(편폴더) !== 0) 남은일.push('영상 기준 읽기가 실패했다 — node tools/영상기준.js <편 폴더> 로 다시 읽는다');
  }
  return { 편폴더, 편이름, 이름: 정함.이름, 한글: 정함.한글, 음절: 정함.음절, 출처: 정함.출처, 슬롯, 날짜, 실행, 보충, 쓸것, 덮어쓸것, 남긴것, 빠진자산, 경고, 남은일, 획, 준비,
    언어, 변주, 여는장면: 고른여는, 칸시각: 언어 === 'mn' ? `${칸.한국}(KST)` : `${칸.현지}(${칸.시간대})`, 항목들: 항목들.map((x) => ({ 이름: x.이름, 표시: x.표시, 한글: x.한글, 음절: x.음절, 원래음절: x.원래음절, 조각: x.조각, 출처: x.출처 })) };
}

const 값옵션 = new Set(['--이름', '--한글', '--슬롯', '--후보파일', '--마케팅폴더', '--언어', '--변주', '--이름들', '--뜻', '--여는장면']);
const 깃발 = new Set(['--다음이름', '--두번소리', '--기준건너뜀', '--덮어쓰기', '--보충', '--실행', '--json', '--도움말', '-h']);
export function 인자읽기(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (값옵션.has(a)) { if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new 편틀오류(`${a} 뒤에 값이 필요하다`); o[a] = argv[++i]; } else if (깃발.has(a)) o[a] = true;
    else if (a.startsWith('--')) throw new 편틀오류(`모르는 옵션: ${a}`);
    else o._.push(a);
  }
  return o;
}

const 도움말 = 'node docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs <편 폴더> --이름 <이름> [--한글 <한글>] [--슬롯 YYYY-MM-DD] [--다음이름] [--후보파일 <경로>] [--마케팅폴더 <경로>] [--기준건너뜀] [--덮어쓰기 | --보충] [--실행] [--json]\n'
  + '  [--언어 mn|vi|ja|uz|pt-BR|en(기본 mn)] [--변주 단독|TOP3|뜻풀이(기본 단독)] [--이름들 a,b,c(TOP3)] [--뜻 <현지어 뜻>(뜻풀이)] [--여는장면 쓰기먼저|완성먼저|조립|없음(몽골 새 편은 주지 않으면 앞뒤 편과 다르게 고른다)] [--두번소리(л을 ㄹ 두 번으로 적는 이름의 비교 장면, 몽골 단독)]';

export function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(e.message); return 2; }
  if (o['--도움말'] || o['-h'] || !argv.length) { console.log(도움말); return 0; }
  try {
    if (o._.length !== 1) throw new 편틀오류('<편 폴더> 하나가 필요하다');
    const r = 편세우기({ 편폴더: o._[0], 이름: o['--이름'] || null, 한글: o['--한글'] || null, 슬롯: o['--슬롯'] || null, 다음이름: !!o['--다음이름'],
      후보파일: o['--후보파일'] || undefined, 마케팅폴더: o['--마케팅폴더'] || undefined, 기준건너뜀: !!o['--기준건너뜀'], 덮어쓰기: !!o['--덮어쓰기'], 보충: !!o['--보충'], 실행: !!o['--실행'],
      언어: o['--언어'] ?? null, 변주: o['--변주'] ?? null, 이름들: o['--이름들'] ?? null, 뜻: o['--뜻'] ?? null, 여는장면: o['--여는장면'] ?? null, 두번소리: !!o['--두번소리'] });
    if (o['--json']) { const { 편폴더, ...나머지 } = r; console.log(JSON.stringify({ ok: true, ...나머지 }, null, 1)); return 0; }
    const 이름줄 = r.항목들.map((x) => `${x.이름} → ${x.한글} (${x.음절.join(' · ')})`).join(' / ');
    console.log(`${r.실행 ? '세움' : '미리 보기(--실행이면 쓴다)'}: ${r.편이름} · ${r.언어} · ${r.변주} · ${이름줄} · 칸 ${r.슬롯} ${r.칸시각} · 출처 ${r.출처}`);
    console.log(`  쓸 파일 ${r.쓸것.length}개${r.덮어쓸것.length ? ` · 이미 있는 파일 ${r.덮어쓸것.length}개(--덮어쓰기 없이는 --실행이 멈춘다)` : ''}`);
    for (const 줄 of r.남은일) console.log(`  - ${줄}`);
    return 0;
  } catch (e) {
    if (e instanceof 편틀오류) { if (o['--json']) console.log(JSON.stringify({ ok: false, 사유: e.message })); else console.error(`멈춤: ${e.message}`); return 1; }
    throw e;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();

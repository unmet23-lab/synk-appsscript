'use strict';
// 첫 줄 시험의 공통 셈 — 장 docs/오리진/판/261213-MARKETING-mn-story-first-line-test.md, 규칙 원문 docs/오리진/시험/첫줄_20261213/사전등록.md.
// 사전등록 블록 · 배정 원장 · 결과의 꼴 검사, 칸의 주인과 세어진 빠짐, 볼 편과 시험 편, 「남는 것」의 한국어 말, 캡션 첫 줄의 물음을 여기서만 정한다.
// 관문(LAB이야기관문.js)은 작업 사본에서 읽은 글을, 도구(tools/첫줄시험.js)는 origin/master나 바탕 커밋에서 읽은 글을 같은 함수에 넣는다.
// 관문이 싣는 모듈이라 다른 프로그램을 부르지 않는다. 디스크는 관문검사만 읽는다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { FIX, LOOK } = require('./게시글규칙.js');

const 시험폴더 = 'docs/오리진/시험/첫줄_20261213';
const 경로 = Object.freeze({
  시험폴더, 사전등록: `${시험폴더}/사전등록.md`, 원장: 'docs/_ops/첫줄시험_배정원장.jsonl', 결과: 'docs/_ops/첫줄시험_결과.jsonl',
  게시성과: 'docs/_ops/게시성과.jsonl', 게시성과보관: 'docs/_ops/게시성과_보관', 편뿌리: 'docs/마케팅',
});
const 블록이름 = '첫줄시험값';
const 코드 = 'lab-story-first-line-test';
const 씨앗 = 20261213;
const 칸수 = 40;
const 첫D = '2026-12-19';  // D는 이날 이후다. 블록이 깨져 D를 못 읽을 때의 바닥값으로도 쓴다
const 갈래들 = Object.freeze({ 중간: ['계속', '멈춤'], 끝: ['채택', '근거 없음', '정하지 못함'] });

class 꼴오류 extends Error {}
const 글인가 = (v) => typeof v === 'string';
const 객체인가 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const BOM뺌 = (s) => String(s).replace(/^\uFEFF/, '');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const 가나다 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ── 날짜와 칸 글자열 ────────────────────────────────────────
/** 달력에 있는 YYYY-MM-DD인가(글자열만) */
function 날짜인가(s) {
  if (!글인가(s) || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const 요일들 = ['일', '월', '화', '수', '목', '금', '토'];
const 요일of = (날) => 요일들[new Date(`${날}T00:00:00Z`).getUTCDay()];
/** 칸 시각 글자열 `2026-12-27(일) 21:00` — 날짜 · 요일 · 시각이 모두 맞는가 */
function 칸인가(s) {
  const m = 글인가(s) && /^(\d{4}-\d{2}-\d{2})\((.)\) ([01]\d|2[0-3]):[0-5]\d$/.exec(s);
  return !!m && 날짜인가(m[1]) && 요일of(m[1]) === m[2];
}
/** 몽골 이야기 칸의 차례(매일 13:00과 21:00, 수요일 13:00 손글씨이름 칸은 뺀다)에 있는 칸인가, 그리고 그 바로 다음 칸 */
const 이야기칸인가 = (칸) => 칸인가(칸) && ['13:00', '21:00'].includes(칸.slice(-5)) && !(칸[11] === '수' && 칸.endsWith('13:00'));
function 다음칸(칸) {
  if (칸.endsWith('13:00')) return 칸.replace(/13:00$/, '21:00');
  const 날 = new Date(Date.parse(`${칸.slice(0, 10)}T00:00:00Z`) + 86400e3).toISOString().slice(0, 10);
  return `${날}(${요일of(날)}) ${요일of(날) === '수' ? '21:00' : '13:00'}`;
}
const 칸ms = (칸) => Date.parse(`${칸.slice(0, 10)}T${칸.slice(-5)}:00+09:00`);
/** 때 `2026-12-27T21:00:00+09:00` 꼴의 글자열인가 */
const 때인가 = (s) => 글인가(s) && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d\+09:00$/.test(s) && 날짜인가(s.slice(0, 10));
const 때글 = (d) => `${new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 19)}+09:00`;
const 편인가 = (s) => 글인가(s) && /^LAB_[^/\\]+_mn_\d{8}$/.test(s) && 날짜인가(s.slice(-8).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'));

const 이름안내 = '꼴이 맞지 않아 원장에 적지 못한다. 판을 받기 전에 「LAB_<소재>_mn_<여덟 자리 날짜>」로 고친다';

// ── 판 차례 ────────────────────────────────────────────────
// mulberry32와 뒤에서부터 섞기. 바꾸면 사전등록의 해시와 어긋나 배정과 판정이 멈춘다
function 난수기(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function 섞기(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const 판차례 = (seed = 씨앗) => 섞기([...Array(칸수 / 2).fill('가'), ...Array(칸수 / 2).fill('나')], 난수기(seed));
const 차례해시 = (차례 = 판차례(), seed = 씨앗) => sha(`첫줄시험|${seed}|${차례.join('')}`);

// ── 사전등록 「첫줄시험값」 블록 ────────────────────────────
function 블록of(text) {
  const 들 = [...BOM뺌(text).matchAll(/^```[ \t]*([^\r\n`]*?)[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm)].filter((m) => m[1] === 블록이름);
  if (들.length !== 1) throw new 꼴오류(`사전등록.md의 「${블록이름}」 코드 블록이 ${들.length}개다(하나여야 한다)`);
  return 들[0][2];
}
/** 사전등록.md 글 → { D, D8, 씨앗, 칸: [글자열 40], 제외: Set, 차례해시, 판표: Map(칸 → 판) }. 틀리면 꼴오류 */
function 사전등록풀기(text) {
  const 틀림 = (까닭) => new 꼴오류(`사전등록.md의 「${블록이름}」 블록이 깨졌다: ${까닭}`);
  let v;
  const 블록 = 블록of(text);
  try { v = JSON.parse(블록); } catch (e) { throw 틀림(`JSON으로 읽지 못했다(${e.message})`); }
  if (!객체인가(v)) throw 틀림('객체가 아니다');
  if (!날짜인가(v.D) || v.D < 첫D) throw 틀림(`D가 ${첫D} 이후의 YYYY-MM-DD가 아니다`);
  if (v.씨앗 !== 씨앗) throw 틀림(`씨앗이 ${씨앗}이 아니다`);
  if (!Array.isArray(v.칸) || v.칸.length !== 칸수 || !v.칸.every(칸인가)) throw 틀림(`칸이 「2026-12-27(일) 21:00」 꼴 ${칸수}개가 아니다`);
  if (v.칸.some((k, i) => i && 칸ms(k) <= 칸ms(v.칸[i - 1]))) throw 틀림('칸이 시각 차례가 아니거나 겹친다');
  if (!이야기칸인가(v.칸[0]) || v.칸.some((k, i) => i && k !== 다음칸(v.칸[i - 1]))) throw 틀림('칸이 매일 13:00과 21:00(수요일 13:00 제외)의 차례대로 이어지지 않는다');
  if (칸ms(v.칸[0]) < Date.parse(`${v.D}T00:00:00+09:00`) + 8 * 86400e3) throw 틀림('첫 칸이 D에 7일을 더한 날의 다음 날보다 이르다');
  if (!Array.isArray(v.제외) || !v.제외.every(글인가)) throw 틀림('제외가 글자열 목록이 아니다');
  const 차례 = 판차례(v.씨앗);
  if (!글인가(v.차례해시) || 차례해시(차례, v.씨앗) !== v.차례해시) throw 틀림('셈한 판 차례가 해시와 맞지 않는다');
  return { D: v.D, D8: v.D.replace(/-/g, ''), 씨앗: v.씨앗, 칸: v.칸, 제외: new Set(v.제외), 차례해시: v.차례해시, 판표: new Map(v.칸.map((k, i) => [k, 차례[i]])) };
}
/** 깨진 사전등록에서 블록이 있던 자리만 잘라 낸다(본문이나 덧붙임에 적힌 편 이름과 날짜를 블록의 값으로 읽지 않게). 여는 줄이 없으면 `"D"`가 든 자리부터 */
function 깨진블록(text) {
  const 글 = BOM뺌(text); const 여는 = /^```[ \t]*첫줄시험값[^\n]*\n/m.exec(글); const D자리 = 글.search(/^[ \t]*\{?[ \t]*"D"\s*:/m);
  if (!여는 && D자리 < 0) return '';
  const 뒤 = 글.slice(여는 ? 여는.index + 여는[0].length : D자리); const 끝 = 뒤.search(/^(?:```|## )/m);
  return 끝 < 0 ? 뒤 : 뒤.slice(0, 끝);
}
/** 블록이 깨졌을 때 볼 편을 가릴 만큼만 건진다 — 제외는 그 자리의 따옴표로 묶인 편 이름 모두. D는 적힌 글자 자체가 틀렸을 수 있어
 *  가장 이른 칸에서 거꾸로 센 날(8일 앞)과 견줘 이른 쪽을 쓰고, 둘 가운데 하나라도 못 읽으면 첫D를 쓴다 */
function 깨진값(text) {
  const 글 = 깨진블록(text);
  const 적힌 = (/"D"\s*:\s*"(\d{4}-\d{2}-\d{2})"/.exec(글) || [])[1];
  const 첫칸날 = [...글.matchAll(/"(\d{4}-\d{2}-\d{2})\([^"\r\n]*"/g)].map((m) => m[1]).filter(날짜인가).sort(가나다)[0];
  const 거꾸로 = 첫칸날 && new Date(Date.parse(`${첫칸날}T00:00:00Z`) - 8 * 86400e3).toISOString().slice(0, 10);
  const D = 날짜인가(적힌) && 거꾸로 ? [첫D, 적힌 < 거꾸로 ? 적힌 : 거꾸로].sort(가나다)[1] : 첫D;
  return { D, D8: D.replace(/-/g, ''), 제외: new Set([...글.matchAll(/"(LAB_[^"\r\n]*_mn_[^"\r\n]*)"/g)].map((x) => x[1])) };
}

// ── jsonl 줄 읽기 ──────────────────────────────────────────
/** 글 → [{ 번, 줄 }]. 없거나(null) 빈 파일이면 빈 목록. 줄마다 객체 하나이고 마지막 줄의 줄바꿈 하나 말고는 빈 줄도 꼴오류다 */
function 줄들of(text, 이름) {
  const ls = BOM뺌(text === null || text === undefined ? '' : text).split(/\r?\n/);
  if (ls[ls.length - 1] === '') ls.pop();
  return ls.map((l, i) => {
    let v;
    try { v = JSON.parse(l); } catch { throw new 꼴오류(`${이름} ${i + 1}째 줄이 틀렸다: JSON이 아니다`); }
    if (!객체인가(v)) throw new 꼴오류(`${이름} ${i + 1}째 줄이 틀렸다: 객체가 아니다`);
    return { ...v, 번: i + 1, 글: l };  // 줄에 같은 이름의 칸이 있어도 실제 줄 번호와 원문을 쓴다
  });
}

// ── 배정 원장 ──────────────────────────────────────────────
/** 원장 줄 하나의 꼴이 틀린 까닭(맞으면 '') */
function 원장줄틀림(v, 값) {
  if (!['배정', '빠짐', '빈칸'].includes(v.종류)) return '종류가 배정 · 빠짐 · 빈칸이 아니다';
  if (!때인가(v.때)) return '때가 「2026-12-27T21:00:00+09:00」 꼴의 글자열이 아니다';
  if (v.종류 !== '빠짐' && !(글인가(v.칸) && 값.판표.has(v.칸))) return '칸이 사전등록의 40칸에 없다';
  if (v.종류 !== '빈칸' && !편인가(v.편)) return '편이 「LAB_…_mn_<여덟 자리 날짜>」 꼴의 글자열이 아니다';
  if (v.종류 === '배정') {
    if (v.판 !== 값.판표.get(v.칸)) return '판이 그 칸에서 셈한 판과 다르다';
    if (!Array.isArray(v.말) || !v.말.every(글인가)) return '말이 글자열의 배열이 아니다';
  } else if (!글인가(v.까닭) || !v.까닭.trim()) return '까닭이 비었거나 글자열이 아니다';
  return '';
}
/** 원장 글 → { 줄들, 주인: Map(칸 → 줄), 편주인: Map(편 → 배정 줄), 빠짐: Map(편 → 세어진 빠짐 줄), 빠짐적힌편: Set, 뒤줄: [줄] }
 *  「주인」과 「빠짐이 세어졌다」의 뜻은 이 함수 하나다. */
function 원장풀기(text, 값) {
  const out = { 줄들: 줄들of(text, '배정 원장'), 주인: new Map(), 편주인: new Map(), 빠짐: new Map(), 빠짐적힌편: new Set(), 뒤줄: [] };
  for (const z of out.줄들) {
    const 까닭 = 원장줄틀림(z, 값);
    if (까닭) throw new 꼴오류(`배정 원장 ${z.번}째 줄이 틀렸다: ${까닭}`);
  }
  for (const z of out.줄들) {
    if (z.종류 === '빠짐') {
      out.빠짐적힌편.add(z.편);
      if (out.편주인.has(z.편) && !out.빠짐.has(z.편)) out.빠짐.set(z.편, z); else out.뒤줄.push(z);
    } else if (out.주인.has(z.칸)) out.뒤줄.push(z);
    else if (z.종류 === '배정' && out.편주인.has(z.편)) {
      // 한 편은 한 칸만 받는다. 이미 칸을 받은 편의 둘째 배정이 처음 줄인 칸은 뒤 줄이 다시 받지 못하고 빈칸으로 닫힌다
      out.뒤줄.push(z); out.주인.set(z.칸, { ...z, 종류: '빈칸', 까닭: `${z.편}은 칸 ${out.편주인.get(z.편).칸}을 먼저 받은 편이다` });
    } else { out.주인.set(z.칸, z); if (z.종류 === '배정') out.편주인.set(z.편, z); }
  }
  return out;
}

// ── 결과 ───────────────────────────────────────────────────
const 중간칸수 = 20;
const 문턱 = Object.freeze({ 멈춤R: 0.75, 멈춤최소: 6, 분석최소: 30, 판최소: 12, 빠짐차: 4, 채택R: 1.10, 채택p: 0.10, 근거없음R: 1.00, 조작가: 0.75, 조작나: 0.25 });
const 평균 = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const 배수 = (가, 나) => Math.exp(평균(가) - 평균(나));
const 조작통과 = (가, 나) => 가 !== null && 나 !== null && 가 >= 문턱.조작가 && 나 <= 문턱.조작나;
/** R이 문턱 밑인가. 로그와 지수를 거치며 생기는 끝자리 오차(정확히 0.75인 값이 0.7499999999999994로 나온다)만 문턱과 같은 값으로 본다.
 *  40편의 오차는 1e-14쯤이고, 저장이나 도달이 한 명만 달라도 1e-10보다 크게 벌어지므로 그 사이의 폭을 쓴다 */
const 밑인가 = (R, 문) => R < 문 - 1e-12;
/** 갈래와 문턱 — 수는 반올림하지 않은 값을 받는다 → [갈래, 까닭] */
function 갈래of(단계, { R, p, 분석수, 빠짐수, 조작 }) {
  const 적은판 = Math.min(분석수.가, 분석수.나);
  if (단계 === '중간') {
    if (조작 && !조작.통과) return ['계속', '조작 확인이 문턱에 못 미쳐 이 숫자로 멈추지 않고 시험을 계속한다'];
    if (적은판 < 문턱.멈춤최소) return ['계속', `한 판의 분석 편이 ${문턱.멈춤최소}편 밑이다`];
    return 밑인가(R, 문턱.멈춤R) ? ['멈춤', `R이 ${문턱.멈춤R} 밑이다`] : ['계속', `R이 ${문턱.멈춤R} 이상이다`];
  }
  const 못 = (까닭) => ['정하지 못함', 까닭];
  if (분석수.가 + 분석수.나 < 문턱.분석최소) return 못(`분석 편이 ${문턱.분석최소}편 밑이다`);
  if (적은판 < 문턱.판최소) return 못(`한 판의 분석 편이 ${문턱.판최소}편 밑이다`);
  if (Math.abs(빠짐수.가 - 빠짐수.나) >= 문턱.빠짐차) return 못(`두 판의 빠짐 수 차이가 ${문턱.빠짐차} 이상이다`);
  if (!조작) return 못('조작 확인 채점이 없다');
  if (!조작.통과) return 못('조작 확인이 문턱에 못 미친다');
  if (!밑인가(R, 문턱.채택R) && p < 문턱.채택p) return ['채택', `R이 ${문턱.채택R} 이상이고 p가 ${문턱.채택p} 밑이다`];
  if (밑인가(R, 문턱.근거없음R)) return ['근거 없음', `R이 ${문턱.근거없음R} 밑이다. 지금 방식을 유지한다`];
  return 못(!밑인가(R, 문턱.채택R) ? `R은 ${문턱.채택R} 이상이지만 p가 ${문턱.채택p} 밑이 아니다` : `R이 ${문턱.근거없음R} 이상 ${문턱.채택R} 밑이다`);
}
const 판별수인가 = (o) => 객체인가(o) && ['가', '나'].every((판) => Number.isInteger(o[판]) && o[판] >= 0);
/** 결과 줄의 근거가 틀린 까닭(맞으면 ''). 판별 수, 분석에 든 편, R과 p, 조작 확인이 서로 맞고 적힌 갈래가 그 숫자에서 나와야 한다.
 *  근거가 빠지거나 어긋난 줄을 판정으로 읽어 관문을 끄지 않는다(원본 자료와의 대조는 상태가 바탕 커밋에서 다시 셈해 알린다) */
function 결과근거틀림(z) {
  const 빈 = ['분석수', '빠짐수', '빈칸수'].find((k) => !판별수인가(z[k]));
  if (빈) return `${빈}가 판마다의 편 수가 아니다`;
  if (!Array.isArray(z.분석편) || !z.분석편.every((x) => 객체인가(x) && 편인가(x.편) && 칸인가(x.칸) && ['가', '나'].includes(x.판) && Number.isFinite(x.값))) return '분석편이 편 · 칸 · 판 · 값의 목록이 아니다';
  if (['편', '칸'].some((k) => new Set(z.분석편.map((x) => x[k])).size !== z.분석편.length)) return '분석편에 같은 편이나 칸이 두 번 있다';
  const 값of = (판) => z.분석편.filter((x) => x.판 === 판).map((x) => x.값); const 가 = 값of('가'); const 나 = 값of('나');
  if (가.length !== z.분석수.가 || 나.length !== z.분석수.나) return '분석편의 수가 분석수와 다르다';
  const 차례 = 판차례().slice(0, z.단계 === '중간' ? 중간칸수 : 칸수);
  if (['가', '나'].some((판) => z.분석수[판] + z.빠짐수[판] + z.빈칸수[판] !== 차례.filter((x) => x === 판).length)) return '분석수와 빠짐수, 빈칸수를 더한 수가 그 단계의 칸 수가 아니다';
  if (!(z.p > 0 && z.p <= 1)) return 'p가 0보다 크고 1 이하인 수가 아니다';
  if (가.length && 나.length ? Math.abs(z.R / 배수(가, 나) - 1) > 1e-12 : z.R !== 1 || z.p !== 1 || z.견줄수없음 !== true) return 'R이 분석편의 값에서 셈한 수와 다르다';
  // 채점자 둘이 편마다 예나 아니오로 답하므로 평균은 (예의 수) / (편 수 × 2)이고, 그 판의 편이 하나도 없을 때만 null이다
  const 조 = z.조작; const 답수 = (판) => z.분석수[판] * 2;
  const 평인가 = (판) => (답수(판) === 0 ? 조[판] === null : Number.isFinite(조[판]) && 조[판] >= 0 && 조[판] <= 1 && Math.abs(조[판] * 답수(판) - Math.round(조[판] * 답수(판))) < 1e-9);
  if (!객체인가(조) || !평인가('가') || !평인가('나') || 조.통과 !== 조작통과(조.가, 조.나)) return '조작 확인의 평균과 통과가 분석 편 수와 맞지 않는다';
  const [셈한] = 갈래of(z.단계, z);
  return 셈한 === z.갈래 ? '' : `적힌 숫자로 셈하면 갈래가 「${셈한}」이다`;
}
/** 결과 글 → { 줄들, 중간, 끝, 뒤줄, 끝났나 }. 단계마다 처음 줄만, 끝 줄은 위에 중간 줄이 있을 때만 센다 */
function 결과풀기(text) {
  const out = { 줄들: 줄들of(text, '결과'), 중간: null, 끝: null, 뒤줄: [] };
  for (const z of out.줄들) {
    const 까닭 = !글인가(z.단계) || !Object.hasOwn(갈래들, z.단계) ? '단계가 중간이나 끝이 아니다'
      : !갈래들[z.단계].includes(z.갈래) ? `갈래가 ${갈래들[z.단계].join(' · ')} 가운데 하나가 아니다`
      : !글인가(z.바탕) || !/^[0-9a-f]{40}$/.test(z.바탕) ? '바탕 커밋이 16진수 40자 글자열이 아니다'
      : !Number.isFinite(z.R) || !Number.isFinite(z.p) ? 'R이나 p가 수가 아니다' : 결과근거틀림(z);
    if (까닭) throw new 꼴오류(`결과 ${z.번}째 줄이 틀렸다: ${까닭}`);
  }
  for (const z of out.줄들) {
    if (out[z.단계] || (z.단계 === '끝' && !out.중간)) out.뒤줄.push(z); else out[z.단계] = z;
  }
  out.끝났나 = !!out.끝 || (!!out.중간 && out.중간.갈래 === '멈춤');
  return out;
}

// ── 기획.md와 원고 ─────────────────────────────────────────
const 관문 = () => require('./LAB이야기관문.js');  // 서로 부르므로 쓸 때 싣는다
const 첫줄of = (text) => BOM뺌(text).split(/\r?\n/)[0];
/** 첫 줄 `슬롯 **…**`이나 `슬롯 후보 **…**`의 별표 사이 글자열. 앞 열 글자가 날짜가 아니면 null(읽지 못함) */
function 슬롯of(기획) {
  const m = /슬롯(?:\s*후보)?\s*\*\*([^*]+)\*\*/.exec(첫줄of(기획));
  return m && 날짜인가(m[1].slice(0, 10)) ? m[1] : null;
}
const 제목of = (기획) => { const m = /^#[ \t]([^\r\n]*)/m.exec(BOM뺌(기획)); return m ? m[1].trim() : ''; };
const 남는것of = (기획) => 관문().기획읽기(BOM뺌(기획)).위.get('남는 것') || '';
const 첫칸말 = (기획) => { const { 칸표 } = 관문().기획읽기(BOM뺌(기획)); const k = (칸표 ? 칸표.칸 : []).find((x) => x.번호 === '1'); return k ? k.말 : ''; };
/** 「남는 것」 → { 말: [한국어 말] } 또는 { 까닭 }. 금지 목록이 아니라 닫힌 허용 문법 하나만 받는다(장 「판 받기」):
 *  ① `「`로 시작 ② 묶음마다 `「…」` 짝이 맞고 안에 다른 「」 없이 한글 1자 이상 ③ 마지막 `」` 뒤는 비었거나 `= <뜻>`
 *  ④ 묶음 사이는 `·` 하나이거나 `= <뜻> ·`. <뜻>은 「」가 없는 비지 않은 글(가운뎃점 · 괄호 · 한글은 그대로 둔다) */
const 문법안내 = '배우는 말을 `「한국어」 = 뜻` 꼴로 적어 달라(여럿이면 `「가」 · 「나」 = 뜻`이나 `「가」 = 뜻 · 「나」 = 뜻`)';
function 한국어말(cell) {
  const t = String(cell == null ? '' : cell).trim();
  const 거절 = (왜) => ({ 까닭: `「남는 것」이 받는 꼴이 아니다(${왜}). ${문법안내}` });
  if (!t.startsWith('「')) return 거절(t ? '「로 시작하지 않는다' : '비었다');
  const 말 = []; let i = 0;
  for (;;) {
    const 닫 = t.indexOf('」', i + 1);
    if (닫 < 0) return 거절('「와 」의 짝이 맞지 않는다');
    const 안 = t.slice(i + 1, 닫);
    if (안.includes('「')) return 거절('묶음 안에 다른 「가 있다');
    if (!/\p{Script=Hangul}/u.test(안)) return 거절('묶음 안에 한글이 없다');
    말.push(안.trim());
    const 뒤 = t.slice(닫 + 1);
    const 다음 = 뒤.indexOf('「');
    if (다음 < 0) {
      if (뒤.includes('」')) return 거절('「와 」의 짝이 맞지 않는다');
      const r = 뒤.trim();
      if (r === '' || (/^=/.test(r) && r.slice(1).trim())) return { 말 };
      return 거절('마지막 」 뒤가 비었거나 `= 뜻`이 아니다');
    }
    const 사이 = 뒤.slice(0, 다음);
    if (사이.includes('」')) return 거절('「와 」의 짝이 맞지 않는다');
    const r = 사이.trim();
    const 가운데 = r === '·' || (/^=/.test(r) && /·$/.test(r) && r.slice(1, -1).trim());
    if (!가운데) return 거절('묶음 사이가 가운뎃점 하나이거나 `= 뜻 ·`이 아니다');
    i = 닫 + 1 + 다음;
  }
}
/** 빼도 읽는 말이 같은 문장부호의 닫힌 목록(NFKC로 고른 뒤의 글자). 여기 없는 기호(+ % ‰ ₩ ° / & 등)는 소리 내어 읽을 수 있으므로 모두 남긴다 */
const 빼는부호 = `.,!?~〜·•;:'"“”‘’「」『』«»‹›〈〉《》【】〔〕()\\[\\]{}\\-‐–—―、。`;
const 부호규칙 = new RegExp(`((?<=\\d)[${빼는부호}](?=\\d)|-(?=\\d))|[${빼는부호}\\u{2600}-\\u{2775}\\u{2794}-\\u{27BF}\\p{Extended_Pictographic}\\p{Regional_Indicator}]`, 'gu');
/** 띄어쓰기 · 위 목록의 문장부호 · 그림 글자(이모지)만 다른 말은 같은 말이다. 숫자 사이의 부호(3:00, 1~2)와 숫자 앞의 빼기(-5도)는 말이 달라지므로 남긴다. 천 자리 쉼표(3,000)는 읽는 말이 같아 뺀다 */
function 같은말(a, b) {
  const 고른 = (s) => s.replace(/[\p{Sk}\p{Cf}\u{FE0E}\u{FE0F}\u{20E3}]/gu, '').normalize('NFKC').replace(/\s/gu, '').replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')
    .replace(부호규칙, '$1');
  const 모음 = (xs) => new Set(xs.map(고른).filter(Boolean));
  const A = 모음(a); const B = 모음(b);
  return A.size === B.size && [...A].every((x) => B.has(x));
}
/** 기획.md의 `- 첫줄시험:` 줄 값들 */
const 판줄들 = (기획) => [...BOM뺌(기획).matchAll(/^- 첫줄시험:([^\r\n]*)/gm)].map((m) => m[1].trim());
/** `# ` 제목 줄 바로 다음에 판 줄을 넣는다(BOM과 줄마다의 줄끝은 그대로). 제목 줄이 없으면 null */
function 판줄넣기(기획, 판) {
  const m = /^\uFEFF?#[ \t][^\r\n]*(\r\n|\n|$)/m.exec(기획);
  if (!m) return null;
  const 끝 = m.index + m[0].length;
  const eol = m[1] || (기획.includes('\r\n') ? '\r\n' : '\n');
  return m[1] ? `${기획.slice(0, 끝)}- 첫줄시험: ${판}${eol}${기획.slice(끝)}` : `${기획}${eol}- 첫줄시험: ${판}${eol}`;
}
const 판줄빼기 = (기획) => 기획.replace(/^- 첫줄시험:[^\r\n]*(?:\r?\n|$)/gm, '');
const 캡션첫줄 = (text) => BOM뺌(text).split(/\r?\n/).find((l) => l.trim()) || '';
/** 캡션 첫 줄의 따옴표 밖에 물음표가 있는가 */
const 묻는가 = (캡션) => /[?？]/.test(캡션첫줄(캡션).replace(/「[^」]*」|『[^』]*』|«[^»]*»|"[^"]*"|“[^”]*”|‘[^’]*’/g, ''));

// ── 볼 편과 시험 편 ────────────────────────────────────────
/** 볼 편의 네 조건 → 아니면 까닭, 맞으면 ''. 값은 D8과 제외만 쓴다 */
function 볼편아님(name, prep, 값) {
  if (!/_mn_/.test(name)) return '폴더 이름에 _mn_이 없다';
  const 형식 = 관문().편형식판정(name, prep || {});
  if (형식 !== null && 형식 !== '이야기') return `이야기 편이 아니다(${형식})`;
  const d = (/_(\d{8})$/.exec(name) || [])[1];
  if (!d || d <= 값.D8) return `폴더 이름의 날짜가 D(${값.D})보다 뒤가 아니다`;
  return 값.제외.has(name) ? '제외 목록에 있다' : '';
}
/** 편 하나의 자리 → { 갈래, 까닭, 배정, 칸, 주인 }
 *  갈래: 볼 편 아님 · 시험 편 · 받을 편(주인 없는 시험 칸) · 슬롯 못 읽음 · 슬롯 글 다름 · 시험 밖 */
function 편자리({ 편, prep, 기획, 값, 원장 }) {
  const 아님 = 볼편아님(편, prep, 값);
  if (아님) return { 갈래: '볼 편 아님', 까닭: 아님 };
  const 배정 = 원장.편주인.get(편);
  if (배정) return 원장.빠짐.has(편) ? { 갈래: '시험 밖', 까닭: '빠짐으로 적힌 편이다' } : { 갈래: '시험 편', 배정, 칸: 배정.칸 };
  const 슬롯 = 슬롯of(기획 || '');
  if (!슬롯) return { 갈래: '슬롯 못 읽음', 까닭: '기획.md 첫 줄에서 슬롯을 읽지 못했다' };
  if (값.판표.has(슬롯)) {
    const 주인 = 원장.주인.get(슬롯);
    if (!주인) return { 갈래: '받을 편', 칸: 슬롯 };
    return { 갈래: '시험 밖', 칸: 슬롯, 주인, 까닭: 주인.종류 === '배정' ? `칸 ${슬롯}은 ${주인.편}이 이미 받았다` : `칸 ${슬롯}은 빈칸으로 적혔다` };
  }
  // 날짜가 어느 시험 칸과 같은데 글자열이 다르다: 날짜 뒤 처음 나오는 두 자리 시각(HH:MM)이 그날 등록된 칸의 시각이거나 읽지 못하면 「슬롯 글 다름」,
  // 그날 등록되지 않은 시각이면 시험 밖 편으로 지난다(상태가 「등록되지 않은 시각으로 기획한 볼 편」으로 보인다)
  const 그날 = 값.칸.filter((k) => k.slice(0, 10) === 슬롯.slice(0, 10));
  if (그날.length) {
    const 시 = (/(?<!\d)([01]\d|2[0-3]):[0-5]\d(?!\d)/.exec(슬롯.slice(10)) || [])[0] || null;
    if (!시 || 그날.some((k) => k.slice(-5) === 시)) return { 갈래: '슬롯 글 다름', 칸들: 그날, 까닭: `슬롯 「${슬롯}」의 글이 그날 등록된 시험 칸과 다르다` };
    return { 갈래: '시험 밖', 등록안된시각: 시, 까닭: `슬롯 「${슬롯}」의 시각 ${시}는 그날 등록된 시험 칸 시각이 아니다` };
  }
  return { 갈래: '시험 밖', 까닭: `슬롯 「${슬롯}」은 시험 칸이 아니다` };
}

// ── 게시결과.json과 준비.json ──────────────────────────────
const 인스타판들 = (v) => (객체인가(v) && Array.isArray(v.판) ? v.판 : []).filter((x) => 객체인가(x) && x.계정 === 'lab-instagram');
const 게시됨 = (v) => 인스타판들(v).some((x) => x.상태 === '게시됨');
const 준비판들 = (prep) => (객체인가(prep) && Array.isArray(prep.판) ? prep.판 : []).filter(객체인가);
/** JSON으로는 읽히는데 「판」의 꼴이 틀려 판을 못 보게 되는 까닭(맞으면 ''). 칸들은 판마다 있으면 글자열이어야 하는 칸이다. 「판」이 아직 없는 것은 틀린 것이 아니다 */
function 판꼴틀림(v, 칸들) {
  if (v === undefined) return '';
  if (!객체인가(v)) return '객체가 아니다';
  if (v.판 === undefined) return '';
  if (!Array.isArray(v.판)) return '「판」이 목록이 아니다';
  for (const [i, x] of v.판.entries()) {
    if (!객체인가(x)) return `「판」 ${i + 1}째가 객체가 아니다`;
    const 틀린 = 칸들.find((k) => x[k] !== undefined && x[k] !== null && !글인가(x[k]));
    if (틀린) return `「판」 ${i + 1}째의 「${틀린}」이 글자열이 아니다`;
  }
  return '';
}
/** 게시결과.json 글 → 값(없으면 null). JSON이 아니거나 「판」의 꼴이 틀리면 나갔는지 알 수 없으므로 꼴오류 */
function 게시결과읽기(글) {
  if (글 === null) return null;
  let v;
  try { v = json글(글); } catch (e) { throw new 꼴오류(`JSON이 아니다(${e.message})`); }
  const 틀림 = 판꼴틀림(v, ['계정', '상태']);
  if (틀림) throw new 꼴오류(틀림);
  return v;
}

// ── 관문 ───────────────────────────────────────────────────
/** 편 폴더가 놓인 저장소 뿌리(<뿌리>/docs/마케팅/<편>). 그 꼴이 아니면 null */
function 뿌리of(dir) {
  const 위 = path.dirname(path.resolve(dir));
  const 꼴 = path.basename(위).normalize('NFC') === '마케팅' && path.basename(path.dirname(위)).toLowerCase() === 'docs';
  return 꼴 ? path.dirname(path.dirname(위)) : null;
}
/** 그 자리의 폴더 이름들(같은 이름의 파일은 폴더가 아니다). 읽지 못하면 빈 목록 */
function 폴더들of(dir) {
  const 폴더인가 = (x) => { try { return x.isDirectory() || (x.isSymbolicLink() && fs.statSync(path.join(dir, x.name)).isDirectory()); } catch { return false; } };
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter(폴더인가).map((x) => x.name); } catch { return []; }
}
/** 디스크에 적힌 그대로의 폴더 이름(Windows는 대소문자가 다른 인자로도 열린다) */
function 폴더이름(dir, 없으면 = path.basename(path.resolve(dir))) {
  const d = path.resolve(dir); const 이름 = path.basename(d);
  const 들 = 폴더들of(path.dirname(d));  // 없는 폴더는 준 이름 그대로
  return 들.includes(이름) ? 이름 : 들.find((x) => x.toLowerCase() === 이름.toLowerCase()) || 없으면;
}
/** 읽기 오류 e가 「정말 없는 자리」라는 뜻인가. 그 자리나 위 폴더 자리에 파일이나 대상이 사라진 링크가 놓여 못 읽은 것은 없는 것이 아니다
 *  (Windows는 폴더 자리에 파일이 있어도 ENOENT를 낸다). 자리에서 위로 올라가며 처음 놓여 있는 것이 폴더일 때만 정말 없는 것이다 */
function 없는자리(f, e) {
  if (e.code !== 'ENOENT') return false;
  const 처음 = path.resolve(f);
  for (let d = 처음; ; d = path.dirname(d)) {
    try { fs.lstatSync(d); } catch (x) { if (x.code !== 'ENOENT' || d === path.dirname(d)) return false; continue; }
    try { return d !== 처음 && fs.statSync(d).isDirectory(); } catch { return false; }
  }
}
const 있으면읽기 = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { if (없는자리(f, e)) return null; throw e; } };
const json글 = (t) => (t === null ? null : JSON.parse(BOM뺌(t)));
/** 편 폴더의 게시결과.json으로 나갔는지 본다 → { 나감, 오류 }. 읽지 못하면 아직 나가지 않은 편으로 보고 까닭을 준다 */
function 나갔나(dir) {
  try { return { 나감: 게시됨(게시결과읽기(있으면읽기(path.join(dir, '게시', '게시결과.json')))), 오류: '' }; } catch (e) { return { 나감: false, 오류: String(e && e.message).split('\n')[0].slice(0, 120) }; }
}
/** 준비.json이 가리키는 원고의 후보 자리(차례대로 처음 있는 것을 쓴다) */
const 원고후보 = (root, dir, p) => (글인가(p) && p.trim() ? [path.resolve(root, p), path.resolve(dir, p), path.resolve(dir, '게시', p)] : []);
// 없는 자리만 건너뛴다. 볼 수 없는 자리는 「아직 없는 원고」가 아니므로 오류를 그대로 낸다(원고 칸에 글이 통째로 들어 이름이 너무 긴 것은 파일이 아니다)
// 파일은 없고 폴더만 있으면 원고 칸이나 원고 자리가 잘못된 것이라 오류로 낸다(없는 원고로 치면 검사가 조용히 빠진다)
function 원고자리(root, dir, p) {
  let 폴더 = false;
  for (const f of 원고후보(root, dir, p)) {
    try { const s = fs.statSync(f); if (s.isFile()) return f; 폴더 = true; } catch (e) { if (e.code !== 'ENAMETOOLONG' && !없는자리(f, e)) throw e; }
  }
  if (폴더) throw Object.assign(new Error('파일이 아니라 폴더다'), { code: 'EISDIR' });
  return null;
}

/** 찾은 걸림을 out에 쌓는다. 도중에 멈춰도 부른 쪽이 그때까지 쌓인 것을 함께 낸다 */
function 관문걸림(out, root, dir, 편, prep, 값, 준비오류) {
  준비오류 = 준비오류 || 판꼴틀림(prep, ['계정', '게시글', '첫댓글']);
  const 고칠 = (where, message, level = FIX) => { if (!out.some((x) => x.where === where && x.message === message)) out.push({ level, code: 코드, where, message }); };
  const 원장 = 원장풀기(있으면읽기(path.join(root, 경로.원장)), 값);
  const 기획 = 있으면읽기(path.join(dir, '기획.md')) || '';
  const 자리 = 편자리({ 편, prep, 기획, 값, 원장 });
  // 이름은 글자까지 같아야 한다(Windows에서는 대소문자만 바뀐 폴더도 existsSync가 있다고 한다)
  const 주인폴더없음 = !!자리.주인 && 자리.주인.종류 === '배정' && !원장.빠짐.has(자리.주인.편) && 폴더이름(path.join(root, 경로.편뿌리, 자리.주인.편), null) !== 자리.주인.편;
  // 볼 편이 아닌 편과 그 밖의 시험 밖 편은 나갔는지가 아무 판단에도 쓰이지 않으므로 게시결과.json을 읽지 않고 이 시험이 없을 때와 똑같이 지난다
  if (자리.갈래 === '볼 편 아님' || (자리.갈래 === '시험 밖' && !주인폴더없음)) return;
  const { 나감, 오류: 게시오류 } = 나갔나(dir);
  if (게시오류) 고칠('게시/게시결과.json', `게시결과.json을 읽지 못해(${게시오류}) 이미 나간 편인지 모른다. 고치고 다시 본다`);
  const 부름 = `node tools/첫줄시험.js 배정 ${경로.편뿌리}/${편}`;
  // 원고 하나를 읽지 못해도 나머지 원고와 이미 찾은 걸림은 그대로 본다. 아직 없는 원고는 null이다
  const 원고글 = (p) => {
    try { const f = 원고자리(root, dir, p); return f && fs.readFileSync(f, 'utf8'); } catch (e) { 고칠(p, `원고를 읽지 못해(${e.code || String(e.message).slice(0, 80)}) 첫 줄 시험 검사를 하지 못했다. 고치고 다시 본다`, 나감 ? LOOK : FIX); return null; }
  };
  if (자리.갈래 === '시험 편') {
    const { 판, 말 } = 자리.배정;
    if (준비오류) 고칠('게시/준비.json', `준비.json을 읽지 못해(${String(준비오류).split('\n')[0].slice(0, 120)}) 캡션 첫 줄과 게시글, 첫 댓글을 보지 못했다. 고치고 다시 본다`, 나감 ? LOOK : FIX);
    if (!나감) {
      const 줄 = 판줄들(기획);
      if (!줄.length) 고칠('기획.md', `「- 첫줄시험: ${판}」 줄이 없다. ${부름}을 다시 부르면 되살린다`);
      else if (줄.some((x) => x !== 판)) 고칠('기획.md', `「- 첫줄시험: ${줄.join(' / ')}」 줄이 원장의 판 「${판}」과 다르다. 「- 첫줄시험: ${판}」 한 줄로 되돌린다`);
      const 지금 = 한국어말(남는것of(기획));
      if (!지금.말 || !같은말(지금.말, 말)) 고칠('기획.md 남는 것', `「남는 것」의 한국어 말이 판을 받을 때와 다르다(받을 때: ${말.join(' · ')} / 지금: ${지금.말 ? 지금.말.join(' · ') : 지금.까닭}). 되돌리거나, 소재를 바꿔야 하면 node tools/첫줄시험.js 빠짐 ${편} --까닭 "…"으로 적는다`);
      for (const x of 준비판들(prep).filter((y) => y.계정 === 'lab-instagram')) {
        const 글 = 원고글(x.게시글);
        if (글 === null) continue;
        const 물음 = 묻는가(글);
        if (판 === '가' && !물음) 고칠(x.게시글, '가 판인데 인스타 캡션 첫 줄의 따옴표 밖에 물음표가 없다. 같은 상황을 보는 사람에게 묻는다');
        if (판 === '나' && 물음) 고칠(x.게시글, '나 판인데 인스타 캡션 첫 줄의 따옴표 밖에 물음표가 있다. 묻지 않고 배울 말이나 재미있는 사실로 연다(물음꼴 배우는 말은 따옴표로 묶는다)');
      }
    }
    for (const x of 준비판들(prep)) {
      for (const k of ['게시글', '첫댓글']) {
        if ((원고글(x[k]) || '').normalize('NFC').includes('첫줄시험')) 고칠(x[k], `${k} 원고에 「첫줄시험」이라는 말이 있다. 손님에게 보이는 글에는 시험 말을 쓰지 않는다`);
      }
    }
    return;
  }
  if (나감) return;
  if (자리.갈래 === '받을 편') 고칠('기획.md', `시험 칸 ${자리.칸}의 이야기 편인데 판을 받지 않았다.${편인가(편) ? '' : ` 폴더 이름의 ${이름안내}.`} 제목과 「남는 것」을 채운 뒤 ${부름}. 이미 받았다면 이 사본이 낡은 것이니 먼저 따라간다(node tools/바로올리기.js 따라가기 --실행). 판 없이 만든 편을 옮겨 온 것이면 node tools/첫줄시험.js 빈칸 "${자리.칸}" --까닭 "…"`);
  else if (자리.갈래 === '슬롯 글 다름') 고칠('기획.md 첫 줄', `요일과 시각 글을 이 가운데 하나와 글자까지 같게 고치라: ${자리.칸들.map((k) => `「${k}」`).join(' · ')} — ${자리.까닭}`);
  else if (자리.갈래 === '슬롯 못 읽음' && 편.slice(-8) < 값.칸[값.칸.length - 1].slice(0, 10).replace(/-/g, '')) 고칠('기획.md 첫 줄', `슬롯을 읽지 못했다. 첫 줄에 「슬롯 **${값.칸[0]}**」 꼴로 적는다`);
  else if (주인폴더없음) 고칠('기획.md 첫 줄', `이 칸을 받은 ${자리.주인.편}(받은 때 ${자리.주인.때}) 폴더가 없다. 다른 사본에서 아직 올리지 않은 편일 수 있으니 먼저 따라가고 그 편을 만든 회차를 확인하라. 이름을 바꾼 것이면 되돌리고, 정말 버린 편일 때만 빠짐으로 적으라`);
}
/** 관문이 기존 검사와 따로 부른다. opts.뿌리가 없으면 편 폴더가 놓인 저장소 뿌리를 쓴다. 오류는 볼 편에만 걸림 하나로 낸다 */
function 관문검사(bundle, opts = {}) {
  if (!bundle || !글인가(bundle.dir) || !bundle.dir) return [];
  const dir = path.resolve(bundle.dir);
  const root = opts.뿌리 || 뿌리of(dir);
  const 편 = 폴더이름(dir);
  if (!root || !/_mn_/.test(편)) return [];
  let 글 = ''; let 값 = null; const out = [];
  try {
    글 = 있으면읽기(path.join(root, 경로.사전등록));
    if (글 === null) return [];
    // 사전등록을 먼저 풀어 둔다. 결과만 깨졌을 때 볼 편을 어림값이 아니라 정상 사전등록으로 가린다
    let 등록오류 = null;
    try { 값 = 사전등록풀기(글); } catch (e) { 등록오류 = e; }
    if (결과풀기(있으면읽기(path.join(root, 경로.결과))).끝났나) return [];
    if (등록오류) throw 등록오류;
    관문걸림(out, root, dir, 편, bundle.prep, 값, bundle.준비오류);
    return out;
  } catch (e) {
    if (볼편아님(편, bundle.prep, 값 || 깨진값(글 || ''))) return [];
    return [...out, { level: 나갔나(dir).나감 ? LOOK : FIX, code: 코드, where: 경로.시험폴더, message: `첫 줄 시험 검사가 멈췄다(${String(e && e.message).split('\n')[0].slice(0, 200)}). 사전등록.md, 배정 원장, 결과를 origin 값으로 되돌리고(node tools/바로올리기.js 따라가기 --실행) 다시 본다` }];
  }
}

module.exports = {
  경로, 블록이름, 코드, 씨앗, 칸수, 중간칸수, 갈래들, 문턱, 평균, 배수, 조작통과, 갈래of, 꼴오류, 글인가, 객체인가, BOM뺌, sha, 가나다, 날짜인가, 요일of, 칸인가, 칸ms, 때글, 때인가, 편인가, 이름안내, 난수기, 섞기, 판차례, 차례해시,
  사전등록풀기, 원장풀기, 원장줄틀림, 결과풀기, 슬롯of, 제목of, 남는것of, 첫칸말, 한국어말, 같은말, 판줄들, 판줄넣기, 판줄빼기, 묻는가, 볼편아님, 편자리,
  문법안내, 인스타판들, 게시됨, 준비판들, 판꼴틀림, 게시결과읽기, 원고후보, 뿌리of, 폴더들of, 폴더이름, 없는자리, 있으면읽기, json글, 관문검사,
};

// 통화 장면 조각 둘: 5화 국제처 장면(계약 7의 촬영일 조각:'국제처')과 5화 합격 전화의 다리 한 줄(계약 7의 s1e05-bridge, 설계 3-8).
// 국제처 조각은 그 촬영일의 줄을 대본 차례대로 통화 장면으로 그린다. 정 실장은 회의실 안, 담당자는 스피커 너머(전화:true)다.
// 다리 줄은 진도기록.mjs의 합격다리가 방향('아이돌로'|'배우로')을 내면 그 판의 말을 보이고, null이면 아무것도 그리지 않는다.
//
//   국제처띄우기(자리, { 저장소, 촬영일, 인물?, 까지?, 이름? })   인물은 그 회 대본의 인물 칸(이름을 읽는다)
//   다리띄우기(자리, { 저장소, 줄, 인물? })                       줄은 대본의 다리 줄 { 누가:'정실장', id:'s1e05-bridge', 다리:{ 아이돌로, 배우로 } }

import { 합격다리, 진도칸읽기 } from '../진도기록.mjs';
import { 막기, 문판, 문고르기, 글채우기, 붙이기, 새칸 } from './공통.mjs';

export const 통화글 = Object.freeze({ 스피커: '스피커폰', 국제처: '국제처', 통화중: '통화 중', 전화: '전화', 나: '나', 합격전화: '합격 전화' });
const 기본이름 = Object.freeze({ 정실장: '정 실장', 담당자: '국제처 담당자' });
const 객체 = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function 말하는이(누가, 인물) {
  if (누가 === '학생') return 통화글.나;
  const 이름 = 객체(인물?.[누가]) ? 인물[누가].이름 : null;
  return typeof 이름 === 'string' && 이름 && !이름.startsWith('미정') ? 이름 : 기본이름[누가] ?? 누가;
}

/** 국제처 촬영일의 보기(시험이 읽는다): 말하는 줄만 차례대로, 꿈판은 학생의 문으로 덮고 자리와 이름을 채운다. */
export function 국제처보기({ 기록, 촬영일, 인물 = null, 까지 = null, 이름 = null }) {
  if (!객체(촬영일) || 촬영일.조각 !== '국제처' || !Array.isArray(촬영일.줄)) throw new TypeError("국제처 조각에는 조각:'국제처'가 달린 촬영일이 있어야 한다");
  const door = 문고르기(기록), team = 진도칸읽기(기록).team;
  const 줄들 = 촬영일.줄.filter(줄 => 객체(줄) && typeof 줄.누가 === 'string' && typeof 줄.말 === 'string' && !줄.말.includes('{호칭}')).map(줄 => {
    const 판 = 객체(줄.꿈판) ? 줄.꿈판[문판[door]] : null;
    const 말 = typeof 판?.말 === 'string' ? 판.말 : 줄.말;
    const 뜻 = typeof 판?.뜻 === 'string' ? 판.뜻 : 줄.뜻 ?? '';
    return {
      id: 줄.id ?? null, 누가: 줄.누가, 이름: 말하는이(줄.누가, 인물), 전화: 줄.전화 === true, 나: 줄.누가 === '학생',
      글: 글채우기(말, { team, 이름, lang: 'ko' }), 뜻: 글채우기(뜻, { team, 이름, lang: 'en' }),
    };
  });
  const n = Number.isSafeInteger(까지) && 까지 >= 0 ? 까지 : 줄들.length;
  return { door, 줄들: 줄들.slice(0, n) };
}

function 통화줄그림(줄, i, 펼침, 칸) {
  const 표 = 줄.전화 ? `<small class="wg-tag">${통화글.전화}</small>` : '';
  return `<li class="wg-line wg-bubble${줄.나 ? ' wg-me' : ''}${줄.전화 ? ' wg-phone' : ''}" data-kind="말풍선" data-who="${막기(줄.누가)}">`
    + `<span class="wg-who">${막기(줄.이름)}${표}</span>`
    + `<button type="button" class="wg-hit" data-act="뜻" data-arg="${i}" aria-expanded="${펼침 ? 'true' : 'false'}" aria-controls="wg-call-mean-${칸}${i}"><span class="wg-text">${막기(줄.글)}</span></button>`
    + `<p class="wg-mean" lang="en" id="wg-call-mean-${칸}${i}"${펼침 ? '' : ' hidden'}>${막기(줄.뜻)}</p></li>`;
}

export function 국제처그림(보기, { 펼친 = [], 칸 = '' } = {}) {
  return `<section class="wg wg-dark wg-call" data-frag="국제처">`
    + `<header class="wg-call-head"><small>${통화글.스피커}</small><h3>${통화글.국제처}</h3><p>${통화글.통화중}</p></header>`
    + `<ol class="wg-lines">${보기.줄들.map((줄, i) => 통화줄그림(줄, i, 펼친.includes(i), 칸)).join('')}</ol></section>`;
}

const 뜻뒤집기 = (상태, act, arg, 개수) => {
  const i = Number(arg);
  if (act !== '뜻' || !Number.isInteger(i) || i < 0 || i >= 개수) return 상태;
  return { ...상태, 펼친: 상태.펼친.includes(i) ? 상태.펼친.filter(x => x !== i) : [...상태.펼친, i] };
};

export function 국제처띄우기(자리, 옵션 = {}) {
  const { 저장소, 촬영일, 인물 = null, 이름 = null } = 옵션;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('국제처 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  const 보기셈 = 상태 => 국제처보기({ 기록: 저장소.읽기() ?? {}, 촬영일, 인물, 까지: 상태.까지, 이름 });
  const 칸 = 새칸();
  const 조각 = 붙이기(자리, {
    처음: 앞 => ({ 펼친: [], 까지: 앞?.까지 ?? (Number.isSafeInteger(옵션.까지) ? 옵션.까지 : null) }),
    그림: 상태 => 국제처그림(보기셈(상태), { 펼친: 상태.펼친, 칸 }),
    누름: (상태, act, arg) => (act === '까지' ? { ...상태, 까지: Number(arg) } : 뜻뒤집기(상태, act, arg, 보기셈(상태).줄들.length)),
  });
  return Object.assign(조각, { 까지바꾸기: n => 조각.누르기('까지', n) });
}

/** 다리 한 줄의 보기: 합격다리가 null이면 null. */
export function 다리줄보기(기록, 줄, 인물 = null) {
  const 방향 = 합격다리(기록);
  if (!방향) return null;
  const 판 = 객체(줄?.다리) ? 줄.다리[방향] : null;
  if (!객체(판) || typeof 판.말 !== 'string') return null;
  return { id: 줄.id ?? null, 방향, 누가: 줄.누가 ?? '정실장', 이름: 말하는이(줄.누가 ?? '정실장', 인물), 전화: true, 나: false, 글: 판.말, 뜻: 판.뜻 ?? '' };
}

export function 다리그림(보기, { 펼친 = false, 칸 = '' } = {}) {
  if (!보기) return '';
  return `<section class="wg wg-dark wg-call wg-bridge" data-frag="다리" data-way="${막기(보기.방향)}">`
    + `<header class="wg-call-head"><small>${통화글.전화}</small><h3>${통화글.합격전화}</h3></header>`
    + `<ol class="wg-lines">${통화줄그림(보기, 0, 펼친, 칸)}</ol></section>`;
}

export function 다리띄우기(자리, 옵션 = {}) {
  const { 저장소, 줄, 인물 = null } = 옵션;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('다리 줄 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  const 칸 = 새칸();
  return 붙이기(자리, {
    처음: () => ({ 펼친: false }),
    그림: 상태 => 다리그림(다리줄보기(저장소.읽기() ?? {}, 줄, 인물), { 펼친: 상태.펼친, 칸 }),
    누름: (상태, act) => (act === '뜻' ? { ...상태, 펼친: !상태.펼친 } : 상태),
  });
}

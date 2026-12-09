// 방 조각(설계 3-5, 3-7 「이 장이 이어지는 장에 넘기는 것」, 4절 방 메시지 목록 칸, 계약 5).
// 화 밖의 문에서는 진도기록.mjs의 방 메시지 목록 전체를, 화 안의 방 장면에서는 그 장면의 줄이 목록에 들어간 자리 앞까지의 목록과 그 장면의 줄을
// 온 차례대로 보인다(문에서보일줄, 방장면에서보일줄). 줄마다 그 줄을 더한 쪽(쪽)의 펼치기로 닫힌 네 꼴 가운데 하나를 받아 그린다.
//
// ■ 펼치기(쪽마다 하나, 이 모듈에 꽂는 자리가 하나뿐이다)
//   펼치기꽂기(쪽, (줄id, 값) => 꼴)   앱이 뜰 때 한 번 꽂으면 문과 재생 화면이 띄우는 모든 방 조각이 그것을 쓴다. 이 장(쪽 '합류')의 펼치기는 처음부터 꽂혀 있다.
//   펼치기는 서울행 기록을 읽지 않고 줄 id와 붙인 값만 받는다. 방 조각은 붙인 값을 풀지 않고 넘기기만 한다. 펼치기가 없거나 던지면 그 줄만 건너뛰고,
//   콘솔 오류 없이 roomDiagnostics.skipped에 { id, 쪽 }을 남긴다(같은 줄은 한 번, 최근 200줄. 값은 남기지 않는다. 4급 지키기 설계 7-4절의 요청).
//   꼴(닫힌 넷):
//     { 꼴:'말풍선', 누가:'리더'|'비주얼'|'막내'|'상대역'|'학생'|그 밖의 이름, 글, 뜻 }
//     { 꼴:'방알림', 글, 뜻 }                                   말하는 사람이 없다
//     { 꼴:'공지', 누가?, 제목?, 제목뜻?, 글, 뜻, 알릴이름? }
//     { 꼴:'카드', 누가?, 제목?, 제목뜻?, 글, 뜻, 알릴이름? }
//   어느 꼴이든 꿈판:{ 아이돌:{…}, 배우:{…} }을 두면 방 조각이 학생의 문으로 골라 덮는다(키는 말→글, 뜻, 제목, 제목뜻).
//   글과 뜻 속의 학생 이름 자리({이름} · {name})와 자리 키({리더} · {leader} …)는 방 조각이 그릴 때 띄울 때 받은 이름과 인물표로 채운다.
//
// ■ 띄우기
//   방띄우기(자리, { 저장소, 열림:'문'|'장면', 촬영일?, 까지?, 모범대사?, 이름, 알리기? })
//     열림 '장면'이면 촬영일(방장면이 달린 촬영일)이 있어야 한다. 까지는 그 장면의 줄을 몇 줄까지 보일지(재생 화면이 한 줄씩 늘린다. 없으면 모두).
//     아직 목록에 들어가지 않은 장면의 학생 줄은 모범대사(대본 줄)로 학생 칸의 모범 대사를 받는다(재생 화면이 칸 펼치기로 낸 것). 없으면 그 줄은 건너뛴다.
//     알리기(줄id, 이름)  문으로 연 방에서 「누르면 알릴 이름」이 있는 공지와 카드의 본문을 누를 때만 부른다. 무엇을 열지는 호스트가 정한다.
//   돌려주는 조각에는 공통의 그리기, 누르기와 함께 까지바꾸기(n)가 있다.

import 오화 from '../ep05.mjs';
import 육화 from '../ep06.mjs';
import { 진도칸읽기, 문에서보일줄, 방장면에서보일줄, 공지자리, 이장쪽 } from '../진도기록.mjs';
import { 막기, 문판, 문고르기, 글채우기, 이름글, 사람, 붙이기, 새칸 } from './공통.mjs';

export { 이장쪽 };
export const 꼴들 = Object.freeze(['말풍선', '방알림', '공지', '카드']);
/** 방에 들어온 뒤의 인원(다섯 번째가 학생이다). 문으로 연 방은 늘 이 수다. */
export const 방인원 = 5;
export const 방글 = Object.freeze({ 공지: '공지', 뜻: '뜻', 명: '명', 인원: '방 인원' });

const 객체 = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const 방줄꼴 = Object.freeze({ 방: '말풍선', 방알림: '방알림', 공지: '공지', 카드: '카드' });

/** 대본(회차)들에서 방장면이 달린 촬영일만 모은다. */
const 방촬영일들 = 회차들 => 회차들.flatMap(회 => (Array.isArray(회?.촬영일) ? 회.촬영일 : [])).filter(d => 객체(d?.방장면));

/**
 * 이 장의 펼치기를 대본에서 만든다. 줄 id로 대본의 방 줄(계약 5)을 찾아 닫힌 꼴로 낸다.
 * 학생 줄의 값은 학생 칸으로 펼친 모범 대사(진도 기록이 붙인 것)이고, 뜻은 그 줄의 원문 뜻이다.
 */
export function 이장펼치기만들기(회차들) {
  const 줄표 = new Map();
  for (const d of 방촬영일들(회차들)) for (const 줄 of d.줄) if (객체(줄) && typeof 줄.id === 'string') 줄표.set(줄.id, 줄);
  const 펼치기 = (id, 값) => {
    const 줄 = 줄표.get(id);
    if (!줄) throw new Error(`대본의 방 줄이 아니다: ${id}`);
    if (줄.누가 === '학생') {
      if (typeof 값 !== 'string' || !값.trim() || 값.includes('{호칭}')) throw new Error(`${id}의 학생 말이 없다`);
      return { 꼴: '말풍선', 누가: '학생', 글: 값, 뜻: 줄.뜻 ?? '' };
    }
    const 꼴 = 방줄꼴[줄.글];
    if (!꼴) throw new Error(`방 줄 꼴이 아니다: ${id}`);
    const out = { 꼴, 글: 줄.말 ?? '', 뜻: 줄.뜻 ?? '' };
    if (꼴 !== '방알림' && 줄.쓴사람) out.누가 = 줄.쓴사람;
    if (줄.제목) out.제목 = 줄.제목;
    if (줄.제목뜻) out.제목뜻 = 줄.제목뜻;
    if (객체(줄.꿈판)) out.꿈판 = 줄.꿈판;
    return out;
  };
  return Object.assign(펼치기, { 줄: id => 줄표.get(id) ?? null });
}

/** 방 이름 표(계약 5): 5화 방장면의 방이름. 아이돌 문은 팀 이름, 배우 문은 출연진 방. */
const 기본방이름 = 방촬영일들([오화]).find(d => d.방장면.id === 's1e05.room')?.방장면.방이름 ?? { 아이돌: '{팀}', 배우: '「안녕, 서울」 출연진' };

const 펼치기들 = new Map([[이장쪽, 이장펼치기만들기([오화, 육화])]]);
/** 쪽의 펼치기를 꽂는다(앱이 뜰 때 한 번). 이 장의 쪽을 바꾸려면 시험에서만 쓴다. */
export function 펼치기꽂기(쪽, 함수) {
  if (typeof 쪽 !== 'string' || !쪽) throw new TypeError('쪽은 짧은 이름이다');
  if (typeof 함수 !== 'function') throw new TypeError('펼치기는 (줄id, 값) => 꼴 함수다');
  펼치기들.set(쪽, 함수);
}
/** 꽂은 펼치기를 뺀다(시험용). */
export const 펼치기빼기 = 쪽 => 펼치기들.delete(쪽);
/** 지금 꽂힌 쪽 이름들. */
export const 꽂힌쪽 = () => [...펼치기들.keys()];

/** 꿈판을 학생의 문으로 골라 덮는다(말은 글로 읽는다). */
function 꿈판덮기(꼴, door) {
  const 판 = 객체(꼴.꿈판) ? 꼴.꿈판[문판[door]] : null;
  const { 꿈판: _판, ...나머지 } = 꼴;
  if (!객체(판)) return 나머지;
  const 덮음 = { ...나머지 };
  if (typeof 판.말 === 'string') 덮음.글 = 판.말;
  for (const k of ['뜻', '제목', '제목뜻']) if (typeof 판[k] === 'string') 덮음[k] = 판[k];
  return 덮음;
}

/** 건너뛴 줄의 진단 기록. 화면과 저장에는 닿지 않는다. */
export const roomDiagnostics = Object.freeze({ skipped: [] });
const 진단한도 = 200;
function 건너뜀남기기({ id, 쪽 }) {
  const 줄들 = roomDiagnostics.skipped;
  if (줄들.some(x => x.id === id && x.쪽 === 쪽)) return;
  줄들.push({ id, 쪽 });
  if (줄들.length > 진단한도) 줄들.shift();
}

/** 목록 줄 하나를 그릴 꼴로. 그릴 수 없으면 null이고 진단에 남긴다. */
function 줄펼침(e, 옵션) {
  const 꼴 = 줄풀기(e, 옵션);
  if (!꼴) 건너뜀남기기(e);
  return 꼴;
}
/** 펼치기, 꿈판, 이름 채우기의 차례로 푼다. */
function 줄풀기(e, { door, team, 이름, 모범대사, 촬영일 }) {
  const fn = 펼치기들.get(e.쪽);
  if (typeof fn !== 'function') return null;
  try {
    let 값 = e.값;
    if (e.쪽 === 이장쪽 && 값 == null && 촬영일) {
      const 원줄 = 촬영일.줄.find(줄 => 객체(줄) && 줄.id === e.id);
      if (원줄?.누가 === '학생') {
        if (typeof 모범대사 !== 'function') return null;
        값 = 모범대사(원줄);
      }
    }
    const 꼴 = fn(e.id, 값);
    if (!객체(꼴) || !꼴들.includes(꼴.꼴) || typeof 꼴.글 !== 'string') return null;
    const 덮음 = 꿈판덮기(꼴, door);
    const 채움 = { ...덮음 };
    for (const k of ['글', '제목']) if (typeof 덮음[k] === 'string') 채움[k] = 글채우기(덮음[k], { team, 이름, lang: 'ko' });
    for (const k of ['뜻', '제목뜻']) if (typeof 덮음[k] === 'string') 채움[k] = 글채우기(덮음[k], { team, 이름, lang: 'en' });
    if (꼴.꼴 === '방알림') delete 채움.누가;
    return 채움;
  } catch {
    return null;
  }
}

/** 지금 보일 방(시험이 읽는다). 줄마다 { e:목록 줄, 꼴:그릴 꼴 }이고, 그릴 수 없는 줄은 빠져 있다. */
export function 방보기({ 기록, 열림 = '문', 촬영일 = null, 까지 = null, 모범대사 = null, 이름 = null }) {
  const door = 문고르기(기록), team = 진도칸읽기(기록).team;
  let 목록, 인원 = [방인원, 방인원], 이장면 = new Set();
  if (열림 === '장면') {
    if (!객체(촬영일?.방장면)) throw new TypeError('화 안의 방 장면에는 방장면이 달린 촬영일이 있어야 한다');
    const v = 방장면에서보일줄(기록, 촬영일);
    const n = Number.isSafeInteger(까지) && 까지 >= 0 ? 까지 : v.장면.length;
    const 장면줄 = v.장면.slice(0, n);
    목록 = [...v.앞, ...장면줄];
    이장면 = new Set(장면줄);
    if (Array.isArray(촬영일.방장면.인원) && 촬영일.방장면.인원.length === 2) {
      const 들어옴 = 장면줄.some(e => 촬영일.줄.find(줄 => 줄?.id === e.id)?.글 === '방알림');
      const [앞, 뒤] = 촬영일.방장면.인원;
      인원 = [앞, 들어옴 || 앞 === 뒤 ? 뒤 : 앞];
    }
  } else if (열림 === '문') {
    목록 = 문에서보일줄(기록);
  } else {
    throw new TypeError(`열림은 '문'이나 '장면'이다: ${열림}`);
  }
  const 맥락 = { door, team, 이름, 모범대사, 촬영일: 열림 === '장면' ? 촬영일 : null };
  const 펼침 = new Map(목록.map(e => [e, 줄펼침(e, 맥락)]));
  const 줄들 = 목록.filter(e => 펼침.get(e)).map(e => ({ e, 꼴: 펼침.get(e), 이장면: 이장면.has(e) }));
  const 공지e = 공지자리(목록, e => 펼침.get(e)?.꼴 === '공지');
  const 방이름틀 = (열림 === '장면' ? 촬영일.방장면.방이름 : null) ?? 기본방이름;
  return {
    열림, door, team,
    방이름: 글채우기(방이름틀[문판[door]] ?? '', { team, 이름 }),
    인원: { 앞: 인원[0], 지금: 인원[1] },
    공지: 공지e ? 줄들.findIndex(x => x.e === 공지e) : -1,
    줄들,
  };
}

function 사람표(누가, team) {
  const p = team ? 사람(team, 누가) : null;
  return p ? { 이름: p.이름, 얼굴: p.얼굴 } : 누가 ? { 이름: 누가, 얼굴: null } : null;
}

function 뜻그림(i, 꼴, 펼침, 칸) {
  const 글 = [꼴.제목뜻, 꼴.뜻].filter(Boolean).join('\n');
  return `<p class="wg-mean" lang="en" id="wg-mean-${칸}${i}"${펼침 ? '' : ' hidden'}>${막기(글)}</p>`;
}

function 줄그림({ 꼴 }, i, { team, 펼친, 학생이름, 칸 }) {
  const 펼침 = 펼친.includes(i);
  const 열림표 = `aria-expanded="${펼침 ? 'true' : 'false'}" aria-controls="wg-mean-${칸}${i}"`;
  if (꼴.꼴 === '방알림') {
    return `<li class="wg-line wg-alert" data-kind="방알림"><button type="button" class="wg-hit" data-act="뜻" data-arg="${i}" ${열림표}><span class="wg-text">${막기(꼴.글)}</span></button>${뜻그림(i, 꼴, 펼침, 칸)}</li>`;
  }
  if (꼴.꼴 === '말풍선') {
    const 나 = 꼴.누가 === '학생';
    const who = 나 ? { 이름: 학생이름, 얼굴: null } : 사람표(꼴.누가, team);
    const 얼굴 = who?.얼굴 ? `<img class="wg-mini" src="${막기(who.얼굴)}" alt="" width="24" height="32" loading="lazy">` : '';
    const 이름 = !나 && who ? `<span class="wg-who">${얼굴}${막기(who.이름)}</span>` : '';
    return `<li class="wg-line wg-bubble${나 ? ' wg-me' : ''}" data-kind="말풍선" data-who="${막기(꼴.누가 ?? '')}">${이름}<button type="button" class="wg-hit" data-act="뜻" data-arg="${i}" ${열림표}><span class="wg-text">${막기(꼴.글)}</span></button>${뜻그림(i, 꼴, 펼침, 칸)}</li>`;
  }
  // 공지와 글자 카드: 본문은 누르면 알리거나(문, 알릴이름) 뜻을 펼친다. 뜻은 곁의 「뜻」 단추로도 펼친다.
  const who = 꼴.누가 ? 사람표(꼴.누가, team) : null;
  const 머리표 = 꼴.꼴 === '공지' ? `<small class="wg-tag">${방글.공지}</small>` : who ? `<small class="wg-tag">${막기(who.이름)}</small>` : '';
  const 제목 = 꼴.제목 ? `<b>${막기(꼴.제목)}</b>` : '';
  return `<li class="wg-line wg-${꼴.꼴 === '공지' ? 'board' : 'doc'}" data-kind="${꼴.꼴}">`
    + `<div class="wg-doc-head">${머리표}${제목}<button type="button" class="wg-mean-btn" data-act="뜻" data-arg="${i}" ${열림표}>${방글.뜻}</button></div>`
    + `<button type="button" class="wg-doc-body" data-act="본문" data-arg="${i}"${꼴.알릴이름 ? ` data-alert="${막기(꼴.알릴이름)}"` : ''}><span class="wg-text">${막기(꼴.글)}</span></button>`
    + `${뜻그림(i, 꼴, 펼침, 칸)}</li>`;
}

export function 방그림(보기, { 펼친 = [], 이름 = null, 칸 = '' } = {}) {
  const 학생이름 = 이름글(이름, 'ko');
  const 인원 = 보기.인원.앞 === 보기.인원.지금
    ? `<span class="wg-count" data-now="${보기.인원.지금}"><b class="wg-n on" data-n="${보기.인원.지금}">${보기.인원.지금}</b></span>`
    : `<span class="wg-count" data-now="${보기.인원.지금}"><b class="wg-n${보기.인원.지금 === 보기.인원.앞 ? ' on' : ''}" data-n="${보기.인원.앞}">${보기.인원.앞}</b><b class="wg-n on" data-n="${보기.인원.지금}">${보기.인원.지금}</b></span>`;
  const 핀 = 보기.공지 >= 0 ? 보기.줄들[보기.공지].꼴 : null;
  const 핀그림 = 핀
    ? `<div class="wg-pin"><small class="wg-tag">${방글.공지}</small><button type="button" class="wg-pin-body" data-act="핀" data-arg="${보기.공지}"><b>${막기(핀.제목 ?? '')}</b><span>${막기(String(핀.글).split('\n')[0])}</span></button></div>`
    : '';
  const 줄 = 보기.줄들.map((x, i) => 줄그림(x, i, { team: 보기.team, 펼친, 학생이름, 칸 })).join('');
  return `<section class="wg wg-dark wg-room" data-frag="방" data-open="${보기.열림}" data-door="${보기.door}">`
    + `<header class="wg-room-head"><h3>${막기(보기.방이름)}</h3><p class="wg-room-n" aria-label="${방글.인원} ${보기.인원.지금}${방글.명}">${인원}<small>${방글.명}</small></p></header>`
    + 핀그림
    + `<ol class="wg-lines">${줄}</ol></section>`;
}

/** 누름: 뜻(펼치고 접기), 본문과 핀(문 + 알릴이름이면 호스트에 알리고, 아니면 뜻), 그 밖에는 그대로. */
export function 방누름(상태, act, arg, { 보기, 알리기 } = {}) {
  const i = Number(arg);
  if (!Number.isInteger(i) || !보기 || i < 0 || i >= 보기.줄들.length) return 상태;
  const 뒤집기 = () => ({ ...상태, 펼친: 상태.펼친.includes(i) ? 상태.펼친.filter(x => x !== i) : [...상태.펼친, i] });
  if (act === '뜻') return 뒤집기();
  if (act === '본문' || act === '핀') {
    const { e, 꼴 } = 보기.줄들[i];
    if ((꼴.꼴 === '공지' || 꼴.꼴 === '카드') && 보기.열림 === '문' && typeof 꼴.알릴이름 === 'string' && 꼴.알릴이름) {
      알리기?.(e.id, 꼴.알릴이름);
      return 상태;
    }
    return 뒤집기();
  }
  return 상태;
}

export function 방띄우기(자리, 옵션 = {}) {
  const { 저장소, 열림 = '문', 촬영일 = null, 모범대사 = null, 이름 = null, 알리기 = null } = 옵션;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('방 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  const 보기셈 = 상태 => 방보기({ 기록: 저장소.읽기() ?? {}, 열림, 촬영일, 까지: 상태.까지, 모범대사, 이름 });
  const 칸 = 새칸();
  let 마지막인원 = null;
  const 조각 = 붙이기(자리, {
    처음: 앞 => ({ 펼친: [], 까지: 앞?.까지 ?? (Number.isSafeInteger(옵션.까지) ? 옵션.까지 : null) }),
    그림: 상태 => 방그림(보기셈(상태), { 펼친: 상태.펼친, 이름, 칸 }),
    누름: (상태, act, arg) => (act === '까지' ? { ...상태, 까지: Number(arg) } : 방누름(상태, act, arg, { 보기: 보기셈(상태), 알리기 })),
    // 인원이 바뀐 때만 앞 숫자에서 지금 숫자로 투명도만 0.3초 안에 바꾼다(커지거나 움직이지 않는다).
    뒤: 자리 => {
      const el = 자리.querySelector?.('.wg-count');
      if (!el) return;
      const 지금 = el.dataset.now, 앞 = 마지막인원;
      마지막인원 = 지금;
      if (!앞 || 앞 === 지금 || typeof requestAnimationFrame !== 'function') return;
      const 새것 = el.querySelector(`[data-n="${지금}"]`), 옛것 = el.querySelector(`[data-n="${앞}"]`);
      if (!새것 || !옛것) return;
      새것.classList.remove('on'); 옛것.classList.add('on');
      requestAnimationFrame(() => requestAnimationFrame(() => { 옛것.classList.remove('on'); 새것.classList.add('on'); }));
    },
  });
  return Object.assign(조각, { 까지바꾸기: n => 조각.누르기('까지', n) });
}

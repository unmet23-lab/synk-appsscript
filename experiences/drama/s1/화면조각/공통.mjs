// WORLD 시즌 1 화면 조각의 공통 도구(2026-12-09, 장 261207-ACADEMY-world-idol-joins-group · 설계 docs/WORLD_그룹합류_설계_20261207.md 5절 「화면 조각과 재생 화면의 주인」).
// 조각은 셈을 다시 만들지 않는다. 값과 판단은 진도기록.mjs, 팀정하기.mjs, 인물표.mjs에서 받고, 여기서는 글을 채우고 HTML을 짓고 누름을 받는 일만 한다.
//
// ■ 조각을 띄우는 꼴(모든 조각이 같다)
//   const 조각 = XX띄우기(자리, 옵션)      자리는 HTML 요소다. 조각은 자리.innerHTML을 바꾸고 자리의 click 하나로 누름을 받는다(data-act, data-arg).
//   조각.그리기()                         최신 기록으로 다시 그린다. 조각.누르기(act, arg)는 화면 밖에서 같은 누름을 보낼 때 쓴다(시험, 키보드 대체 없음).
//   옵션.저장소   { 읽기:() => 서울행 기록, 쓰기:(patch, { 판 }) => 저장, 판:() => 지금 판 번호 }   호스트가 넘긴다. 조각은 저장소를 만들지 않는다.
//                 두 탭 이상이 같은 기록을 쓰는 저장소는 판을 두고, 쓰기가 받은 판이 지금 판과 다르면 저장하지 않고 false를 돌려준다(비교 후 쓰기).
//                 값을 적을 때는 진도기록.mjs의 적기(저장소, 쓰기, …)로만 적는다(저장 직전 최신 값으로 다시 셈한다).
//   옵션.사건보내기(사건배열)            적기가 저장한 아직 보내지 못한 학습 기록 사건(결과의 보낼사건)을 호스트가 계정 학습 호스트로 옮긴다.
//                 true를 돌려주거나 true로 끝나는 약속을 돌려주면 조각이 진도기록.mjs의 사건보냄으로 지운다(false나 실패면 남겨 두어 다음에 다시 나온다).
//   옵션.이름     학생증 이름. 글 하나(name)나 { ko:name, en:nameEn }. 글과 뜻의 {이름} · {name} 자리를 그릴 때 채우고, 어디에도 적지 않는다.
//
// 이 파일에는 두 팀과 멤버의 이름을 쓰지 않는다(인물표.mjs가 맡는다).

import { 인물표, 멤버자리, 자리사람, 자리채우기 } from '../인물표.mjs';
import { 사건보냄, 보낼사건읽기 } from '../진도기록.mjs';

/** HTML 글자 막기. 학생 이름은 학생이 친 글이라 늘 이것을 거친다. */
export function 막기(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export const 문판 = Object.freeze({ idol: '아이돌', actor: '배우' });
/** 지금 기록의 문: 합격 뒤에는 door, 그 전에는 지금 꿈(dream), 둘 다 없으면 서울행처럼 idol. */
export const 문고르기 = 기록 => (['idol', 'actor'].includes(기록?.door) ? 기록.door : ['idol', 'actor'].includes(기록?.dream) ? 기록.dream : 'idol');

/** 이름이 없을 때 {이름} 자리에 넣는 말. 학생증을 만들기 전에는 2화가 열리지 않으므로 시험 쪽 밖에서는 거의 쓰이지 않는다. */
export const 이름없음 = Object.freeze({ ko: '나', en: 'me' });

/**
 * 글 속 자리를 채운다: 자리 키와 팀 이름({리더} {팀} … / {leader} {team} …)은 인물표로, 학생 이름({이름} / {name})은 받은 이름으로.
 * team이 없으면 자리 키는 그대로 둔다(팀을 정하기 전 2화에는 자리 키가 나오지 않는다).
 */
export function 글채우기(text, { team = null, 이름 = null, lang = 'ko' } = {}) {
  if (typeof text !== 'string') return '';
  let 글 = team && 인물표[team] ? 자리채우기(text, team, lang) : text;
  const 넣을이름 = 이름글(이름, lang) || 이름없음[lang === 'en' ? 'en' : 'ko'];
  글 = 글.split(lang === 'en' ? '{name}' : '{이름}').join(넣을이름);
  return 글;
}

/**
 * 띄울 때 받은 학생 이름을 글 하나로. 이름은 글(한국어 학생증 이름) 하나이거나 { ko, en }(서울행 기록의 name과 nameEn)이다.
 * 영어 뜻에는 en이 있으면 en을, 없으면 ko를 쓴다. 없으면 빈 글.
 */
export function 이름글(이름, lang = 'ko') {
  const 고름 = v => (typeof v === 'string' && v.trim() ? v.trim() : '');
  if (이름 && typeof 이름 === 'object') return lang === 'en' ? 고름(이름.en) || 고름(이름.ko) : 고름(이름.ko) || 고름(이름.en);
  return 고름(이름);
}

/** 얼굴 사진 주소(PULSE 번호마다 한 장, 3:4). 인물표는 이름과 번호만 갖고, 사진 파일은 이 조각 곁에 둔다. */
export const 얼굴주소 = pulse => new URL(`./얼굴/${pulse}.webp`, import.meta.url).href;
/** 기념 영상 틀 미리보기(팀마다 한 장). 틀 영상이 나오면 같은 이름으로 바꾼다. */
export const 틀주소 = team => new URL(`./틀/${team}.webp`, import.meta.url).href;

/**
 * 이름과 얼굴: 대본 원문의 자리 키(리더, 비주얼, 막내, 상대역, 다른팀리더)를 그 팀 판의 사람으로 바꾼다.
 * 돌려주는 것: { 자리, 이름, 영어, pulse, 얼굴, 색이름, 색 } 또는 null(자리 키가 아니거나 팀이 없음).
 */
export function 사람(team, 자리) {
  if (!인물표[team]) return null;
  const 줄 = 자리사람(team, 자리);
  return 줄 ? { ...줄, 얼굴: 얼굴주소(줄.pulse) } : null;
}
/** 그 팀 넷(리더, 비주얼, 막내, 상대역 차례). */
export const 팀넷 = team => (인물표[team] ? 멤버자리.map(자리 => 사람(team, 자리)) : []);

/**
 * 아직 보내지 못한 학습 기록 사건을 호스트에 넘긴다(계약 4 끝 줄). 적기가 사건을 기록의 보낼사건 칸에 함께 저장하므로,
 * 조각은 쓰기 뒤와 띄울 때 진도기록.mjs의 보낼사건읽기로 받은 사건을 옵션.사건보내기에 넘기고, 호스트가 true(또는 true로 끝나는 약속)를
 * 돌려주면 사건보냄(저장소, 사건들)으로 지운다. false나 실패면 남겨 두어 다음에 다시 나온다.
 */
export function 남은사건보내기(옵션) {
  if (typeof 옵션?.사건보내기 !== 'function' || typeof 옵션?.저장소?.읽기 !== 'function') return;
  let 사건들;
  try { 사건들 = 보낼사건읽기(옵션.저장소.읽기() ?? {}); } catch { return; }
  if (!Array.isArray(사건들) || !사건들.length) return;
  const 지우기 = 됨 => { if (됨 === true) 사건보냄(옵션.저장소, 사건들); };
  try {
    const 답 = 옵션.사건보내기(사건들.map(e => ({ ...e })));
    if (답 && typeof 답.then === 'function') 답.then(지우기, () => {});
    else 지우기(답);
  } catch { /* 보내지 못한 사건은 보낼사건에 남아 다음에 다시 나온다. */ }
}
/** 적기 결과 뒤에 부른다. 되었으면 남은 사건을 보낸다. */
export const 사건넘기기 = (옵션, r) => { if (r?.ok) 남은사건보내기(옵션); };

let 칸수 = 0;
/** 조각을 하나 띄울 때마다 받는 이름표. 한 문서에 같은 조각이 둘 떠도 뜻 요소의 id가 겹치지 않게 그림 함수에 넘긴다. */
export const 새칸 = () => `${++칸수}-`;

/** 받침이 있으면 「으로」, 없거나 ㄹ 받침이면 「로」. */
export function 로(말) {
  const 끝 = String(말).trim().slice(-1);
  const 코드 = 끝.charCodeAt(0) - 0xac00;
  if (코드 < 0 || 코드 > 11171) return '로';
  const 받침 = 코드 % 28;
  return 받침 === 0 || 받침 === 8 ? '로' : '으로';
}

/**
 * 조각을 자리에 붙이는 공통 손. 보기(상태) → HTML, 누름(상태, act, arg) → 새 상태를 받아 자리에 그린다.
 * 실제 DOM이든 시험용 가짜 자리든 innerHTML과 addEventListener('click')만 쓴다.
 */
export function 붙이기(자리, { 처음, 그림, 누름, 뒤 }) {
  if (!자리 || typeof 자리 !== 'object') throw new TypeError('조각을 붙일 자리(HTML 요소)가 있어야 한다');
  let 상태 = 처음();
  const 그리기 = () => { 자리.innerHTML = 그림(상태); if (typeof 뒤 === 'function') 뒤(자리, 상태); return 자리.innerHTML; };
  const 누르기 = (act, arg) => {
    const 새 = 누름(상태, act, arg ?? null);
    if (새 !== undefined) 상태 = 새;
    return 그리기();
  };
  const 받기 = e => {
    const 단추 = e?.target?.closest?.('[data-act]');
    if (!단추 || (자리.contains && !자리.contains(단추))) return;
    if (단추.disabled || 단추.getAttribute?.('aria-disabled') === 'true') return;
    누르기(단추.dataset.act, 단추.dataset.arg ?? null);
  };
  자리.addEventListener('click', 받기);
  그리기();
  return {
    그리기,
    누르기,
    다시읽기() { 상태 = 처음(상태); return 그리기(); },
    get 상태() { return 상태; },
    떼기() { 자리.removeEventListener?.('click', 받기); 자리.innerHTML = ''; },
  };
}

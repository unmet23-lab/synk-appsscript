// 멤버 색 고르기 조각(설계 3-1 표, 3-5, 4절 memberColor 칸, 계약 7의 {조각:'멤버색', id:'s1e05-color', 문:'아이돌'}).
// 아이돌 문(door가 idol)에만 보이고, 배우 문에는 아무것도 그리지 않는다. 고를 수 있는 색은 인물표.mjs의 고를멤버색(team)이고(그 팀 넷의 색과 겹치지 않는다),
// 고른 색은 진도기록.mjs의 적기(저장소, 멤버색고르기, 색)로만 적는다. 되돌릴 수 없는 고르기라 색을 누른 뒤 「정하기」를 한 번 더 눌러야 적는다.
// 한 번 적힌 뒤에는 모든 단추가 막히고 적힌 색만 보인다.
//
//   멤버색띄우기(자리, { 저장소, 사건보내기?, 끝? })

import { 고를멤버색 } from '../인물표.mjs';
import { 적기, 멤버색고르기, 진도칸읽기 } from '../진도기록.mjs';
import { 사건넘기기, 남은사건보내기, 막기, 로, 붙이기 } from './공통.mjs';

export const 멤버색글 = Object.freeze({
  머리: '멤버 색',
  고르기: '내 멤버 색을 골라요',
  도움: '한 번 고르면 바꿀 수 없어요. 축제 날 객석 응원봉이 이 색으로 켜져요.',
  고른뒤: '내 멤버 색',
  고른뒤도움: '이 색으로 정했어요. 바꿀 수 없어요.',
  정하기: c => `${c}${로(c)} 정하기`,
  먼저: '색을 먼저 골라요',
});

/** 보기(시험이 읽는다): 배우 문이거나 팀이 없으면 null. */
export function 멤버색보기(기록) {
  const s = 진도칸읽기(기록);
  if (s.door !== 'idol' || !s.team) return null;
  const 색들 = 고를멤버색(s.team).map(c => ({ ...c }));
  return { team: s.team, 색들, 고른색: s.memberColor ? 색들.find(c => c.id === s.memberColor) ?? null : null };
}

export function 멤버색그림(보기, { 고른 = null, 글 = null } = {}) {
  if (!보기) return '';
  const 정함 = 보기.고른색;
  const 누름색 = 정함?.id ?? 고른;
  const 단추 = 보기.색들.map(c => `<button type="button" class="wg-swatch" data-act="색" data-arg="${막기(c.id)}" aria-pressed="${누름색 === c.id ? 'true' : 'false'}"${정함 ? ' disabled' : ''} style="--sw:${막기(c.색)}"><span class="wg-chip" aria-hidden="true"></span><b>${막기(c.이름)}</b></button>`).join('');
  const 고른것 = 보기.색들.find(c => c.id === 고른);
  const 아래 = 정함
    ? ''
    : `<div class="wg-foot"><button type="button" class="wg-primary" data-act="정하기"${고른것 ? '' : ' disabled'}>${막기(고른것 ? 멤버색글.정하기(고른것.이름) : 멤버색글.먼저)}</button>${글 ? `<p class="wg-error" role="status">${막기(글)}</p>` : ''}</div>`;
  return `<section class="wg wg-dark wg-color" data-frag="멤버색" data-state="${정함 ? '정함' : '고르는중'}">`
    + `<header class="wg-color-head"><small>${멤버색글.머리}</small><h3>${정함 ? `${멤버색글.고른뒤} ${막기(정함.이름)}` : 멤버색글.고르기}</h3><p>${정함 ? 멤버색글.고른뒤도움 : 멤버색글.도움}</p></header>`
    + `<div class="wg-swatches">${단추}</div>${아래}</section>`;
}

export function 멤버색누름(상태, act, arg, 옵션 = {}) {
  const 보기 = 멤버색보기(옵션.저장소.읽기() ?? {});
  if (!보기 || 보기.고른색) return 상태; // 배우 문이거나 이미 정했으면 아무것도 바꾸지 않는다.
  if (act === '색') return 보기.색들.some(c => c.id === arg) ? { ...상태, 고른: arg, 글: null } : 상태;
  if (act === '정하기') {
    if (!상태.고른) return 상태;
    const r = 적기(옵션.저장소, 멤버색고르기, 상태.고른);
    if (!r.ok) return { ...상태, 글: r.글 };
    사건넘기기(옵션, r);
    옵션.끝?.(상태.고른);
    return { ...상태, 글: null };
  }
  return 상태;
}

export function 멤버색띄우기(자리, 옵션 = {}) {
  const { 저장소 } = 옵션;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('멤버 색 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  남은사건보내기(옵션); // 화면이 닫힌 사이 남은 사건이 있으면 띄울 때 먼저 보낸다.
  return 붙이기(자리, {
    처음: () => ({ 고른: null, 글: null }),
    그림: 상태 => 멤버색그림(멤버색보기(저장소.읽기() ?? {}), 상태),
    누름: (상태, act, arg) => 멤버색누름(상태, act, arg, 옵션),
  });
}

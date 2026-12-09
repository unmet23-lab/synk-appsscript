// 2화 지원서 조각(설계 3-2, 7절 「팀과 부르는 말」, 계약 7의 {조각:'지원서', id:'s1e02-apply'}).
// 부르는 말 칸(서울행 부스와 같은 꼴, 처음 값은 서울행 기록의 call)과 팀 칸(팀마다 카드 한 장). 팀 칸이 잠긴 때, 열린 때, 닫힌 때는
// 팀정하기.mjs의 팀칸상태가 정하고, 부르는 말을 바꿀 때 고른 팀을 어떻게 할지는 부르는말바꾸기가 정한다. 낼 수 있는지도 팀정하기가 정한다.
// 내기는 진도기록.mjs의 적기(저장소, 지원서내기, …)로만 적고, 처음 낼 때(결과의 처음:true)만 옵션.계측('world_apply_submit')을 부른다.
// 이미 낸 기록으로 다시 열면 고르기 없이 낸 값만 보인다(어느 누름도 값을 바꾸지 않는다).
//
//   지원서띄우기(자리, { 저장소, 계측?, 끝?, 사건보내기? })

import { 인물표, 팀값 } from '../인물표.mjs';
import { 팀정하기, 팀칸상태, 부르는말바꾸기, 부르는말 } from '../팀정하기.mjs';
import { 적기, 지원서내기, 진도칸읽기 } from '../진도기록.mjs';
import { 사건넘기기, 남은사건보내기, 막기, 문고르기, 팀넷, 틀주소, 붙이기 } from './공통.mjs';

export const 지원서글 = Object.freeze({
  머리위: '학교 방송국 가을 축제 특별 기획',
  제목: '학교 축제 신인 공개 오디션',
  종이: '지원서',
  부르는말: '부르는 말',
  부르는말도움: '선배를 부를 때 쓰는 말이에요. 팀도 이 말을 따라요.',
  부르는말이어옴: '서울행에서 서하를 부른 말이 먼저 들어 있어요. 내기 전에는 고칠 수 있어요.',
  팀: '팀',
  닫힘: '부르는 말을 먼저 골라요',
  잠김: '팀은 서하를 부른 말로 정했어요. 부르는 말을 고치면 팀도 따라 바뀌어요.',
  열림: '함께할 팀을 하나 골라요.',
  들어갈방: '들어갈 방',
  기념영상: '기념 영상',
  고름: '고른 팀',
  정해짐: '정해진 팀',
  내기: '지원서 내기',
  낸제목: '지원서를 냈어요',
  낸도움: '낸 지원서는 고칠 수 없어요.',
});
/** 부르는 말 칸의 풀이는 서울행 부스와 같다(설계 7절). */
const 풀이 = Object.freeze({ 누나: '남자가', 언니: '여자가', 선배: '누구나' });

/** 팀 카드에 들어갈 방 이름(아이돌 문은 팀 방, 배우 문은 출연진 방). */
export const 들어갈방 = (team, door) => (door === 'actor' ? '「안녕, 서울」 출연진 방' : `${인물표[team].이름} 팀 방`);

function 처음상태(저장소) {
  const 기록 = 저장소.읽기() ?? {};
  const s = 진도칸읽기(기록);
  const call = 부르는말.includes(기록.call) ? 기록.call : '';
  return {
    call, picked: null, 이어옴: !!call, door: 문고르기(기록), 글: null,
    낸값: s.team ? { call: 부르는말.includes(기록.call) ? 기록.call : null, team: s.team, addr: s.addr } : null,
  };
}

/** 지금 상태의 보기(시험이 읽는다): 팀 칸 상태, 낼 수 있는지, 카드마다 고를 수 있는지. */
export function 지원서보기(상태) {
  if (상태.낸값) return { 낸: true, 값: { ...상태.낸값 } };
  const 칸 = 팀칸상태(상태.call);
  const 정함 = 팀정하기({ call: 상태.call, picked: 칸.칸 === '열림' ? 상태.picked : null });
  const 카드 = 팀값.map(team => ({
    team,
    고를수있음: 칸.칸 === '열림',
    눌림: 칸.칸 === '잠김' ? 칸.team === team : 칸.칸 === '열림' && 상태.picked === team,
  }));
  return { 낸: false, call: 상태.call, 칸: 칸.칸, 카드, 낼수있음: 정함.ok };
}

function 카드그림(team, { door, 눌림, 고를수있음, 표 }) {
  const 줄 = 인물표[team];
  const 넷 = 팀넷(team);
  const 얼굴 = 넷.map(p => `<span class="wg-face"><img src="${막기(p.얼굴)}" alt="${막기(p.이름)}" width="60" height="80" loading="lazy"><small>${막기(p.이름)}</small></span>`).join('');
  const 막음 = 고를수있음 ? '' : ' disabled';
  return `<button type="button" class="wg-card" data-act="팀" data-arg="${team}" aria-pressed="${눌림 ? 'true' : 'false'}"${막음}>`
    + `<span class="wg-card-top"><b>${막기(줄.이름)}</b>${표 ? `<small>${막기(표)}</small>` : ''}</span>`
    + `<span class="wg-faces">${얼굴}</span>`
    + `<span class="wg-card-room"><small>${지원서글.들어갈방}</small>${막기(들어갈방(team, door))}</span>`
    + `<span class="wg-card-room"><small>${지원서글.기념영상}</small>${막기(줄.틀.이름)}</span>`
    + `<span class="wg-frame"><img src="${막기(틀주소(team))}" alt="${지원서글.기념영상} ${막기(줄.틀.이름)}" width="320" height="180" loading="lazy"></span>`
    + '</button>';
}

function 머리() {
  return `<header class="wg-apply-head"><small>${지원서글.머리위}</small><h2>${지원서글.제목}</h2><p>${지원서글.종이}</p></header>`;
}

export function 지원서그림(상태) {
  const 보기 = 지원서보기(상태);
  if (보기.낸) {
    const { call, team } = 보기.값;
    return `<section class="wg wg-paper wg-apply" data-frag="지원서" data-state="낸">${머리()}`
      + `<div class="wg-done"><h3>${지원서글.낸제목}</h3><p class="wg-help">${지원서글.낸도움}</p>`
      + `<dl class="wg-sum"><div><dt>${지원서글.부르는말}</dt><dd>${막기(call ?? '')}</dd></div><div><dt>${지원서글.팀}</dt><dd>${막기(인물표[team].이름)}</dd></div></dl></div>`
      + `<div class="wg-cards wg-cards-one">${카드그림(team, { door: 상태.door, 눌림: true, 고를수있음: false })}</div>`
      + '</section>';
  }
  const 말단추 = 부르는말.map(k => `<button type="button" class="wg-opt" data-act="부르는말" data-arg="${k}" aria-pressed="${상태.call === k ? 'true' : 'false'}">${k}<small>${풀이[k]}</small></button>`).join('');
  const 도움 = { 닫힘: 지원서글.닫힘, 잠김: 지원서글.잠김, 열림: 지원서글.열림 }[보기.칸];
  const 카드 = 보기.카드.map(c => 카드그림(c.team, {
    door: 상태.door, 눌림: c.눌림, 고를수있음: c.고를수있음,
    표: c.눌림 ? (보기.칸 === '잠김' ? 지원서글.정해짐 : 지원서글.고름) : '',
  })).join('');
  return `<section class="wg wg-paper wg-apply" data-frag="지원서" data-state="${보기.칸}">${머리()}`
    + `<div class="wg-field"><h3>${지원서글.부르는말}</h3><p class="wg-help">${상태.이어옴 ? 지원서글.부르는말이어옴 : 지원서글.부르는말도움}</p><div class="wg-seg">${말단추}</div></div>`
    + `<div class="wg-field wg-teams" data-state="${보기.칸}"><h3>${지원서글.팀}</h3><p class="wg-help" data-note="${보기.칸}">${도움}</p><div class="wg-cards">${카드}</div></div>`
    + `<div class="wg-foot"><button type="button" class="wg-primary" data-act="내기"${보기.낼수있음 ? '' : ' disabled'}>${지원서글.내기}</button>`
    + (상태.글 ? `<p class="wg-error" role="status">${막기(상태.글)}</p>` : '')
    + '</div></section>';
}

/** 누름 하나를 받아 새 상태를 낸다. 값을 적는 일은 「내기」 하나뿐이고 그것은 옵션의 저장소로 한다. */
export function 지원서누름(상태, act, arg, 옵션 = {}) {
  if (상태.낸값) return 상태; // 낸 뒤에는 어떤 누름도 값을 바꾸지 않는다.
  if (act === '부르는말') {
    if (!부르는말.includes(arg)) return 상태;
    return { ...상태, call: arg, picked: 부르는말바꾸기(상태.call, arg, 상태.picked), 글: null };
  }
  if (act === '팀') {
    if (팀칸상태(상태.call).칸 !== '열림' || !팀값.includes(arg)) return 상태;
    return { ...상태, picked: arg, 글: null };
  }
  if (act === '내기') {
    const picked = 팀칸상태(상태.call).칸 === '열림' ? 상태.picked : null;
    if (!팀정하기({ call: 상태.call, picked }).ok) return 상태; // 낼 수 없는 네 줄: 아무것도 적지 않고 계측도 보내지 않는다.
    const r = 적기(옵션.저장소, 지원서내기, { call: 상태.call, picked });
    if (!r.ok) return { ...상태, 글: r.글 };
    사건넘기기(옵션, r);
    if (r.처음) 옵션.계측?.('world_apply_submit');
    옵션.끝?.(r.값);
    return { ...상태, 낸값: { ...r.값 }, 글: null };
  }
  return 상태;
}

export function 지원서띄우기(자리, 옵션 = {}) {
  const { 저장소 } = 옵션;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('지원서 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  남은사건보내기(옵션); // 화면이 닫힌 사이 남은 사건이 있으면 띄울 때 먼저 보낸다.
  // 고르던 말과 팀은 조각이 들고, 문과 낸 값은 그릴 때와 누를 때마다 저장소에서 다시 읽는다(다른 탭에서 먼저 냈으면 낸 화면으로 바뀐다).
  const 최신 = 상태 => { const 지금 = 처음상태(저장소); return { ...상태, door: 지금.door, 낸값: 지금.낸값 ?? 상태.낸값 }; };
  return 붙이기(자리, {
    처음: () => 처음상태(저장소),
    그림: 상태 => 지원서그림(최신(상태)),
    누름: (상태, act, arg) => 지원서누름(최신(상태), act, arg, 옵션),
  });
}

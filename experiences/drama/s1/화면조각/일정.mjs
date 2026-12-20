// 「내 길」 일정 이름 조각과 8화 뒤 조각(설계 3-7 「내 길」, 3-1 표의 8화 뒤, 7절 「8화 뒤」, 계약 7의 {조각:'8화뒤', id:'s1e08-after'}).
// 이름은 진도기록.mjs의 내길이름이 정한다(합격 전 「내 길」, 5화 합격 뒤 아이돌 문 「그룹 활동 일정」, 배우 문 「촬영 일정」, ⑦ 합격 뒤 「내 일정」).
// 8화 뒤는 진도기록.mjs의 팔화뒤보상이 정한다. 아이돌 문은 객석 응원봉이 memberColor로 켜지고, 배우 문은 엔딩 크레딧 맨 위에 학생증 이름이 오른다.
// 이름은 그림에 굽지 않고 글자로 얹는다. ⑦ 합격 전에는 8화 뒤 조각이 아무것도 그리지 않는다.
//
//   내길띄우기(자리, { 저장소, 큰날? })        큰날: [{ 이름, 때글? }] 「내 길」에 꽂을 큰 날(호스트가 넘긴다. 없으면 이름만)
//   팔화뒤띄우기(자리, { 저장소, 이름, 언어? })   언어는 'ko'(기본) | 'en' | 'mn'. 돌려주는 것에 언어바꾸기(언어)가 더 있다.
//     크레딧의 이름과 자리 이름은 이야기 속 화면이라 한국어 그대로 두고, 다른 언어에서는 자리 이름 옆에 뜻을 작게 붙인다.

import { 내길이름, 팔화뒤보상, 진도칸읽기 } from '../진도기록.mjs';
import { 막기, 로, 팀넷, 이름글, 붙이기 } from './공통.mjs';

export const 일정글 = Object.freeze({
  응원봉: c => `객석 응원봉이 ${c}${로(c)} 켜졌어요`,
  응원봉도움: '내가 고른 멤버 색이에요.',
  작품: '「안녕, 서울」',
  주연: '주연',
  출연: '출연',
  조연출: '조연출',
  제작: '제작',
  제작곳: '학교 방송국',
  조연출이름: '하린',
});

/** 다른 화면 언어의 8화 뒤 글. 색 이름은 5화에서 고를 때 보인 이름과 같다(experiences/drama/pilot/_src/text-ep05.mjs, content-ep05-mn.mjs). */
export const 일정글들 = Object.freeze({
  en: Object.freeze({
    색: Object.freeze({ coral: 'coral', lemon: 'lemon', lime: 'lime' }),
    응원봉: c => `The light sticks in the audience glow ${c}`,
    응원봉도움: 'It\'s the member color you chose.',
    주연: 'Lead', 출연: 'Cast', 조연출: 'Assistant director', 제작: 'Produced by',
  }),
  mn: Object.freeze({
    색: Object.freeze({ coral: 'шүрэн', lemon: 'нимбэг', lime: 'лайм' }),
    응원봉: c => `Үзэгчдийн гэрэлт саваа ${c} өнгөөр асаалаа`,
    응원봉도움: 'Таны сонгосон гишүүний өнгө.',
    주연: 'Гол дүр', 출연: 'Жүжигчид', 조연출: 'Туслах найруулагч', 제작: 'Бүтээсэн',
  }),
});
const 딴글 = 언어 => (Object.hasOwn(일정글들, 언어 ?? '') ? 일정글들[언어] : null);

/** 서울행 「내 팬」의 불 꺼진 객석을 자른 사진과, 그 사진의 응원봉 자리에서 번지는 빛의 가림판(빛)과 흰 심. 빛은 고른 멤버 색으로 비춘다. */
const 객석주소 = 이름 => new URL(`./객석/${이름}.webp`, import.meta.url).href;

export function 내길그림(기록, { 큰날 = [] } = {}) {
  const 이름 = 내길이름(기록);
  const 날 = Array.isArray(큰날) && 큰날.length
    ? `<ol class="wg-days">${큰날.map(d => `<li><b>${막기(d?.이름 ?? '')}</b>${d?.때글 ? `<small>${막기(d.때글)}</small>` : ''}</li>`).join('')}</ol>`
    : '';
  return `<section class="wg wg-paper wg-road" data-frag="내길"><h3>${막기(이름)}</h3>${날}</section>`;
}

/** 8화 뒤 보기(시험이 읽는다): null이면 아직 열리지 않았다. */
export function 팔화뒤보기(기록, { 이름 = null } = {}) {
  const 보상 = 팔화뒤보상(기록);
  if (!보상) return null;
  if (보상.종류 === '응원봉') return { 종류: '응원봉', 색: 보상.색 };
  const team = 진도칸읽기(기록).team;
  const 넷 = team ? 팀넷(team) : [];
  const 차례 = ['상대역', '리더', '비주얼', '막내'];
  const 출연 = 차례.map(자리 => 넷.find(p => p.자리 === 자리)?.이름).filter(Boolean);
  const 내이름 = 이름글(이름, 'ko');
  return { 종류: '크레딧', 맨위: 내이름, 출연 };
}

export function 팔화뒤그림(보기, 언어 = 'ko') {
  if (!보기) return '';
  const 딴 = 딴글(언어), 자리글 = 이름 => `${일정글[이름]}${딴 ? ` <span lang="${언어}">${막기(딴[이름])}</span>` : ''}`;
  if (보기.종류 === '응원봉') {
    return `<section class="wg wg-dark wg-after" data-frag="8화뒤" data-kind="응원봉" data-color="${막기(보기.색.id)}" style="--mc:${막기(보기.색.색)}">`
      + `<figure class="wg-seats" aria-hidden="true"><img src="${막기(객석주소('객석'))}" alt="" width="906" height="620">`
      + `<span class="wg-lit" style="-webkit-mask-image:url('${막기(객석주소('빛'))}');mask-image:url('${막기(객석주소('빛'))}')"></span>`
      + `<img class="wg-lit-core" src="${막기(객석주소('심'))}" alt="" width="906" height="620"></figure>`
      + `<p class="wg-after-line"><b>${막기(딴 ? 딴.응원봉(딴.색[보기.색.id]) : 일정글.응원봉(보기.색.이름))}</b><small>${막기((딴 ?? 일정글).응원봉도움)}</small></p></section>`;
  }
  const 출연 = 보기.출연.map(n => `<span>${막기(n)}</span>`).join('');
  return `<section class="wg wg-dark wg-after" data-frag="8화뒤" data-kind="크레딧">`
    + `<div class="wg-credits"><p class="wg-credit-top"><small>${자리글('주연')}</small><b>${막기(보기.맨위)}</b></p>`
    + `<dl class="wg-credit-rest"><div><dt>${자리글('출연')}</dt><dd>${출연}</dd></div>`
    + `<div><dt>${자리글('조연출')}</dt><dd><span>${일정글.조연출이름}</span></dd></div>`
    + `<div><dt>${자리글('제작')}</dt><dd><span>${일정글.제작곳}</span></dd></div></dl>`
    + `<p class="wg-credit-title">${일정글.작품}</p></div></section>`;
}

export function 내길띄우기(자리, 옵션 = {}) {
  const { 저장소, 큰날 = [] } = 옵션;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('내 길 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  return 붙이기(자리, { 처음: () => ({}), 그림: () => 내길그림(저장소.읽기() ?? {}, { 큰날 }), 누름: 상태 => 상태 });
}

export function 팔화뒤띄우기(자리, 옵션 = {}) {
  const { 저장소, 이름 = null, 언어 = 'ko' } = 옵션;
  let 지금언어 = 언어;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('8화 뒤 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  const 조각 = 붙이기(자리, { 처음: () => ({}), 그림: () => 팔화뒤그림(팔화뒤보기(저장소.읽기() ?? {}, { 이름 }), 지금언어), 누름: 상태 => 상태 });
  return Object.assign(조각, { 언어바꾸기(새언어) { 지금언어 = 새언어; return 조각.그리기(); } });
}

// 2화 지원서 조각(설계 3-2, 7절 「팀과 부르는 말」, 계약 7의 {조각:'지원서', id:'s1e02-apply'}).
// 부르는 말 칸(서울행 부스와 같은 꼴, 처음 값은 서울행 기록의 call)과 팀 칸(팀마다 카드 한 장). 팀 칸이 잠긴 때, 열린 때, 닫힌 때는
// 팀정하기.mjs의 팀칸상태가 정하고, 부르는 말을 바꿀 때 고른 팀을 어떻게 할지는 부르는말바꾸기가 정한다. 낼 수 있는지도 팀정하기가 정한다.
// 내는 길은 둘이다.
// · 보내기를 받은 재생 화면(장 261215-LIFE-seoul-drama-ep2-play 「지원서」): 누르면 그것만 부르고 답을 기다린다. 적고 세는 일은 부모 창이 한다.
//     보내기({ call, picked }) → { result, application?: { call, team, addr }, reason?: 거절 까닭 이름 }
//     account 낸 화면, device 낸 화면에 이 기기에 저장했다는 한 줄, choose 기다리던 모양 그대로 멈춤(부모 창이 고르기 창을 띄웠다),
//     failed 그 자리에 머물며 까닭과 「다시 저장하기」. 던짐과 모르는 답도 failed와 같다. 답이 오기 전에는 「냈어요」라고 말하지 않는다.
// · 보내기가 없는 시험 쪽: 진도기록.mjs의 적기(저장소, 지원서내기, …)로 바로 적고, 처음 낼 때(결과의 처음:true)만 옵션.계측('world_apply_submit')을 부른다.
// 이미 낸 기록으로 다시 열면 고르기 없이 낸 값만 보인다(어느 누름도 값을 바꾸지 않는다). 낸 화면의 「다음으로」는 옵션.다음으로가 있을 때만 둔다.
//
//   지원서띄우기(자리, { 저장소, 언어?, 보내기?, 다음으로?, 계측?, 끝?, 사건보내기? })
//   돌려주는 것은 공통.mjs의 붙이기와 같고 언어바꾸기('ko' | 'en' | 'mn')가 더 있다(고른 값과 초점을 지키고 다시 그린다).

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
  부르는말이어옴: '정문에서 서하를 부른 말이 먼저 들어 있어요. 내기 전에는 고칠 수 있어요.',
  팀: '팀',
  닫힘: '부르는 말을 먼저 골라요.',
  잠김: '팀은 서하를 부른 말로 정했어요. 부르는 말을 고치면 팀도 따라 바뀌어요.',
  열림: '함께할 팀을 하나 골라요.',
  들어갈방: '들어갈 방',
  팀방: '{팀} 팀 방',
  출연진방: '「안녕, 서울」 출연진 방',
  기념영상: '기념 영상',
  고름: '고른 팀',
  정해짐: '정해진 팀',
  내기: '지원서 내기',
  저장중: '저장하고 있어요',
  실패: '아직 저장하지 못했어요.',
  다시: '다시 저장하기',
  낸제목: '지원서를 냈어요',
  낸도움: '낸 지원서는 고칠 수 없어요.',
  이기기: '이 기기에 저장했어요. 연결되면 계정에 저장돼요.',
  다음: '다음으로',
});
/** 화면 언어마다의 글. 공고 두 줄은 2화 대본과 2화 강의의 몽골어(experiences/drama/pilot/content-ep02-mn.mjs)와, 부르는 말 풀이는 서울행 부스와 같은 글이다. */
export const 지원서글들 = Object.freeze({
  ko: 지원서글,
  en: Object.freeze({
    머리위: 'A special project of the school broadcasting station for the fall festival',
    제목: 'School Festival Open Rookie Audition',
    종이: 'Application',
    부르는말: 'What you call Seoha',
    부르는말도움: 'The word you use for an older student. Your team follows this word, too.',
    부르는말이어옴: 'The word you chose for Seoha at the main gate is already filled in. You can change it until you submit.',
    팀: 'Team',
    닫힘: 'First, choose what you call Seoha.',
    잠김: 'Your team is set by what you call Seoha. Change the word and your team changes with it.',
    열림: 'Choose one team to join.',
    들어갈방: 'Room you’ll join',
    팀방: '{팀} team room',
    출연진방: '“Hello, Seoul” cast room',
    기념영상: 'Keepsake video',
    고름: 'Your pick',
    정해짐: 'Your team',
    내기: 'Submit application',
    저장중: 'Saving',
    실패: 'Not saved yet.',
    다시: 'Save again',
    낸제목: 'Application submitted',
    낸도움: 'You can’t change it after submitting.',
    이기기: 'Saved on this device. It will be saved to your account when you’re back online.',
    다음: 'Next',
  }),
  mn: Object.freeze({
    머리위: 'Сургуулийн радио, телевизийн намрын фестивальд зориулсан тусгай төсөл',
    제목: 'Сургуулийн фестивалийн шинэ авьяастны нээлттэй шалгаруулалт',
    종이: 'Өргөдөл',
    부르는말: 'Сөхад хандах үг', // 「부르는 말」의 몽골어는 서울행 부스의 낱말(хандах үг)과 같다
    부르는말도움: 'Ахлах курсийн оюутанд хандах үг. Хамтлаг ч энэ үгээс хамаарна.',
    부르는말이어옴: 'Гол хаалган дээр таны Сөхаг дуудсан үг энд аль хэдийн сонгогдсон байна. Илгээхээс өмнө өөрчилж болно.',
    팀: 'Хамтлаг',
    닫힘: 'Эхлээд Сөхад хандах үгээ сонгоорой.',
    잠김: 'Таны хамтлаг Сөхад хандах үгээс хамаарна. Үгээ өөрчилбөл хамтлаг ч дагаад өөрчлөгдөнө.',
    열림: 'Нэгдэх хамтлагаа сонгоорой.',
    들어갈방: 'Орох өрөө',
    팀방: '{팀} хамтлагийн өрөө',
    출연진방: '«Сайн уу, Сөүл»-ийн жүжигчдийн өрөө',
    기념영상: 'Дурсгалын видео',
    고름: 'Сонгосон хамтлаг',
    정해짐: 'Таны хамтлаг',
    내기: 'Өргөдөл илгээх',
    저장중: 'Хадгалж байна',
    실패: 'Одоохондоо хадгалж чадаагүй байна.',
    다시: 'Дахин хадгалах',
    낸제목: 'Өргөдөл илгээгдлээ',
    낸도움: 'Илгээсэн өргөдлийг өөрчлөх боломжгүй.',
    이기기: 'Энэ төхөөрөмжид хадгаллаа. Дахин холбогдоход бүртгэлд хадгална.',
    다음: 'Дараах',
  }),
});
/** 저장하지 못한 까닭. 진도 기록 모듈이 한국어로만 내는 거절을 까닭 이름으로 받아 화면 언어로 말한다. 모르는 이름은 그밖이다. */
export const 지원서까닭글 = Object.freeze({
  '1화안마침': Object.freeze({ ko: '1화를 마친 뒤에 낼 수 있어요.', en: 'You can submit it after you finish Episode 1.', mn: '1-р ангийг дуусгасны дараа илгээх боломжтой.' }),
  지원서없음: Object.freeze({ ko: '저장된 지원서를 찾지 못했어요. 다시 저장해 주세요.', en: 'We couldn’t find your saved application. Please save again.', mn: 'Хадгалсан өргөдөл олдсонгүй. Дахин хадгална уу.' }),
  낼수없음: Object.freeze({ ko: '부르는 말을 고르고, 「선배」면 팀도 골라야 낼 수 있어요.', en: 'Choose what you call Seoha. If it’s 선배, choose a team, too.', mn: 'Сөхад хандах үгээ сонгоорой. Хамтлаг сонгох боломжтой бол хамтлагаа ч бас сонгоорой.' }),
  저장충돌: Object.freeze({ ko: '다른 곳에서 같은 기록을 먼저 고쳤어요. 다시 저장해 주세요.', en: 'The same record was changed somewhere else first. Please save again.', mn: 'Энэ мэдээллийг өөр газраас түрүүлж өөрчилсөн байна. Дахин хадгална уу.' }),
  그밖: Object.freeze({ ko: '잠시 뒤에 다시 저장해 주세요.', en: 'Please save it again in a moment.', mn: 'Түр хүлээгээд дахин хадгална уу.' }),
});
/** 부르는 말 칸의 풀이는 서울행 부스와 같다(설계 7절). */
const 풀이 = Object.freeze({
  ko: Object.freeze({ 누나: '남자가', 언니: '여자가', 선배: '누구나' }),
  en: Object.freeze({ 누나: 'if you’re a man', 언니: 'if you’re a woman', 선배: 'anyone' }),
  mn: Object.freeze({ 누나: 'эрэгтэй бол', 언니: 'эмэгтэй бол', 선배: 'хэн ч' }),
});
const 아는언어 = 언어 => Object.hasOwn(지원서글들, 언어 ?? '');

// 팀과 멤버의 이름은 인물표에서 받는다. 인물표에는 한국어와 영어 이름만 있어, 몽골어 화면에 쓸 멤버 이름만 여기에 둔다(팀 이름은 영어 그대로다).
// 2화 강의(pilot/content-ep02-mn.mjs)와 이미 게시한 몽골어 글(docs/마케팅의 LAB_리벳 편과 LAB_녹틴 편)의 표기다. 강의와 같은지는 tests/world-group-fragments.test.mjs가 본다.
const 멤버몽골어 = Object.freeze({
  카린: 'Карин', 루이: 'Руи', 레아: 'Реа', 윤슬: 'Юнсүл',
  태혁: 'Тэхёг', 카일: 'Кайл', 도하: 'Доха', 제이든: 'Жэйдэн',
});
const 이름 = (줄, 언어) => (언어 === 'ko' ? 줄.이름 : 언어 === 'mn' && Object.hasOwn(멤버몽골어, 줄.이름) ? 멤버몽골어[줄.이름] : 줄.영어);
const 틀이름 = (team, 언어) => (언어 === 'mn' ? `${인물표[team].영어} хүрээ` : 이름(인물표[team].틀, 언어));
/** 팀 카드에 들어갈 방 이름(아이돌 문은 팀 방, 배우 문은 출연진 방). */
export const 들어갈방 = (team, door, 언어 = 'ko') => (door === 'actor' ? 지원서글들[언어].출연진방 : 지원서글들[언어].팀방.replace('{팀}', 이름(인물표[team], 언어)));
/** 다른 화면 언어의 글 속에 그대로 두는 한국어 낱말(누나, 언니, 선배)을 한국어로 표시한다(읽어 주는 소리와 글꼴이 맞게). */
const 한글표시 = (글, 언어) => (언어 === 'ko' ? 글 : 글.replace(/[가-힣]+/g, '<span lang="ko">$&</span>'));
/** 글이 줄 끝에서 읽기 어렵게 갈라지는 곳을 잇는다. 한국어는 「선배」와 그 꼬리, 「고칠 수 있어요」의 세 낱말이고, 몽골어는 붙임표와 그 뒤의 어미(«…»-ийн, 1-р)다. */
const 줄잇기 = (글, 언어) => (언어 === 'ko' ? 글.replace(/」(?=[가-힣])/g, '」\u2060').replace(/ 수 (?=[있없])/g, '\u00a0수\u00a0') : 글.replace(/-(?=[а-яёөү])/g, '-\u2060'));

/** 지금 상태에서 낼 고름. 팀은 「선배」일 때만 학생이 고른다. */
const 고름 = ({ call, picked }) => ({ call, picked: 팀칸상태(call).칸 === '열림' ? picked : null });
/** 낸 지원서의 값. 부르는 말은 낸 팀과 호칭에서 거꾸로 낸다(옛 판의 부스가 기록의 call만 바꿔도 낸 지원서는 그대로 보인다). */
function 낸것({ team, addr } = {}) {
  const call = 부르는말.find(말 => { const r = 팀정하기({ call: 말, picked: team }); return r.ok && r.team === team && r.addr === addr; });
  return call ? { call, team, addr } : null;
}

function 처음상태(저장소) {
  const 기록 = 저장소.읽기() ?? {};
  const call = 부르는말.includes(기록.call) ? 기록.call : '';
  return {
    call, picked: null, 이어옴: !!call, door: 문고르기(기록), 글: null,
    낸값: 낸것(진도칸읽기(기록)),
    보냄: null,   // '기다림' 답을 기다린다, '멈춤' 부모 창이 고르기 창을 띄웠다(같은 모양)
    저장: null,   // 낸 뒤의 'account' | 'device'
    실패: null,   // 지원서까닭글의 열쇠
  };
}

/** 지금 상태의 보기(시험이 읽는다): 팀 칸 상태, 낼 수 있는지, 카드마다 고를 수 있는지. */
export function 지원서보기(상태) {
  if (상태.낸값) return { 낸: true, 값: { ...상태.낸값 } };
  const 칸 = 팀칸상태(상태.call);
  const 열림 = 칸.칸 === '열림' && !상태.보냄;
  const 카드 = 팀값.map(team => ({
    team,
    고를수있음: 열림,
    눌림: 칸.칸 === '잠김' ? 칸.team === team : 칸.칸 === '열림' && 상태.picked === team,
  }));
  return { 낸: false, call: 상태.call, 칸: 칸.칸, 카드, 낼수있음: !상태.보냄 && 팀정하기(고름(상태)).ok };
}

function 카드그림(team, { door, 눌림, 고를수있음, 표, 언어 }) {
  const 글 = 지원서글들[언어];
  const 얼굴 = 팀넷(team).map(p => `<span class="wg-face"><img src="${막기(p.얼굴)}" alt="${막기(이름(p, 언어))}" width="60" height="80" loading="lazy"><small>${막기(이름(p, 언어))}</small></span>`).join('');
  const 막음 = 고를수있음 ? '' : ' disabled';
  return `<button type="button" class="wg-card" data-act="팀" data-arg="${team}" aria-pressed="${눌림 ? 'true' : 'false'}"${막음}>`
    + `<span class="wg-card-top"><b>${막기(이름(인물표[team], 언어))}</b>${표 ? `<small>${막기(표)}</small>` : ''}</span>`
    + `<span class="wg-faces">${얼굴}</span>`
    + `<span class="wg-card-room"><small>${글.들어갈방}</small>${막기(들어갈방(team, door, 언어))}</span>`
    + `<span class="wg-card-room"><small>${글.기념영상}</small>${막기(틀이름(team, 언어))}</span>`
    + `<span class="wg-frame"><img src="${막기(틀주소(team))}" alt="${글.기념영상} ${막기(틀이름(team, 언어))}" width="320" height="180" loading="lazy"></span>`
    + '</button>';
}

function 머리(글) {
  return `<header class="wg-apply-head"><small>${글.머리위}</small><h2>${글.제목}</h2><p>${글.종이}</p></header>`;
}

/** 맨 아래 단추 줄: 내기, 저장하고 있어요, 못 한 까닭과 다시 저장하기. 기다리는 단추는 초점이 남게 disabled 대신 aria-disabled로 잠근다. */
function 발그림(상태, 낼수있음, 언어) {
  const 글 = 지원서글들[언어];
  if (상태.보냄) return `<div class="wg-foot"><button type="button" class="wg-primary" data-act="내기" aria-disabled="true" aria-busy="true">${글.저장중}</button></div>`;
  const 까닭 = 상태.실패 ? `<p class="wg-error" role="alert"><b>${글.실패}</b> ${한글표시(지원서까닭글[상태.실패][언어], 언어)}</p>` : '';
  return `<div class="wg-foot">${까닭}<button type="button" class="wg-primary" data-act="내기"${낼수있음 ? '' : ' disabled'}>${상태.실패 ? 글.다시 : 글.내기}</button>`
    + (상태.글 ? `<p class="wg-error" role="status">${막기(상태.글)}</p>` : '')
    + '</div>';
}

/** 판: 언어, 보내기를 받은 판인지(단추 줄이 아래에 붙는다), 낸 화면에 「다음으로」를 두는지. */
export function 지원서그림(상태, { 언어 = 'ko', 보내는판 = false, 다음있음 = false } = {}) {
  const 글 = 지원서글들[언어];
  const 보기 = 지원서보기(상태);
  const 종이 = 칸 => `<section class="wg wg-paper wg-apply${보내는판 ? ' wg-send' : ''}" data-frag="지원서" data-state="${칸}" lang="${언어}">${머리(글)}`;
  if (보기.낸) {
    const { call, team } = 보기.값;
    return `${종이('낸')}<div class="wg-done"><h3 data-done tabindex="-1">${글.낸제목}</h3><p class="wg-help">${글.낸도움}</p>`
      + (상태.저장 === 'device' ? `<p class="wg-saved">${글.이기기}</p>` : '')
      + `<dl class="wg-sum"><div><dt>${글.부르는말}</dt><dd>${한글표시(막기(call), 언어)}</dd></div><div><dt>${글.팀}</dt><dd>${막기(이름(인물표[team], 언어))}</dd></div></dl></div>`
      + `<div class="wg-cards wg-cards-one">${카드그림(team, { door: 상태.door, 눌림: true, 고를수있음: false, 언어 })}</div>`
      + (다음있음 ? `<div class="wg-foot"><button type="button" class="wg-primary" data-act="다음">${글.다음}</button></div>` : '')
      + '</section>';
  }
  const 말단추 = 부르는말.map(k => `<button type="button" class="wg-opt" data-act="부르는말" data-arg="${k}" aria-pressed="${상태.call === k ? 'true' : 'false'}"${상태.보냄 ? ' disabled' : ''}>${한글표시(k, 언어)}<small>${풀이[언어][k]}</small></button>`).join('');
  const 도움 = { 닫힘: 글.닫힘, 잠김: 글.잠김, 열림: 글.열림 }[보기.칸];
  const 카드 = 보기.카드.map(c => 카드그림(c.team, {
    door: 상태.door, 눌림: c.눌림, 고를수있음: c.고를수있음, 언어,
    표: c.눌림 ? (보기.칸 === '잠김' ? 글.정해짐 : 글.고름) : '',
  })).join('');
  return 종이(보기.칸)
    + `<div class="wg-field"><h3>${글.부르는말}</h3><p class="wg-help">${상태.이어옴 ? 글.부르는말이어옴 : 글.부르는말도움}</p><div class="wg-seg">${말단추}</div></div>`
    + `<div class="wg-field wg-teams" data-state="${보기.칸}"><h3>${글.팀}</h3><p class="wg-help" data-note="${보기.칸}">${도움}</p><div class="wg-cards">${카드}</div></div>`
    + `${발그림(상태, 보기.낼수있음, 언어)}</section>`;
}

/** 누름 하나를 받아 새 상태를 낸다. 보내기가 있으면 「내기」는 기다림으로만 바꾼다(부르는 일은 그린 뒤 지원서띄우기가 한다). 없으면 옵션의 저장소에 바로 적는다. */
export function 지원서누름(상태, act, arg, 옵션 = {}) {
  if (상태.낸값 || 상태.보냄) return 상태; // 낸 뒤와 답을 기다리는 동안에는 어떤 누름도 값을 바꾸지 않는다.
  if (act === '부르는말') {
    if (!부르는말.includes(arg)) return 상태;
    return { ...상태, call: arg, picked: 부르는말바꾸기(상태.call, arg, 상태.picked), 글: null, 실패: null };
  }
  if (act === '팀') {
    if (팀칸상태(상태.call).칸 !== '열림' || !팀값.includes(arg)) return 상태;
    return { ...상태, picked: arg, 글: null, 실패: null };
  }
  if (act === '내기') {
    const { call, picked } = 고름(상태);
    if (!팀정하기({ call, picked }).ok) return 상태; // 낼 수 없는 네 줄: 아무것도 적지 않고 계측도 보내지 않는다.
    if (typeof 옵션.보내기 === 'function') return { ...상태, 보냄: '기다림', 글: null, 실패: null };
    const r = 적기(옵션.저장소, 지원서내기, { call, picked });
    if (!r.ok) return { ...상태, 글: r.글 };
    사건넘기기(옵션, r);
    if (r.처음) 옵션.계측?.('world_apply_submit');
    옵션.끝?.(r.값);
    return { ...상태, 낸값: { ...r.값 }, 글: null };
  }
  return 상태;
}

/** 보내기의 답을 상태에 넣는다. 던짐, 빈 답, 모르는 답은 모두 저장하지 못함이다(내지 않은 것을 냈다고 말하지 않게). */
function 답넣기(상태, 답) {
  if (답?.result === 'choose') return { ...상태, 보냄: '멈춤' };
  if (답?.result === 'account' || 답?.result === 'device') {
    const 고른것 = 고름(상태), { team, addr } = 팀정하기(고른것);
    return { ...상태, 보냄: null, 저장: 답.result, 낸값: 낸것(답.application ?? {}) ?? { call: 고른것.call, team, addr } };
  }
  return { ...상태, 보냄: null, 실패: Object.hasOwn(지원서까닭글, 답?.reason ?? '') ? 답.reason : '그밖' };
}

const 답받음 = Symbol('보내기의 답');
/** 답이 오자마자(밀리초 안) 들어온 누름은 앞 누름을 두 번 누른 것으로 본다. 「지원서 내기」 자리에 「다음으로」나 「다시 저장하기」가 서기 때문이다. */
const 두번누름 = 400;

export function 지원서띄우기(자리, 옵션 = {}) {
  const { 저장소, 보내기, 다음으로 } = 옵션;
  if (!저장소 || typeof 저장소.읽기 !== 'function') throw new TypeError('지원서 조각에는 저장소({ 읽기, 쓰기, 판 })가 있어야 한다');
  남은사건보내기(옵션); // 화면이 닫힌 사이 남은 사건이 있으면 띄울 때 먼저 보낸다.
  const 판 = { 언어: 아는언어(옵션.언어) ? 옵션.언어 : 'ko', 보내는판: typeof 보내기 === 'function', 다음있음: typeof 다음으로 === 'function' };
  let 떼임 = false, 넘어감 = false, 답온때 = -Infinity;
  let 할일 = null;    // 그린 뒤에 한 번 할 일(보내기나 다음으로를 부른다)
  let 보일곳 = null;  // 답이 와서 바뀐 자리('낸' | '실패')
  let 앞초점 = null;  // 다시 그리기 전에 초점이 있던 자리

  // 고르던 말과 팀은 조각이 든다. 저장소에 바로 적는 판은 문과 낸 값을 그릴 때와 누를 때마다 다시 읽는다(다른 탭에서 먼저 냈으면 낸 화면으로 바뀐다).
  // 보내는 판은 띄울 때만 읽고 그 뒤에는 답만 믿는다(답이 오기 전에 저장소가 먼저 바뀌어도 「냈어요」라고 말하지 않는다).
  const 최신 = 판.보내는판 ? 상태 => 상태 : 상태 => { const 지금 = 처음상태(저장소); return { ...상태, door: 지금.door, 낸값: 지금.낸값 ?? 상태.낸값 }; };

  const 물어보기 = async 고른것 => {
    let 답 = null;
    try { 답 = await 보내기(고른것); } catch { /* 던짐은 저장하지 못함이다 */ }
    if (!떼임) 바탕.누르기(답받음, 답);
  };
  const 넘어가기 = () => {
    const 못넘어감 = e => { 넘어감 = false; throw e; }; // 다시 누를 수 있게 두고 오류는 그대로 낸다
    let 답;
    try { 답 = 다음으로(); } catch (e) { 못넘어감(e); }
    if (typeof 답?.then === 'function') 답.then(null, 못넘어감);
  };

  // 다시 그리면 단추가 모두 새것이 된다. 초점이 조각 안에 있었으면 같은 단추로 돌려놓아 자판만 쓰는 학생이 그 자리에서 이어 간다.
  // 눌러도 단추에 초점을 주지 않는 브라우저(사파리)에서는 초점이 body나 조각이 놓인 자리에 남는다. 둘 다 아직 아무 데도 없는 것으로 본다.
  const 초점보기 = () => {
    const 지금 = 자리.ownerDocument?.activeElement ?? null;
    if (!지금 || 지금 === 자리 || 지금 === 자리.ownerDocument.body) return { 빔: true };
    return 자리.contains?.(지금) ? { act: 지금.dataset?.act, arg: 지금.dataset?.arg, 제목: 지금.dataset?.done !== undefined } : {};
  };
  const 초점돌리기 = () => {
    const 앞 = 앞초점 ?? {}, 어디 = 보일곳;
    앞초점 = null; 보일곳 = null;
    if (typeof 자리.querySelector !== 'function') return;
    const 제목 = 자리.querySelector('[data-done]');
    const 단추 = 앞.act ? [...자리.querySelectorAll('[data-act]')].find(b => b.dataset.act === 앞.act && b.dataset.arg === 앞.arg && !b.disabled) : null;
    // 낸 화면이 되면 누르던 단추가 없어진다. 다른 곳을 쓰고 있지 않으면 제목으로 옮겨 낸 것을 먼저 읽게 한다.
    const 갈곳 = 앞.제목 || (어디 === '낸' && (앞.act || 앞.빔)) ? 제목 : 단추;
    갈곳?.focus?.({ preventScroll: true });
    if (어디) (어디 === '낸' ? 제목 : 자리.querySelector('.wg-foot'))?.scrollIntoView?.({ block: 'nearest' });
  };

  const 바탕 = 붙이기(자리, {
    // 보내는 판은 다시 읽어도 기다리던 것과 받은 답을 버리지 않는다(저장소가 띄울 때의 사본이면 이번에 낸 값이 거기에 없다).
    처음: 앞 => { const 새 = 처음상태(저장소); return 판.보내는판 && 앞 && (앞.보냄 || (앞.낸값 && !새.낸값)) ? 앞 : 새; },
    그림: 상태 => { 앞초점 = 초점보기(); return 줄잇기(지원서그림(최신(상태), 판), 판.언어); },
    누름: (상태, act, arg) => {
      const 앞 = 최신(상태);
      if (act === 답받음) {
        const 뒤 = 답넣기(앞, arg);
        답온때 = performance.now();
        보일곳 = 뒤.낸값 ? '낸' : 뒤.실패 ? '실패' : null;
        return 뒤;
      }
      // 그리느라 바쁘면 둘째 누름이 늦게 처리된다. 처리하는 때가 아니라 손이 누른 때로 잰다.
      if ((act === '내기' || act === '다음') && (globalThis.event?.timeStamp ?? performance.now()) - 답온때 < 두번누름) return 앞;
      if (act === '다음') {
        if (앞.낸값 && 판.다음있음 && !넘어감) { 넘어감 = true; 할일 = 넘어가기; }
        return 앞;
      }
      const 뒤 = 지원서누름(앞, act, arg, 옵션);
      if (뒤.보냄 && !앞.보냄) 할일 = () => { void 물어보기(고름(뒤)); };
      return 뒤;
    },
    뒤: () => { 초점돌리기(); const 할 = 할일; 할일 = null; 할?.(); },
  });
  return {
    그리기: 바탕.그리기,
    누르기: 바탕.누르기,
    다시읽기: 바탕.다시읽기,
    get 상태() { return 바탕.상태; },
    언어바꾸기(언어) {
      if (떼임 || !아는언어(언어) || 언어 === 판.언어) return;
      판.언어 = 언어;
      바탕.그리기();
    },
    떼기() { 떼임 = true; 바탕.떼기(); },
  };
}

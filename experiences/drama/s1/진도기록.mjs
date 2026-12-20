// WORLD 시즌 1 진도 기록(2026-12-08, 장 261207-ACADEMY-world-idol-joins-group · 설계 docs/WORLD_그룹합류_설계_20261207.md 4절 「데이터」, 5절 새 모듈 줄).
// 2화~8화와 그 사이 승급 오디션(1급 ①, 2급 ②, 3급 촬영하는 날, 4급 ⑦)의 값, 사건, 방 메시지 목록, 응시 기록을 적고, 다음 화와 오디션 자리에서
// 무엇을 열지 정하는 유일한 곳이다. 화면 조각, 서울행, 재생 화면은 이 모듈로만 읽고 쓰며 값을 직접 쓰지 않는다. 새 엔진이나 선택기를 두지 않고,
// Core가 고르는 것(읽기, 듣기 문항)은 인자로 받는다.
//
// ■ 쓰는 법
//   함수는 모두 순수하다(적기만 저장소를 부르고, 응시시작만 새 회차 번호를 무작위로 뽑는다). 서울행 기록 한 벌(지금 칸 + 아래 새 칸)을 받는다. 저장과 사건 보내기는 부르는 쪽이 한다.
//   쓰기는 { ok:true, patch, 사건, 기록 }이나 { ok:false, 까닭, 글 }을 돌려준다.
//     patch  서울행 기록에 그대로 합칠 조각(HOST.save(patch)). 저장이 맨 위 칸을 얕게 합치므로 바뀐 칸은 통째 값이다. 빈 객체면 이미 적힌 것이다.
//            통째 값은 받은 기록의 그 칸 원래 값(읽기가 걸러 낸 망가진 줄, 응시, 모르는 키까지)에 바뀐 것만 더한 것이다. 쓰기는 아무것도 지우지 않는다.
//            patch는 받은 기록에서 셈한 칸 전체라, 같은 저장값에서 셈한 두 patch를 차례로 합치면 뒤의 것이 앞의 줄을 덮는다.
//            그래서 저장은 적기(저장소, 쓰기, …인자)로 한다. 적기는 저장 직전의 최신 값을 읽어 셈하고 그 patch만 저장한다.
//            차례 약속(계약 4, 12-10). ① 적기는 동기이고 부른 차례가 저장 차례다. 저장소의 쓰기는 실패하면 false를 돌려주거나 던지고, 모아 두었다가 나중에
//            합치지 않는다. ② 화면은 거절되거나 저장충돌인 쓰기 뒤로 나아가지 않는다. 막이동이 된 뒤에만 그 문항을 보인다. ③ 차례보다 늦게 올 수 있는 것은
//            판정 결과(문항답적기, 첫시도적기)뿐이다. ④ 사건은 한 번 이상 간다. 받는 쪽이 종류와 화로 한 번만 센다.
//            저장소는 판 번호를 꼭 두고 비교 후 쓰기로 저장한다. 다른 탭이 먼저 저장했으면 다시 읽어 한 번 더 셈한다(핵심 재검수 GA3, 1209-2 GA11, 적기 설명).
//            사건은 적기가 기록의 보낼사건 칸에 함께 저장하고, 부르는 쪽은 보낸 뒤 사건보냄으로 지운다(핵심 재검수 GA14).
//            적으려는 값과 저장된 원래 값의 꼴(목록, 객체, 값 하나)이 다르면 어느 깊이에서도 덮어쓰지 않고 「망가진값」으로 거절하고, 객체는 바뀐 키만
//            더한다. 이 규칙은 모든 쓰기가 지나는 됨과 덧쓰기 한 곳에 있다(핵심 재검수 GA5, 1209-2 GA8, GA9).
//   응시 회차 하나를 고치는 쓰기(막이동, 도움적기, 첫시도적기, 시도빼기, 문항답적기, 응시끝)는 그 요청을 낸 응시의 회차(응시.회차)를 그대로 받는다.
//   지금 열린 회차가 아니면 「다른회차」로 거절한다(늦게 다시 처리된 지난 회차의 요청이 같은 문항을 다시 낸 새 회차에 적히지 않게, GA5).
//   회차는 차례가 아니라 그 응시만의 무작위 번호다(새회차번호). 화면에 보이지 않는다. 몇 번째 도전인지는 그 자리의 줄 차례로 센다.
//     사건   학습 기록에 남길 사건 배열(아래 꼴, 0개나 1개).
//     기록   patch를 합친 새 기록. 다음 쓰기는 이 기록으로 한다.
//     거절   차례에 맞지 않는 쓰기(설계 4절 「처음 여는 2화와 기록 불변식」). 기록은 그대로다. 까닭은 짧은 키, 글은 사람이 읽는 까닭이다.
//   인자 꼴이 틀리면(모르는 화나 자리, 시각이 아닌 때, 꼴이 틀린 은행, 함수가 아닌 고르기) TypeError를 던진다.
//   지난 화를 다시 할 때 부르는 쓰기는 이미 적힌 값, 사건, 방 줄을 다시 쓰지 않는다(빈 patch, 빈 사건).
//
// ■ 서울행 기록의 칸(설계 4절 값 표). 다른 일꾼은 이 이름과 꼴로 읽는다.
//   call          '언니'|'누나'|'선배'      지금 있는 칸. 지원서를 낸 뒤(team이 생긴 뒤)에는 부스부르는말이 거절한다.
//   team          'rivet'|'noctin'          2화 지원서를 낼 때 한 번(팀정하기.mjs).
//   addr          '언니'|'형'|'선배'         손위 셋을 부르는 말. 지원서를 낼 때 call에서 셈해 함께 적는다. 낸 뒤에는 team과 addr가 정본이고, 부스고정도 addr에서 낸다.
//   auditionDoor  'idol'|'actor'             1급(①)에 처음 붙을 때 그 회차의 판(아이돌 → idol, 배우 → actor). 1급 합격 없이 5화에 붙으면 합격이 첫판으로 함께 적는다.
//   door          'idol'|'actor'             5화 최종 심사 합격 때의 꿈. 적힌 뒤로 꿈 바꾸기가 닫힌다.
//   memberColor   'coral'|'lemon'|'lime'     아이돌 문만, 방 첫 대화를 마친 뒤 한 번(인물표.mjs 고를멤버색의 id).
//   ownLine       's1e05-a3'|'-c2'|'-c3'     5화 「해 보는 30초」에서 고른 고친 대사의 줄 id(고친대사들). 다시 고르면 바뀐다. 6화부터 8화가 같은 차례의 후보를 다시 부른다.
//                   잃어도 다시 물을 수 있는 값이라 저장에 실패해도 이야기를 멈추지 않는다. 문장, 녹음, 받아 적은 글은 적지 않는다.
//   epOpen        { s1e02 … s1e08: 때 }       화를 처음 연 때. 「화를 처음 연 사건」을 한 번만 내는 표시다.
//   epDone        { s1e02 … s1e08, after8: 때 }  화 마침. 그 화의 마지막 장면을 처음 마친 때이고 after8은 8화 뒤다.
//   preShoot      때                          촬영 전 마침. 촬영하는 날 앞 「촬영 전」 장면의 마지막 줄을 처음 본 때(6화 마침 뒤에만).
//   roomInvite    때                          5화 방 초대를 처음 연 때(「방 초대를 연 사건」 표시).
//   roomScenes    { 's1e05.room': 때, 's1e06.room': 때 }  화 안의 방 장면 줄을 목록에 더한 때. 's1e05.room'이 방 첫 대화를 마친 때다.
//   room          [ { 쪽, id, 때, 값 } ]      방 메시지 목록. 온 차례대로 적고 지우지 않는다.
//                   쪽  줄을 더한 쪽. 이 장은 '합류'(이장쪽), 이어지는 장은 제 이름(줄더하기). 방 조각이 이 값으로 펼치기를 고른다.
//                   id  대본 줄 id.   때  더한 때.
//                   값  더한 쪽이 붙인 값. 이 장의 학생 줄은 학생 칸으로 펼친 모범 대사(받아 적은 답이 아니다), 이 장의 다른 줄은 null,
//                       이어지는 장의 줄은 그 장이 정한 꼴을 받은 그대로다. 학생 이름은 어느 값에도 넣지 않는다.
//   auditions     [ 응시 ]                    승급 오디션 응시 기록(아래). 지우지 않는다.
//   보낼사건      [ 사건 ]                    적기가 저장한, 아직 보내지 못한 학습 기록 사건(아래 꼴). 보낸 뒤 사건보냄이 지운다.
//   1화 마침은 지금 칸 scenes의 's1e01.wrap'을 읽기만 한다. 꿈은 지금 칸 dream이다(비었으면 서울행처럼 idol로 본다).
//
// ■ 응시 하나(auditions의 한 줄)
//   { 자리:'1급'|'2급'|'3급'|'4급', 판:'아이돌'|'배우'|'공통', 회차:응시마다 무작위로 뽑은 정수, 벌:1…4, 벌물음:[물음 줄 id 둘], 벌다시:bool,
//     읽기:[문항 id 셋], 듣기:[문항 id 셋], 새문항:{ 읽기:bool, 듣기:bool }, 칸규칙:1, 지금:{ 막:1|2|3, 물음:id|null },
//     연것:{ 읽기:[id…], 말하기:[id…], 듣기:[id…] },
//     말하기:{ [물음 줄 id]: { 통역?:때, 정답글?:때, 첫시도?:{ 맞음, 혼자해냄, 때 }, 뺌?:때 } },
//     읽기답:{ [문항 id]: { 맞음, 때 } }, 듣기답:{ … }, 시작:때, 끝:때|null, 결과:'붙음'|'떨어짐'|null, 칸:{ 읽기, 듣기, 말하기 }|null }
//   판     대본 꿈.판의 키 그대로다(계약 6). ①과 ⑦은 그때 꿈의 '아이돌'|'배우', 나머지는 '공통'.
//   벌     그 판에서 앞서 쓰지 않은 벌을 은행 차례대로 고르고, 네 벌을 다 쓰면 처음 쓴 벌부터 다시 쓴다(벌다시:true). 말하기 벌은 판마다 센다.
//   읽기·듣기  그 자리에 따로 묶은 문항이 셋 이상 남았으면 Core가 고른 처음 보는 셋, 다 썼으면 그 자리의 첫 회차 문항부터 회차 차례대로(새문항:false).
//          읽기, 듣기 문항은 자리마다 센다.
//   지금   막 1 대기실(읽기), 2 심사장(말하기), 3 마지막 물음(듣기). 물음은 그 막의 문항 id나 물음 줄 id이고 null이면 막의 처음이다.
//   연것   막이동이 연 문항과 물음. 읽기 셋, 말하기 둘, 듣기 셋을 이 차례로 하나씩만 열고, 답과 도움과 첫 시도는 연 것에만 적는다(막이 지난 뒤 늦게 와도
//          받는다). 여덟을 모두 열어야 끝을 적는다. 지금은 연 데까지로 당겨 읽는다(1209-2 GA2, GA7, GA13, A2). 이 칸이 없는 줄은 망가진 줄이다.
//   칸규칙 칸을 세는 법의 판 이름(지금 1). 응시시작이 적는다. 끝난 회차는 읽을 때 칸을 다시 세어 적힌 결과와 견주므로, 세는 법을 바꾸는 날에는
//          이 값으로 옛 회차를 옛 규칙으로 읽는다. 지금은 규칙이 하나라 읽지 않는다.
//   말하기 통역은 「통역」, 모범·열쇠말·빠진 말이 나온 것은 「정답글」이다. 도움, 첫 시도, 뺀 시도는 한 번 적으면 지우거나 덮어쓰지 않는다.
//   칸     읽기, 듣기는 그 회차에 문항마다 낸 첫 답 셋 가운데 둘. 말하기는 두 물음 가운데 하나가 첫 시도의 판정 전에 도움 없이, 빼지 않은 첫 시도에 맞고,
//          벌다시가 아니면 엔진이 혼자 해냄으로 봤을 때 찬다(승급 오디션 설계 4절에 더할 네 줄, 그룹 합류 설계 5절 260줄). 세 칸이 차면 붙음이다.
//
// ■ 학습 기록 사건(사건 배열의 꼴. 보내는 쪽이 계정 학습 호스트의 길로 옮긴다)
//   { 종류:'화열기', 화:'s1e02'…'s1e08', 때 }   2화~8화를 처음 열 때 한 번(계측, 5화는 첫 답 비율의 분모)
//   { 종류:'방초대', 화:'s1e05', 때 }           5화 방 초대를 처음 열 때 한 번(계측)
//   { 종류:'방첫대화', 화:'s1e05', 때 }         5화 방 첫 대화를 처음 마칠 때 한 번(이어지는 장이 날을 세는 때)
//
// ■ 방 장면 줄(계약 5). 방장면이 달린 촬영일 { 방장면:{ id:'s1e05.room'|'s1e06.room', … }, 줄:[…] }에서 아래 네 꼴의 줄만 방 줄로 본다.
//   { 글:'방'|'방알림'|'공지'|'카드', id, … }와 학생 말풍선 { 누가:'학생', id, 방:true, … }. 지문, 조각 자리 줄({조각:'멤버색'} 같은 것)은 건너뛴다.
//
// 얼굴 고르기 값과 학생 이름은 읽지 않는다. 이 파일에는 두 팀과 멤버의 이름을 쓰지 않는다(인물표.mjs가 맡는다).

import { 고를멤버색, 팀값 } from './인물표.mjs';
import { 팀정하기, 부르는말 } from './팀정하기.mjs';

export const 화목록 = Object.freeze(['s1e02', 's1e03', 's1e04', 's1e05', 's1e06', 's1e07', 's1e08']);
export const 마침목록 = Object.freeze([...화목록, 'after8']);
export const 이장쪽 = '합류';
export const 방장면 = Object.freeze({ 오화: 's1e05.room', 육화: 's1e06.room' });
export const 꿈잠김글 = '시즌 2에서 다시 고를 수 있어요';
/** 5화를 적는 차례(설계 4절). 멤버색은 아이돌 문만이고, 화면 조각 자리 줄 {조각:'멤버색'}과 같은 이름이다(계약 7). */
export const 오화차례 = Object.freeze(['합격', '방초대', '방첫대화', '멤버색', '마침']);

/** 승급 오디션 네 자리. 화는 그 자리 바로 앞의 화(그 화 마침 뒤에 닿는다), 다음화는 붙어야 열리는 화다. */
export const 오디션자리 = Object.freeze({
  '1급': Object.freeze({ 이름: '①', 화: 's1e02', 다음화: 's1e03', 판: Object.freeze(['아이돌', '배우']) }),
  '2급': Object.freeze({ 이름: '②', 화: 's1e04', 다음화: 's1e05', 판: Object.freeze(['공통']) }),
  '3급': Object.freeze({ 이름: '촬영하는 날', 화: 's1e06', 다음화: 's1e07', 판: Object.freeze(['공통']), 촬영전: true }),
  '4급': Object.freeze({ 이름: '⑦', 화: 's1e08', 다음화: 'after8', 판: Object.freeze(['아이돌', '배우']) }),
});

const 앞화 = Object.freeze({ s1e03: 's1e02', s1e04: 's1e03', s1e05: 's1e04', s1e06: 's1e05', s1e07: 's1e06', s1e08: 's1e07', after8: 's1e08' });
// 화 사이에는 급 잠금이 없다. 어느 화든 앞 화를 마치면 열린다(12-13 한국어앱 체계 설계. 3화는 261217 장, 5화는 261219 장, 7화와 8화 뒤는 261220 장이 걷었다).
// 승급 오디션은 이야기 속 사건으로만 남고, 오디션자리와 응시 함수들은 적힌 기록을 읽기 위해 그대로 둔다.
/** 5화에서 고르는 고친 대사 셋의 줄 id(대본 차례). ownLine 칸에 적는 값이다. */
export const 고친대사들 = Object.freeze(['s1e05-a3', 's1e05-a3-c2', 's1e05-a3-c3']);
const 문판 = Object.freeze({ idol: '아이돌', actor: '배우' });
const 판문 = Object.freeze({ 아이돌: 'idol', 배우: 'actor' });
const 문들 = Object.freeze(['idol', 'actor']);
const 호칭말 = Object.freeze({ 언니: '언니', 형: '누나', 선배: '선배' }); // addr를 낸 부르는 말(팀정하기의 거꾸로)
const 호칭들 = Object.freeze(Object.keys(호칭말));
const 방꼴 = Object.freeze(['방', '방알림', '공지', '카드']);
const 방장면목록 = Object.freeze([방장면.오화, 방장면.육화]);
const 도움종류 = Object.freeze(['통역', '정답글']);
const 문항능력 = Object.freeze(['읽기', '듣기']);
const 칸차례 = Object.freeze(['읽기', '말하기', '듣기']);
// 이어지는 장이 붙이는 값 하나와 방 메시지 목록 전체의 한도(UTF-8 바이트). 생활 기록 한 벌이 계정 칸 한도(480KB) 안에 들게 둔다.
export const 값한도 = 300;
export const 목록한도 = 100000;
// 6화 끝 밤의 방 장면을 마치기 전에 이어지는 장이 남겨 둘 자리(UTF-8 바이트). 그 장면 일곱 줄은 모범 대사를 넣어도 2천 바이트 안팎이다.
export const 장면자리 = 4000;

const 객체 = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const 가진 = (o, k) => 객체(o) && typeof k === 'string' && Object.hasOwn(o, k);
const 때인가 = v => Number.isSafeInteger(v) && v >= 0;
const 회차인가 = v => Number.isSafeInteger(v) && v >= 1;
const 금지키 = new Set(['__proto__', 'constructor', 'prototype']);
const 줄id인가 = v => typeof v === 'string' && /^[A-Za-z0-9._:-]{1,120}$/.test(v) && !금지키.has(v);
const 쪽인가 = v => typeof v === 'string' && /^[0-9A-Za-z가-힣_-]{1,20}$/.test(v) && !금지키.has(v);
const 바이트 = v => new TextEncoder().encode(JSON.stringify(v)).length;
// 키 차례와 상관없이 같은 JSON 값이면 같은 글.
const 키차례글 = v => JSON.stringify(v, (_, x) => (객체(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const id목록 = (v, n) => (Array.isArray(v) && v.length === n && v.every(줄id인가) && new Set(v).size === n ? [...v] : null);

// 때 값은 0도 시각이다(GA8). 적혔는지는 늘 이것으로 본다(참거짓으로 보지 않는다).
const 적힘 = v => v != null;
// 받은 기록의 칸 원래 값(꼴이 다르면 빈 값으로 읽는다. 그 칸에 쓰려 하면 됨이 거절하므로 잃지 않는다).
const 원 = 기록 => (객체(기록) ? 기록 : {});
const 원목록 = v => (Array.isArray(v) ? v : []);

const 열림 = Object.freeze({ ok: true });
const 거절 = (까닭, 글) => ({ ok: false, 까닭, 글 });
const 꼴 = v => (v == null ? '없음' : Array.isArray(v) ? '목록' : typeof v === 'object' ? '객체' : '값');
const 꼴다름 = Symbol('꼴다름');
/**
 * 저장된 원래 값에 바뀐 것을 더한 값. 저장 값을 바꾸는 규칙은 여기 하나다(검수 GA4, GA5, 1209-2 GA8, GA9).
 *   원래 값이 없으면 바뀐 것 그대로다. 둘 다 객체면 바뀐 키만 같은 규칙으로 더하고 모르는 키는 남긴다.
 *   꼴(목록, 객체, 값 하나)이 다르면 덮어쓰지 않고 꼴다름이다. 빈 값으로 보고 덮으면 그 안의 메시지나 기록을 잃는다.
 *   값 하나는 새 값으로 바꾼다(시각 하나가 글자로 망가진 것은 처음 적는 값으로 고쳐진다). 목록은 부르는 쪽이 원래 줄을 모두 담아 통째로 낸다.
 */
function 덧쓰기(원래, 바뀐것) {
  if (꼴(원래) === '없음') return 바뀐것;
  if (꼴(바뀐것) === '없음') return 꼴(원래) === '값' ? 바뀐것 : 꼴다름;
  if (꼴(원래) !== 꼴(바뀐것)) return 꼴다름;
  if (꼴(원래) !== '객체') return 바뀐것;
  const 새 = { ...원래 };
  for (const [키, 값] of Object.entries(바뀐것)) {
    새[키] = 덧쓰기(가진(원래, 키) ? 원래[키] : undefined, 값);
    if (새[키] === 꼴다름) return 꼴다름;
  }
  return 새;
}
/** 쓰기의 결과. 바뀐것은 맨 위 칸마다 바뀐 것만 담고(표 칸이면 바뀐 키만), patch는 그것을 원래 칸에 덧쓴 통째 값이다. 꼴이 다른 칸이 있으면 거절한다. */
function 됨(기록, 바뀐것 = {}, 사건 = [], 더 = {}) {
  const 원래 = 원(기록), patch = {};
  for (const [칸, 값] of Object.entries(바뀐것)) {
    patch[칸] = 덧쓰기(원래[칸], 값);
    if (patch[칸] === 꼴다름) return 거절('망가진값', `저장된 ${칸} 값의 꼴이 달라 덮어쓰지 않아요.`);
  }
  return { ok: true, patch, 사건, 기록: { ...원래, ...patch }, ...더 };
}
function 때확인(때) {
  if (!때인가(때)) throw new TypeError('때는 0 이상의 정수 시각(ms)이어야 한다');
}
function 회차확인(회차) {
  if (!회차인가(회차)) throw new TypeError(`회차는 그 요청을 낸 응시의 회차(응시.회차)여야 한다: ${회차}`);
}
function 자리확인(자리) {
  if (!가진(오디션자리, 자리)) throw new TypeError(`모르는 오디션 자리: ${자리}`);
}
function 화확인(화, 목록 = 마침목록) {
  if (!목록.includes(화)) throw new TypeError(`모르는 화: ${화}`);
}

// ── 기록 읽기 ──────────────────────────────────────────────────────────────

function 때표읽기(v, 키들) {
  const out = {};
  if (객체(v)) for (const k of 키들) if (Object.hasOwn(v, k) && 때인가(v[k])) out[k] = v[k];
  return out;
}
function 방줄읽기(e) {
  if (!객체(e) || !쪽인가(e.쪽) || !줄id인가(e.id) || !때인가(e.때)) return null;
  return { 쪽: e.쪽, id: e.id, 때: e.때, 값: e.값 === undefined ? null : e.값 };
}
function 맵읽기(v, 키들, 읽기) {
  const out = {};
  if (객체(v)) for (const k of 키들) if (Object.hasOwn(v, k)) { const x = 읽기(v[k]); if (x) out[k] = x; }
  return out;
}
function 말하기칸읽기(v) {
  if (!객체(v)) return null;
  const 칸 = {};
  for (const k of 도움종류) if (때인가(v[k])) 칸[k] = v[k];
  const 첫 = v.첫시도;
  if (객체(첫) && typeof 첫.맞음 === 'boolean' && 때인가(첫.때)) 칸.첫시도 = { 맞음: 첫.맞음, 혼자해냄: 첫.혼자해냄 === true, 때: 첫.때 };
  if (때인가(v.뺌)) 칸.뺌 = v.뺌;
  return Object.keys(칸).length ? 칸 : null;
}
const 답읽기 = v => (객체(v) && typeof v.맞음 === 'boolean' && 때인가(v.때) ? { 맞음: v.맞음, 때: v.때 } : null);
const 막목록 = (a, 막) => (막 === 1 ? a.읽기 : 막 === 2 ? a.벌물음 : a.듣기);
const 막능력 = Object.freeze({ 1: '읽기', 2: '말하기', 3: '듣기' });
/** 막과 물음까지의 문항 수(읽기 셋, 말하기 둘, 듣기 셋을 이어 센다). 물음 null은 그 막의 처음이라 앞 막의 문항만 센다. */
const 차례수 = (a, 막, 물음) => [1, 2, 3].filter(m => m < 막).reduce((n, m) => n + 막목록(a, m).length, 0) + (물음 === null ? 0 : 막목록(a, 막).indexOf(물음) + 1);
const 연수 = a => a.연것.읽기.length + a.연것.말하기.length + a.연것.듣기.length;
/** 저장된 연 표시를 차례대로 이어진 데까지 읽는다. */
function 연것읽기(v, a) {
  const 열림 = (막, id) => 원목록(v[막능력[막]]).includes(id);
  const 연것 = { 읽기: [], 말하기: [], 듣기: [] };
  for (const 막 of [1, 2, 3]) for (const id of 막목록(a, 막)) {
    if (!열림(막, id)) return 연것;
    연것[막능력[막]].push(id);
  }
  return 연것;
}
/** 지금 자리. 저장된 자리가 연 데까지와 맞으면 그대로, 아니면(망가졌거나 열지 않은 문항 뒤로 건너뛴 자리) 마지막으로 연 문항이다. */
function 지금읽기(v, a) {
  if (객체(v) && [1, 2, 3].includes(v.막)) {
    const 물음 = 막목록(a, v.막).includes(v.물음) ? v.물음 : null;
    if (차례수(a, v.막, 물음) === 연수(a)) return { 막: v.막, 물음 };
  }
  const 막 = [3, 2, 1].find(m => a.연것[막능력[m]].length) ?? 1;
  return { 막, 물음: a.연것[막능력[막]].at(-1) ?? null };
}
function 응시읽기(a) {
  if (!객체(a) || !가진(오디션자리, a.자리)) return null;
  if (!오디션자리[a.자리].판.includes(a.판) || !회차인가(a.회차) || ![1, 2, 3, 4].includes(a.벌) || !때인가(a.시작)) return null;
  if (!객체(a.연것)) return null; // 응시시작이 늘 적는 칸이다. 없거나 꼴이 다르면 망가진 줄이다
  const 벌물음 = id목록(a.벌물음, 2), 읽기 = id목록(a.읽기, 3), 듣기 = id목록(a.듣기, 3);
  if (!벌물음 || !읽기 || !듣기) return null;
  // 여덟 id는 모두 다르다. 같은 id가 두 막에 있으면 어느 막의 답이 남았는지 가를 수 없다(1210-3 GA1)
  if (new Set([...벌물음, ...읽기, ...듣기]).size !== 8) return null;
  // 결과는 붙음, 떨어짐, 없음(null이나 칸 없음)뿐이다. 다른 값이거나 결과가 있는데 끝 시각이 망가졌으면 끝나지 않은 회차로 읽지 않고 망가진 줄로 거른다(검수 A4).
  if (a.결과 != null && a.결과 !== '붙음' && a.결과 !== '떨어짐') return null;
  const 결과 = a.결과 ?? null;
  if (결과 && !때인가(a.끝)) return null;
  const 새문항 = 객체(a.새문항) ? a.새문항 : {};
  const 응시 = {
    자리: a.자리, 판: a.판, 회차: a.회차, 벌: a.벌, 벌물음, 벌다시: a.벌다시 === true, 읽기, 듣기,
    새문항: { 읽기: 새문항.읽기 !== false, 듣기: 새문항.듣기 !== false }, 칸규칙: 회차인가(a.칸규칙) ? a.칸규칙 : 1,
    지금: null, 연것: null,
    말하기: 맵읽기(a.말하기, 벌물음, 말하기칸읽기),
    읽기답: 맵읽기(a.읽기답, 읽기, 답읽기),
    듣기답: 맵읽기(a.듣기답, 듣기, 답읽기),
    시작: a.시작, 끝: 결과 ? a.끝 : null, 결과, 칸: null,
  };
  응시.연것 = 연것읽기(a.연것, 응시);
  응시.지금 = 지금읽기(a.지금, 응시);
  // 칸은 적힌 답에서 늘 다시 셈한다(적힌 칸과 답이 어긋나지 않게). 저장된 칸은 튜터 화면처럼 기록을 그대로 읽는 쪽을 위한 것이다.
  // 다시 셈한 칸으로 낸 결과가 적힌 결과와 다르면(답이 빈 붙음 같은) 그 줄을 믿지 않고 망가진 줄로 거른다(검수 GA10).
  if (결과) {
    응시.칸 = 칸셈(응시);
    if ((응시.칸.읽기 && 응시.칸.듣기 && 응시.칸.말하기 ? '붙음' : '떨어짐') !== 결과) return null;
  }
  return 응시;
}
// 읽은 응시가 저장된 auditions 배열의 몇째 줄인가. 회차를 고칠 때 망가진 응시를 건너뛰지 않고 그 줄만 바꾼다(GA4).
const 응시원자리 = new WeakMap();
function 응시들읽기(v) {
  const out = [];
  원목록(v).forEach((x, i) => {
    const a = 응시읽기(x);
    if (a) { 응시원자리.set(a, i); out.push(a); }
  });
  return out;
}

/**
 * 서울행 기록에서 이 모듈의 새 칸만 읽는다. 모르는 값과 망가진 줄은 그 칸이나 그 줄만 없는 것으로 읽는다(서울행 readArrival과 같은 규칙).
 * 서울행 readArrival이 새 칸을 지우지 않게 하려면 거기서 이 함수의 결과를 함께 내면 된다.
 */
export function 진도칸읽기(기록) {
  const v = 객체(기록) ? 기록 : {};
  // 지원서를 낸 뒤의 정본은 team과 addr 둘이다. 둘이 팀정하기의 한 줄과 맞을 때만 읽고, 어긋나면 둘 다 없는 것으로 읽는다
  // (rivet과 형 같은 짝은 판정기의 칸 펼치기가 던지고, 지원서를 다시 내 고칠 길도 막힌다. 검수 A3).
  // call은 견주지 않는다. 서울행 부스도 쓰는 칸이라, 다른 탭의 부스가 낡은 사본으로 call만 바꾸면 팀이 사라지고 지원서를 다시 낼 수 있었다(12-10 설계 검토 1).
  const 짝 = 팀값.includes(v.team) && 호칭들.includes(v.addr) ? 팀정하기({ call: 호칭말[v.addr], picked: v.team }) : null;
  const 짝맞음 = !!짝?.ok && 짝.team === v.team && 짝.addr === v.addr;
  const team = 짝맞음 ? v.team : null;
  const 색들 = team ? 고를멤버색(team).map(c => c.id) : [];
  return {
    team,
    addr: 짝맞음 ? v.addr : null,
    auditionDoor: 문들.includes(v.auditionDoor) ? v.auditionDoor : null,
    door: 문들.includes(v.door) ? v.door : null,
    memberColor: 색들.includes(v.memberColor) ? v.memberColor : null,
    ownLine: 고친대사들.includes(v.ownLine) ? v.ownLine : null,
    epOpen: 때표읽기(v.epOpen, 화목록),
    epDone: 때표읽기(v.epDone, 마침목록),
    preShoot: 때인가(v.preShoot) ? v.preShoot : null,
    roomInvite: 때인가(v.roomInvite) ? v.roomInvite : null,
    roomScenes: 때표읽기(v.roomScenes, 방장면목록),
    room: Array.isArray(v.room) ? v.room.map(방줄읽기).filter(Boolean) : [],
    auditions: 응시들읽기(v.auditions),
    보낼사건: Array.isArray(v.보낼사건) ? v.보낼사건.map(사건읽기).filter(Boolean) : [],
  };
}
const 사건종류 = Object.freeze(['화열기', '방초대', '방첫대화']);
function 사건읽기(e) {
  if (!객체(e) || !사건종류.includes(e.종류) || !화목록.includes(e.화) || !때인가(e.때)) return null;
  return { 종류: e.종류, 화: e.화, 때: e.때 };
}
const 사건키 = e => `${e?.종류}:${e?.화}`;
// 저장된 사건의 키. 읽을 수 없는 줄은 보낼 수 없으므로 같은 종류와 화여도 있는 사건으로 세지 않고, 보낸 사건을 지울 때도 건드리지 않는다(1209-2 GA1).
const 저장된사건키 = e => (사건읽기(e) ? 사건키(e) : null);

/** 1화 마침: 서울행 장면 기록의 's1e01.wrap'(문자열 id도 센다. 서울행 episodeDone과 같다). */
export function 일화마침(기록) {
  const scenes = 객체(기록) && Array.isArray(기록.scenes) ? 기록.scenes : [];
  return scenes.some(s => (typeof s === 'string' ? s : s?.id) === 's1e01.wrap');
}

function 상태(기록) {
  const v = 객체(기록) ? 기록 : {};
  const 칸 = 진도칸읽기(v);
  // 지원서를 낸 뒤의 부르는 말은 저장된 call이 아니라 addr에서 낸다(call은 지원서 밖에서도 바뀔 수 있다)
  return { ...칸, call: 칸.team ? 호칭말[칸.addr] : 부르는말.includes(v.call) ? v.call : null, dream: 문들.includes(v.dream) ? v.dream : null, 일화: 일화마침(v) };
}
const 지금꿈 = s => s.door ?? s.dream ?? 'idol';
const 붙은회차 = (s, 자리) => s.auditions.find(a => a.자리 === 자리 && a.결과 === '붙음') ?? null;
const 안끝난회차 = (s, 자리) => s.auditions.find(a => a.자리 === 자리 && a.결과 === null) ?? null;

// ── 읽기와 정하기 ──────────────────────────────────────────────────────────

function 열림셈(s, 화) {
  if (화 === 's1e02') return s.일화 ? 열림 : 거절('1화안마침', '1화를 마쳐야 2화가 열려요.');
  const 앞 = 앞화[화];
  const 앞셈 = 열림셈(s, 앞);
  if (!앞셈.ok) return 앞셈;
  if (!적힘(s.epDone[앞])) return 거절('앞화안마침', `${앞}를 마쳐야 ${화}가 열려요.`);
  return 열림;
}

/** 그 화를 열 수 있나(2화는 1화 마침, 그 뒤는 앞 화 마침. 8화 뒤 after8은 8화 마침). { ok } 또는 거절. */
export function 화열수있나(기록, 화) {
  화확인(화);
  return 열림셈(상태(기록), 화);
}

function 자리닿음셈(s, 자리) {
  const { 화 } = 오디션자리[자리];
  const r = 열림셈(s, 화);
  if (!r.ok) return r;
  if (!적힘(s.epDone[화])) return 거절('앞화안마침', `${화}를 마친 뒤에 이 오디션 자리에 닿아요.`);
  if (자리 === '1급' && !s.team) return 거절('지원서없음', '2화 지원서를 내야 1급 오디션이 열려요.');
  return 열림;
}

/**
 * 승급 오디션 자리에 닿았을 때 열 것(설계 4절 자리 규칙). 처음 지날 때든 지난 화를 다시 할 때든 같다.
 *   { 열것:'닫힘', 까닭, 글 }          아직 닿을 수 없는 자리
 *   { 열것:'촬영전장면', 마침있음 }     3급만. 촬영 전 마침이 없거나 6화를 다시 하는 길이면 네 갈래보다 먼저
 *   { 열것:'지나감', 회차 }            붙음이 적혀 있다. 붙은 결과만 보이고 지나간다
 *   { 열것:'잇기', 회차 }              끝나지 않은 회차. 적힌 판, 벌, 문항, 지금 막과 물음, 앞서 낸 답부터 잇는다
 *   { 열것:'첫응시' }                  응시가 없다
 *   { 열것:'재오디션길', 회차, 놓친칸 } 떨어진 회차만 있다. 연습 카드 뒤에 응시시작으로 다시 치른다(연습 카드는 재생 화면 장 몫)
 * 다시하는길은 재생 화면이 알린다(6화를 다시 열었고 그 길에서 「촬영 전」 장면을 아직 마치지 않았으면 true).
 */
export function 자리에서열것(기록, 자리, { 다시하는길 = false } = {}) {
  자리확인(자리);
  const s = 상태(기록);
  const 닿음 = 자리닿음셈(s, 자리);
  if (!닿음.ok) return { 열것: '닫힘', 까닭: 닿음.까닭, 글: 닿음.글 };
  if (오디션자리[자리].촬영전 && (!적힘(s.preShoot) || 다시하는길 === true)) return { 열것: '촬영전장면', 마침있음: 적힘(s.preShoot) };
  const 회차들 = s.auditions.filter(a => a.자리 === 자리);
  const 붙음 = 회차들.find(a => a.결과 === '붙음');
  if (붙음) return { 열것: '지나감', 회차: 붙음 };
  const 안끝남 = 회차들.find(a => a.결과 === null);
  if (안끝남) return { 열것: '잇기', 회차: 안끝남 };
  if (!회차들.length) return { 열것: '첫응시' };
  const 마지막 = 회차들.at(-1);
  return { 열것: '재오디션길', 회차: 마지막, 놓친칸: 칸차례.filter(k => !마지막.칸?.[k]) };
}

/**
 * 5화 합격 전화의 다리 한 줄(설계 3-8, 계약 7): ①을 본 판(auditionDoor)과 합격 때 꿈이 다르면 그 방향. 'idol'로 바꿨으면 '아이돌로', 'actor'로 바꿨으면 '배우로'.
 * door를 적기 전에는 지금 꿈과 견주므로, 전화가 합격을 적기 전에 물어도 적은 뒤에 물어도 같은 답이다. ①에 붙기 전이면 null.
 * 1급 합격 없이 합격이 첫판으로 auditionDoor를 적었으면 그 첫판과 견준다(합격 뒤에 묻는다).
 */
export function 합격다리(기록) {
  const s = 상태(기록);
  if (!s.auditionDoor) return null;
  const 꿈 = 지금꿈(s);
  if (s.auditionDoor === 'actor' && 꿈 === 'idol') return '아이돌로';
  if (s.auditionDoor === 'idol' && 꿈 === 'actor') return '배우로';
  return null;
}

/** 꿈 바꾸기가 닫혔나: 5화 합격(door) 뒤로 닫힌다. 누르면 꿈잠김글을 보인다. */
export const 꿈바꾸기닫힘 = 기록 => !!상태(기록).door;

/** 지원서를 낸 뒤 서울행 부스가 고르기 없이 보일 부르는 말. 아직 내지 않았으면 null(부스는 지금처럼 고른다). */
export function 부스고정(기록) {
  const s = 상태(기록);
  return s.team ? s.call : null;
}

/** 「내 길」 이름(설계 3-7 173줄): 5화 합격 뒤 아이돌 문은 그룹 활동 일정, 배우 문은 촬영 일정, 8화를 마친 때부터 내 일정(261220 장. 그 전에는 ⑦ 합격이었다). */
export function 내길이름(기록) {
  const s = 상태(기록);
  if (적힘(s.epDone.s1e08)) return '내 일정';
  if (s.door === 'idol') return '그룹 활동 일정';
  if (s.door === 'actor') return '촬영 일정';
  return '내 길';
}

/** 8화 뒤 보상: 8화를 마친 뒤 아이돌 문은 memberColor의 응원봉, 배우 문은 엔딩 크레딧 맨 위 이름(이름은 화면이 학생증에서 채운다). 아직이면 null. */
export function 팔화뒤보상(기록) {
  const s = 상태(기록);
  if (!열림셈(s, 'after8').ok) return null;
  if (s.door === 'idol') {
    const 색 = s.team ? 고를멤버색(s.team).find(c => c.id === s.memberColor) : null;
    return 색 ? { 종류: '응원봉', 색: { ...색 } } : null;
  }
  if (s.door === 'actor') return { 종류: '크레딧' };
  return null;
}

function 오화다음셈(s) {
  if (적힘(s.epDone.s1e05)) return null;
  if (!s.door) return '합격';
  if (!적힘(s.roomInvite)) return '방초대';
  if (!적힘(s.roomScenes[방장면.오화])) return '방첫대화';
  if (s.door === 'idol' && !s.memberColor) return '멤버색';
  return '마침';
}
/** 5화에서 다음에 적을 차례(오화차례의 이름). 5화를 마쳤으면 null. 배우 문은 멤버색을 건너뛴다. */
export const 오화다음 = 기록 => 오화다음셈(상태(기록));

/** 방에 들어온 때(5화 방 첫 대화를 마친 때). 이어지는 장은 이 때부터 날을 센다. 아직이면 null. */
export const 방들어온때 = 기록 => 상태(기록).roomScenes[방장면.오화] ?? null;

/** 기록 불변식 넷(설계 4절). 어긴 것을 글로 돌려준다(빈 배열이면 지킴). */
export function 불변식어김(기록) {
  const s = 상태(기록), 어김 = [];
  if (s.door && !s.team) 어김.push('door가 있는데 team이 없다');
  if (s.door && !s.auditionDoor) 어김.push('door가 있는데 auditionDoor가 없다');
  if (적힘(s.epDone.s1e05) && !s.door) 어김.push('5화를 마쳤는데 door가 없다');
  if (s.door === 'idol' && 적힘(s.epDone.s1e05) && !s.memberColor) 어김.push('아이돌 문으로 5화를 마쳤는데 memberColor가 없다');
  return 어김;
}

// ── 방 메시지 목록 ────────────────────────────────────────────────────────

const 방줄인가 = 줄 => 객체(줄) && (방꼴.includes(줄.글) || 줄.누가 === '학생');

/** 방장면이 달린 촬영일(계약 5)에서 방 줄만 대본 차례로 꺼낸다. 꼴이 틀리면 TypeError. */
export function 방장면줄(촬영일) {
  if (!객체(촬영일) || !객체(촬영일.방장면) || !방장면목록.includes(촬영일.방장면.id) || !Array.isArray(촬영일.줄)) {
    throw new TypeError(`방장면이 달린 촬영일이 아니다(방장면.id는 ${방장면목록.join(', ')})`);
  }
  for (const 줄 of 촬영일.줄) {
    if (객체(줄) && typeof 줄.누가 === 'string' && 줄.누가 !== '학생') throw new TypeError(`${촬영일.방장면.id}의 멤버 줄은 글:'방' 꼴로 쓴다(계약 5): ${줄.누가}`);
  }
  const 줄들 = 촬영일.줄.filter(방줄인가);
  for (const 줄 of 줄들) {
    if (!줄id인가(줄.id)) throw new TypeError(`${촬영일.방장면.id}의 방 줄에 id가 없다: ${줄.말 ?? 줄.글}`);
    if (줄.누가 === '학생' && 줄.방 !== true) throw new TypeError(`${촬영일.방장면.id}의 학생 줄 ${줄.id}에 방:true가 없다`);
  }
  if (!줄들.length) throw new TypeError(`${촬영일.방장면.id}에 방 줄이 없다`);
  if (new Set(줄들.map(줄 => 줄.id)).size !== 줄들.length) throw new TypeError(`${촬영일.방장면.id}의 방 줄 id가 겹친다`);
  return { id: 촬영일.방장면.id, 줄들 };
}

/** 화 밖의 문에서 보일 줄: 목록 전체를 온 차례대로. */
export const 문에서보일줄 = 기록 => 상태(기록).room;

/**
 * 화 안의 방 장면에서 보일 줄(설계 3-7): 그 장면의 줄이 목록에 들어간 자리 앞까지의 목록(앞)과 그 장면의 줄(장면, 대본 차례).
 * 아직 들어가지 않았으면 목록 전체가 앞이고 장면의 줄은 때와 값이 null이다(마칠 때 방장면마침이 한꺼번에 더한다).
 * 이미 들어갔으면 장면의 줄은 목록의 줄 그대로다. 보이는줄은 [...앞, ...장면]이다.
 */
export function 방장면에서보일줄(기록, 촬영일) {
  const 장면 = 방장면줄(촬영일), s = 상태(기록);
  const ids = new Set(장면.줄들.map(줄 => 줄.id));
  const 이장면 = e => e.쪽 === 이장쪽 && ids.has(e.id);
  const 첫자리 = s.room.findIndex(이장면);
  const 들어감 = 첫자리 >= 0;
  const 앞 = 들어감 ? s.room.slice(0, 첫자리) : s.room;
  const 들어간줄 = new Map(s.room.filter(이장면).map(e => [e.id, e]));
  const 장면줄 = 장면.줄들.map(줄 => 들어간줄.get(줄.id) ?? { 쪽: 이장쪽, id: 줄.id, 때: null, 값: null });
  return { 앞, 장면: 장면줄, 들어감, 보이는줄: [...앞, ...장면줄] };
}

/**
 * 방 위 공지 자리에 걸 줄: 보이는 줄 가운데 가장 늦게 들어간 공지 꼴 줄. 꼴은 그 줄을 더한 쪽의 펼치기가 정하므로 공지인가(줄)를 받는다.
 * 공지인가가 그 쪽의 펼치기를 못 찾아 던지면 공지가 아닌 것으로 본다(펼치기가 꽂히지 않은 쪽의 줄은 건너뛴다). 없으면 null.
 */
export function 공지자리(보이는줄, 공지인가) {
  if (!Array.isArray(보이는줄) || typeof 공지인가 !== 'function') throw new TypeError('공지자리(보이는줄, 공지인가)');
  for (let i = 보이는줄.length - 1; i >= 0; i -= 1) {
    let 공지 = false;
    try { 공지 = 공지인가(보이는줄[i]) === true; } catch { 공지 = false; }
    if (공지) return 보이는줄[i];
  }
  return null;
}

// ── 쓰기: 지원서, 화, 5화, 6화, 촬영 전 ───────────────────────────────────

/** 서울행 부스에서 부르는 말을 고를 때. 지원서를 낸 뒤에는 거절한다(부스는 부스고정의 말만 보인다). */
export function 부스부르는말(기록, call) {
  if (!부르는말.includes(call)) throw new TypeError(`부르는 말은 ${부르는말.join(', ')} 가운데 하나다: ${call}`);
  const s = 상태(기록);
  if (s.team) return 거절('지원서냄', '지원서를 낸 뒤에는 부르는 말을 바꾸지 않아요.');
  if (s.call === call) return 됨(기록);
  return 됨(기록, { call });
}

/** 꿈 바꾸기(서울행). 5화 합격 뒤에는 거절하고 글은 꿈잠김글이다. 끝나지 않은 오디션 회차는 적힌 판으로 이어진다. */
export function 꿈바꾸기(기록, 새꿈) {
  if (!문들.includes(새꿈)) throw new TypeError(`꿈은 idol, actor 가운데 하나다: ${새꿈}`);
  const s = 상태(기록);
  if (s.door) return 거절('잠김', 꿈잠김글);
  if (s.dream === 새꿈) return 됨(기록);
  return 됨(기록, { dream: 새꿈 });
}

/**
 * 2화 지원서 내기. 처음 낼 때만 call, team, addr를 한 번에 적고 처음:true를 돌려준다(화면은 그때만 world_apply_submit을 보낸다).
 * 이미 냈으면 값을 바꾸지 않고 처음:false와 적힌 값을 돌려준다. 낼 수 없는 고름(설계 3-2 표)은 거절한다.
 */
export function 지원서내기(기록, { call = '', picked = null } = {}) {
  const s = 상태(기록);
  const r = 열림셈(s, 's1e02');
  if (!r.ok) return r;
  if (s.team) return { ...됨(기록), 처음: false, 값: { call: s.call, team: s.team, addr: s.addr } };
  const 정함 = 팀정하기({ call, picked });
  if (!정함.ok) return 거절('낼수없음', '부르는 말을 고르고, 「선배」면 팀도 골라야 낼 수 있어요.');
  const 값 = { call, team: 정함.team, addr: 정함.addr };
  return 됨(기록, 값, [], { 처음: true, 값: { ...값 } });
}

/** 화를 열 때(이어 하기와 다시 하기 포함). 2화~8화를 처음 열 때만 「화열기」 사건을 낸다. 열 수 없으면 거절. */
export function 화열기(기록, 화, { 때 } = {}) {
  화확인(화);
  때확인(때);
  const s = 상태(기록);
  const r = 열림셈(s, 화);
  if (!r.ok) return r;
  if (화 === 'after8' || 적힘(s.epOpen[화])) return 됨(기록);
  return 됨(기록, { epOpen: { [화]: 때 } }, [{ 종류: '화열기', 화, 때 }]);
}

/**
 * 처음 연 때를 더 이른 때로 당긴다. 갈린 두 기록을 합칠 때 다른 쪽이 더 먼저 열고 마친 화는, 마친 때를 적기 전에 그 이른 때를
 * 처음 연 때로 적어 마친 때가 연 때보다 앞서지 않게 한다(장 261217-LIFE-seoul-drama-ep3-play 검수 GB5).
 * 연 적이 있고 적힌 때보다 이를 때만 적고, 사건은 내지 않는다(그 화를 연 사건은 처음 열 때 이미 냈다). 연 적이 없는 화는 화열기가 연다. 열 수 없으면 거절.
 */
export function 처음연때당기기(기록, 화, { 때 } = {}) {
  화확인(화);
  때확인(때);
  const s = 상태(기록);
  const r = 열림셈(s, 화);
  if (!r.ok) return r;
  if (화 === 'after8' || !적힘(s.epOpen[화]) || 때 >= s.epOpen[화]) return 됨(기록);
  return 됨(기록, { epOpen: { [화]: 때 } });
}

/**
 * 처음 마친 때를 준 때로 맞춘다. 3화부터 처음 마친 때는 계정에 먼저 닿은 값이 남고 바뀌지 않는다(장 261217-LIFE-seoul-drama-ep3-play 저장 설계 검토).
 * 갈린 두 기록을 합칠 때 고른 쪽의 마친 때가 계정 쪽 값과 다르면 계정 쪽 값으로 맞추고(「이 기기」를 골라 이 기기의 때가 이르면 늦춰 맞춘다),
 * 옛 창이 지운 뒤 다른 곳에서 다시 마친 기록은 서버가 전에 확인해 준 처음 값으로 되돌린다. 그래서 이르든 늦든 받는다.
 * 마친 적이 있는 화만 맞추고(마친 적이 없는 화는 화마침이 적는다) 같은 때면 그대로다. 사건은 내지 않는다.
 * 처음 연 때보다 이를 수는 없어 그때는 거절한다(연 때를 먼저 처음연때당기기로 당긴다). 열 수 없으면 거절.
 */
export function 처음마친때맞추기(기록, 화, { 때 } = {}) {
  화확인(화);
  때확인(때);
  const s = 상태(기록);
  const r = 열림셈(s, 화);
  if (!r.ok) return r;
  if (화 === 'after8' || !적힘(s.epDone[화]) || 때 === s.epDone[화]) return 됨(기록);
  if (적힘(s.epOpen[화]) && 때 < s.epOpen[화]) return 거절('연때보다이름', '처음 마친 때는 처음 연 때보다 이를 수 없어요. 연 때를 먼저 당겨 주세요.');
  return 됨(기록, { epDone: { [화]: 때 } });
}

/**
 * 화 마침: 그 화의 마지막 장면을 처음 마칠 때 한 번(오디션에 붙고 떨어짐과 상관없이). 차례가 안 맞으면 거절한다.
 *   2화  지원서를 낸 뒤(지원서는 2화 마지막 장면보다 앞이다)
 *   5화  합격, 방 초대, 방 첫 대화, (아이돌 문) 멤버 색을 적은 뒤
 *   6화  6화 끝 밤의 방 장면 줄을 목록에 더한 뒤
 */
export function 화마침(기록, 화, { 때 } = {}) {
  화확인(화);
  때확인(때);
  const s = 상태(기록);
  const r = 열림셈(s, 화);
  if (!r.ok) return r;
  if (적힘(s.epDone[화])) return 됨(기록);
  if (화 === 's1e02' && !s.team) return 거절('지원서없음', '2화 지원서를 낸 뒤에 2화 마침을 적어요.');
  if (화 === 's1e05') {
    const 다음 = 오화다음셈(s);
    const 없음 = { 합격: '합격없음', 방초대: '초대없음', 방첫대화: '첫대화없음', 멤버색: '멤버색없음' };
    if (다음 !== '마침') return 거절(없음[다음], `5화는 ${오화차례.join(', ')} 차례로 적어요. 아직 ${다음}이 없어요.`);
  }
  if (화 === 's1e06' && !적힘(s.roomScenes[방장면.육화])) return 거절('6화줄없음', '6화 끝 밤의 방 장면 줄을 목록에 더한 뒤에 6화 마침을 적어요.');
  return 됨(기록, { epDone: { [화]: 때 } });
}

/**
 * 5화 최종 심사 합격: 그때의 꿈을 door로 한 번 적는다(꿈 바꾸기가 닫힌다). 다리 한 줄은 합격다리로 묻는다.
 * 첫판('idol'|'actor')은 첫 오디션을 본 꿈이다. 1급 합격 기록(auditionDoor)이 없으면 auditionDoor를 첫판으로, door를 지금 꿈으로 한 번에 적어
 * 불변식(door가 있으면 auditionDoor도 있다)을 지킨다(장 261219-LIFE-seoul-drama-ep4-5-play 「정해진 결정과 어긋나는 곳」 2번). 1급 응시 기록은 지어 적지 않는다.
 * 첫판은 부르는 쪽이 정한다(2화 첫 오디션의 꿈 firstAudition.dream, 그것이 없으면 지금 꿈). 이 모듈은 그 칸을 읽지 않는다.
 * 1급 합격 기록이 있으면 첫판을 보지 않고 지금처럼 그것을 쓴다. 1급 기록도 첫판도 없으면 「일급없음」이다.
 */
export function 합격(기록, { 첫판 = null } = {}) {
  if (첫판 !== null && !문들.includes(첫판)) throw new TypeError(`첫판은 idol, actor 가운데 하나다: ${첫판}`);
  const s = 상태(기록);
  const r = 열림셈(s, 's1e05');
  if (!r.ok) return r;
  if (s.door) return 됨(기록);
  if (!s.team) return 거절('지원서없음', '지원서를 낸 기록이 없어요.');
  if (s.auditionDoor) return 됨(기록, { door: 지금꿈(s) });
  if (첫판 === null) return 거절('일급없음', '1급 오디션을 붙은 기록도 첫 오디션의 꿈도 없어요.');
  return 됨(기록, { auditionDoor: 첫판, door: 지금꿈(s) });
}

/**
 * 5화의 합격 뒤 쓰기(방 초대, 방 첫 대화)의 앞 차례: 5화가 열리고 합격(door)이 있고, door를 적을 때 함께 있어야 하는 team과 auditionDoor가 있다.
 * door만 남은 망가진 기록에서 초대 시각과 사건을 새로 만들지 않는다(검수 GA12).
 */
function 합격뒤셈(s) {
  if (!s.door) return 거절('합격없음', '5화 최종 심사에 붙은 뒤에 방 초대가 와요.');
  const r = 열림셈(s, 's1e05');
  if (!r.ok) return r;
  if (!s.team || !s.auditionDoor) return 거절('기록어김', '합격 기록에 지원서나 1급 합격이 빠져 있어요.');
  return 열림;
}

/** 5화 방 초대를 열 때. 처음 한 번만 「방초대」 사건을 낸다. */
export function 방초대열기(기록, { 때 } = {}) {
  때확인(때);
  const s = 상태(기록);
  const r = 합격뒤셈(s);
  if (!r.ok) return r;
  if (적힘(s.roomInvite)) return 됨(기록);
  return 됨(기록, { roomInvite: 때 }, [{ 종류: '방초대', 화: 's1e05', 때 }]);
}

function 모범값(모범대사, 줄) {
  if (typeof 모범대사 !== 'function') throw new TypeError('학생 줄이 있는 방 장면에는 모범대사(줄 → 학생 칸으로 펼친 모범 대사) 함수가 있어야 한다');
  const 값 = 모범대사(줄);
  if (typeof 값 !== 'string' || !값.trim()) throw new TypeError(`${줄.id}의 모범 대사가 비었다`);
  if (값.includes('{호칭}')) throw new TypeError(`${줄.id}의 모범 대사에 호칭 자리가 남았다: ${값}`);
  return 값;
}

/**
 * 화 안의 방 장면을 마칠 때(그 장면의 마지막 줄이 보인 때). 처음 마칠 때만 그 장면의 방 줄을 대본 차례로 목록 끝에 한꺼번에 더한다.
 *   s1e05.room  방 첫 대화를 마친 때다. 합격과 방 초대 뒤에만 되고, 「방첫대화」 사건을 낸다.
 *   s1e06.room  6화 끝 밤. 6화가 열렸고 방에 들어온 뒤에만 된다.
 * 학생 줄의 값은 모범대사(줄)이다. 부르는 쪽이 학생 칸(door, team, addr)으로 펼친 모범 대사를 내는 함수를 넘긴다(판정기의 칸 펼치기).
 * 받아 적은 답은 이 함수가 받지 않으므로 목록에 들어갈 수 없다. 장면 도중에 나가면 부르지 않는다(아무것도 더하지 않는다).
 * 차례 검사(합격, 방 초대, 6화 열림, 방 첫 대화)는 이미 마친 장면이든 아니든 먼저 본다(검수 A6).
 * 목록에 든 그 장면의 줄을 대본 차례로 다시 세우고 빠진 줄만 채운다(검수 GA9, 1209-2 GA3, GA14). 규칙은 완료 표시가 있든 없든 하나다.
 *   그 장면의 줄은 그 가운데 첫 줄이 있던 자리에(하나도 없으면 목록 끝에) 대본 차례로 모인다. 있던 줄은 그대로 쓰고, 다른 쪽의 줄과 읽지 못하는 줄은
 *   지우지 않고 제 차례대로 둔다. 채운 줄의 때는 완료 표시가 있으면 그 때, 없으면 이번 때다.
 *   사건은 채운 줄이 있을 때만 낸다. 줄 전부와 표시와 사건은 적기가 한 번에 저장하므로 줄이 다 있으면 이미 낸 사건이고, 줄이 빠졌으면 사건도 빠졌을 수 있다.
 *   이미 간 사건이 다시 가도 받는 쪽이 한 번만 센다(차례 약속 ④, 1210-3 GA3).
 * 이미 다 맞으면 빈 patch다. 줄을 채운 목록이 목록한도를 넘으면 거절한다(GA13).
 */
export function 방장면마침(기록, 촬영일, { 모범대사, 때 } = {}) {
  const 장면 = 방장면줄(촬영일);
  때확인(때);
  const s = 상태(기록);
  if (장면.id === 방장면.오화) {
    const r = 합격뒤셈(s);
    if (!r.ok) return r.까닭 === '합격없음' ? 거절('합격없음', '5화 최종 심사에 붙은 뒤에 방 첫 대화가 있어요.') : r;
    if (!적힘(s.roomInvite)) return 거절('초대없음', '방 초대를 연 뒤에 방 첫 대화를 마쳐요.');
  } else {
    const r = 열림셈(s, 's1e06');
    if (!r.ok) return r;
    if (!적힘(s.roomScenes[방장면.오화])) return 거절('첫대화없음', '5화 방 첫 대화를 마친 뒤에 6화 방 장면이 있어요.');
  }
  const 표시 = s.roomScenes[장면.id], 목록 = 원목록(원(기록).room);
  const 차례 = new Map(장면.줄들.map((줄, i) => [줄.id, i]));
  const 장면줄인가 = e => { const 줄 = 방줄읽기(e); return 줄?.쪽 === 이장쪽 && 차례.has(줄.id); };
  const 있던줄 = 목록.filter(장면줄인가), 있던ids = new Set(있던줄.map(e => e.id));
  const 새줄 = 장면.줄들.filter(줄 => !있던ids.has(줄.id))
    .map(줄 => ({ 쪽: 이장쪽, id: 줄.id, 때: 표시 ?? 때, 값: 줄.누가 === '학생' ? 모범값(모범대사, 줄) : null }));
  const 세운줄 = [...있던줄, ...새줄].sort((a, b) => 차례.get(a.id) - 차례.get(b.id));
  const 첫자리 = 있던줄.length ? 목록.findIndex(장면줄인가) : 목록.length;
  const room = [...목록.slice(0, 첫자리), ...세운줄, ...목록.slice(첫자리).filter(e => !장면줄인가(e))];
  if (새줄.length && 바이트(room) > 목록한도) return 거절('목록가득', `방 메시지 목록이 ${목록한도}바이트를 넘어요.`);
  const 바뀐것 = room.some((e, i) => e !== 목록[i]) ? { room } : {};
  const 사건 = 새줄.length && 장면.id === 방장면.오화 ? [{ 종류: '방첫대화', 화: 's1e05', 때: 표시 ?? 때 }] : [];
  if (적힘(표시)) return 됨(기록, 바뀐것, 사건);
  if (!새줄.length) return 됨(기록, { ...바뀐것, roomScenes: { [장면.id]: 세운줄[0].때 } });
  return 됨(기록, { ...바뀐것, roomScenes: { [장면.id]: 때 } }, 사건);
}

/**
 * 5화 방 초대와 방 첫 대화의 때를 부르는 쪽이 정한 처음 때로 맞춘다: 두 기기가 따로 적어 갈린 기록에서 이른 때가 남게 저장 통로가 쓴다(season1-host.mjs의 joinBack).
 * 이미 적힌 칸만 바꾸고 없는 칸은 채우지 않는다. 방 첫 대화의 때를 옮기면 그때 적은 방 줄의 때도 함께 옮긴다. 사건은 내지 않는다.
 */
export function 처음합류때맞추기(기록, { 방초대 = null, 방첫대화 = null } = {}) {
  for (const 때 of [방초대, 방첫대화]) if (때 !== null) 때확인(때);
  const s = 상태(기록), 표시 = s.roomScenes[방장면.오화], patch = {};
  if (방초대 !== null && 적힘(s.roomInvite) && s.roomInvite !== 방초대) patch.roomInvite = 방초대;
  if (방첫대화 !== null && 적힘(표시) && 표시 !== 방첫대화) {
    patch.roomScenes = { [방장면.오화]: 방첫대화 };
    patch.room = 원목록(원(기록).room).map(e => (방줄읽기(e)?.쪽 === 이장쪽 && e.때 === 표시 ? { ...e, 때: 방첫대화 } : e));
  }
  return 됨(기록, patch);
}

/**
 * 5화를 마치지 않은 기록에서 합류(문, 첫 문, 방 초대, 방 첫 대화와 그때의 방 줄, 멤버 색)를 비운다. 두 기기가 서로 다른 꿈으로 갈린 채 다른 쪽만 5화를 마쳤을 때,
 * 저장 통로가 그 마친 한 벌을 적기 바로 앞에 쓴다(season1-host.mjs의 joinBack). 마친 기록은 비우지 않는다. 1급 합격 기록으로 적힌 첫 문은 남긴다. 사건은 내지 않는다.
 */
export function 합류비우기(기록) {
  const s = 상태(기록), 목록 = 원목록(원(기록).room), 오화줄 = e => { const 줄 = 방줄읽기(e); return 줄?.쪽 === 이장쪽 && String(줄.id).startsWith('s1e05-'); };
  if (적힘(s.epDone.s1e05)) return 거절('이미마침', '5화를 마친 기록의 합류는 비우지 않아요.');
  if (!s.door) return 됨(기록);
  return 됨(기록, {
    door: null, ...(붙은회차(s, '1급') ? {} : { auditionDoor: null }),
    ...(적힘(s.roomInvite) ? { roomInvite: null } : {}), ...(s.memberColor ? { memberColor: null } : {}),
    ...(적힘(s.roomScenes[방장면.오화]) ? { roomScenes: { [방장면.오화]: null } } : {}), ...(목록.some(오화줄) ? { room: 목록.filter(e => !오화줄(e)) } : {}),
  });
}

/** 아이돌 문의 멤버 색(id). 방 첫 대화 뒤 한 번만 고르고, 고른 뒤 같은 색은 그대로, 다른 색은 거절한다. 배우 문은 거절한다. */
export function 멤버색고르기(기록, 색) {
  const s = 상태(기록);
  if (!s.door) return 거절('합격없음', '5화 최종 심사에 붙은 뒤에 멤버 색을 골라요.');
  if (s.door !== 'idol') return 거절('배우문', '배우 문은 멤버 색을 고르지 않아요.');
  if (!적힘(s.roomScenes[방장면.오화])) return 거절('첫대화없음', '방 첫 대화를 마친 뒤에 멤버 색을 골라요.');
  if (!s.team) return 거절('지원서없음', '지원서를 낸 기록이 없어요.');
  if (!고를멤버색(s.team).some(c => c.id === 색)) return 거절('모르는색', `이 팀이 고를 수 있는 색이 아니에요: ${색}`);
  if (s.memberColor) return s.memberColor === 색 ? 됨(기록) : 거절('이미고름', '멤버 색은 한 번 고르면 바꾸지 않아요.');
  return 됨(기록, { memberColor: 색 });
}

/**
 * 5화에서 고른 고친 대사(줄 id 하나). 5화가 열린 뒤에만 적는다. 5화를 다시 하며 다른 줄을 고르거나 6화부터 8화에서 「다른 대사였어요」로 고치면 바뀐다.
 * 이야기의 갈래를 정하지 않는 값이라 다른 결정(합격, 멤버 색)과 달리 다시 적을 수 있다.
 */
export function 고친대사고르기(기록, id) {
  const s = 상태(기록);
  const r = 열림셈(s, 's1e05');
  if (!r.ok) return r;
  if (!고친대사들.includes(id)) return 거절('모르는대사', `고친 대사 셋 가운데 하나가 아니에요: ${id}`);
  return s.ownLine === id ? 됨(기록) : 됨(기록, { ownLine: id });
}

/** 촬영 전 마침: 6화 마침 뒤 「촬영 전」 장면의 마지막 줄을 처음 볼 때 한 번. 이미 있으면 다시 적지 않는다. */
export function 촬영전마침(기록, { 때 } = {}) {
  때확인(때);
  const s = 상태(기록);
  const r = 열림셈(s, 's1e06');
  if (!r.ok) return r;
  if (!적힘(s.epDone.s1e06)) return 거절('6화안마침', '6화를 마친 뒤에만 촬영 전 마침을 적어요.');
  if (적힘(s.preShoot)) return 됨(기록);
  return 됨(기록, { preShoot: 때 });
}

/**
 * 이어지는 장이 방 메시지 목록에 줄을 더하는 자리. 쪽은 그 장의 이름(이장쪽이 아닌 짧은 이름), 값은 그 장이 정한 꼴(JSON)이고 받은 그대로 적는다.
 * 방 첫 대화를 마치지 않은 학생에게는 거절한다(그 장은 방에 들어온 때부터 날을 센다).
 * 같은 쪽, id, 때의 줄이 이미 있으면 다시 더하지 않는다(응답을 못 받고 다시 보낸 요청, 검수 GA11). 값까지 같으면 빈 patch, 값이 다르면 거절이다.
 * 값은 JSON 값으로 견준다(객체의 키 차례는 보지 않고 배열의 차례는 본다, 1209-2 GA4).
 * 6화 끝 밤의 방 장면을 아직 마치지 않았으면 그 장면 줄이 들어갈 자리(장면자리)를 남기고 한도를 센다(이어지는 장의 줄 때문에 6화를 마치지 못하지 않게, GA13).
 */
export function 줄더하기(기록, { 쪽, id, 값 = null, 때 } = {}) {
  if (!쪽인가(쪽) || 쪽 === 이장쪽) throw new TypeError(`줄더하기의 쪽은 이장쪽(${이장쪽})이 아닌 짧은 이름이다: ${쪽}`);
  if (!줄id인가(id)) throw new TypeError(`줄 id 꼴이 아니다: ${id}`);
  때확인(때);
  let 글;
  try { 글 = JSON.stringify(값); } catch { 글 = undefined; }
  if (typeof 글 !== 'string') throw new TypeError('값은 JSON으로 적을 수 있어야 한다');
  if (new TextEncoder().encode(글).length > 값한도) throw new TypeError(`값은 ${값한도}바이트를 넘지 않는다`);
  const s = 상태(기록);
  if (!적힘(s.roomScenes[방장면.오화])) return 거절('방에없음', '방 첫 대화를 마친 학생에게만 줄을 더해요.');
  const 같은줄 = s.room.find(e => e.쪽 === 쪽 && e.id === id && e.때 === 때);
  if (같은줄) return 키차례글(같은줄.값) === 키차례글(JSON.parse(글)) ? 됨(기록) : 거절('같은줄', '같은 쪽, 같은 id, 같은 때의 줄이 다른 값으로 이미 있어요.');
  const room = [...원목록(원(기록).room), { 쪽, id, 때, 값: JSON.parse(글) }];
  const 한도 = 적힘(s.roomScenes[방장면.육화]) ? 목록한도 : 목록한도 - 장면자리;
  if (바이트(room) > 한도) return 거절('목록가득', `방 메시지 목록이 ${한도}바이트를 넘어요.`);
  return 됨(기록, { room });
}

// ── 쓰기: 승급 오디션 응시 기록 ────────────────────────────────────────────

function 은행읽기(은행, 자리, 판) {
  if (!객체(은행) || !가진(은행, 판)) throw new TypeError(`은행에 ${판} 판이 없다(꼴: {판키: [[id,id] ×4]})`);
  const 모두 = [];
  for (const 키 of 오디션자리[자리].판.filter(k => 가진(은행, k))) {
    const 벌들 = 은행[키];
    if (!Array.isArray(벌들) || 벌들.length !== 4 || !벌들.every(b => id목록(b, 2))) throw new TypeError(`은행 ${키} 판은 벌 넷, 벌마다 물음 줄 id 둘이어야 한다`);
    모두.push(...벌들.flat());
  }
  if (new Set(모두).size !== 모두.length) throw new TypeError('은행의 물음 줄 id가 겹친다(한 판의 여덟, 두 판이면 열여섯이 모두 달라야 한다)');
  return 은행[판].map(b => [...b]);
}
function 묶음읽기(묶음) {
  if (!객체(묶음)) throw new TypeError('문항묶음은 { 읽기:[id…], 듣기:[id…] }이어야 한다');
  for (const 능력 of 문항능력) {
    const ids = 묶음[능력];
    if (!Array.isArray(ids) || ids.length < 3 || !ids.every(줄id인가) || new Set(ids).size !== ids.length) throw new TypeError(`문항묶음.${능력}은 서로 다른 문항 id 셋 이상이어야 한다`);
  }
  return 묶음;
}
function 벌고르기(회차들, 판) {
  const 같은판 = 회차들.filter(a => a.판 === 판);
  const 쓴순서 = [];
  for (const a of 같은판) if (!쓴순서.includes(a.벌)) 쓴순서.push(a.벌);
  const 안쓴 = [1, 2, 3, 4].find(b => !쓴순서.includes(b));
  if (안쓴) return { 벌: 안쓴, 벌다시: false };
  const n = 같은판.filter(a => a.벌다시).length;
  return { 벌: 쓴순서[n % 쓴순서.length], 벌다시: true };
}
function 문항정하기(능력, 회차들, 묶음, 고르기, 자리) {
  const 쓴 = new Set(회차들.flatMap(a => a[능력]));
  const 남은 = 묶음[능력].filter(id => !쓴.has(id));
  if (남은.length >= 3) {
    if (typeof 고르기 !== 'function') throw new TypeError('남은 문항을 고를 문항고르기(Core)가 없다');
    const 고른 = 고르기({ 자리, 능력, 남은: [...남은], 개수: 3 });
    if (!Array.isArray(고른) || 고른.length !== 3 || new Set(고른).size !== 3 || !고른.every(id => 남은.includes(id))) {
      throw new TypeError(`문항고르기가 남은 ${능력} 문항 가운데 서로 다른 셋을 내지 않았다`);
    }
    return { ids: [...고른], 새것: true };
  }
  const 새회차 = 회차들.filter(a => a.새문항[능력]);
  if (!새회차.length) throw new TypeError(`${능력} 문항묶음이 셋보다 적다`);
  const n = 회차들.filter(a => !a.새문항[능력]).length;
  return { ids: [...새회차[n % 새회차.length][능력]], 새것: false };
}
/**
 * 저장된 auditions 배열에서 a가 읽혀 나온 그 줄만 고친다(GA4). 고침은 바뀐 것만 담고(맵 칸은 { id: 바뀐 것 }), 덧쓰기가 그 줄에 더한다.
 * 다른 줄(망가진 응시 포함), 그 줄의 모르는 키, 지금과 답 속의 모르는 키(출처 같은 것)는 그대로 둔다.
 */
function 회차고침(기록, a, 고침, 더 = {}) {
  const 자리 = 응시원자리.get(a), 원래들 = 원목록(원(기록).auditions), 새 = 덧쓰기(원래들[자리], 고침);
  if (새 === 꼴다름) return 거절('망가진값', `저장된 ${a.자리} 응시의 값 꼴이 달라 덮어쓰지 않아요.`);
  return 됨(기록, { auditions: 원래들.map((x, i) => (i === 자리 ? 새 : x)), ...더 });
}
/** 회차 하나를 고치는 쓰기의 대상: 그 자리의 끝나지 않은 회차가 요청을 낸 회차일 때만(GA5). { a } 또는 { 거절 }. */
function 요청회차(s, 자리, 회차) {
  const a = 안끝난회차(s, 자리);
  if (!a) return { 거절: 거절('회차없음', '이 자리에 끝나지 않은 회차가 없어요.') };
  if (a.회차 !== 회차) return { 거절: 거절('다른회차', '지금 열린 회차가 아닌 다른 회차에서 온 요청이라 적지 않아요.') };
  return { a };
}
/**
 * 답, 도움, 첫 시도, 뺀 시도는 이 회차에서 연 적이 있는 문항이나 물음(연것)에만 적는다. 막이 지난 뒤에 늦게 와도 받고, 열지 않은 것이면 「안연문항」으로
 * 거절한다(검수 GA7, 1209-2 GA2, GA13, A2). 이미 적힌 것을 다시 보낸 요청은 이 검사 전에 빈 patch로 끝난다.
 */
const 안연것 = (a, 막, 물음) => (a.연것[막능력[막]].includes(물음) ? null : 거절('안연문항', '아직 열지 않은 문항이나 물음에는 적지 않아요.'));
/**
 * 새 회차 번호: 저장된 줄에서 셈하지 않고 53비트 정수를 무작위로 뽑는다. 줄이 번호를 잃거나 잘못 적혀도 낸 적 있는 번호가 다시 나오지 않으므로,
 * 끝난 회차에서 늦게 온 요청이 새 회차의 번호와 맞지 않는다. 남은 번호에서 다음 번호를 셈하던 방식은 세 회차 잇달아 겹치는 길이 나와 버렸다
 * (검수 A5, 1209-2 GA10, GA12, 1210-3 GA2, 1210-4 GA1, 1210-5 GA1, GA4).
 */
function 새회차번호() {
  const [위, 아래] = globalThis.crypto.getRandomValues(new Uint32Array(2));
  return (위 % 2 ** 21) * 2 ** 32 + 아래 || 1;
}

/**
 * 응시 시작: 자리 규칙이 첫응시나 재오디션길일 때만 된다(끝나지 않은 회차는 잇고, 붙은 자리는 지나가며, 3급은 촬영 전 마침 뒤에만).
 * 판은 그때 꿈(①, ⑦) 또는 '공통', 벌은 은행 차례, 읽기·듣기 문항은 문항묶음에서 Core(문항고르기)가 고른 셋이나 첫 회차부터 다시.
 *   은행        { 판키: [[물음 id, 물음 id] ×4] }   그 자리의 대본 꿈.판.<키>.물음벌 꼴 그대로(계약 6)
 *   문항묶음    { 읽기: [id…12], 듣기: [id…12] }    그 자리에 따로 묶은 문항
 *   문항고르기  ({ 자리, 능력, 남은, 개수 }) → [id ×개수]   남은 가운데 처음 보는 것을 Core가 고른다(남은 것이 셋보다 적으면 부르지 않는다)
 */
export function 응시시작(기록, 자리, { 은행, 문항묶음, 문항고르기, 때 } = {}) {
  자리확인(자리);
  때확인(때);
  const s = 상태(기록);
  const 열것 = 자리에서열것(기록, 자리);
  if (열것.열것 === '닫힘') return 거절(열것.까닭, 열것.글);
  if (열것.열것 === '촬영전장면') return 거절('촬영전없음', '촬영 전 장면을 마친 뒤에 촬영하는 날 오디션을 시작해요.');
  if (열것.열것 === '지나감') return 거절('이미붙음', '이미 붙은 자리예요. 붙은 결과만 보이고 지나가요.');
  if (열것.열것 === '잇기') return 거절('끝나지않은회차', '끝나지 않은 회차가 있어요. 그 회차를 이어요.');
  const 판 = 오디션자리[자리].판.length === 1 ? 오디션자리[자리].판[0] : 문판[지금꿈(s)];
  const 벌들 = 은행읽기(은행, 자리, 판);
  묶음읽기(문항묶음);
  const 회차들 = s.auditions.filter(a => a.자리 === 자리);
  const { 벌, 벌다시 } = 벌고르기(회차들, 판);
  const 읽기 = 문항정하기('읽기', 회차들, 문항묶음, 문항고르기, 자리);
  const 듣기 = 문항정하기('듣기', 회차들, 문항묶음, 문항고르기, 자리);
  // 이번 회차에 고른 여덟만 본다. 고르지 않은 후보끼리 겹치는 것은 막지 않는다(1210-4 GA2)
  const 여덟 = [...벌들[벌 - 1], ...읽기.ids, ...듣기.ids], 겹침 = 여덟.filter((id, i) => 여덟.indexOf(id) !== i);
  if (겹침.length) throw new TypeError(`이번 회차의 여덟 문항과 물음에 같은 id가 있다: ${겹침.join(', ')}`);
  const 응시 = {
    자리, 판, 회차: 새회차번호(), 벌, 벌물음: 벌들[벌 - 1], 벌다시, 읽기: 읽기.ids, 듣기: 듣기.ids,
    새문항: { 읽기: 읽기.새것, 듣기: 듣기.새것 }, 칸규칙: 1, 지금: { 막: 1, 물음: null }, 연것: { 읽기: [], 말하기: [], 듣기: [] },
    말하기: {}, 읽기답: {}, 듣기답: {}, 시작: 때, 끝: null, 결과: null, 칸: null,
  };
  return 됨(기록, { auditions: [...원목록(원(기록).auditions), 응시] }, [], { 응시 });
}

/**
 * 다음 막이나 물음으로 넘어갈 때 지금 자리를 고쳐 적고, 문항이나 물음이면 연 것(연것)에 더한다. 회차는 요청을 낸 회차다.
 * 물음은 그 막의 문항 · 물음 줄 id나 null(막의 처음)이다. 열 수 있는 것은 아직 열지 않은 것 가운데 바로 다음 하나뿐이고, 막의 처음은 앞 막의 문항을 모두 연
 * 뒤에만 간다(막의 처음을 거치지 않고 첫 문항으로 바로 가도 된다). 그보다 뒤면 「건너뜀」, 이미 지난 자리면 「뒤로」다.
 * 답하지 않고 넘어가는 것은 되고, 끝낼 때 안낸것으로 알린다.
 */
export function 막이동(기록, 자리, { 회차, 막, 물음 = null } = {}) {
  자리확인(자리);
  if (![1, 2, 3].includes(막)) throw new TypeError('막은 1, 2, 3 가운데 하나다');
  회차확인(회차);
  const s = 상태(기록), { a, 거절: 안됨 } = 요청회차(s, 자리, 회차);
  if (안됨) return 안됨;
  if (물음 !== null && !막목록(a, 막).includes(물음)) return 거절('모르는물음', '이 회차의 그 막에 없는 문항이나 물음이에요.');
  if (막 === a.지금.막 && 물음 === a.지금.물음) return 됨(기록);
  const 다음 = 연수(a) + (물음 === null ? 0 : 1), 새자리 = 차례수(a, 막, 물음);
  if (새자리 < 다음) return 거절('뒤로', '지난 막이나 물음으로 돌아가 적지 않아요.');
  if (새자리 > 다음) return 거절('건너뜀', '앞 문항이나 물음을 연 뒤에 하나씩 넘어가요.');
  if (물음 === null) return 회차고침(기록, a, { 지금: { 막, 물음 } });
  // 저장된 표시에 하나만 더한다. 읽기가 건너뛰어 거른 표시도 지우지 않는다(1210-3 GA4)
  const 능력 = 막능력[막], 있던 = 원목록(원목록(원(기록).auditions)[응시원자리.get(a)]?.연것?.[능력]);
  return 회차고침(기록, a, { 지금: { 막, 물음 }, 연것: { [능력]: 있던.includes(물음) ? 있던 : [...있던, 물음] } });
}

/** 말하기 물음 칸 하나를 고친다. 고침(지금 칸)은 바뀐 것만 담은 객체를 내거나, 이미 적혀 바꿀 것이 없으면 null을 낸다. */
function 물음칸쓰기(기록, 자리, 회차, 물음, 고침) {
  const s = 상태(기록), { a, 거절: 안됨 } = 요청회차(s, 자리, 회차);
  if (안됨) return 안됨;
  if (!a.벌물음.includes(물음)) return 거절('모르는물음', '이 회차의 벌에 없는 물음이에요.');
  // 물음 id가 toString 같은 Object.prototype의 이름이어도 상속 값을 읽지 않는다(GA9).
  const 바뀐것 = 고침(가진(a.말하기, 물음) ? a.말하기[물음] : {});
  if (!바뀐것) return 됨(기록);
  const 어김 = 안연것(a, 2, 물음);
  if (어김) return 어김;
  return 회차고침(기록, a, { 말하기: { [물음]: 바뀐것 } });
}

/** 물음의 도움: 통역을 부르거나 정답 글(모범, 열쇠말, 빠진 말)이 나온 그 순간(답을 내기 전이라도). 종류마다 처음 한 번만 적는다. */
export function 도움적기(기록, 자리, 물음, 종류, { 회차, 때 } = {}) {
  자리확인(자리);
  때확인(때);
  if (!도움종류.includes(종류)) throw new TypeError(`도움 종류는 ${도움종류.join(', ')} 가운데 하나다: ${종류}`);
  회차확인(회차);
  return 물음칸쓰기(기록, 자리, 회차, 물음, 칸 => (적힘(칸[종류]) ? null : { [종류]: 때 }));
}

/**
 * 물음의 첫 시도: 판정이 난 순간 맞음과 엔진의 혼자 해냄을 적는다. 그 회차 그 물음의 첫 판정 하나만 적고 뒤의 시도(다시 말한 시도)는 적지 않는다.
 * 판정을 보류한 시도(맞음 null)는 기회를 쓰지 않아 적지 않는다.
 */
export function 첫시도적기(기록, 자리, 물음, { 회차, 맞음, 혼자해냄 = false, 때 } = {}) {
  자리확인(자리);
  회차확인(회차);
  if (맞음 === null) return 물음칸쓰기(기록, 자리, 회차, 물음, () => null);
  if (typeof 맞음 !== 'boolean') throw new TypeError('맞음은 true, false이고 판정 보류면 null이다');
  때확인(때);
  return 물음칸쓰기(기록, 자리, 회차, 물음, 칸 => (객체(칸.첫시도) ? null : { 첫시도: { 맞음, 혼자해냄: 혼자해냄 === true, 때 } }));
}

/** 「제가 한 말과 달라요」로 시도를 뺀 순간. 맞음으로 판정이 난 뒤에 뺐어도 그 물음은 그 회차에 칸을 채우지 않는다. 처음 한 번만 적는다. */
export function 시도빼기(기록, 자리, 물음, { 회차, 때 } = {}) {
  자리확인(자리);
  때확인(때);
  회차확인(회차);
  return 물음칸쓰기(기록, 자리, 회차, 물음, 칸 => (적힘(칸.뺌) ? null : { 뺌: 때 }));
}

/** 읽기, 듣기 문항의 답: 판정이 난 순간 그 회차 그 문항의 첫 답만 적는다. 연 적이 있는 문항의 답만 새로 적는다(안연것). */
export function 문항답적기(기록, 자리, 능력, 문항, { 회차, 맞음, 때 } = {}) {
  자리확인(자리);
  때확인(때);
  if (!문항능력.includes(능력)) throw new TypeError(`능력은 ${문항능력.join(', ')} 가운데 하나다: ${능력}`);
  if (typeof 맞음 !== 'boolean') throw new TypeError('맞음은 true, false다');
  회차확인(회차);
  const s = 상태(기록), { a, 거절: 안됨 } = 요청회차(s, 자리, 회차);
  if (안됨) return 안됨;
  if (!a[능력].includes(문항)) return 거절('모르는문항', '이 회차에 없는 문항이에요.');
  const 칸이름 = 능력 === '읽기' ? '읽기답' : '듣기답';
  // 문항 id가 toString 같은 Object.prototype의 이름이어도 상속 함수를 적힌 답으로 읽지 않는다(GA9).
  if (가진(a[칸이름], 문항)) return 됨(기록);
  const 어김 = 안연것(a, 능력 === '읽기' ? 1 : 3, 문항);
  if (어김) return 어김;
  return 회차고침(기록, a, { [칸이름]: { [문항]: { 맞음, 때 } } });
}

/**
 * 응시 끝: 마지막 듣기 문항까지 연 회차의 칸을 세어 붙음이나 떨어짐을 적는다. 1급에 처음 붙으면 auditionDoor를 함께 적는다.
 * 읽기와 듣기 여섯 문항의 답, 말하기 두 물음의 첫 시도가 모두 적혀야 한다. 하나라도 없으면 「답남음」으로 거절하고 남은(id 목록)을 돌려준다. 저장이 늦은
 * 답을 두고 결과를 적으면 뒤에 온 답은 받을 회차가 없다(검수 GA8, 1209-2 GA7). 학생이 정말 내지 않은 것(판정이 끝내 보류된 물음 포함)은
 * 부르는 쪽이 안낸것(id 목록)으로 알린다. 안낸것은 틀린 답처럼 칸을 채우지 않고, 이미 답이 적힌 id가 들어 있으면 그 답을 센다.
 */
export function 응시끝(기록, 자리, { 회차, 때, 안낸것 = [] } = {}) {
  자리확인(자리);
  때확인(때);
  회차확인(회차);
  if (!Array.isArray(안낸것)) throw new TypeError('안낸것은 학생이 내지 않은 문항이나 물음 id의 목록이다');
  const s = 상태(기록), { a, 거절: 안됨 } = 요청회차(s, 자리, 회차);
  if (안됨) return 안됨;
  const 모두 = [...a.읽기, ...a.벌물음, ...a.듣기];
  const 모름 = 안낸것.filter(id => !모두.includes(id));
  if (모름.length) throw new TypeError(`안낸것에 이 회차에 없는 문항이나 물음이 있다: ${모름.join(', ')}`);
  if (a.지금.막 !== 3) return 거절('막3전', '마지막 막(듣기)에 닿은 뒤에 끝을 적어요.');
  if (연수(a) < 모두.length) return 거절('듣기남음', '마지막 듣기 문항까지 연 뒤에 끝을 적어요.');
  const 남은 = [
    ...a.읽기.filter(id => !가진(a.읽기답, id)), ...a.벌물음.filter(id => !(가진(a.말하기, id) && 객체(a.말하기[id].첫시도))), ...a.듣기.filter(id => !가진(a.듣기답, id)),
  ].filter(id => !안낸것.includes(id));
  if (남은.length) return { ...거절('답남음', '아직 적히지 않은 답이 있어요. 답을 적거나 안낸것으로 알린 뒤에 끝을 적어요.'), 남은 };
  const 칸 = 칸셈(a), 결과 = 칸.읽기 && 칸.듣기 && 칸.말하기 ? '붙음' : '떨어짐';
  const 더 = 자리 === '1급' && 결과 === '붙음' && !s.auditionDoor ? { auditionDoor: 판문[a.판] } : {};
  const r = 회차고침(기록, a, { 끝: 때, 결과, 칸 }, 더);
  return r.ok ? { ...r, 결과, 칸 } : r;
}

// ── 저장: 최신 저장값에서 셈해 저장하기 ─────────────────────────────────────

const 쓰기함수들 = new Set([
  부스부르는말, 꿈바꾸기, 지원서내기, 화열기, 처음연때당기기, 화마침, 처음마친때맞추기, 합격, 방초대열기, 방장면마침, 처음합류때맞추기, 합류비우기, 멤버색고르기, 고친대사고르기, 촬영전마침, 줄더하기,
  응시시작, 막이동, 도움적기, 첫시도적기, 시도빼기, 문항답적기, 응시끝,
]);
/** 비교 쓰기가 판이 어긋나 거절될 때 다시 읽어 셈하는 횟수(처음 한 번 + 다시 한 번). */
const 셈횟수 = 2;

function 저장소확인(저장소) {
  if (!객체(저장소) || typeof 저장소.읽기 !== 'function' || typeof 저장소.쓰기 !== 'function') throw new TypeError('저장소는 { 읽기, 쓰기, 판 } 함수 셋을 가진 객체다');
  if (typeof 저장소.판 !== 'function') throw new TypeError('저장소에는 지금 판 번호를 내는 판 함수가 있어야 한다(없으면 다른 탭의 쓰기를 덮는 것을 막지 못한다)');
}
/**
 * 저장소에서 읽고 셈(기록)으로 patch를 만들어 저장한다. 읽기 전 판을 쓰기에 넘기고({ 판 }), 저장소가 그 판이 지금 판과
 * 다르다고 false를 돌려주면 다시 읽어 한 번 더 셈한다. 그래도 어긋나면 저장하지 않고 「저장충돌」로 거절한다.
 */
function 셈해저장(저장소, 셈) {
  for (let 번 = 0; 번 < 셈횟수; 번 += 1) {
    const 판 = 저장소.판();
    const 기록 = 저장소.읽기();
    const r = 셈(기록);
    if (!r.ok || !Object.keys(r.patch).length) return r;
    if (저장소.쓰기(r.patch, { 판 }) !== false) return r;
  }
  return 거절('저장충돌', '다른 곳에서 같은 기록을 먼저 고쳐 이번 쓰기를 저장하지 못했어요. 다시 해 주세요.');
}

/**
 * 저장 직전의 최신 값으로 쓰기를 셈하고, 되면 그 patch만 저장한다(GA3). 쓰기는 이 모듈의 쓰기 함수 가운데 하나이고 인자는 그 함수의 기록 뒤 인자 그대로다.
 * 저장소  { 읽기: () => 서울행 기록, 쓰기: (patch, { 판 }) => 저장, 판: () => 지금 판 번호 }. 쓰기는 맨 위 칸을 얕게 합친다.
 *   쓰기는 받은 판이 지금 판과 다르면 저장하지 않고 false를 돌려준다(비교 후 쓰기).
 *   적기는 그때 다시 읽어 한 번 더 셈하고, 그래도 어긋나면 「저장충돌」로 거절한다(핵심 재검수 GA3: 두 탭이 같은 [A]를 읽고 B와 C를 더해도 둘 다 남는다).
 *   판이 없는 저장소는 TypeError다. 쓰는 곳이 정말 하나인지 이 모듈이 알 수 없고, 아니면 한쪽 메시지를 말없이 잃기 때문이다(1209-2 GA11).
 * 사건은 patch의 보낼사건에 함께 저장한다(GA14). 돌려주는 값은 그 쓰기의 결과에 보낼사건(아직 보내지 못한 사건 전부)을 더한 것이다.
 * 부르는 쪽은 보낼사건을 보내고 사건보냄으로 지운다. 화면이 그 사이에 닫히면 다음에 열 때 보낼사건읽기나 다음 적기 결과에 다시 나온다.
 */
export function 적기(저장소, 쓰기, ...인자) {
  저장소확인(저장소);
  if (!쓰기함수들.has(쓰기)) throw new TypeError('적기는 이 모듈의 쓰기 함수만 받는다');
  const r = 셈해저장(저장소, 기록 => {
    const 결과 = 쓰기(기록, ...인자);
    if (!결과.ok || !결과.사건.length) return 결과;
    const 있던 = 원목록(원(기록).보낼사건), 키들 = new Set(있던.map(저장된사건키));
    const 저장할 = 됨(기록, { ...결과.patch, 보낼사건: [...있던, ...결과.사건.filter(e => !키들.has(사건키(e)))] });
    return 저장할.ok ? { ...결과, patch: 저장할.patch, 기록: 저장할.기록 } : 저장할;
  });
  return r.ok ? { ...r, 보낼사건: 진도칸읽기(r.기록).보낼사건 } : r;
}

/** 아직 보내지 못한 학습 기록 사건(적기가 저장한 차례). 화면을 다시 열 때 이것을 보내고 사건보냄으로 지운다. */
export const 보낼사건읽기 = 기록 => 진도칸읽기(기록).보낼사건;

/** 보낸 사건을 보낼사건에서 지운다(종류와 화가 같은 것). 적기와 같은 저장소 규칙(비교 후 쓰기)을 따른다. */
export function 사건보냄(저장소, 사건들) {
  저장소확인(저장소);
  if (!Array.isArray(사건들)) throw new TypeError('사건보냄(저장소, [보낸 사건…])');
  const 보낸키 = new Set(사건들.map(사건키));
  return 셈해저장(저장소, 기록 => {
    const 있던 = 원목록(원(기록).보낼사건), 남길 = 있던.filter(e => !보낸키.has(저장된사건키(e)));
    const r = 됨(기록, { 보낼사건: 남길 });
    return r.ok && 남길.length === 있던.length ? 됨(기록) : r;
  });
}

/**
 * 말하기 물음 하나가 칸을 채우나: 첫 시도의 판정이 나기 전에 도움이 없고, 뺀 시도가 없고, 첫 시도가 맞음이고, 벌다시가 아니면 엔진이 혼자 해냄으로 봤다.
 * 첫 시도의 판정이 난 때나 그 뒤에 나온 도움(맞힌 뒤 보여 주는 모범, 다시 들어 보려고 누른 통역)은 이미 혼자 맞힌 답을 지우지 않는다(12-10 설계 검토 4).
 */
export function 물음찼나(응시, 물음) {
  const 칸 = 가진(응시?.말하기, 물음) ? 응시.말하기[물음] : null;
  if (!객체(칸) || 칸.뺌 != null) return false;
  const 첫 = 칸.첫시도;
  if (!객체(첫) || 첫.맞음 !== true || 도움종류.some(종류 => 칸[종류] != null && 칸[종류] < 첫.때)) return false;
  return 응시.벌다시 === true || 첫.혼자해냄 === true;
}

/** 한 회차의 심사표 세 칸. 읽기, 듣기는 그 회차에 문항마다 낸 첫 답 셋 가운데 둘(앞 회차의 답은 읽지 않는다), 말하기는 두 물음 가운데 하나. */
export function 칸셈(응시) {
  const 둘 = 능력 => {
    const 답 = 응시?.[능력 === '읽기' ? '읽기답' : '듣기답'];
    return (Array.isArray(응시?.[능력]) ? 응시[능력] : []).filter(id => 가진(답, id) && 답[id]?.맞음 === true).length >= 2;
  };
  const 물음들 = Array.isArray(응시?.벌물음) ? 응시.벌물음 : [];
  return { 읽기: 둘('읽기'), 듣기: 둘('듣기'), 말하기: 물음들.some(id => 물음찼나(응시, id)) };
}

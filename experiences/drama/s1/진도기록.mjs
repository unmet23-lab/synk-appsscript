// WORLD 시즌 1 진도 기록(2026-12-08, 장 261207-ACADEMY-world-idol-joins-group · 설계 docs/WORLD_그룹합류_설계_20261207.md 4절 「데이터」, 5절 새 모듈 줄).
// 2화~8화와 그 사이 승급 오디션(1급 ①, 2급 ②, 3급 촬영하는 날, 4급 ⑦)의 값, 사건, 방 메시지 목록, 응시 기록을 적고, 다음 화와 오디션 자리에서
// 무엇을 열지 정하는 유일한 곳이다. 화면 조각, 서울행, 재생 화면은 이 모듈로만 읽고 쓰며 값을 직접 쓰지 않는다. 새 엔진이나 선택기를 두지 않고,
// Core가 고르는 것(읽기, 듣기 문항)은 인자로 받는다.
//
// ■ 쓰는 법
//   함수는 모두 순수하다. 서울행 기록 한 벌(지금 칸 + 아래 새 칸)을 받는다. 저장과 사건 보내기는 부르는 쪽이 한다.
//   쓰기는 { ok:true, patch, 사건, 기록 }이나 { ok:false, 까닭, 글 }을 돌려준다.
//     patch  서울행 기록에 그대로 합칠 조각(HOST.save(patch)). 저장이 맨 위 칸을 얕게 합치므로 바뀐 칸은 통째 값이다. 빈 객체면 이미 적힌 것이다.
//     사건   학습 기록에 남길 사건 배열(아래 꼴, 0개나 1개).
//     기록   patch를 합친 새 기록. 다음 쓰기는 이 기록으로 한다.
//     거절   차례에 맞지 않는 쓰기(설계 4절 「처음 여는 2화와 기록 불변식」). 기록은 그대로다. 까닭은 짧은 키, 글은 사람이 읽는 까닭이다.
//   인자 꼴이 틀리면(모르는 화나 자리, 시각이 아닌 때, 꼴이 틀린 은행, 함수가 아닌 고르기) TypeError를 던진다.
//   지난 화를 다시 할 때 부르는 쓰기는 이미 적힌 값, 사건, 방 줄을 다시 쓰지 않는다(빈 patch, 빈 사건).
//
// ■ 서울행 기록의 칸(설계 4절 값 표). 다른 일꾼은 이 이름과 꼴로 읽는다.
//   call          '언니'|'누나'|'선배'      지금 있는 칸. 지원서를 낸 뒤(team이 생긴 뒤)에는 부스부르는말이 거절한다.
//   team          'rivet'|'noctin'          2화 지원서를 낼 때 한 번(팀정하기.mjs).
//   addr          '언니'|'형'|'선배'         손위 셋을 부르는 말. 지원서를 낼 때 call에서 셈해 함께 적는다.
//   auditionDoor  'idol'|'actor'             1급(①)에 처음 붙을 때 그 회차의 판(아이돌 → idol, 배우 → actor).
//   door          'idol'|'actor'             5화 최종 심사 합격 때의 꿈. 적힌 뒤로 꿈 바꾸기가 닫힌다.
//   memberColor   'coral'|'lemon'|'lime'     아이돌 문만, 방 첫 대화를 마친 뒤 한 번(인물표.mjs 고를멤버색의 id).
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
//   1화 마침은 지금 칸 scenes의 's1e01.wrap'을 읽기만 한다. 꿈은 지금 칸 dream이다(비었으면 서울행처럼 idol로 본다).
//
// ■ 응시 하나(auditions의 한 줄)
//   { 자리:'1급'|'2급'|'3급'|'4급', 판:'아이돌'|'배우'|'공통', 회차:1…(자리마다 센다), 벌:1…4, 벌물음:[물음 줄 id 둘], 벌다시:bool,
//     읽기:[문항 id 셋], 듣기:[문항 id 셋], 새문항:{ 읽기:bool, 듣기:bool }, 지금:{ 막:1|2|3, 물음:id|null },
//     말하기:{ [물음 줄 id]: { 통역?:때, 정답글?:때, 첫시도?:{ 맞음, 혼자해냄, 때 }, 뺌?:때 } },
//     읽기답:{ [문항 id]: { 맞음, 때 } }, 듣기답:{ … }, 시작:때, 끝:때|null, 결과:'붙음'|'떨어짐'|null, 칸:{ 읽기, 듣기, 말하기 }|null }
//   판     대본 꿈.판의 키 그대로다(계약 6). ①과 ⑦은 그때 꿈의 '아이돌'|'배우', 나머지는 '공통'.
//   벌     그 판에서 앞서 쓰지 않은 벌을 은행 차례대로 고르고, 네 벌을 다 쓰면 처음 쓴 벌부터 다시 쓴다(벌다시:true). 말하기 벌은 판마다 센다.
//   읽기·듣기  그 자리에 따로 묶은 문항이 셋 이상 남았으면 Core가 고른 처음 보는 셋, 다 썼으면 그 자리의 첫 회차 문항부터 회차 차례대로(새문항:false).
//          읽기, 듣기 문항은 자리마다 센다.
//   지금   막 1 대기실(읽기), 2 심사장(말하기), 3 마지막 물음(듣기). 물음은 그 막의 문항 id나 물음 줄 id이고 null이면 막의 처음이다. 앞으로만 간다.
//   말하기 통역은 「통역」, 모범·열쇠말·빠진 말이 나온 것은 「정답글」이다. 도움, 첫 시도, 뺀 시도는 한 번 적으면 지우거나 덮어쓰지 않는다.
//   칸     읽기, 듣기는 그 회차에 문항마다 낸 첫 답 셋 가운데 둘. 말하기는 두 물음 가운데 하나가 도움 없이, 빼지 않은 첫 시도에 맞고,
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
const 사이자리 = Object.freeze({ s1e03: '1급', s1e05: '2급', s1e07: '3급', after8: '4급' });
const 문판 = Object.freeze({ idol: '아이돌', actor: '배우' });
const 판문 = Object.freeze({ 아이돌: 'idol', 배우: 'actor' });
const 문들 = Object.freeze(['idol', 'actor']);
const 호칭들 = Object.freeze(['언니', '형', '선배']);
const 방꼴 = Object.freeze(['방', '방알림', '공지', '카드']);
const 방장면목록 = Object.freeze([방장면.오화, 방장면.육화]);
const 도움종류 = Object.freeze(['통역', '정답글']);
const 문항능력 = Object.freeze(['읽기', '듣기']);
const 칸차례 = Object.freeze(['읽기', '말하기', '듣기']);
// 이어지는 장이 붙이는 값 하나와 방 메시지 목록 전체의 한도(UTF-8 바이트). 생활 기록 한 벌이 계정 칸 한도(480KB) 안에 들게 둔다.
export const 값한도 = 300;
export const 목록한도 = 100000;

const 객체 = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const 가진 = (o, k) => 객체(o) && typeof k === 'string' && Object.hasOwn(o, k);
const 때인가 = v => Number.isSafeInteger(v) && v >= 0;
const 금지키 = new Set(['__proto__', 'constructor', 'prototype']);
const 줄id인가 = v => typeof v === 'string' && /^[A-Za-z0-9._:-]{1,120}$/.test(v) && !금지키.has(v);
const 쪽인가 = v => typeof v === 'string' && /^[0-9A-Za-z가-힣_-]{1,20}$/.test(v) && !금지키.has(v);
const 바이트 = v => new TextEncoder().encode(JSON.stringify(v)).length;
const id목록 = (v, n) => (Array.isArray(v) && v.length === n && v.every(줄id인가) && new Set(v).size === n ? [...v] : null);

const 열림 = Object.freeze({ ok: true });
const 거절 = (까닭, 글) => ({ ok: false, 까닭, 글 });
function 됨(기록, patch = {}, 사건 = [], 더 = {}) {
  return { ok: true, patch, 사건, 기록: { ...(객체(기록) ? 기록 : {}), ...patch }, ...더 };
}
function 때확인(때) {
  if (!때인가(때)) throw new TypeError('때는 0 이상의 정수 시각(ms)이어야 한다');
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
function 지금읽기(v, a) {
  const 막 = 객체(v) && [1, 2, 3].includes(v.막) ? v.막 : 1;
  const 물음 = 객체(v) && 막목록(a, 막).includes(v.물음) ? v.물음 : null;
  return { 막, 물음 };
}
function 응시읽기(a) {
  if (!객체(a) || !가진(오디션자리, a.자리)) return null;
  if (!오디션자리[a.자리].판.includes(a.판) || !Number.isSafeInteger(a.회차) || a.회차 < 1 || ![1, 2, 3, 4].includes(a.벌) || !때인가(a.시작)) return null;
  const 벌물음 = id목록(a.벌물음, 2), 읽기 = id목록(a.읽기, 3), 듣기 = id목록(a.듣기, 3);
  if (!벌물음 || !읽기 || !듣기) return null;
  const 결과 = a.결과 === '붙음' || a.결과 === '떨어짐' ? a.결과 : null;
  const 새문항 = 객체(a.새문항) ? a.새문항 : {};
  const 응시 = {
    자리: a.자리, 판: a.판, 회차: a.회차, 벌: a.벌, 벌물음, 벌다시: a.벌다시 === true, 읽기, 듣기,
    새문항: { 읽기: 새문항.읽기 !== false, 듣기: 새문항.듣기 !== false },
    지금: null,
    말하기: 맵읽기(a.말하기, 벌물음, 말하기칸읽기),
    읽기답: 맵읽기(a.읽기답, 읽기, 답읽기),
    듣기답: 맵읽기(a.듣기답, 듣기, 답읽기),
    시작: a.시작, 끝: 결과 && 때인가(a.끝) ? a.끝 : null, 결과, 칸: null,
  };
  응시.지금 = 지금읽기(a.지금, 응시);
  // 칸은 적힌 답에서 늘 다시 셈한다(적힌 칸과 답이 어긋나지 않게). 저장된 칸은 튜터 화면처럼 기록을 그대로 읽는 쪽을 위한 것이다.
  if (결과) 응시.칸 = 칸셈(응시);
  return 응시;
}

/**
 * 서울행 기록에서 이 모듈의 새 칸만 읽는다. 모르는 값과 망가진 줄은 그 칸이나 그 줄만 없는 것으로 읽는다(서울행 readArrival과 같은 규칙).
 * 서울행 readArrival이 새 칸을 지우지 않게 하려면 거기서 이 함수의 결과를 함께 내면 된다.
 */
export function 진도칸읽기(기록) {
  const v = 객체(기록) ? 기록 : {};
  const team = 팀값.includes(v.team) ? v.team : null;
  const 색들 = team ? 고를멤버색(team).map(c => c.id) : [];
  return {
    team,
    addr: 호칭들.includes(v.addr) ? v.addr : null,
    auditionDoor: 문들.includes(v.auditionDoor) ? v.auditionDoor : null,
    door: 문들.includes(v.door) ? v.door : null,
    memberColor: 색들.includes(v.memberColor) ? v.memberColor : null,
    epOpen: 때표읽기(v.epOpen, 화목록),
    epDone: 때표읽기(v.epDone, 마침목록),
    preShoot: 때인가(v.preShoot) ? v.preShoot : null,
    roomInvite: 때인가(v.roomInvite) ? v.roomInvite : null,
    roomScenes: 때표읽기(v.roomScenes, 방장면목록),
    room: Array.isArray(v.room) ? v.room.map(방줄읽기).filter(Boolean) : [],
    auditions: Array.isArray(v.auditions) ? v.auditions.map(응시읽기).filter(Boolean) : [],
  };
}

/** 1화 마침: 서울행 장면 기록의 's1e01.wrap'(문자열 id도 센다. 서울행 episodeDone과 같다). */
export function 일화마침(기록) {
  const scenes = 객체(기록) && Array.isArray(기록.scenes) ? 기록.scenes : [];
  return scenes.some(s => (typeof s === 'string' ? s : s?.id) === 's1e01.wrap');
}

function 상태(기록) {
  const v = 객체(기록) ? 기록 : {};
  return { ...진도칸읽기(v), call: 부르는말.includes(v.call) ? v.call : null, dream: 문들.includes(v.dream) ? v.dream : null, 일화: 일화마침(v) };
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
  if (!s.epDone[앞]) return 거절('앞화안마침', `${앞}를 마쳐야 ${화}가 열려요.`);
  const 자리 = 사이자리[화];
  if (자리 && !붙은회차(s, 자리)) return 거절('오디션안붙음', `${자리} 오디션(${오디션자리[자리].이름})에 붙어야 ${화}가 열려요.`);
  return 열림;
}

/** 그 화를 열 수 있나(2화는 1화 마침, 그 뒤는 앞 화 마침과 그 사이 승급 오디션 합격. 8화 뒤 after8은 ⑦ 합격). { ok } 또는 거절. */
export function 화열수있나(기록, 화) {
  화확인(화);
  return 열림셈(상태(기록), 화);
}

function 자리닿음셈(s, 자리) {
  const { 화 } = 오디션자리[자리];
  const r = 열림셈(s, 화);
  if (!r.ok) return r;
  if (!s.epDone[화]) return 거절('앞화안마침', `${화}를 마친 뒤에 이 오디션 자리에 닿아요.`);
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
  if (오디션자리[자리].촬영전 && (!s.preShoot || 다시하는길 === true)) return { 열것: '촬영전장면', 마침있음: !!s.preShoot };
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

/** 「내 길」 이름(설계 3-7 173줄): 5화 합격 뒤 아이돌 문은 그룹 활동 일정, 배우 문은 촬영 일정, ⑦ 합격이 적힌 때부터 내 일정. */
export function 내길이름(기록) {
  const s = 상태(기록);
  if (붙은회차(s, '4급')) return '내 일정';
  if (s.door === 'idol') return '그룹 활동 일정';
  if (s.door === 'actor') return '촬영 일정';
  return '내 길';
}

/** 8화 뒤 보상: ⑦에 붙은 뒤 아이돌 문은 memberColor의 응원봉, 배우 문은 엔딩 크레딧 맨 위 이름(이름은 화면이 학생증에서 채운다). 아직이면 null. */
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
  if (s.epDone.s1e05) return null;
  if (!s.door) return '합격';
  if (!s.roomInvite) return '방초대';
  if (!s.roomScenes[방장면.오화]) return '방첫대화';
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
  if (s.epDone.s1e05 && !s.door) 어김.push('5화를 마쳤는데 door가 없다');
  if (s.door === 'idol' && s.epDone.s1e05 && !s.memberColor) 어김.push('아이돌 문으로 5화를 마쳤는데 memberColor가 없다');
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
  const patch = { call, team: 정함.team, addr: 정함.addr };
  return { ...됨(기록, patch), 처음: true, 값: { ...patch } };
}

/** 화를 열 때(이어 하기와 다시 하기 포함). 2화~8화를 처음 열 때만 「화열기」 사건을 낸다. 열 수 없으면 거절. */
export function 화열기(기록, 화, { 때 } = {}) {
  화확인(화);
  때확인(때);
  const s = 상태(기록);
  const r = 열림셈(s, 화);
  if (!r.ok) return r;
  if (화 === 'after8' || s.epOpen[화]) return 됨(기록);
  return 됨(기록, { epOpen: { ...s.epOpen, [화]: 때 } }, [{ 종류: '화열기', 화, 때 }]);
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
  if (s.epDone[화]) return 됨(기록);
  if (화 === 's1e02' && !s.team) return 거절('지원서없음', '2화 지원서를 낸 뒤에 2화 마침을 적어요.');
  if (화 === 's1e05') {
    const 다음 = 오화다음셈(s);
    const 없음 = { 합격: '합격없음', 방초대: '초대없음', 방첫대화: '첫대화없음', 멤버색: '멤버색없음' };
    if (다음 !== '마침') return 거절(없음[다음], `5화는 ${오화차례.join(', ')} 차례로 적어요. 아직 ${다음}이 없어요.`);
  }
  if (화 === 's1e06' && !s.roomScenes[방장면.육화]) return 거절('6화줄없음', '6화 끝 밤의 방 장면 줄을 목록에 더한 뒤에 6화 마침을 적어요.');
  return 됨(기록, { epDone: { ...s.epDone, [화]: 때 } });
}

/** 5화 최종 심사 합격: 그때의 꿈을 door로 한 번 적는다(꿈 바꾸기가 닫힌다). 다리 한 줄은 합격다리로 묻는다. */
export function 합격(기록) {
  const s = 상태(기록);
  const r = 열림셈(s, 's1e05');
  if (!r.ok) return r;
  if (s.door) return 됨(기록);
  if (!s.team) return 거절('지원서없음', '지원서를 낸 기록이 없어요.');
  if (!s.auditionDoor) return 거절('일급없음', '1급 오디션을 붙은 기록이 없어요.');
  return 됨(기록, { door: 지금꿈(s) });
}

/** 5화 방 초대를 열 때. 처음 한 번만 「방초대」 사건을 낸다. */
export function 방초대열기(기록, { 때 } = {}) {
  때확인(때);
  const s = 상태(기록);
  if (!s.door) return 거절('합격없음', '5화 최종 심사에 붙은 뒤에 방 초대가 와요.');
  if (s.roomInvite) return 됨(기록);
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
 */
export function 방장면마침(기록, 촬영일, { 모범대사, 때 } = {}) {
  const 장면 = 방장면줄(촬영일);
  때확인(때);
  const s = 상태(기록);
  const ids = new Set(장면.줄들.map(줄 => 줄.id));
  const 있던줄 = s.room.find(e => e.쪽 === 이장쪽 && ids.has(e.id));
  if (s.roomScenes[장면.id]) return 됨(기록);
  if (있던줄) return 됨(기록, { roomScenes: { ...s.roomScenes, [장면.id]: 있던줄.때 } });
  if (장면.id === 방장면.오화) {
    if (!s.door) return 거절('합격없음', '5화 최종 심사에 붙은 뒤에 방 첫 대화가 있어요.');
    if (!s.roomInvite) return 거절('초대없음', '방 초대를 연 뒤에 방 첫 대화를 마쳐요.');
  } else {
    const r = 열림셈(s, 's1e06');
    if (!r.ok) return r;
    if (!s.roomScenes[방장면.오화]) return 거절('첫대화없음', '5화 방 첫 대화를 마친 뒤에 6화 방 장면이 있어요.');
  }
  const 새줄 = 장면.줄들.map(줄 => ({ 쪽: 이장쪽, id: 줄.id, 때, 값: 줄.누가 === '학생' ? 모범값(모범대사, 줄) : null }));
  const patch = { room: [...s.room, ...새줄], roomScenes: { ...s.roomScenes, [장면.id]: 때 } };
  return 됨(기록, patch, 장면.id === 방장면.오화 ? [{ 종류: '방첫대화', 화: 's1e05', 때 }] : []);
}

/** 아이돌 문의 멤버 색(id). 방 첫 대화 뒤 한 번만 고르고, 고른 뒤 같은 색은 그대로, 다른 색은 거절한다. 배우 문은 거절한다. */
export function 멤버색고르기(기록, 색) {
  const s = 상태(기록);
  if (!s.door) return 거절('합격없음', '5화 최종 심사에 붙은 뒤에 멤버 색을 골라요.');
  if (s.door !== 'idol') return 거절('배우문', '배우 문은 멤버 색을 고르지 않아요.');
  if (!s.roomScenes[방장면.오화]) return 거절('첫대화없음', '방 첫 대화를 마친 뒤에 멤버 색을 골라요.');
  if (!s.team) return 거절('지원서없음', '지원서를 낸 기록이 없어요.');
  if (!고를멤버색(s.team).some(c => c.id === 색)) return 거절('모르는색', `이 팀이 고를 수 있는 색이 아니에요: ${색}`);
  if (s.memberColor) return s.memberColor === 색 ? 됨(기록) : 거절('이미고름', '멤버 색은 한 번 고르면 바꾸지 않아요.');
  return 됨(기록, { memberColor: 색 });
}

/** 촬영 전 마침: 6화 마침 뒤 「촬영 전」 장면의 마지막 줄을 처음 볼 때 한 번. 이미 있으면 다시 적지 않는다. */
export function 촬영전마침(기록, { 때 } = {}) {
  때확인(때);
  const s = 상태(기록);
  const r = 열림셈(s, 's1e06');
  if (!r.ok) return r;
  if (!s.epDone.s1e06) return 거절('6화안마침', '6화를 마친 뒤에만 촬영 전 마침을 적어요.');
  if (s.preShoot) return 됨(기록);
  return 됨(기록, { preShoot: 때 });
}

/**
 * 이어지는 장이 방 메시지 목록에 줄을 더하는 자리. 쪽은 그 장의 이름(이장쪽이 아닌 짧은 이름), 값은 그 장이 정한 꼴(JSON)이고 받은 그대로 적는다.
 * 방 첫 대화를 마치지 않은 학생에게는 거절한다(그 장은 방에 들어온 때부터 날을 센다).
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
  if (!s.roomScenes[방장면.오화]) return 거절('방에없음', '방 첫 대화를 마친 학생에게만 줄을 더해요.');
  const room = [...s.room, { 쪽, id, 때, 값: JSON.parse(글) }];
  if (바이트(room) > 목록한도) return 거절('목록가득', `방 메시지 목록이 ${목록한도}바이트를 넘어요.`);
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
function 회차고침(기록, s, a, 새회차, 더 = {}) {
  return 됨(기록, { auditions: s.auditions.map(x => (x === a ? 새회차 : x)), ...더 });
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
  const 응시 = {
    자리, 판, 회차: 회차들.length + 1, 벌, 벌물음: 벌들[벌 - 1], 벌다시, 읽기: 읽기.ids, 듣기: 듣기.ids,
    새문항: { 읽기: 읽기.새것, 듣기: 듣기.새것 }, 지금: { 막: 1, 물음: null },
    말하기: {}, 읽기답: {}, 듣기답: {}, 시작: 때, 끝: null, 결과: null, 칸: null,
  };
  return { ...됨(기록, { auditions: [...s.auditions, 응시] }), 응시 };
}

/** 지금 막과 물음을 고쳐 적는다(다음 막이나 물음으로 넘어갈 때). 앞으로만 간다. 물음은 그 막의 문항·물음 줄 id나 null(막의 처음). */
export function 막이동(기록, 자리, { 막, 물음 = null } = {}) {
  자리확인(자리);
  if (![1, 2, 3].includes(막)) throw new TypeError('막은 1, 2, 3 가운데 하나다');
  const s = 상태(기록), a = 안끝난회차(s, 자리);
  if (!a) return 거절('회차없음', '이 자리에 끝나지 않은 회차가 없어요.');
  if (물음 !== null && !막목록(a, 막).includes(물음)) return 거절('모르는물음', '이 회차의 그 막에 없는 문항이나 물음이에요.');
  const 순 = p => p.막 * 10 + (p.물음 === null ? 0 : 막목록(a, p.막).indexOf(p.물음) + 1);
  const 새 = { 막, 물음 };
  if (순(새) < 순(a.지금)) return 거절('뒤로', '지난 막이나 물음으로 돌아가 적지 않아요.');
  if (순(새) === 순(a.지금)) return 됨(기록);
  return 회차고침(기록, s, a, { ...a, 지금: 새 });
}

function 물음칸쓰기(기록, 자리, 물음, 고침) {
  const s = 상태(기록), a = 안끝난회차(s, 자리);
  if (!a) return 거절('회차없음', '이 자리에 끝나지 않은 회차가 없어요.');
  if (!a.벌물음.includes(물음)) return 거절('모르는물음', '이 회차의 벌에 없는 물음이에요.');
  const 새칸 = 고침(a.말하기[물음] ?? {});
  if (!새칸) return 됨(기록);
  return 회차고침(기록, s, a, { ...a, 말하기: { ...a.말하기, [물음]: 새칸 } });
}

/** 물음의 도움: 통역을 부르거나 정답 글(모범, 열쇠말, 빠진 말)이 나온 그 순간(답을 내기 전이라도). 종류마다 처음 한 번만 적는다. */
export function 도움적기(기록, 자리, 물음, 종류, { 때 } = {}) {
  자리확인(자리);
  때확인(때);
  if (!도움종류.includes(종류)) throw new TypeError(`도움 종류는 ${도움종류.join(', ')} 가운데 하나다: ${종류}`);
  return 물음칸쓰기(기록, 자리, 물음, 칸 => (칸[종류] != null ? null : { ...칸, [종류]: 때 }));
}

/**
 * 물음의 첫 시도: 판정이 난 순간 맞음과 엔진의 혼자 해냄을 적는다. 그 회차 그 물음의 첫 판정 하나만 적고 뒤의 시도(다시 말한 시도)는 적지 않는다.
 * 판정을 보류한 시도(맞음 null)는 기회를 쓰지 않아 적지 않는다.
 */
export function 첫시도적기(기록, 자리, 물음, { 맞음, 혼자해냄 = false, 때 } = {}) {
  자리확인(자리);
  if (맞음 === null) return 물음칸쓰기(기록, 자리, 물음, () => null);
  if (typeof 맞음 !== 'boolean') throw new TypeError('맞음은 true, false이고 판정 보류면 null이다');
  때확인(때);
  return 물음칸쓰기(기록, 자리, 물음, 칸 => (칸.첫시도 ? null : { ...칸, 첫시도: { 맞음, 혼자해냄: 혼자해냄 === true, 때 } }));
}

/** 「제가 한 말과 달라요」로 시도를 뺀 순간. 맞음으로 판정이 난 뒤에 뺐어도 그 물음은 그 회차에 칸을 채우지 않는다. 처음 한 번만 적는다. */
export function 시도빼기(기록, 자리, 물음, { 때 } = {}) {
  자리확인(자리);
  때확인(때);
  return 물음칸쓰기(기록, 자리, 물음, 칸 => (칸.뺌 != null ? null : { ...칸, 뺌: 때 }));
}

/** 읽기, 듣기 문항의 답: 판정이 난 순간 그 회차 그 문항의 첫 답만 적는다. */
export function 문항답적기(기록, 자리, 능력, 문항, { 맞음, 때 } = {}) {
  자리확인(자리);
  때확인(때);
  if (!문항능력.includes(능력)) throw new TypeError(`능력은 ${문항능력.join(', ')} 가운데 하나다: ${능력}`);
  if (typeof 맞음 !== 'boolean') throw new TypeError('맞음은 true, false다');
  const s = 상태(기록), a = 안끝난회차(s, 자리);
  if (!a) return 거절('회차없음', '이 자리에 끝나지 않은 회차가 없어요.');
  if (!a[능력].includes(문항)) return 거절('모르는문항', '이 회차에 없는 문항이에요.');
  const 칸이름 = 능력 === '읽기' ? '읽기답' : '듣기답';
  if (a[칸이름][문항]) return 됨(기록);
  return 회차고침(기록, s, a, { ...a, [칸이름]: { ...a[칸이름], [문항]: { 맞음, 때 } } });
}

/** 응시 끝: 마지막 막(듣기)에 닿은 회차의 칸을 세어 붙음이나 떨어짐을 적는다. 1급에 처음 붙으면 auditionDoor를 함께 적는다. */
export function 응시끝(기록, 자리, { 때 } = {}) {
  자리확인(자리);
  때확인(때);
  const s = 상태(기록), a = 안끝난회차(s, 자리);
  if (!a) return 거절('회차없음', '이 자리에 끝나지 않은 회차가 없어요.');
  if (a.지금.막 !== 3) return 거절('막3전', '마지막 막(듣기)에 닿은 뒤에 끝을 적어요.');
  const 칸 = 칸셈(a), 결과 = 칸.읽기 && 칸.듣기 && 칸.말하기 ? '붙음' : '떨어짐';
  const 더 = 자리 === '1급' && 결과 === '붙음' && !s.auditionDoor ? { auditionDoor: 판문[a.판] } : {};
  return { ...회차고침(기록, s, a, { ...a, 끝: 때, 결과, 칸 }, 더), 결과, 칸 };
}

/** 말하기 물음 하나가 칸을 채우나: 도움 없음, 뺀 시도 없음, 첫 시도가 맞음이고, 벌다시가 아니면 엔진이 혼자 해냄으로 봤다. */
export function 물음찼나(응시, 물음) {
  const 칸 = 가진(응시?.말하기, 물음) ? 응시.말하기[물음] : null;
  if (!객체(칸) || 칸.통역 != null || 칸.정답글 != null || 칸.뺌 != null) return false;
  const 첫 = 칸.첫시도;
  if (!객체(첫) || 첫.맞음 !== true) return false;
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

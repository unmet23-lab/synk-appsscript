// WORLD 시즌 1 화면 조각 시험(2026-12-09, 장 261207-ACADEMY-world-idol-joins-group, 설계 7절 「화면」의 경우와 겉모습 정적 검사).
// 조각은 실제 DOM 없이 가짜 자리(innerHTML과 click 받기)로 띄운다. 기록은 본보기기록.mjs가 진도 기록의 쓰기를 정상 경로대로 불러 만든다.
// 8화 대본에는 아직 {조각:'8화뒤', id:'s1e08-after'} 줄이 없어 계약 7의 꼴로 만든 본보기 줄을 쓴다. 6화 밤의 방 장면은 실제 대본(ep06)이다.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as 조각 from '../experiences/drama/s1/화면조각/조각.mjs';
import * as 진도 from '../experiences/drama/s1/진도기록.mjs';
import { 인물표 } from '../experiences/drama/s1/인물표.mjs';
import { 부르는말 } from '../experiences/drama/s1/팀정하기.mjs';
import { 기록벌, 길잡이, 일화기록, 모범대사만들기, 매일펼치기, 오화방, 육화방, 국제처날, 다리줄, 본보기이름 } from '../experiences/drama/s1/화면조각/본보기기록.mjs';
import 오화 from '../experiences/drama/s1/ep05.mjs';

const 여기 = path.dirname(fileURLToPath(import.meta.url));
const 조각폴더 = path.join(여기, '..', 'experiences', 'drama', 's1', '화면조각');
const 팔화뒤줄 = Object.freeze({ 조각: '8화뒤', id: 's1e08-after' }); // 계약 7의 꼴(ep08에 아직 없다)

// ── 가짜 자리와 저장소 ───────────────────────────────────────────────────
function 가짜자리() {
  const 듣기 = [];
  return {
    innerHTML: '',
    addEventListener(종류, fn) { if (종류 === 'click') 듣기.push(fn); },
    removeEventListener() {},
    누름(act, arg, { disabled = false } = {}) {
      const 단추 = { disabled, dataset: { act, arg }, getAttribute: () => null };
      for (const fn of 듣기) fn({ target: { closest: () => 단추 } });
    },
  };
}
/** 판 번호를 두는 저장소(계약 4 끝 줄). 쓰기 횟수와 사건 보내기를 센다. */
function 가짜저장소(기록) {
  const 나 = { 기록: JSON.parse(JSON.stringify(기록)), 판번호: 0, 쓰기수: 0 };
  나.읽기 = () => 나.기록;
  나.판 = () => 나.판번호;
  나.쓰기 = (patch, { 판 } = {}) => {
    if (판 !== 나.판번호) return false;
    나.기록 = { ...나.기록, ...patch }; 나.판번호 += 1; 나.쓰기수 += 1; return true;
  };
  return 나;
}
const 벌 = 이름 => 기록벌[이름][1]();
const 문만 = s => s.replace(/<[^>]+>/g, ' ');

test('한 문서에 방과 통화 조각이 여럿 떠도 뜻 요소의 id가 겹치지 않고, 단추마다 제 뜻을 가리킨다', () => {
  const 저장소 = 가짜저장소(벌('배우_6화뒤'));
  const 자리들 = [가짜자리(), 가짜자리(), 가짜자리(), 가짜자리()];
  조각.방띄우기(자리들[0], { 저장소 }); 조각.방띄우기(자리들[1], { 저장소 });
  조각.국제처띄우기(자리들[2], { 저장소, 촬영일: 국제처날 }); 조각.국제처띄우기(자리들[3], { 저장소, 촬영일: 국제처날 });
  const 쪽 = 자리들.map(x => x.innerHTML).join('');
  const ids = [...쪽.matchAll(/ id="([^"]+)"/g)].map(x => x[1]);
  assert.ok(ids.length > 4);
  assert.equal(new Set(ids).size, ids.length);
  for (const x of 자리들) for (const [, id] of x.innerHTML.matchAll(/aria-controls="([^"]+)"/g)) assert.ok(x.innerHTML.includes(` id="${id}"`), id);
});

// ── 2화 지원서 ───────────────────────────────────────────────────────────
test('지원서: 다른 탭에서 먼저 낸 지원서는 다시 그릴 때도, 내기를 눌렀을 때도 낸 화면으로 바뀌고 새로 적거나 세지 않는다', () => {
  for (const 길 of ['다시 그리기', '내기 누르기']) {
    const 저장소 = 가짜저장소(일화기록({ call: '언니' }));
    const 자리 = 가짜자리();
    const 셈 = [];
    const 조 = 조각.지원서띄우기(자리, { 저장소, 계측: x => 셈.push(x) });
    assert.equal(진도.적기(저장소, 진도.지원서내기, { call: '누나', picked: null }).ok, true); // 다른 탭
    const 쓴수 = 저장소.쓰기수;
    if (길 === '다시 그리기') 조.그리기(); else 자리.누름('내기', null);
    assert.match(자리.innerHTML, /data-state="낸"/, 길);
    assert.match(자리.innerHTML, /<dd>누나<\/dd>/, 길);
    assert.equal(저장소.쓰기수, 쓴수, 길);
    assert.deepEqual(셈, [], 길);
  }
});

test('지원서: 부르는 말이 없으면 팀 칸이 닫히고, 언니와 누나는 잠긴 채 팀이 정해지며, 선배만 팀 칸이 열린다', () => {
  const 경우 = [
    [{ call: '' }, '닫힘', null],
    [{ call: '언니' }, '잠김', 'rivet'],
    [{ call: '누나' }, '잠김', 'noctin'],
    [{ call: '선배' }, '열림', null],
  ];
  for (const [더, 칸, 정한팀] of 경우) {
    const 저장소 = 가짜저장소(일화기록(더.call ? 더 : {}));
    const 자리 = 가짜자리();
    const 조 = 조각.지원서띄우기(자리, { 저장소 });
    assert.match(자리.innerHTML, new RegExp(`data-frag="지원서" data-state="${칸}"`), JSON.stringify(더));
    const 보기 = 조각.지원서보기(조.상태);
    assert.equal(보기.칸, 칸);
    if (칸 === '잠김') {
      assert.deepEqual(보기.카드.filter(c => c.눌림).map(c => c.team), [정한팀]);
      assert.ok(보기.카드.every(c => !c.고를수있음));
      assert.match(자리.innerHTML, /팀은 서하를 부른 말로 정했어요\. 부르는 말을 고치면 팀도 따라 바뀌어요\./);
      assert.equal(보기.낼수있음, true);
    }
    if (칸 === '닫힘') { assert.match(자리.innerHTML, /부르는 말을 먼저 골라요/); assert.equal(보기.낼수있음, false); }
    if (칸 === '열림') { assert.ok(보기.카드.every(c => c.고를수있음 && !c.눌림)); assert.equal(보기.낼수있음, false); }
  }
});

test('지원서: 낼 수 없는 네 줄은 아무것도 적지 않고 계측도 부르지 않는다', () => {
  const 줄들 = [
    ['빈 부르는 말', { call: '' }, []],
    ['선배인데 팀을 안 고름', { call: '선배' }, []],
    ['언니에서 선배로 바꾸고 팀을 안 고름', { call: '언니' }, [['부르는말', '선배']]],
    ['선배로 고른 뒤 다른 말로 갔다가 다시 선배', { call: '선배' }, [['팀', 'rivet'], ['부르는말', '누나'], ['부르는말', '선배']]],
  ];
  for (const [설명, 더, 누름들] of 줄들) {
    const 저장소 = 가짜저장소(일화기록(더.call ? 더 : {}));
    const 자리 = 가짜자리();
    let 계측 = 0;
    조각.지원서띄우기(자리, { 저장소, 계측: () => { 계측 += 1; } });
    for (const [a, b] of 누름들) 자리.누름(a, b);
    자리.누름('내기');
    assert.equal(저장소.쓰기수, 0, 설명);
    assert.equal(계측, 0, 설명);
    assert.equal(진도.진도칸읽기(저장소.기록).team, null, 설명);
    assert.match(자리.innerHTML, /data-act="내기" disabled/, 설명);
  }
});

test('지원서: 처음 낼 때만 계측을 한 번 부르고, 다시 열면 고르기 없이 낸 값만 보이며 어떤 누름도 값을 바꾸지 않는다', () => {
  const 저장소 = 가짜저장소(일화기록({ call: '선배' }));
  진도.적기(저장소, 진도.화열기, 's1e02', { 때: 1_800_000_000_000 });
  const 이름들 = [];
  const 사건들 = [];
  const 자리 = 가짜자리();
  조각.지원서띄우기(자리, { 저장소, 계측: n => 이름들.push(n), 사건보내기: e => { 사건들.push(...e); return true; } });
  assert.equal(사건들.length, 1, '2화를 연 사건이 띄울 때 넘어간다');
  assert.deepEqual(진도.보낼사건읽기(저장소.기록), []);
  자리.누름('팀', 'noctin');
  자리.누름('내기');
  assert.deepEqual(이름들, ['world_apply_submit']);
  assert.equal(진도.진도칸읽기(저장소.기록).team, 'noctin');
  assert.equal(진도.진도칸읽기(저장소.기록).addr, '선배');
  assert.match(자리.innerHTML, /data-state="낸"/);
  const 낸기록 = JSON.stringify(저장소.기록);

  // 같은 조각에서 더 눌러도, 새로 띄워 눌러도 값과 계측이 그대로다.
  for (const [a, b] of [['부르는말', '언니'], ['팀', 'rivet'], ['내기']]) 자리.누름(a, b);
  const 다시 = 가짜자리();
  조각.지원서띄우기(다시, { 저장소, 계측: n => 이름들.push(n) });
  assert.match(다시.innerHTML, /data-state="낸"/);
  assert.doesNotMatch(다시.innerHTML, /data-act="부르는말"|data-act="내기"/);
  for (const [a, b] of [['부르는말', '누나'], ['팀', 'rivet'], ['내기']]) 다시.누름(a, b);
  assert.equal(JSON.stringify(저장소.기록), 낸기록);
  assert.deepEqual(이름들, ['world_apply_submit']);
});

test('지원서: 두 카드 모두 잠긴 때에도 얼굴 넷, 들어갈 방, 기념 영상 틀을 보이고 성별 말을 쓰지 않는다', () => {
  for (const [call, door] of [['언니', 'idol'], ['누나', 'actor'], ['선배', 'idol'], ['', 'actor']]) {
    const 자리 = 가짜자리();
    조각.지원서띄우기(자리, { 저장소: 가짜저장소(일화기록({ ...(call ? { call } : {}), dream: door })) });
    const 카드들 = 자리.innerHTML.match(/<button type="button" class="wg-card"[\s\S]*?<\/button>/g) ?? [];
    assert.equal(카드들.length, 2, call);
    for (const [i, team] of ['rivet', 'noctin'].entries()) {
      const 카드 = 카드들[i];
      assert.match(카드, new RegExp(`data-arg="${team}"`));
      assert.equal((카드.match(/<span class="wg-face"><img src="[^"]+\.webp"/g) ?? []).length, 4, `${team} 얼굴 넷`);
      for (const 자리키 of ['리더', '비주얼', '막내', '상대역']) assert.ok(카드.includes(인물표[team].멤버[자리키].이름), `${team} ${자리키}`);
      assert.match(카드, /class="wg-card-room"><small>들어갈 방<\/small>/);
      assert.ok(카드.includes(door === 'actor' ? '「안녕, 서울」 출연진 방' : `${인물표[team].이름} 팀 방`));
      assert.match(카드, /class="wg-frame"><img src="[^"]+\/(틀|%ED%8B%80)\/(rivet|noctin)\.webp"/);
      assert.ok(카드.includes(인물표[team].틀.이름));
      assert.doesNotMatch(문만(카드), /여학생|남학생|여자|남자/);
    }
  }
});

test('지원서: 얼굴과 틀 그림 파일이 모두 있다', () => {
  for (const team of ['rivet', 'noctin']) {
    assert.ok(fs.existsSync(path.join(조각폴더, '틀', `${team}.webp`)), team);
    for (const p of 조각.팀넷(team)) assert.ok(fs.existsSync(path.join(조각폴더, '얼굴', `${p.pulse}.webp`)), `${team} ${p.pulse}`);
  }
});

// ── 방 ──────────────────────────────────────────────────────────────────
test('방: 네 꼴(말풍선, 방 알림, 공지, 글자 카드)을 그리고 어느 꼴이든 뜻을 펼친다(공지와 카드는 「뜻」 단추)', () => {
  const 저장소 = 가짜저장소(벌('아이돌_5화뒤'));
  const 자리 = 가짜자리();
  const 방 = 조각.방띄우기(자리, { 저장소, 열림: '문', 이름: 본보기이름 });
  const 보기 = 조각.방보기({ 기록: 저장소.기록, 열림: '문', 이름: 본보기이름 });
  const 꼴들 = new Set(보기.줄들.map(x => x.꼴.꼴));
  for (const 꼴 of 조각.꼴들) assert.ok(꼴들.has(꼴), 꼴);
  for (const kind of 조각.꼴들) assert.match(자리.innerHTML, new RegExp(`data-kind="${kind}"`));
  for (const 꼴 of 조각.꼴들) {
    const i = 보기.줄들.findIndex(x => x.꼴.꼴 === 꼴);
    assert.match(자리.innerHTML, new RegExp(`id="wg-mean-\\d+-${i}" hidden`), 꼴);
    if (꼴 === '공지' || 꼴 === '카드') assert.match(자리.innerHTML, new RegExp(`class="wg-mean-btn" data-act="뜻" data-arg="${i}"`), 꼴);
    방.누르기('뜻', String(i));
    assert.match(자리.innerHTML, new RegExp(`id="wg-mean-\\d+-${i}">`), 꼴);
    assert.match(자리.innerHTML, new RegExp(`data-arg="${i}" aria-expanded="true"`), 꼴);
    방.누르기('뜻', String(i));
    assert.match(자리.innerHTML, new RegExp(`id="wg-mean-\\d+-${i}" hidden`), 꼴);
  }
});

test('방: 이름과 자리 키는 그릴 때만 채우고 기록에는 학생 이름이 없다', () => {
  for (const 이름벌 of ['아이돌_5화뒤', '배우_6화뒤']) {
    const 기록 = 벌(이름벌);
    const team = 진도.진도칸읽기(기록).team;
    const 자리 = 가짜자리();
    조각.방띄우기(자리, { 저장소: 가짜저장소(기록), 열림: '문', 이름: { ko: 본보기이름, en: 'Bolor' } });
    assert.ok(자리.innerHTML.includes(본보기이름), 이름벌);
    assert.ok(자리.innerHTML.includes('Bolor'), `${이름벌} 영어 뜻`);
    assert.doesNotMatch(자리.innerHTML, /\{(이름|name|리더|비주얼|막내|상대역|팀|다른팀리더|leader|visual|maknae|partner|team|호칭)\}/);
    assert.ok(자리.innerHTML.includes(인물표[team].멤버.리더.이름));
    assert.doesNotMatch(JSON.stringify(기록), new RegExp(본보기이름));
    assert.doesNotMatch(JSON.stringify(기록), /Bolor/);
  }
});

test('방: 문으로 연 방에서만 알릴 이름이 있는 공지와 카드 본문이 호스트에 줄 id와 이름을 넘기고, 이름이 없으면 뜻을 펼친다', () => {
  조각.펼치기꽂기('매일', 매일펼치기);
  try {
    const 기록 = 길잡이(일화기록({ call: '언니' })).지원서('언니').사화까지().오화첫대화까지().오화마침('coral')
      .한마디('매일', 'card-1', { 꼴: '카드', 누가: '리더', 제목: '오늘 숙제', 글: '오늘 숙제 한 장이에요', 뜻: 'Today’s homework', 알릴이름: '오늘숙제' })
      .한마디('매일', 'board-1', { 꼴: '공지', 제목: '이번 달 점검', 글: '토요일까지예요', 뜻: 'Due Saturday', 알릴이름: '월말점검' }).기록;
    const 알림 = [];
    const 자리 = 가짜자리();
    const 방 = 조각.방띄우기(자리, { 저장소: 가짜저장소(기록), 열림: '문', 이름: 본보기이름, 알리기: (id, n) => 알림.push([id, n]) });
    const 보기 = 조각.방보기({ 기록, 열림: '문', 이름: 본보기이름 });
    const 찾기 = id => 보기.줄들.findIndex(x => x.e.id === id);
    방.누르기('본문', String(찾기('card-1')));
    방.누르기('본문', String(찾기('board-1')));
    방.누르기('핀', String(보기.공지));
    assert.deepEqual(알림, [['card-1', '오늘숙제'], ['board-1', '월말점검'], ['board-1', '월말점검']]);
    // 이 장의 공지(연습실 약속)는 알릴 이름이 없어 본문을 누르면 뜻이 펼쳐진다.
    const 약속 = 보기.줄들.findIndex(x => x.e.쪽 === 진도.이장쪽 && x.꼴.꼴 === '공지');
    방.누르기('본문', String(약속));
    assert.equal(알림.length, 3);
    assert.match(자리.innerHTML, new RegExp(`id="wg-mean-\\d+-${약속}">`));

    // 같은 기록을 장면으로 열면(6화 밤) 알리지 않고 뜻을 펼친다.
    const 장면알림 = [];
    const 장면 = 조각.방띄우기(가짜자리(), { 저장소: 가짜저장소(기록), 열림: '장면', 촬영일: 육화방, 모범대사: 모범대사만들기(기록), 이름: 본보기이름, 알리기: (id, n) => 장면알림.push([id, n]) });
    const 장면보기 = 조각.방보기({ 기록, 열림: '장면', 촬영일: 육화방, 모범대사: 모범대사만들기(기록), 이름: 본보기이름 });
    const ci = 장면보기.줄들.findIndex(x => x.e.id === 'card-1');
    assert.ok(ci >= 0);
    장면.누르기('본문', String(ci));
    assert.deepEqual(장면알림, []);
    assert.ok(장면.상태.펼친.includes(ci));
  } finally {
    조각.펼치기빼기('매일');
  }
});

test('방: 위의 공지 자리는 문에서는 가장 늦은 공지, 장면에서는 그 장면 앞까지의 공지이고, 제목은 문마다 연습실 약속과 촬영장 약속이다', () => {
  조각.펼치기꽂기('매일', 매일펼치기);
  try {
    const 아이돌 = 벌('아이돌_5화뒤');
    const 문보기 = 조각.방보기({ 기록: 아이돌, 열림: '문', 이름: 본보기이름 });
    assert.equal(문보기.줄들[문보기.공지].e.id, 'daily-check-1');
    assert.equal(문보기.줄들[문보기.공지].꼴.제목, '이번 달 점검');
    const 장면보기 = 조각.방보기({ 기록: 아이돌, 열림: '장면', 촬영일: 오화방, 이름: 본보기이름 });
    assert.equal(장면보기.줄들[장면보기.공지].꼴.제목, '연습실 약속');
    assert.ok(!장면보기.줄들.some(x => x.e.id === 'daily-check-1'), '장면 뒤에 들어간 줄은 장면에서 보이지 않는다');

    const 배우 = 벌('배우_6화뒤');
    const 배우보기 = 조각.방보기({ 기록: 배우, 열림: '문', 이름: 본보기이름 });
    assert.equal(배우보기.줄들[배우보기.공지].꼴.제목, '촬영장 약속');
    assert.equal(배우보기.방이름, '「안녕, 서울」 출연진');
    assert.equal(문보기.방이름, '리벳');
  } finally {
    조각.펼치기빼기('매일');
  }
});

test('방: 펼치기가 꽂히지 않은 쪽의 줄과 펼치기가 던지는 줄은 오류 없이 건너뛴다', () => {
  const 기록 = 벌('아이돌_5화뒤'); // 쪽 '매일' 줄이 하나 있다
  조각.펼치기빼기('매일');
  const 자리 = 가짜자리();
  assert.doesNotThrow(() => 조각.방띄우기(자리, { 저장소: 가짜저장소(기록), 열림: '문', 이름: 본보기이름 }));
  const 보기 = 조각.방보기({ 기록, 열림: '문', 이름: 본보기이름 });
  assert.equal(보기.줄들.length, 진도.문에서보일줄(기록).length - 1);
  assert.ok(!자리.innerHTML.includes('이번 달 점검'));
  const 빠진줄 = 진도.문에서보일줄(기록).find(e => e.쪽 === '매일');
  assert.deepEqual(조각.roomDiagnostics.skipped.filter(x => x.id === 빠진줄.id), [{ id: 빠진줄.id, 쪽: '매일' }], '건너뛴 줄은 값 없이 한 번만 남는다');
  assert.equal(보기.줄들[보기.공지].꼴.제목, '연습실 약속');
  조각.펼치기꽂기('매일', () => { throw new Error('깨진 값'); });
  try {
    assert.equal(조각.방보기({ 기록, 열림: '문' }).줄들.length, 진도.문에서보일줄(기록).length - 1);
  } finally {
    조각.펼치기빼기('매일');
  }
});

test('방: 5화 장면은 방 알림 줄이 보이는 순간 인원이 4에서 5로 바뀌고, 6화 밤은 처음부터 5명이다', () => {
  const 기록 = 벌('아이돌_색고르기전');
  const 모범대사 = 모범대사만들기(기록);
  const 알림자리 = 진도.방장면줄(오화방).줄들.findIndex(줄 => 줄.글 === '방알림');
  for (let n = 0; n <= 진도.방장면줄(오화방).줄들.length; n += 1) {
    const 보기 = 조각.방보기({ 기록, 열림: '장면', 촬영일: 오화방, 까지: n, 모범대사 });
    assert.equal(보기.인원.지금, n > 알림자리 ? 5 : 4, `까지 ${n}`);
  }
  const 자리 = 가짜자리();
  const 방 = 조각.방띄우기(자리, { 저장소: 가짜저장소(기록), 열림: '장면', 촬영일: 오화방, 까지: 0, 모범대사 });
  assert.match(자리.innerHTML, /data-now="4"/);
  방.까지바꾸기(알림자리 + 1);
  assert.match(자리.innerHTML, /data-now="5"/);
  assert.match(자리.innerHTML, /data-n="4"[\s\S]*data-n="5"/);
  assert.equal(조각.방보기({ 기록, 열림: '장면', 촬영일: 육화방, 까지: 0, 모범대사 }).인원.지금, 5);
  assert.equal(조각.방보기({ 기록, 열림: '문' }).인원.지금, 5);
});

test('방: 학생 말풍선에는 「{호칭}」이 남지 않고, 아직 들어가지 않은 장면의 학생 줄은 모범 대사가 없으면 건너뛴다', () => {
  for (const 이름벌 of ['아이돌_색고르기전', '배우_6화뒤', '아이돌_8화뒤']) {
    const 기록 = 벌(이름벌);
    for (const 촬영일 of [오화방, 육화방]) {
      const 보기 = 조각.방보기({ 기록, 열림: '장면', 촬영일, 모범대사: 모범대사만들기(기록), 이름: 본보기이름 });
      const 나 = 보기.줄들.filter(x => x.꼴.누가 === '학생');
      for (const x of 나) assert.doesNotMatch(x.꼴.글, /\{호칭\}|\{/, `${이름벌} ${x.e.id}`);
    }
  }
  // 6화 밤 장면은 6화를 마치기 전에는 목록에 들어가지 않았다.
  const 기록 = 벌('아이돌_5화뒤');
  const 장면 = 진도.방장면에서보일줄(기록, 육화방);
  assert.equal(장면.들어감, false);
  const 학생줄 = 진도.방장면줄(육화방).줄들.filter(줄 => 줄.누가 === '학생').map(줄 => 줄.id);
  assert.ok(학생줄.length > 0);
  const 없이 = 조각.방보기({ 기록, 열림: '장면', 촬영일: 육화방 });
  assert.ok(학생줄.every(id => !없이.줄들.some(x => x.e.id === id)));
  const 있게 = 조각.방보기({ 기록, 열림: '장면', 촬영일: 육화방, 모범대사: 모범대사만들기(기록) });
  assert.ok(학생줄.every(id => 있게.줄들.some(x => x.e.id === id)));
  const 손위줄 = 진도.방장면줄(육화방).줄들.find(줄 => 줄.누가 === '학생' && 줄.말.includes('{호칭}'));
  assert.ok(있게.줄들.find(x => x.e.id === 손위줄.id).꼴.글.startsWith('언니,'), '리벳은 언니로 부른다');
});

test('방: 녹틴이면 녹틴 넷의 이름만 나오고 다른팀리더는 카린이다', () => {
  조각.펼치기꽂기('매일', 매일펼치기);
  try {
    const 기록 = 길잡이(일화기록({ call: '누나', dream: 'actor' })).지원서('누나').사화까지().오화첫대화까지().오화마침()
      .한마디('매일', 'other-1', { 꼴: '말풍선', 누가: '다른팀리더', 글: '{다른팀} 쪽에서도 응원해!', 뜻: 'Cheering from {otherTeam}!' }).기록;
    const 자리 = 가짜자리();
    조각.방띄우기(자리, { 저장소: 가짜저장소(기록), 열림: '문', 이름: 본보기이름 });
    const 글 = 문만(자리.innerHTML);
    for (const p of 조각.팀넷('noctin')) assert.ok(글.includes(p.이름) || p.자리 !== '리더', p.이름);
    for (const p of 조각.팀넷('rivet').filter(p => p.자리 !== '리더')) assert.ok(!글.includes(p.이름), `리벳 ${p.이름}`);
    const 보기 = 조각.방보기({ 기록, 열림: '문' });
    const 다른 = 보기.줄들.find(x => x.e.id === 'other-1');
    assert.equal(다른.꼴.누가, '다른팀리더');
    assert.match(자리.innerHTML, /<span class="wg-who"><img class="wg-mini" src="[^"]+F12\.webp"[^>]*>카린<\/span>/);
    assert.ok(글.includes('리벳 쪽에서도 응원해!'));
  } finally {
    조각.펼치기빼기('매일');
  }
});

// ── 멤버 색 ─────────────────────────────────────────────────────────────
test('멤버 색: 배우 문에는 그리지 않고, 아이돌 문은 정하기를 눌러 한 번만 적으며 그 뒤에는 바꿀 수 없다', () => {
  for (const 이름벌 of ['배우_6화뒤', '배우_8화뒤', '첫지원서전_언니', '선배_낸뒤']) {
    const 자리 = 가짜자리();
    조각.멤버색띄우기(자리, { 저장소: 가짜저장소(벌(이름벌)) });
    assert.equal(자리.innerHTML, '', 이름벌);
  }
  const 저장소 = 가짜저장소(벌('아이돌_색고르기전'));
  const 자리 = 가짜자리();
  const 끝 = [];
  조각.멤버색띄우기(자리, { 저장소, 끝: c => 끝.push(c) });
  assert.match(자리.innerHTML, /data-state="고르는중"/);
  assert.match(자리.innerHTML, /data-act="정하기" disabled/);
  자리.누름('색', 'lemon');
  assert.equal(저장소.쓰기수, 0, '색을 누르기만 하면 적지 않는다');
  assert.match(자리.innerHTML, /레몬으로 정하기/);
  자리.누름('색', 'lime');
  자리.누름('정하기');
  assert.equal(진도.진도칸읽기(저장소.기록).memberColor, 'lime');
  assert.deepEqual(끝, ['lime']);
  assert.match(자리.innerHTML, /data-state="정함"/);
  const 적은 = JSON.stringify(저장소.기록);
  자리.누름('색', 'coral');
  자리.누름('정하기');
  const 다시 = 가짜자리();
  조각.멤버색띄우기(다시, { 저장소 });
  다시.누름('색', 'coral');
  다시.누름('정하기');
  assert.equal(JSON.stringify(저장소.기록), 적은);
  assert.equal((다시.innerHTML.match(/class="wg-swatch"[^>]* disabled/g) ?? []).length, 3);
  assert.doesNotMatch(다시.innerHTML, /data-act="정하기"/);
});

test('멤버 색: 고를 색은 그 팀 넷의 색과 겹치지 않는 셋이다', () => {
  const 보기 = 조각.멤버색보기(벌('아이돌_색고르기전'));
  assert.deepEqual(보기.색들.map(c => c.id), ['coral', 'lemon', 'lime']);
});

// ── 8화 뒤, 내 길, 다리 줄, 국제처 ─────────────────────────────────────
test('8화 뒤: 아이돌 문은 응원봉이 멤버 색으로, 배우 문은 크레딧 맨 위에 학생 이름, ⑦ 전에는 아무것도 없다', () => {
  const 아 = 가짜자리();
  조각.자리줄띄우기(팔화뒤줄, 아, { 저장소: 가짜저장소(벌('아이돌_8화뒤')), 이름: 본보기이름 });
  assert.match(아.innerHTML, /data-kind="응원봉" data-color="lime" style="--mc:#A3E635"/);
  assert.match(아.innerHTML, /객석 응원봉이 라임으로 켜졌어요/);
  assert.match(아.innerHTML, /class="wg-seats"/);
  assert.match(아.innerHTML, /class="wg-lit" style="-webkit-mask-image:url\(/);

  const 배 = 가짜자리();
  조각.자리줄띄우기(팔화뒤줄, 배, { 저장소: 가짜저장소(벌('배우_8화뒤')), 이름: 본보기이름 });
  assert.match(배.innerHTML, /data-kind="크레딧"/);
  assert.match(배.innerHTML, new RegExp(`wg-credit-top"><small>주연</small><b>${본보기이름}</b>`));
  const 보기 = 조각.팔화뒤보기(벌('배우_8화뒤'), { 이름: 본보기이름 });
  assert.deepEqual(보기.출연, ['도하', '태혁', '카일', '제이든']);

  for (const 이름벌 of ['첫지원서전_언니', '아이돌_5화뒤', '배우_6화뒤']) {
    const 자리 = 가짜자리();
    조각.자리줄띄우기(팔화뒤줄, 자리, { 저장소: 가짜저장소(벌(이름벌)), 이름: 본보기이름 });
    assert.equal(자리.innerHTML, '', 이름벌);
  }
});

test('내 길: 합격 전, 아이돌 문, 배우 문, ⑦ 뒤의 이름 넷', () => {
  const 경우 = [['첫지원서전_언니', '내 길'], ['아이돌_5화뒤', '그룹 활동 일정'], ['배우_6화뒤', '촬영 일정'], ['배우_8화뒤', '내 일정'], ['아이돌_8화뒤', '내 일정']];
  for (const [이름벌, 이름] of 경우) {
    const 자리 = 가짜자리();
    조각.내길띄우기(자리, { 저장소: 가짜저장소(벌(이름벌)) });
    assert.match(자리.innerHTML, new RegExp(`<h3>${이름}</h3>`), 이름벌);
  }
});

test('다리 줄: 합격다리가 없으면 그리지 않고, 있으면 그 방향의 말을 보인다', () => {
  const 없음 = 가짜자리();
  조각.다리띄우기(없음, { 저장소: 가짜저장소(벌('아이돌_5화뒤')), 줄: 다리줄, 인물: 오화.인물 });
  assert.equal(없음.innerHTML, '');
  const 아이돌로 = 가짜자리();
  조각.다리띄우기(아이돌로, { 저장소: 가짜저장소(벌('아이돌_색고르기전')), 줄: 다리줄, 인물: 오화.인물 });
  assert.match(아이돌로.innerHTML, /data-way="아이돌로"/);
  assert.ok(아이돌로.innerHTML.includes(조각.막기(다리줄.다리.아이돌로.말)));
  // 배우로: 아이돌 판으로 ①을 보고 배우로 바꿔 합격
  const 배우로기록 = 길잡이(일화기록({ call: '언니', dream: 'idol' })).지원서('언니').사화까지().꿈('actor').오화첫대화까지().기록;
  assert.equal(진도.합격다리(배우로기록), '배우로');
  const 배우로 = 가짜자리();
  조각.다리띄우기(배우로, { 저장소: 가짜저장소(배우로기록), 줄: 다리줄, 인물: 오화.인물 });
  assert.match(배우로.innerHTML, /data-way="배우로"/);
  assert.ok(배우로.innerHTML.includes(조각.막기(다리줄.다리.배우로.말)));
});

test('국제처: 통화 장면 줄을 대본 차례로 그리고, 꿈판은 학생의 문으로 고르며 담당자는 전화 너머다', () => {
  const 말줄 = 국제처날.줄.filter(줄 => 줄 && typeof 줄.말 === 'string' && typeof 줄.누가 === 'string');
  const 판줄 = 국제처날.줄.find(줄 => 줄?.꿈판);
  assert.ok(판줄, '국제처 날에 꿈판 줄이 있다');
  for (const [이름벌, 판] of [['아이돌_5화뒤', '아이돌'], ['배우_6화뒤', '배우']]) {
    const 자리 = 가짜자리();
    const 국 = 조각.자리줄띄우기(국제처날, 자리, { 저장소: 가짜저장소(벌(이름벌)), 인물: 오화.인물, 이름: 본보기이름 });
    const 보기 = 조각.국제처보기({ 기록: 벌(이름벌), 촬영일: 국제처날, 인물: 오화.인물, 이름: 본보기이름 });
    assert.equal(보기.줄들.length, 말줄.length);
    const 판글 = 판줄.꿈판[판].말 ?? 판줄.말;
    assert.ok(보기.줄들.some(x => x.글 === 판글.replaceAll('{이름}', 본보기이름) || x.글 === 판글), `${판} 판`);
    assert.match(자리.innerHTML, /class="wg-line wg-bubble wg-phone" data-kind="말풍선" data-who="담당자"><span class="wg-who">국제처 담당자<small class="wg-tag">전화<\/small>/);
    assert.match(자리.innerHTML, /<span class="wg-who">정 실장<\/span>/);
    assert.doesNotMatch(자리.innerHTML, /\{[^}]*\}/);
    국.누르기('뜻', '0');
    assert.match(자리.innerHTML, /id="wg-call-mean-\d+-0">/);
  }
  assert.throws(() => 조각.자리줄띄우기({ 조각: '모름' }, 가짜자리(), {}), TypeError);
});

// ── 사건과 저장 ─────────────────────────────────────────────────────────
test('사건: 적기가 남긴 보낼사건을 호스트가 보냈다고 답하면 지우고, 못 보냈으면 남겨 다음에 띄울 때 다시 넘긴다', () => {
  // 2화를 연 사건이 보낼사건에 남은 기록(적기로 화열기를 적은 뒤 화면이 닫힌 경우)
  const 저장소 = 가짜저장소(일화기록({ call: '언니' }));
  진도.적기(저장소, 진도.화열기, 's1e02', { 때: 1_800_000_000_000 });
  assert.equal(진도.보낼사건읽기(저장소.기록).length, 1);
  const 받은 = [];
  조각.지원서띄우기(가짜자리(), { 저장소, 사건보내기: e => { 받은.push(e); return false; } });
  assert.equal(받은.length, 1);
  assert.equal(진도.보낼사건읽기(저장소.기록).length, 1, '못 보냈으면 남는다');
  조각.지원서띄우기(가짜자리(), { 저장소, 사건보내기: e => { 받은.push(e); return true; } });
  assert.equal(받은.length, 2);
  assert.deepEqual(진도.보낼사건읽기(저장소.기록), []);
});

test('저장: 판이 다른 저장소에 다른 탭이 먼저 쓰면 다시 읽어 셈하고, 지원서는 한 번만 적힌다', () => {
  const 저장소 = 가짜저장소(일화기록({ call: '언니' }));
  const 자리 = 가짜자리();
  let 계측 = 0;
  조각.지원서띄우기(자리, { 저장소, 계측: () => { 계측 += 1; } });
  // 다른 탭이 같은 지원서를 먼저 냈다.
  진도.적기(저장소, 진도.지원서내기, { call: '언니', picked: null });
  const 판 = 저장소.판번호;
  자리.누름('내기');
  assert.equal(계측, 0, '처음이 아니면 계측하지 않는다');
  assert.equal(저장소.판번호, 판, '이미 적힌 값은 다시 쓰지 않는다');
  assert.equal(진도.진도칸읽기(저장소.기록).team, 'rivet');
});

// ── 겉모습과 글 정적 검사 ───────────────────────────────────────────────
test('겉모습: 조각.css에 커지는 효과, 밑줄, 되풀이 무늬, 그러데이션, 그늘, 빛 번짐, 둥근 알약, 키프레임이 없고 움직임은 투명도와 이동 0.3초 안이다', () => {
  const css = fs.readFileSync(path.join(조각폴더, '조각.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const 금지 = [
    [/scale\s*\(|\bscale\s*:/i, 'scale'], [/text-decoration\s*:\s*(?!none)/i, '밑줄'], [/underline/i, '밑줄'], [/<mark|\bmark\b/i, '형광펜'],
    [/repeating-/i, '되풀이 무늬'], [/radial-gradient|conic-gradient|linear-gradient/i, '그러데이션'], [/\b(dotted|dashed)\b/i, '점선'],
    [/border-radius\s*:\s*(50%|999|9999|100px)/i, '알약이나 원'], [/box-shadow|text-shadow|drop-shadow/i, '그늘'], [/\bfilter\s*:/i, '필터'],
    [/backdrop-filter/i, '유리'], [/@keyframes|animation\s*:/i, '키프레임'], [/neon|glow/i, '네온'],
  ];
  for (const [re, 이름] of 금지) assert.doesNotMatch(css, re, 이름);
  for (const m of css.matchAll(/transition\s*:\s*([^;}]+)/g)) {
    for (const 조각글 of m[1].split(',')) {
      if (/^none(!important)?$/.test(조각글.trim())) continue; // 움직임 줄이기 설정
      const [속성, 때] = 조각글.trim().split(/\s+/);
      assert.ok(['opacity', 'transform'].includes(속성), `transition ${속성}`);
      const 초 = 때.endsWith('ms') ? parseFloat(때) / 1000 : parseFloat(때);
      assert.ok(초 <= 0.3, `transition ${때}`);
    }
  }
  for (const m of css.matchAll(/transform\s*:\s*([^;}]+)/g)) assert.match(m[1], /^\s*(none|translate[XY]?\([^)]*\))\s*$/, m[1]);
  assert.match(css, /prefers-reduced-motion/);
});

test('글: 조각이 그리는 화면 글에 가운뎃점과 줄표가 없다', () => {
  조각.펼치기꽂기('매일', 매일펼치기);
  try {
    const 그림들 = [];
    for (const 이름벌 of Object.keys(기록벌)) {
      const 기록 = 벌(이름벌);
      const 저장소 = 가짜저장소(기록);
      const 자리들 = Array.from({ length: 8 }, 가짜자리);
      조각.지원서띄우기(자리들[0], { 저장소 });
      조각.국제처띄우기(자리들[1], { 저장소, 촬영일: 국제처날, 인물: 오화.인물, 이름: 본보기이름 });
      조각.다리띄우기(자리들[2], { 저장소, 줄: 다리줄, 인물: 오화.인물 });
      if (진도.방들어온때(기록) != null) 조각.방띄우기(자리들[3], { 저장소, 열림: '문', 이름: 본보기이름 });
      if (진도.진도칸읽기(기록).door) 조각.방띄우기(자리들[4], { 저장소, 열림: '장면', 촬영일: 오화방, 모범대사: 모범대사만들기(기록), 이름: 본보기이름 });
      조각.멤버색띄우기(자리들[5], { 저장소 });
      조각.내길띄우기(자리들[6], { 저장소 });
      조각.팔화뒤띄우기(자리들[7], { 저장소, 이름: 본보기이름 });
      그림들.push(...자리들.map(x => x.innerHTML));
    }
    // 조각이 직접 쓰는 글(대본에서 옮긴 대사는 대본 담당이 맡는다)
    const 조각글 = [조각.지원서글, 조각.방글, 조각.통화글, 조각.멤버색글, 조각.일정글]
      .flatMap(o => Object.values(o).map(v => (typeof v === 'function' ? v('코랄') : v)));
    for (const 글 of 조각글) assert.doesNotMatch(String(글), /[·—]/, 글);
    const 머리글 = 그림들.join('').match(/<(h2|h3|small|dt|button[^>]*class="wg-(opt|primary|mean-btn)")[^>]*>[^<]*/g) ?? [];
    for (const g of 머리글) assert.doesNotMatch(g, /[·—]/, g);
  } finally {
    조각.펼치기빼기('매일');
  }
});

test('겉모습: 조각 파일은 다른 일꾼의 파일을 고치지 않고 진도 모듈의 쓰기를 적기로만 부른다', () => {
  for (const f of fs.readdirSync(조각폴더).filter(f => f.endsWith('.mjs') && f !== '본보기기록.mjs')) {
    const 글 = fs.readFileSync(path.join(조각폴더, f), 'utf8');
    for (const 쓰기 of ['지원서내기', '멤버색고르기', '방장면마침', '줄더하기', '화열기', '화마침', '합격']) {
      const 부름 = 글.match(new RegExp(`(?<![\\w가-힣.])${쓰기}\\s*\\(`, 'g')) ?? [];
      assert.equal(부름.length, 0, `${f}가 ${쓰기}를 바로 부른다`);
    }
    assert.doesNotMatch(글, /localStorage|sessionStorage|fetch\(/, f);
  }
  assert.ok(부르는말.length === 3);
});

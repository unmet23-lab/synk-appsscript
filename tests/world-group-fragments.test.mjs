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
import 이화 from '../experiences/drama/s1/ep02.mjs';
import 오화 from '../experiences/drama/s1/ep05.mjs';
import { EP02_MN } from '../experiences/drama/pilot/content-ep02-mn.mjs';
import { WORDS as 재생기글 } from '../experiences/drama/pilot/story/words.mjs';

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

// ── 2화 지원서: 보내고 답을 기다리는 판(장 261215-LIFE-seoul-drama-ep2-play 「지원서」와 「저장한 뒤」) ──
/**
 * 초점과 보이기까지 흉내 내는 자리. innerHTML을 바꾸면 안의 것이 모두 새것이 되고, 안에 있던 초점은 body로 떨어진다(브라우저와 같다).
 * 누르기는 진짜 단추처럼 초점이 먼저 가고, disabled인 단추는 눌리지 않는다.
 */
function 화면자리() {
  const 문서 = { body: {} };
  문서.activeElement = 문서.body;
  const 듣기 = new Set();
  let 글 = '', 것들 = [];
  const 것 = 통째 => {
    const 값 = 이름 => 통째.match(new RegExp(` ${이름}="([^"]*)"`))?.[1];
    const dataset = {};
    if (값('data-act') !== undefined) dataset.act = 값('data-act');
    if (값('data-arg') !== undefined) dataset.arg = 값('data-arg');
    if (/ data-done[ >]/.test(통째)) dataset.done = '';
    const 나 = {
      dataset, disabled: / disabled[ >]/.test(통째), 발: 통째.includes('class="wg-foot"'),
      getAttribute: 이름 => 값(이름) ?? null,
      focus(옵션) { if (!나.disabled) { 문서.activeElement = 나; 자리.초점옵션 = 옵션; } },
      scrollIntoView(옵션) { 자리.보인것.push([나.발 ? '발' : '제목', 옵션]); },
    };
    return 나;
  };
  const 고르개 = { '[data-done]': x => x.dataset.done !== undefined, '[data-act]': x => x.dataset.act !== undefined, '.wg-foot': x => x.발 };
  const 자리 = {
    ownerDocument: 문서, 보인것: [],
    get innerHTML() { return 글; },
    set innerHTML(새글) {
      if (것들.includes(문서.activeElement)) 문서.activeElement = 문서.body;
      글 = String(새글);
      것들 = (글.match(/<(?:button|h3|div class="wg-foot")[^>]*>/g) ?? []).map(것);
    },
    addEventListener(종류, fn) { if (종류 === 'click') 듣기.add(fn); },
    removeEventListener(종류, fn) { if (종류 === 'click') 듣기.delete(fn); },
    contains: x => x === 자리 || 것들.includes(x),
    querySelectorAll(s) { assert.ok(고르개[s], `흉내 자리가 모르는 고르개 ${s}`); return 것들.filter(고르개[s]); },
    querySelector(s) { return 자리.querySelectorAll(s)[0] ?? null; },
    단추: (act, arg) => 것들.find(x => x.dataset.act === act && x.dataset.arg === arg),
    누르기(act, arg) {
      const x = 자리.단추(act, arg);
      assert.ok(x, `누를 단추가 없다: ${act} ${arg ?? ''}`);
      if (x.disabled) return;
      x.focus();
      for (const fn of [...듣기]) fn({ target: { closest: () => x } });
    },
    get 초점() { const x = 문서.activeElement; return x?.dataset?.done !== undefined ? '낸 제목' : x?.dataset ? [x.dataset.act, x.dataset.arg].filter(Boolean).join(' ') : x === 문서.body ? null : '밖'; },
  };
  return 자리;
}
/** 재생 화면이 얹는 꼴(약속 6절). 저장소는 읽기 전용이라 적으면 시험이 깨지고, 계측과 끝은 부르면 남는다(보내는 판에서는 부모 창의 일이다). */
function 보내는판(더, 답들, 옵션 = {}) {
  const 기록 = 일화기록(더), 자리 = 화면자리(), 보낸 = [], 셈 = [];
  const 조 = 조각.지원서띄우기(자리, {
    저장소: { 읽기: () => 기록, 쓰기: () => { throw new Error('읽기 전용 저장소에 적었다'); }, 판: () => 0 },
    보내기: 고른것 => { 보낸.push(고른것); return 답들[Math.min(보낸.length, 답들.length) - 1](); },
    계측: n => 셈.push(n), 끝: v => 셈.push(v), ...옵션,
  });
  return { 자리, 조, 보낸, 셈 };
}
const 답닿기 = () => new Promise(r => setImmediate(r)); // 보내기의 답이 화면에 닿을 때까지
const 안오는답 = () => new Promise(() => {});
const 시계쥐기 = t => { const 시계 = { 때: 10_000 }; t.mock.method(performance, 'now', () => 시계.때); return 시계; };
const 기다리는단추 = 글 => `<button type="button" class="wg-primary" data-act="내기" aria-disabled="true" aria-busy="true">${글}</button>`;
const 맨글 = html => html.replaceAll('\u2060', '').replaceAll('\u00a0', ' '); // 줄 끝에서 갈라지지 않게 이은 표시를 뗀 글
const 눌린팀 = 조 => 조각.지원서보기(조.상태).카드.filter(c => c.눌림).map(c => c.team);

test('지원서 보내기: 누르면 고른 것만 한 번 보내고, 답이 오기 전에는 잠근 채 저장하고 있다고만 말한다', async () => {
  const 경우 = [
    [{ call: '언니' }, [], { call: '언니', picked: null }],
    [{ call: '누나', dream: 'actor' }, [], { call: '누나', picked: null }],
    [{}, [['부르는말', '누나']], { call: '누나', picked: null }],
    [{ call: '선배' }, [['팀', 'rivet'], ['팀', 'noctin']], { call: '선배', picked: 'noctin' }],
    [{ call: '선배' }, [['팀', 'noctin'], ['부르는말', '언니']], { call: '언니', picked: null }],
  ];
  for (const [더, 누름들, 바람] of 경우) {
    const { 자리, 조, 보낸, 셈 } = 보내는판(더, [안오는답], { 다음으로() {} });
    for (const [a, b] of 누름들) 자리.누르기(a, b);
    assert.match(자리.innerHTML, /data-act="내기">지원서 내기</);
    자리.누르기('내기');
    assert.deepEqual(보낸, [바람], '누른 그 자리에서 바로 보낸다');
    const 기다림 = 자리.innerHTML;
    assert.ok(기다림.includes(기다리는단추('저장하고 있어요')));
    assert.doesNotMatch(기다림, /냈어요|data-act="다음"/);
    assert.equal(기다림.match(/data-act="(부르는말|팀)"[^>]* disabled>/g)?.length, 5, '기다리는 동안 고른 것을 바꿀 수 없다');
    // 두 번 누름과 다른 누름: 화면을 거치든 조각을 바로 부르든 다시 보내지 않고 모양도 그대로다.
    자리.누르기('내기');
    for (const [a, b] of [['내기'], ['부르는말', '선배'], ['팀', 'rivet'], ['다음']]) 조.누르기(a, b);
    await 답닿기();
    assert.equal(자리.innerHTML, 기다림);
    assert.equal(보낸.length, 1);
    assert.deepEqual(셈, [], '셈과 끝은 부모 창의 일이다');
  }
});

test('지원서 보내기: 낼 수 없는 고름이면 보내지 않는다', () => {
  for (const [더, 누름들] of [[{}, []], [{ call: '선배' }, []], [{ call: '언니' }, [['부르는말', '선배']]]]) {
    const { 자리, 조, 보낸 } = 보내는판(더, [안오는답]);
    for (const [a, b] of 누름들) 자리.누르기(a, b);
    자리.누르기('내기');
    조.누르기('내기');
    assert.deepEqual(보낸, [], JSON.stringify(더));
    assert.match(자리.innerHTML, /data-act="내기" disabled>지원서 내기</);
  }
});

test('지원서 답: 계정에 저장하면 낸 화면과 「다음으로」, 이 기기에 저장하면 거기에 그 한 줄을 더한다', async () => {
  for (const result of ['account', 'device']) {
    for (const [call, picked, team, addr] of [['언니', null, 'rivet', '언니'], ['누나', null, 'noctin', '형'], ['선배', 'rivet', 'rivet', '선배'], ['선배', 'noctin', 'noctin', '선배']]) {
      const { 자리, 조, 셈 } = 보내는판({ call }, [async () => ({ result, application: { call, team, addr } })], { 다음으로() {} });
      if (picked) 자리.누르기('팀', picked);
      자리.누르기('내기');
      await 답닿기();
      assert.match(자리.innerHTML, /data-state="낸"[\s\S]*>지원서를 냈어요<\/h3>/);
      assert.equal(자리.innerHTML.includes('>이 기기에 저장했어요. 연결되면 계정에 저장돼요.<'), result === 'device', result);
      assert.ok(자리.innerHTML.includes(`<dt>부르는 말</dt><dd>${call}</dd>`));
      assert.ok(자리.innerHTML.includes(`<dt>팀</dt><dd>${인물표[team].이름}</dd>`));
      assert.match(자리.innerHTML, /data-act="다음">다음으로</);
      assert.doesNotMatch(자리.innerHTML, /data-act="(내기|부르는말)"/);
      assert.deepEqual(조각.지원서보기(조.상태), { 낸: true, 값: { call, team, addr } });
      assert.deepEqual(셈, []);
    }
  }
});

test('지원서 답: 다른 기기에서 먼저 낸 지원서가 돌아오면 그 값을 보이고, 값이 없거나 짝이 틀리면 고른 값을 보인다', async () => {
  const 고른값 = { call: '언니', team: 'rivet', addr: '언니' };
  const 경우 = [
    [{ call: '누나', team: 'noctin', addr: '형' }, { call: '누나', team: 'noctin', addr: '형' }],
    [{ call: '언니', team: 'noctin', addr: '선배' }, { call: '선배', team: 'noctin', addr: '선배' }], // 옛 판의 부스가 call만 바꾼 기록
    ...[undefined, null, {}, 'rivet', { call: '누나' }, { team: 'rivet', addr: '형' }, { team: 'constructor', addr: '선배' }].map(x => [x, 고른값]),
  ];
  for (const [application, 값] of 경우) {
    const { 자리, 조 } = 보내는판({ call: '언니' }, [async () => ({ result: 'account', application })]);
    자리.누르기('내기');
    await 답닿기();
    assert.deepEqual(조각.지원서보기(조.상태), { 낸: true, 값 }, JSON.stringify(application));
  }
});

test('지원서 답: 저장하지 못함, 던짐, 모르는 답이면 그 자리에서 까닭을 말하고, 「다시 저장하기」가 같은 것을 다시 보낸다', async t => {
  const 시계 = 시계쥐기(t);
  const 까닭글 = 조각.지원서까닭글;
  const 경우 = [
    ...['1화안마침', '지원서없음', '낼수없음', '저장충돌'].map(reason => [async () => ({ result: 'failed', reason }), reason]),
    ...[undefined, null, '', '저장못함', 'constructor', '__proto__', 'toString', 3, {}].map(reason => [async () => ({ result: 'failed', reason }), '그밖']),
    [() => { throw new Error('보내기 전에 던짐'); }, '그밖'],
    [() => Promise.reject(Object.assign(new Error('로그인한 계정이 바뀌었어요.'), { code: 'ACCOUNT_CHANGED' })), '그밖'],
    [() => ({ result: 'failed', reason: '저장충돌' }), '저장충돌'], // 약속이 아닌 답
    ...[undefined, null, 'account', {}, { result: 'ok' }, { result: true }, { application: { call: '선배', team: 'noctin', addr: '선배' } }].map(답 => [async () => 답, '그밖']),
  ];
  for (const [답, 까닭] of 경우) {
    const { 자리, 조, 보낸, 셈 } = 보내는판({ call: '선배' }, [답, async () => ({ result: 'account' })]);
    자리.누르기('팀', 'noctin');
    자리.누르기('내기');
    await 답닿기();
    assert.ok(맨글(자리.innerHTML).includes(`<p class="wg-error" role="alert"><b>아직 저장하지 못했어요.</b> ${까닭글[까닭].ko}</p><button type="button" class="wg-primary" data-act="내기">다시 저장하기</button>`), 까닭);
    assert.match(자리.innerHTML, /data-state="열림"/);
    assert.doesNotMatch(자리.innerHTML, /냈어요/);
    assert.deepEqual(눌린팀(조), ['noctin'], '고른 것은 그대로다');
    시계.때 += 1000;
    자리.누르기('내기');
    assert.ok(자리.innerHTML.includes(기다리는단추('저장하고 있어요')));
    assert.doesNotMatch(자리.innerHTML, /못했어요/, '다시 보내는 동안에는 앞 까닭을 지운다');
    await 답닿기();
    assert.match(자리.innerHTML, /지원서를 냈어요/);
    assert.deepEqual(보낸, [{ call: '선배', picked: 'noctin' }, { call: '선배', picked: 'noctin' }]);
    assert.deepEqual(셈, []);
  }
});

test('지원서 답: 저장하지 못한 뒤에도 고칠 수 있고, 고치면 앞 까닭이 사라지고 고친 것을 보낸다', async t => {
  const 시계 = 시계쥐기(t);
  for (const [누름, 바람] of [[['팀', 'rivet'], { call: '선배', picked: 'rivet' }], [['부르는말', '누나'], { call: '누나', picked: null }]]) {
    const { 자리, 보낸 } = 보내는판({ call: '선배' }, [async () => ({ result: 'failed' }), 안오는답]);
    자리.누르기('팀', 'noctin');
    자리.누르기('내기');
    await 답닿기();
    시계.때 += 1000;
    자리.누르기(...누름);
    assert.doesNotMatch(자리.innerHTML, /못했어요|다시 저장하기/);
    assert.match(자리.innerHTML, /data-act="내기">지원서 내기</);
    자리.누르기('내기');
    assert.deepEqual(보낸, [{ call: '선배', picked: 'noctin' }, 바람]);
  }
});

test('지원서 답: 먼저 고를 것이 있으면 기다리던 모양 그대로 멈추고 어떤 누름도 받지 않는다', async t => {
  const 시계 = 시계쥐기(t);
  const { 자리, 조, 보낸 } = 보내는판({ call: '누나' }, [async () => ({ result: 'choose', application: { call: '누나', team: 'noctin', addr: '형' } })], { 다음으로() { assert.fail('넘어갔다'); } });
  자리.누르기('내기');
  const 기다림 = 자리.innerHTML;
  await 답닿기();
  assert.equal(자리.innerHTML, 기다림);
  시계.때 += 1000;
  for (const [a, b] of [['내기'], ['부르는말', '언니'], ['다음']]) 조.누르기(a, b);
  조.다시읽기();
  assert.equal(자리.innerHTML, 기다림);
  assert.equal(보낸.length, 1);
  조.언어바꾸기('en');
  assert.ok(자리.innerHTML.includes(기다리는단추('Saving')));

  // 못 저장한 뒤 다시 보내다 멈춰도 같다. 앞 까닭이 남아 화면을 단추 줄로 끌지 않는다.
  const 뒤멈춤 = 보내는판({ call: '누나' }, [async () => ({ result: 'failed' }), async () => ({ result: 'choose' })]);
  뒤멈춤.자리.누르기('내기');
  await 답닿기();
  시계.때 += 1000;
  뒤멈춤.자리.보인것.length = 0;
  뒤멈춤.자리.누르기('내기');
  await 답닿기();
  assert.ok(뒤멈춤.자리.innerHTML.includes(기다리는단추('저장하고 있어요')));
  assert.deepEqual(뒤멈춤.자리.보인것, []);
});

test('지원서 두 번 누름: 답이 바로 와도 둘째 누름은 낸 화면을 건너뛰거나 다시 보내지 않는다', async t => {
  const 시계 = 시계쥐기(t);
  let 넘어감 = 0;
  const 낸 = 보내는판({ call: '언니' }, [async () => ({ result: 'account' })], { 다음으로: () => { 넘어감 += 1; } });
  낸.자리.누르기('내기');
  await 답닿기();
  시계.때 += 399;
  낸.자리.누르기('다음');
  assert.equal(넘어감, 0, '두 번 누른 둘째 누름이 같은 자리에 선 「다음으로」에 닿아도 넘어가지 않는다');
  assert.match(낸.자리.innerHTML, /지원서를 냈어요/);
  시계.때 += 1;
  낸.자리.누르기('다음');
  assert.equal(넘어감, 1);

  const 못낸 = 보내는판({ call: '언니' }, [async () => ({ result: 'failed' })]);
  못낸.자리.누르기('내기');
  await 답닿기();
  시계.때 += 399;
  못낸.자리.누르기('내기');
  assert.equal(못낸.보낸.length, 1);
  assert.match(못낸.자리.innerHTML, /다시 저장하기/, '까닭이 그대로 보인다');
  시계.때 += 1;
  못낸.자리.누르기('내기');
  assert.equal(못낸.보낸.length, 2);
});

test('지원서 두 번 누름: 화면이 바빠 둘째 누름이 늦게 처리돼도, 처리한 때가 아니라 누른 때로 재어 낸 화면을 건너뛰지 않는다', async t => {
  const 시계 = 시계쥐기(t), 손 = (때, 누르기) => { 시계.때 = Math.max(시계.때, 때); globalThis.event = { timeStamp: 때 }; try { 누르기(); } finally { delete globalThis.event; } };
  for (const [답, 둘째] of [[{ result: 'account' }, '다음'], [{ result: 'failed' }, '내기']]) {
    let 넘어감 = 0;
    시계.때 = 10_000;
    const { 자리, 보낸 } = 보내는판({ call: '언니' }, [async () => 답], { 다음으로() { 넘어감 += 1; } });
    손(10_000, () => 자리.누르기('내기'));
    await 답닿기();
    시계.때 = 10_900; // 그리느라 바빴다
    손(10_120, () => 자리.누르기(둘째));
    assert.deepEqual([보낸.length, 넘어감], [1, 0], 둘째);
    손(11_500, () => 자리.누르기(둘째));
    assert.deepEqual([보낸.length, 넘어감], 둘째 === '다음' ? [1, 1] : [2, 0], `${둘째}: 보고 나서 누른 것은 받는다`);
  }
});

test('지원서 「다음으로」: 한 번만 넘어가고, 넘어가지 못하면(던짐, 거절) 다시 누를 수 있다', async t => {
  const 시계 = 시계쥐기(t), 낸기록 = { call: '언니', team: 'rivet', addr: '언니' };
  // 재생 화면(drama/pilot/story/screen.mjs)은 「다음으로」 안에서 조각의 상태.낸값을 읽어 다음 장면의 팀을 정한다.
  let 수 = 0, 본값 = null;
  const 됨 = 보내는판(낸기록, [안오는답], { 다음으로: () => { 수 += 1; 본값 = { ...됨.조.상태.낸값 }; } });
  for (let i = 0; i < 3; i += 1) 됨.자리.누르기('다음');
  assert.equal(수, 1);
  assert.deepEqual(됨.보낸, []);
  assert.deepEqual(본값, 낸기록, '전에 낸 값');
  const 저쪽 = { call: '선배', team: 'noctin', addr: '선배' };
  const 막냄 = 보내는판({ call: '누나' }, [async () => ({ result: 'account', application: 저쪽 })], { 다음으로: () => { 본값 = { ...막냄.조.상태.낸값 }; } });
  막냄.자리.누르기('내기');
  await 답닿기();
  시계.때 += 1000;
  막냄.자리.누르기('다음');
  assert.deepEqual(본값, 저쪽, '계정에 이미 다른 값이 있으면 저장된 그 값');

  수 = 0;
  const 던짐 = 보내는판(낸기록, [안오는답], { 다음으로: () => { 수 += 1; if (수 === 1) throw new Error('다음 장면을 열지 못했다'); } });
  assert.throws(() => 던짐.자리.누르기('다음'), /다음 장면을 열지 못했다/, '오류를 삼키지 않는다');
  for (let i = 0; i < 2; i += 1) 던짐.자리.누르기('다음');
  assert.equal(수, 2);

  수 = 0;
  let 거절;
  const 늦은거절 = 보내는판(낸기록, [안오는답], { 다음으로: () => { 수 += 1; return { then(_, 못) { 거절 = 못; } }; } });
  for (let i = 0; i < 2; i += 1) 늦은거절.자리.누르기('다음');
  assert.equal(수, 1, '넘어가는 중에는 다시 부르지 않는다');
  assert.throws(() => 거절(new Error('늦은 거절')), /늦은 거절/);
  늦은거절.자리.누르기('다음');
  assert.equal(수, 2);

  // 넘어가며 조각을 떼도 아무것도 다시 그리지 않는다.
  const 뗌 = 보내는판(낸기록, [안오는답], { 다음으로: () => 뗌.조.떼기() });
  뗌.자리.누르기('다음');
  assert.equal(뗌.자리.innerHTML, '');
});

test('지원서 떼기: 답이 오기 전에 떼면 어떤 답이 와도 그리지 않고, 그 자리에 선 다음 화면도 지우지 않는다', async () => {
  for (const 답 of [{ result: 'account' }, { result: 'device' }, { result: 'failed' }, { result: 'choose' }, '던짐']) {
    const 미룸 = Promise.withResolvers();
    const { 자리, 조 } = 보내는판({ call: '언니' }, [() => 미룸.promise]);
    자리.누르기('내기');
    조.떼기();
    assert.equal(자리.innerHTML, '');
    자리.innerHTML = '<p>다음 장면</p>';
    if (답 === '던짐') 미룸.reject(new Error('끊김')); else 미룸.resolve(답);
    await 답닿기();
    조.언어바꾸기('en');
    assert.equal(자리.innerHTML, '<p>다음 장면</p>', JSON.stringify(답));
    assert.deepEqual(자리.보인것, []);
  }
});

test('지원서: 이미 낸 지원서로 열면 낸 팀과 호칭에서 낸 값이 보이고, 「다음으로」는 받은 판에만 있다', () => {
  const 경우 = [
    [{ call: '언니', team: 'rivet', addr: '언니' }, '언니'],
    [{ call: '누나', team: 'noctin', addr: '형' }, '누나'],
    [{ call: '언니', team: 'noctin', addr: '형' }, '누나'], // 낸 뒤에 옛 판의 부스가 call만 바꾼 기록
    [{ call: '누나', team: 'rivet', addr: '선배' }, '선배'],
    [{ team: 'noctin', addr: '선배' }, '선배'],
  ];
  for (const [기록, 말] of 경우) {
    for (const 보내는 of [true, false]) {
      for (const 다음 of [true, false]) {
        const 자리 = 화면자리();
        let 넘어감 = 0;
        조각.지원서띄우기(자리, { 저장소: 가짜저장소(일화기록(기록)), ...(보내는 && { 보내기: () => assert.fail('이미 낸 것을 다시 보냈다') }), ...(다음 && { 다음으로: () => { 넘어감 += 1; } }) });
        const 설명 = JSON.stringify([기록, 보내는, 다음]);
        assert.ok(자리.innerHTML.includes(`<dt>부르는 말</dt><dd>${말}</dd>`), 설명);
        assert.ok(자리.innerHTML.includes(`<dt>팀</dt><dd>${인물표[기록.team].이름}</dd>`), 설명);
        assert.doesNotMatch(자리.innerHTML, /data-act="(내기|부르는말)"|이 기기에 저장했어요/, 설명);
        assert.equal(/data-act="다음"/.test(자리.innerHTML), 다음, 설명);
        if (다음) 자리.누르기('다음');
        assert.equal(넘어감, 다음 ? 1 : 0, 설명);
      }
    }
  }
  // 짝이 틀린 기록은 낸 것이 아니다. 다시 낼 수 있게 고르기를 보인다.
  const { 자리 } = 보내는판({ call: '언니', team: 'rivet', addr: '형' }, [안오는답]);
  assert.match(자리.innerHTML, /data-state="잠김"[\s\S]*data-act="내기">지원서 내기</);
});

test('지원서: 기다리는 동안 저장소가 먼저 바뀌어도 냈다고 말하지 않고, 답을 받은 뒤에는 다시 읽어도 낸 화면이 남는다', async () => {
  let 기록 = 일화기록({ call: '언니' });
  const 저장소 = { 읽기: () => 기록, 쓰기: () => false, 판: () => 0 };
  const 미룸 = Promise.withResolvers();
  const 자리 = 화면자리();
  const 조 = 조각.지원서띄우기(자리, { 저장소, 보내기: () => 미룸.promise });
  자리.누르기('내기');
  const 기다림 = 자리.innerHTML;
  기록 = 일화기록({ call: '언니', team: 'rivet', addr: '언니' }); // 부모 창이 이 창의 기록에 먼저 적었고 계정의 답은 아직이다
  조.그리기();
  assert.equal(자리.innerHTML, 기다림);
  조.다시읽기();
  assert.equal(자리.innerHTML, 기다림);
  미룸.resolve({ result: 'failed' });
  await 답닿기();
  assert.match(자리.innerHTML, /아직 저장하지 못했어요/);
  assert.doesNotMatch(자리.innerHTML, /냈어요/);

  const 사본 = 보내는판({ call: '누나' }, [async () => ({ result: 'device' })]); // 저장소가 띄울 때의 사본이라 낸 값이 거기에 없다
  사본.자리.누르기('내기');
  await 답닿기();
  const 낸화면 = 사본.자리.innerHTML;
  assert.match(낸화면, /이 기기에 저장했어요/);
  사본.조.다시읽기();
  assert.equal(사본.자리.innerHTML, 낸화면);
});

test('지원서 언어: 세 언어로 그리고, 바꿔도 고른 값과 기다림과 받은 답을 지킨다', async () => {
  const 미룸 = Promise.withResolvers();
  const { 자리, 조, 보낸 } = 보내는판({ call: '선배', dream: 'actor' }, [() => 미룸.promise], { 언어: 'en', 다음으로() {} });
  assert.match(자리.innerHTML, /<section [^>]*lang="en">[\s\S]*>Submit application</);
  assert.match(자리.innerHTML, /“Hello, Seoul” cast room[\s\S]*NOCTIN frame/);
  자리.누르기('팀', 'noctin');
  조.언어바꾸기('mn');
  assert.match(자리.innerHTML, /<section [^>]*lang="mn">[\s\S]*>Өргөдөл илгээх</);
  assert.deepEqual(눌린팀(조), ['noctin']);
  자리.누르기('내기');
  assert.ok(자리.innerHTML.includes(기다리는단추('Хадгалж байна')));
  조.언어바꾸기('ko');
  assert.ok(자리.innerHTML.includes(기다리는단추('저장하고 있어요')), '기다리던 중이다');
  assert.equal(보낸.length, 1, '언어를 바꿔도 다시 보내지 않는다');
  조.언어바꾸기('mn');
  미룸.resolve({ result: 'device' });
  await 답닿기();
  assert.match(자리.innerHTML, /Өргөдөл илгээгдлээ[\s\S]*Энэ төхөөрөмжид хадгаллаа[\s\S]*>Дараах</);
  조.언어바꾸기('en');
  assert.match(자리.innerHTML, /Application submitted[\s\S]*Saved on this device[\s\S]*<dd><span lang="ko">선배<\/span><\/dd>[\s\S]*<dd>NOCTIN<\/dd>[\s\S]*>Next</);

  const 못냄 = 보내는판({ call: '언니' }, [async () => ({ result: 'failed', reason: '낼수없음' })]);
  못냄.자리.누르기('내기');
  await 답닿기();
  for (const 언어 of ['en', 'mn', 'ko']) {
    못냄.조.언어바꾸기(언어);
    const 글 = 문만(못냄.자리.innerHTML).replace(/\s+/g, ' ');
    assert.ok(글.includes(조각.지원서글들[언어].실패) && 글.includes(조각.지원서글들[언어].다시), 언어);
    assert.ok(맨글(못냄.자리.innerHTML).replace(/<\/?span[^>]*>/g, '').includes(조각.지원서까닭글.낼수없음[언어]), 언어);
  }
  assert.match(못냄.자리.innerHTML, /내기 전에는 고칠\u00a0수\u00a0있어요[\s\S]*「선배」\u2060면 팀도 골라야 낼\u00a0수\u00a0있어요/, '「고칠 수 있어요」와 「선배」의 꼬리가 줄 끝에서 갈라지지 않게 잇는다');
});

test('지원서 몽골어: 붙임표 뒤의 어미(작품 이름의 -ийн, 화 번호의 -р)가 줄 끝에서 떨어지지 않게 잇는다', async () => {
  const { 자리, 조 } = 보내는판({ call: '언니', dream: 'actor' }, [async () => ({ result: 'failed', reason: '1화안마침' })], { 언어: 'mn' });
  assert.ok(자리.innerHTML.includes('«Сайн уу, Сөүл»-\u2060ийн жүжигчдийн өрөө'));
  자리.누르기('내기');
  await 답닿기();
  assert.ok(자리.innerHTML.includes('1-\u2060р ангийг'));
  assert.ok(맨글(자리.innerHTML).includes(조각.지원서까닭글['1화안마침'].mn));
  assert.ok(!/-(?=[а-яёөү])/.test(자리.innerHTML), '잇지 않은 붙임표가 남았다');
  조.언어바꾸기('en');
  assert.ok(!자리.innerHTML.includes('\u2060'), '영어 글은 건드리지 않는다');
});

test('지원서 몽골어: 멤버 이름은 키릴 글자이고 두 리더는 2화 강의와 같은 이름이다. 팀 이름은 영어 그대로다', () => {
  const 얼굴들 = 언어 => [...보내는판({ call: '선배' }, [안오는답], { 언어 }).자리.innerHTML.matchAll(/<span class="wg-face"><img [^>]*?alt="([^"]*)"[^>]*><small>([^<]*)<\/small>/g)].map(([, 그림, 글]) => {
    assert.equal(그림, 글, '그림을 읽어 주는 이름과 보이는 이름');
    return 글;
  });
  const 몽골어 = Object.fromEntries(얼굴들('ko').map((이름, i) => [이름, 얼굴들('mn')[i]]));
  assert.deepEqual(몽골어, { 카린: 'Карин', 루이: 'Руи', 레아: 'Реа', 윤슬: 'Юнсүл', 태혁: 'Тэхёг', 카일: 'Кайл', 도하: 'Доха', 제이든: 'Жэйдэн' });
  // 강의의 말하는 이는 「팀 리더 이름」이다. 한 학생이 강의와 지원서에서 같은 사람을 두 이름으로 보지 않는다.
  for (const [team, 열쇠] of [['rivet', 'speaker.leader-rivet'], ['noctin', 'speaker.leader-noctin']]) {
    const { 이름, 영어, 멤버 } = 인물표[team];
    assert.deepEqual(EP02_MN[열쇠], [`${이름} 리더 ${멤버.리더.이름}`, `${영어} хамтлагийн ахлагч ${몽골어[멤버.리더.이름]}`]);
  }
  const { 자리 } = 보내는판({ call: '선배' }, [안오는답], { 언어: 'mn' });
  assert.deepEqual([...자리.innerHTML.matchAll(/<span class="wg-card-top"><b>([^<]*)<\/b>/g)].map(x => x[1]), ['RIVET', 'NOCTIN']);
});

test('지원서 언어: 모르는 언어는 처음이면 한국어로 열고, 바꾸라고 하면 그대로 둔다', () => {
  for (const 언어 of [undefined, null, '', 'fr', 'KO', 'constructor', '__proto__', 0]) {
    const { 자리, 조 } = 보내는판({ call: '언니' }, [안오는답], { 언어 });
    assert.match(자리.innerHTML, /<section [^>]*lang="ko">/, String(언어));
    조.언어바꾸기('en');
    const 앞 = 자리.innerHTML;
    조.언어바꾸기(언어);
    assert.equal(자리.innerHTML, 앞, String(언어));
  }
});

test('지원서 초점: 다시 그려도 누르던 단추에 남고, 내면 낸 제목으로 옮기며, 다른 곳을 쓰고 있으면 빼앗지 않는다', async t => {
  const 시계 = 시계쥐기(t);
  const { 자리, 조 } = 보내는판({}, [async () => ({ result: 'failed' }), async () => ({ result: 'account' })], { 다음으로() {} });
  자리.누르기('부르는말', '선배');
  assert.equal(자리.초점, '부르는말 선배');
  자리.누르기('팀', 'noctin');
  assert.equal(자리.초점, '팀 noctin');
  조.언어바꾸기('en');
  assert.equal(자리.초점, '팀 noctin');
  자리.누르기('내기');
  assert.equal(자리.초점, '내기', '기다리는 동안에도 초점을 잃지 않는다');
  await 답닿기();
  assert.equal(자리.초점, '내기', '「다시 저장하기」에 남는다');
  assert.deepEqual(자리.보인것, [['발', { block: 'nearest' }]], '못 한 까닭이 있는 줄을 보인다');
  시계.때 += 1000;
  자리.누르기('내기');
  await 답닿기();
  assert.equal(자리.초점, '낸 제목');
  assert.deepEqual(자리.초점옵션, { preventScroll: true });
  assert.deepEqual(자리.보인것.at(-1), ['제목', { block: 'nearest' }]);
  조.언어바꾸기('mn');
  assert.equal(자리.초점, '낸 제목');
  자리.단추('다음').focus();
  조.언어바꾸기('ko');
  assert.equal(자리.초점, '다음');
  assert.equal(자리.보인것.length, 2, '언어를 바꿀 때는 자리를 옮기지 않는다');

  // 누를 때 단추에 초점이 가지 않는 브라우저(사파리: body나, 재생 화면이 초점을 받게 둔 자리에 남는다)와, 기다리는 사이 다른 곳을 쓰기 시작한 때
  for (const [어디, 바람] of [['body', '낸 제목'], ['자리', '낸 제목'], ['밖', '밖']]) {
    const 미룸 = Promise.withResolvers();
    const 판 = 보내는판({ call: '언니' }, [() => 미룸.promise]);
    판.자리.누르기('내기');
    판.자리.ownerDocument.activeElement = { body: 판.자리.ownerDocument.body, 자리: 판.자리, 밖: { tagName: 'INPUT' } }[어디];
    미룸.resolve({ result: 'account' });
    await 답닿기();
    assert.equal(판.자리.초점, 바람, 어디);
  }
});

test('지원서 글: 세 언어의 칸이 같고, 빈 글이나 다른 언어가 섞인 글이 없으며, 거절 까닭 네 이름이 모두 있다', () => {
  const { 지원서글들, 지원서까닭글 } = 조각;
  assert.equal(지원서글들.ko, 조각.지원서글);
  assert.deepEqual(Object.keys(지원서글들), ['ko', 'en', 'mn']);
  assert.deepEqual(Object.keys(지원서까닭글).sort(), ['1화안마침', '그밖', '낼수없음', '저장충돌', '지원서없음'].sort());
  const 제글자 = { ko: /[가-힣]/, en: /[A-Za-z]/, mn: /[Ѐ-ӿ]/ };
  const 남의글자 = { ko: /[Ѐ-ӿ]|[A-Za-z]/, en: /[가-힣Ѐ-ӿ]/, mn: /[가-힣A-Za-z]/ };
  for (const 언어 of Object.keys(지원서글들)) {
    assert.deepEqual(Object.keys(지원서글들[언어]), Object.keys(지원서글들.ko), 언어);
    const 글들 = [...Object.entries(지원서글들[언어]), ...Object.entries(지원서까닭글).map(([k, v]) => [k, v[언어]])];
    for (const [칸, 글] of 글들) {
      assert.match(글, 제글자[언어], `${언어} ${칸}`);
      // 화면의 단추에 적힌 한국어 낱말 하나(선배)만 다른 언어의 글에 그대로 둔다.
      assert.doesNotMatch(글.replace('{팀}', '').replace('선배', 언어 === 'ko' ? '선배' : ''), 남의글자[언어], `${언어} ${칸}`);
      assert.doesNotMatch(글, /[·—]|\s{2}|^\s|\s$|서울행|\d급/, `${언어} ${칸}`);
      assert.equal(글.includes('{팀}'), 칸 === '팀방', `${언어} ${칸}`);
    }
  }
});

test('지원서 글: 종이 머리의 공고 두 줄은 2화 대본의 공고와 2화 강의의 몽골어와 같다', () => {
  const [위, 가운데] = 이화.촬영일.flatMap(d => d.줄 ?? []).filter(줄 => 줄.글 === '공고');
  const { ko, en, mn } = 조각.지원서글들;
  assert.deepEqual([ko.머리위, en.머리위, mn.머리위], [위.말, 위.뜻, EP02_MN['notice-1'][1]]);
  // 공고의 큰 글씨에는 「(남녀 함께)」가 붙어 있다. 지원서의 제목은 그 앞까지다.
  assert.ok(가운데.말.startsWith(`${ko.제목}(`) && 가운데.뜻.startsWith(`${en.제목} (`) && EP02_MN['notice-2'][1].startsWith(`${mn.제목} (`));
});

test('지원서 글: 저장하는 말은 2화 마침 화면의 말과 같다(한 학생이 한 화 안에서 둘 다 본다)', () => {
  const 까닭들 = ['저장충돌', '지원서없음', '그밖'];
  for (const 언어 of ['ko', 'en', 'mn']) {
    const 글 = 조각.지원서글들[언어], 마침 = 재생기글[언어];
    assert.deepEqual(
      [글.저장중, 글.실패, 글.다시, 글.이기기, ...까닭들.map(k => 조각.지원서까닭글[k][언어])].map(s => s.replaceAll('’', "'")),
      [마침.saving, 마침.notSaved, 마침.saveAgain, 마침.savedDevice, ...까닭들.map(k => 마침.saveWhy[k])].map(s => s.replaceAll('’', "'")),
      언어,
    );
  }
});

test('지원서 글: 어느 언어, 어느 때든 채우지 않은 자리가 없고, 영어와 몽골어 화면의 한국어는 한국어로 표시한 부르는 말뿐이다', async () => {
  for (const 언어 of ['ko', 'en', 'mn']) {
    for (const dream of ['idol', 'actor']) {
      const 그림들 = [];
      for (const [더, 답] of [[{}, null], [{ call: '언니' }, null], [{ call: '선배' }, null], [{ call: '누나' }, { result: 'failed', reason: '낼수없음' }], [{ call: '누나' }, { result: 'device' }]]) {
        const { 자리 } = 보내는판({ ...더, dream }, [async () => 답], { 언어, 다음으로() {} });
        그림들.push(자리.innerHTML);
        if (!답) continue;
        자리.누르기('내기');
        그림들.push(자리.innerHTML);
        await 답닿기();
        그림들.push(자리.innerHTML);
      }
      for (const 그림 of 그림들) {
        assert.doesNotMatch(그림, /\{|\}|undefined|null|NaN/);
        if (언어 === 'ko') continue;
        const 표시한말 = [...그림.matchAll(/<span lang="ko">([^<]*)<\/span>/g)].map(x => x[1]);
        assert.ok(표시한말.every(말 => 부르는말.includes(말)), 표시한말.join());
        assert.doesNotMatch(문만(그림.replace(/<span lang="ko">[^<]*<\/span>/g, '')), /[가-힣]/, 언어);
        for (const [, alt] of 그림.matchAll(/ alt="([^"]*)"/g)) assert.doesNotMatch(alt, /[가-힣]/, alt);
      }
    }
  }
});

test('지원서: 부르는 파일은 상대 주소의 넷뿐이다(공개판과 개발 서버가 싣는 목록)', () => {
  const 글 = fs.readFileSync(path.join(조각폴더, '지원서.mjs'), 'utf8');
  assert.deepEqual([...글.matchAll(/\bfrom\s+'([^']+)'|\bimport\s*\(?\s*'([^']+)'/g)].map(x => x[1] ?? x[2]), ['../인물표.mjs', '../팀정하기.mjs', '../진도기록.mjs', './공통.mjs']);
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
  // 재생기(drama/pilot/pilot.css)의 button:disabled 흐림이 잠긴 채 눌린 칸(고른 말, 정해진 팀, 낸 지원서의 카드)에 닿지 않는다.
  assert.match(css, /\.wg-opt:disabled,\.wg-card:disabled\{opacity:1\}/);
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

// 솔리오 「시스템 건강」(2026-12-02)의 방 모델(renderer/rsi-health-model.mjs)과 컨트롤러 연결(orb-face.mjs의 rsiAction).
// 모델: 미노출 · 오류 · 정상 · 멈춤 · 꺼둠 · 오래된 계기판, 보이지 않는 글자와 가운뎃점 · 줄표 걷기, 제안 O/X, 되돌리기 두 번 누르기의 모습.
// 컨트롤러: 볼 계정에게만 방이 서고, 되돌리기는 같은 단추를 정해진 시간 안에 두 번 눌러야 본체를 부른다.
// 끝의 이어 보기는 임시 폴더의 RSI 방을 본체(src/rsi-health.cjs)로 읽어 모델까지 지나게 한다.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { rsiHealthView, rsiActionNotice, rsiRevertible, parseDecisionArg, decisionArg, trendLine, clean, rowSpeech, RSI_HEALTH_NAME, RSI_ARM_MS, RSI_DECISIONS, LIMITS } from '../renderer/rsi-health-model.mjs';
import { createOrbFaceController, SOLIO_PROGRAMS } from '../renderer/orb-face.mjs';

const require = createRequire(import.meta.url);
const { createRsiHealth, proposalId, validId } = require('../src/rsi-health.cjs');

// 시각은 이 PC의 시간대로 만든다(화면은 이 PC의 시각으로 말한다)
const NOW = new Date(2026, 11, 2, 15, 0).getTime();
const local = (m, d, h = 0, min = 0) => new Date(2026, m - 1, d, h, min).toISOString();
const C = n => String(n).repeat(40);
const UP = C(1), KEPT = C(2), FAILED = C(3);
const PID = 'a9cc386d515d7679', RID = '5893410215627b74';
const C0 = String.fromCharCode;
const BANNED = [C0(0x00b7), C0(0x2014), C0(0x2013), C0(0)];

const LATEST = (patch = {}) => ({
  day: '2026-12-02', from: 'daily', at: local(12, 2, 5, 13),
  지침: { 비만문서: [{ 경로: 'docs/AI_운영원칙.md', 글자: 16775, 상한비율: 89 }], 낡은곳: { 상태: '측정됨', 물러남수: 56, 사라짐수: 0, 계획표수: 0 }, 만료수: 1, 누적수: 0, 깨진길수: 129, 중복수: 2, 사람차례수: 83 },
  완성도: { 상태: '측정됨', 평균첫판통과율: 73, 전체넘김: 31, 막기뒤넘김: 0, 올릴차례: [{ 길: '그래픽', 이름: '화면작음어두움', 편수: 13 }] },
  고르심: { 상태: '측정됨', 전체적중률: 76, 기다림수: 31 },
  수집: { 상태: '측정됨', 켜진수: 19, 문제수: 1, 문제: [{ 이름: '수요 스캔', 상태: '기록없음', 경과일: null, 읽는곳있음: true }] },
  속도: {
    관문대조: { 상태: '측정됨', 전체편수: 60, 못넘음3배이상: 9, 자리상위: [{ 자리: '이해 점수', 수: 6 }, { 자리: '같아 보임', 수: 5 }] },
    검수반복: { 상태: '측정됨', 사슬2회이상: 33, 목록: [{ 이름: 'handsfree-ops-1130', 회차: 14 }] },
    크레딧작업: { 상태: '측정됨', 실패수: 1, 실패목록: [{ 작업: 'PULSE의뢰확인', 상태: '실패' }] },
  },
  자동고침: [{ 경로: 'docs/현장노트/배포_공개.md', 점수: 112, 만료: 0, 깨진길: 47, 낡은: 9, 중복: 0 }, { 경로: 'docs/현장노트/AI_CLI.md', 점수: 28, 만료: 0, 깨진길: 0, 낡은: 13, 중복: 1 }],
  재설계: [{ 영역: '지침', 제목: 'docs/AI_운영원칙.md 분할 및 압축', 근거: '16,775자(상한 89%)' }],
  ...patch,
});
const RUNS = () => [
  { id: '202612012340-abcdef', 종류: 'doc-diet', 상태: '올림', 시작: local(12, 1, 23, 40), 커밋: UP, 경로들: ['docs/현장노트/배포_공개.md'], 무엇: '배포 노트 정리', 제안들: [] },
  { id: '202611250340-abcdee', 종류: 'doc-diet', 상태: '유지', 시작: local(11, 25, 3, 40), 커밋: KEPT, 경로들: ['docs/현장노트/AI_CLI.md'], 무엇: '', 제안들: [] },
  { id: '202611220340-abcded', 종류: 'doc-diet', 상태: '못 고침', 시작: local(11, 22, 3, 40), 커밋: FAILED, 경로들: [], 까닭: '정적 관문 차단', 제안들: [] },
];
const SUMMARY = (patch = {}) => ({
  version: 1, readAt: new Date(NOW).toISOString(), status: 'ok', paused: false, off: false, offAt: null, pauseInfo: null, running: false,
  latest: LATEST(), snapshotProblem: null,
  trend: [
    { day: '2026-12-02', from: 'daily', 낡은곳: 56, 첫판통과율: 73, 관문3배: 9, 재검수: 33 },
    { day: '2026-11-25', from: 'daily', 낡은곳: 70, 첫판통과율: 68, 관문3배: 9, 재검수: 40 },
  ],
  runs: RUNS(),
  lessons: [{ 때: local(11, 28, 3, 40), 종류: 'doc-diet', 경로들: ['docs/현장노트/영상.md'], 걸린기준: '제작절차 정리 뒤 영상 넘김이 늘었다', 커밋: C(9), 원본커밋: C(8) }],
  proposals: [
    { id: PID, 영역: '지침', 제목: 'docs/AI_운영원칙.md 분할 및 압축', 이득: '', 근거: '16,775자(상한 89%)', 질문: '', from: 'snapshot', day: '2026-12-02', decision: null },
    { id: RID, 영역: '', 제목: '관문 하나를 줄인다', 이득: '빨라집니다', 근거: '9편', 질문: '줄일까요? (O/X)', from: 'run', run: '202612012340-abcdef', day: '2026-12-02', decision: { status: '보류', note: '', decidedAt: local(12, 1, 9) } },
  ],
  decisions: { [RID]: { status: '보류', note: '', decidedAt: local(12, 1, 9) } },
  ...patch,
});
const ok = s => ({ ok: true, available: true, summary: s });
const view = (patch, ui) => rsiHealthView(ok(SUMMARY(patch)), NOW, ui);
const row = (v, key) => v.rows.find(r => r.key === key);
/* 제어문자(NUL 포함)와 보이지 않는 글자, 글 방향을 뒤집는 글자. JSON.stringify는 제어문자를 \u0000처럼 바꿔 써서 그 글로는 찾지 못한다 */
const HIDDEN_CHAR = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/;
/** 직렬화하지 않고 객체 · 배열의 실제 문자열 값과 키를 모두 돌며 금지 문자(가운뎃점 · 줄표 · NUL)와 제어문자를 직접 찾는다 */
const noBanned = (value, label) => {
  const seen = new Set();
  const look = (text, where) => {
    for (const ch of BANNED) assert.equal(text.includes(ch), false, `${label} ${where}: U+${ch.codePointAt(0).toString(16).padStart(4, '0')}`);
    const hit = HIDDEN_CHAR.exec(text);
    assert.equal(hit, null, `${label} ${where}: U+${hit ? hit[0].codePointAt(0).toString(16).padStart(4, '0') : ''}`);
  };
  const walk = (v, where) => {
    if (typeof v === 'string') { look(v, where); return; }
    if (v === null || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    for (const key of Reflect.ownKeys(v)) {
      if (typeof key !== 'string') continue;
      look(key, `${where} key`);
      walk(v[key], `${where}.${key}`);
    }
  };
  walk(value, '');
};

test('the banned-character check reads the real strings and keys, so it catches NUL and other control characters', () => {
  assert.throws(() => noBanned({ a: [`보통 글${C0(0)}`] }, 'self'), /U\+0000/, 'a NUL inside an array value');
  assert.throws(() => noBanned([{ deep: { er: `가${C0(0x1b)}나` } }], 'self'), /U\+001b/, 'an escape character deep inside');
  assert.throws(() => noBanned({ [`열쇠${C0(0x00b7)}`]: 1 }, 'self'), /U\+00b7/, 'a middle dot in a key');
  assert.throws(() => noBanned({ a: `줄${C0(10)}바꿈` }, 'self'), /U\+000a/, 'a line break');
  assert.throws(() => noBanned(['방향', `뒤집기${C0(0x202e)}`], 'self'), /U\+202e/);
  assert.throws(() => noBanned({ a: `멈춤 ${C0(0x2014)} 까닭` }, 'self'), /U\+2014/);
  assert.equal(JSON.stringify({ a: C0(0) }).includes(C0(0)), false, 'why serialising first could never find NUL');
  const loop = { a: '괜찮은 글' }; loop.self = loop;
  noBanned(loop, 'a loop is walked once');
});

/* ── 모델 ── */

test('the program is named as Yuho named it and stands after 계정 건강, before 사무실 and 워크플로우', () => {
  assert.equal(RSI_HEALTH_NAME, '시스템 건강');
  const keys = SOLIO_PROGRAMS.map(p => p.key);
  assert.deepEqual(keys, ['subs', 'backup', 'visits', 'health', 'rsi', 'office', 'workflows']);
  assert.equal(SOLIO_PROGRAMS.find(p => p.key === 'rsi').label, '시스템 건강');
});

test('nothing shows when the program is not offered', () => {
  assert.deepEqual(rsiHealthView(null, NOW), { visible: false });
  assert.deepEqual(rsiHealthView({ ok: true, available: false }, NOW), { visible: false });
  assert.deepEqual(rsiHealthView({ ok: false, code: 'SIGN_IN_REQUIRED' }, NOW), { visible: false });
});

test('a record that could not be read still offers to measure again', () => {
  const v = rsiHealthView({ ok: false, available: true, code: 'UNREADABLE' }, NOW);
  assert.deepEqual([v.visible, v.say, v.then, v.problem, v.rows], [true, '시스템 건강 기록을 읽지 못했습니다.', '다음 점검 때 다시 쓰면 저절로 보입니다.', 'UNREADABLE', []]);
  assert.deepEqual(v.acts, [{ act: 'rsi-refresh', label: '지금 다시 재기', primary: true, disabled: false }]);
  const newer = rsiHealthView(ok({ ...SUMMARY(), version: 2 }), NOW);
  assert.deepEqual([newer.problem, newer.then], ['VERSION', '앱보다 새 꼴로 쓴 기록입니다. 앱을 업데이트하면 보입니다.']);
});

test('a healthy system says so in one sentence, with the two top buttons and five rows', () => {
  const v = view();
  assert.equal(v.visible, true);
  assert.equal(v.say, '지금 자동화 시스템이 정상적으로 돌고 있습니다.');
  assert.equal(v.then, '재설계 제안 1건이 결정을 기다립니다.');
  assert.equal(v.when, '12월 2일 05:13에 잰 계기판입니다. 매일 새벽에 다시 잽니다.');
  assert.equal(v.scope, '계기판 2일치, 무인 실행 3건');
  assert.deepEqual([v.stale, v.problem, v.note], [false, null, '']);
  assert.deepEqual(v.acts, [{ act: 'rsi-refresh', label: '지금 다시 재기', primary: true, disabled: false }, { act: 'rsi-pause', label: '일시 정지', disabled: false }]);
  assert.deepEqual(v.rows.map(r => [r.key, r.nm]), [['proposals', '재설계 제안'], ['diet', '마감과 지침 군살'], ['quality', '완성도와 수집'], ['speed', '속도와 관문'], ['runs', '최근 무인 실행과 교훈']]);
  assert.equal(rowSpeech(row(v, 'proposals')), '재설계 제안, 1건, 결정을 기다리는 제안 1건, 정한 제안 1건');
  noBanned(v, 'healthy view');
  const quiet = view({ proposals: [] });
  assert.equal(quiet.then, '마지막 무인 실행은 12월 1일에 정리한 문서를 반영했습니다.');
});

test('the four measuring rows carry the numbers of the latest snapshot', () => {
  const v = view();
  const diet = row(v, 'diet');
  assert.deepEqual([diet.mid, diet.val, diet.when], ['비만 문서 1개, 낡은 곳 56곳', '자동 고침 후보 2곳', '깨진 경로 129건']);
  assert.deepEqual(diet.more.find(m => m[0] === 'row'), ['row', 'docs/AI_운영원칙.md', '16,775자, 상한의 89%', '비만', '', 1]);
  assert.deepEqual(diet.more.filter(m => m[0] === 'gauge'), [
    ['gauge', 'docs/현장노트/배포_공개.md', 100, '112점', '만료 0, 깨진 경로 47, 낡은 표현 9, 중복 0'],
    ['gauge', 'docs/현장노트/AI_CLI.md', 25, '28점', '만료 0, 깨진 경로 0, 낡은 표현 13, 중복 1'],
  ]);
  const quality = row(v, 'quality');
  assert.deepEqual([quality.mid, quality.val, quality.when], ['첫 판 통과율 73%, 고르심 적중률 76%', '수집 점검 1개', '넘김 31건']);
  assert.deepEqual(quality.more.filter(m => m[0] === 'gauge').map(m => [m[1], m[2], m[3]]), [['첫 판 통과율', 73, '73%'], ['고르심 적중률', 76, '76%']]);
  assert.ok(quality.more.some(m => m[0] === 'row' && m[1] === '수요 스캔' && m[2] === '기록 없음'));
  const speed = row(v, 'speed');
  assert.deepEqual([speed.mid, speed.val], ['3배 이상 놓친 편 9편, 반복 재검수 33건', '주의 1건']);
  assert.deepEqual(speed.more.find(m => m[1] === '관문 못 넘음 중 3배 이상'), ['row', '관문 못 넘음 중 3배 이상', '많이 걸린 자리: 이해 점수 6, 같아 보임 5', '9편', '전체 60편', 1]);
  assert.deepEqual(speed.more.slice(-2), [['head', '최근 14일 추이'], ['text', '11월 25일부터 12월 2일까지 낡은 곳은 70곳에서 56곳으로, 첫 판 통과율은 68%에서 73%로, 관문에서 놓친 큰 편은 9편 그대로, 반복 재검수는 40건에서 33건으로 바뀌었습니다.']]);
  const unmeasured = view({ latest: LATEST({ 완성도: { 상태: '확인불가' }, 고르심: { 상태: '확인불가' }, 수집: { 상태: '확인불가' } }) });
  assert.deepEqual([row(unmeasured, 'quality').mid, row(unmeasured, 'quality').val], ['첫 판 통과율 확인 못 함, 고르심 적중률 확인 못 함', '수집 확인 못 함'], 'what was not measured is not shown as 0');
});

test('a gate comparison that could not be checked is not said as zero blocked (GA7)', () => {
  const sayOf = gate => row(view({ latest: LATEST({ 속도: { ...LATEST().속도, 관문대조: gate } }) }), 'speed').more[0];
  assert.deepEqual(sayOf({ 상태: '확인불가' }), ['say', '관문 대조 기록을 아직 확인하지 못했습니다.']);
  assert.deepEqual(sayOf({ 상태: '측정됨', 전체편수: 10, 못넘음3배이상: null }), ['say', '관문 대조 기록을 아직 확인하지 못했습니다.'], 'measured but without the number');
  assert.deepEqual(sayOf({ 상태: '측정됨', 전체편수: 10, 못넘음3배이상: 0, 자리상위: [] }), ['say', '관문이 성과 좋은 편을 막은 기록은 지금 없습니다.'], 'only a real 0 says none');
  assert.deepEqual(sayOf({ 상태: '측정됨', 전체편수: 60, 못넘음3배이상: 9, 자리상위: [] }), ['say', '성과가 3배 넘게 난 편 가운데 9편이 관문을 못 넘었습니다. 관문이 좋은 편을 막는지 볼 때입니다.']);
  const unchecked = row(view({ latest: LATEST({ 속도: { ...LATEST().속도, 관문대조: { 상태: '확인불가' } } }) }), 'speed');
  assert.equal(unchecked.more.find(m => m[1] === '관문 못 넘음 중 3배 이상')[3], '확인 못 함');
});

test('the trend line compares the oldest and the newest day, and waits for two days', () => {
  assert.equal(trendLine([]), '추이는 이틀치가 쌓이면 보입니다.');
  assert.equal(trendLine([{ day: '2026-12-02', 낡은곳: 3 }]), '추이는 이틀치가 쌓이면 보입니다.');
  assert.equal(trendLine([{ day: '2026-12-02', 낡은곳: 3 }, { day: '2026-12-01', 낡은곳: 3 }]), '12월 1일부터 12월 2일까지 낡은 곳은 3곳 그대로입니다.');
  assert.equal(trendLine([{ day: '2026-12-02' }, { day: '2026-12-01' }]), '비교할 숫자가 아직 모자랍니다.');
});

test('switched off, it says so first and the main button is 다시 켜기', () => {
  const v = view({ status: 'off', off: true, paused: true, offAt: local(12, 1, 22) });
  assert.equal(v.say, '자동 개선을 일시 정지해 두었습니다.');
  assert.equal(v.then, '12월 1일부터 멈춰 있습니다. 「다시 켜기」를 누르면 다음 새벽 점검부터 이어 갑니다.');
  assert.deepEqual(v.acts, [{ act: 'rsi-refresh', label: '지금 다시 재기', primary: false, disabled: false }, { act: 'rsi-resume', label: '다시 켜기', primary: true, disabled: false }]);
});

test('paused by itself, it gives the reason, and 다시 켜기 waits while revert records are being matched', () => {
  const why = `자동 개선 커밋이 수동으로 되돌려졌다 ${C0(0x2014)} 확인 필요${C0(0x202e)}${C0(10)}끝`;
  const v = view({ status: 'paused', paused: true, pauseInfo: { 까닭: why, 대기: 0 } });
  assert.equal(v.say, '자동 개선이 스스로 멈춰 있습니다.');
  assert.equal(v.then, '이유는 「자동 개선 커밋이 수동으로 되돌려졌다, 확인 필요 끝」입니다. 확인한 뒤 「다시 켜기」를 누르면 다음 새벽 점검부터 이어 갑니다.');
  assert.equal(v.acts[1].disabled, false);
  const pending = view({ status: 'paused', paused: true, pauseInfo: { 까닭: '수동 되돌리기 명령 실행', 대기: 1 } });
  assert.match(pending.then, /되돌리기 기록을 맞추는 중이라 다음 새벽 점검에서 정리가 끝난 뒤에 다시 켤 수 있습니다\.$/);
  assert.deepEqual(pending.acts[1], { act: 'rsi-resume', label: '다시 켜기', primary: true, disabled: true });
  noBanned([v, pending], 'paused');
});

test('switched off while revert records are still being matched, it does not ask for the locked 다시 켜기', () => {
  const v = view({ status: 'off', off: true, paused: true, offAt: local(12, 1, 22), pauseInfo: { 까닭: '수동 되돌리기 명령 실행', 대기: 2 } });
  assert.equal(v.say, '자동 개선을 일시 정지해 두었습니다.');
  assert.equal(v.then, '12월 1일부터 멈춰 있습니다. 되돌리기 기록을 맞추는 중이라 다음 새벽 점검에서 정리가 끝난 뒤에 다시 켤 수 있습니다.');
  assert.equal(v.then.includes('누르면'), false, 'no sentence asks for a button that cannot be pressed');
  assert.deepEqual(v.acts[1], { act: 'rsi-resume', label: '다시 켜기', primary: true, disabled: true });
  const clear = view({ status: 'off', off: true, paused: true, offAt: local(12, 1, 22), pauseInfo: { 까닭: '되돌림', 대기: 0 } });
  assert.equal(clear.then, '12월 1일부터 멈춰 있습니다. 「다시 켜기」를 누르면 다음 새벽 점검부터 이어 갑니다.');
  assert.equal(clear.acts[1].disabled, false);
  noBanned([v, clear], 'off and pending');
});

test('a 멈춤.json that cannot be read locks 다시 켜기 and asks to check the file, paused or switched off (A3)', () => {
  const ask = '멈춤 기록 파일을 읽을 수 없어 자동으로 다시 켤 수 없습니다. 파일을 확인해 주세요.';
  for (const problem of ['UNREADABLE', 'TOO_LARGE']) {
    const paused = view({ status: 'paused', paused: true, pauseInfo: { 까닭: '', 대기: 0, problem } });
    assert.equal(paused.say, '자동 개선이 스스로 멈춰 있습니다.');
    assert.equal(paused.then, ask, problem);
    assert.deepEqual(paused.acts[1], { act: 'rsi-resume', label: '다시 켜기', primary: true, disabled: true });
    const off = view({ status: 'off', off: true, paused: true, offAt: local(12, 1, 22), pauseInfo: { 까닭: '', 대기: 0, problem } });
    assert.equal(off.then, `12월 1일부터 멈춰 있습니다. ${ask}`);
    assert.equal(off.then.includes('누르면'), false, 'no sentence asks for a button that cannot be pressed');
    assert.equal(off.acts[1].disabled, true);
    noBanned([paused, off], `stop ${problem}`);
  }
  const readable = view({ status: 'paused', paused: true, pauseInfo: { 까닭: '되돌림', 대기: 0, problem: null } });
  assert.equal(readable.acts[1].disabled, false);
  assert.equal(rsiActionNotice('rsi-resume', { ok: false, code: 'STOP_UNREADABLE' }), '멈춤 기록 파일을 읽을 수 없어 다시 켜지 못했습니다. 파일을 확인해 주세요.');
});

test('a snapshot measured without the remote is not called healthy: the top line and the measured line ask for a check', () => {
  const v = view({ latest: LATEST({ 원격미확인: true }) });
  assert.equal(v.unchecked, true);
  assert.equal(v.say, '원격 기준을 확인하지 못한 상태로 잰 판이라 확인이 필요합니다.');
  assert.equal(v.then, '재설계 제안 1건이 결정을 기다립니다.');
  assert.equal(`${v.say} ${v.then}`.includes('정상'), false, 'it never says the system runs normally');
  assert.equal(v.when, '12월 2일 05:13에 잰 계기판입니다. 원격 기준을 확인하지 못한 채 잰 판이라 확인이 필요합니다. 매일 새벽에 다시 잽니다.');
  const quiet = view({ latest: LATEST({ 원격미확인: true }), proposals: [] });
  assert.equal(quiet.then, '마지막 무인 실행은 12월 1일에 정리한 문서를 반영했습니다.');
  // 도는 중이라는 말은 둘째 줄로 내려 지킨다
  const running = view({ latest: LATEST({ 원격미확인: true }), running: true });
  assert.deepEqual([running.say, running.then], ['원격 기준을 확인하지 못한 상태로 잰 판이라 확인이 필요합니다.', '자동 개선이 지금 돌고 있습니다. 재설계 제안 1건이 결정을 기다립니다.']);
  // 멈춤이 먼저고, 잰 때 줄은 그대로 확인을 부탁한다
  const paused = view({ status: 'paused', paused: true, latest: LATEST({ 원격미확인: true }), pauseInfo: { 까닭: '되돌림', 대기: 0 } });
  assert.equal(paused.say, '자동 개선이 스스로 멈춰 있습니다.');
  assert.match(paused.when, /원격 기준을 확인하지 못한 채 잰 판이라 확인이 필요합니다\./);
  // 평소 판은 그대로다
  const normal = view({ latest: LATEST({ 원격미확인: false }) });
  assert.deepEqual([normal.unchecked, normal.say, normal.when], [false, '지금 자동화 시스템이 정상적으로 돌고 있습니다.', '12월 2일 05:13에 잰 계기판입니다. 매일 새벽에 다시 잽니다.']);
  assert.equal(view({ latest: LATEST({ 원격미확인: 'true' }) }).unchecked, false, 'only the boolean true counts');
  noBanned([v, quiet, running, paused], 'unchecked');
});

test('an old snapshot is said first and the rest moves below it, without calling the system normal', () => {
  const v = view({ latest: LATEST({ at: local(11, 29, 5, 10), day: '2026-11-29' }) });
  assert.equal(v.stale, true);
  assert.equal(v.say, '11월 29일 뒤로 계기판을 새로 재지 못했습니다.');
  // 새로 재지 못한 판으로 「정상적으로 돌고 있습니다」라고 하지 않는다(A1)
  assert.equal(v.then, '재설계 제안 1건이 결정을 기다립니다.');
  assert.equal(`${v.say} ${v.then}`.includes('정상'), false);
  const quiet = view({ latest: LATEST({ at: local(11, 29, 5, 10), day: '2026-11-29' }), proposals: [] });
  assert.equal(quiet.then, '마지막 무인 실행은 12월 1일에 정리한 문서를 반영했습니다.');
  // 도는 중이라는 말은 둘째 줄로 내려 지킨다
  const running = view({ latest: LATEST({ at: local(11, 29, 5, 10), day: '2026-11-29' }), running: true });
  assert.equal(running.then, '자동 개선이 지금 돌고 있습니다. 재설계 제안 1건이 결정을 기다립니다.');
  assert.equal(view({ latest: LATEST({ at: new Date(NOW - 47 * 3600e3).toISOString() }) }).stale, false);
  const fromApp = view({ latest: LATEST({ from: 'app' }), snapshotProblem: 'UNREADABLE' });
  assert.equal(fromApp.when, '12월 2일 05:13에 솔리오에서 잰 계기판입니다. 매일 새벽에 다시 잽니다. 가장 최근 계기판 파일을 읽지 못해 그 앞 판을 보입니다.');
  assert.equal(fromApp.problem, null, 'an older snapshot was shown, so there is no top problem');
});

test('an old snapshot that was also measured without the remote says both: old first, the remote check right below (A1)', () => {
  const v = view({ latest: LATEST({ at: local(11, 29, 5, 10), day: '2026-11-29', 원격미확인: true }) });
  assert.deepEqual([v.stale, v.unchecked], [true, true]);
  assert.equal(v.say, '11월 29일 뒤로 계기판을 새로 재지 못했습니다.');
  assert.equal(v.then, '원격 기준을 확인하지 못한 상태로 잰 판이라 확인이 필요합니다. 재설계 제안 1건이 결정을 기다립니다.');
  assert.equal(`${v.say} ${v.then}`.includes('정상'), false);
  const running = view({ latest: LATEST({ at: local(11, 29, 5, 10), day: '2026-11-29', 원격미확인: true }), running: true, proposals: [] });
  assert.equal(running.then, '원격 기준을 확인하지 못한 상태로 잰 판이라 확인이 필요합니다. 자동 개선이 지금 돌고 있습니다. 끝나면 결과가 아래 무인 실행 줄에 남습니다.');
  // 멈춤이 먼저다
  const paused = view({ status: 'paused', paused: true, latest: LATEST({ at: local(11, 29, 5, 10), day: '2026-11-29', 원격미확인: true }), pauseInfo: { 까닭: '되돌림', 대기: 0 } });
  assert.equal(paused.say, '자동 개선이 스스로 멈춰 있습니다.');
  noBanned([v, running, paused], 'stale and unchecked');
});

test('with no snapshot yet, the room says how to get one and the measuring rows wait', () => {
  const v = view({ status: 'empty', latest: null, trend: [], runs: [], lessons: [], proposals: [] });
  assert.equal(v.say, '아직 잰 계기판이 없습니다.');
  assert.equal(v.then, '「지금 다시 재기」를 누르면 바로 잽니다.');
  assert.equal(v.when, '계기판은 매일 새벽에 잽니다.');
  assert.deepEqual(['diet', 'quality', 'speed'].map(k => [row(v, k).val, row(v, k).unread]), [['측정 전', 1], ['측정 전', 1], ['측정 전', 1]]);
  assert.deepEqual(row(v, 'runs').more.slice(0, 1), [['say', '아직 무인 실행 기록이 없습니다.']]);
  assert.equal(v.problem, null);
});

test('with no snapshot read because the files are broken, too large or of an unknown version, the room says that, not “none yet” (A2)', () => {
  const said = {
    UNREADABLE: ['계기판 파일이 깨져 읽지 못했습니다.', '「지금 다시 재기」를 누르면 새로 잽니다.'],
    TOO_LARGE: ['계기판 파일이 너무 커서 읽지 못했습니다.', '「지금 다시 재기」를 누르면 새로 잽니다.'],
    VERSION: ['계기판 파일이 이 앱이 모르는 꼴이라 읽지 못했습니다.', '「지금 다시 재기」를 누르면 이 앱이 읽는 꼴로 새로 잽니다.'],
  };
  for (const [code, [say, then]] of Object.entries(said)) {
    const v = view({ status: 'empty', latest: null, snapshotProblem: code, trend: [], proposals: [] });
    assert.deepEqual([v.say, v.then, v.problem], [say, then, code], code);
    assert.equal(v.say.includes('아직 잰 계기판이 없습니다'), false);
    assert.deepEqual(v.acts[0], { act: 'rsi-refresh', label: '지금 다시 재기', primary: true, disabled: false });
    noBanned(v, code);
  }
  // 모르는 까닭은 받지 않는다
  const odd = view({ status: 'empty', latest: null, snapshotProblem: '__proto__', trend: [], proposals: [] });
  assert.deepEqual([odd.say, odd.problem], ['아직 잰 계기판이 없습니다.', null]);
  // 멈춰 있으면 멈춤이 먼저고, 까닭은 problem으로 남는다
  const off = view({ status: 'off', off: true, paused: true, latest: null, snapshotProblem: 'UNREADABLE', trend: [], proposals: [] });
  assert.deepEqual([off.say, off.problem], ['자동 개선을 일시 정지해 두었습니다.', 'UNREADABLE']);
});

test('a running job and a broken last run are said first', () => {
  assert.equal(view({ running: true }).say, '자동 개선이 지금 돌고 있습니다.');
  const runs = RUNS();
  runs[0] = { ...runs[0], 상태: '되돌리기실패' };
  const v = view({ runs });
  assert.equal(v.say, '마지막 무인 실행이 되돌리기에 실패했습니다.');
  assert.equal(row(v, 'runs').now, 1);
});

test('text from the files loses invisible characters, never shows a middle dot or a dash, and is cut to length', () => {
  const dirty = `보${C0(0)}이${C0(0x200b)}는${C0(0x202e)} 글${C0(0x2028)}${C0(0xfeff)}`;
  assert.equal(clean(dirty), '보이는 글');
  assert.equal(clean(`공모전 찾기 ${C0(0x00b7)} Sol`), '공모전 찾기, Sol');
  assert.equal(clean(`GPT${C0(0x00b7)}카본`), 'GPT, 카본');
  assert.equal(clean(`멈춤 ${C0(0x2014)} 까닭`), '멈춤, 까닭');
  assert.equal(clean('가'.repeat(LIMITS.cell - 1) + '😀', LIMITS.cell), '가'.repeat(LIMITS.cell - 1), 'a character is never cut in half');
  const long = '가'.repeat(5000);
  const v = view({
    latest: LATEST({ 수집: { 상태: '측정됨', 켜진수: 2, 문제수: 1, 문제: [{ 이름: `수요 스캔 ${C0(0x00b7)} 카본${dirty}${long}`, 상태: '지연', 경과일: 3 }] } }),
    proposals: [{ id: PID, 영역: dirty, 제목: dirty + long, 이득: long, 근거: `근거 ${C0(0x2014)} 하나`, 질문: long, from: 'snapshot', decision: null }],
    runs: [{ ...RUNS()[0], 경로들: [dirty + long] }],
    lessons: [{ 때: local(11, 28), 걸린기준: dirty + long, 원본커밋: C(8) }],
    pauseInfo: { 까닭: dirty },
  });
  noBanned(v, 'cleaned view');
  const all = JSON.stringify(v);
  for (const code of [0x200b, 0x202e, 0x2028, 0xfeff]) assert.equal(all.includes(C0(code)), false);
  const p = row(v, 'proposals').more;
  assert.equal(p.find(m => m[0] === 'say' && m[1].startsWith('보이는 글'))[1].length, LIMITS.head);
  assert.ok(p.some(m => m[0] === 'text' && m[1] === '근거: 근거, 하나'));
  assert.equal(row(v, 'quality').more.find(m => m[0] === 'row' && m[1].startsWith('수요 스캔'))[1].length, LIMITS.cell);
  assert.ok(row(v, 'runs').more.find(m => m[0] === 'row' && m[5] !== undefined)[2].length <= 80);
});

test('each proposal is a plain O/X question with 승인 · 보류 · 안 함, and a decided one offers 지우기', () => {
  const more = row(view(), 'proposals').more;
  assert.deepEqual(more.slice(0, 6), [
    ['say', '결정을 기다리는 제안이 1건 있습니다. 하나씩 승인하거나 보류하거나 하지 않기로 골라 주세요.'],
    ['head', '제안 1, 지침'],
    ['say', 'docs/AI_운영원칙.md 분할 및 압축'],
    ['text', '근거: 16,775자(상한 89%)'],
    ['note', '이대로 진행할까요?'],
    // 결정 전 제안의 단추는 「결정 없음을 봤다」(끝 칸이 빈 글)를 싣는다
    ['acts', [['승인', 'rsi-decide', `${PID}|승인|`, ''], ['보류', 'rsi-decide', `${PID}|보류|`, ''], ['안 함', 'rsi-decide', `${PID}|안 함|`, '']], '결정'],
  ]);
  assert.deepEqual(more.slice(6), [
    ['head', '제안 2, 무인 실행'], ['say', '관문 하나를 줄인다'], ['text', '얻는 것: 빨라집니다'], ['text', '근거: 9편'], ['note', '줄일까요? (O/X)'],
    // 정한 제안의 지우기는 화면이 본 결정 때를 싣는다(GA3)
    ['acts', [['지우기', 'rsi-decide', `${RID}||${local(12, 1, 9)}`, '']], '보류로 정했습니다 (12월 1일)'],
  ]);
  const busy = row(view({}, { busy: 'rsi-decide' }), 'proposals').more.filter(m => m[0] === 'acts').flatMap(m => m[1].map(b => b[3]));
  assert.deepEqual([...new Set(busy)], ['off'], 'nothing can be pressed while a change runs');
  const none = row(view({ proposals: [] }), 'proposals');
  assert.deepEqual([none.mid, none.val, none.now], ['아직 제안이 없습니다', '0건', 0]);
  const odd = row(view({ proposals: [{ id: '__proto__', 제목: '이상한 번호' }, { id: 'x', 제목: '짧은 번호' }, { id: 'odd.id1', 제목: '마침표 번호' }, { id: 'sk-abcdefabcdefabcd', 제목: '키 꼴 번호' }, { id: 'a'.repeat(65), 제목: '긴 번호' }] }), 'proposals');
  assert.equal(odd.mid, '아직 제안이 없습니다', 'a proposal without a usable id gets no buttons');
});

test('the decision argument carries the decided time the screen saw, round-trips, and refuses anything else', () => {
  const seen = local(12, 1, 9);
  assert.equal(decisionArg(PID, '안 함'), `${PID}|안 함|`, 'no decision seen');
  assert.equal(decisionArg(PID, '', seen), `${PID}||${seen}`);
  assert.equal(decisionArg(PID, '승인', '어제'), `${PID}|승인|`, 'a time that is not a date is no decision seen');
  assert.deepEqual(parseDecisionArg(`${PID}|안 함|`), { id: PID, status: '안 함', expectedDecidedAt: null });
  assert.deepEqual(parseDecisionArg(`${PID}||${seen}`), { id: PID, status: '', expectedDecidedAt: seen });
  assert.deepEqual(parseDecisionArg('session:key_1|보류|'), { id: 'session:key_1', status: '보류', expectedDecidedAt: null });
  for (const bad of [null, PID, `${PID}|안 함`, `${PID}|`, `${PID}|예|`, `__proto__|승인|`, `ab|승인|`, `${PID}|승인|더`, `${PID}|승인|${seen}|더`, `${PID}|승인|${'2'.repeat(41)}`, `../x|승인|`, 7]) {
    assert.equal(parseDecisionArg(bad), null, String(bad));
  }
  // 번호 규칙은 본체(rsi-health.cjs validId)와 preload와 같다: 마침표 없음, 4~64자, API 키 꼴 거절
  for (const id of ['given-id.1', 'a'.repeat(65), 'sk-abcdefabcdefabcd', 'ghp_abcdefabcdefabcd', 'AKIAABCDEFGHIJKLMNOP', 'AIzaSyabcdefabcdef', 'xoxb-1234-abcd', 'run:sk-abcdefabcdef', 'prototype']) {
    assert.equal(parseDecisionArg(`${id}|승인|`), null, id);
    assert.equal(validId(id), false, `the service refuses ${id} too`);
  }
  for (const id of ['a'.repeat(64), 'run:keep_1', 'task-sky-blue']) {
    assert.deepEqual(parseDecisionArg(`${id}|보류|`), { id, status: '보류', expectedDecidedAt: null }, id);
    assert.equal(validId(id), true, `the service takes ${id} too`);
  }
  assert.deepEqual(RSI_DECISIONS, ['승인', '보류', '안 함']);
});

test('only applied runs (반영, 유지) get 되돌리기; the first press turns it into a confirming button', () => {
  const plain = row(view(), 'runs');
  assert.equal(plain.mid, '마지막 12월 1일 반영');
  assert.deepEqual([plain.val, plain.when], ['3건', '교훈 1건']);
  assert.deepEqual(plain.more.filter(m => m[0] === 'row').slice(0, 3).map(m => [m[2], m[3], m[4]]), [['docs/현장노트/배포_공개.md', '반영', '11111111'], ['docs/현장노트/AI_CLI.md', '유지', '22222222'], ['정적 관문 차단', '못 고침', '33333333']]);
  assert.deepEqual(plain.more.filter(m => m[0] === 'acts'), [['acts', [['되돌리기', 'rsi-revert', UP, '']], ''], ['acts', [['되돌리기', 'rsi-revert', KEPT, '']], '']]);
  const armed = row(view({}, { armed: KEPT }), 'runs');
  assert.deepEqual(armed.more.filter(m => m[0] === 'acts'), [['acts', [['되돌리기', 'rsi-revert', UP, '']], ''], ['acts', [['한 번 더 누르면 되돌립니다', 'rsi-revert', KEPT, 'warn']], '22222222 커밋을 되돌릴까요?']]);
  assert.equal(armed.now, 1);
  const going = row(view({}, { busy: 'rsi-revert', target: KEPT }), 'runs');
  assert.deepEqual(going.more.filter(m => m[0] === 'acts').map(m => m[1][0]), [['되돌리기', 'rsi-revert', UP, 'off'], ['되돌리는 중입니다', 'rsi-revert', KEPT, 'off']]);
  assert.deepEqual(row(view(), 'runs').more.filter(m => m[0] === 'head'), [['head', '되돌림 교훈']]);
  assert.deepEqual(row(view(), 'runs').more.at(-1), ['row', '11월 28일', '제작절차 정리 뒤 영상 넘김이 늘었다', '88888888', 'docs/현장노트/영상.md', 0]);
  assert.deepEqual([...rsiRevertible(ok(SUMMARY()))], [UP, KEPT]);
  assert.deepEqual([...rsiRevertible({ ok: true, available: false })], []);
});

test('the top buttons say what is running and wait', () => {
  const v = view({}, { busy: 'rsi-refresh', notice: `방금 계기판을 다시 쟀습니다.${C0(0x202e)}` });
  assert.deepEqual(v.acts, [{ act: 'rsi-refresh', label: '재는 중입니다', primary: true, disabled: true }, { act: 'rsi-pause', label: '일시 정지', disabled: true }]);
  assert.equal(v.note, '방금 계기판을 다시 쟀습니다.');
  assert.equal(view({}, { busy: 'rsi-pause' }).acts[1].label, '멈추는 중입니다');
  assert.equal(view({ off: true, paused: true }, { busy: 'rsi-resume' }).acts[1].label, '켜는 중입니다');
});

test('each answer to a press has a short sentence in the same voice', () => {
  const said = [
    rsiActionNotice('rsi-refresh', { ok: true }), rsiActionNotice('rsi-pause', { ok: true }), rsiActionNotice('rsi-resume', { ok: true }), rsiActionNotice('rsi-decide', { ok: true }), rsiActionNotice('rsi-revert', { ok: true }),
    rsiActionNotice('rsi-refresh', { ok: false, code: 'BUSY' }), rsiActionNotice('rsi-refresh', { ok: false, code: 'SCRIPT_MISSING' }), rsiActionNotice('rsi-revert', { ok: false, code: 'SCRIPT_MISSING' }),
    rsiActionNotice('rsi-refresh', { ok: false, code: 'TIMEOUT' }), rsiActionNotice('rsi-revert', { ok: false, code: 'TIMEOUT' }), rsiActionNotice('rsi-resume', { ok: false, code: 'PENDING_REVERT' }),
    rsiActionNotice('rsi-revert', { ok: false, code: 'NOT_REVERTIBLE' }), rsiActionNotice('rsi-decide', { ok: false, code: 'NOT_ALLOWED' }), rsiActionNotice('rsi-decide', { ok: false, code: 'WRITE_FAILED' }),
    rsiActionNotice('rsi-revert', { ok: false, code: 'REVERT_FAILED', outcome: { 이유: `원격 ${C0(0x2014)} 바뀜` } }), rsiActionNotice('rsi-refresh', null),
    rsiActionNotice('rsi-decide', { ok: false, code: 'CHANGED' }), rsiActionNotice('rsi-resume', { ok: false, code: 'STOP_UNREADABLE' }),
    rsiActionNotice('rsi-decide', { ok: false, code: 'TOO_LARGE' }), rsiActionNotice('rsi-decide', { ok: false, code: 'UNREADABLE' }),
  ];
  assert.equal(said[16], '다른 곳에서 판단이 먼저 바뀌어 화면을 새로 고쳤습니다.');
  assert.equal(said[17], '멈춤 기록 파일을 읽을 수 없어 다시 켜지 못했습니다. 파일을 확인해 주세요.');
  assert.equal(said[18], '결정 파일이 너무 커서 저장하지 않았습니다. 있던 결정은 그대로 두었습니다.');
  assert.equal(said[19], '결정 파일을 읽지 못해 저장하지 않았습니다. 있던 결정은 그대로 두었습니다.');
  assert.equal(rsiActionNotice('rsi-refresh', { ok: false, code: 'UNREADABLE' }), '계기판을 다시 재지 못했습니다. 잠시 뒤 다시 눌러 주세요.', 'the decision-file sentence is only for 결정');
  assert.equal(said[0], '방금 계기판을 다시 쟀습니다.');
  assert.equal(said[4], '되돌렸습니다. 자동 개선은 멈춤 상태가 되었으니 확인한 뒤 다시 켜 주세요.');
  assert.equal(said[10], '되돌리기 기록을 맞추는 중이라 아직 다시 켤 수 없습니다. 다음 새벽 점검이 끝난 뒤 다시 눌러 주세요.');
  assert.equal(said[14], '되돌리지 못했습니다. 도구가 남긴 이유는 「원격, 바뀜」입니다.');
  for (const s of said) { assert.ok(s && /(?:니다|세요)\.$/.test(s), s); }
  noBanned(said, 'notices');
});

/* ── 컨트롤러 ── */

function fakeView() {
  const scenes = [];
  return {
    root: { dataset: {} }, scenes,
    render(scene) { scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    last: () => scenes.at(-1),
  };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
async function settle(n = 20) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } }
const ACCOUNT = '20000000-0000-4000-8000-000000000002';
const OTHER = '60000000-0000-4000-8000-000000000006';

/**
 * 볼 계정(ACCOUNT)에게만 방을 주는 가짜 본체. 누른 동작을 적는다. 다시 재기는 hold면 release를 부를 때까지 기다린다.
 * 되돌리기는 실제 본체처럼 판을 바꾼다: 그 커밋의 실행은 수동되돌림이 되고 멈춤.json이 서서(paused) 그 새 판을 답과 함께 돌려준다(GB1).
 * revert를 넘기면 그 함수가 답을 정한다(시간 초과 따위). stallReads() 뒤의 읽기는 resumeReads()까지 기다린다(답에 실린 판만 보이는지 본다)
 */
function fakeRsi({ hold = false, revert = null } = {}) {
  const calls = [];
  let who = ACCOUNT, release = null, stall = null;
  let state = SUMMARY();
  const answer = () => (who === ACCOUNT ? ok(state) : { ok: true, available: false });
  const reverted = (commit, pending = 0) => {
    state = {
      ...state, status: 'paused', paused: true,
      pauseInfo: { 까닭: '수동 되돌리기 명령 실행', 때: local(12, 2, 14, 59), 커밋: commit, 되돌린커밋: C(7), 시도: null, 대기: pending, problem: null },
      runs: state.runs.map(r => (r.커밋 === commit ? { ...r, 상태: '수동되돌림' } : r)),
    };
  };
  const api = {
    snapshot: async () => { calls.push(['snapshot']); if (stall) await stall.promise; return answer(); },
    refresh: async () => { calls.push(['refresh']); return hold ? new Promise(r => { release = () => r({ ok: true, snapshot: answer() }); }) : { ok: true, snapshot: answer() }; },
    setPaused: async paused => { calls.push(['setPaused', paused]); return { ok: true, snapshot: answer() }; },
    decide: async input => { calls.push(['decide', input]); return { ok: true, snapshot: answer() }; },
    revert: async input => {
      calls.push(['revert', input]);
      if (revert) return revert(input, { reverted, answer });
      reverted(input.commit);
      return { ok: true, action: 'revert', commit: input.commit, outcome: { 결과: '되돌림', 커밋: C(7), 이유: '' }, snapshot: answer() };
    },
  };
  return {
    api, calls, acts: () => calls.filter(c => c[0] !== 'snapshot'), as: id => { who = id; }, release: () => release?.(),
    stallReads: () => { let resolve; stall = { promise: new Promise(r => { resolve = r; }) }; stall.resolve = resolve; },
    resumeReads: () => { const s = stall; stall = null; s?.resolve(); },
  };
}
function harness(t, rsiApi) {
  const view = fakeView();
  let clock = NOW;
  const options = { initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: dest => ({ ok: true, destination: dest }), rsiHealth: rsiApi };
  const env = { storage: null, now: () => clock, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const face = createOrbFaceController({ view, options, env });
  t.after(() => face.dispose());
  return { face, view, room: () => view.last().room, advance: ms => { clock += ms; } };
}
async function enterRsiRoom(t, rsi) {
  const h = harness(t, rsi.api);
  await settle();
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(30);
  return h;
}

test('a viewer gets 시스템 건강 in the program list and the 「SOLIO ⌄」 rooms; opening it reads it again', async t => {
  const rsi = fakeRsi();
  const h = await enterRsiRoom(t, rsi);
  assert.deepEqual(h.room().programs.map(p => [p.key, p.label]), [['subs', '구독'], ['rsi', '시스템 건강']]);
  assert.equal(h.room().rsi.visible, true);
  h.face.handle('open-switch');
  await settle(4);
  // 12-10부터 시스템 건강은 「현황」 안의 칸이다(솔리오 통합 합류 설계 2-5절). 12-15 한 목록부터 펼침은 자리 셋(오늘, 내 가게, 더 보기)이고
  // 시스템 건강은 오늘의 「괜찮은 것」 판 「AI 도구」 줄과 Ctrl K 「안쪽 방」에서 연다(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-1절)
  assert.ok(h.view.last().fan.rooms.some(r => r.key === 'oneclick' && r.label === '오늘'));
  assert.ok(!h.view.last().fan.rooms.some(r => r.key === 'office'), '사무실 축은 펼침에 없다');
  assert.deepEqual(h.view.last().room.officeSubnav.items.filter(i => i.cells).map(i => [i.key, i.label, i.cells]), [['status', '현황', ['rsi']]]);
  h.face.handle('close-switch');
  h.face.handle('today-list', { act: 'c', id: 'fine' });
  assert.deepEqual(h.room().today.detail.groups.find(g => g.key === 'ai').rows.filter(r => r.key === 'rsi').map(r => [r.name, r.open]), [['시스템 건강', true]], '괜찮은 것 판의 AI 도구 묶음에 시스템 건강 줄이 있다');
  const reads = rsi.calls.length;
  assert.equal(h.face.handle('prog', 'rsi'), true);
  await settle(10);
  assert.equal(h.room().prog, 'rsi');
  assert.ok(rsi.calls.length > reads, 'the room reads again when it opens');
  assert.equal(h.room().rsi.say, '지금 자동화 시스템이 정상적으로 돌고 있습니다.');
});

test('an account not on the list never sees the room and cannot press anything', async t => {
  const rsi = fakeRsi();
  rsi.as(OTHER);
  const h = harness(t, rsi.api);
  await settle();
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 1 });
  await settle(30);
  assert.equal(h.room().rsi.visible, false);
  assert.deepEqual(h.room().programs, []);
  assert.equal(h.face.handle('prog', 'rsi'), false);
  for (const [act, arg] of [['rsi-refresh'], ['rsi-pause'], ['rsi-decide', decisionArg(PID, '승인')], ['rsi-revert', UP]]) assert.equal(h.face.handle(act, arg), false, act);
  assert.deepEqual(rsi.acts(), []);
});

test('되돌리기 needs the same button twice: the first press only arms it, the second calls the service once', async t => {
  const rsi = fakeRsi();
  const h = await enterRsiRoom(t, rsi);
  assert.equal(h.face.handle('rsi-revert', UP), false, 'not from another room');
  h.face.handle('prog', 'rsi');
  await settle(10);
  assert.equal(h.face.handle('rsi-revert', UP), true);
  await settle(4);
  assert.deepEqual(rsi.acts(), [], 'the first press does not revert');
  const armed = h.room().rsi.rows.find(r => r.key === 'runs').more.filter(m => m[0] === 'acts')[0][1][0];
  assert.deepEqual(armed, ['한 번 더 누르면 되돌립니다', 'rsi-revert', UP, 'warn']);
  assert.equal(h.face.handle('rsi-revert', UP), true);
  await settle(10);
  assert.deepEqual(rsi.acts(), [['revert', { commit: UP }]]);
  const after = h.room().rsi;
  assert.equal(after.note, '되돌렸습니다. 자동 개선은 멈춤 상태가 되었으니 확인한 뒤 다시 켜 주세요.');
  // 되돌린 뒤의 판(실제 본체처럼 멈춤 · 그 실행은 직접 되돌림): 위 단추는 「다시 켜기」, 그 커밋의 「되돌리기」는 사라진다(GB1)
  assert.equal(after.say, '자동 개선이 스스로 멈춰 있습니다.');
  assert.deepEqual(after.acts.map(a => [a.act, a.label, a.disabled]), [['rsi-refresh', '지금 다시 재기', false], ['rsi-resume', '다시 켜기', false]]);
  const runs = after.rows.find(r => r.key === 'runs').more;
  assert.deepEqual(runs.filter(m => m[0] === 'acts').map(m => m[1][0]), [['되돌리기', 'rsi-revert', KEPT, '']], 'only the other applied commit can still be reverted');
  assert.equal(runs.find(m => m[0] === 'row' && m[4] === UP.slice(0, 8))[3], '직접 되돌림');
  assert.equal(h.face.handle('rsi-revert', UP), false, 'and the reverted commit no longer arms');
});

test('an armed 되돌리기 lapses after its time, moves to another commit, or goes with Esc, and only applied commits can arm', async t => {
  const rsi = fakeRsi();
  const h = await enterRsiRoom(t, rsi);
  h.face.handle('prog', 'rsi');
  await settle(10);
  h.face.handle('rsi-revert', UP);
  h.advance(8001);
  assert.equal(h.face.handle('rsi-revert', UP), true, 'a press after the time arms again');
  await settle(4);
  assert.deepEqual(rsi.acts(), []);
  assert.equal(h.face.handle('rsi-revert', KEPT), true, 'pressing another commit arms that one instead');
  await settle(4);
  assert.deepEqual(rsi.acts(), []);
  assert.equal(h.face.handle('escape'), true);
  await settle(4);
  assert.equal(h.room().rsi.rows.find(r => r.key === 'runs').more.filter(m => m[0] === 'acts').some(m => m[1][0][3] === 'warn'), false, 'Esc takes the question back');
  assert.equal(h.face.handle('rsi-revert', KEPT), true);
  await settle(4);
  assert.deepEqual(rsi.acts(), [], 'after Esc it starts from the first press again');
  for (const bad of [FAILED, 'e'.repeat(40), UP.slice(1), '', null]) assert.equal(h.face.handle('rsi-revert', bad), false, String(bad));
  assert.deepEqual(rsi.acts(), []);
});

test('rsi-disarm (sent by the screen when Esc folds the open row) takes back an armed 되돌리기, so one press after reopening only arms again', async t => {
  const rsi = fakeRsi();
  const h = await enterRsiRoom(t, rsi);
  h.face.handle('prog', 'rsi');
  await settle(10);
  assert.equal(h.face.handle('rsi-disarm'), false, 'nothing armed, nothing to take back');
  assert.equal(h.face.handle('rsi-revert', UP), true);
  await settle(4);
  const runsActs = () => h.room().rsi.rows.find(r => r.key === 'runs').more.filter(m => m[0] === 'acts').map(m => m[1][0]);
  assert.deepEqual(runsActs()[0], ['한 번 더 누르면 되돌립니다', 'rsi-revert', UP, 'warn']);
  const renders = h.view.scenes.length;
  assert.equal(h.face.handle('rsi-disarm'), true);
  assert.ok(h.view.scenes.length > renders, 'the room is drawn again at once');
  assert.deepEqual(runsActs()[0], ['되돌리기', 'rsi-revert', UP, ''], 'the button is plain again');
  // 8초 안에 다시 눌러도 첫 누름이다
  h.advance(1000);
  assert.equal(h.face.handle('rsi-revert', UP), true);
  await settle(4);
  assert.deepEqual(rsi.acts(), [], 'one press after Esc does not revert');
  assert.deepEqual(runsActs()[0], ['한 번 더 누르면 되돌립니다', 'rsi-revert', UP, 'warn']);
  assert.equal(h.face.handle('rsi-revert', UP), true);
  await settle(10);
  assert.deepEqual(rsi.acts(), [['revert', { commit: UP }]], 'the second press of the new pair reverts');
});

test('the arm window is measured on a fixed clock: 7,999 ms after the first press the second one reverts, 8,001 ms after it only asks again (GB2)', async t => {
  const runsActs = h => h.room().rsi.rows.find(r => r.key === 'runs').more.filter(m => m[0] === 'acts').map(m => m[1][0]);
  // 8,001ms: 시간이 지나 다시 확인 단계로 돌아간다
  const late = fakeRsi();
  const a = await enterRsiRoom(t, late);
  a.face.handle('prog', 'rsi');
  await settle(10);
  assert.equal(a.face.handle('rsi-revert', UP), true);
  await settle(4);
  a.advance(8001);
  assert.equal(a.face.handle('rsi-revert', UP), true);
  await settle(4);
  assert.deepEqual(late.acts(), [], '8,001 ms later the press does not revert');
  assert.deepEqual(runsActs(a)[0], ['한 번 더 누르면 되돌립니다', 'rsi-revert', UP, 'warn'], 'it is back at the confirming step');
  // 7,999ms: 아직 확인 단계라 두 번째 누름이 되돌린다
  const inTime = fakeRsi();
  const b = await enterRsiRoom(t, inTime);
  b.face.handle('prog', 'rsi');
  await settle(10);
  assert.equal(b.face.handle('rsi-revert', UP), true);
  await settle(4);
  b.advance(7999);
  assert.deepEqual(runsActs(b)[0], ['한 번 더 누르면 되돌립니다', 'rsi-revert', UP, 'warn']);
  assert.equal(b.face.handle('rsi-revert', UP), true);
  await settle(10);
  assert.deepEqual(inTime.acts(), [['revert', { commit: UP }]], '7,999 ms later the second press reverts');
});

test('the other buttons call the service once each with their fixed values, one at a time', async t => {
  const rsi = fakeRsi({ hold: true });
  const h = await enterRsiRoom(t, rsi);
  h.face.handle('prog', 'rsi');
  await settle(10);
  assert.equal(h.face.handle('rsi-refresh'), true);
  await settle(4);
  assert.deepEqual(h.room().rsi.acts.map(a => [a.label, a.disabled]), [['재는 중입니다', true], ['일시 정지', true]]);
  assert.equal(h.face.handle('rsi-pause'), false, 'one change at a time');
  assert.equal(h.face.handle('rsi-decide', decisionArg(PID, '승인')), false);
  rsi.release();
  await settle(10);
  assert.equal(h.room().rsi.note, '방금 계기판을 다시 쟀습니다.');
  assert.equal(h.face.handle('rsi-pause'), true);
  await settle(6);
  assert.equal(h.face.handle('rsi-resume'), true);
  await settle(6);
  assert.equal(h.face.handle('rsi-decide', `${PID}|안 함|`), true);
  await settle(6);
  assert.equal(h.face.handle('rsi-decide', `${RID}||${local(12, 1, 9)}`), true);
  await settle(6);
  for (const bad of [`${PID}|예|`, '__proto__|승인|', PID, '', `${PID}|안 함`, `${RID}||어제`]) assert.equal(h.face.handle('rsi-decide', bad), false, bad);
  // 결정에는 화면이 본 결정 때가 함께 간다(결정 없음은 null)
  assert.deepEqual(rsi.acts(), [['refresh'], ['setPaused', true], ['setPaused', false], ['decide', { id: PID, status: '안 함', expectedDecidedAt: null }], ['decide', { id: RID, status: '', expectedDecidedAt: local(12, 1, 9) }]]);
});

test('a timed-out revert shows the protected pause the service sent at once, before any new reading arrives (GA4)', async t => {
  const rsi = fakeRsi({
    // 되돌리기확인이 진행중이라 답한 시간 초과: 도구가 진행수동되돌림과 멈춤.json을 지킨 판이 함께 온다
    revert: (input, { reverted, answer }) => {
      reverted(input.commit, 1);
      return { ok: false, code: 'TIMEOUT', commit: input.commit, outcome: { 결과: '진행중', 커밋: null, 이유: '' }, snapshot: answer() };
    },
  });
  const h = await enterRsiRoom(t, rsi);
  h.face.handle('prog', 'rsi');
  await settle(10);
  h.face.handle('rsi-revert', UP);
  await settle(4);
  rsi.stallReads();
  assert.equal(h.face.handle('rsi-revert', UP), true);
  await settle(10);
  const room = h.room().rsi;
  assert.equal(room.note, '되돌리기가 제시간에 끝나지 않았습니다. 실행 기록을 다시 확인해 주세요.');
  assert.equal(room.say, '자동 개선이 스스로 멈춰 있습니다.', 'the pause the answer carried is drawn without waiting for a reading');
  assert.match(room.then, /되돌리기 기록을 맞추는 중이라/);
  assert.deepEqual(room.acts[1], { act: 'rsi-resume', label: '다시 켜기', primary: true, disabled: true }, 'and 다시 켜기 stays locked while the revert is matched');
  rsi.resumeReads();
  await settle(10);
  assert.equal(h.room().rsi.acts[1].disabled, true);
});

/* ── 이어 보기: RSI 방 → 본체 → 모델 ── */

test('what the service reads from a real folder arrives in the room whole', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-rsi-model-'));
  after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'rsi'), viewersFile = path.join(root, 'site-visits', 'viewers.json');
  const put = (rel, v) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };
  fs.mkdirSync(path.dirname(viewersFile), { recursive: true });
  fs.writeFileSync(viewersFile, JSON.stringify({ synk_user_ids: ['user-yuho-0001'] }));
  put('snapshots/2026-12-02.json', {
    version: 2, 기준날: '2026-12-02', 시각: local(12, 2, 5, 13),
    지침: { 비만문서: [], 낡은곳: { 상태: '측정됨', 물러남수: 4, 사라짐수: 1 }, 만료문구: [], 누적문구: [], 허용깨진길: [], 허용중복: [], 사람차례수: 0 },
    완성도: { 상태: '측정됨', 평균첫판통과율: 81, 전체넘김: 2, 막기뒤넘김: 0, 올릴차례: [] }, 고르심: { 상태: '측정됨', 전체적중률: 70, 기다림수: 2 },
    수집: { 상태: '측정됨', 켜진수: 3, 문제수: 0, 항목: [] },
    속도: { 관문대조: { 상태: '측정됨', 전체편수: 10, 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '측정됨', 사슬2회이상: 1, 목록: [] }, 크레딧작업: { 상태: '측정됨', 실패수: 0, 실패목록: [] } },
    후보: { 자동고침: [], 재설계: [{ 영역: '관문', 제목: '성과가 큰 편을 막는 관문 완화 검토', 근거: '9편' }] },
  });
  put('runs/202612012340-abcdef/기록.json', { version: 1, 종류: 'doc-diet', 상태: '올림', 시작: local(12, 1, 23, 40), 커밋: UP, 경로들: ['docs/현장노트/a.md'], 무엇: '정리', 제안들: [{ 제목: '관문 하나를 줄인다', 이득: '빨라집니다', 근거: '9편', 질문: '줄일까요?' }] });
  const service = createRsiHealth({ dir, viewersFile, now: () => NOW, execImpl: () => { throw new Error('no run on read'); } });
  const runIdea = proposalId('', '관문 하나를 줄인다');
  assert.equal(service.decide({ synk_user_id: 'user-yuho-0001' }, { id: runIdea, status: '안 함' }).ok, true);
  const v = rsiHealthView(service.snapshot({ synk_user_id: 'user-yuho-0001' }), NOW, {});
  assert.equal(v.visible, true);
  assert.equal(v.say, '지금 자동화 시스템이 정상적으로 돌고 있습니다.');
  assert.equal(v.then, '재설계 제안 1건이 결정을 기다립니다.');
  const proposals = row(v, 'proposals').more.filter(m => m[0] === 'say').map(m => m[1]);
  assert.deepEqual(proposals.slice(1), ['성과가 큰 편을 막는 관문 완화 검토', '관문 하나를 줄인다']);
  assert.deepEqual(row(v, 'proposals').more.filter(m => m[0] === 'acts').at(-1), ['acts', [['지우기', 'rsi-decide', `${runIdea}||${new Date(NOW).toISOString()}`, '']], '안 함으로 정했습니다 (12월 2일)']);
  assert.deepEqual([row(v, 'diet').mid, row(v, 'quality').mid], ['비만 문서 0개, 낡은 곳 5곳', '첫 판 통과율 81%, 고르심 적중률 70%']);
  assert.deepEqual(row(v, 'runs').more.find(m => m[0] === 'acts'), ['acts', [['되돌리기', 'rsi-revert', UP, '']], '']);
  noBanned(v, 'end to end');
});

test('지우기 pressed on a 보류 the screen still shows, after the sync saved 안 함 meanwhile, is refused as CHANGED and 안 함 stays (GA3)', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-rsi-changed-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'rsi'), viewersFile = path.join(root, 'site-visits', 'viewers.json');
  const put = (rel, v) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };
  fs.mkdirSync(path.dirname(viewersFile), { recursive: true });
  fs.writeFileSync(viewersFile, JSON.stringify({ synk_user_ids: ['user-yuho-0001'] }));
  const title = '성과가 큰 편을 막는 관문 완화 검토';
  put('snapshots/2026-12-02.json', {
    version: 2, 기준날: '2026-12-02', 시각: local(12, 2, 5, 13),
    지침: { 비만문서: [], 낡은곳: { 상태: '측정됨', 물러남수: 0, 사라짐수: 0 }, 만료문구: [], 누적문구: [], 허용깨진길: [], 허용중복: [], 사람차례수: 0 },
    완성도: { 상태: '측정됨', 평균첫판통과율: 81, 전체넘김: 0, 막기뒤넘김: 0, 올릴차례: [] }, 고르심: { 상태: '측정됨', 전체적중률: 70, 기다림수: 0 },
    수집: { 상태: '측정됨', 켜진수: 1, 문제수: 0, 항목: [] },
    속도: { 관문대조: { 상태: '측정됨', 전체편수: 1, 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '측정됨', 사슬2회이상: 0, 목록: [] }, 크레딧작업: { 상태: '측정됨', 실패수: 0, 실패목록: [] } },
    후보: { 자동고침: [], 재설계: [{ 영역: '관문', 제목: title, 근거: '9편' }] },
  });
  const id = proposalId('관문', title), seen = local(12, 1, 9), synced = local(12, 2, 14, 30);
  const file = path.join(dir, 'workspace-decisions.json');
  put('workspace-decisions.json', { version: 1, 받은때: null, 판단: [{ id, status: '보류', decidedAt: seen, 제목: title, 출처: '솔리오' }] });
  // 컨트롤러가 부르는 다리를 실제 본체에 잇는다(본체가 로그인 계정을 다시 확인하는 자리)
  const me = { synk_user_id: 'user-yuho-0001' };
  const service = createRsiHealth({ dir, viewersFile, now: () => NOW, alive: () => false, execImpl: () => { throw new Error('nothing runs'); } });
  const answers = [];
  const api = {
    snapshot: async () => service.snapshot(me),
    refresh: async () => service.refresh(me),
    setPaused: async paused => service.setPaused(me, paused),
    decide: async input => { const got = service.decide(me, input); answers.push(got); return got; },
    revert: async input => service.revert(me, input),
  };
  const h = await enterRsiRoom(t, { api });
  h.face.handle('prog', 'rsi');
  await settle(10);
  // 화면은 보류를 본다. 그 「지우기」 단추가 실은 인자를 그대로 쓴다
  const clear = h.room().rsi.rows.find(r => r.key === 'proposals').more.filter(m => m[0] === 'acts').at(-1);
  assert.deepEqual(clear, ['acts', [['지우기', 'rsi-decide', `${id}||${seen}`, '']], '보류로 정했습니다 (12월 1일)']);
  // 그사이 워크스페이스 동기화가 「안 함」을 저장한다
  put('workspace-decisions.json', { version: 1, 받은때: synced, 판단: [{ id, status: '보류', decidedAt: seen, 제목: title, 출처: '솔리오' }, { id, status: '안 함', decidedAt: synced, 제목: title, 출처: '워크스페이스' }] });
  const before = fs.readFileSync(file, 'utf8');
  assert.equal(h.face.handle('rsi-decide', clear[1][0][2]), true);
  await settle(12);
  assert.deepEqual([answers.length, answers[0].ok, answers[0].code], [1, false, 'CHANGED']);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'the file the sync wrote is untouched');
  assert.equal(service.snapshot(me).summary.decisions[id].status, '안 함', '안 함 stays');
  const room = h.room().rsi;
  assert.equal(room.note, '다른 곳에서 판단이 먼저 바뀌어 화면을 새로 고쳤습니다.');
  assert.deepEqual(room.rows.find(r => r.key === 'proposals').more.filter(m => m[0] === 'acts').at(-1), ['acts', [['지우기', 'rsi-decide', `${id}||${synced}`, '']], '안 함으로 정했습니다 (12월 2일)'],
    'the room now shows the newest decision, and its 지우기 carries the newest time');
  noBanned(room, 'changed');
});

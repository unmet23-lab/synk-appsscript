// tools/페이블다른계정.mjs — 이 세션 계정의 Fable이 한도면 다른 구독 계정의 Fable 5.2로 fable.md 최종 검수를 받는다(유호님 12-14).
// 실제 계정은 부르지 않는다. 한 번 돌리기는 가짜로 바꿔 끼운다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 차례고르기, 결과읽기, 답꼴맞나, 페이블받기돌리기, 모델, 인자, 부탁글 } from '../tools/페이블다른계정.mjs';

const 답글 = (hash = 'h1') => `보고입니다.\n\n\`\`\`json\n${JSON.stringify({ findings: [], seen: [], reviewInputHash: hash, endMarker: `END_OF_FINAL_REVIEW_${hash}` })}\n\`\`\``;
const 성공 = (글, 모델들 = [모델]) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 글, modelUsage: Object.fromEntries(모델들.map(m => [m, {}])) });
const 한도 = JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your weekly limit · resets 7am", modelUsage: {} });
const 계정들 = [{ 이름: '기본', configDir: null, 사용률: null }, { 이름: 'founder', configDir: 'C:/x/claude-a', 사용률: 2 }, { 이름: 'unmet23', configDir: 'C:/x/claude-b', 사용률: 22 }];

function 검수폴더() {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fable-other-'));
  const fableMd = path.join(폴더, 'fable.md');
  fs.writeFileSync(fableMd, '# Fable 최종 검수\n', 'utf8');
  return { 폴더, fableMd };
}

test('차례는 계정 목록 순서를 지키고, --계정은 그 계정만, --빼기는 그 계정을 뺀다', () => {
  assert.deepEqual(차례고르기(계정들).map(a => a.이름), ['기본', 'founder', 'unmet23']);
  assert.deepEqual(차례고르기(계정들, { 빼기: ['기본'] }).map(a => a.이름), ['founder', 'unmet23']);
  assert.deepEqual(차례고르기(계정들, { 지정: 'unmet23' }).map(a => a.이름), ['unmet23']);
  assert.throws(() => 차례고르기(계정들, { 지정: '없는계정' }), /찾지 못했다/);
  // 주간 90% 넘게 쓴 계정은 유호님 직접 세션 몫이라 건너뛰고, 직접 지정했을 때만 쓴다
  const 많이 = [...계정들, { 이름: 'unmet27', configDir: 'C:/x/claude-c', 사용률: 95 }];
  assert.deepEqual(차례고르기(많이).map(a => a.이름), ['기본', 'founder', 'unmet23']);
  assert.deepEqual(차례고르기(많이, { 지정: 'unmet27' }).map(a => a.이름), ['unmet27']);
});

test('읽기 전용 도구만 주고 모델은 Fable 5.2 하나다', () => {
  assert.equal(인자[인자.indexOf('--model') + 1], 'claude-fable-5-2');
  assert.equal(인자[인자.indexOf('--tools') + 1], 'Read,Glob,Grep');
  assert.equal(인자[인자.indexOf('--allowedTools') + 1], 'Read,Glob,Grep');
  assert.ok(!인자.join(' ').match(/Write|Edit|Bash/));
  assert.match(부탁글('C:/a/fable.md'), /아무것도 고치지 않는다/);
});

test('결과 읽기: 한도, 로그인, 다른 모델, 꼴 없는 답, 맞는 답을 가른다', () => {
  assert.equal(결과읽기(한도).종류, '한도');
  assert.equal(결과읽기('Not logged in · Please run /login').종류, '로그인');
  assert.equal(결과읽기("Claude AI usage limit reached|1734220800").종류, '한도');
  const 오푸스 = 결과읽기(성공(답글(), ['claude-opus-5-5']));
  assert.equal(오푸스.종류, '오류');
  assert.match(오푸스.까닭, /claude-fable-5-2가 없다/);
  assert.equal(결과읽기(성공('JSON 없는 보고')).종류, '오류');
  assert.equal(결과읽기('그냥 깨진 출력').종류, '오류');
  const 답 = 결과읽기(성공(답글(), [모델, 'claude-haiku-5-5']));
  assert.equal(답.종류, '답');
  assert.ok(답꼴맞나(답.글));
});

test('한도 계정은 건너뛰고 다음 계정의 답을 검수 폴더에 남긴다', async () => {
  const { 폴더, fableMd } = 검수폴더();
  const 부른 = [];
  const 받음 = await 페이블받기돌리기({ fableMd, 계정들, 돌리기: async ({ configDir, 입력 }) => {
    부른.push(configDir);
    assert.match(입력, /fable\.md 를 Read 도구로 읽고/);
    return configDir === 'C:/x/claude-a' ? { 표준출력: 성공(답글('abc')), 표준오류: '', 끝: 0 } : { 표준출력: 한도, 표준오류: '', 끝: 1 };
  } });
  assert.deepEqual(부른, [null, 'C:/x/claude-a']);
  assert.equal(받음.계정, 'founder');
  assert.deepEqual(받음.지나온.map(x => x.종류), ['한도', '답']);
  assert.match(fs.readFileSync(받음.답파일, 'utf8'), /END_OF_FINAL_REVIEW_abc/);
  assert.ok(fs.existsSync(path.join(폴더, '페이블-원문-founder.json')));
});

test('모든 계정이 한도면 Opus 대체로 가라고 멈추고, 다른 모델 답은 다음 계정으로 넘기지 않고 멈춘다', async () => {
  const { fableMd } = 검수폴더();
  await assert.rejects(페이블받기돌리기({ fableMd, 계정들, 돌리기: async () => ({ 표준출력: 한도, 표준오류: '', 끝: 1 }) }), /모든 계정.*Opus 대체/);
  let 횟수 = 0;
  await assert.rejects(페이블받기돌리기({ fableMd, 계정들, 돌리기: async () => { 횟수++; return { 표준출력: 성공(답글(), ['claude-opus-5-5']), 표준오류: '', 끝: 0 }; } }), /답을 받지 않았다/);
  assert.equal(횟수, 1);
});

test('다시 검수 fable.md는 reviewInputHash를 묻지 않으므로 endMarker만 있는 답을 받고, 최종 검수 fable.md는 계속 그 칸을 요구한다(12-15)', async () => {
  const 델타답 = `보고입니다.\n\n\`\`\`json\n${JSON.stringify({ findings: [], targets: [{ id: 'Q1', resolved: true, note: 'a.css:1' }], seen: [], endMarker: 'END_OF_REVIEW_A_abc' })}\n\`\`\``;
  assert.equal(결과읽기(성공(델타답)).종류, '오류');
  assert.equal(결과읽기(성공(델타답), '', { 해시필요: false }).종류, '답');
  assert.ok(!답꼴맞나('JSON 없는 보고', { 해시필요: false }));
  const 델타 = 검수폴더();
  fs.writeFileSync(델타.fableMd, '# Fable 다시 검수\n```json\n{"findings":[],"targets":[{"id":"Q1","resolved":true}],"endMarker":"END_OF_REVIEW_A_abc"}\n```\n', 'utf8');
  const 받음 = await 페이블받기돌리기({ fableMd: 델타.fableMd, 계정들: [계정들[0]], 돌리기: async () => ({ 표준출력: 성공(델타답), 표준오류: '', 끝: 0 }) });
  assert.match(fs.readFileSync(받음.답파일, 'utf8'), /END_OF_REVIEW_A_abc/);
  const 최종 = 검수폴더();
  fs.writeFileSync(최종.fableMd, '# Fable 최종 검수\n```json\n{"findings":[],"reviewInputHash":"h1","endMarker":"END_OF_FINAL_REVIEW_h1"}\n```\n', 'utf8');
  await assert.rejects(페이블받기돌리기({ fableMd: 최종.fableMd, 계정들: [계정들[0]], 돌리기: async () => ({ 표준출력: 성공(델타답), 표준오류: '', 끝: 0 }) }), /reviewInputHash/);
});

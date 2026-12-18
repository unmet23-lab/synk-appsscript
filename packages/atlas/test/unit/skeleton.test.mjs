// 단계 0의 뼈대: 모듈 자리 여섯이 단계 표대로 있고, 코치 메서드 이름은 설계 §8의 표 그대로다.
// 단계 2가 채운 두뇌(memory · ability · select · reason)는 ts-fsrs를 부르므로 이 묶음(의존 없이 도는 unit)에서는 파일만 본다 —
// 바깥 입구의 내보내기는 test/build/entry.test.mjs가 본다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { subject, subjectPath } from '../support/subject.mjs';

// 설계 §8의 표 — 「그대로」 열여섯 + 「더함」(ready는 메서드가 아니라 기다릴 약속이다, synced는 단계 4 §18-5-5 G4, exposures는 단계 4
// §21-3의 묶음 만남).
const DESIGN_METHODS = [
  'recommend',
  'present',
  'help',
  'delivery',
  'answer',
  'exclude',
  'recheck',
  'summary',
  'exposure',
  'finishSet',
  'feedback',
  'live',
  'today',
  'presentation',
  'reset',
  'dispose',
  'plan',
  'due',
  'tell',
  'synced',
  'guestRecords',
  'itemUnits',
  'exposures',
  'lookback', // 30일째 문장의 수(단계 4 계획 §21-7 — 설계 주인 승인 21-10의 13)
  'watch', // 받기 알림(단계 4 계획 §21-20 — 설계 주인 11-16 오후 승인)
  'pull', // 지금 받기(단계 4 계획 §21-22 — 설계 주인 11-16 밤 승인)
  'firstAnswers', // 예상 급수의 근거 수(단계 4 계획 §21-23의 2 — 설계 주인 11-17 승인)
  'excludeResponse', // 판 응답을 빼는 문(단계 4 계획 §22-5 — 설계 주인 11-18 셋째 답까지의 설계)
  'responses', // 판 응답 목록(단계 4 계획 §22-5)
  'untell', // 본인 말 되돌리기(단계 4 계획 §22-6 — 설계 주인 11-19 새벽)
  'startSet', // 판 열기(단계 4 계획 §23-6 — 설계 주인 11-19 밤)
  'capabilities', // 이 개정을 아는 코치의 표(미리 서울 기록 약속 개정안 5-1)
  'clearPoint', // 이 앱의 비운 자리(개정안 5-2)
  'completeSet', // 갚을 마침(개정안 5-1)
  'answerLog', // 놓침 기록(단계 4 계획 §25-5 — 설계 주인 11-20)
  'setBook', // 지금 책 이름(계정 잇기 설계 5절 · D5)
  'books', // 책 읽기(D5 요약과 결정 전 다시 확인)
  'moveBook', // 옮김 표지 쓰기(D5 옮기기 4)
  'takeMoved', // 옮긴 책 넣기(D5 옮기기 6)
  'dropBooks', // 옮긴 책의 낮은 세대 사본 지우기(D7 · D4)
];

test('모듈 자리 여섯은 채울 단계와 함께 있다(설계 §11)', async () => {
  const waiting = { map: 1, record: 3 };
  for (const [slot, stage] of Object.entries(waiting)) {
    const module = await subject(`${slot}/index.mjs`);
    assert.equal(module.STAGE, stage, `${slot}은 단계 ${stage}이 채운다`);
  }
  for (const slot of ['memory', 'ability', 'select', 'reason', 'fold', 'coach', 'health']) {
    assert.ok(fs.existsSync(subjectPath('src', slot, 'index.mjs')), `${slot} 자리`);
  }
});

test('설계 §8의 코치 메서드 이름', async () => {
  const { COACH_METHODS } = await subject('coach/methods.mjs');
  assert.deepEqual([...COACH_METHODS], DESIGN_METHODS);
});

// 코치 본체(두뇌 · 기록을 부른다)의 시험은 test/coach/(묶음 coach)에 있다 — 단계 4.

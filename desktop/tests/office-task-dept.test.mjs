// 업무 카드와 할 일의 부서 이름(renderer/office-task-room.mjs의 taskDeptLabel, 메뉴 정리 2단계 설계 4-3절). 자료는 모두 합성이다.
// 부서 없는 일은 이름을 바꾸기 전에 저장된 「사무실」도 「AI 직원」으로 읽고, 부서가 있는 일은 저장된 이름을 그대로 쓰는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { taskDeptLabel, taskSpokenSubject } from '../renderer/office-task-room.mjs';
import { solioTaskItem } from '../renderer/solio-queue.mjs';

test('부서 없는 일은 예전에 저장된 「사무실」도 비어 있는 이름도 「AI 직원」으로 읽는다', () => {
  assert.equal(taskDeptLabel({ departmentId: null, departmentName: '사무실' }), 'AI 직원');
  assert.equal(taskDeptLabel({ departmentId: '', departmentName: ' 사무실 ' }), 'AI 직원');
  assert.equal(taskDeptLabel({ departmentId: null, departmentName: '' }), 'AI 직원');
  assert.equal(taskDeptLabel({ departmentName: 'AI 직원' }), 'AI 직원');
});

test('부서 없는 일이라도 견적 담당처럼 따로 붙인 이름은 그대로 둔다', () => {
  assert.equal(taskDeptLabel({ departmentId: null, departmentName: '견적 담당' }), '견적 담당');
});

test('부서가 있는 일은 손님이 「사무실」이라고 지은 부서 이름도 그대로 쓰고, 이름이 없으면 받은 부서 목록에서 찾는다', () => {
  assert.equal(taskDeptLabel({ departmentId: 'd1', departmentName: '사무실' }), '사무실');
  assert.equal(taskDeptLabel({ departmentId: 'solio', departmentName: '솔리오' }), '솔리오');
  const deptMap = new Map([['d2', '마케팅부']]);
  assert.equal(taskDeptLabel({ departmentId: 'd2', departmentName: '' }, deptMap), '마케팅부');
  // 목록에 없는 부서(지운 부서, 아직 오지 않은 목록)는 할 일 카드와 같이 번호 대신 AI 직원이다(카본 화면 검수 dept2 C1)
  assert.equal(taskDeptLabel({ departmentId: 7 }, deptMap), 'AI 직원');
  assert.equal(taskDeptLabel({ departmentId: 'd9', departmentName: '' }, new Map()), 'AI 직원');
  assert.equal(taskDeptLabel({ departmentId: 'd9', departmentName: '' }, deptMap), taskDeptLabel({ departmentId: 'd9', departmentName: '' }));
  assert.equal(taskDeptLabel({ departmentId: 'd9', departmentName: '' }), 'AI 직원', '목록을 주지 않으면 번호 대신 AI 직원');
});

test('할 일 카드도 예전에 저장된 부서 없는 업무의 출처를 「AI 직원」으로 말한다', () => {
  const at = new Date(Date.UTC(2026, 11, 14, 3, 0, 0)).toISOString();
  const row = over => solioTaskItem({ id: 't1', provider: 'claude', status: 'failed', reason: 'LIMIT', prompt: '가격표 오타 찾기', createdAt: at, updatedAt: at, ...over }, Date.parse(at));
  assert.equal(row({ departmentId: null, departmentName: '사무실' }).where, 'AI 직원');
  assert.equal(row({ departmentId: 'd1', departmentName: '개발부' }).where, '개발부');
});

// Fable 화면 검수 dept2 F2: 견적 답장은 본체가 부서 이름을 「견적 담당」으로 저장한다(office-quote-cards.cjs)
test('업무 카드 낭독 이름은 견적 답장에 저장된 「견적 담당」을 장소로 한 번 더 읽지 않는다', () => {
  const quoteWho = taskDeptLabel({ departmentId: null, departmentName: '견적 담당' });
  assert.equal(taskSpokenSubject({ quote: true, who: quoteWho, at: '14:05' }), '견적 담당이 14:05에 맡은 일');
  assert.equal(taskSpokenSubject({ quote: true, who: 'AI 직원', at: '14:05' }), '견적 담당이 14:05에 맡은 일');
  assert.equal(taskSpokenSubject({ quote: true, who: '마케팅부', at: '14:05' }), '견적 담당이 14:05에 마케팅부에서 맡은 일');
  assert.equal(taskSpokenSubject({ copied: true, who: 'AI 직원', at: '09:00' }), '솔리오가 09:00에 앞의 일에 이어서 AI 직원에게 맡긴 일');
  assert.equal(taskSpokenSubject({ who: '개발부', at: '09:00' }), '내가 09:00에 개발부에 맡긴 일');
});

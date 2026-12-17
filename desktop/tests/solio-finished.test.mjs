// 솔리오 첫 화면 오른쪽의 「오늘 솔리오가 끝낸 일」(docs/디자인/솔리오_첫화면_20261201/README.md 「앱에 옮길 때」). 자료는 모두 합성이다.
// 이 앱이 이미 읽는 자료에서 오늘 끝난 일만 고르고, 늦은 시각이 위이며, 자료가 없으면 빈 목록이다(지어낸 숫자를 넣지 않는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { solioFinished, FINISHED_SHOWN } from '../renderer/solio-finished.mjs';

const H = 3600e3, D = 24 * H;
const NOW = new Date(2026, 11, 2, 10, 12).getTime(); // 2026-12-02(수) 10:12
const iso = ago => new Date(NOW - ago).toISOString();
const task = extra => ({ provider: 'codex', status: 'completed', reason: '', prompt: '일', departmentName: '견적부', createdAt: iso(5 * H), updatedAt: iso(H), ...extra });
const office = tasks => ({ ok: true, available: true, departments: [], tasking: { tasks } });

test('no data, no list: nothing is made up when the app has read nothing today', () => {
  assert.deepEqual(solioFinished({}, NOW), []);
  assert.deepEqual(solioFinished({ office: { ok: true, available: false }, backup: { available: false }, subs: { ok: false } }, NOW), []);
  // 어제 끝난 일, 아직 끝나지 않은 일, 사람이 직접 붙여 넣어 끝낸 일은 AI가 오늘 끝낸 일이 아니다
  const old = task({ id: 'y', updatedAt: iso(30 * H) });
  const running = task({ id: 'r', status: 'running' });
  const manual = task({ id: 'm', status: 'interrupted', reason: 'MEMBER_RESULT', viaTerminal: true, answer: '붙여 넣은 답' });
  assert.deepEqual(solioFinished({ office: office([old, running, manual]) }, NOW), []);
});

test('office tasks finished today: quote drafts, plain tasks with their first answer line, and the 사업계획서 · 조사관 feature lines', () => {
  const list = solioFinished({ office: office([
    task({ id: 'q1', updatedAt: iso(H + 42 * 60e3), quoteSource: { parentId: 'p', subject: '촬영 견적', from: '한가람 <gaeram@example.com>' }, quoteOutcome: 'draft', answer: '견적을 보내 드립니다.' }),
    task({ id: 'p1', provider: 'claude', prompt: '랜딩 페이지 고치기\n둘째 줄', departmentName: '개발부', updatedAt: iso(20 * 60e3), answer: '\n버튼 색을 고쳤습니다.\n나머지' }),
    task({ id: 'b1', provider: 'claude', feature: 'bizplan', featureKind: 'score', updatedAt: iso(H), answer: '계획서 심사를 마쳤습니다. 74점입니다.' }),
    task({ id: 'o1', provider: 'claude', feature: 'oss', updatedAt: iso(3 * H), answer: '이번 주 쓸 만한 오픈소스 3개를 골랐습니다. 후보 99개를 읽었습니다.' }),
    task({ id: 'x1', feature: 'other', updatedAt: iso(H) }),
  ]) }, NOW);
  assert.deepEqual(list.map(x => [x.time, x.where, x.say, x.more]), [
    ['09:52', '개발부', '「랜딩 페이지 고치기」 일을 끝냈습니다.', '버튼 색을 고쳤습니다.'],
    ['09:12', '사업계획서', '계획서 심사를 마쳤습니다. 74점입니다.', ''],
    ['08:30', '견적부', '한가람님의 견적 문의에 보낼 답장 초안을 썼습니다.', ''],
    ['07:12', '조사관', '이번 주 쓸 만한 오픈소스 3개를 골랐습니다.', ''],
  ]);
});

test('the one-click backup line uses only the status file: last backup check today, folder count, size, and a passed restore check', () => {
  const backup = { ok: true, available: true, status: { state: 'safe', lastBackupAt: iso(7 * H), folders: 3, bytes: 13314398618, proof: { at: iso(8 * H), result: 'passed' } } };
  assert.deepEqual(solioFinished({ backup }, NOW).map(x => [x.time, x.where, x.say, x.more]), [
    ['03:12', '업무 백업', '업무 폴더 3개의 백업을 확인했습니다.', '마지막 백업의 원본은 모두 12.4GB입니다.'],
    ['02:12', '업무 백업', '되살리기 확인을 통과했습니다.', '백업에서 파일을 되살려 원본과 맞춰 봤습니다.'],
  ]);
  // 폴더 수와 크기를 모르면 넣지 않고, 실패한 되살리기 확인과 어제 확인은 끝낸 일로 쓰지 않는다
  const bare = { available: true, status: { lastBackupAt: iso(H), folders: null, bytes: null, proof: { at: iso(H), result: 'failed' } } };
  assert.deepEqual(solioFinished({ backup: bare }, NOW).map(x => [x.say, x.more]), [['업무 폴더의 백업을 확인했습니다.', '']]);
  assert.deepEqual(solioFinished({ backup: { available: true, status: { lastBackupAt: iso(12 * H), folders: 2 } } }, NOW), [], '어제 22시는 오늘이 아니다');
});

test('subscriptions: today’s read with the account count, and the earliest reset as the detail line', () => {
  const row = (id, service, email, resetsAt, extra = {}) => ({ id, service, source: 'auto', kind: 'weekly', state: 'ok', plan: 'pro', email, live: { readAt: NOW - H, weekly: { usedPercent: 40, resetsAt } }, ...extra });
  const subs = { ok: true, check: { at: NOW - 32 * 60e3 }, rows: [row('a', 'claude', 'work@example.com', NOW + 3 * D), row('b', 'gpt', 'home@example.com', NOW + 12 * H + 48 * 60e3), row('c', 'gemini', 'away@example.com', NOW + H, { state: 'elsewhere' }), { id: 'd', source: 'manual', label: '직접' }] };
  assert.deepEqual(solioFinished({ subs }, NOW).map(x => [x.time, x.where, x.say, x.more]), [['09:40', '구독', '구독 계정 2개의 남은 양을 읽었습니다.', 'Codex home 계정이 가장 먼저 오늘 밤 11시에 초기화됩니다.']]);
  assert.deepEqual(solioFinished({ subs: { ...subs, check: { at: NOW - D } } }, NOW), [], '어제 읽은 값은 오늘 한 일이 아니다');
  // 확인 때가 지금보다 1분 넘게 뒤(PC 시계를 뒤로 돌림)면 끝낸 일로 쓰지 않는다. 1분 안의 어긋남은 받는다(0.6.5 검수 후속)
  assert.deepEqual(solioFinished({ subs: { ...subs, check: { at: NOW + 3 * 60e3 } } }, NOW), [], '아직 오지 않은 때의 읽기는 끝낸 일이 아니다');
  assert.deepEqual(solioFinished({ subs: { ...subs, check: { at: NOW + 30e3 } } }, NOW).map(x => [x.time, x.say]), [['10:12', '구독 계정 2개의 남은 양을 읽었습니다.']]);
});

test('things finished on the card come from this PC’s note; the whole list runs latest first and the screen folds past six', () => {
  const fin = [{ key: 'login:a', at: NOW - 7 * 60e3, where: '구독', say: 'Claude home 계정에 다시 로그인했습니다.' }, { key: 'quote:q1', at: NOW - 14 * 60e3, where: '견적부', say: '한가람님께 견적 답장을 보냈습니다.' }, { key: 'old', at: NOW - D, say: '어제 일' }];
  const backup = { available: true, status: { lastBackupAt: iso(7 * H), folders: 3 } };
  const list = solioFinished({ fin, backup, office: office([task({ id: 'p', updatedAt: iso(30 * 60e3), prompt: '보고서' })]) }, NOW);
  assert.deepEqual(list.map(x => x.time), ['10:05', '09:58', '09:42', '03:12']);
  assert.ok(list.every((x, i) => i === 0 || list[i - 1].at >= x.at), '늦은 시각이 위');
  assert.equal(FINISHED_SHOWN, 6);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { mountSolioDesign } from '../renderer/solio-design-view.mjs';
import { emptyCanon } from '../renderer/solio-design-model.mjs';
import { compareNotice } from '../src/solio-notice-compare.cjs';

const settle = async () => { for (let i = 0; i < 4; ++i) await new Promise(resolve => setImmediate(resolve)); };
const sample = '업종: 교육\n\n제품: 교재\n제출서류: 신청서\n지역: 첨부 참고';
const stamp = 'a'.repeat(32);

async function mount(t) {
  const { window, document: doc } = createMiniWindow();
  const host = doc.createElement('section');
  doc.body.append(host);
  const canon = emptyCanon();
  canon.version = 3;
  canon.identity.industry = '교육';
  canon.essence.products = '수업 자료';
  const state = { snap: { ok: true, canon, sessionStamp: stamp, expectedVersion: 3 }, calls: [], copies: [] };
  const api = {
    snapshot: async () => state.snap,
    onChanged(listener) { state.changed = listener; return () => {}; },
    async compareNotice(req) {
      state.calls.push(req);
      const { text, expectedVersion, sessionStamp } = req;
      if (!state.snap.ok) return { ok: false, code: 'STORAGE' };
      if (state.snap.sessionStamp !== sessionStamp) return { ok: false, code: 'AUTH_CHANGED' };
      const current = state.snap.canon;
      if (expectedVersion !== current.version) return { ok: false, code: 'VERSION_CONFLICT' };
      const result = compareNotice({ industry: current.identity.industry, products: current.essence.products }, text);
      const response = result.ok ? { ...result, expectedVersion, sessionStamp } : result;
      return state.respond ? state.respond(response) : response;
    },
  };
  const clipboard = { writeText: async text => {
    if (state.reject) throw Error('clipboard');
    if (state.write) await state.write();
    state.copies.push(text);
  } };
  const view = mountSolioDesign(host, { doc, canonApi: api, designApi: null, clipboard });
  t.after(() => view.dispose());
  view.show('design-canon');
  await settle();
  const q = sel => host.querySelector(sel);
  const click = async el => {
    assert.ok(el);
    assert.ok(!el.disabled);
    el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await settle();
  };
  const type = (el, text) => {
    el.value = text;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  return { view, state, doc, window, host, q, click, type };
}

async function opened(t) {
  const m = await mount(t);
  const action = name => m.q('[data-notice-action="' + name + '"]');
  const press = name => m.click(action(name));
  await press('toggle');
  const enter = value => m.type(m.q('[data-notice="input"]'), value);
  const result = () => m.q('[data-notice="checklist"]');
  const status = () => m.q('[data-notice="status"]').textContent;
  return { ...m, action, press, enter, result, status };
}

test('공고 1건을 저장된 정본으로 대조하고 복사 직전에 재확인한다', async t => {
  const m = await opened(t);
  m.enter(sample);
  await m.press('compare');
  const request = { text: sample, sessionStamp: stamp, expectedVersion: 3 };
  assert.deepEqual(m.state.calls, [request]);
  assert.match(m.host.textContent, /글자 일치/);
  assert.match(m.host.textContent, /글자 다름/);
  assert.match(m.result().textContent, /4번째 줄/);
  const cb = m.q('[data-notice="checkbox"]');
  cb.checked = true;
  cb.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  m.state.reject = true;
  await m.press('copy');
  assert.match(m.status(), /복사하지 못/);
  assert.deepEqual(m.state.copies, []);
  m.state.reject = false;
  await m.press('copy');
  assert.deepEqual(m.state.calls, [request, request, request]);
  assert.equal(m.state.copies.length, 1);
  const [copy] = m.state.copies;
  assert.match(copy, /\[x\]/);
  assert.match(copy, /지원 자격 판정/);
  for (const line of sample.split('\n').filter(Boolean)) assert.ok(copy.includes(line));
  assert.deepEqual(m.window.__errors, []);
});

test('준비 목록 복사에는 정본의 미공개 값과 대조표가 따라가지 않는다', async t => {
  const m = await opened(t);
  for (const text of ['첨부 참조', '제품: 교재\n제출서류: 신청서']) {
    m.enter(text);
    await m.press('compare');
    assert.ok(m.host.textContent.includes('수업 자료'));
    await m.press('copy');
    const copy = m.state.copies.at(-1);
    assert.doesNotMatch(copy, /교육|수업 자료|글자 다름/);
    for (const row of text.split('\n')) assert.ok(copy.includes(row));
  }
});

test('복사 검증과 쓰기가 끝날 때까지 체크를 잠그고 변경하면 성공 안내를 지운다', async t => {
  const m = await opened(t);
  m.enter(sample);
  await m.press('compare');
  let verify, finish;
  m.state.respond = result => new Promise(resolve => { verify = () => resolve(result); });
  m.state.write = () => new Promise(resolve => { finish = resolve; });
  const cb = m.q('[data-notice="checkbox"]');
  const toggle = () => {
    cb.checked = true;
    cb.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  };
  await m.press('copy');
  assert.ok(cb.disabled);
  verify();
  await settle();
  assert.ok(cb.disabled);
  toggle();
  assert.ok(!cb.checked);
  finish();
  await settle();
  assert.ok(!cb.disabled);
  assert.doesNotMatch(m.state.copies[0], /\[x\]/);
  assert.match(m.status(), /복사했습니다/);
  toggle();
  assert.doesNotMatch(m.status(), /복사했습니다/);
});

test('다른 방에 있는 동안 변경된 정본을 다시 읽는 사이에는 대조하지 않는다', async t => {
  const m = await opened(t);
  m.view.hide();
  const next = m.state.snap;
  let finish;
  m.state.snap = new Promise(resolve => { finish = () => resolve(next); });
  m.state.changed();
  m.view.show('design-canon');
  await settle();
  await m.press('toggle');
  m.enter(sample);
  assert.ok(m.action('compare').disabled);
  assert.equal(m.state.calls.length, 0);
  m.state.snap = next;
  finish();
  await settle();
  m.enter(sample);
  await m.press('compare');
  assert.ok(m.result());
});

test('초안이 있는 채 새 정본 읽기에 실패하면 공고 입력을 막고 회복 시 다시 허용한다', async t => {
  const m = await opened(t);
  m.type(m.q('[data-path="identity.industry"]'), '교육 서비스');
  const next = m.state.snap;
  m.state.snap = { ok: false, code: 'STORAGE' };
  m.state.changed();
  await settle();
  assert.equal(m.q('[data-path="identity.industry"]').value, '교육 서비스');
  assert.ok(m.q('[data-notice="input"]').disabled);
  m.state.snap = next;
  m.state.changed();
  await settle();
  assert.ok(!m.q('[data-notice="input"]').disabled);
});

test('공고 한도 초과나 정본 편집 시 결과를 지우고 원문은 자르지 않는다', async t => {
  const m = await opened(t);
  for (const text of ['가'.repeat(20001), '\n'.repeat(300) + '업태: 교육', ' ']) {
    m.enter(text);
    assert.equal(m.q('[data-notice="input"]').value, text);
    assert.ok(m.action('compare').disabled);
  }
  m.enter('제출서류: <b>소개서</b>\n첨부 참조');
  await m.press('compare');
  assert.ok(m.result().textContent.includes('<b>소개서</b>'));
  assert.ok(m.result().textContent.includes('업종'));
  m.type(m.q('[data-path="identity.industry"]'), '교육 서비스');
  assert.ok(!m.result());
  assert.ok(m.action('compare').disabled && m.action('copy').disabled);
  assert.equal(m.state.calls.length, 1);
});

test('늦은 응답이 새 원문에 붙지 않고 복사 도중 방을 나가면 쓰지 않는다', async t => {
  const m = await opened(t);
  let finish;
  const later = response => new Promise(resolve => { finish = () => resolve(response); });
  m.enter(sample);
  m.state.respond = later;
  await m.press('compare');
  m.enter('업태: 교육');
  finish();
  await settle();
  assert.ok(!m.result());
  m.state.respond = null;
  await m.press('compare');
  assert.ok(m.result());
  m.state.respond = later;
  await m.press('copy');
  m.view.hide();
  finish();
  await settle();
  assert.deepEqual(m.state.copies, []);
  m.view.show('design-canon');
  await settle();
  await m.press('toggle');
  assert.equal(m.q('[data-notice="input"]').value, '');
  assert.ok(!m.result());
});

for (const action of ['compare', 'copy']) {
  test(action + ' 중에 저장하지 않은 정본을 편집하면 늦은 응답은 버린다', async t => {
    const m = await opened(t);
    m.enter(sample);
    if (action === 'copy') await m.press('compare');
    let finish;
    m.state.respond = res => new Promise(resolve => { finish = () => resolve(res); });
    await m.press(action);
    m.type(m.q('[data-path="identity.industry"]'), '출판');
    finish();
    await settle();
    assert.ok(!m.result());
    assert.deepEqual(m.state.copies, []);
    assert.ok(m.action('compare').disabled);
  });
}

test('변경 알림과 다른 로그인 회차에서 결과와 체크가 남지 않는다', async t => {
  const m = await opened(t);
  m.enter(sample);
  await m.press('compare');
  assert.ok(m.result());
  const checked = m.q('[data-notice="checkbox"]');
  checked.checked = true;
  checked.dispatchEvent(new m.window.Event('change', { bubbles: true }));
  await m.press('copy');
  assert.ok(m.state.copies[0].includes('[x]'));
  m.state.snap = { ...m.state.snap, sessionStamp: 'b'.repeat(32) };
  m.state.changed();
  assert.ok(!m.result());
  await settle();
  assert.equal(m.action('toggle').getAttribute('aria-expanded'), 'false');
  await m.press('toggle');
  assert.equal(m.q('[data-notice="input"]').value, '');
  assert.ok(m.action('copy').disabled);
  m.enter(sample);
  await m.press('compare');
  assert.ok(m.result());
  assert.equal(m.state.calls.at(-1).sessionStamp, 'b'.repeat(32));
  assert.ok(!m.q('[data-notice="checkbox"]').checked);
  await m.press('copy');
  assert.equal(m.state.copies.length, 2);
  assert.ok(!m.state.copies[1].includes('[x]'));
  await m.press('toggle');
  await m.press('toggle');
  assert.equal(m.q('[data-notice="input"]').value, '');
});

test('도구를 펼치거나 닫아도 키보드 초점이 단추에서 벗어나지 않는다', async t => {
  const m = await opened(t);
  const toggle = m.action('toggle');
  toggle.focus();
  await m.press('toggle');
  assert.ok(m.doc.activeElement === m.action('toggle') && m.host.contains(m.doc.activeElement));
  await m.press('toggle');
  assert.ok(m.doc.activeElement === m.action('toggle') && m.host.contains(m.doc.activeElement));
});

test('복사 직전에 다른 창에서 정본을 갱신하면 준비 목록을 버린다', async t => {
  const m = await opened(t);
  m.enter(sample);
  await m.press('compare');
  assert.ok(m.result());
  m.state.snap = { ...m.state.snap, expectedVersion: 4, canon: { ...m.state.snap.canon, version: 4 } };
  await m.press('copy');
  assert.ok(!m.result());
  assert.deepEqual(m.state.copies, []);
});

test('복사 검증에서 읽기 실패 시 지난 목록을 폐기하고 복사를 차단한다', async t => {
  const m = await opened(t);
  m.enter(sample);
  await m.press('compare');
  m.state.respond = () => ({ ok: false, code: 'STORAGE' });
  await m.press('copy');
  assert.ok(!m.result());
  assert.ok(m.action('copy').disabled);
  assert.deepEqual(m.state.copies, []);
});

test('새로 읽기가 실패하면 공고를 지우고 방을 다시 열어도 성공 전에는 대조를 막는다', async t => {
  const m = await opened(t);
  m.enter(sample);
  await m.press('compare');
  const next = m.state.snap;
  m.state.snap = { ok: false, code: 'STORAGE' };
  m.state.changed();
  await settle();
  assert.ok(!m.result());
  assert.equal(m.q('[data-notice="input"]')?.value ?? '', '');
  m.view.show('design-brand');
  m.view.show('design-canon');
  await settle();
  assert.ok(m.q('[data-act="retry-canon"]'));
  assert.ok(!m.action('toggle') && !m.action('compare'));
  m.state.snap = next;
  await m.click(m.q('[data-act="retry-canon"]'));
  assert.equal(m.action('toggle').getAttribute('aria-expanded'), 'false');
  await m.press('toggle');
  m.enter(sample);
  await m.press('compare');
  assert.ok(m.result());
});

test('빈 서류 표제와, 업종이나 상품이 없는 내 가게 정보를 안내한다', async t => {
  const m = await opened(t);
  m.enter('업종: 교육\n제출서류:\n사업자등록증');
  await m.press('compare');
  assert.match(m.result().textContent, /같은 줄/);
  assert.match(m.host.textContent, /보관하려면/);
  m.state.snap = { ...m.state.snap, expectedVersion: 4,
    canon: { ...emptyCanon(), version: 4, identity: { brandName: '테스트', industry: '[확인 필요]' } } };
  m.state.changed();
  await settle();
  m.enter('업태: 교육');
  assert.match(m.status(), /내 가게 정보에 업종이나 상품이 없어/);
  assert.ok(m.action('compare').disabled);
});

test('복사 검증 중에 공고가 바뀌어도 이전 원문을 쓰지 않는다', async t => {
  const m = await opened(t);
  m.enter(sample);
  await m.press('compare');
  let finish;
  m.state.respond = response => new Promise(resolve => { finish = () => resolve(response); });
  await m.press('copy');
  m.enter('업종: 다른 공고');
  finish();
  await settle();
  assert.deepEqual(m.state.copies, []);
  assert.ok(!m.result());
});

for (const action of ['compare', 'copy']) {
  for (const [condition, change] of [
    ['다른 정본 판', res => ({ ...res, expectedVersion: res.expectedVersion + 1 })],
    ['다른 로그인 회차', res => ({ ...res, sessionStamp: 'c'.repeat(32) })],
    ['로그인 변경 오류', () => ({ ok: false, code: 'AUTH_CHANGED' })],
  ]) {
    test(action + ' 중 알림 없이 ' + condition + ' 응답이 오면 결과를 폐기한다', async t => {
      const m = await opened(t);
      m.enter(sample);
      if (action === 'copy') {
        await m.press('compare');
        assert.ok(m.result());
      }
      let finish;
      m.state.respond = res => new Promise(resolve => { finish = () => resolve(change(res)); });
      await m.press(action);
      finish();
      await settle();
      assert.ok(!m.result());
      assert.deepEqual(m.state.copies, []);
      if (condition !== '다른 정본 판') {
        assert.equal(m.q('[data-notice="input"]')?.value ?? '', '');
        assert.doesNotMatch(m.host.textContent, /신청서|수업 자료|교재/);
        assert.ok(!m.q('[data-path="identity.industry"]'));
      }
    });
  }
}

test('글머리표가 붙은 조건과 번호가 붙은 서류를 화면과 복사본에 그대로 표시한다', async t => {
  const m = await opened(t);
  const rows = ['○ 업종: 교육', '1. 구비서류: 신청서', '- 제출서류: 사업자등록증'];
  m.enter(rows.join('\n'));
  await m.press('compare');
  assert.match(m.host.textContent, /글자 일치/);
  assert.equal(m.host.querySelectorAll('li[data-kind="documents"]').length, 2);
  await m.press('copy');
  for (const row of rows) {
    assert.ok(m.result().textContent.includes(row));
    assert.ok(m.state.copies[0].includes(row));
  }
});

test('공고 한도인 2만 단위와 300줄에서 CRLF, CR, LF의 물리 줄을 유지한다', async t => {
  const m = await opened(t);
  const head = '업태: 교육\r\n\r구비서류: 신청서\n' + '\n'.repeat(296);
  const text = head + '가'.repeat(20000 - head.length);
  m.enter(text);
  await m.press('compare');
  assert.equal(m.state.calls[0].text, text);
  assert.match(m.result().textContent, /3번째 줄/);
  assert.match(m.result().textContent, /300번째 줄/);
  await m.press('copy');
  assert.match(m.state.copies[0], /3번째 줄: 구비서류: 신청서/);
});

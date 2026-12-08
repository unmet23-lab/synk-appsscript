// 솔리오 「방문자와 사이트」 방 맨 위의 내 사이트와 공개 링크 생존 점검 패널(renderer/solio-site-probe-view.mjs, 2026-12-07).
// 본체(src/site-probe.cjs)의 답 꼴을 흉내 낸 가짜 다리로 주소 더하기 · 지우기 · 지금 모두 점검과 결과 글을 본다. 자료는 모두 지어낸 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiniWindow, MiniEvent } from './fixtures/mini-dom.mjs';
import { mountSiteProbe, siteProbeScene, siteProbeInput, siteProbeWord, siteProbeCodeSay } from '../renderer/solio-site-probe-view.mjs';

const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const BANNED = /[·—]|Claude Code/;

/* 본체처럼 주소 목록을 들고 있는 가짜 다리. add는 같은 주소를 거절하고, run은 정해 둔 결과를 붙인다 */
function fakeProbe({ items = [], results = {}, addCode = null } = {}) {
  const calls = [];
  let list = items.map(i => ({ ...i })), last = null;
  const view = () => ({ ok: true, limit: 10, checkedAt: last, running: false, items: list.map(i => ({ ...i, result: last ? results[i.url] || null : null })) });
  const api = {
    snapshot: async () => { calls.push(['snapshot']); return view(); },
    add: async input => {
      calls.push(['add', input]);
      if (addCode) return { ok: false, code: addCode };
      if (list.some(i => i.url === input.url)) return { ok: false, code: 'DUPLICATE' };
      list.push({ id: 'u' + String(list.length + 1).padStart(8, '0'), url: input.url, label: input.label || new URL(input.url).hostname });
      return { ...view(), added: list.at(-1).id };
    },
    remove: async input => { calls.push(['remove', input]); list = list.filter(i => i.id !== input.id); return view(); },
    run: async () => { calls.push(['run']); last = Date.now(); return { ok: true, checkedAt: last, items: list.map(i => ({ ...(results[i.url] || { status: 'unknown', reason: 'NETWORK' }), url: i.url, label: i.label })) }; },
    onChanged: () => () => {},
  };
  return { api, calls };
}
function mount(t, probe) {
  const { document, window } = createMiniWindow(), host = document.createElement('section');
  document.body.append(host);
  const panel = mountSiteProbe(host, probe.api, { doc: document });
  t.after(() => { panel.dispose(); assert.deepEqual(window.__errors || [], []); });
  return { document, host, panel };
}

test('주소 글 다듬기와 결과 낱말: 방식이 없으면 https를 붙이고, 로컬 경로는 그대로 넘겨 본체가 거절하게 한다', () => {
  assert.equal(siteProbeInput('  synk.im  '), 'https://synk.im');
  assert.equal(siteProbeInput('shop.example.com/path?q=1'), 'https://shop.example.com/path?q=1');
  assert.equal(siteProbeInput('http://old.example.com'), 'http://old.example.com');
  assert.equal(siteProbeInput('C:\\Users\\me\\site'), 'C:\\Users\\me\\site');
  assert.equal(siteProbeInput('/etc/hosts'), '/etc/hosts');
  assert.equal(siteProbeInput(''), '');
  assert.deepEqual(siteProbeWord(null), { word: '확인 전', tone: 'idle' });
  assert.deepEqual(siteProbeWord({ status: 'ok' }), { word: '정상', tone: 'ok' });
  assert.deepEqual(siteProbeWord({ status: 'warn', reasonText: '인증서 만료 임박' }), { word: '인증서 만료 임박', tone: 'warn' });
  assert.deepEqual(siteProbeWord({ status: 'error', reasonText: '인증서 만료' }), { word: '인증서 만료', tone: 'warn' });
  assert.deepEqual(siteProbeWord({ status: 'unknown', reasonText: '시간 안에 답 없음' }), { word: '확인 못함, 시간 안에 답 없음', tone: 'idle' }, '확인 못함은 죽음이 아니다');
  for (const code of ['VALUE', 'BLOCKED', 'SECRET_IN_URL', 'DUPLICATE', 'LIMIT', 'BUSY', 'X']) assert.ok(!BANNED.test(siteProbeCodeSay(code)), code);
  assert.match(siteProbeCodeSay('SECRET_IN_URL'), /토큰이나 비밀번호/);
});

test('장면: 등록한 주소가 없으면 정상이라 하지 않고, 결과마다 HTTP · 응답 ms · 인증서 남은 날을 말한다', () => {
  const empty = siteProbeScene({ ok: true, limit: 10, items: [] });
  assert.equal(empty.say, '아직 등록한 주소가 없습니다.');
  assert.equal(empty.canRun, false);
  const now = Date.now();
  const sc = siteProbeScene({ ok: true, limit: 10, checkedAt: now - 3 * 60000, items: [
    { id: 'a0000001', url: 'https://shop.example.com/', label: '쇼핑몰', result: { status: 'ok', http: 200, ms: 1234, sslDaysLeft: 80 } },
    { id: 'a0000002', url: 'https://old.example.com/', label: '옛 소개', result: { status: 'error', reason: 'SSL_EXPIRED', reasonText: '인증서 만료', sslDaysLeft: null } },
  ] }, {}, now);
  assert.equal(sc.say, '등록한 주소 2곳 가운데 1곳을 확인해 주세요.');
  assert.equal(sc.then, '마지막 확인 3분 전');
  assert.deepEqual(sc.rows.map(r => [r.label, r.word, r.http, r.ms, r.ssl]), [['쇼핑몰', '정상', 'HTTP 200', '1,234ms', '인증서 80일 남음'], ['옛 소개', '인증서 만료', '', '', '']]);
  assert.equal(sc.count, '2/10');
});

test('패널: 주소를 더하면 바로 모두 점검하고, 지우면 목록에서 빠지며, 거절 까닭은 role=status 줄에 쓴다', async t => {
  const probe = fakeProbe({ results: { 'https://shop.example.com': { status: 'ok', http: 200, ms: 180, sslDaysLeft: 60 } } });
  const { host, panel } = mount(t, probe);
  await panel.show('acct-1'); await settle();
  assert.equal(host.hidden, false);
  assert.equal(host.querySelector('.spv-title').textContent, '내 사이트와 공개 링크');
  assert.equal(host.querySelector('.spv-say').textContent, '아직 등록한 주소가 없습니다.');
  assert.ok(host.querySelector('.spv-addbtn').className.includes('oss-pill'), '주소가 없으면 주소 추가가 주 단추다');
  assert.equal(host.querySelector('.spv-bar').hidden, true);
  host.querySelector('.spv-url input').value = 'shop.example.com';
  host.querySelector('.spv-name input').value = '쇼핑몰';
  host.querySelector('.spv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true }));
  await settle(30);
  assert.deepEqual(probe.calls.filter(c => c[0] !== 'snapshot'), [['add', { url: 'https://shop.example.com', label: '쇼핑몰' }], ['run']]);
  const rows = [...host.querySelectorAll('.spv-row')];
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].dataset.tone, rows[0].querySelector('.spv-label').textContent, rows[0].querySelector('.spv-word').textContent], ['ok', '쇼핑몰', '정상']);
  assert.deepEqual([...rows[0].querySelectorAll('.spv-fact')].map(n => n.textContent), ['HTTP 200', '180ms', '인증서 60일 남음']);
  assert.equal(host.querySelector('.spv-live').textContent, '주소를 더했습니다. 확인을 마쳤습니다.');
  assert.equal(host.querySelector('.spv-url input').value, '', '더한 뒤 칸을 비운다');
  assert.ok(host.querySelector('.spv-run').className.includes('oss-pill'), '주소가 있으면 지금 모두 점검이 주 단추다');
  // 같은 주소를 또 더하면 본체의 거절을 사람 말로
  host.querySelector('.spv-url input').value = 'https://shop.example.com';
  host.querySelector('.spv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true }));
  await settle(20);
  assert.equal(host.querySelector('.spv-live').textContent, '이미 등록한 주소입니다.');
  assert.equal(host.querySelector('.spv-live').getAttribute('role'), 'status');
  // 지우기
  host.querySelector('[data-spv-del]').click(); await settle(20);
  assert.equal(host.querySelectorAll('.spv-row').length, 0);
  assert.equal(host.querySelector('.spv-live').textContent, '주소를 지웠습니다.');
  assert.doesNotMatch(host.textContent, BANNED);
  // 회원이 바뀌면 비우고 숨는다
  await panel.show(null);
  assert.equal(host.hidden, true);
});

test('패널: 비밀값이 든 주소와 빈 칸은 보내기 전에 막거나 본체 까닭을 그대로 보이고, 모든 글은 textContent로 넣는다', async t => {
  const probe = fakeProbe({ addCode: 'SECRET_IN_URL' });
  const { host, panel } = mount(t, probe);
  await panel.show('acct-1'); await settle();
  host.querySelector('.spv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.equal(host.querySelector('.spv-live').textContent, '확인할 주소를 적어 주세요.');
  assert.equal(probe.calls.filter(c => c[0] === 'add').length, 0, '빈 칸은 보내지 않는다');
  host.querySelector('.spv-url input').value = 'https://shop.example.com/?token=abc';
  host.querySelector('.spv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.match(host.querySelector('.spv-live').textContent, /토큰이나 비밀번호처럼 보이는 값이 든 주소는 저장하지 않습니다/);
  const src = fs.readFileSync(new URL('../renderer/solio-site-probe-view.mjs', import.meta.url), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(src), 'innerHTML을 쓰지 않는다');
  const literals = [...src.matchAll(/'([^'\n]*[가-힣][^'\n]*)'|`([^`\n]*[가-힣][^`\n]*)`/g)].map(m => m[1] || m[2]);
  assert.ok(literals.length > 10);
  for (const s of literals) assert.ok(!BANNED.test(s), s);
});

test('GPT 검수 GB9 · GB10 · GB18: 오늘 끝나는 인증서, 한글 도메인의 https 보정, 손상된 목록의 정직한 안내', () => {
  const sc = siteProbeScene({ ok: true, limit: 10, items: [{ id: 'a0000001', url: 'https://shop.example.com/', label: '쇼핑몰', result: { status: 'warn', reasonText: '인증서 만료 임박', sslDaysLeft: 0 } }] });
  assert.equal(sc.rows[0].ssl, '인증서 오늘 만료');
  assert.equal(siteProbeInput('내사이트.com'), 'https://내사이트.com');
  assert.equal(siteProbeInput('가게.한국/메뉴'), 'https://가게.한국/메뉴');
  assert.equal(siteProbeInput('example.com:8443/a'), 'https://example.com:8443/a', '포트 앞부분을 방식으로 읽지 않는다');
  assert.equal(siteProbeInput('ftp://old.example.com'), 'ftp://old.example.com', '다른 방식은 그대로 넘겨 본체가 거절한다');
  assert.equal(siteProbeInput('localhost'), 'localhost');
  const broken = siteProbeScene({ ok: true, broken: true, limit: 10, items: [] });
  assert.equal(broken.say, '저장한 주소 목록이 손상되어 불러오지 못했습니다. 기존 목록을 보호하기 위해 변경을 멈췄습니다.');
  assert.notEqual(broken.say, '아직 등록한 주소가 없습니다.');
  assert.deepEqual([broken.ready, broken.canRun], [false, false]);
  assert.match(siteProbeCodeSay('BROKEN'), /기존 목록을 보호하기 위해 변경을 멈췄습니다/);
  for (const s of [broken.say, broken.then]) assert.ok(!BANNED.test(s), s);
});

test('GPT 검수 GB11 · GB12 · GB14: 앞 점검에 합류해 새 주소가 빠지면 한 번 더 점검하고, 삭제 단추는 점검 중에 바로 꺼지며, 지운 뒤 초점이 다음 삭제 단추로 간다', async t => {
  const probe = fakeProbe({ items: [{ id: 'u00000001', url: 'https://a.example.com', label: 'a' }, { id: 'u00000002', url: 'https://b.example.com', label: 'b' }],
    results: { 'https://a.example.com': { status: 'ok', http: 200, ms: 10 }, 'https://b.example.com': { status: 'ok', http: 200, ms: 10 }, 'https://c.example.com': { status: 'ok', http: 200, ms: 10 } } });
  // 첫 run은 진행 중이던 앞 점검에 합류한 것처럼 새 주소를 빼고 답한다
  const realRun = probe.api.run, realSnap = probe.api.snapshot;
  let runs = 0, skipNew = true;
  probe.api.run = async () => { runs += 1; const r = await realRun(); if (runs === 1) skipNew = true; else skipNew = false; return r; };
  probe.api.snapshot = async () => { const s = await realSnap(); if (skipNew && runs === 1) s.items = s.items.map(i => (i.url === 'https://c.example.com' ? { ...i, result: null } : i)); return s; };
  const { document, host, panel } = mount(t, probe);
  await panel.show('acct-1'); await settle();
  host.querySelector('.spv-url input').value = 'c.example.com';
  host.querySelector('.spv-add').dispatchEvent(new MiniEvent('submit', { bubbles: true, cancelable: true }));
  await settle(40);
  assert.equal(runs, 2, '새 주소가 빠졌으면 한 번 더 점검한다');
  assert.equal(host.querySelector('.spv-live').textContent, '주소를 더했습니다. 확인을 마쳤습니다.');
  // 점검 중에는 모든 삭제 단추가 꺼지고, 끝나면 다시 켜진다
  let release;
  probe.api.run = () => new Promise(res => { release = () => res({ ok: true, items: [] }); });
  host.querySelector('.spv-run').click(); await settle();
  assert.ok([...host.querySelectorAll('[data-spv-del]')].every(b => b.disabled), '점검 중에는 삭제 단추가 꺼진다');
  release(); await settle(20);
  assert.ok([...host.querySelectorAll('[data-spv-del]')].every(b => !b.disabled), '점검이 끝나면 삭제 단추가 켜진다');
  // 키보드로 첫 줄을 지우면 초점이 같은 자리의 다음 줄 삭제 단추로 간다
  const first = host.querySelector('[data-spv-del]');
  first.focus();
  first.click(); await settle(20);
  const now = document.activeElement;
  assert.ok(now && now.dataset && now.dataset.spvDel, '초점이 삭제 단추에 남는다');
  assert.equal(now.dataset.spvDel, host.querySelector('[data-spv-del]').dataset.spvDel);
  assert.equal(now.disabled, false);
});

test('스타일: #portal-entry 아래 1px 헤어라인 줄, 세이지 · 주황 4px 점, 카드 상자 없음, index.html에 연결', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-site-probe.css', import.meta.url), 'utf8');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const block of body.split('}')) {
    const sel = block.split('{')[0].trim();
    if (!sel || sel.startsWith('@media')) continue;
    for (const one of sel.replace(/^@media[^{]*\{/, '').split(',').map(x => x.trim()).filter(Boolean)) assert.ok(/#portal-entry/.test(one), one);
  }
  assert.match(css, /\.spv-row\{[^}]*border-bottom:1px solid var\(--sp-hair\)/);
  assert.match(css, /--sp-fix:#FF9F43;--sp-good:#8AD8A8/);
  assert.match(css, /\.spv-row::before\{content:"";position:absolute;left:0;top:50%;width:4px;height:4px;/);
  assert.ok(!/border-radius:(1[2-9]|2\d)px/.test(body), '둥근 카드 상자 없음');
  assert.ok(!/box-shadow:0 0 \d|filter:blur/.test(body), '번지는 글로우 없음');
  // 입력 칸 안내 글은 검정 바탕에서 4.5:1 이상이다(GPT 검수 GB15)
  assert.match(css, /\.spv-in::placeholder\{color:rgba\(var\(--sp-ink-rgb\),\.56\)\}/);
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="./solio-site-probe.css">'));
});

test('GPT 검수 GA7: 본체가 손상(BROKEN)으로 답하면 빈 목록이 아니라 손상 안내를 띄우고 더하기와 점검을 멈춘다', async t => {
  const calls = [];
  const api = {
    snapshot: async () => { calls.push('snapshot'); return { ok: false, code: 'BROKEN', broken: true, limit: 10, items: [] }; },
    add: async () => { calls.push('add'); return { ok: false, code: 'BROKEN' }; },
    remove: async () => ({ ok: false, code: 'BROKEN' }),
    run: async () => { calls.push('run'); return { ok: false, code: 'BROKEN' }; },
    onChanged: () => () => {},
  };
  const { host, panel } = mount(t, { api });
  await panel.show('acct-1'); await settle();
  assert.equal(host.querySelector('.spv-say').textContent, '저장한 주소 목록이 손상되어 불러오지 못했습니다. 기존 목록을 보호하기 위해 변경을 멈췄습니다.');
  assert.doesNotMatch(host.textContent, /아직 등록한 주소가 없습니다/);
  assert.equal(host.querySelector('.spv-addbtn').disabled, true, '손상된 목록에는 더하지 않는다');
  assert.equal(host.querySelector('.spv-run').disabled, true);
  assert.ok(!calls.includes('run'), '손상된 목록은 점검하지 않는다');
  const sc = siteProbeScene({ ok: false, code: 'BROKEN', limit: 10, items: [] });
  assert.deepEqual([sc.broken, sc.ready, sc.canRun], [true, false, false], 'code만 BROKEN이어도 손상으로 본다');
  for (const s of [sc.say, sc.then]) assert.ok(!BANNED.test(s), s);
});

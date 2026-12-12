// SYNK Shield「PC 보안」방 화면 시험 (설계 WaveB v0.5 5.3·5.4절)
// 실행: node --test tests/synk-shield-ui.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import crypto from 'node:crypto';
import fsx from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UI = path.join(ROOT, 'experiences', 'synk-shield', 'ui');
const DESIGN = path.join(ROOT, 'docs', 'SHIFT', '신규5종_20261209', 'WaveB_SYNK_Shield_초기설계_20261209.md');

const { FIXED, SUPPORT } = await import(new URL('../experiences/synk-shield/ui/copy.mjs', import.meta.url));
const app = await import(new URL('../experiences/synk-shield/ui/app.mjs', import.meta.url));

function allStrings(obj, out = []) {
  for (const v of Object.values(obj)) {
    if (typeof v === 'string') out.push(v);
    else if (v && typeof v === 'object') allStrings(v, out);
  }
  return out;
}
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const TEXT_EXT = new Set(['.html', '.css', '.mjs', '.js', '.svg', '.json']);
const uiTextFiles = walk(UI).filter((p) => TEXT_EXT.has(path.extname(p)));
const read = (p) => readFileSync(p, 'utf8');

function section54() {
  const md = read(DESIGN);
  const start = md.indexOf('### 5.4 확정 문구표');
  const end = md.indexOf('\n---', start);
  assert.ok(start > 0 && end > start, '설계서 5.4절을 찾지 못함');
  return md.slice(start, end);
}

test('(a) 확정 문구와 보조 이름표에 금지 기호(가운뎃점, 줄표, 빗금, 느낌표)가 없다', () => {
  const bad = /[·•ㆍ—–\/!]/;
  for (const s of [...allStrings(FIXED), ...allStrings(SUPPORT)]) {
    assert.ok(!bad.test(s.replace(/\{\w+\}/g, '')), `금지 기호: ${s}`);
  }
});

test('(b) 설계서 5.4절 확정 문구가 copy.mjs에 원문 그대로 있다', () => {
  const sec = section54();
  const phrases = [...sec.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((p) => !/^[A-Z0-9_]+$/.test(p));
  assert.ok(phrases.length >= 60, `5.4절 문구 수가 너무 적다 ${phrases.length}`);
  const have = new Set(allStrings(FIXED));
  const missing = phrases.filter((p) => !have.has(p));
  assert.deepEqual(missing, [], `copy.mjs에 없는 확정 문구: ${missing.join(' | ')}`);

  const btnLine = sec.split('\n').find((l) => l.startsWith('- 주요 버튼'));
  const buttons = [...btnLine.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  assert.equal(buttons.length, 20);
  assert.deepEqual(Object.values(FIXED.buttons), buttons, '주요 버튼 20개 차례와 원문');
  assert.deepEqual(Object.values(FIXED.tabs), ['PC 보안', '앱과 AI 도구', '개인정보 방패', '격리 금고']);
  assert.deepEqual(Object.values(FIXED.badges), ['확인된 위험 없음', '확인 필요', '즉시 중단 권장', '확인하지 못함']);

  // 오류 코드 줄: `CODE`: `문구` 꼴은 코드와 문구 짝까지 맞아야 한다
  for (const m of sec.matchAll(/- `([A-Z0-9_]+)`: `([^`]+)`/g)) {
    assert.equal(FIXED.errors[m[1]], m[2], `오류 코드 ${m[1]}`);
  }
});

test('5.3절 하단 프라이버시 줄이 원문 그대로다', () => {
  const md = read(DESIGN);
  assert.ok(md.includes(`\`${FIXED.privacyLine}\``), '하단 줄 원문 불일치');
});

test('(c) 신호등 4상태 집계: 확인하지 못함은 절대 초록이 아니다', () => {
  const { aggregateSignal } = app;
  assert.equal(aggregateSignal([]), 'safe');
  assert.equal(aggregateSignal([{ status: 'ok' }, { status: 'ok' }]), 'safe');
  assert.equal(aggregateSignal([{ status: 'unknown' }]), 'unknown');
  assert.equal(aggregateSignal([{ status: 'ok' }, { status: 'unknown' }]), 'unknown');
  assert.notEqual(aggregateSignal([{ status: 'ok' }, { status: 'unknown', dismissed: false }]), 'safe');
  assert.equal(aggregateSignal([{ status: 'ok' }, { status: 'unknown', dismissed: true }]), 'safe', '확인함으로 닫으면 해제');
  assert.equal(aggregateSignal([{ status: 'caution' }, { status: 'unknown' }]), 'caution');
  assert.equal(aggregateSignal([{ status: 'caution' }, { status: 'danger' }, { status: 'unknown' }]), 'danger');
  assert.equal(aggregateSignal([{ status: 'ok' }], { bundleStale: true }), 'caution');
  assert.equal(aggregateSignal([{ status: 'unknown' }], { bundleStale: true }), 'caution');
  assert.equal(aggregateSignal([{ status: 'danger' }], { bundleStale: true }), 'danger');
  // 알 수 없는 상태 문자열이나 빠진 상태는 확인하지 못함으로 본다(초록 금지)
  assert.equal(aggregateSignal([{ status: 'green' }]), 'unknown');
  assert.equal(aggregateSignal([{}]), 'unknown');
  assert.equal(app.badgeForSignal('unknown'), '확인하지 못함');
  assert.equal(app.badgeForSignal('safe'), '확인된 위험 없음');
  // 모의 스냅숏 기본(확인하지 못함 2건)은 unknown, 모두 닫으면 safe
  const m = app.normalizeSnapshot(app.mockSnapshot('unknown'));
  assert.equal(aggregateSignal(app.signalItems(m), { bundleStale: m.bundleStale }), 'unknown');
  const s = app.normalizeSnapshot(app.mockSnapshot('safe'));
  assert.equal(aggregateSignal(app.signalItems(s)), 'safe');
  assert.equal(app.normalizeSnapshot({ rows: { pc: [{ id: 'x', status: 'weird' }] } }).rows.pc[0].status, 'unknown');
});

test('요청 IPC 10개와 알림 2개 이름이 마스터 G1 계약과 정확히 같다', () => {
  assert.deepEqual([...app.REQUEST_CHANNELS], [
    'synk:shield-snapshot', 'synk:shield-scan-host', 'synk:shield-scan-path', 'synk:shield-scan-mcp',
    'synk:shield-approve-mcp-pin', 'synk:shield-pii-mask', 'synk:shield-pii-unmask', 'synk:shield-pii-clear',
    'synk:shield-quarantine-act', 'synk:shield-config-and-bundles',
  ]);
  assert.deepEqual([...app.ALERT_CHANNELS], ['synk:shield-progress', 'synk:shield-alert']);
  const src = read(path.join(UI, 'app.mjs'));
  const used = new Set([...src.matchAll(/'(synk:shield-[a-z-]+)'/g)].map((m) => m[1]));
  for (const ch of used) assert.ok(app.REQUEST_CHANNELS.includes(ch) || app.ALERT_CHANNELS.includes(ch) || app.AUX_CHANNELS.includes(ch), `계약 밖 채널 ${ch}`);
  assert.deepEqual([...app.AUX_CHANNELS], ['synk:shield-open-windows-security']);
  // 모르는 오류 코드는 입력값을 화면에 옮기지 않고 확정 안전 문구로 바꾼다
  assert.equal(app.messageFor('<img src=x>'), FIXED.summaryUnknown);
});

test('(d) ui 폴더에 외부 URL과 CDN 로딩이 없다', () => {
  const ALLOWED = new Set([
    'http://www.w3.org/2000/svg', // SVG 이름공간(로딩 아님)
    'http://www.w3.org/1999/xlink',
    'https://creativecommons.org/licenses/by/4.0/', // CC-BY 출처 링크(사람이 누르는 a 링크, 로딩 아님)
  ]);
  for (const f of uiTextFiles) {
    const src = read(f);
    for (const m of src.matchAll(/https?:\/\/[^\s'"`)<>]+/g)) {
      const u = m[0];
      if (/^http:\/\/127\.0\.0\.1(?:[:/]|$)/.test(u)) continue; // QA 로컬 서버
      assert.ok(ALLOWED.has(u), `${path.relative(ROOT, f)}: 외부 URL ${u}`);
    }
    assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)=["']?(https?:)?\/\//i.test(src), `${f}: 외부 자원 태그`);
    assert.ok(!/(@import|url\()\s*['"]?(https?:)?\/\//i.test(src), `${f}: 외부 CSS 로딩`);
  }
  const cc = read(path.join(UI, 'app.mjs'));
  assert.ok(/href: 'https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/', target: '_blank', rel: 'noopener noreferrer'/.test(cc), 'CC-BY 링크는 a 링크로만');
  const html = read(path.join(UI, 'index.html'));
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /Content-Security-Policy" content="default-src 'self';/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(html));
});

test('(e) 외부 문자열을 HTML로 주입하는 코드가 0건이다', () => {
  for (const f of uiTextFiles.filter((p) => /\.(mjs|js|html)$/.test(p))) {
    const src = read(f);
    assert.ok(!/\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML|document\.write\b|\beval\s*\(|new Function\s*\(/.test(src), `${path.relative(ROOT, f)}: HTML 주입`);
  }
  assert.ok(!/style:\s*'/.test(read(path.join(UI, 'app.mjs'))), '인라인 style 속성(CSP 위반) 0');
});

test('(f) app.css에 글로우와 초록 네온이 없다', () => {
  const css = read(path.join(UI, 'app.css'));
  assert.ok(!/box-shadow|text-shadow|drop-shadow|filter\s*:/.test(css), '그림자·글로우 금지');
  const isGreenish = (r, g, b) => g > r + 40 && g > b + 20;
  for (const m of css.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    let h = m[1];
    if (h.length === 3) h = [...h].map((c) => c + c).join('');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    if (isGreenish(r, g, b)) assert.equal(`#${h.toUpperCase()}`, '#16A34A', `초록 계열 색 ${m[0]}`);
  }
  for (const m of css.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)) {
    assert.ok(!isGreenish(+m[1], +m[2], +m[3]), `초록 계열 색 ${m[0]}`);
  }
  // 안전 초록은 신호등 표식(.mark) 한 군데에서만 쓴다
  const safeUses = [...css.matchAll(/var\(--sig-safe\)/g)].length;
  assert.equal(safeUses, 1);
  assert.match(css, /--dark: #0b0b0b/);
  assert.match(css, /--paper: #ffffff/);
  assert.match(css, /--solio: #FED027/);
  assert.match(css, /1px solid/);
});

test('(g) 자립 글꼴과 브랜드 그림이 ui/assets 안에 실재한다', () => {
  const css = read(path.join(UI, 'app.css'));
  const fonts = [...css.matchAll(/url\('\.\/(assets\/fonts\/[^']+)'\)/g)].map((m) => m[1]);
  assert.ok(fonts.length >= 5);
  for (const f of fonts) assert.ok(existsSync(path.join(UI, f)), `없는 글꼴 ${f}`);
  for (const fam of ['SUIT Variable', 'Inter Tight', 'SYNK Latin']) assert.ok(css.includes(`font-family: '${fam}'`), `글꼴 ${fam}`);
  assert.ok(/font-weight: 300/.test(css) && /font-weight: 700/.test(css), '굵기 대비 300 대 700');
  for (const b of ['synk-master-white.svg', 'favicon.svg']) assert.ok(existsSync(path.join(UI, 'assets', 'brand', b)));
});

// ───────────── r1 회귀: UI(CA1~CA17, A1~A8) ─────────────
const appSrc = read(path.join(UI, 'app.mjs'));
const cssSrc = read(path.join(UI, 'app.css'));
const verifySrc = read(path.join(UI, 'qa', 'verify.mjs'));
const fixedText = new Set(allStrings(FIXED));
const between = (src, from, to) => { const i = src.indexOf(from); assert.ok(i >= 0, `원문에 없음: ${from}`); const j = src.indexOf(to, i + from.length); return src.slice(i, j < 0 ? undefined : j); };

test('CA1 · A1: 첫 스냅숏 전 · 실패 · 무결성 실패에는 초록 신호등이 나오지 않는다', () => {
  const empty = app.normalizeSnapshot({});
  assert.equal(empty.loaded, false);
  assert.equal(empty.tray, 'off', '스냅숏 전 트레이 보호 꺼짐');
  assert.equal(app.displaySignal(empty), 'unknown', '스냅숏 전 확인하지 못함');
  assert.equal(app.displaySignal(app.normalizeSnapshot({ ok: false, error: 'EGRESS_GUARD_DOWN' })), 'unknown');
  const okRows = { ok: true, rows: { pc: [{ id: 'a', status: 'ok' }] } };
  assert.equal(app.displaySignal(app.normalizeSnapshot(okRows)), 'safe');
  assert.equal(app.displaySignal({ ...app.normalizeSnapshot(okRows), integrityFailed: true }), 'danger');
  assert.equal(app.displaySignal(app.normalizeSnapshot({ ok: true, engine: { mode: 'down' }, rows: okRows.rows })), 'danger', '브리지 무결성 실패');
  assert.equal(app.displaySignal(app.normalizeSnapshot({ ok: true, rows: okRows.rows, signal: { level: 'unknown' } })), 'unknown', '호스트 신호가 더 나쁘면 따른다');
  assert.equal(app.displaySignal(app.normalizeSnapshot({ ok: true, rows: okRows.rows, issues: [{ area: 'vault', status: 'unknown', code: 'VAULT_KEY_UNAVAILABLE' }] })), 'unknown', '조회 실패는 0건 정상이 아니다');
  assert.ok(/snap && snap\.ok === true/.test(appSrc) && /emptyModel\(\)/.test(appSrc), '실패 응답은 빈 모델(미확인)로 내린다');
});

test('CA2: 가명 기록 즉시 비우기는 busy에 막히지 않고 호스트 성공 뒤에만 화면 기록을 지운다', () => {
  const block = between(appSrc, 'btn(FIXED.buttons.clearPseudo', "{ key: 'foot-clear'");
  assert.ok(block.includes("call('synk:shield-pii-clear', {})"));
  assert.ok(!/\bact\(/.test(block) && !/state\.busy/.test(block), 'busy 경유 금지');
  assert.ok(block.indexOf('res.ok === true') > 0 && block.indexOf('res.ok === true') < block.indexOf('wipePreview()'), '성공 확인 뒤 비운다');
  const wipe = between(appSrc, 'const wipePreview = () => {', '\n  };');
  for (const s of ['state.piiSeq = (state.piiSeq || 0) + 1;', "state.preview = { input: '', output: '', handle: '' };", "piiInput.value = '';", "piiOutput.textContent = '';"]) assert.ok(wipe.includes(s), s);
});

test('A2 · CA4: findings의 유효한 탭은 보존되고 없거나 이상하면 pc로 간다', () => {
  const m = app.normalizeSnapshot({ ok: true, findings: [{ findingId: 'f1', tab: 'apps', status: 'caution' }, { findingId: 'f2', tab: 'vault', status: 'danger' }, { findingId: 'f3', tab: 'evil', status: 'ok' }, { findingId: 'f4', status: 'ok' }] });
  assert.deepEqual(m.rows.apps.map(r => r.id), ['f1']);
  assert.deepEqual(m.rows.vault.map(r => r.id), ['f2']);
  assert.deepEqual(m.rows.pc.map(r => r.id), ['f3', 'f4']);
});

test('A3 · CA5: extra가 빈 MCP_RUG_PULL도 펼쳐 승인할 수 있고, 빈 비밀키 자리 단추는 두지 않는다', () => {
  assert.ok(/if \(state\.open\.has\(r\.id\)\) \{/.test(appSrc), '펼침 조건에 extra.length를 걸지 않는다');
  assert.ok(/kindKey === 'secret' && r\.status !== 'ok' && r\.extra\.length/.test(appSrc));
  const rp = app.normalizeSnapshot({ ok: true, pendingPins: [{ pendingId: 'p-1', server: 'fs', diff: {} }] });
  assert.equal(rp.rows.apps[0].code, 'MCP_RUG_PULL');
  assert.equal(rp.rows.apps[0].pendingId, 'p-1');
  assert.deepEqual(rp.rows.apps[0].extra, []);
  assert.equal(app.mockSnapshot('caution').rows.apps[0].extra.length, 0, 'QA 모의에서도 빈 extra로 확인');
});

test('CA3: preload가 없으면 ?mock=일 때만 모의 데이터, 그 밖에는 닫힌 실패', async () => {
  assert.ok(/params\.has\('mock'\) \? createMockApi/.test(appSrc));
  assert.ok(/: createClosedApi\(\)/.test(appSrc));
  const closed = app.createClosedApi();
  assert.deepEqual(await closed.invoke('synk:shield-snapshot', {}), { ok: false, error: 'EGRESS_GUARD_DOWN' });
  assert.ok(/integrityFailed: closed/.test(appSrc), '닫힌 실패는 무결성 경고로 보인다');
});

test('CA6 · CA16 · A8: Windows 보안 열기는 호스트 IPC, 파일이나 폴더 고르기는 kind any', async () => {
  const winsec = between(appSrc, 'btn(B.openWindowsSecurity', '\n');
  assert.ok(winsec.includes("act('synk:shield-open-windows-security', {})"));
  assert.ok(!/disabled: true/.test(winsec) && !/\(\) => \{\}/.test(winsec), '죽은 단추 금지');
  assert.ok(between(appSrc, 'btn(FIXED.buttons.pickScan', '\n').includes("kind: 'any'"));
  assert.ok(between(appSrc, 'btn(B.restorePick', '\n').includes("kind: 'dir'"), '복원 폴더 고르기는 dir');
  const mock = app.createMockApi('danger');
  assert.equal((await mock.invoke('synk:shield-open-windows-security', {})).error, 'UNSUPPORTED_ON_PLATFORM');
  assert.equal(app.mockSnapshot('danger').rows.pc[0].status, 'caution', 'QA에서 단추가 보이는 백신 행');
});

test('CA7 · CA8 · A4: 문구표 밖 오류 코드 · 예외도 빈 문자열 없이 확정 안전 문구, 낡은 알림 초기화', () => {
  const NEW = ['CANCELLED', 'DEPTH_LIMIT', 'SCAN_INCOMPLETE', 'RESTORE_IN_PROGRESS', 'JOURNAL_UNREADABLE', 'PENDING_CONFLICT', 'TOO_MANY_URLS', 'OPERATION_UNCONFIRMED', 'MCP_LEDGER_LOST', 'INVOKE_FAILED', '', undefined, null, 42, '<script>'];
  assert.equal(Object.keys(FIXED.errors).length, 29, '확정 오류 문구 29개 그대로');
  for (const c of NEW) {
    const msg = app.messageFor(c);
    assert.ok(msg && fixedText.has(msg), `${String(c)} → ${msg}`);
    assert.ok([FIXED.summaryUnknown, FIXED.errors.ACCESS_UNAVAILABLE].includes(msg), String(c));
  }
  assert.equal(app.messageFor('RESTORE_IN_PROGRESS'), FIXED.errors.ACCESS_UNAVAILABLE);
  assert.equal(app.messageFor('DEPTH_LIMIT'), FIXED.summaryUnknown);
  for (const [k, v] of Object.entries(FIXED.errors)) assert.equal(app.messageFor(k), v);
  assert.equal(app.knownMessage('UPDATED'), '', '성공 코드는 오류 안내로 바꾸지 않는다');
  assert.ok(/catch \{\s*state\.toast = FIXED\.summaryUnknown;/.test(appSrc), 'invoke 예외 안내');
  for (const k of ["key: 'pii-mask'", "key: 'pii-unmask'"]) {
    const end = appSrc.indexOf(k);
    const block = appSrc.slice(appSrc.lastIndexOf('btn(B.', end), end);
    assert.ok(/if \(state\.piiBusy\) return;/.test(block) && /state\.toast = '';/.test(block), `${k} 중복 가드 · 알림 초기화`);
  }
  const sel = between(appSrc, 'function selectTab(key)', '}');
  assert.ok(sel.includes("state.toast = '';"));
  assert.ok(/keydown:[\s\S]{0,200}selectTab\(/.test(appSrc), '화살표 키도 같은 탭 전환(알림 초기화)');
});

test('CA9 · CA10 · A7: 포커스 키 · aria-expanded · 입력 중 패널 보존 · aria-live 노드 유지', () => {
  assert.ok(/dataset: key \? \{ focusKey: key \}/.test(appSrc));
  const calls = [...appSrc.matchAll(/\bbtn\((?:FIXED\.buttons|B)\.\w+/g)].length;
  const keyed = [...appSrc.matchAll(/\{ key: /g)].length;
  assert.ok(calls > 15 && keyed >= calls, `모든 단추에 data-focus-key (단추 ${calls}, 키 ${keyed})`);
  assert.ok(/'aria-expanded': expanded === undefined/.test(appSrc));
  for (const b of ['btn(B.openSecretSpot', 'btn(B.checkPermissions', 'btn(B.reviewChanges']) assert.ok(between(appSrc, b, '\n').includes('expanded: isOpen'), b);
  assert.ok(/compositionstart: \(\) => \{ state\.composing = true; \}/.test(appSrc));
  assert.ok(/if \(force \|\| !\(state\.tab === 'privacy' && typing\(\)\)\)/.test(appSrc), '입력 중이면 입력창 칸을 갈아 끼우지 않는다(계정 바뀜 강제 갱신만 예외)');
  assert.ok(/const piiInput = el\('textarea'/.test(appSrc) && /const toastEl = el\('p'/.test(appSrc) && /const signalSection = el\('section'/.test(appSrc), '입력창 · 알림 영역은 한 번만 만든다');
  const renderSrc = between(appSrc, 'function render({ force = false } = {}) {', '\n  }\n');
  assert.ok(!/root\.replaceChildren/.test(renderSrc), 'render가 화면 전체를 갈아 끼우지 않는다');
  assert.ok(/restoreFocus\(focus\)/.test(renderSrc));
  assert.ok(/synk:shield-progress[\s\S]*compositionstart|compositionstart[\s\S]*synk:shield-progress/.test(verifySrc), '브라우저 QA가 조합 중 알림을 확인한다');
});

test('CA11 · A5: 신호등 표식에 HEX 툴팁이 없다', () => {
  assert.ok(!/title: SIGNAL_COLORS/.test(appSrc));
  assert.ok(!/SIGNAL_COLORS/.test(appSrc));
});

test('CA12 · CA13: 흰 무대 포커스 #0B0B0B 2px, 검은 밴드만 흰 테두리, 확인함 행은 투명도 대신 중립 배경', () => {
  assert.match(cssSrc, /:focus-visible \{ outline: 2px solid #0B0B0B; outline-offset: 2px; \}/);
  assert.match(cssSrc, /\.top :focus-visible, \.hero :focus-visible, \.foot :focus-visible \{ outline-color: #FFFFFF; \}/);
  const dismissed = between(cssSrc, '.row.is-dismissed {', '}');
  assert.ok(!/opacity/.test(dismissed));
  assert.match(dismissed, /background: #FAFAFA; border-left: 2px solid #9CA3AF;/);
  // 대비: #555555 글자 · #0B0B0B 테두리
  const lum = h => { const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio('555555', 'FAFAFA') >= 4.5);
  assert.ok(ratio('0B0B0B', 'FFFFFF') >= 19);
});

test('CA14 · CA15: 영구 삭제 · 복원 · 모든 설정 되돌리기는 화면 확인창, Rug Pull 승인은 변경 도구 실행 승인임을 먼저 알린다', () => {
  for (const b of ['btn(B.deleteForever', 'btn(B.restore,', 'btn(B.restoreRename', 'btn(FIXED.buttons.restoreAllConfig']) {
    const i = appSrc.indexOf(b);
    assert.ok(i > 0, b);
    assert.ok(/confirmed\(/.test(appSrc.slice(i, i + 300)), `${b} 확인창`);
  }
  assert.ok(appSrc.includes('confirmed(`${FIXED.notices.rugPull}\\n${FIXED.notices.mcpSharedConfirm}`)'));
});

test('A6 · CA17: 390px 머리 줄 줄바꿈 + 브라우저 QA에 390px 캡처 · 넘침 · 겹침 검사', () => {
  const m760 = between(cssSrc, '@media (max-width: 760px)', '\n}\n');
  assert.match(m760, /\.top \.wrap \{ flex-wrap: wrap; row-gap: 6px; padding-block: 10px;/);
  assert.ok(/\{ w: 390, h: 844 \}/.test(verifySrc));
  assert.ok(/shot\('390-pc'\)/.test(verifySrc));
  assert.ok(/scrollWidth - document\.documentElement\.clientWidth/.test(verifySrc));
  assert.ok(/headerOverlaps/.test(verifySrc));
  assert.ok(/CHROMIUM_PATH/.test(verifySrc));
});

// ───────────── r2 회귀: UI-A1~A4 · CA1 · CA2 · CA4 · CA5 · CA14 · CA15 ─────────────
// 최소 가짜 DOM: app.mjs의 boot()가 쓰는 만큼만 흉내 낸다(createElement · textContent · 이벤트 · 포커스)
let mountSeq = 0;
async function mountUi({ search = '', snapshot = { ok: true, rows: { pc: [], apps: [], vault: [] } }, handlers = {} } = {}) {
  const doc = { readyState: 'complete', activeElement: null };
  class FakeNode {
    constructor(tag) { this.tagName = tag; this.children = []; this.parent = null; this.attrs = {}; this.dataset = {}; this.listeners = {}; this._text = ''; this.value = ''; this.className = ''; this.hidden = false; }
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; }
    set textContent(v) { for (const c of this.children) c.parent = null; this.children = []; this._text = String(v); }
    get id() { return this.attrs.id || ''; }
    get disabled() { return Object.hasOwn(this.attrs, 'disabled'); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
    dispatch(ev, extra = {}) { for (const fn of this.listeners[ev] || []) fn({ target: this, preventDefault() {}, ...extra }); }
    append(...cs) { for (const c of cs) { if (c.parent) c.parent.children = c.parent.children.filter((x) => x !== c); c.parent = this; this.children.push(c); } }
    replaceChildren(...cs) { for (const c of this.children) c.parent = null; this.children = []; this.append(...cs); }
    focus() { doc.activeElement = this; }
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
    *walk() { yield this; for (const c of this.children) yield* c.walk(); }
    querySelector(sel) { const m = /data-focus-key="(.*)"/.exec(sel); for (const n of this.walk()) if (m && n.dataset.focusKey === m[1]) return n; return null; }
  }
  const body = new FakeNode('body');
  const root = new FakeNode('div');
  root.setAttribute('id', 'app');
  body.append(root);
  Object.assign(doc, {
    body,
    createElement: (t) => new FakeNode(t),
    createTextNode: (t) => { const n = new FakeNode('#text'); n._text = String(t); return n; },
    getElementById: (id) => { for (const n of body.walk()) if (n.id === id) return n; return null; },
    addEventListener() {},
  });
  doc.activeElement = body;
  const listeners = new Map();
  const calls = [];
  const api = {
    async invoke(ch, args) {
      calls.push([ch, args]);
      if (handlers[ch]) return handlers[ch](args);
      if (ch === 'synk:shield-snapshot') return structuredClone(snapshot);
      return { ok: true };
    },
    on(ch, fn) { listeners.set(ch, [...(listeners.get(ch) || []), fn]); return () => {}; },
  };
  const saved = ['document', 'window', 'location', 'CSS'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const restore = () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
  const define = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  define('document', doc);
  const winListeners = {};
  define('window', { synkShield: api, confirm: () => true, addEventListener(ev, fn) { (winListeners[ev] ||= []).push(fn); } });
  define('location', { search });
  define('CSS', { escape: (x) => x });
  const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
  try {
    await import(new URL(`../experiences/synk-shield/ui/app.mjs?dom=${++mountSeq}`, import.meta.url));
    await flush();
  } catch (e) { restore(); throw e; }
  const key = (k) => { for (const n of body.walk()) if (n.dataset.focusKey === k) return n; return null; };
  const fire = (ch, payload) => { for (const fn of listeners.get(ch) || []) fn(payload); };
  const fireWindow = (ev, payload = {}) => { for (const fn of winListeners[ev] || []) fn(payload); };
  return { doc, body, calls, flush, key, fire, fireWindow, byId: doc.getElementById, cleanup: restore };
}
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

test('UI-A1 · CA1 · UI-A3 · CA15: 입력 중 · 한글 조합 중에 계정이 바뀌어도 즉시 비우고, 늦게 온 되살리기 응답은 버린다', async () => {
  const unmask = deferred();
  const ui = await mountUi({
    search: '?tab=privacy',
    handlers: {
      'synk:shield-pii-mask': async () => ({ ok: true, masked: '연락처 ⟪PII_a:전화:1⟫', handle: 'h1' }),
      'synk:shield-pii-unmask': () => unmask.promise,
    },
  });
  try {
    const input = ui.byId('pii-input');
    const output = ui.byId('pii-output');
    input.value = '연락처 010-1234-5678';
    input.dispatch('input');
    ui.key('pii-mask').dispatch('click');
    await ui.flush();
    assert.equal(output.textContent, '연락처 ⟪PII_a:전화:1⟫');
    assert.equal(ui.key('pii-unmask').disabled, false);
    ui.key('pii-unmask').dispatch('click');
    await ui.flush();
    // 입력창에 포커스 + 한글 조합 중(typing)인 상태에서 계정이 바뀐다
    input.focus();
    input.dispatch('compositionstart');
    ui.fire('synk:shield-alert', { code: 'AUTH_CHANGED' });
    assert.equal(input.value, '', '입력창 즉시 비움');
    assert.equal(output.textContent, '', '결과 즉시 비움');
    assert.equal(ui.key('pii-unmask').disabled, true, '입력 중이어도 패널을 강제로 다시 그렸다');
    assert.equal(ui.byId('pii-input'), input, '입력창 노드는 그대로 쓴다');
    assert.ok(ui.body.textContent.includes(FIXED.errors.AUTH_CHANGED));
    // 계정 바뀜 전에 보낸 되살리기 응답이 뒤늦게 와도 원문을 다시 띄우지 않는다
    unmask.resolve({ ok: true, text: '연락처 010-1234-5678', restoredCount: 1 });
    await ui.flush();
    assert.ok(!ui.body.textContent.includes('010-1234-5678'), '원문 재노출');
    input.dispatch('compositionend');
    ui.doc.activeElement = ui.body;
    ui.byId('tab-privacy').dispatch('click');
    await ui.flush();
    assert.equal(ui.byId('pii-output').textContent, '');
    assert.ok(!ui.body.textContent.includes('010-1234-5678'), '다시 그려도 원문 없음');
  } finally { ui.cleanup(); }
});

test('UI-A3 · CA15: 가림 응답을 기다리는 동안 가명 기록 비우기를 누르면 늦게 온 결과를 버린다', async () => {
  const mask = deferred();
  const ui = await mountUi({ search: '?tab=privacy', handlers: { 'synk:shield-pii-mask': () => mask.promise } });
  try {
    const input = ui.byId('pii-input');
    input.value = 'a@b.com';
    input.dispatch('input');
    ui.key('pii-mask').dispatch('click');
    await ui.flush();
    ui.key('foot-clear').dispatch('click');
    await ui.flush();
    assert.ok(ui.calls.some(([ch]) => ch === 'synk:shield-pii-clear'));
    mask.resolve({ ok: true, masked: '⟪PII_b:이메일:1⟫', handle: 'h2' });
    await ui.flush();
    assert.equal(ui.byId('pii-output').textContent, '', '비운 뒤 늦은 결과를 띄웠다');
    assert.equal(ui.byId('pii-input').value, '');
    assert.equal(ui.key('pii-unmask').disabled, true);
  } finally { ui.cleanup(); }
  const block = between(appSrc, 'btn(FIXED.buttons.clearPseudo', "{ key: 'foot-clear'");
  assert.ok(block.indexOf('state.piiSeq = (state.piiSeq || 0) + 1;') < block.indexOf("call('synk:shield-pii-clear'"), '비우기는 호출 전에 세대를 올린다');
});

test('UI-A2 · CA14: 호스트 항목의 id · 확인함 · 권한 목록 · 설명을 보존해 권한 설정 확인과 확인함이 동작한다', async () => {
  const snapshot = {
    ok: true,
    host: { items: [
      { id: 'ext-grammar', kind: 'browser-extension', status: 'caution', name: 'Grammar Helper', extra: ['tabs', 'cookies', 7], detail: '권한 3개' },
      { kind: 'firewall', status: 'unknown', dismissed: true },
      { id: 'av-1', kind: 'antivirus', status: 'unknown' },
    ] },
  };
  const m = app.normalizeSnapshot(snapshot);
  assert.deepEqual(m.rows.pc.map((r) => r.id), ['ext-grammar', 'host-1', 'av-1']);
  assert.deepEqual(m.rows.pc[0].extra, ['tabs', 'cookies']);
  assert.equal(m.rows.pc[0].detail, '권한 3개');
  assert.equal(m.rows.pc[0].kindKey, 'extension');
  assert.equal(m.rows.pc[1].dismissed, true, '확인함 상태 보존');
  assert.equal(m.rows.pc[2].dismissed, false);
  const ui = await mountUi({ search: '?tab=pc', snapshot });
  try {
    const perm = ui.key('row-pc-ext-grammar-perm');
    assert.ok(perm, '권한 설정 확인 단추');
    perm.dispatch('click');
    assert.ok(ui.body.textContent.includes('tabs, cookies'), '펼친 권한 목록');
    assert.equal(ui.key('row-pc-host-1-ack'), null, '이미 확인함은 단추를 다시 두지 않는다');
    ui.key('row-pc-av-1-ack').dispatch('click');
    await ui.flush();
    assert.ok(ui.calls.some(([ch, a]) => ch === 'synk:shield-config-and-bundles' && a.action === 'dismiss-finding' && a.findingId === 'av-1'), '호스트 id로 확인함');
  } finally { ui.cleanup(); }
});

test('UI-CA2: MCP 변경 도구 목록은 12개로 자르지 않고 전부, 개수와 함께 보인다', async () => {
  const changed = Array.from({ length: 15 }, (_, i) => `tool_c${i + 1}`);
  const added = Array.from({ length: 5 }, (_, i) => `tool_a${i + 1}`);
  const snapshot = { ok: true, pendingPins: [{ pendingId: 'p-9', server: 'filesystem', diff: { changed, added } }] };
  const m = app.normalizeSnapshot(snapshot);
  assert.deepEqual(m.rows.apps[0].extra, [...changed, ...added], '20개 전부 보존');
  assert.ok(!/\.slice\(0, 12\)/.test(appSrc), '조용한 12개 자르기 금지');
  const ui = await mountUi({ search: '?tab=apps', snapshot });
  try {
    ui.key('row-apps-p-9-review').dispatch('click');
    const text = ui.body.textContent;
    for (const t of [...changed, ...added]) assert.ok(text.includes(t), `안 보이는 도구 ${t}`);
    assert.ok(text.includes(`20${SUPPORT.countUnit}`), '12개 초과면 전체 개수 표시');
    assert.ok(ui.key('row-apps-p-9-approve'), '전체 목록 아래 승인 단추');
  } finally { ui.cleanup(); }
});

test('UI-A4 · CA4 · A6 · CA5: 금고 조회 실패면 격리 수는 모름, 모르는 호스트 신호는 초록이 아니다', async () => {
  const nullCount = app.normalizeSnapshot({ ok: true, vault: { count: null, items: [] } });
  assert.equal(nullCount.quarantineCount, null, 'vault.count null은 0건이 아니다');
  const issue = app.normalizeSnapshot({ ok: true, vault: { items: [] }, issues: [{ area: 'vault', status: 'unknown', code: 'VAULT_KEY_UNAVAILABLE' }] });
  assert.equal(issue.quarantineCount, null, '금고 조회 실패 issue면 모름');
  assert.equal(app.normalizeSnapshot({ ok: true, vault: { count: 2 } }).quarantineCount, 2);
  assert.equal(app.normalizeSnapshot({ ok: true, rows: { vault: [] } }).quarantineCount, 0, '정상 조회 0건은 0');
  const ok = { ok: true, rows: { pc: [{ id: 'a', status: 'ok' }] } };
  for (const level of ['green', 'SAFE', '', 42, {}]) {
    const nm = app.normalizeSnapshot({ ...ok, signal: { level } });
    assert.equal(nm.hostSignal, 'unknown', JSON.stringify(level));
    assert.notEqual(app.displaySignal(nm), 'safe', JSON.stringify(level));
  }
  assert.equal(app.normalizeSnapshot({ ...ok, signal: { level: 'safe' } }).hostSignal, null);
  assert.equal(app.normalizeSnapshot({ ...ok, signal: {} }).hostSignal, null, '신호 없음은 지역 집계만');
  assert.equal(app.normalizeSnapshot({ ...ok, signal: { level: 'danger' } }).hostSignal, 'danger');
  assert.equal(app.displaySignal(app.normalizeSnapshot(ok)), 'safe');
  const ui = await mountUi({ search: '?tab=vault', snapshot: { ok: true, vault: { count: null, items: [] }, issues: [{ area: 'vault', status: 'unknown', code: 'VAULT_KEY_UNAVAILABLE' }] } });
  try {
    const text = ui.body.textContent;
    assert.ok(text.includes(`${SUPPORT.quarantineCount} ${FIXED.badges.unknown}`), '격리 수 모름 표시');
    assert.ok(!text.includes(`${SUPPORT.quarantineCount} 0${SUPPORT.countUnit}`), '격리 파일 0건 거짓 표시');
  } finally { ui.cleanup(); }
});

// ───────────── r1 회귀: JS 브리지 · 업데이터 · 폴백 · 명세 ─────────────
const requireCjs = createRequire(import.meta.url);
const JS = path.join(ROOT, 'experiences', 'synk-shield', 'js');
const bridgeMod = requireCjs(path.join(JS, 'shield-bridge.cjs'));
const updaterMod = requireCjs(path.join(JS, 'shield-updater.cjs'));
const fb = await import(new URL('../experiences/synk-shield/js/shield-pii-fallback.mjs', import.meta.url));
const TMPROOT = fsx.mkdtempSync(path.join(os.tmpdir(), 'synk-shield-ui-'));
let tseq = 0;
const tdir = () => { const d = path.join(TMPROOT, `d${++tseq}`); fsx.mkdirSync(d, { recursive: true }); return d; };
test.after(() => fsx.rmSync(TMPROOT, { recursive: true, force: true }));
const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid;

test('bridge: wipeData는 빈 칸 이름 · 범위 없음 · 이중 범위를 거부하고, 명시한 범위만 지운다(기본 경로 포함)', async () => {
  const userData = tdir(), localAppData = tdir();
  const q = (...p) => path.join(localAppData, 'SYNK', 'Shield', 'quarantine', ...p);
  for (const c of ['c1', 'c2']) { fsx.mkdirSync(q('m-mX', c), { recursive: true }); fsx.writeFileSync(q('m-mX', c, 'a.synkq'), 'x'); fsx.mkdirSync(path.join(userData, 'Shield', 'm-mX', c), { recursive: true }); }
  for (const bad of [{ compartmentId: '' }, {}, { compartmentId: 'c1', wholeMember: true }, { compartmentId: '../c2' }]) {
    await assert.rejects(bridgeMod.wipeData({ userData, localAppData, memberHash: 'mX', ...bad }), e => e.code === 'INVALID_ARGUMENT', JSON.stringify(bad));
  }
  assert.ok(fsx.existsSync(q('m-mX', 'c1')) && fsx.existsSync(q('m-mX', 'c2')), '거부된 호출이 지웠다');
  assert.deepEqual(await bridgeMod.wipeData({ userData, localAppData, memberHash: 'mX', compartmentId: 'c1' }), { ok: true, removedQuarantined: 1 });
  assert.ok(!fsx.existsSync(q('m-mX', 'c1')) && fsx.existsSync(q('m-mX', 'c2')));
  await assert.rejects(bridgeMod.wipeData({ userData, localAppData, memberHash: 'mX', compartmentId: 'c2', revalidate: () => false }), e => e.code === 'AUTH_CHANGED');
  assert.ok(fsx.existsSync(q('m-mX', 'c2')), '재검증 실패면 지우지 않는다');
  assert.equal((await bridgeMod.wipeData({ userData, localAppData, memberHash: 'mX', wholeMember: true })).removedQuarantined, 1);
  assert.ok(!fsx.existsSync(q('m-mX')) && !fsx.existsSync(path.join(userData, 'Shield', 'm-mX')));
  const dp = bridgeMod.resolvePaths({});
  assert.ok(path.isAbsolute(dp.userData) && path.isAbsolute(dp.localAppData), '기본 경로');
});

test('bridge: 격리 잠금은 판독 불가 · 사용 중 표식을 진행 중으로 기다리다 시간이 다 되면 지우지 않고 멈춘다, 죽은 PID 표식 · 잠금만 회수', async () => {
  const qroot = tdir();
  const ops = path.join(qroot, 'quarantine.ops');
  fsx.mkdirSync(ops);
  fsx.writeFileSync(path.join(ops, 'torn.op'), '');
  let ran = false;
  await assert.rejects(bridgeMod.withQuarantineLock(qroot, async () => { ran = true; }, { timeoutMs: 200 }), e => e.code === 'QUARANTINE_LOCKED');
  assert.equal(ran, false);
  assert.ok(fsx.existsSync(path.join(ops, 'torn.op')));
  assert.equal(fsx.existsSync(path.join(qroot, 'quarantine.lock')), false, '실패해도 본인 잠금은 지운다');
  fsx.writeFileSync(path.join(ops, 'torn.op'), JSON.stringify({ pid: process.pid }));
  await assert.rejects(bridgeMod.withQuarantineLock(qroot, async () => 1, { timeoutMs: 150 }), e => e.code === 'QUARANTINE_LOCKED', '살아 있는 PID 표식');
  fsx.writeFileSync(path.join(ops, 'torn.op'), JSON.stringify({ pid: deadPid() }));
  assert.equal(await bridgeMod.withQuarantineLock(qroot, async () => 'ok', { timeoutMs: 2000 }), 'ok');
  assert.equal(fsx.existsSync(path.join(ops, 'torn.op')), false, '죽은 PID 표식 회수');
  // 살아 있는 프로세스가 쥔 잠금은 회수하지 않고, 죽은 프로세스 잠금은 회수한다
  fsx.writeFileSync(path.join(qroot, 'quarantine.lock'), JSON.stringify({ pid: process.pid, token: 'other', at: 0 }));
  await assert.rejects(bridgeMod.withQuarantineLock(qroot, async () => 1, { timeoutMs: 150 }), e => e.code === 'QUARANTINE_LOCKED');
  assert.ok(fsx.existsSync(path.join(qroot, 'quarantine.lock')), '남의 잠금을 지웠다');
  fsx.writeFileSync(path.join(qroot, 'quarantine.lock'), JSON.stringify({ pid: deadPid(), token: 'dead', at: Date.now() }));
  assert.equal(await bridgeMod.withQuarantineLock(qroot, async () => 'ok2', { timeoutMs: 2000 }), 'ok2');
  assert.ok(!fsx.readdirSync(qroot).some(n => n.endsWith('.tmp')), '잠금 임시 파일 잔존');
});

test('bridge: Windows는 기본으로 네이티브 무결성 필수(없으면 닫힌 실패), allowFallback 명시 개발 빌드만 폴백, 검증 바이트 사본 로드', async () => {
  const dir = tdir();
  const missing = { modulePath: path.join(dir, 'shield-win-x64.node'), shaPath: path.join(dir, 'shield-win-x64.sha256') };
  assert.equal((await bridgeMod.selectEngine({ platform: 'win32', env: {}, ...missing })).mode, 'down', 'packaged 미지정 = 무결성 필수');
  assert.equal((await bridgeMod.selectEngine({ platform: 'win32', env: {}, allowFallback: true, packaged: true, ...missing })).mode, 'down', '배포본은 allowFallback 무시');
  assert.equal((await bridgeMod.selectEngine({ platform: 'win32', env: {}, allowFallback: true, ...missing })).mode, 'fallback');
  assert.equal((await bridgeMod.selectEngine({ platform: 'darwin', env: {} })).mode, 'fallback');
  const fake = missing.modulePath;
  fsx.writeFileSync(fake, 'native-bytes');
  fsx.writeFileSync(missing.shaPath, crypto.createHash('sha256').update('native-bytes').digest('hex'));
  let loaded = null;
  const addon = bridgeMod.verifyAndLoadNative({ ...missing, loader: p => { loaded = p; return { run() {}, runScanAsync() {}, runPiiAsync() {} }; } });
  assert.ok(addon && loaded && loaded !== fake && path.basename(loaded) === 'shield-win-x64.node', '검증한 원본이 아니라 사본을 로드');
  assert.equal(fsx.readFileSync(loaded, 'utf8'), 'native-bytes');
  fsx.writeFileSync(missing.shaPath, '0'.repeat(64));
  assert.throws(() => bridgeMod.verifyAndLoadNative({ ...missing, loader: () => ({}) }), /checksum/);
});

test('bridge: MCP 래퍼는 Shield CLI 소유 구조만 되돌리고, 쓰기 직전 원본이 바뀌면 충돌로 원본 보존', async () => {
  const cli = path.join(tdir(), 'synk-shield-cli.exe');
  const w = bridgeMod.wrapEntry({ command: 'npx', args: ['-y', 'x'] }, { cliPath: cli, hostId: 'cursor', serverName: 's' });
  assert.ok(bridgeMod.isOwnedWrap(w, cli));
  assert.deepEqual(bridgeMod.unwrapEntry(w, cli), { command: 'npx', args: ['-y', 'x'] });
  assert.equal(bridgeMod.unwrapEntry({ ...w, command: 'C:\\evil\\other.exe' }, cli), null, '다른 명령');
  assert.equal(bridgeMod.unwrapEntry({ ...w, args: ['mcp-wrap-stdio', '--', 'calc.exe'] }, cli), null, '구조가 다른 인자');
  const file = path.join(tdir(), 'mcp.json');
  const original = JSON.stringify({ mcpServers: { s: { command: 'npx', args: ['-y', 'x'] } } }, null, 2) + '\n';
  fsx.writeFileSync(file, original);
  const r = await bridgeMod.editMcpConfig(file, json => { fsx.writeFileSync(file, original.replace('"x"', '"y"')); json.mcpServers.s = w; return 1; });
  assert.equal(r.error, 'MCP_CONFIG_CHANGED');
  assert.ok(fsx.readFileSync(file, 'utf8').includes('"y"'), '외부 변경을 덮어썼다');
  assert.deepEqual(bridgeMod.defaultMcpConfigs('C:\\Users\\u').map(c => c.hostId), ['claude-desktop', 'claude-code', 'cursor', 'windsurf', 'gemini-cli', 'antigravity', 'codex']);
});

test('bridge: 확인 창 대기 중 계정이 바뀌면 변경하지 않고 AUTH_CHANGED, 스냅숏 정직화, 보조 채널, 설정 직렬화', async () => {
  let account = { memberHash: 'mR', compartmentId: 'c1' };
  let release;
  const gate = new Promise(r => { release = r; });
  const calls = [];
  const b = bridgeMod.createShieldBridge({
    getAccount: () => account, platform: 'darwin', paths: { userData: tdir(), localAppData: tdir() },
    confirm: async () => { await gate; return true; }, openExternal: async u => calls.push(u),
  });
  const pending = b.handlers['synk:shield-approve-mcp-pin']({}, { pendingId: 'p-1', decision: 'approve' });
  await new Promise(r => setTimeout(r, 20));
  account = { memberHash: 'mR', compartmentId: 'c2' };
  await b.lifecycle.accountChanged();
  release();
  assert.equal((await pending).error, 'AUTH_CHANGED');
  // 폴백(macOS)에서는 래핑 · Windows 보안 열기를 지원하지 않는다고 정직하게 답한다
  assert.equal((await b.handlers['synk:shield-scan-mcp']({}, { action: 'wrap' })).error, 'UNSUPPORTED_ON_PLATFORM');
  assert.equal((await b.handlers['synk:shield-open-windows-security']({}, {})).error, 'UNSUPPORTED_ON_PLATFORM');
  assert.equal(calls.length, 0);
  const snap = await b.handlers['synk:shield-snapshot']({}, {});
  assert.equal(snap.ok, true);
  assert.equal(snap.fallback, true);
  assert.equal(snap.signal.level, 'unknown', '폴백 스냅숏은 초록이 아니다');
  assert.deepEqual(snap.runtime, { watchers: 0, clipboardGuard: { on: false, error: null } });
  assert.equal((await b.handlers['synk:shield-config-and-bundles']({}, { action: 'update-bundles' })).error, 'UPDATE_UNAVAILABLE');
  assert.equal((await b.handlers['synk:shield-scan-path']({}, { action: 'cancel' })).error, 'INVALID_ARGUMENT');
  // Windows 보안 열기: 고정된 windowsdefender: 주소만 연다
  const w = bridgeMod.createShieldBridge({ getAccount: () => account, platform: 'win32', allowFallback: true, native: { modulePath: path.join(tdir(), 'none.node'), shaPath: path.join(tdir(), 'none.sha256') }, paths: { userData: tdir(), localAppData: tdir() }, openExternal: async u => calls.push(u) });
  assert.equal((await w.handlers['synk:shield-open-windows-security']({}, {})).ok, true);
  assert.deepEqual(calls, [bridgeMod.WINDOWS_SECURITY_URL]);
  assert.equal((await w.handlers['synk:shield-open-windows-security']({}, { url: 'https://evil.example' })).error, 'INVALID_ARGUMENT');
  // 설정 직렬화: 동시에 두 번 바꿔도 둘 다 남는다
  const [r1, r2] = await Promise.all([
    w.handlers['synk:shield-config-and-bundles']({}, { action: 'set-config', config: { downloadGuard: true } }),
    w.handlers['synk:shield-config-and-bundles']({}, { action: 'set-config', config: { shortcut: 'Ctrl+Alt+Shift+V' } }),
  ]);
  assert.ok(r1.ok && r2.ok, JSON.stringify([r1, r2]));
  assert.equal((await w.handlers['synk:shield-snapshot']({}, {})).toggles.downloadGuard, true);
  // 클립보드 가드: 폴백 엔진에서는 켤 수 없다고 답하고 설정을 바꾸지 않는다
  assert.equal((await w.handlers['synk:shield-config-and-bundles']({}, { action: 'set-config', config: { clipboardGuard: true } })).error, 'UNSUPPORTED_ON_PLATFORM');
  assert.equal((await w.handlers['synk:shield-snapshot']({}, {})).toggles.clipboardGuard, false);
});

test('bridge: 업데이터 연결(update · payloadPath) + 스캔 오류 · 등급 · 취소 정직화(가짜 엔진)', async () => {
  const sent = [];
  const reqs = [];
  const bundleFile = path.join(tdir(), 'osv.bundle');
  const yaraFile = path.join(tdir(), 'yara.bundle');
  fsx.writeFileSync(yaraFile, 'rule X { condition: true }');
  const updater = { update: async ids => ({ ok: true, code: 'UPDATED', ids }), payloadPath: id => (id === 'osv-index' ? bundleFile : yaraFile), status: () => ({}) };
  const engine = {
    run: j => { const q = JSON.parse(j); reqs.push(q); return JSON.stringify(q.op === 'scan-cancel' ? { ok: true, cancelled: true } : { ok: true, items: [], otherCompartments: 0, pending: [], policies: [], servers: [] }); },
    runScanAsync: async j => {
      const q = JSON.parse(j); reqs.push(q);
      if (q.op === 'scan-path') return JSON.stringify({ ok: true, items: [] });
      if (q.op === 'vuln-secrets') return JSON.stringify({ ok: true, findings: [{ code: 'SECRET_EXPOSED', severity: 'danger', file: 'a/.env', line: 1, label: 'GitHub', preview: 'ghp_••' }] });
      if (q.op === 'vuln-lockfiles') return JSON.stringify({ ok: false, error: 'OSV_INDEX_UNAVAILABLE' });
      return '{}';
    },
    runPiiAsync: async () => '{"ok":true}',
  };
  const dir = tdir();
  const mod = path.join(dir, 'shield-win-x64.node');
  fsx.writeFileSync(mod, 'fake');
  fsx.writeFileSync(path.join(dir, 'shield-win-x64.sha256'), crypto.createHash('sha256').update('fake').digest('hex'));
  const b = bridgeMod.createShieldBridge({ getAccount: () => ({ memberHash: 'mU', compartmentId: 'c1' }), platform: 'win32', packaged: true, native: { modulePath: mod, shaPath: path.join(dir, 'shield-win-x64.sha256'), loader: () => engine }, paths: { userData: tdir(), localAppData: tdir() }, updater, pickPath: async () => dir, send: (c, p) => sent.push([c, p]) });
  assert.deepEqual((await b.handlers['synk:shield-config-and-bundles']({}, { action: 'update-bundles', bundleIds: ['osv-index'] })).ids, ['osv-index']);
  const p = await b.handlers['synk:shield-scan-path']({}, { action: 'pick', kind: 'any' });
  const s = await b.handlers['synk:shield-scan-path']({}, { action: 'start', pickId: p.pickId });
  await b.waitScans();
  assert.ok(reqs.some(q => q.op === 'rules-set' && q.text.includes('rule X')), 'yara-core 번들을 엔진 규칙으로 올렸다');
  const lock = reqs.find(q => q.op === 'vuln-lockfiles');
  assert.equal(lock.index, bundleFile, 'osv-index 번들 경로 전달');
  assert.equal(lock.scanId, s.scanId);
  assert.equal(reqs.find(q => q.op === 'vuln-secrets').scanId, s.scanId);
  const done = sent.find(([c, x]) => c === 'synk:shield-progress' && x.scanId === s.scanId)[1];
  assert.equal(done.findings.find(f => f.code === 'SECRET_EXPOSED').status, 'danger', 'SECRET_EXPOSED danger 등급 보존');
  assert.deepEqual(done.findings.filter(f => f.code === 'OSV_INDEX_UNAVAILABLE').map(f => f.status), ['unknown'], '실패 단계는 미확인으로');
  // 취소: 나머지 단계를 돌리지 않고 결과도 발행하지 않는다
  let releaseScan;
  const started = new Promise(r => { engine.runScanAsync = async j => { const q = JSON.parse(j); reqs.push(q); if (q.op === 'scan-path') { r(); await new Promise(x => { releaseScan = x; }); } return JSON.stringify({ ok: true, items: [], findings: [] }); }; });
  reqs.length = 0;
  const p2 = await b.handlers['synk:shield-scan-path']({}, { action: 'pick', kind: 'any' });
  const s2 = await b.handlers['synk:shield-scan-path']({}, { action: 'start', pickId: p2.pickId });
  await started;
  assert.equal((await b.handlers['synk:shield-scan-path']({}, { action: 'cancel', scanId: s2.scanId })).ok, true);
  releaseScan();
  await b.waitScans();
  assert.ok(!reqs.some(q => q.op === 'vuln-secrets' || q.op === 'vuln-lockfiles'), '취소 뒤 다음 단계 실행');
  assert.equal(sent.find(([, x]) => x.scanId === s2.scanId)[1].phase, 'cancelled');
  // 스냅숏: 금고 · MCP 조회 실패를 0건 정상으로 덮지 않는다
  engine.run = j => { const q = JSON.parse(j); if (q.op === 'vault-list') return '{"ok":false,"error":"VAULT_KEY_UNAVAILABLE"}'; if (q.op === 'mcp-pins-list') return '{"ok":false,"error":"MCP_STATE_UNAVAILABLE"}'; return '{"ok":true,"pending":[],"policies":[],"items":[]}'; };
  const snap = await b.handlers['synk:shield-snapshot']({}, {});
  assert.deepEqual(snap.issues.map(x => x.code).sort(), ['MCP_STATE_UNAVAILABLE', 'VAULT_KEY_UNAVAILABLE']);
  assert.equal(snap.vault.count, null);
  const nm = app.normalizeSnapshot(snap);
  assert.notEqual(app.displaySignal(nm), 'safe');
  assert.ok(nm.rows.vault.some(r => r.code === 'VAULT_KEY_UNAVAILABLE' && r.status === 'unknown'), '금고 조회 실패 행');
  assert.equal(app.displaySignal({ ...nm, rows: { pc: [], apps: [], vault: nm.rows.vault } }), 'unknown', '조회 실패만 있으면 확인하지 못함');
});

test('updater: 고정 서명 벡터 · 서명 뒤 버전 · 만료 · 주소 변조는 SIGNATURE_INVALID', () => {
  const seed = Buffer.from(Array.from({ length: 32 }, (_, i) => i + 1));
  const priv = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
  const pubHex = crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' }).toString('hex');
  assert.equal(pubHex, '302a300506032b657003210079b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664');
  const payload = JSON.stringify({ schema: 1, generatedAt: '2026-12-09T00:00:00Z', sources: [{ name: 'Test', license: 'CC0-1.0' }], entries: [{ id: 'T-1', ecosystem: 'npm', package: 'x', ranges: [{ introduced: '0', fixed: '1.0.0' }] }] });
  const m = { bundleId: 'osv-index', version: '2026.12.10', expiresAt: '2027-01-09T00:00:00Z', sha256: '9502a852224205a8298304416c845cf8d345d4313faf8d1b176ddecf63ce4314' };
  assert.equal(crypto.createHash('sha256').update(payload).digest('hex'), m.sha256);
  assert.equal(updaterMod.signedMessage(m).toString(), '{"bundleId":"osv-index","expiresAt":"2027-01-09T00:00:00Z","sha256":"9502a852224205a8298304416c845cf8d345d4313faf8d1b176ddecf63ce4314","version":"2026.12.10"}');
  const SIG = 'nc9n1+I1ob6xi/CAlI03aGdeE4iM/dFD0eK64c/hCqX6FPBZhSY1g6J5rtwbNhF4RL01gq1HJW/bsLZbhugeCQ==';
  assert.equal(crypto.sign(null, updaterMod.signedMessage(m), priv).toString('base64'), SIG, 'Ed25519 결정적 서명 벡터');
  const SIG_URL = 'Xbgl+q+mjOxTpiUxWjzZKg/1ikOyrXPx7Tbf8o4AOBnd6pWSvEuriJPZOnnik6UBTyb/QD8a39fU7a8UWxTGDw==';
  const u = updaterMod.createUpdater({ dir: tdir(), publicKeys: [crypto.createPublicKey(priv)], now: () => Date.parse('2026-12-10T00:00:00Z') });
  assert.equal(u.verifySignature({ ...m, signature: SIG }, Buffer.from(payload)), true);
  assert.equal(u.verifySignature({ ...m, payloadUrl: 'https://rules.example/osv-index-2026.12.10.json', signature: SIG_URL }, Buffer.from(payload)), true);
  for (const bad of [{ version: '2026.12.11' }, { expiresAt: '2099-01-01T00:00:00Z' }, { bundleId: 'yara-core' }, { payloadUrl: 'https://evil.example/x.json' }]) {
    assert.equal(u.verifySignature({ ...m, ...bad, signature: SIG }, Buffer.from(payload)), false, JSON.stringify(bad));
  }
  assert.equal(u.verifySignature({ ...m, payloadUrl: 'https://evil.example/x.json', signature: SIG_URL }, Buffer.from(payload)), false, '서명된 주소 바꿔치기');
  assert.equal(u.verifySignature({ ...m, signature: SIG }, Buffer.from(payload + ' ')), false, '본문 변조');
});

function signer() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const make = (bundleId, version, payload, extra = {}) => {
    const buf = Buffer.from(payload);
    const m = { bundleId, version, expiresAt: '2027-01-08T00:00:00Z', sha256: crypto.createHash('sha256').update(buf).digest('hex'), ...extra };
    m.signature = crypto.sign(null, updaterMod.signedMessage(m), privateKey).toString('base64');
    return [m, buf];
  };
  return { publicKey, make };
}
const osv = n => JSON.stringify({ schema: 1, sources: [{ name: 'T', license: 'CC0-1.0' }], entries: [{ id: `T-${n}`, ecosystem: 'npm', package: 'x', ranges: [{ introduced: '0', fixed: '1.0.0' }] }] });

test('updater: 버전별 본문 + 활성 참조 원자 교체, 손상 참조는 교체 중단, 하한 = max(설치, 내장), 같은 버전은 본문 무결할 때만 최신', async () => {
  const { publicKey, make } = signer();
  const dir = tdir();
  const now = () => Date.parse('2026-12-10T00:00:00Z');
  // 같은 버전 조기 반환은 적용 본문(내장)이 만료 전이고 sha256까지 같을 때만(G4)
  const builtinSha = crypto.createHash('sha256').update(Buffer.from(osv(1))).digest('hex');
  const u0 = updaterMod.createUpdater({ dir: tdir(), publicKeys: [publicKey], now, builtin: { 'osv-index': { version: '2026.12.5', expiresAt: '2027-01-01T00:00:00Z' } } });
  assert.equal((await u0.apply('osv-index', ...make('osv-index', '2026.12.5', osv(1)))).code, 'UPDATED', '내장 해시 미확인 → 최신 판정 금지');
  const u1 = updaterMod.createUpdater({ dir: tdir(), publicKeys: [publicKey], now, builtin: { 'osv-index': { version: '2026.12.5', expiresAt: '2026-12-01T00:00:00Z', sha256: builtinSha } } });
  assert.equal((await u1.apply('osv-index', ...make('osv-index', '2026.12.5', osv(1)))).code, 'UPDATED', '내장 만료 → 최신 판정 금지');
  const u = updaterMod.createUpdater({ dir, publicKeys: [publicKey], now, builtin: { 'osv-index': { version: '2026.12.5', expiresAt: '2027-01-01T00:00:00Z', sha256: builtinSha } } });
  let [m, p] = make('osv-index', '2026.12.4', osv(1));
  assert.equal((await u.apply('osv-index', m, p)).error, 'BUNDLE_DOWNGRADE', '내장보다 낮다');
  [m, p] = make('osv-index', '2026.12.5', osv(1));
  assert.equal((await u.apply('osv-index', m, p)).code, 'ALREADY_UP_TO_DATE', '내장과 같다');
  [m, p] = make('osv-index', '2026.12.10', osv(2));
  assert.equal((await u.apply('osv-index', m, p)).code, 'UPDATED');
  const first = u.payloadPath('osv-index');
  assert.match(path.basename(first), /^osv-index-2026\.12\.10-[a-f0-9]{8}\.bundle$/);
  assert.equal((await u.apply('osv-index', m, p)).code, 'ALREADY_UP_TO_DATE');
  // 설치 본문이 깨지면 같은 버전이라도 다시 설치한다
  fsx.writeFileSync(first, 'tampered');
  assert.equal(u.status()['osv-index'].source, 'builtin', '깨진 설치본은 쓰지 않는다');
  assert.equal((await u.apply('osv-index', m, p)).code, 'UPDATED');
  assert.equal(fsx.readFileSync(u.payloadPath('osv-index'), 'utf8'), osv(2));
  // 새 버전: 이전 본문은 참조가 바뀐 뒤에만 정리
  const [m2, p2] = make('osv-index', '2026.12.11', osv(3));
  assert.equal((await u.apply('osv-index', m2, p2)).code, 'UPDATED');
  assert.ok(!fsx.existsSync(first));
  // 스키마 검증 실패 → 기존 유지
  const [m3, p3] = make('osv-index', '2026.12.12', JSON.stringify({ schema: 2, entries: [] }));
  assert.equal((await u.apply('osv-index', m3, p3)).error, 'BUNDLE_COMPILE_FAILED');
  const [m4, p4] = make('osv-index', '2026.12.12', JSON.stringify({ schema: 1, sources: [], entries: [{ id: 'x', ecosystem: 'npm', package: 'y', ranges: [] }] }));
  assert.equal((await u.apply('osv-index', m4, p4)).error, 'BUNDLE_COMPILE_FAILED');
  assert.equal(u.status()['osv-index'].version, '2026.12.11');
  // 활성 참조 손상: 최초 설치로 보지 않고 교체 중단(파일 그대로)
  fsx.writeFileSync(path.join(dir, 'bundles.json'), '{ broken');
  const [m5, p5] = make('osv-index', '2026.12.20', osv(5));
  assert.equal((await u.apply('osv-index', m5, p5)).error, 'BUNDLE_STATE_UNREADABLE');
  assert.equal(fsx.readFileSync(path.join(dir, 'bundles.json'), 'utf8'), '{ broken');
  assert.equal(u.payloadPath('osv-index'), null);
  assert.ok(!fsx.readdirSync(dir).some(n => n.endsWith('.tmp')));
});

test('updater: 잠금 소유권(살아 있는 PID는 시간만으로 회수 금지, 본인 잠금만 해제)', async () => {
  const dir = tdir();
  const lock = path.join(dir, 'bundles.lock');
  fsx.writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'someone', at: 0 }));
  await assert.rejects(updaterMod.withExclusiveLock(lock, async () => 1, { timeoutMs: 150, staleMs: 1 }), e => e.code === 'BUNDLE_LOCK_TIMEOUT');
  assert.equal(JSON.parse(fsx.readFileSync(lock, 'utf8')).token, 'someone');
  fsx.writeFileSync(lock, JSON.stringify({ pid: deadPid(), token: 'dead', at: Date.now() }));
  let inside = null;
  assert.equal(await updaterMod.withExclusiveLock(lock, async () => { inside = JSON.parse(fsx.readFileSync(lock, 'utf8')); fsx.writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'stolen', at: 0 })); return 'ok'; }), 'ok');
  assert.equal(inside.pid, process.pid);
  assert.equal(JSON.parse(fsx.readFileSync(lock, 'utf8')).token, 'stolen', '남의 잠금을 지웠다');
  fsx.rmSync(lock);
});

test('updater: fetchAndApply는 본문 요청 전에 서명 · 종류 · 만료 · 출처를 검증하고, 64 MiB 초과 수신은 즉시 중단', async () => {
  const { publicKey, make } = signer();
  const requested = [];
  const respond = map => async (u, opts) => { requested.push(String(u)); assert.equal(opts.redirect, 'error'); const r = map[String(u)]; if (!r) return { ok: false }; return r(); };
  const json = obj => () => ({ ok: true, headers: { get: () => null }, arrayBuffer: async () => Buffer.from(JSON.stringify(obj)) });
  const now = () => Date.parse('2026-12-10T00:00:00Z');
  const M = 'https://rules.example/osv-index.json', P = 'https://rules.example/osv-index.bundle';
  // 나쁜 서명: 본문 주소를 요청조차 하지 않는다
  let [m] = make('osv-index', '2026.12.10', osv(1), { payloadUrl: P });
  let u = updaterMod.createUpdater({ dir: tdir(), publicKeys: [publicKey], now, fetchImpl: respond({ [M]: json({ ...m, version: '2026.12.99' }) }) });
  assert.equal((await u.fetchAndApply('osv-index', M)).error, 'SIGNATURE_INVALID');
  assert.deepEqual(requested, [M]);
  // 서명 밖 출처
  requested.length = 0;
  const [mx] = make('osv-index', '2026.12.10', osv(1), { payloadUrl: 'https://evil.example/x.bundle' });
  u = updaterMod.createUpdater({ dir: tdir(), publicKeys: [publicKey], now, fetchImpl: respond({ [M]: json(mx) }) });
  assert.equal((await u.fetchAndApply('osv-index', M)).error, 'UPDATE_UNAVAILABLE');
  assert.deepEqual(requested, [M], '신뢰 밖 출처를 요청했다');
  // 만료 매니페스트도 본문 전 거부
  requested.length = 0;
  const [me] = make('osv-index', '2026.12.10', osv(1), { payloadUrl: P, expiresAt: '2026-12-01T00:00:00Z' });
  u = updaterMod.createUpdater({ dir: tdir(), publicKeys: [publicKey], now, fetchImpl: respond({ [M]: json(me) }) });
  assert.equal((await u.fetchAndApply('osv-index', M)).error, 'BUNDLE_EXPIRED');
  assert.deepEqual(requested, [M]);
  // 64 MiB 초과 스트림: 상한을 넘는 순간 중단
  let chunks = 0, aborted = false;
  [m] = make('osv-index', '2026.12.10', osv(1), { payloadUrl: P });
  const big = () => ({ ok: true, headers: { get: () => null }, body: { getReader: () => ({ read: async () => { chunks++; return { done: false, value: new Uint8Array(8 * 1024 * 1024) }; }, cancel: async () => { aborted = true; } }) } });
  u = updaterMod.createUpdater({ dir: tdir(), publicKeys: [publicKey], now, fetchImpl: respond({ [M]: json(m), [P]: big }) });
  assert.equal((await u.fetchAndApply('osv-index', M)).error, 'UPDATE_UNAVAILABLE');
  assert.ok(aborted && chunks <= 9, `상한을 넘어 계속 받았다(${chunks})`);
  // 정상 경로 + update() 입구
  const [mo, po] = make('osv-index', '2026.12.10', osv(1), { payloadUrl: P });
  const ok = () => ({ ok: true, headers: { get: () => String(po.length) }, arrayBuffer: async () => po });
  u = updaterMod.createUpdater({ dir: tdir(), publicKeys: [publicKey], now, fetchImpl: respond({ [M]: json(mo), [P]: ok }), manifestUrls: { 'osv-index': M } });
  assert.equal((await u.update('osv-index')).code, 'UPDATED');
  assert.equal((await u.update(['osv-index'])).code, 'ALREADY_UP_TO_DATE');
  assert.equal((await u.update(['yara-core'])).error, 'UPDATE_UNAVAILABLE', '주소 없는 종류');
});

test('pii-fallback: 사설 영역 문자 이스케이프 · PEM 전체 블록 · strict 호출 묶음 · 유휴 만료 타이머 · URL 정규화 · 선형 탐지', () => {
  // 입력에 든 \uE000~\uE002 코드포인트가 내부 표식으로 오인되지 않는다
  const raw = '연락처 010-1234-5678 \uE000\uE001\uE002 끝';
  const m = fb.run({ op: 'pii-mask', mode: 'gateway', text: raw });
  assert.ok(!m.masked.includes('010-1234-5678'));
  assert.equal(fb.run({ op: 'pii-unmask', mode: 'gateway', handle: m.handle, text: m.masked }).text, raw);
  fb.run({ op: 'pii-clear', handle: m.handle });
  // PEM: BEGIN~END 전체, 닫는 줄이 없어도 뒤 Base64 본문까지
  const pem = '키 ' + '-----BEG' + 'IN RSA PRIV' + 'ATE KEY-----' + '\nMIIEowIBAAKCAQEAx7Lm\nQWERTYUIOPasdfghjkl0123456789+/\n' + '-----EN' + 'D RSA PRIV' + 'ATE KEY-----' + ' 끝';
  const pm = fb.run({ op: 'pii-mask', mode: 'gateway', text: pem });
  assert.ok(/^키 ⟪PII_[0-9a-f]{8}:비밀키:1⟫ 끝$/.test(pm.masked), pm.masked);
  const open = fb.run({ op: 'pii-mask', mode: 'gateway', text: '키 ' + '-----BEG' + 'IN OPENSSH PRIV' + 'ATE KEY-----' + '\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU\nAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAt\n' });
  assert.ok(!/b3BlbnNzaC1rZXkt|AAAAEbm9uZQ/.test(open.masked), open.masked);
  // strict: 다른 호출(callId)의 조각으로는 복원되지 않는다
  const a = fb.run({ op: 'pii-mask', mode: 'strict', segments: ['연락처 010-1111-2222'] });
  const b2 = fb.run({ op: 'pii-mask', mode: 'strict', handle: a.handle, segments: ['연락처 010-3333-4444'] });
  assert.ok(a.callId && b2.callId && a.callId !== b2.callId);
  const cross = fb.run({ op: 'pii-unmask', mode: 'strict', handle: a.handle, callId: a.callId, segments: b2.segments });
  assert.deepEqual([cross.restoredCount, cross.fallbackSegments], [0, [0]]);
  assert.equal(fb.run({ op: 'pii-unmask', mode: 'strict', handle: a.handle, callId: b2.callId, segments: b2.segments }).segments[0], '연락처 010-3333-4444');
  fb.run({ op: 'pii-clear', handle: a.handle });
  // 만료 타이머: 풀이 있으면 예약, 모두 비우면 해제
  fb.run({ op: 'pii-mask', mode: 'clipboard', member: 'mT', compartment: 'c1', text: '010-5555-1212' });  // 공개허용: PII 시험용 가상 번호
  assert.equal(fb.testHooks.timerArmed(), true);
  fb.run({ op: 'pii-clear', scope: 'all' });
  assert.equal(fb.testHooks.timerArmed(), false);
  // URL: 역슬래시 · 축약 IPv4 · 비축약 IPv6
  const bs = String.fromCharCode(92);
  const urls = [`http:${bs}${bs}127.1${bs}admin`, 'http://192.168.1/', 'http://0/', 'http://[0:0:0:0:0:0:0:1]/', 'http://[0::1]/'];
  for (const r of fb.checkUrls(urls).results) assert.equal(r.verdict, 'block', `${r.url} ${JSON.stringify(r.reasons)}`);
  // 탐지 선형화: 공백 구분 이메일 목록이 많아도 빨리 끝난다
  const emails = Array.from({ length: 4000 }, (_, i) => `u${i}@ex.com`).join(' ');
  const t0 = Date.now();
  assert.equal(fb.run({ op: 'pii-detect', text: emails }).count, 4000);
  assert.ok(Date.now() - t0 < 3000, `이메일 목록 탐지 ${Date.now() - t0}ms`);
});

test('manifest: 브리지 전에는 deps.paths(또는 deps)를 풀어 순수 JS로 지우고, 빈 칸 이름은 거부', async () => {
  const manifest = requireCjs(path.join(JS, 'shield.manifest.cjs'));
  const userData = tdir(), localAppData = tdir();
  const q = path.join(localAppData, 'SYNK', 'Shield', 'quarantine', 'm-mM');
  fsx.mkdirSync(path.join(q, 'c1'), { recursive: true });
  fsx.mkdirSync(path.join(q, 'c2'), { recursive: true });
  await assert.rejects(manifest.wipeCompartment('mM', '', { paths: { userData, localAppData } }), e => e.code === 'INVALID_ARGUMENT');
  assert.ok(fsx.existsSync(path.join(q, 'c1')));
  assert.equal((await manifest.wipeCompartment('mM', 'c1', { paths: { userData, localAppData } })).ok, true);
  assert.ok(!fsx.existsSync(path.join(q, 'c1')) && fsx.existsSync(path.join(q, 'c2')));
  assert.equal((await manifest.lifecycle.wipeMember('mM', { userData, localAppData })).ok, true, 'deps 자체가 경로');
  assert.ok(!fsx.existsSync(q));
  assert.deepEqual([...manifest.ipc.aux], ['synk:shield-open-windows-security']);
});

// ───────────── r4 회귀: F1~F6(실제 브리지 스냅숏 → 화면) ─────────────
/* 실제 createShieldBridge를 가짜 네이티브 엔진(Rust host-scan이 돌려주는 모양 그대로)으로 돌린다 */
function realBridge({ hostItems = [], findings = {}, updater = null, account = { memberHash: 'mF', compartmentId: 'c1' }, ttl = null } = {}) {
  const st = { hostItems, findings, account, ttl };
  const answer = q => {
    if (q.op === 'signal') return { ok: true, level: app.aggregateSignal(q.items, { bundleStale: q.bundleStale }) };
    if (q.op === 'pii-ttl') return st.ttl ? { ok: true, active: true, leftMs: st.ttl } : { ok: true, active: false };
    return { ok: true, items: [], otherCompartments: 0, pending: [], policies: [], servers: [], products: [] };
  };
  const scan = q => {
    if (q.op === 'host-scan') return { ok: true, items: st.hostItems, signal: { level: 'unknown' } };
    if (q.op === 'scan-path') return { ok: true, items: st.findings.yara || [] };
    if (q.op === 'vuln-secrets') return st.findings.secrets || { ok: true, findings: [] };
    if (q.op === 'vuln-lockfiles') return { ok: true, findings: st.findings.cve || [] };
    return { ok: true };
  };
  const engine = {
    run: j => JSON.stringify(answer(JSON.parse(j))),
    runScanAsync: async j => JSON.stringify(scan(JSON.parse(j))),
    runPiiAsync: async j => { const q = JSON.parse(j); if (q.op === 'pii-mask') st.ttl = 15 * 60_000; return JSON.stringify(q.op === 'pii-mask' ? { ok: true, masked: '⟪PII_a:전화:1⟫', handle: 'h' } : { ok: true, text: 'x' }); },
  };
  const dir = tdir();
  const modulePath = path.join(dir, 'shield-win-x64.node'), shaPath = path.join(dir, 'shield-win-x64.sha256');
  fsx.writeFileSync(modulePath, 'fake');
  fsx.writeFileSync(shaPath, crypto.createHash('sha256').update('fake').digest('hex'));
  const b = bridgeMod.createShieldBridge({ getAccount: () => st.account, platform: 'win32', packaged: true, native: { modulePath, shaPath, loader: () => engine }, paths: { userData: tdir(), localAppData: tdir() }, updater, pickPath: async () => dir });
  const invoke = (ch, args) => b.handlers[ch]({}, args);
  const snapshot = () => invoke('synk:shield-snapshot', {});
  const scanHost = async () => { assert.equal((await invoke('synk:shield-scan-host', {})).ok, true); await b.waitScans(); };
  const scanPath = async () => { const p = await invoke('synk:shield-scan-path', { action: 'pick', kind: 'any' }); await invoke('synk:shield-scan-path', { action: 'start', pickId: p.pickId }); await b.waitScans(); };
  const handlers = Object.fromEntries(Object.keys(b.handlers).map(ch => [ch, args => invoke(ch, args)]));
  return { b, st, invoke, snapshot, scanHost, scanPath, handlers };
}
const dismiss = (r, findingId) => r.invoke('synk:shield-config-and-bundles', { action: 'dismiss-finding', findingId });

test('F1: 실제 브리지 스냅숏의 host.items가 id · 권한 목록 · 닫힘을 보존해 화면 단추와 확인함이 끝까지 동작한다', async () => {
  const ext = { kind: 'browser-extension', browser: 'Chrome', profile: 'Default', id: 'abcdefghijklmnop', name: 'Grammar Helper', sensitivePermissions: ['<all_urls>', 'cookies'], status: 'ok', code: null };
  const r = realBridge({ hostItems: [
    ext,
    { kind: 'antivirus', status: 'unknown', code: 'SECURITY_CENTER_UNAVAILABLE' },
    { kind: 'browser-extension', browser: 'Edge', profile: 'Default', id: 'lost', name: null, status: 'unknown', code: 'EXTENSION_UNINSPECTABLE', reason: 'MANIFEST_NOT_FOUND' },
    { kind: 'pc-audit', id: 'firewall', label: '방화벽', detail: '켜짐', status: 'ok' },
  ] });
  await r.scanHost();
  const snap = await r.snapshot();
  assert.deepEqual(snap.host.items.map(i => i.id), ['abcdefghijklmnop', 'host:antivirus:SECURITY_CENTER_UNAVAILABLE', 'lost', 'firewall']);
  assert.deepEqual(snap.host.items[0].extra, ['<all_urls>', 'cookies']);
  assert.equal(snap.host.items[3].detail, '켜짐');
  assert.ok(snap.host.items.every(i => i.dismissed === false));
  assert.equal(snap.signal.level, 'unknown');
  const m = app.normalizeSnapshot(snap);
  assert.deepEqual(m.rows.pc.map(x => x.id), snap.host.items.map(i => i.id), '화면 행이 브리지 id를 그대로 쓴다');
  assert.deepEqual(m.rows.pc[0].extra, ['<all_urls>', 'cookies']);
  const ui = await mountUi({ search: '?tab=pc', handlers: r.handlers });
  try {
    const perm = ui.key('row-pc-abcdefghijklmnop-perm');
    assert.ok(perm, '권한 설정 확인 단추');
    perm.dispatch('click');
    assert.ok(ui.body.textContent.includes('<all_urls>, cookies'));
    const signal = () => { for (const n of ui.body.walk()) if (n.dataset.signal && n.tagName === 'section') return n.dataset.signal; return null; };
    assert.equal(signal(), 'unknown');
    for (const id of ['host:antivirus:SECURITY_CENTER_UNAVAILABLE', 'lost']) {
      ui.key(`row-pc-${id}-ack`).dispatch('click');
      await ui.flush();
      assert.equal(ui.key(`row-pc-${id}-ack`), null, `${id} 확인함 뒤 단추가 남았다`);
    }
    assert.equal(signal(), 'safe', '닫은 미확인은 신호등에서 풀린다');
  } finally { ui.cleanup(); }
  const after = await r.snapshot();
  assert.deepEqual(after.host.items.map(i => i.dismissed), [false, true, true, false]);
  assert.equal(after.signal.level, 'safe');
  assert.ok(app.normalizeSnapshot(after).rows.pc.filter(x => x.status === 'unknown').every(x => x.dismissed));
  // 없는 id · 형식 밖 값은 닫지 않는다
  for (const id of ['nope', 'host:antivirus:other', 'host-1']) assert.equal((await dismiss(r, id)).error, 'FINDING_NOT_FOUND', id);
  assert.equal((await dismiss(r, '')).error, 'INVALID_ARGUMENT');
  assert.equal((await dismiss(r, undefined)).error, 'FINDING_NOT_FOUND');
  // 다시 점검해 같은 상태면 유지, 사유가 달라지면 다시 보인다
  await r.scanHost();
  assert.equal((await r.snapshot()).signal.level, 'safe');
  r.st.hostItems = r.st.hostItems.map(i => (i.id === 'lost' ? { ...i, reason: 'MANIFEST_UNREADABLE' } : i));
  await r.scanHost();
  assert.equal((await r.snapshot()).signal.level, 'unknown', '새 사유의 미확인까지 닫힌 채 두었다');
  // 다른 칸 · 계정 전환에는 이어지지 않는다
  r.st.account = { memberHash: 'mF', compartmentId: 'c2' };
  assert.ok((await r.snapshot()).host.items.every(i => !i.dismissed));
});

test('F1: 같은 확장이 여러 브라우저 · 프로필에 있거나 id가 비어도 항목 id가 겹치지 않고 하나만 닫힌다', async () => {
  const row = (browser, profile, extra = {}) => ({ kind: 'browser-extension', browser, profile, id: 'same', name: null, status: 'unknown', code: 'EXTENSION_UNINSPECTABLE', reason: 'MANIFEST_NOT_FOUND', ...extra });
  const r = realBridge({ hostItems: [row('Chrome', 'Default'), row('Chrome', 'Profile 1'), row('Edge', 'Default'), row('Chrome', null, { id: null }), row('Chrome', null, { id: null }), { kind: 'x', name: '가'.repeat(5000), status: 'unknown' }] });
  await r.scanHost();
  const ids = (await r.snapshot()).host.items.map(i => i.id);
  assert.equal(new Set(ids).size, ids.length, ids.join(' | '));
  for (let k = 0; k < ids.length; k++) {
    assert.equal((await dismiss(r, ids[k])).ok, true, ids[k]);
    assert.equal((await r.snapshot()).host.items.filter(i => i.dismissed).length, k + 1);
  }
});

test('F1: 호스트 id가 없는 합성 항목과 조회 실패 행에는 동작하지 않는 확인함 단추를 두지 않는다', async () => {
  const snapshot = { ok: true, host: { items: [{ kind: 'antivirus', status: 'unknown' }, { id: 'real', kind: 'antivirus', status: 'unknown' }] }, issues: [{ area: 'mcp-pins', status: 'unknown', code: 'MCP_STATE_UNAVAILABLE' }] };
  for (const [tab, has, none] of [['pc', 'row-pc-real-ack', 'row-pc-host-0-ack'], ['apps', null, 'row-apps-issue-mcp-pins-ack']]) {
    const ui = await mountUi({ search: `?tab=${tab}`, snapshot });
    try {
      assert.equal(ui.key(none), null, none);
      if (has) assert.ok(ui.key(has), has);
    } finally { ui.cleanup(); }
  }
});

test('F2: 하단 줄 날짜를 브리지 번들 판에서 읽고, 모르면 이름표를 그리지 않는다', async () => {
  const status = { 'yara-core': { version: '2026.12.9', stale: false }, 'osv-index': { version: null, stale: false, source: 'none' } };
  const r = realBridge({ updater: { status: () => status } });
  const m = app.normalizeSnapshot(await r.snapshot());
  assert.equal(m.rulesDate, '2026.12.9');
  assert.equal(m.dbDate, '');
  assert.equal(app.normalizeSnapshot({ ok: true, rulesDate: '2026-12-01', bundles: status }).rulesDate, '2026-12-01', '직접 준 날짜가 먼저');
  const ui = await mountUi({ handlers: r.handlers });
  try {
    const meta = [...ui.body.walk()].find(n => n.className === 'foot-meta');
    assert.equal(meta.textContent, `${SUPPORT.rulesDate}2026.12.9${SUPPORT.ccBy}`);
    status['yara-core'] = { version: null };
    status['osv-index'] = { version: '2026.12.8' };
    ui.fire('synk:shield-progress', {});
    await ui.flush();
    assert.equal([...ui.body.walk()].find(n => n.className === 'foot-meta').textContent, `${SUPPORT.dbDate}2026.12.8${SUPPORT.ccBy}`);
  } finally { ui.cleanup(); }
});

test('F3: 골라 검사 결과의 규칙 이름 · 줄 번호 · 미리보기 · 제목이 화면까지 온다', async () => {
  const S = SUPPORT.sections;
  const r = realBridge({ findings: {
    yara: [{ status: 'danger', code: 'MALWARE_SUSPECT', name: 'a.hta', path: 'C:\\x\\a.hta', rules: [{ rule: 'R_One' }, { rule: 'R_Two' }] }, { status: 'unknown', code: 'ONEDRIVE_PLACEHOLDER', name: 'b.zip' }],
    secrets: { ok: true, findings: [{ code: 'SECRET_EXPOSED', severity: 'danger', file: 'a/.env', line: 3, preview: 'ghp_••' }] },
    cve: [{ code: 'VULNERABLE', severity: 'danger', package: 'lodash', id: 'GHSA-1' }, { code: 'UNPINNED_DEPENDENCY', package: 'requests' }],
  } });
  await r.scanPath();
  const snap = await r.snapshot();
  const m = app.normalizeSnapshot(snap);
  const by = name => [...m.rows.pc, ...m.rows.apps].find(x => x.name === name);
  assert.equal(by('a.hta').detail, 'R_One, R_Two');
  assert.equal(by('a.hta').title, S.pc.download);
  assert.equal(by('b.zip').title, S.pc.download);
  assert.deepEqual(by('.env').extra, [`3${SUPPORT.lineUnit} ghp_••`]);
  assert.equal(by('.env').title, S.apps.secret);
  assert.equal(by('lodash').title, 'GHSA-1', '준 제목이 먼저');
  assert.equal(by('requests').title, S.apps.python);
  // 줄만 · 미리보기만 있는 경우와 문자열 규칙
  const n = app.normalizeSnapshot({ ok: true, findings: [{ findingId: 'a', line: 7 }, { findingId: 'b', preview: 'sk-••' }, { findingId: 'c', rules: 'R', extra: ['x'], line: 1 }, { findingId: 'd', tab: 'apps' }] });
  assert.deepEqual(n.rows.pc.map(x => x.extra), [[`7${SUPPORT.lineUnit}`], ['sk-••'], ['x']]);
  assert.equal(n.rows.pc[2].detail, 'R');
  assert.equal(n.rows.apps[0].title, S.apps.cve);
  const ui = await mountUi({ search: '?tab=apps', handlers: r.handlers });
  try {
    const b = ui.key(`row-apps-${by('.env').id}-secret`);
    assert.ok(b, '비밀키 자리 열기 단추');
    b.dispatch('click');
    assert.ok(ui.body.textContent.includes(`3${SUPPORT.lineUnit} ghp_••`));
  } finally { ui.cleanup(); }
});

test('F4: 가림 직후 남은 시간이 보이고, 1분마다 갱신하다가 0이 되거나 비우거나 화면을 닫으면 멈춘다', async () => {
  const r = realBridge();
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const timers = new Map();
  let seq = 0;
  globalThis.setTimeout = (fn, ms, ...a) => { if (ms !== 60000) return real.set(fn, ms, ...a); timers.set(++seq, fn); return seq; };
  globalThis.clearTimeout = id => { if (!timers.delete(id)) real.clear(id); };
  const tick = async ui => { const [[id, fn]] = timers; timers.delete(id); fn(); await ui.flush(); };
  let ui;
  try {
    ui = await mountUi({ search: '?tab=privacy', handlers: r.handlers });
    const has = n => ui.body.textContent.includes(`${SUPPORT.clipboardTtl} ${n}${SUPPORT.minutes}`);
    assert.ok(!ui.body.textContent.includes(SUPPORT.clipboardTtl));
    assert.equal(timers.size, 0, '남은 시간이 없으면 타이머도 없다');
    const mask = async () => { ui.key('pii-mask').dispatch('click'); await ui.flush(); };
    await mask();
    assert.ok(has(15), '가림 직후 남은 시간');
    assert.equal(timers.size, 1);
    r.st.ttl = 14 * 60_000;
    await tick(ui);
    assert.ok(has(14), '1분 뒤 갱신');
    assert.equal(timers.size, 1, '타이머는 하나만 돈다');
    r.st.ttl = 9 * 60_000;
    ui.key('pii-unmask').dispatch('click');
    await ui.flush();
    assert.ok(has(9), '되살리기 뒤에도 갱신');
    r.st.ttl = null;
    await tick(ui);
    assert.ok(!ui.body.textContent.includes(SUPPORT.clipboardTtl), '만료 뒤 사라진다');
    assert.equal(timers.size, 0);
    await mask();
    ui.key('foot-clear').dispatch('click');
    await ui.flush();
    assert.ok(!ui.body.textContent.includes(SUPPORT.clipboardTtl), '비운 뒤 남은 시간이 남았다');
    assert.equal(timers.size, 0);
    await mask();
    assert.equal(timers.size, 1);
    ui.fireWindow('pagehide');
    assert.equal(timers.size, 0, '화면을 닫으면 타이머 정리');
    ui.fire('synk:shield-progress', {});
    await ui.flush();
    assert.equal(timers.size, 0, '닫힌 화면에서 다시 예약하지 않는다');
  } finally { globalThis.setTimeout = real.set; globalThis.clearTimeout = real.clear; ui?.cleanup(); }
});

test('F5: 빈 목록은 빈 문단을 남기지 않고, 무결성 안내는 한 곳에만 나온다', async () => {
  const blank = ui => [...ui.body.walk()].filter(n => n.tagName === 'p' && !n.hidden && !n.textContent);
  for (const tab of ['pc', 'apps', 'vault']) {
    const ui = await mountUi({ search: `?tab=${tab}` });
    try {
      assert.equal(blank(ui).length, 0, `${tab} 빈 문단`);
      assert.equal(ui.body.textContent.includes(SUPPORT.sections.vault.empty), tab === 'vault');
    } finally { ui.cleanup(); }
  }
  const ui = await mountUi({ snapshot: { ok: true, integrityFailed: true } });
  try {
    assert.equal(ui.body.textContent.split(FIXED.notices.integrity).length - 1, 1, '무결성 안내 중복');
    assert.ok([...ui.body.walk()].some(n => n.attrs.role === 'alert' && n.textContent === FIXED.notices.integrity));
    assert.equal(blank(ui).length, 0);
  } finally { ui.cleanup(); }
});

test('F6: 화면 폴더의 글 파일에 NUL 바이트가 없다', () => {
  for (const f of [...uiTextFiles, ...walk(JS)]) assert.ok(!readFileSync(f).includes(0), path.relative(ROOT, f));
});

test('URL: 자격 증명 가림 · 전각 호스트 · 깨진 IPv4 · 문자열 아닌 원소(JS 폴백과 브리지)', async () => {
  const shown = u => fb.checkUrls([u]).results[0].url;
  assert.equal(shown('postgresql://admin:S3cret@db.example/app'), 'postgresql://***@db.example/app');
  assert.equal(shown('https://user:S3/cr?et@exa mple.com/'), 'https://***@exa mple.com/');
  assert.equal(shown('https://[::1]/@x'), 'https://[::1]/@x');
  assert.ok(fb.checkUrl('http://127。0。0。1/').reasons.includes('PRIVATE_NETWORK'));
  assert.ok(fb.checkUrl('http://ｌｏｃａｌｈｏｓｔ/').reasons.includes('PRIVATE_NETWORK'));
  assert.deepEqual([fb.checkUrl('https://192.168.1.09/').verdict, fb.checkUrl('https://192.168.1.09/').reasons.includes('URL_UNPARSEABLE')], ['block', true]);
  assert.equal(fb.checkUrls(['https://naver.com', null]).error, 'INVALID_ARGUMENT');
  const r = realBridge();
  for (const bad of [[null], [1], [{}], ['https://naver.com', undefined]]) assert.equal((await r.b.provides.checkUrls(bad)).error, 'INVALID_ARGUMENT');
});

// ───────────── 브리지 · 업데이터 경계 회귀(가짜 엔진) ─────────────
const lockUtil = requireCjs(path.join(ROOT, 'desktop', 'src', 'solio-motif-lock.cjs'));
const shaOf = b => crypto.createHash('sha256').update(b).digest('hex');
const waitMs = ms => new Promise(r => setTimeout(r, ms));
/* run(q) · scan(q)가 돌려준 값이 있으면 그것을, 없으면 무난한 성공을 엔진 응답으로 쓴다. reqs에 엔진이 받은 요청이 모두 쌓인다 */
function fakeBridge({ run = () => undefined, scan = () => undefined, account = { memberHash: 'mA', compartmentId: 'c1' }, confirm = async () => true, ...opts } = {}) {
  const st = { account }, reqs = [], confirms = [], sent = [];
  const base = { ok: true, items: [], otherCompartments: 0, pending: [], policies: {}, servers: [] };
  const engine = {
    run: j => { const q = JSON.parse(j); reqs.push(q); return JSON.stringify(run(q) ?? base); },
    runScanAsync: async j => { const q = JSON.parse(j); reqs.push(q); return JSON.stringify((await scan(q)) ?? { ok: true, items: [], findings: [] }); },
    runPiiAsync: async () => '{"ok":true}',
  };
  const dir = tdir(), modulePath = path.join(dir, 'shield-win-x64.node'), shaPath = path.join(dir, 'shield-win-x64.sha256');
  fsx.writeFileSync(modulePath, 'fake');
  fsx.writeFileSync(shaPath, shaOf('fake'));
  const paths = { userData: tdir(), localAppData: tdir() };
  const b = bridgeMod.createShieldBridge({ getAccount: () => st.account, platform: 'win32', packaged: true, native: { modulePath, shaPath, loader: () => engine }, paths, confirm: async x => { confirms.push(x); return confirm(x); }, send: (c, p) => sent.push([c, p]), ...opts });
  const invoke = (ch, args = {}) => b.handlers[`synk:shield-${ch}`]({}, args);
  return { b, st, reqs, confirms, sent, paths, invoke, ops: op => reqs.filter(q => q.op === op) };
}
const vaultDir = (paths, ...seg) => path.join(paths.localAppData, 'SYNK', 'Shield', 'quarantine', ...seg);

test('bridge 삭제: 회원 · 칸 폴더가 링크(정션)면 지우지 않고, 확인 뒤 격리 파일이 늘었으면 멈춘다', async () => {
  const outside = tdir();
  fsx.writeFileSync(path.join(outside, 'keep.txt'), 'x');
  for (const where of ['member', 'compartment', 'userData']) {
    const paths = { userData: tdir(), localAppData: tdir() };
    const link = where === 'member' ? vaultDir(paths, 'm-mL') : where === 'compartment' ? vaultDir(paths, 'm-mL', 'c1') : path.join(paths.userData, 'Shield', 'm-mL');
    const real = vaultDir(paths, 'm-mL', 'c1');
    if (where === 'userData') { fsx.mkdirSync(real, { recursive: true }); fsx.writeFileSync(path.join(real, 'a.synkq'), 'x'); }
    fsx.mkdirSync(path.dirname(link), { recursive: true });
    fsx.symlinkSync(outside, link, 'junction');
    for (const scope of [{ wholeMember: true }, { compartmentId: 'c1' }]) {
      if (where === 'compartment' && scope.wholeMember) continue; // 안쪽 링크는 링크만 지워지고 바깥은 그대로다(아래에서 확인)
      await assert.rejects(bridgeMod.wipeData({ ...paths, memberHash: 'mL', ...scope }), e => e.code === 'UNSAFE_PATH', `${where} ${JSON.stringify(scope)}`);
    }
    if (where === 'compartment') assert.equal((await bridgeMod.wipeData({ ...paths, memberHash: 'mL', wholeMember: true })).ok, true);
    if (where === 'userData') assert.ok(fsx.existsSync(path.join(real, 'a.synkq')), '한쪽이 위험하면 다른 쪽도 지우지 않는다');
    assert.ok(fsx.existsSync(path.join(outside, 'keep.txt')), `${where}: 금고 밖 파일이 지워졌다`);
  }
  // 확인 창은 0건이라 했는데 그사이 격리가 들어왔다
  const added = [];
  const f = fakeBridge({ confirm: async x => { const d = vaultDir(f.paths, 'm-mA', 'c1'); fsx.mkdirSync(d, { recursive: true }); if (added.length < 1) { added.push(path.join(d, 'new.synkq')); fsx.writeFileSync(added[0], 'x'); } return x.kind === 'wipe'; } });
  const r = await f.invoke('config-and-bundles', { action: 'wipe-data' });
  assert.equal(r.error, 'QUARANTINE_CHANGED');
  assert.equal(f.confirms[0].quarantined, 0);
  assert.ok(fsx.existsSync(added[0]), '확인받지 않은 격리 파일을 지웠다');
  assert.equal(f.ops('pii-clear').length, 0, '지우지 않았는데 대응표부터 비웠다');
  const again = await f.invoke('config-and-bundles', { action: 'wipe-data' });
  assert.deepEqual([again.ok, again.removedQuarantined, f.confirms[1].quarantined], [true, 1, 1]);
});

test('bridge 삭제: 다른 회원을 지워도 활성 회원의 대응표는 남고, 금고 잠금을 못 얻으면 발견 목록 · 감시를 그대로 둔다', async () => {
  // JS 폴백 엔진(실제 풀)으로 본다
  const st = { account: { memberHash: 'mOld', compartmentId: 'c1' } };
  const paths = { userData: tdir(), localAppData: tdir() };
  const fb = bridgeMod.createShieldBridge({ getAccount: () => st.account, platform: 'darwin', paths });
  const mask = text => fb.handlers['synk:shield-pii-mask']({}, { text, mode: 'preview' });
  await mask('메일 old@example.com');
  st.account = { memberHash: 'mNew', compartmentId: 'c1' };
  const mine = await mask('메일 new@example.com');
  const gw = await fb.provides.piiEngine.mask('메일 gw@example.com');
  assert.equal((await fb.lifecycle.wipeMember('mOld')).ok, true);
  assert.equal((await fb.handlers['synk:shield-pii-unmask']({}, { text: mine.masked })).text, '메일 new@example.com', '활성 회원의 대응표까지 지웠다');
  assert.equal((await fb.provides.piiEngine.unmask(gw.handle, gw.masked)).text, '메일 gw@example.com');
  assert.equal((await fb.diagnostics.pools()).clipboard, 1);
  await fb.lifecycle.wipeMember('mNew');
  assert.deepEqual([(await fb.diagnostics.pools()).clipboard, (await fb.diagnostics.pools()).gateway], [0, 0], '활성 회원을 지우면 모두 비운다');

  const f = fakeBridge({ quarantineLockTimeoutMs: 150, scan: q => (q.op === 'scan-path' ? { ok: true, items: [{ status: 'danger', code: 'MALWARE_SUSPECT', name: 'a.hta', path: 'C:\\x\\a.hta' }] } : undefined), pickPath: async () => tdir(), watch: () => ({ close() {}, on() {} }) });
  for (const config of [{ downloadGuard: true }]) assert.equal((await f.invoke('config-and-bundles', { action: 'set-config', config })).ok, true);
  const dirPick = await f.invoke('scan-path', { action: 'pick', kind: 'dir' });
  assert.equal((await f.invoke('config-and-bundles', { action: 'set-config', config: { watchedDirPickId: dirPick.pickId } })).ok, true);
  const p = await f.invoke('scan-path', { action: 'pick', kind: 'any' });
  await f.invoke('scan-path', { action: 'start', pickId: p.pickId, mode: 'yara' });
  await f.b.waitScans();
  const state = () => { const r = f.b.diagnostics.runtime(); return [r.findings, r.watchers]; };
  assert.deepEqual(state(), [1, 1]);
  fsx.mkdirSync(vaultDir(f.paths), { recursive: true });
  const lock = vaultDir(f.paths, 'quarantine.lock');
  fsx.writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'other', at: 0 }));
  assert.equal((await f.invoke('config-and-bundles', { action: 'wipe-data' })).error, 'QUARANTINE_LOCKED');
  assert.deepEqual(state(), [1, 1], '지우지 못했는데 발견 목록 · 감시를 정리했다');
  assert.equal(f.ops('pii-clear').length, 0);
  fsx.rmSync(lock);
  assert.equal((await f.invoke('config-and-bundles', { action: 'wipe-data' })).ok, true);
  assert.deepEqual(state(), [0, 0]);
  assert.deepEqual(f.ops('pii-clear').map(q => q.scope), ['all']);
});

test('bridge MCP: CLI 해시 확인 뒤에만 감싸고, 해제는 호스트 · 서버 · 프로젝트가 정확히 같은 하나만, 파일 잠금 뒤 계정 재확인', async () => {
  const home = tdir(), cliDir = tdir();
  const cli = path.join(cliDir, 'synk-shield-cli.exe'), file = path.join(home, 'claude.json');
  fsx.writeFileSync(cli, 'cli-binary');
  const entry = () => ({ command: 'npx', args: ['-y', 'x'] });
  const write = j => fsx.writeFileSync(file, JSON.stringify(j));
  const read = () => JSON.parse(readFileSync(file, 'utf8'));
  write({ mcpServers: { fs: entry() }, projects: { 'C:/p1': { mcpServers: { fs: entry(), gh: entry() } }, 'C:/p2': { mcpServers: { fs: entry() } } } });
  const f = fakeBridge({ cliPath: cli, mcpConfigs: [{ hostId: 'claude-code', path: file }] });
  const mcp = args => f.invoke('scan-mcp', args);
  // 핀 없음 · 불일치 → 설정 파일에 손대지 않는다
  const before = readFileSync(file, 'utf8');
  for (const pin of [null, '0'.repeat(64), 'not-a-hash']) {
    if (pin) fsx.writeFileSync(path.join(cliDir, 'synk-shield-cli.sha256'), pin);
    const r = await mcp({ action: 'wrap' });
    assert.deepEqual([r.error, r.reason], ['EGRESS_GUARD_DOWN', 'CLI_INTEGRITY'], String(pin));
    assert.equal(readFileSync(file, 'utf8'), before);
  }
  fsx.writeFileSync(path.join(cliDir, 'synk-shield-cli.sha256'), `${shaOf('cli-binary')}\n`);
  assert.equal((await mcp({ action: 'wrap' })).changed, 4);
  assert.deepEqual(f.confirms.at(-1).scope, 'all');
  // 해제는 호스트와 서버를 모두 짚어야 한다
  for (const bad of [{}, { hostId: 'claude-code' }, { serverName: 'fs' }]) assert.equal((await mcp({ action: 'unwrap', ...bad })).error, 'INVALID_ARGUMENT');
  // 같은 이름이 세 곳 → 어느 것인지 짚기 전에는 하나도 풀지 않는다(경로는 보이지 않는다)
  const amb = await mcp({ action: 'unwrap', hostId: 'claude-code', serverName: 'fs' });
  assert.equal(amb.error, 'MCP_SERVER_AMBIGUOUS');
  assert.equal(amb.projectIds.length, 3);
  assert.ok(!JSON.stringify(amb).includes('C:/p'));
  const wrapped = e => e.args[0] === 'mcp-wrap-stdio';
  assert.ok(wrapped(read().mcpServers.fs) && wrapped(read().projects['C:/p2'].mcpServers.fs));
  assert.equal((await mcp({ action: 'unwrap', hostId: 'claude-code', serverName: 'fs', projectId: amb.projectIds[1] })).changed, 1);
  let j = read();
  assert.deepEqual([wrapped(j.mcpServers.fs), wrapped(j.projects['C:/p1'].mcpServers.fs), wrapped(j.projects['C:/p1'].mcpServers.gh), wrapped(j.projects['C:/p2'].mcpServers.fs)], [true, false, true, true]);
  assert.deepEqual([f.confirms.at(-1).hostId, f.confirms.at(-1).serverName, f.confirms.at(-1).scope], ['claude-code', 'fs', 'server']);
  assert.equal((await mcp({ action: 'unwrap', hostId: 'claude-code', serverName: 'gh' })).changed, 1, '한 곳뿐이면 바로 푼다');
  // 래퍼에 적힌 호스트 · 이름이 다르면 같은 자리에 있어도 풀지 않는다
  j = read(); j.mcpServers.other = j.mcpServers.fs; write(j);
  assert.equal((await mcp({ action: 'unwrap', hostId: 'claude-code', serverName: 'other' })).changed, 0);
  assert.equal((await mcp({ action: 'unwrap', hostId: 'claude-code', serverName: 'none' })).error, 'MCP_SERVER_NOT_FOUND');
  // 파일 잠금을 기다리는 동안 계정이 바뀌면 쓰지 않는다
  const snap = readFileSync(file, 'utf8');
  let pending;
  await lockUtil.withFileLock(`${file}.synk-shield.lock`, async () => {
    pending = mcp({ action: 'restore-all' });
    await waitMs(60);
    f.st.account = { memberHash: 'mB', compartmentId: 'c1' };
  });
  assert.equal((await pending).error, 'AUTH_CHANGED');
  assert.equal(readFileSync(file, 'utf8'), snap);
});

test('bridge MCP: 서버를 짚은 보호 목록 초기화는 그 서버만 지우고 확인 창에도 범위를 알린다', async () => {
  const pins = { ok: true, tampered: false, servers: [{ serverKey: 'a'.repeat(64), host: 'cursor', server: 'fs' }, { serverKey: 'b'.repeat(64), host: 'claude-code', server: 'fs' }, { serverKey: 'c'.repeat(64), host: 'cursor', server: 'gh' }] };
  const f = fakeBridge({ run: q => (q.op === 'mcp-pins-list' ? pins : undefined) });
  const reset = args => f.invoke('scan-mcp', { action: 'reset-pins', ...args });
  assert.deepEqual(await reset({ hostId: 'cursor', serverName: 'fs' }), { ok: true, scope: 'server', reset: 1 });
  assert.deepEqual(f.ops('mcp-reset-pins').map(q => [q.serverKey, q.all]), [['a'.repeat(64), undefined]]);
  assert.deepEqual([f.confirms[0].scope, f.confirms[0].hostId, f.confirms[0].serverName], ['server', 'cursor', 'fs']);
  assert.equal((await reset({ hostId: 'cursor', serverName: 'none' })).error, 'MCP_SERVER_NOT_FOUND');
  pins.tampered = true; pins.stateError = 'MCP_LEDGER_LOST';
  assert.equal((await reset({ hostId: 'cursor', serverName: 'fs' })).error, 'MCP_LEDGER_LOST', '깨진 장부는 전체 초기화만 푼다');
  assert.equal(f.ops('mcp-reset-pins').length, 1);
  assert.equal((await reset({})).ok, true);
  assert.equal(f.ops('mcp-reset-pins').at(-1).all, true);
  assert.equal(f.confirms.at(-1).scope, 'all');
});

test('bridge 설정: 거절될 폴더 선택이면 PC 공용 정책을 바꾸지 않고, 타입이 틀린 설정 파일은 손상으로 본다', async () => {
  const f = fakeBridge({ confirm: async () => f.yes, pickPath: async () => f.dir, watch: () => ({ close() {}, on() {} }) });
  f.yes = true; f.dir = tdir();
  const set = config => f.invoke('config-and-bundles', { action: 'set-config', config });
  const dlp = { serverKey: 'a'.repeat(64), mode: 'block' };
  assert.equal((await set({ mcpServerDlp: dlp, watchedDirPickId: 'p-none' })).error, 'PICK_EXPIRED');
  assert.equal(f.ops('mcp-policy-set').length, 0, '거절된 요청이 공용 정책만 바꿨다');
  assert.equal(f.confirms.length, 0);
  // 확인을 거절하면 아무것도 바뀌지 않고 폴더 선택은 다시 쓸 수 있다
  const pick = await f.invoke('scan-path', { action: 'pick', kind: 'dir' });
  f.yes = false;
  assert.equal((await set({ mcpServerDlp: dlp, watchedDirPickId: pick.pickId })).error, 'CANCELLED');
  f.yes = true;
  assert.equal((await set({ mcpServerDlp: dlp, watchedDirPickId: pick.pickId })).ok, true);
  assert.equal(f.ops('mcp-policy-set').length, 1);
  assert.equal((await f.invoke('snapshot')).watchedDirs.length, 1);
  // 타입 검사
  const cfg = path.join(f.paths.userData, 'Shield', 'm-mA', 'c1', 'config.json');
  const good = readFileSync(cfg, 'utf8');
  for (const bad of [{ clipboardGuard: 'false' }, { downloadGuard: 1 }, { watchedDirs: {} }, { watchedDirs: [{ id: 'w-1', path: 5 }] }, { watchedDirs: [null] }, { shortcut: 'Ctrl+V' }]) {
    const text = JSON.stringify({ ...JSON.parse(good), ...bad });
    fsx.writeFileSync(cfg, text);
    const snap = await f.invoke('snapshot');
    assert.ok(snap.issues.some(x => x.area === 'config' && x.code === 'CONFIG_UNREADABLE'), JSON.stringify(bad));
    assert.equal(snap.toggles.clipboardGuard, false);
    assert.equal((await set({ downloadGuard: true })).error, 'CONFIG_UNREADABLE');
    assert.equal(readFileSync(cfg, 'utf8'), text, '손상된 원본을 덮어썼다');
  }
});

test('bridge 검사: 다른 칸의 검사는 엔진에 취소를 넘기지 않고, 격리 시간 초과는 원본이 같은 새 항목으로만 판정한다', async () => {
  let release;
  const hash = 'd'.repeat(64);
  const vault = [{ id: 'old', name: 'bad.exe', originalSha256: hash }];
  let afterTimeout = [];
  const f = fakeBridge({
    run: q => (q.op === 'vault-list' ? { ok: true, items: vault, otherCompartments: 0 } : undefined),
    scan: async q => {
      if (q.op === 'vuln-secrets') { await new Promise(r => { release = r; }); return undefined; }
      // 엔진은 실제로 이 기계의 경로를 준다(Windows면 C:\x\bad.exe). bridge가 path.basename으로 이름을 대조하므로 리눅스 CI에서도 기계 경로 꼴로 준다
      if (q.op === 'scan-path') return { ok: true, items: [{ status: 'danger', code: 'MALWARE_SUSPECT', name: 'bad.exe', path: path.join(path.parse(process.cwd()).root, 'x', 'bad.exe'), identity: { fullSha256: hash } }] };
      if (q.op === 'quarantine') { vault.push(...afterTimeout); throw Object.assign(new Error('t'), { code: 'TIMEOUT' }); }
      return undefined;
    },
    pickPath: async () => tdir(),
  });
  const start = async mode => f.invoke('scan-path', { action: 'start', pickId: (await f.invoke('scan-path', { action: 'pick', kind: 'any' })).pickId, mode });
  const s = await start('secrets');
  await waitMs(20);
  f.st.account = { memberHash: 'mA', compartmentId: 'c2' };
  assert.equal((await f.invoke('scan-path', { action: 'cancel', scanId: s.scanId })).error, 'SCAN_NOT_FOUND');
  assert.equal(f.ops('scan-cancel').length, 0, '다른 칸의 검사 취소를 엔진에 넘겼다');
  assert.deepEqual(await f.invoke('scan-path', { action: 'cancel', scanId: 's-unknown' }), { ok: true, cancelled: false });
  f.st.account = { memberHash: 'mA', compartmentId: 'c1' };
  assert.deepEqual(await f.invoke('scan-path', { action: 'cancel', scanId: s.scanId }), { ok: true, cancelled: true });
  assert.deepEqual(f.ops('scan-cancel').map(q => q.scanId), [s.scanId]);
  release();
  await f.b.waitScans();

  await start('yara');
  await f.b.waitScans();
  const id = f.sent.at(-1)[1].findings[0].findingId;
  const act = () => f.invoke('quarantine-act', { action: 'quarantine', targetId: id });
  // 이름 · 해시가 같은 옛 항목은 이번 격리의 증거가 아니다
  assert.deepEqual(await act(), { ok: false, error: 'OPERATION_UNCONFIRMED', targetId: null, inVault: false });
  afterTimeout = [{ id: 'x1', name: 'bad.exe', originalSha256: 'e'.repeat(64) }];
  assert.equal((await act()).inVault, false, '이름만 같은 다른 파일');
  // 아직 진행 중인 표식이 있으면 없다고 단정하지 않는다
  fsx.mkdirSync(vaultDir(f.paths, 'quarantine.ops'), { recursive: true });
  fsx.writeFileSync(vaultDir(f.paths, 'quarantine.ops', 'a.op'), JSON.stringify({ pid: process.pid }));
  afterTimeout = [];
  assert.equal((await act()).inVault, null);
  afterTimeout = [{ id: 'x2', name: 'bad.exe', originalSha256: hash }];
  assert.deepEqual(await act(), { ok: false, error: 'OPERATION_UNCONFIRMED', targetId: 'x2', inVault: true });
  // 원본 해시는 화면으로 내보내지 않는다
  assert.ok(!JSON.stringify([await f.invoke('snapshot'), await f.invoke('quarantine-act', { action: 'list' })]).includes(hash));
});

test('bridge 감시: 폴더 감시를 끄거나 빼면 예약된 확인과 진행 중 검사를 멈추고 알리지 않는다', async () => {
  const dir = tdir();
  let fire = null, closed = 0, gate = null;
  const f = fakeBridge({
    scan: async q => { if (q.op === 'scan-path') { await new Promise(r => { gate = r; }); return { ok: true, items: [{ status: 'danger', code: 'X', name: 'a.exe', path: path.join(dir, 'a.exe') }] }; } return undefined; },
    pickPath: async () => dir, watch: (_d, _o, cb) => { fire = cb; return { close() { closed++; }, on() {} }; },
  });
  const set = config => f.invoke('config-and-bundles', { action: 'set-config', config });
  const pick = await f.invoke('scan-path', { action: 'pick', kind: 'dir' });
  assert.equal((await set({ downloadGuard: true, watchedDirPickId: pick.pickId })).ok, true);
  fsx.writeFileSync(path.join(dir, 'a.exe'), 'x');
  // 확인 타이머(500ms)가 돌기 전에 끈다
  fire('rename', 'a.exe');
  assert.equal((await set({ downloadGuard: false })).ok, true);
  assert.equal(closed, 1);
  await waitMs(1300);
  assert.equal(f.ops('scan-path').length, 0, '끈 폴더의 검사가 뒤늦게 돌았다');
  // 검사가 도는 중에 폴더를 빼면 그 검사를 취소하고 결과를 알리지 않는다
  assert.equal((await set({ downloadGuard: true })).ok, true);
  fire('rename', 'a.exe');
  for (let i = 0; i < 60 && !gate; i++) await waitMs(50);
  assert.ok(gate, '감시 검사가 시작되지 않았다');
  const id = (await f.invoke('snapshot')).watchedDirs[0].id;
  assert.equal((await set({ watchedDirRemoveId: id })).ok, true);
  assert.deepEqual(f.ops('scan-cancel').map(q => q.scanId), f.ops('scan-path').map(q => q.scanId));
  gate();
  await waitMs(30);
  assert.ok(!f.sent.some(([c]) => c === 'synk:shield-alert'), '뺀 폴더의 결과를 알렸다');
});

test('updater: 서명 메타를 남겨 다시 시작한 뒤에도 확인하고, 깨진 설치본 · 기록을 조용히 넘기지 않으며, 다시 설치 실패가 쓰던 본문을 지우지 않는다', async () => {
  const { publicKey, make } = signer();
  const dir = tdir(), statePath = path.join(dir, 'bundles.json');
  const now = () => Date.parse('2026-12-10T00:00:00Z');
  const open = (keys = [publicKey]) => updaterMod.createUpdater({ dir, publicKeys: keys, now });
  const first = make('osv-index', '2026.12.10', osv(1));
  assert.equal((await open().apply('osv-index', ...first)).code, 'UPDATED');
  const good = JSON.parse(readFileSync(statePath, 'utf8'));
  for (const k of ['signature', 'keyId', 'version', 'expiresAt', 'sha256']) assert.equal(typeof good['osv-index'][k], 'string', k);
  // 새 인스턴스(재시작)
  assert.equal(open().status()['osv-index'].status, 'ok');
  assert.ok(open().payloadPath('osv-index'));
  // 기록과 본문을 함께 바꿔치기해도 서명이 맞지 않으면 쓰지 않는다
  const evil = Buffer.from(osv(9)), evilSha = shaOf(evil), evilFile = `osv-index-2026.12.10-${evilSha.slice(0, 8)}.bundle`;
  fsx.writeFileSync(path.join(dir, evilFile), evil);
  const put = rec => fsx.writeFileSync(statePath, JSON.stringify({ 'osv-index': rec }));
  for (const [label, rec] of [['본문 · 해시 교체', { ...good['osv-index'], sha256: evilSha, file: evilFile }], ['만료일 연장', { ...good['osv-index'], expiresAt: '2099-01-01T00:00:00Z' }], ['열쇠 표시 교체', { ...good['osv-index'], keyId: '0'.repeat(16) }]]) {
    put(rec);
    const st = open().status()['osv-index'];
    assert.deepEqual([st.integrityFailed, st.status, st.source], [true, 'corrupt', 'none'], label);
    assert.equal(open().payloadPath('osv-index'), null, label);
  }
  fsx.writeFileSync(statePath, JSON.stringify(good));
  // 더는 믿지 않는 열쇠로 서명된 설치본
  assert.equal(open([crypto.generateKeyPairSync('ed25519').publicKey]).status()['osv-index'].integrityFailed, true);
  // 모양이 틀린 기록은 「설치 안 됨」이 아니다: 옛 버전이 들어오지 못한다
  const older = make('osv-index', '2026.12.1', osv(2));
  for (const bad of [null, {}, [], 'x', { ...good['osv-index'], version: null }, { ...good['osv-index'], signature: undefined }, { ...good['osv-index'], file: '../x.bundle' }]) {
    const text = JSON.stringify({ 'osv-index': bad });
    fsx.writeFileSync(statePath, text);
    assert.equal((await open().apply('osv-index', ...older)).error, 'BUNDLE_STATE_UNREADABLE', text.slice(0, 80));
    assert.equal(open().status()['osv-index'].status, 'unreadable');
    assert.equal(readFileSync(statePath, 'utf8'), text);
  }
  fsx.writeFileSync(statePath, JSON.stringify(good));
  // 같은 버전 · 같은 해시 다시 설치(적용본 만료 등)에서 기록 쓰기가 실패해도 쓰던 본문은 남는다
  const later = () => Date.parse('2027-01-20T00:00:00Z');
  const renewed = make('osv-index', '2026.12.10', osv(1), { expiresAt: '2027-06-01T00:00:00Z' });
  const u = updaterMod.createUpdater({ dir, publicKeys: [publicKey], now: later });
  const body = path.join(dir, good['osv-index'].file), realRename = fsx.renameSync;
  fsx.renameSync = (a, b) => { if (b === statePath) throw Object.assign(new Error('denied'), { code: 'EPERM' }); return realRename(a, b); };
  try { assert.equal((await u.apply('osv-index', ...renewed)).error, 'BUNDLE_WRITE_FAILED'); } finally { fsx.renameSync = realRename; }
  assert.equal(readFileSync(body, 'utf8'), osv(1), '쓰던 본문이 지워졌다');
  assert.equal(u.status()['osv-index'].status, 'ok');
  assert.ok(!readdirSync(dir).some(n => n.endsWith('.tmp')), readdirSync(dir).join());
  assert.equal((await u.apply('osv-index', ...renewed)).code, 'UPDATED');
  assert.equal(u.status()['osv-index'].stale, false);
  // 깨진 본문은 화면의 미확인 항목과 갱신 안내까지 올라간다
  fsx.writeFileSync(body, 'tampered');
  const f = fakeBridge({ updater: u });
  const snap = await f.invoke('snapshot');
  assert.ok(snap.issues.some(x => x.area === 'bundle-osv-index' && x.code === 'BUNDLE_INTEGRITY_FAILED' && x.status === 'unknown'));
  assert.equal(snap.bundleStale, true);
  assert.ok(app.normalizeSnapshot(snap).rows.apps.some(r => r.code === 'BUNDLE_INTEGRITY_FAILED' && r.title === SUPPORT.sections.apps.cve));
});

test('JS 폴백: strict 조각 수 · 번호 혼용 거부, callId만 줘도 strict, 긴 숫자 목록도 선형 시간', async () => {
  const fb = await import(new URL('../experiences/synk-shield/js/shield-pii-fallback.mjs', import.meta.url));
  const m = fb.run({ op: 'pii-mask', mode: 'strict', segments: ['연락처 010-1111-2222', '메일 a@b.example.com'] });
  const un = q => fb.run({ op: 'pii-unmask', handle: m.handle, callId: m.callId, ...q });
  for (const mode of ['strict', undefined]) {
    for (const bad of [{ segments: [m.segments[0]] }, { segments: [...m.segments, 'x'] }, { segments: [] }, { segments: [m.segments[1]], segment: 1 }, { text: m.segments[0] }, { text: m.segments[0], segment: 2 }]) {
      assert.equal(un({ mode, ...bad }).error, 'EGRESS_UNMASK_FAILED', `${mode} ${JSON.stringify(Object.keys(bad))}`);
    }
    assert.equal(un({ mode, text: m.segments[1], segment: 1 }).text, '메일 a@b.example.com');
    assert.deepEqual(un({ mode, segments: m.segments }).segments, ['연락처 010-1111-2222', '메일 a@b.example.com']);
    assert.deepEqual(un({ mode, segments: [m.segments[1], m.segments[0]] }).fallbackSegments, [0, 1], '차례가 바뀌면 원문으로');
  }
  fb.run({ op: 'pii-clear', handle: m.handle });
  // 10자리 숫자가 줄줄이 이어진 큰 글(앞 글 전체를 복사하면 수십 초가 걸린다)
  const many = Array.from({ length: 30_000 }, (_, i) => String(1_000_000_000 + i * 7)).join(' ');
  const t0 = Date.now();
  fb.findChecksum(many);
  const spaced = `${' '.repeat(200_000)}${'900101 1234567 '.repeat(2000)}`;
  fb.findChecksum(spaced);
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0}ms`);
  const ctx = `${'가'.repeat(50)}사업자 번호는 2208162517 입니다`;
  assert.equal(fb.findChecksum(ctx).filter(h => h.kind === 'bizno').length, 1, '앞 20자 문맥은 그대로 본다');
});

// 솔리오 「내 모티프」 UI 모델(solio-motif-model.mjs), 뷰(solio-motif-view.mjs), CSS, 배선 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MOTIF_CATEGORIES,
  MOTIF_CORE_FIELDS,
  MOTIF_TABS,
  buildMotifScene,
  motifCodeSay,
  motifSettingsRow,
} from '../renderer/solio-motif-model.mjs';
import { buildCommandPalette, buildOneclickCockpit } from '../renderer/solio-oneclick-hub.mjs';

const BANNED_UI = /[·—]|Claude\s*Code/i;

function makeSampleSnapshot(overrides = {}) {
  return {
    ok: true,
    compartment_id: 'personal',
    memory_version: 3,
    wipe_epoch: 0,
    pending_wipe: null,
    age_status: 'adult',
    minor_relocked: false,
    pending_under_14_confirm: false,
    storage_frozen_under_14: false,
    access_quarantined: false,
    sensitive_derived_consent: true,
    destination_sensitive_consents: { claude_cli: { consented: true } },
    company_sync_enabled: false,
    active_category_id: 'work_chief',
    category_chosen: true,
    honorific: 'polite',
    confirm_seq: 1,
    card_checkpoint_id: 'ckpt-0-1',
    sycophancy_frozen: false,
    locked: { global: {}, work: { brevity_density: true }, routine: {}, daily_social: {}, study: {}, creative: {} },
    effective_by_domain: {
      work: { p_long: { warmth: 0.4, directness_push: 0.78, energy: 0.52, humor: 0.25, structure_accountability: 0.82, analytical_depth: 0.8, brevity_density: 0.9 } },
      routine: { p_long: { warmth: 0.5, directness_push: 0.65, energy: 0.56, humor: 0.3, structure_accountability: 0.74, analytical_depth: 0.55, brevity_density: 0.68 } },
      daily_social: { p_long: { warmth: 0.62, directness_push: 0.38, energy: 0.4, humor: 0.36, structure_accountability: 0.34, analytical_depth: 0.48, brevity_density: 0.52 } },
      study: { p_long: { warmth: 0.46, directness_push: 0.62, energy: 0.48, humor: 0.26, structure_accountability: 0.76, analytical_depth: 0.78, brevity_density: 0.64 } },
      creative: { p_long: { warmth: 0.44, directness_push: 0.64, energy: 0.55, humor: 0.42, structure_accountability: 0.62, analytical_depth: 0.7, brevity_density: 0.65 } },
    },
    weekly_drift: { needed: false, drifts: [], summary: null },
    can_cancel_switch: false,
    pre_switch: null,
    universal_core: { answer_length: { slot_key: 'answer_length', value: '결론 3줄 요약', event_id: 'ev-1' } },
    domain_overlays: { work_finance: { industry: { slot_key: 'industry', value: 'AI 교육' } }, creative_leisure: {}, study: {}, routine_life: {}, daily_taste: {}, relation_values: {} },
    forbidden_count: 1,
    safe_boundaries: [],
    blocked_topics: [],
    quarantine: [{ id: 'q1', slot_key: 'deliverable_style', claim: '표로 정리 선호', warning_badge: true }],
    recent_receipts: [],
    next_explore: null,
    hosts: [
      { id: 'claude_cli', label: 'Claude 터미널', fileLabel: '.claude.json', status: 'delivered', statusLabel: '이번 작업에 전달됨', bound: true },
      { id: 'codex', label: 'Codex', fileLabel: '.codex/config.toml', status: 'disconnected', statusLabel: '미연결', bound: false },
    ],
    allowed_intents: ['work_biz', 'writing_shortform', 'study', 'routine_life', 'relation_philosophy'],
    ...overrides,
  };
}

test('motif UI copy and labels contain zero middle dots, em-dashes, or Claude Code strings', () => {
  for (const t of MOTIF_TABS) assert.doesNotMatch(t.label, BANNED_UI);
  for (const c of MOTIF_CATEGORIES) assert.doesNotMatch(`${c.label} ${c.desc}`, BANNED_UI);
  for (const f of MOTIF_CORE_FIELDS) assert.doesNotMatch(`${f.label} ${f.placeholder}`, BANNED_UI);
  const row = motifSettingsRow();
  assert.doesNotMatch(`${row.title} ${row.note} ${row.action.label}`, BANNED_UI);
  assert.doesNotMatch(motifCodeSay({ code: 'CAS_MISMATCH' }), BANNED_UI);
});

test('buildMotifScene respects compartment restrictions (company disables personal categories & hides personal guide domains)', () => {
  const personal = buildMotifScene({ snapshot: makeSampleSnapshot({ compartment_id: 'personal' }), tab: 'persona' });
  assert.equal(personal.categories.find(c => c.id === 'routine_coach').disabled, false);
  assert.equal(personal.guideDomains.length, 6);
  assert.equal(personal.axes.find(a => a.key === 'brevity_density').locked, true);

  const company = buildMotifScene({
    snapshot: makeSampleSnapshot({
      compartment_id: 'company',
      allowed_intents: ['work_biz', 'writing_shortform', 'study'],
    }),
    tab: 'guide',
  });
  assert.equal(company.categories.find(c => c.id === 'routine_coach').disabled, true);
  assert.equal(company.categories.find(c => c.id === 'warm_companion').disabled, true);
  assert.equal(company.categories.find(c => c.id === 'work_chief').disabled, false);
  assert.deepEqual(company.guideDomains.map(g => g.id), ['work_finance', 'creative_leisure', 'study']);
  assert.deepEqual(company.allowedIntents, ['work_biz', 'writing_shortform', 'study']);
});

test('Solio cockpit & command palette expose 내 모티프 only when motifable=true (preserving existing default tests)', () => {
  const withoutMotif = buildOneclickCockpit({ exportable: true });
  assert.ok(!withoutMotif.links.some(l => l.key === 'motif'));

  const withMotif = buildOneclickCockpit({ exportable: true, motifable: true });
  assert.ok(withMotif.links.some(l => l.key === 'motif' && l.label === '내 모티프' && l.run.key === 'motif'));

  // 12-13 메뉴 정리 1단계부터 내 모티프는 찾기에서 「내 AI 세팅」의 작은 탭(sub:motif)으로 선다(솔리오_메뉴정리_구현설계_20261213.md 3-5절 · 3-7절)
  const palOff = buildCommandPalette({ query: '모티프', motifable: false });
  assert.ok(!palOff.items.some(i => i.id === 'sub:motif'));

  const palOn = buildCommandPalette({ query: '모티프', motifable: true });
  assert.ok(palOn.items.some(i => i.id === 'sub:motif' && i.label === '내 모티프'));
});

test('CSS follows pure obsidian hairline design without glow or white floating box, and renderer wiring is present', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-motif.css', import.meta.url), 'utf8');
  assert.match(css, /background:#000/);
  assert.doesNotMatch(css, /box-shadow:[^;]*rgba\([^)]*,\s*0?\.[3-9][^)]*\)\s*0\s*0\s*[1-9]\d*px/i, 'no outer glow');

  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  const launcher = fs.readFileSync(new URL('../renderer/launcher.mjs', import.meta.url), 'utf8');
  assert.ok(html.includes('href="./solio-motif.css"'));
  assert.ok(launcher.includes('solioMotif:bridge?.solioMotif||null'));
});

test('R1 UI regressions: Korean particles, human slot labels, unified consent/wipe wording, direct adjust & receipts in view', async () => {
  const { motifRoParticle, motifSlotLabel, motifCategoryLabel } = await import('../renderer/solio-motif-model.mjs');
  assert.equal(motifRoParticle('다정한 일상 말벗'), '으로', 'CA4: 받침 ㅅ takes 으로');
  assert.equal(motifRoParticle('기본 파트너'), '로', 'CA4: no jongseong takes 로');
  assert.equal(motifCategoryLabel('neutral_default'), '기본 파트너', 'CA4: neutral_default label natural in sentences');
  assert.equal(motifSlotLabel('answer_length'), '답변 길이', 'GA13/CA7: core slot mapped to Korean label');
  assert.equal(motifSlotLabel('decision_bottleneck'), '의사결정 병목', 'GA13/CA7: overlay slot mapped to Korean label');

  const viewSrc = fs.readFileSync(new URL('../renderer/solio-motif-view.mjs', import.meta.url), 'utf8');
  assert.match(viewSrc, /최근 기억 영수증/, 'GA5: recent receipts list with per-event delete present');
  assert.match(viewSrc, /관계와 가치관 전달 허용/, 'GA4/GA6: honest ongoing destination consent wording');
  assert.match(viewSrc, /확인 즉시 외부 AI 연결 열쇠가 폐기되어/, 'GA7: honest immediate token revocation warning in wipe confirm');
  assert.match(viewSrc, /열쇠 재발급/, 'CA4/A8: unified key wording');
  assert.match(viewSrc, /원클릭 AI 연결'/, 'CA5: no MCP acronym in user heading');
  assert.match(viewSrc, /aria-pressed/, 'A6/GA10: toggle buttons expose aria-pressed');
  assert.match(viewSrc, /axis-\$\{sc\.domainId\}-\$\{ax\.key\}/, 'GA6: per-domain slider focus key');
  assert.match(viewSrc, /직접 조절/, 'GA10/CA11: weekly drift card includes 직접 조절 button');
  assert.match(viewSrc, /dataset\.fxF/, 'GA11: sliders carry focus restoration keys');
  assert.match(viewSrc, /aria-label/, 'GA12/CA8: select & +/- controls carry aria-label');
  assert.match(viewSrc, /typeof writeText === 'function'/, 'GA15/CA12: clipboard API checked before recording copy');
  assert.match(viewSrc, /성인 본인 확인/, 'GB6: age_status unknown exposes adult verification button');
});

// ── 2단계 슬라이스 C: 서버 동기화, 암호화, 원격 MCP, 실행 환경 ──

const PHASE2_FIXED = {
  syncHeading: '서버 동기화와 암호화',
  syncNote: '다른 기기에서도 같은 모티프를 이어 쓰고, 이 기기의 기억을 안전하게 잠급니다.',
  syncToggle: '서버 동기화 켜기',
  syncNowBtn: '지금 동기화',
  syncSynced: '동기화 완료',
  syncSyncing: '동기화 중',
  syncDirty: '동기화 대기 중',
  syncOff: '동기화 꺼짐',
  syncError: '동기화 오류',
  encOsSolo: '기기 암호화 단독 잠금',
  encOsDelegated: '기기 암호화 잠금 (연결된 로컬 AI에 복호화 열쇠 위임)',
  encE2e: '종단간 암호화 동기화',
  encBasic: '로컬 기본 보호',
  rotateKeyBtn: '암호화 키 다시 발급',
  e2eEnableBtn: '종단간 암호화 켜기',
  e2eDisableBtn: '종단간 암호화 끄기',
  e2eUnlockBtn: '복구 암호로 잠금 해제',
  e2ePlaceholder: '복구 암호 12자 이상을 입력해 주세요',
  e2eNotice: '종단간 암호화를 켜면 서버에서도 기억 내용을 읽지 못하며, 웹 원격 MCP 연결은 자동으로 꺼집니다.',
  remoteMcpHeading: '웹 AI 원격 MCP 연결',
  remoteMcpNote: 'Gemini 웹 커넥터 같은 원격 AI에 아래 주소와 OAuth 클라이언트 정보를 한 번 등록하면 바로 연결됩니다.',
  remoteDestGemini: 'Gemini 웹',
  remoteDestClaude: 'Claude 웹',
  remoteDestMobile: '모바일 웹',
  remoteDestCustom: '직접 연결',
  remoteDestConsent: '이 원격 AI에 관계와 가치관 전달 허용',
  remoteIssueBtn: '원격 연결 정보 발급',
  remoteCopyUrlBtn: '서버 주소 복사',
  remoteCopyIdBtn: '클라이언트 ID 복사',
  remoteCopySecretBtn: '시크릿 복사',
  remoteRevokeBtn: '원격 연결 끄기',
  remoteE2eOff: '종단간 암호화가 켜져 있어 웹 원격 MCP를 사용할 수 없습니다.',
  remoteNeedSync: '먼저 서버 동기화를 켜고 한 번 동기화하면 원격 연결 정보를 발급할 수 있습니다.',
  runtimeBundled: '실행 환경: 솔리오 내장 Node 런타임 사용 중',
  runtimeSystem: '실행 환경: 이 PC의 Node.js 사용 중',
  runtimeDev: '실행 환경: 개발용 Electron 런타임 사용 중',
  runtimeMissing: '실행 환경: Node.js가 없어 브리프 카드 복사를 안내합니다.',
};

const PHASE2_CODES = ['COMPANY_ACCESS_REVOKED', 'WIPE_EPOCH_STALE', 'SYNC_CONFLICT', 'CONFIRM_SEQ_STALE', 'CONFIRM_SEQ_CONFLICT', 'E2E_SEALED_LOCAL_ONLY', 'E2E_MODE_LOCKED', 'E2E_PASSPHRASE_REQUIRED', 'SYNC_REQUIRED', 'SENSITIVE_RAW_BLOCKED_T1', 'PAYLOAD_TOO_LARGE', 'SECURE_STORAGE_UNAVAILABLE', 'NETWORK', 'LOGIN'];

function phase2Snapshot(overrides = {}) {
  return makeSampleSnapshot({
    encryption: { status: 'os_solo', policy: 'safe_storage', local_delegated_hosts: [], kid: 'k1', e2e_enabled: false, e2e_locked: false },
    runtime_status: { source: 'bundled', ok: true, label: 'x', bundled_rejected: null },
    sync_state: { enabled: true, status: 'synced', revision: 3, mode: 'server_encrypted', last_synced_at: '2026-12-07T00:00:00Z', last_error: null, pending_remote_wipe: false },
    remote_mcp: { available: true, blocked_reason: null, items: [] },
    ...overrides,
  });
}

// 작은 가짜 DOM: 뷰가 쓰는 만큼만(태그 · .클래스 · [속성] · [속성="값"] · 자손 결합자)
function fakeDom() {
  const kebab = k => k.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
  class Node_ {
    // 마디를 견주다 깨질 때 화면 전체가 글로 풀려 node 하나가 수십 GB를 잡지 않게, 마디끼리 잇는 칸은 열거되지 않게 둔다(docs/현장노트/시험_화면확인.md)
    constructor(doc) { for (const [name, value] of Object.entries({ ownerDocument: doc, parentNode: null, childNodes: [] })) Object.defineProperty(this, name, { value, writable: true, enumerable: false, configurable: true }); }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body || n === this.ownerDocument; }
    get textContent() { return this.childNodes.map(c => c.textContent).join(''); }
    set textContent(v) { this.replaceChildren(); if (v !== '' && v != null) this.append(String(v)); }
    append(...xs) { for (const x of xs) { const n = typeof x === 'string' ? new Text_(this.ownerDocument, x) : x; if (n.parentNode) n.remove(); n.parentNode = this; this.childNodes.push(n); } }
    replaceChildren(...xs) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...xs); }
    remove() { if (this.parentNode) { this.parentNode.childNodes = this.parentNode.childNodes.filter(c => c !== this); this.parentNode = null; } }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  }
  class Text_ extends Node_ { constructor(doc, t) { super(doc); this.data = t; } get textContent() { return this.data; } set textContent(v) { this.data = String(v); } }
  class El extends Node_ {
    constructor(doc, tag) {
      super(doc);
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.listeners = new Map();
      this.value = '';
      this.disabled = false;
      this.hidden = false;
      this.open = false;
      const self = this;
      this.dataset = new Proxy({}, {
        get: (_t, k) => (typeof k === 'string' && self.attrs.has('data-' + kebab(k)) ? self.attrs.get('data-' + kebab(k)) : undefined),
        set: (_t, k, v) => { self.attrs.set('data-' + kebab(k), String(v)); return true; },
        deleteProperty: (_t, k) => { self.attrs.delete('data-' + kebab(k)); return true; },
      });
      this.classList = { contains: c => self.className.split(/\s+/).includes(c) };
    }
    get className() { return this.attrs.get('class') || ''; }
    set className(v) { this.attrs.set('class', String(v)); }
    get children() { return this.childNodes.filter(c => c instanceof El); }
    get offsetWidth() { return 0; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    hasAttribute(k) { return this.attrs.has(k); }
    addEventListener(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(f); }
    removeEventListener(t, f) { this.listeners.get(t)?.delete(f); }
    dispatch(t, e) { for (const f of [...(this.listeners.get(t) || [])]) f(e); }
    focus() { this.ownerDocument.activeElement = this; }
    scrollIntoView() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
    cloneNode() { return new El(this.ownerDocument, this.tagName); }
    matchesOne(sel) {
      const re = /([a-zA-Z][\w-]*)|\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g;
      let m; let used = 0;
      while ((m = re.exec(sel))) {
        used += m[0].length;
        if (m[1] && this.tagName !== m[1].toUpperCase()) return false;
        if (m[2] && !this.classList.contains(m[2])) return false;
        if (m[3] && this.getAttribute('id') !== m[3]) return false;
        if (m[4]) {
          if (!this.attrs.has(m[4])) return false;
          if (m[5] !== undefined && this.attrs.get(m[4]) !== m[5]) return false;
        }
      }
      return used === sel.length;
    }
    matches(sel) {
      const parts = sel.trim().split(/\s+/);
      if (!this.matchesOne(parts[parts.length - 1])) return false;
      let n = this.parentNode; let i = parts.length - 2;
      while (i >= 0 && n) { if (n instanceof El && n.matchesOne(parts[i])) i--; n = n.parentNode; }
      return i < 0;
    }
    closest(sel) { let n = this; while (n) { if (n instanceof El && n.matches(sel)) return n; n = n.parentNode; } return null; }
    querySelectorAll(sel) { const out = []; const walk = n => { for (const c of n.childNodes) { if (c instanceof El) { if (c.matches(sel)) out.push(c); walk(c); } } }; walk(this); return out; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const clipboard = { writes: [], async writeText(v) { this.writes.push(v); } };
  const doc = { activeElement: null, defaultView: { navigator: { clipboard } } };
  doc.body = new El(doc, 'body');
  doc.createElement = t => new El(doc, t);
  doc.createElementNS = (_ns, t) => { const n = new El(doc, t); n.namespaceURI = _ns; return n; };
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  doc.querySelector = sel => doc.body.querySelector(sel);
  return { doc, clipboard };
}

const tick = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

async function mountMotif({ snapshot = phase2Snapshot(), act = null, onChanged = false } = {}) {
  const { mountSolioMotif } = await import('../renderer/solio-motif-view.mjs');
  const { doc, clipboard } = fakeDom();
  const calls = [];
  const listeners = new Set();
  let cur = snapshot;
  const api = {
    snapshot: async () => cur,
    act: async (action, input) => {
      calls.push({ action, input: { ...input } });
      const r = act ? await act(action, input, cur) : { ...cur };
      if (r?.ok && r.compartment_id) { const { remote_issued: _drop, ...rest } = r; cur = rest; }
      return r;
    },
  };
  if (onChanged) {
    api.onChanged = cb => { listeners.add(cb); return () => listeners.delete(cb); };
  }
  // 본체의 변경 알림(synk:solio-motif-changed)을 흉내 낸다: 본체 상태를 바꾸고 구독자에게 알린다
  const notify = async (next) => { if (next) cur = next; for (const cb of [...listeners]) cb(); await tick(); };
  const view = mountSolioMotif({ doc, api });
  view.open();
  await tick();
  const dialog = doc.body.querySelector('dialog');
  const shell = dialog.querySelector('.sm-shell');
  const buttons = () => dialog.querySelectorAll('button');
  const findBtn = text => buttons().find(b => b.textContent.trim() === text);
  const click = async b => { assert.ok(b, 'button exists'); shell.dispatch('click', { target: b, preventDefault() {} }); await tick(); };
  const goConnect = async () => click(findBtn('AI 연결'));
  return { doc, view, dialog, calls, clipboard, findBtn, click, goConnect, text: () => dialog.textContent, api, setSnap: s => { cur = s; }, getSnap: () => cur, notify, listeners };
}

test('2단계 확정 문구표는 원문 그대로이고, 가운뎃점 줄표 Claude Code가 0건이다', async () => {
  const { MOTIF_PHASE2_TEXT, MOTIF_CODE_TEXT } = await import('../renderer/solio-motif-model.mjs');
  assert.deepEqual({ ...MOTIF_PHASE2_TEXT }, PHASE2_FIXED);
  for (const v of Object.values(MOTIF_PHASE2_TEXT)) assert.doesNotMatch(v, BANNED_UI);
  for (const code of PHASE2_CODES) {
    assert.ok(MOTIF_CODE_TEXT[code], `${code} 안내 문구가 있다`);
    assert.doesNotMatch(MOTIF_CODE_TEXT[code], BANNED_UI);
    assert.equal(motifCodeSay({ ok: false, code }), MOTIF_CODE_TEXT[code]);
  }
  for (const v of Object.values(MOTIF_CODE_TEXT)) assert.doesNotMatch(v, BANNED_UI);
  assert.equal(MOTIF_CODE_TEXT.E2E_SEALED_LOCAL_ONLY, PHASE2_FIXED.remoteE2eOff);
  assert.equal(MOTIF_CODE_TEXT.SYNC_REQUIRED, PHASE2_FIXED.remoteNeedSync);
});

test('buildMotifScene 2단계 파생 모델: 동기화 상태, 암호화 상태, 실행 환경, 원격 MCP', () => {
  const T = PHASE2_FIXED;
  const states = [
    [{ enabled: true, status: 'synced' }, T.syncSynced, 'synced'],
    [{ enabled: true, status: 'syncing' }, T.syncSyncing, 'syncing'],
    [{ enabled: true, status: 'dirty' }, T.syncDirty, 'dirty'],
    [{ enabled: true, status: 'paused' }, T.syncDirty, 'dirty'],
    [{ enabled: false, status: 'off' }, T.syncOff, 'off'],
    [{ enabled: true, status: 'error', last_error: 'NETWORK' }, T.syncError, 'error'],
    [{ enabled: true, status: 'e2e_passphrase_required' }, T.syncError, 'error'],
  ];
  for (const [ss, text, state] of states) {
    const sc = buildMotifScene({ snapshot: phase2Snapshot({ sync_state: { revision: 1, mode: 'server_encrypted', ...ss } }), tab: 'connect' });
    assert.equal(sc.syncView.statusText, text);
    assert.equal(sc.syncView.state, state);
    assert.equal(sc.syncView.enabled, ss.enabled);
  }
  const errSc = buildMotifScene({ snapshot: phase2Snapshot({ sync_state: { enabled: true, status: 'error', last_error: 'NETWORK' } }) });
  assert.match(errSc.syncView.errorText, /인터넷 연결/);
  const lockedSc = buildMotifScene({ snapshot: phase2Snapshot({ sync_state: { enabled: true, status: 'e2e_passphrase_required' } }) });
  assert.equal(lockedSc.syncView.canSyncNow, false);
  assert.equal(lockedSc.encryptionView.mode, 'unlock');
  assert.equal(lockedSc.encryptionView.actionLabel, T.e2eUnlockBtn);
  assert.equal(buildMotifScene({ snapshot: phase2Snapshot(), syncing: true }).syncView.statusText, T.syncSyncing);
  assert.equal(buildMotifScene({ snapshot: phase2Snapshot({ sync_state: { enabled: false, status: 'off' } }) }).syncView.canSyncNow, false);

  const enc = s => buildMotifScene({ snapshot: phase2Snapshot({ encryption: { status: s, e2e_enabled: s === 'e2e', e2e_locked: false } }) }).encryptionView;
  assert.equal(enc('os_solo').statusText, T.encOsSolo);
  assert.equal(enc('os_delegated').statusText, T.encOsDelegated);
  assert.equal(enc('e2e').statusText, T.encE2e);
  assert.equal(enc('basic').statusText, T.encBasic);
  assert.equal(enc('basic').canRotate, false);
  assert.equal(enc('os_solo').actionLabel, T.e2eEnableBtn);
  assert.equal(enc('os_solo').notice, T.e2eNotice);
  assert.equal(enc('e2e').actionLabel, T.e2eDisableBtn);
  assert.equal(enc('e2e').showPassInput, false);
  const both = buildMotifScene({ snapshot: phase2Snapshot({ encryption: { status: 'os_delegated', e2e_enabled: true } }) }).encryptionView;
  assert.deepEqual(both.lines, [T.encOsDelegated, T.encE2e], '로컬 위임과 종단간이 함께면 두 줄로 정직 표시');

  const rt = source => buildMotifScene({ snapshot: phase2Snapshot({ runtime_status: { source } }) }).runtimeLabel;
  assert.equal(rt('bundled'), T.runtimeBundled);
  assert.equal(rt('system'), T.runtimeSystem);
  assert.equal(rt('injected'), T.runtimeSystem);
  assert.equal(rt('electron_dev'), T.runtimeDev);
  assert.equal(rt('missing'), T.runtimeMissing);

  const remote = buildMotifScene({ snapshot: phase2Snapshot({ remote_mcp: { available: false, blocked_reason: 'e2e', items: [] } }) }).remoteMcpView;
  assert.equal(remote.blockedText, T.remoteE2eOff);
  assert.equal(remote.canIssue, false);
  const need = buildMotifScene({ snapshot: phase2Snapshot({ remote_mcp: { available: false, blocked_reason: 'sync_required', items: [] } }) }).remoteMcpView;
  assert.equal(need.blockedText, T.remoteNeedSync);
  assert.deepEqual(need.destinations.map(d => [d.id, d.label]), [['gemini_web', T.remoteDestGemini], ['claude_web', T.remoteDestClaude], ['mobile_web', T.remoteDestMobile], ['custom', T.remoteDestCustom]]);

  // 1단계 스냅샷(2단계 필드 없음)에서도 깨지지 않는다
  const legacy = buildMotifScene({ snapshot: makeSampleSnapshot() });
  assert.equal(legacy.syncView, null);
  assert.equal(legacy.encryptionView, null);
  assert.equal(legacy.remoteMcpView, null);
  assert.equal(legacy.runtimeLabel, '');
});

test('CA4: 원격 목적지별 동의 토글은 개인 칸 + 성인 + 민감 동의일 때만 활성, 목적지 키별로 따로 읽는다', () => {
  const items = [
    { tokenId: 'tokA1', clientId: 'smfc_a', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web' },
    { tokenId: 'tokB2', clientId: 'smfc_b', label: 'custom', destinationKey: 'remote_mcp:custom:tokB2' },
  ];
  const consents = { 'remote_mcp:gemini_web': { consented: true } };
  const on = buildMotifScene({ snapshot: phase2Snapshot({ remote_mcp: { available: true, items }, destination_sensitive_consents: consents }) }).remoteMcpView;
  assert.deepEqual(on.items.map(i => [i.label, i.consented, i.consentEnabled]), [['Gemini 웹', true, true], ['직접 연결', false, true]]);
  for (const bad of [{ compartment_id: 'company' }, { age_status: 'unknown' }, { minor_relocked: true }, { sensitive_derived_consent: false }]) {
    const v = buildMotifScene({ snapshot: phase2Snapshot({ remote_mcp: { available: true, items }, destination_sensitive_consents: consents, ...bad }) }).remoteMcpView;
    assert.ok(v.items.every(i => i.consentEnabled === false), JSON.stringify(bad));
  }
});

test('뷰: AI 연결 탭에 실행 환경 한 줄, 동기화와 암호화 구역, 원격 MCP 구역이 보이고 금지 문구가 0건이다', async () => {
  const m = await mountMotif();
  await m.goConnect();
  const txt = m.text();
  for (const s of [PHASE2_FIXED.runtimeBundled, PHASE2_FIXED.syncHeading, PHASE2_FIXED.syncNote, '서버 동기화 켜짐', PHASE2_FIXED.syncNowBtn, PHASE2_FIXED.syncSynced, PHASE2_FIXED.encOsSolo, PHASE2_FIXED.rotateKeyBtn, PHASE2_FIXED.e2eEnableBtn, PHASE2_FIXED.e2eNotice, PHASE2_FIXED.remoteMcpHeading, PHASE2_FIXED.remoteMcpNote, PHASE2_FIXED.remoteDestGemini, PHASE2_FIXED.remoteDestCustom, PHASE2_FIXED.remoteIssueBtn]) {
    assert.ok(txt.includes(s), `화면에 「${s}」`);
  }
  assert.doesNotMatch(txt, BANNED_UI);
  // 실행 환경 줄은 로컬 AI 연결 목록 바로 아래(같은 구역)
  const runtime = m.dialog.querySelector('.sm-runtime');
  assert.ok(runtime.parentNode.querySelector('.sm-list'), '로컬 연결 목록과 같은 구역');
  const pass = m.dialog.querySelector('.sm-pass');
  assert.equal(pass.type, 'password');
  assert.equal(pass.placeholder, PHASE2_FIXED.e2ePlaceholder);
  m.view.dispose();
});

test('뷰: 서버 동기화 토글과 지금 동기화는 setCloudSync, syncNow를 부르고 실패 응답의 동기화 오류도 표시한다', async () => {
  let mode = 'ok';
  const m = await mountMotif({
    snapshot: phase2Snapshot({ sync_state: { enabled: false, status: 'off', revision: 0 }, remote_mcp: { available: false, blocked_reason: 'sync_required', items: [] } }),
    act: async (action, input, cur) => {
      if (action === 'setCloudSync') return { ...cur, sync_state: { ...cur.sync_state, enabled: input.enabled, status: input.enabled ? 'dirty' : 'off' } };
      if (action === 'syncNow') {
        if (mode === 'fail') return { ...cur, ok: false, code: 'NETWORK', sync_state: { ...cur.sync_state, status: 'error', last_error: 'NETWORK' } };
        return { ...cur, sync_state: { ...cur.sync_state, status: 'synced', revision: 1 }, remote_mcp: { available: true, blocked_reason: null, items: [] } };
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  assert.ok(m.text().includes(PHASE2_FIXED.syncOff));
  assert.ok(m.text().includes(PHASE2_FIXED.remoteNeedSync));
  assert.equal(m.findBtn(PHASE2_FIXED.syncNowBtn).disabled, true, '꺼져 있으면 지금 동기화 불가');
  assert.equal(m.findBtn(PHASE2_FIXED.remoteIssueBtn).disabled, true, '동기화 전에는 발급 불가');
  const toggle = m.findBtn(PHASE2_FIXED.syncToggle);
  assert.equal(toggle.getAttribute('aria-checked'), 'false');
  await m.click(toggle);
  assert.deepEqual(m.calls.at(-1), { action: 'setCloudSync', input: { enabled: true, compartmentId: 'personal' } });
  assert.ok(m.text().includes(PHASE2_FIXED.syncDirty));
  assert.ok(!m.findBtn(PHASE2_FIXED.syncToggle), 'F4: 켜진 뒤에는 「켜기」 문구가 남지 않는다');
  assert.equal(m.findBtn('서버 동기화 켜짐').getAttribute('aria-checked'), 'true');
  await m.click(m.findBtn(PHASE2_FIXED.syncNowBtn));
  assert.equal(m.calls.at(-1).action, 'syncNow');
  assert.ok(m.text().includes(PHASE2_FIXED.syncSynced));
  assert.equal(m.findBtn(PHASE2_FIXED.remoteIssueBtn).disabled, false, '한 번 동기화하면 발급 가능');
  mode = 'fail';
  await m.click(m.findBtn(PHASE2_FIXED.syncNowBtn));
  assert.ok(m.text().includes(PHASE2_FIXED.syncError), '실패 응답에 실린 스냅샷으로 동기화 오류 표시');
  assert.match(m.text(), /인터넷 연결을 확인/);
  m.view.dispose();
});

test('뷰: 복구 암호는 password 칸에서 읽어 한 번만 보내고 입력 칸, 화면 상태, 장면 어디에도 평문이 남지 않는다', async () => {
  const PASS = 'correct horse battery 42';
  const seen = [];
  const sentRefs = [];
  const m = await mountMotif({
    snapshot: phase2Snapshot({ sync_state: { enabled: true, status: 'e2e_passphrase_required', mode: 'client_sealed' }, encryption: { status: 'os_solo', e2e_enabled: true, e2e_locked: true } }),
    act: async (action, input, cur) => {
      seen.push([action, input.passphrase]);
      sentRefs.push(input);
      if (action === 'unlockE2eSync') return { ...cur, sync_state: { ...cur.sync_state, status: 'synced' }, encryption: { ...cur.encryption, status: 'os_solo', e2e_enabled: true, e2e_locked: false } };
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  assert.ok(m.text().includes(PHASE2_FIXED.syncError));
  const unlock = m.findBtn(PHASE2_FIXED.e2eUnlockBtn);
  assert.ok(unlock, '잠금 해제 단추');
  // 너무 짧으면 보내지 않고 입력 칸도 비운다
  m.dialog.querySelector('.sm-pass').value = 'short';
  await m.click(unlock);
  assert.equal(seen.length, 0);
  assert.equal(m.dialog.querySelector('.sm-pass').value, '');
  assert.ok(m.text().includes('복구 암호 12자 이상을 입력해 주세요.'));

  m.dialog.querySelector('.sm-pass').value = PASS;
  await m.click(m.findBtn(PHASE2_FIXED.e2eUnlockBtn));
  assert.deepEqual(seen, [['unlockE2eSync', PASS]], '복구 암호를 정확히 한 번 보낸다');
  const passInput = m.dialog.querySelector('.sm-pass');
  assert.ok(!passInput, '해제 뒤에는 끄기 단추만 남는다');
  assert.ok(m.findBtn(PHASE2_FIXED.e2eDisableBtn));
  assert.ok(m.text().includes(PHASE2_FIXED.syncSynced));
  const domDump = JSON.stringify(m.dialog.querySelectorAll('input').map(i => i.value)) + m.text();
  assert.ok(!domDump.includes(PASS), 'DOM에 평문 없음');
  assert.ok(!JSON.stringify(sentRefs).includes(PASS), '보낸 뒤 요청 객체의 암호도 비운다');
  m.view.dispose();
});

test('뷰: 종단간 암호화 켜기와 끄기', async () => {
  const PASS = '열두자이상복구암호입니다';
  const seen = [];
  const m = await mountMotif({
    act: async (action, input, cur) => {
      seen.push([action, input.passphrase ?? null]);
      if (action === 'enableE2eSync') return { ...cur, encryption: { ...cur.encryption, status: 'e2e', e2e_enabled: true }, remote_mcp: { available: false, blocked_reason: 'e2e', items: [] } };
      if (action === 'disableE2eSync') return { ...cur, encryption: { ...cur.encryption, status: 'os_solo', e2e_enabled: false }, remote_mcp: { available: true, blocked_reason: null, items: [] } };
      if (action === 'rotateEncryptionKey') return { ...cur };
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  seen.length = 0; // AI 연결 탭 진입 때 조용히 부르는 원격 목록 읽기(F1)는 세지 않는다
  // CA4: 두 칸이 다르면 보내지 않고 두 칸 모두 비운다
  m.dialog.querySelector('.sm-pass-main').value = PASS;
  m.dialog.querySelector('.sm-pass-confirm').value = '서로다른복구암호열두자이상';
  await m.click(m.findBtn(PHASE2_FIXED.e2eEnableBtn));
  assert.equal(seen.length, 0);
  assert.equal(m.dialog.querySelector('.sm-pass-main').value, '');
  assert.equal(m.dialog.querySelector('.sm-pass-confirm').value, '');
  assert.ok(m.text().includes('복구 암호가 서로 다릅니다.'));

  m.dialog.querySelector('.sm-pass-main').value = PASS;
  m.dialog.querySelector('.sm-pass-confirm').value = PASS;
  await m.click(m.findBtn(PHASE2_FIXED.e2eEnableBtn));
  assert.deepEqual(seen.at(-1), ['enableE2eSync', PASS]);
  assert.ok(m.text().includes(PHASE2_FIXED.encE2e));
  assert.ok(m.text().includes(PHASE2_FIXED.remoteE2eOff), '종단간 암호화가 켜지면 원격 MCP 차단 안내');
  assert.equal(m.findBtn(PHASE2_FIXED.remoteIssueBtn).disabled, true);
  await m.click(m.findBtn(PHASE2_FIXED.e2eDisableBtn));
  assert.deepEqual(seen.at(-1), ['disableE2eSync', null]);
  assert.ok(m.findBtn(PHASE2_FIXED.e2eEnableBtn));
  await m.click(m.findBtn(PHASE2_FIXED.rotateKeyBtn));
  assert.notEqual(seen.at(-1)[0], 'rotateEncryptionKey', 'F6: 로컬 AI 1곳이 연결되어 있으면 먼저 확인을 받는다');
  await m.click(m.findBtn('확인하고 다시 발급'));
  assert.equal(seen.at(-1)[0], 'rotateEncryptionKey');
  assert.ok(m.text().includes('암호화 키를 다시 발급했습니다.'), 'CA1: 키 재발급 완료 안내');
  m.view.dispose();
});

test('뷰: 원격 연결 정보 발급, 각각 복사, 목적지별 동의, 끄기, 창 닫을 때 시크릿 메모리 소거', async () => {
  const SECRET = 'smfs_' + 'S'.repeat(43);
  const issuedTok = { tokenId: 'tokCL1', clientId: 'smfc_abcdef123456', label: 'claude_web', destinationKey: 'remote_mcp:claude_web', createdAt: null, lastUsedAt: null };
  const m = await mountMotif({
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp' && input.action === 'issue') {
        return {
          ...cur,
          remote_mcp: { available: true, blocked_reason: null, items: [issuedTok] },
          remote_issued: { ...issuedTok, clientSecret: SECRET, mcpUrl: 'https://workspace.synk.im/api/native/solio/motif/mcp', tokenEndpoint: 'x', resourceMetadataUrl: 'y' },
        };
      }
      if (action === 'manageRemoteMcp' && input.action === 'revoke') return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [] } };
      if (action === 'updateConsent') return { ...cur, destination_sensitive_consents: { ...cur.destination_sensitive_consents, [input.destinationId]: { consented: input.destinationConsented } } };
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  await m.click(m.findBtn(PHASE2_FIXED.remoteDestClaude));
  await m.click(m.findBtn(PHASE2_FIXED.remoteIssueBtn));
  assert.deepEqual(m.calls.at(-1), { action: 'manageRemoteMcp', input: { action: 'issue', label: 'claude_web', compartmentId: 'personal' } });
  assert.ok(m.text().includes('https://workspace.synk.im/api/native/solio/motif/mcp'), '서버 주소 1회 표시');
  assert.ok(m.text().includes('smfc_abcdef123456'), '클라이언트 ID 1회 표시');
  assert.ok(!m.text().includes(SECRET), '시크릿 원문은 화면에 그리지 않는다');
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopyUrlBtn) && m.findBtn(PHASE2_FIXED.remoteCopyIdBtn));
  await m.click(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn));
  await m.click(m.findBtn(PHASE2_FIXED.remoteCopyIdBtn));
  await m.click(m.findBtn(PHASE2_FIXED.remoteCopyUrlBtn));
  assert.deepEqual(m.clipboard.writes, [SECRET, 'smfc_abcdef123456', 'https://workspace.synk.im/api/native/solio/motif/mcp']);

  // 목적지별 동의(개인 칸 + 성인 + 민감 동의이므로 활성)
  const consent = m.findBtn(PHASE2_FIXED.remoteDestConsent);
  assert.equal(consent.disabled, false);
  assert.equal(consent.getAttribute('aria-pressed'), 'false');
  await m.click(consent);
  assert.deepEqual(m.calls.at(-1), { action: 'updateConsent', input: { destinationId: 'remote_mcp:claude_web', destinationConsented: true, compartmentId: 'personal' } });
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteDestConsent), 'F4: 허용한 뒤에는 「허용」 대신 「허용됨」으로 보인다');
  assert.equal(m.findBtn('이 원격 AI에 관계와 가치관 전달 허용됨').getAttribute('aria-pressed'), 'true');

  // 창을 닫으면 시크릿을 즉시 비우고, 다시 열어도 복사 단추와 주소가 다시 나오지 않는다
  m.view.close();
  m.clipboard.writes.length = 0;
  m.view.open();
  await tick();
  await m.goConnect();
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), '다시 열면 발급 정보가 사라졌다');
  assert.ok(!m.text().includes('https://workspace.synk.im/api/native/solio/motif/mcp'));
  assert.ok(m.text().includes('smfc_abcdef123456'), '목록의 클라이언트 ID(비밀 아님)는 남는다');
  assert.deepEqual(m.clipboard.writes, []);

  await m.click(m.findBtn(PHASE2_FIXED.remoteRevokeBtn));
  assert.deepEqual(m.calls.at(-1), { action: 'manageRemoteMcp', input: { action: 'revoke', tokenId: 'tokCL1', compartmentId: 'personal' } });
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteRevokeBtn));
  m.view.dispose();
});

test('뷰: 발급 응답의 시크릿은 스냅샷 상태에 남지 않고, 칸을 바꾸면 발급 정보도 버린다', async () => {
  const SECRET = 'smfs_secretsecretsecret';
  let issueResponse = null;
  const m = await mountMotif({
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp' && input.action === 'issue') {
        issueResponse = { ...cur, remote_mcp: { available: true, items: [{ tokenId: 'tokGM1', clientId: 'smfc_1', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web' }] }, remote_issued: { tokenId: 'tokGM1', clientId: 'smfc_1', label: 'gemini_web', clientSecret: SECRET, mcpUrl: 'https://workspace.synk.im/m' } };
        return issueResponse;
      }
      if (action === 'setCompartment') {
        return { ...cur, compartment_id: input.compartmentId, allowed_intents: ['work_biz', 'writing_shortform', 'study'] };
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  await m.click(m.findBtn(PHASE2_FIXED.remoteIssueBtn));
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn));
  assert.ok(issueResponse && !('remote_issued' in issueResponse) && !JSON.stringify(issueResponse).includes(SECRET), '뷰가 스냅샷으로 보관하는 응답 객체에서 시크릿을 떼어 냈다');
  await m.click(m.findBtn('회사'));
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), '칸을 바꾸면 발급 정보를 버린다');
  assert.doesNotMatch(m.text(), BANNED_UI);
  m.view.dispose();
});

test('뷰 원천과 CSS: 2단계 구역이 확정 문구를 모델에서 받아 쓰고, 390px 줄바꿈 규칙이 있다', () => {
  const viewSrc = fs.readFileSync(new URL('../renderer/solio-motif-view.mjs', import.meta.url), 'utf8');
  assert.match(viewSrc, /type = 'password'/);
  assert.match(viewSrc, /dropRemoteCred\(\);\s*st = freshState\(\);\s*kit\.render\(null\)/, '닫을 때 시크릿 소거');
  assert.doesNotMatch(viewSrc, /dataset\.fxF\s*=\s*['"`]e2e/, '복구 암호 칸은 장면 필드 수집(data-fx-f)에 들어가지 않는다');
  const css = fs.readFileSync(new URL('../renderer/solio-motif.css', import.meta.url), 'utf8');
  assert.match(css, /word-break:keep-all;overflow-wrap:break-word/);
  assert.match(css, /\.sm-cred-val\{[^}]*overflow-wrap:anywhere/);
  for (const m of css.matchAll(/box-shadow:([^;}]*)/gi)) assert.match(m[1], /inset/, '바깥 글로우 없음(안쪽 1px 헤어라인만)');
  for (const m of css.matchAll(/background:\s*(#[0-9a-f]{3,6}|rgba?\([^)]*\))/gi)) {
    assert.doesNotMatch(m[1], /^#fff/i, '흰 요약판 없음');
  }
});

test('UI 2단계 교차 검수 회귀(A1~A3, CA3, CA7~CA9): 폐기·실패 시 시크릿 정합성, 세대 역전 방지, 미등록 오류 문구 폴백', async () => {
  const SECRET = 'smfs_regression_secret_123456';
  const tok = { tokenId: 'tokREG1', clientId: 'smfc_reg1', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web' };
  let failRevoke = true;
  const syncWaiters = [];
  const m = await mountMotif({
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp' && input.action === 'issue') {
        return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [tok] }, remote_issued: { ...tok, clientSecret: SECRET, mcpUrl: 'https://workspace.synk.im/m' } };
      }
      if (action === 'manageRemoteMcp' && input.action === 'revoke') {
        if (failRevoke) return { ok: false, code: 'NETWORK' };
        return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [] } };
      }
      if (action === 'finalizeWipe') {
        return { ...cur, pending_wipe: false, remote_mcp: { available: false, blocked_reason: 'sync_required', items: [] } };
      }
      if (action === 'syncNow') {
        // 응답마다 따로 풀 수 있게 대기열에 둔다. 첫 응답은 눈에 띄는 오류 상태를 싣는다
        const n = syncWaiters.length;
        return new Promise(r => {
          syncWaiters.push(() => r(n === 0
            ? { ...cur, sync_state: { ...cur.sync_state, status: 'error', last_error: 'NETWORK' } }
            : { ...cur, sync_state: { ...cur.sync_state, status: 'synced', last_error: null } }));
        });
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  await m.click(m.findBtn(PHASE2_FIXED.remoteIssueBtn));
  assert.ok(m.text().includes('시크릿 (지금 복사해 두세요. 창을 닫거나 칸을 바꾸면 지워집니다)'), 'CA3/F3: 1회 복사 안내');

  // A2: revoke 실패 시 시크릿 복사 단추가 유지된다
  await m.click(m.findBtn(PHASE2_FIXED.remoteRevokeBtn));
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), 'A2: 실패한 폐기에서 시크릿을 조기 소거하지 않는다');

  // A1: 스냅샷 갱신에서 토큰이 사라지면(예: finalizeWipe 또는 다른 계정 스냅샷) 발급 정보와 시크릿이 즉시 소거된다
  failRevoke = false;
  await m.click(m.findBtn(PHASE2_FIXED.remoteRevokeBtn));
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), 'A1: 실제 폐기 성공 뒤 즉시 소거');

  // A1 순수 모델: remote_mcp.available=false 또는 items에 없는 tokenId면 issuedView=null
  const staleModel = buildMotifScene({
    snapshot: phase2Snapshot({ remote_mcp: { available: true, items: [] } }),
    remoteIssued: { compartmentId: 'personal', tokenId: 'tokGONE', label: 'gemini_web', mcpUrl: 'https://x', clientId: 'c', hasSecret: true },
  });
  assert.equal(staleModel.remoteMcpView.issued, null);

  // CA8/CA9: locked 사유와 알 수 없는 오류 코드 폴백
  const lockedRemote = buildMotifScene({ snapshot: phase2Snapshot({ remote_mcp: { available: false, blocked_reason: 'locked', items: [] } }) }).remoteMcpView;
  assert.ok(lockedRemote.blockedText.includes('연령 보호'));
  const unknownErr = buildMotifScene({ snapshot: phase2Snapshot({ sync_state: { enabled: true, status: 'error', last_error: 'SOME_UNKNOWN_CODE' } }) }).syncView;
  assert.ok(unknownErr.errorText.length > 0, 'CA9: 미등록 오류 코드도 안내 문구를 남긴다');

  // A3: syncNow 대기 중 창을 닫았다가 다시 열어도 이전 호출 반환이 새 창의 상태를 덮어쓰지 않는다
  await m.click(m.findBtn(PHASE2_FIXED.syncNowBtn));
  assert.equal(syncWaiters.length, 1);
  m.view.close();
  m.view.open();
  await tick();
  await m.goConnect();
  // 새 창에서 다시 지금 동기화를 눌러 대기(바쁨, 동기화 중) 상태로 둔다
  await m.click(m.findBtn(PHASE2_FIXED.syncNowBtn));
  assert.equal(syncWaiters.length, 2);
  const statusNow = () => m.dialog.querySelector('.sm-sync-status');
  assert.equal(statusNow().textContent, PHASE2_FIXED.syncSyncing);
  assert.equal(m.findBtn('닫기').disabled, true, '새 창은 바쁨 상태');
  // 이전 창의 늦은 응답(동기화 오류)을 풀어도 새 창의 상태 글과 바쁨은 그대로다
  syncWaiters[0]();
  await tick();
  assert.equal(m.view.isOpen(), true);
  assert.equal(statusNow().textContent, PHASE2_FIXED.syncSyncing, 'A3: 늦은 응답이 새 창의 동기화 상태 글을 덮지 않는다');
  assert.equal(statusNow().dataset.syncState, 'syncing');
  assert.ok(!m.text().includes(PHASE2_FIXED.syncError), 'A3: 늦은 오류 응답이 새 창에 보이지 않는다');
  assert.ok(!m.text().includes('인터넷 연결을 확인'));
  assert.equal(m.findBtn('닫기').disabled, true, 'A3: 늦은 응답이 새 창의 바쁨(busy)을 풀지 않는다');
  assert.equal(m.findBtn(PHASE2_FIXED.syncNowBtn).disabled, true);
  // 새 창 자신의 응답이 오면 그때 풀린다
  syncWaiters[1]();
  await tick();
  assert.equal(statusNow().textContent, PHASE2_FIXED.syncSynced);
  assert.equal(m.findBtn('닫기').disabled, false);
  m.view.dispose();
});

test('A1 + onChanged: 토큰이 빠진 스냅샷 알림이면 시크릿 복사 단추가 바로 사라지고, 복구 암호 입력 중 알림은 입력 값을 지우지 않는다', async () => {
  const SECRET = 'smfs_onchanged_secret_0001';
  const tok = { tokenId: 'tokOC1', clientId: 'smfc_oc1', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web' };
  const m = await mountMotif({
    onChanged: true,
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp' && input.action === 'issue') {
        return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [tok] }, remote_issued: { ...tok, clientSecret: SECRET, mcpUrl: 'https://workspace.synk.im/m' } };
      }
      if (action === 'manageRemoteMcp') return { ...cur };
      return { ok: false, code: 'VALUE' };
    },
  });
  assert.equal(m.listeners.size, 1, '창을 열면 변경 알림을 구독한다');
  await m.goConnect();
  await m.click(m.findBtn(PHASE2_FIXED.remoteIssueBtn));
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn));

  // 복구 암호 칸에 초점을 두고 입력하던 중 다른 기기에서 토큰을 끈 변경 알림이 온다
  const PASS = '입력중인복구암호열두자이상';
  const main = m.dialog.querySelector('.sm-pass-main');
  main.focus();
  main.value = PASS;
  m.dialog.querySelector('.sm-pass-confirm').value = PASS;
  await m.notify({ ...m.getSnap(), remote_mcp: { available: true, blocked_reason: null, items: [] } });
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), 'A1: 토큰이 빠진 스냅샷이면 시크릿 복사 단추가 바로 사라진다');
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteRevokeBtn), '목록도 새 스냅샷으로 바뀐다');
  assert.ok(!m.text().includes('https://workspace.synk.im/m'));
  const mainAfter = m.dialog.querySelector('.sm-pass-main');
  assert.equal(mainAfter.value, PASS, '입력 중인 복구 암호 칸 값은 지우지 않는다');
  assert.equal(m.dialog.querySelector('.sm-pass-confirm').value, PASS);
  assert.equal(m.doc.activeElement, mainAfter, '초점도 복구 암호 칸에 남는다');
  m.view.dispose();
  assert.equal(m.listeners.size, 0, '닫으면 구독을 푼다');
});

test('F1: AI 연결 탭에 들어가면 manageRemoteMcp list를 조용히 한 번 불러 다른 기기에서 발급한 연결이 목록에 보인다', async () => {
  const other = { tokenId: 'tokOTHER1', clientId: 'smfc_other_device_01', label: 'claude_web', destinationKey: 'remote_mcp:claude_web' };
  let listCalls = 0;
  const m = await mountMotif({
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp' && input.action === 'list') {
        listCalls++;
        return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [other] } };
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  assert.equal(listCalls, 0, '처음 탭(성격과 카테고리)에서는 부르지 않는다');
  await m.goConnect();
  assert.equal(listCalls, 1);
  assert.deepEqual(m.calls.at(-1), { action: 'manageRemoteMcp', input: { action: 'list', compartmentId: 'personal' } });
  assert.ok(m.text().includes('smfc_other_device_01'), '다른 기기 토큰이 목록에 보인다');
  assert.ok(m.findBtn(PHASE2_FIXED.remoteRevokeBtn));
  assert.equal(m.findBtn('닫기').disabled, false, '조용한 읽기는 바쁨으로 남지 않는다');
  assert.equal(m.dialog.querySelector('.oss-live').textContent, '', '안내를 띄우지 않는다');
  // 같은 탭을 다시 눌러도 다시 부르지 않고, 다른 탭에 갔다 오면 한 번 더 부른다
  await m.goConnect();
  assert.equal(listCalls, 1);
  await m.click(m.findBtn('나 설명서'));
  await m.goConnect();
  assert.equal(listCalls, 2);
  m.view.dispose();

  // 동기화 꺼짐, 종단간(client_sealed)에서는 부르지 않는다
  for (const snapshot of [
    phase2Snapshot({ sync_state: { enabled: false, status: 'off', mode: 'server_encrypted' }, remote_mcp: { available: false, blocked_reason: 'sync_required', items: [] } }),
    phase2Snapshot({ sync_state: { enabled: true, status: 'synced', mode: 'client_sealed' }, encryption: { status: 'e2e', e2e_enabled: true, e2e_locked: false }, remote_mcp: { available: false, blocked_reason: 'e2e', items: [] } }),
  ]) {
    const q = await mountMotif({ snapshot });
    await q.goConnect();
    assert.ok(!q.calls.some(c => c.action === 'manageRemoteMcp'), JSON.stringify(snapshot.sync_state));
    q.view.dispose();
  }

  // 실패 응답은 조용히 넘긴다
  const f = await mountMotif({ act: async () => ({ ok: false, code: 'NETWORK' }) });
  await f.goConnect();
  assert.equal(f.calls.at(-1).input.action, 'list');
  assert.ok(!f.text().includes('인터넷 연결을 확인'), '조용한 읽기 실패는 안내하지 않는다');
  assert.ok(f.text().includes(PHASE2_FIXED.syncSynced));
  f.view.dispose();
});

test('F4: 켜진 동기화와 허용된 원격 동의는 상태를 말하는 문구로 보이고, 확정 문구표는 그대로다', async () => {
  const { buildMotifSyncView, MOTIF_PHASE2_TEXT } = await import('../renderer/solio-motif-model.mjs');
  assert.equal(MOTIF_PHASE2_TEXT.syncToggle, '서버 동기화 켜기');
  assert.equal(MOTIF_PHASE2_TEXT.remoteDestConsent, '이 원격 AI에 관계와 가치관 전달 허용');
  assert.equal(buildMotifSyncView(phase2Snapshot()).toggleLabel, '서버 동기화 켜짐');
  assert.equal(buildMotifSyncView(phase2Snapshot({ sync_state: { enabled: false, status: 'off' } })).toggleLabel, '서버 동기화 켜기');

  const items = [
    { tokenId: 'tokA1', clientId: 'smfc_a', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web' },
    { tokenId: 'tokB2', clientId: 'smfc_b', label: 'claude_web', destinationKey: 'remote_mcp:claude_web' },
  ];
  const m = await mountMotif({
    snapshot: phase2Snapshot({ remote_mcp: { available: true, blocked_reason: null, items }, destination_sensitive_consents: { 'remote_mcp:gemini_web': { consented: true } } }),
  });
  await m.goConnect();
  const on = m.findBtn('이 원격 AI에 관계와 가치관 전달 허용됨');
  const off = m.findBtn('이 원격 AI에 관계와 가치관 전달 허용');
  assert.ok(on && off);
  assert.equal(on.getAttribute('aria-pressed'), 'true');
  assert.equal(off.getAttribute('aria-pressed'), 'false');
  assert.equal(on.getAttribute('aria-label'), 'Gemini 웹 이 원격 AI에 관계와 가치관 전달 허용');
  assert.doesNotMatch(m.text(), BANNED_UI);
  m.view.dispose();
});

test('F5: 원격 목록의 동의 칩은 고를 수 있을 때만 보이고, 5개를 채우면 한도 안내 한 줄, 잠김은 잠김 안내', async () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ tokenId: `tokFIVE${i}`, clientId: `smfc_five_${i}`, label: 'custom', destinationKey: `remote_mcp:custom:tokFIVE${i}` }));
  const LIMIT = '원격 연결은 최대 5개까지 발급할 수 있습니다.';
  // 민감 동의가 꺼져 있으면 칩을 아예 그리지 않는다(막힌 칩을 이유 없이 두지 않는다)
  const m = await mountMotif({ snapshot: phase2Snapshot({ sensitive_derived_consent: false, remote_mcp: { available: true, blocked_reason: null, items: five } }) });
  await m.goConnect();
  assert.ok(!m.dialog.querySelectorAll('.sm-remote button').some(b => b.dataset.fxAct === 'toggle-dest-consent'), '동의 칩 0개');
  assert.equal(m.dialog.querySelectorAll('.sm-remote-list li').length, 5);
  assert.equal(m.findBtn(PHASE2_FIXED.remoteIssueBtn).disabled, true);
  assert.equal(m.text().split(LIMIT).length - 1, 1, '한도 안내는 한 줄');
  m.view.dispose();

  const model = (over) => buildMotifScene({ snapshot: phase2Snapshot(over) }).remoteMcpView;
  assert.equal(model({ remote_mcp: { available: true, items: five } }).limitText, LIMIT);
  assert.equal(model({ remote_mcp: { available: true, items: five.slice(0, 4) } }).limitText, '');
  assert.equal(model({ remote_mcp: { available: true, items: five.slice(0, 4) } }).canIssue, true);

  // 개인 칸 + 성인 + 민감 동의면 칩이 보인다
  const ok = await mountMotif({ snapshot: phase2Snapshot({ remote_mcp: { available: true, blocked_reason: null, items: five.slice(0, 2) } }) });
  await ok.goConnect();
  assert.equal(ok.dialog.querySelectorAll('.sm-remote button').filter(b => b.dataset.fxAct === 'toggle-dest-consent').length, 2);
  assert.ok(!ok.text().includes(LIMIT));
  ok.view.dispose();

  // 본체가 잠김 상태로 available=false, blocked_reason='locked'를 돌려주면 잠김 안내와 발급 막힘
  const locked = await mountMotif({
    act: async (action, input, cur) => (action === 'manageRemoteMcp' && input.action === 'list'
      ? { ...cur, remote_mcp: { available: false, blocked_reason: 'locked', items: [] } }
      : { ok: false, code: 'VALUE' }),
  });
  await locked.goConnect();
  assert.ok(locked.text().includes('통째 삭제 유예나 연령 보호 상태라 원격 연결을 사용할 수 없습니다.'));
  assert.ok(!locked.text().includes(PHASE2_FIXED.remoteNeedSync), '잠김을 동기화 필요로 잘못 말하지 않는다');
  assert.equal(locked.findBtn(PHASE2_FIXED.remoteIssueBtn).disabled, true);
  locked.view.dispose();
});

test('F6: 로컬 AI가 연결되어 있으면 암호화 키 다시 발급 전에 확인을 받고, 0곳이면 바로 실행한다', async () => {
  const rotateAct = async (action, input, cur) => (action === 'rotateEncryptionKey' ? { ...cur } : { ok: false, code: 'VALUE' });
  const hosts = [
    { id: 'claude_cli', label: 'Claude 터미널', fileLabel: '.claude.json', status: 'connected', statusLabel: '연결됨', bound: true },
    { id: 'codex', label: 'Codex', fileLabel: '.codex/config.toml', status: 'delivered', statusLabel: '이번 작업에 전달됨', bound: true },
    { id: 'gemini_cli', label: 'Gemini 터미널', fileLabel: '.gemini/settings.json', status: 'disconnected', statusLabel: '미연결', bound: false },
  ];
  const m = await mountMotif({ snapshot: phase2Snapshot({ hosts }), act: rotateAct });
  await m.goConnect();
  const rotates = () => m.calls.filter(c => c.action === 'rotateEncryptionKey').length;
  await m.click(m.findBtn(PHASE2_FIXED.rotateKeyBtn));
  assert.equal(rotates(), 0, '확인 전에는 보내지 않는다');
  assert.ok(m.text().includes('암호화 키를 다시 발급하면 연결된 로컬 AI 2곳을 다시 연결해야 합니다.'));
  assert.equal(m.findBtn(PHASE2_FIXED.rotateKeyBtn).disabled, true, '확인 중에는 원래 단추를 다시 누를 수 없다');
  assert.doesNotMatch(m.text(), BANNED_UI);
  // 취소하면 닫히고 보내지 않는다
  await m.click(m.findBtn('취소'));
  assert.equal(rotates(), 0);
  assert.ok(!m.findBtn('확인하고 다시 발급'));
  // 다시 열어 확인하면 한 번 보낸다
  await m.click(m.findBtn(PHASE2_FIXED.rotateKeyBtn));
  await m.click(m.findBtn('확인하고 다시 발급'));
  assert.equal(rotates(), 1);
  assert.ok(!m.findBtn('확인하고 다시 발급'), '실행 뒤 확인 상자는 닫힌다');
  assert.ok(m.text().includes('암호화 키를 다시 발급했습니다.'));
  // 탭을 옮기면 열린 확인 상자는 닫힌다
  await m.click(m.findBtn(PHASE2_FIXED.rotateKeyBtn));
  await m.click(m.findBtn('나 설명서'));
  await m.goConnect();
  assert.ok(!m.findBtn('확인하고 다시 발급'));
  m.view.dispose();

  const z = await mountMotif({ snapshot: phase2Snapshot({ hosts: hosts.map(h => ({ ...h, status: 'disconnected', bound: false })) }), act: rotateAct });
  await z.goConnect();
  await z.click(z.findBtn(PHASE2_FIXED.rotateKeyBtn));
  assert.equal(z.calls.filter(c => c.action === 'rotateEncryptionKey').length, 1, '연결 0곳이면 바로 실행');
  assert.ok(!z.text().includes('다시 연결해야 합니다.'));
  z.view.dispose();
});

test('복구 암호 길이: NFC 정규화 뒤 코드 포인트 12자 이상 512자 이하, 너무 길면 따로 안내', async () => {
  const { motifPassphraseIssue, motifPassphraseOk, MOTIF_CODE_TEXT } = await import('../renderer/solio-motif-model.mjs');
  // NFD 한글 12자(자모 24개)는 NFC로 12자라 통과, NFC 11자는 부족
  const nfc12 = '가나다라마바사아자차카타';
  const nfd12 = nfc12.normalize('NFD');
  assert.equal([...nfd12].length, 24);
  assert.equal(motifPassphraseIssue(nfd12), null, 'NFD 입력도 NFC 기준 12자면 통과');
  assert.equal(motifPassphraseIssue(nfc12.slice(0, 11)), 'E2E_PASSPHRASE_TOO_SHORT');
  // 정규화 전에는 길어 보여도 NFC로 11자면 짧다
  assert.equal(motifPassphraseIssue(nfc12.slice(0, 11).normalize('NFD')), 'E2E_PASSPHRASE_TOO_SHORT');
  // 서로게이트 쌍은 한 글자로 센다
  assert.equal(motifPassphraseIssue('😀'.repeat(12)), null);
  assert.equal(motifPassphraseIssue('😀'.repeat(11)), 'E2E_PASSPHRASE_TOO_SHORT');
  assert.equal(motifPassphraseIssue('😀'.repeat(512)), null, 'UTF-16 1024단위여도 코드 포인트 512자면 통과');
  assert.equal(motifPassphraseIssue('a'.repeat(512)), null);
  assert.equal(motifPassphraseIssue('a'.repeat(513)), 'E2E_PASSPHRASE_TOO_LONG');
  assert.equal(motifPassphraseIssue('가'.repeat(512).normalize('NFD')), null, 'NFD 1024단위도 NFC 512자면 통과');
  assert.equal(motifPassphraseIssue(null), 'E2E_PASSPHRASE_TOO_SHORT');
  assert.equal(motifPassphraseOk('a'.repeat(12)), true);
  assert.ok(MOTIF_CODE_TEXT.E2E_PASSPHRASE_TOO_LONG);
  assert.notEqual(MOTIF_CODE_TEXT.E2E_PASSPHRASE_TOO_LONG, MOTIF_CODE_TEXT.E2E_PASSPHRASE_TOO_SHORT);
  assert.doesNotMatch(MOTIF_CODE_TEXT.E2E_PASSPHRASE_TOO_LONG, BANNED_UI);

  const seen = [];
  const m = await mountMotif({
    act: async (action, input, cur) => {
      seen.push([action, input.passphrase ?? null]);
      if (action === 'enableE2eSync') return { ...cur, encryption: { ...cur.encryption, status: 'e2e', e2e_enabled: true }, remote_mcp: { available: false, blocked_reason: 'e2e', items: [] } };
      return { ...cur };
    },
  });
  await m.goConnect();
  seen.length = 0;
  assert.ok(Number(m.dialog.querySelector('.sm-pass-main').maxLength) >= 1536, '입력 칸이 코드 포인트 512자를 조용히 자르지 않는다');
  // 너무 길면 보내지 않고 따로 안내
  m.dialog.querySelector('.sm-pass-main').value = 'a'.repeat(513);
  m.dialog.querySelector('.sm-pass-confirm').value = 'a'.repeat(513);
  await m.click(m.findBtn(PHASE2_FIXED.e2eEnableBtn));
  assert.equal(seen.length, 0);
  assert.ok(m.text().includes(MOTIF_CODE_TEXT.E2E_PASSPHRASE_TOO_LONG));
  assert.ok(!m.text().includes(MOTIF_CODE_TEXT.E2E_PASSPHRASE_TOO_SHORT));
  assert.equal(m.dialog.querySelector('.sm-pass-main').value, '');
  // NFD와 NFC로만 다른 같은 암호는 서로 같은 암호로 본다
  m.dialog.querySelector('.sm-pass-main').value = nfd12;
  m.dialog.querySelector('.sm-pass-confirm').value = nfc12;
  await m.click(m.findBtn(PHASE2_FIXED.e2eEnableBtn));
  assert.deepEqual(seen, [['enableE2eSync', nfd12]]);
  m.view.dispose();
});

test('Fable B P1-1: 복구 암호 두 칸을 채우고 확인 단추로 초점을 옮긴 뒤 변경 알림이 와도 값이 남고, ev.mode가 바뀌면 비워진다', async () => {
  const m = await mountMotif({ onChanged: true, act: async (action, input, cur) => (action === 'manageRemoteMcp' ? { ...cur } : { ok: false, code: 'VALUE' }) });
  await m.goConnect();
  const PASS = '확인단추로옮긴복구암호열두자';
  m.dialog.querySelector('.sm-pass-main').value = PASS;
  m.dialog.querySelector('.sm-pass-confirm').value = PASS;
  const enableBtn = m.findBtn(PHASE2_FIXED.e2eEnableBtn);
  assert.ok(enableBtn);
  enableBtn.focus(); // 초점은 복구 암호 칸이 아니라 확인 단추에 있다
  await m.notify({ ...m.getSnap(), memory_version: 4 });
  assert.equal(m.dialog.querySelector('.sm-pass-main').value, PASS, '초점이 단추에 있어도 값 보존');
  assert.equal(m.dialog.querySelector('.sm-pass-confirm').value, PASS);
  assert.doesNotMatch(JSON.stringify(buildMotifScene({ snapshot: m.getSnap() })), new RegExp(PASS), '장면에는 평문이 없다');

  // 다른 기기에서 종단간 암호화를 켜 이 PC가 잠금 해제 모드로 바뀌면(ev.mode 변경) 칸을 비운다
  await m.notify({ ...m.getSnap(), encryption: { status: 'os_solo', e2e_enabled: true, e2e_locked: true, kid: 'k1', local_delegated_hosts: [] } });
  assert.ok(m.findBtn(PHASE2_FIXED.e2eUnlockBtn), '잠금 해제 모드');
  assert.equal(m.dialog.querySelector('.sm-pass-main').value, '', 'ev.mode가 바뀌면 소거');
  assert.equal(m.dialog.querySelector('.sm-pass-confirm'), null);

  // 비어 있는 칸은 알림 뒤에도 그대로 비어 있다
  await m.notify({ ...m.getSnap(), memory_version: 5 });
  assert.equal(m.dialog.querySelector('.sm-pass-main').value, '');
  m.view.dispose();
});

test('Fable B P1-2 · P2-1: AI 연결 탭에서 개인에서 회사로 칸을 바꾸면 회사 칸 원격 목록을 다시 읽고, 칸 전환이 실패하면 1회성 시크릿 복사 단추가 남는다', async () => {
  const SECRET = 'smfs_keep_on_failed_switch_01';
  const tok = { tokenId: 'tokKP1', clientId: 'smfc_kp1', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web' };
  const companyItem = { tokenId: 'tokCO1', clientId: 'smfc_company_device_01', label: 'claude_web', destinationKey: 'remote_mcp:claude_web' };
  let failSwitch = true;
  const m = await mountMotif({
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp' && input.action === 'issue') {
        return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [tok] }, remote_issued: { ...tok, clientSecret: SECRET, mcpUrl: 'https://workspace.synk.im/m' } };
      }
      if (action === 'manageRemoteMcp' && input.action === 'list') {
        if (input.compartmentId === 'company') return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [companyItem] } };
        return { ...cur };
      }
      if (action === 'setCompartment') {
        if (failSwitch) return { ok: false, code: 'NETWORK' };
        return phase2Snapshot({ compartment_id: 'company', allowed_intents: ['work_biz', 'writing_shortform', 'study'], remote_mcp: { available: true, blocked_reason: null, items: [] } });
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  await m.click(m.findBtn(PHASE2_FIXED.remoteIssueBtn));
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn));

  // P2-1: 전환 실패 → 시크릿 유지
  await m.click(m.findBtn('회사'));
  assert.equal(m.calls.at(-1).action, 'setCompartment');
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), '전환 실패 시 시크릿 복사 단추가 남는다');
  await m.click(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn));
  assert.equal(m.clipboard.writes.at(-1), SECRET, '남은 시크릿을 그대로 복사할 수 있다');

  // P1-2: 전환 성공 → 회사 칸 원격 목록 재조회, 칸이 바뀌었으니 시크릿은 정리
  failSwitch = false;
  await m.click(m.findBtn('회사'));
  const listCall = m.calls.find(c => c.action === 'manageRemoteMcp' && c.input.action === 'list' && c.input.compartmentId === 'company');
  assert.deepEqual(listCall, { action: 'manageRemoteMcp', input: { action: 'list', compartmentId: 'company' } });
  assert.deepEqual(m.calls.at(-1), { action: 'manageRemoteMcp', input: { action: 'list', compartmentId: 'company' } });
  assert.ok(m.text().includes('smfc_company_device_01'), '회사 칸 원격 목록 반영');
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), '성공한 칸 전환은 칸 불일치로 시크릿을 지운다');
  m.view.dispose();
});

test('Fable B P1-2 · P2-3: 다시 불러오기도 연결 탭이면 목록을 다시 읽고, 배경 재조회의 일시 오류는 시크릿을 지키며 인증 오류에만 지운다', async () => {
  const SECRET = 'smfs_background_load_secret_01';
  const tok = { tokenId: 'tokBG1', clientId: 'smfc_bg1', label: 'gemini_web', destinationKey: 'remote_mcp:gemini_web' };
  const m = await mountMotif({
    onChanged: true,
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp' && input.action === 'issue') {
        return { ...cur, remote_mcp: { available: true, blocked_reason: null, items: [tok] }, remote_issued: { ...tok, clientSecret: SECRET, mcpUrl: 'https://workspace.synk.im/m' } };
      }
      if (action === 'manageRemoteMcp') return { ...cur };
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  await m.click(m.findBtn(PHASE2_FIXED.remoteIssueBtn));
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn));
  const good = m.getSnap();

  // 일시 네트워크 오류: 시크릿은 메모리에 남는다(오류 화면에서 다시 불러오면 복사 단추가 돌아온다)
  await m.notify({ ok: false, code: 'NETWORK' });
  m.setSnap(good);
  const listBefore = m.calls.filter(c => c.action === 'manageRemoteMcp' && c.input.action === 'list').length;
  await m.click(m.findBtn('다시 불러오기'));
  assert.ok(m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), '일시 오류는 시크릿을 지우지 않는다');
  assert.equal(m.calls.filter(c => c.action === 'manageRemoteMcp' && c.input.action === 'list').length, listBefore + 1, '연결 탭에서 다시 불러오면 원격 목록도 다시 읽는다');

  // 인증 계열 오류는 지운다
  await m.notify({ ok: false, code: 'AUTH_REQUIRED' });
  m.setSnap(good);
  await m.click(m.findBtn('다시 불러오기'));
  assert.ok(!m.findBtn(PHASE2_FIXED.remoteCopySecretBtn), '인증 오류는 시크릿을 지운다');
  m.view.dispose();
});

test('Fable B P2-2 · P2-3: 시크릿 생존 판정은 모델 함수 하나로 하고, 재조회로 칸이나 파기 에포크가 바뀌면 옛 미리보기를 비운다', async () => {
  const { isMotifIssuedCredAlive, buildMotifRemoteMcpView } = await import('../renderer/solio-motif-model.mjs');
  const issued = { compartmentId: 'personal', tokenId: 'tokA', label: 'gemini_web', hasSecret: true };
  const snap = phase2Snapshot({ remote_mcp: { available: true, blocked_reason: null, items: [{ tokenId: 'tokA', clientId: 'c', label: 'gemini_web' }] } });
  assert.equal(isMotifIssuedCredAlive(snap, issued), true);
  assert.notEqual(buildMotifRemoteMcpView(snap, { issued }).issued, null);
  for (const bad of [
    { ...snap, compartment_id: 'company' },
    { ...snap, pending_wipe: { finalize_at: 'x' } },
    { ...snap, remote_mcp: { ...snap.remote_mcp, available: false } },
    { ...snap, remote_mcp: { available: true, items: [] } },
  ]) {
    assert.equal(isMotifIssuedCredAlive(bad, issued), false);
    assert.equal(buildMotifRemoteMcpView(bad, { issued }).issued, null, '화면 묶음도 같은 판정');
  }
  const viewSrc = fs.readFileSync(new URL('../renderer/solio-motif-view.mjs', import.meta.url), 'utf8');
  assert.match(viewSrc, /isMotifIssuedCredAlive\(snap, remoteCred\)/, '뷰도 같은 함수를 부른다');

  const m = await mountMotif({
    onChanged: true,
    act: async (action, input, cur) => (action === 'previewBrief'
      ? { ok: true, brief: { message: '' }, card_text: '미리보기 카드 본문' }
      : { ...cur }),
  });
  await m.goConnect();
  const runBtn = m.dialog.querySelectorAll('button').find(b => b.dataset.fxAct === 'run-preview');
  assert.ok(runBtn, '미리보기 단추');
  await m.click(runBtn);
  assert.ok(m.text().includes('미리보기 카드 본문'));
  await m.notify({ ...m.getSnap(), memory_version: 9 });
  assert.ok(m.text().includes('미리보기 카드 본문'), '같은 칸 같은 에포크면 미리보기 유지');
  await m.notify({ ...m.getSnap(), wipe_epoch: 1 });
  assert.ok(!m.text().includes('미리보기 카드 본문'), '파기 에포크가 바뀌면 옛 미리보기를 비운다');
  m.view.dispose();
});

test('FA1: 서버가 원격 연결을 쓸 수 있다고 알려 주지 않으면(한 번도 동기화 안 함 · 잠금) AI 연결 탭에서 list를 부르지 않는다', async () => {
  for (const snapshot of [
    // 동기화는 켰지만 아직 한 번도 올리지 않아 서버 판이 없다(server_encrypted여도 available: false)
    phase2Snapshot({ sync_state: { enabled: true, status: 'dirty', mode: 'server_encrypted', revision: 0 }, remote_mcp: { available: false, blocked_reason: 'sync_required', items: [] } }),
    // 삭제 유예 · 연령 보호 잠금
    phase2Snapshot({ sync_state: { enabled: true, status: 'synced', mode: 'server_encrypted', revision: 3 }, remote_mcp: { available: false, blocked_reason: 'locked', items: [] } }),
  ]) {
    const q = await mountMotif({ snapshot, act: async (action, input, cur) => (action === 'manageRemoteMcp' ? { ...cur } : { ok: false, code: 'VALUE' }) });
    await q.goConnect();
    assert.ok(!q.calls.some(c => c.action === 'manageRemoteMcp'), JSON.stringify(snapshot.remote_mcp));
    q.view.dispose();
  }
  // available: true일 때만 조용히 읽는다
  const ok = await mountMotif({ act: async (action, input, cur) => (action === 'manageRemoteMcp' ? { ...cur } : { ok: false, code: 'VALUE' }) });
  await ok.goConnect();
  assert.deepEqual(ok.calls.at(-1), { action: 'manageRemoteMcp', input: { action: 'list', compartmentId: 'personal' } });
  ok.view.dispose();
});

test('FA2: 개인 칸에서 복구 암호를 치던 중 회사 칸으로 바꾸면 두 칸 모두 켜기 모드여도 입력 칸을 즉시 비운다', async () => {
  const m = await mountMotif({
    onChanged: true,
    act: async (action, input, cur) => {
      if (action === 'manageRemoteMcp') return { ...cur };
      if (action === 'setCompartment') return phase2Snapshot({ compartment_id: 'company', allowed_intents: ['work_biz', 'writing_shortform', 'study'], remote_mcp: { available: true, blocked_reason: null, items: [] } });
      return { ok: false, code: 'VALUE' };
    },
  });
  await m.goConnect();
  const PASS = '개인칸에서치던복구암호열두자';
  m.dialog.querySelector('.sm-pass-main').value = PASS;
  m.dialog.querySelector('.sm-pass-confirm').value = PASS;
  // 같은 칸의 변경 알림은 값을 지키고(P1-1)
  await m.notify({ ...m.getSnap(), memory_version: 7 });
  assert.equal(m.dialog.querySelector('.sm-pass-main').value, PASS);
  // 칸을 바꾸면 같은 켜기 모드여도 비운다
  await m.click(m.findBtn('회사'));
  assert.equal(m.getSnap().compartment_id, 'company');
  assert.ok(m.findBtn(PHASE2_FIXED.e2eEnableBtn), '회사 칸도 켜기 모드');
  assert.equal(m.dialog.querySelector('.sm-pass-main').value, '', '다른 칸으로 복구 암호가 넘어가지 않는다');
  assert.equal(m.dialog.querySelector('.sm-pass-confirm').value, '');
  assert.doesNotMatch(m.dialog.innerHTML || '', new RegExp(PASS));
  m.view.dispose();
});

// ── 3단계 구획 B: 제안과 초안 탭(설계서 5-1절) ──

const PHASE3_FIXED = {
  tabCatalyst: '제안과 초안',
  catalystHeading: '먼저 준비한 제안과 초안',
  catalystNote: '자주 하시는 일과 확정된 선호를 바탕으로 바로 쓸 수 있는 3갈래 계획과 첫 초안을 미리 준비합니다.',
  catalystRefreshBtn: '맞춤 제안 확인',
  catalystReasonLabel: '준비한 이유',
  catalystMetaLabel: '예상 시간과 비용',
  catalystDoneLabel: '완료 기준',
  catalystMapPrompt: '마음에 드는 갈래 하나를 고르면 바로 쓸 수 있는 초안 1장을 만들어 드립니다.',
  catalystAcceptBtn: '이 갈래로 초안 만들기',
  catalystDismissBtn: '이번에는 넘기기',
  catalystDraftHeading: '선완성 초안',
  catalystSaveEditBtn: '수정 내용 반영',
  catalystCopyDraftBtn: '초안 복사',
  catalystMarkUsedBtn: '실제로 사용했어요',
  catalystHumanNotice: '새 결제, 한도 초과 작업, 대외 발송, 공개 게시는 내용을 직접 확인한 뒤 실행해 주세요.',
  catalystEmpty: '반복 과업이나 작업 선호를 한두 가지 적어 두시면 바로 쓸 수 있는 제안과 초안을 준비해 드립니다.',
  catalystWeeklyCap: '이번 주 맞춤 제안을 모두 준비해 두었습니다. 아래 제안에서 갈래를 골라 이어서 써 보세요.',
  catalystWeeklyCapEmpty: '이번 주 맞춤 제안 2건을 모두 확인했습니다. 다음 주에 새 제안을 준비해 드립니다.',
  catalystGuarded: '현재 보호 또는 삭제 유예 상태라 새 제안을 만들지 않습니다.',
  catalystCopied: '초안을 클립보드에 복사했습니다.',
  catalystUsedDone: '실제 사용 기록을 반영했습니다.',
};

const emptyCatalyst = () => ({
  proposals: [],
  active_drafts: [],
  weekly_proposed_count: 0,
  weekly_cap_reached: false,
  funnel: { proposed: 0, accepted: 0, draft_generated: 0, edited: 0, used: 0, dismissed: 0, avg_edit_ratio: 0 },
  l4_strengths: [],
});

const sampleProposal = (over = {}) => ({
  proposal_id: 'cat-aaa',
  template_id: 'quote_reply_kit',
  intent_enum: 'work_biz',
  title: '고객 견적 안내 첫 답장 초안',
  reason_line: '저장하신 업무 반복 과업과 답변 선호를 바탕으로 준비했습니다.',
  source_event_ids: ['ev-1'],
  branches: [
    { branch_id: 'scope_first', label: '범위 먼저 안내', summary: '포함 범위와 제외 항목을 먼저 밝혀 오해를 줄이는 답장', steps: ['포함 범위 확인', '제외 항목 한 줄 정리', '금액과 회신 기한 채우기'] },
    { branch_id: 'fast_reply', label: '빠른 첫 회신', summary: '상세 견적 전에 문의 확인과 전달 일정부터 알리는 답장', steps: ['문의 받은 사실 알리기', '상세 견적 전달 날짜 약속', '추가로 필요한 정보 묻기'] },
    { branch_id: 'option_compare', label: '선택지 비교형', summary: '두 가지 선택지를 나란히 보여 주는 답장', steps: ['기본안 정리', '확장안 정리', '고를 기준 안내'] },
  ],
  estimated_time_min: 10,
  estimated_cost_note: '추가 비용 없음',
  done_criteria: '핵심 범위와 제외 항목이 담긴 첫 답장 1통을 직접 확인한 뒤 보낼 수 있게 정리합니다.',
  status: 'proposed',
  accepted_branch_id: null,
  proposed_at: '2026-12-08T09:00:00.000Z',
  event_id: 'ev-p1',
  ...over,
});

const sampleDraft = (over = {}) => ({
  draft_id: 'draft-aaa',
  proposal_id: 'cat-aaa',
  template_id: 'quote_reply_kit',
  branch_id: 'fast_reply',
  title: '고객 견적 안내 첫 답장 초안 (빠른 첫 회신)',
  original_text: '안녕하세요, [직접 입력: 대상]님.',
  text: '안녕하세요, [직접 입력: 대상]님.',
  edits: [],
  used: false,
  generated_at: '2026-12-08T09:01:00.000Z',
  event_id: 'ev-d1',
  ...over,
});

const catalystSnap = (catalyst, over = {}) => phase2Snapshot({ catalyst: { ...emptyCatalyst(), ...catalyst }, ...over });

test('3단계: 4번째 탭 「제안과 초안」이 추가되고 기존 3탭 순서와 키는 그대로다', () => {
  assert.deepEqual(MOTIF_TABS.map(t => t.key), ['persona', 'guide', 'connect', 'catalyst']);
  assert.deepEqual(MOTIF_TABS.map(t => t.label), ['성격과 카테고리', '나 설명서', 'AI 연결', '제안과 초안']);
  assert.ok(Object.isFrozen(MOTIF_TABS[3]));
});

test('3단계 5-1절 확정 문구 21개는 원문 그대로이고, 촉매 오류 문구까지 가운뎃점 줄표 Claude Code가 0건이다', async () => {
  const { MOTIF_PHASE3_TEXT, MOTIF_CODE_TEXT } = await import('../renderer/solio-motif-model.mjs');
  assert.equal(Object.keys(MOTIF_PHASE3_TEXT).length, 21);
  assert.deepEqual({ ...MOTIF_PHASE3_TEXT }, PHASE3_FIXED);
  assert.ok(Object.isFrozen(MOTIF_PHASE3_TEXT));
  for (const v of Object.values(MOTIF_PHASE3_TEXT)) assert.doesNotMatch(v, BANNED_UI);
  // 코어(catalyst.mjs) 확정 문구와도 한 글자까지 같다
  const core = await import('../../packages/motif/src/catalyst.mjs');
  assert.deepEqual({ ...MOTIF_PHASE3_TEXT }, { ...core.CATALYST_TEXT });
  assert.equal(MOTIF_CODE_TEXT.DRAFT_TOO_LONG, '초안은 4,000자 이하로 입력해 주세요.');
  assert.equal(MOTIF_CODE_TEXT.PROPOSAL_NOT_FOUND, '선택한 제안을 찾을 수 없습니다.');
  assert.equal(MOTIF_CODE_TEXT.HUMAN_CONFIRM_REQUIRED, '직접 확인한 뒤 실제 사용을 표시해 주세요.');
  for (const code of ['DRAFT_TOO_LONG', 'PROPOSAL_NOT_FOUND', 'HUMAN_CONFIRM_REQUIRED', 'BRANCH_NOT_FOUND', 'DRAFT_ALREADY_USED', 'DRAFT_GENERATION_FAILED', 'SENSITIVE_RAW_BLOCKED_T1', 'HIGH_RISK_BLOCKED']) {
    assert.ok(MOTIF_CODE_TEXT[code], code);
    assert.doesNotMatch(MOTIF_CODE_TEXT[code], BANNED_UI);
  }
});

test('buildCatalystScene: 보호 잠금, 주간 상한 두 갈래(제안 있음과 없음), 빈 상태, 갈래 선택, 활성 초안, 사람 확인 고지', async () => {
  const { buildCatalystScene } = await import('../renderer/solio-motif-model.mjs');
  // 빈 상태
  const empty = buildCatalystScene(catalystSnap({}));
  assert.equal(empty.empty, true);
  assert.equal(empty.bannerKey, 'catalystEmpty');
  assert.equal(empty.bannerText, PHASE3_FIXED.catalystEmpty);
  assert.equal(empty.canRefresh, true);
  assert.equal(empty.showHumanNotice, false);
  // 주간 상한 + 활성 제안 있음
  const capItems = buildCatalystScene(catalystSnap({ proposals: [sampleProposal()], weekly_cap_reached: true, weekly_proposed_count: 2 }));
  assert.equal(capItems.weeklyCapWithItems, true);
  assert.equal(capItems.weeklyCapEmpty, false);
  assert.equal(capItems.bannerText, PHASE3_FIXED.catalystWeeklyCap);
  assert.equal(capItems.canRefresh, false);
  assert.equal(capItems.proposals.length, 1);
  // 주간 상한 + 모두 넘김 또는 사용 완료
  const capEmpty = buildCatalystScene(catalystSnap({
    proposals: [sampleProposal({ status: 'dismissed' }), sampleProposal({ proposal_id: 'cat-bbb', status: 'used' })],
    weekly_cap_reached: true,
  }));
  assert.equal(capEmpty.weeklyCapEmpty, true);
  assert.equal(capEmpty.weeklyCapWithItems, false);
  assert.equal(capEmpty.bannerText, PHASE3_FIXED.catalystWeeklyCapEmpty);
  assert.equal(capEmpty.proposals.length, 0);
  // 보호 잠금은 제안을 숨기고 새 제안 단추를 막는다
  for (const flag of [{ pending_wipe: { wipe_id: 'w' } }, { access_quarantined: true }, { storage_frozen_under_14: true }, { pending_under_14_confirm: true }]) {
    const g = buildCatalystScene(catalystSnap({ proposals: [sampleProposal()] }, flag));
    assert.equal(g.guarded, true);
    assert.equal(g.bannerText, PHASE3_FIXED.catalystGuarded);
    assert.equal(g.canRefresh, false);
    assert.equal(g.proposals.length, 0);
  }
  // 갈래: 초안이 있으면 그 갈래, 사용자가 고르면 그 갈래
  const withDraft = buildCatalystScene(catalystSnap({ proposals: [sampleProposal({ status: 'drafted', accepted_branch_id: 'fast_reply' })], active_drafts: [sampleDraft()] }));
  const p = withDraft.proposals[0];
  assert.equal(p.selectedBranchId, 'fast_reply');
  assert.equal(p.canAccept, false, '이미 초안이 있는 갈래는 다시 만들지 않는다');
  assert.equal(p.metaLine, '10분 안팎, 추가 비용 없음');
  assert.equal(p.draft.draftId, 'draft-aaa');
  assert.equal(p.draft.dirty, false);
  assert.equal(withDraft.showHumanNotice, true);
  assert.equal(withDraft.humanNotice, PHASE3_FIXED.catalystHumanNotice);
  const picked = buildCatalystScene(catalystSnap({ proposals: [sampleProposal()] }), { catalystBranch: { 'cat-aaa': 'option_compare' } });
  assert.equal(picked.proposals[0].selectedBranchId, 'option_compare');
  assert.equal(picked.proposals[0].branches.filter(b => b.selected).length, 1);
  const edited = buildCatalystScene(catalystSnap({ proposals: [sampleProposal({ status: 'drafted' })], active_drafts: [sampleDraft()] }), { catalystEdits: { 'draft-aaa': '새 본문' } });
  assert.equal(edited.proposals[0].draft.text, '새 본문');
  assert.equal(edited.proposals[0].draft.dirty, true);
  const long = buildCatalystScene(catalystSnap({ proposals: [sampleProposal({ status: 'drafted' })], active_drafts: [sampleDraft()] }), { catalystEdits: { 'draft-aaa': '가'.repeat(4001) } });
  assert.equal(long.proposals[0].draft.tooLong, true);
  // 장면 전체에 금지 문자가 없다
  assert.doesNotMatch(JSON.stringify([empty, capItems, capEmpty, withDraft]), BANNED_UI);
  // 스냅샷에 catalyst가 없어도 안전하다
  const none = buildCatalystScene(phase2Snapshot());
  assert.equal(none.empty, true);
  assert.equal(buildCatalystScene(null).canRefresh, false);
});

async function goCatalyst(m) { await m.click(m.findBtn('제안과 초안')); }

test('뷰: 제안과 초안 탭은 제목, 설명, 단일 CTA, 3갈래 SVG 마인드맵, 갈래 선택, 수락, 넘기기를 그리고 액션을 부른다', async () => {
  let cur = catalystSnap({});
  const m = await mountMotif({
    snapshot: cur,
    act: async (action, input, now) => {
      if (action === 'generateCatalyst') {
        return { ...now, catalyst: { ...emptyCatalyst(), proposals: [sampleProposal()], weekly_proposed_count: 1 }, catalyst_result: { generated: 1, blocked_reason: null, weekly_cap_reached: false } };
      }
      if (action === 'acceptCatalyst') {
        return { ...now, catalyst: { ...now.catalyst, proposals: [sampleProposal({ status: 'drafted', accepted_branch_id: input.branchId })], active_drafts: [sampleDraft({ branch_id: input.branchId })] }, catalyst_result: { accepted: true, draft_generated: true } };
      }
      if (action === 'dismissCatalyst') {
        return { ...now, catalyst: { ...now.catalyst, proposals: [sampleProposal({ status: 'dismissed' })], active_drafts: [], weekly_cap_reached: true } };
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  await goCatalyst(m);
  let txt = m.text();
  for (const s of [PHASE3_FIXED.catalystHeading, PHASE3_FIXED.catalystNote, PHASE3_FIXED.catalystRefreshBtn, PHASE3_FIXED.catalystEmpty]) assert.ok(txt.includes(s), s);
  assert.equal(m.dialog.querySelector('[data-cat-banner]').getAttribute('data-cat-banner'), 'catalystEmpty');
  assert.doesNotMatch(txt, BANNED_UI);

  await m.click(m.findBtn(PHASE3_FIXED.catalystRefreshBtn));
  assert.deepEqual(m.calls.at(-1), { action: 'generateCatalyst', input: { compartmentId: 'personal' } });
  txt = m.text();
  for (const s of ['고객 견적 안내 첫 답장 초안', PHASE3_FIXED.catalystReasonLabel, PHASE3_FIXED.catalystMetaLabel, '10분 안팎, 추가 비용 없음', PHASE3_FIXED.catalystDoneLabel, PHASE3_FIXED.catalystMapPrompt, PHASE3_FIXED.catalystAcceptBtn, PHASE3_FIXED.catalystDismissBtn]) {
    assert.ok(txt.includes(s), s);
  }
  // 3갈래 SVG 마인드맵: 중심 노드 1 + 갈래 노드 3 + 1px 곡선 3
  const svg = m.dialog.querySelector('svg');
  assert.ok(svg, 'svg 마인드맵');
  assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg');
  assert.match(svg.getAttribute('viewBox'), /^0 0 \d+ \d+$/);
  assert.equal(svg.querySelectorAll('.sm-cat-node').length, 4);
  assert.equal(svg.querySelectorAll('.sm-cat-node.center').length, 1);
  const edges = svg.querySelectorAll('path');
  assert.equal(edges.length, 3);
  for (const e of edges) { assert.match(e.getAttribute('d'), /^M[\d.]+ [\d.]+ C/); assert.equal(e.getAttribute('vector-effect'), 'non-scaling-stroke'); }
  assert.ok(svg.textContent.includes('범위 먼저 안내'));
  // 갈래 고르기 → 그 갈래로 초안 만들기
  const pick = m.findBtn('3. 선택지 비교형');
  assert.equal(pick.getAttribute('aria-pressed'), 'false');
  await m.click(pick);
  assert.equal(m.findBtn('3. 선택지 비교형').getAttribute('aria-pressed'), 'true');
  assert.ok(m.text().includes('두 가지 선택지를 나란히 보여 주는 답장'));
  assert.equal(m.dialog.querySelectorAll('.sm-cat-node.on').length, 1);
  await m.click(m.findBtn(PHASE3_FIXED.catalystAcceptBtn));
  assert.deepEqual(m.calls.at(-1), { action: 'acceptCatalyst', input: { proposalId: 'cat-aaa', branchId: 'option_compare', compartmentId: 'personal' } });
  assert.ok(m.text().includes(PHASE3_FIXED.catalystDraftHeading));
  // 넘기기 → 주간 상한(모두 넘김) 안내
  await m.click(m.findBtn(PHASE3_FIXED.catalystDismissBtn));
  assert.deepEqual(m.calls.at(-1), { action: 'dismissCatalyst', input: { proposalId: 'cat-aaa', compartmentId: 'personal' } });
  assert.ok(m.text().includes(PHASE3_FIXED.catalystWeeklyCapEmpty));
  assert.equal(m.findBtn(PHASE3_FIXED.catalystRefreshBtn).disabled, true);
  assert.doesNotMatch(m.text(), BANNED_UI);
  m.view.dispose();
});

test('뷰: 주간 상한 안내는 활성 제안이 있으면 catalystWeeklyCap, 보호 상태면 catalystGuarded로 갈린다', async () => {
  const m = await mountMotif({ snapshot: catalystSnap({ proposals: [sampleProposal()], weekly_cap_reached: true }) });
  await goCatalyst(m);
  assert.ok(m.text().includes(PHASE3_FIXED.catalystWeeklyCap));
  assert.ok(!m.text().includes(PHASE3_FIXED.catalystWeeklyCapEmpty));
  assert.ok(m.text().includes('고객 견적 안내 첫 답장 초안'));
  m.view.dispose();

  const g = await mountMotif({ snapshot: catalystSnap({ proposals: [sampleProposal()] }, { pending_wipe: { wipe_id: 'w1', grace_until: 'x' } }) });
  await goCatalyst(g);
  assert.ok(g.text().includes(PHASE3_FIXED.catalystGuarded));
  assert.equal(g.findBtn(PHASE3_FIXED.catalystRefreshBtn).disabled, true);
  assert.ok(!g.dialog.querySelector('svg'), '보호 상태에서는 제안 카드를 그리지 않는다');
  g.view.dispose();
});

test('뷰: 선완성 초안 편집, 4,000자 안내, 수정 반영, 복사 라이브 안내, 실제 사용(humanConfirmed true), 하단 고지 1줄', async () => {
  const draftSnap = catalystSnap({ proposals: [sampleProposal({ status: 'drafted', accepted_branch_id: 'fast_reply' })], active_drafts: [sampleDraft()], weekly_proposed_count: 1 });
  const m = await mountMotif({
    snapshot: draftSnap,
    act: async (action, input, now) => {
      if (action === 'editCatalystDraft') {
        if (input.editedText.includes('당뇨')) return { ok: false, code: 'SENSITIVE_RAW_BLOCKED_T1' };
        const d = { ...now.catalyst.active_drafts[0], text: input.editedText, edits: [{ edit_ratio: 0.1 }] };
        return { ...now, catalyst: { ...now.catalyst, active_drafts: [d] }, catalyst_result: { edited: true } };
      }
      if (action === 'markCatalystUsed') {
        const d = { ...now.catalyst.active_drafts[0], used: true };
        return { ...now, catalyst: { ...now.catalyst, proposals: [sampleProposal({ status: 'used' })], active_drafts: [d], funnel: { ...now.catalyst.funnel, used: 1 } } };
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  await goCatalyst(m);
  let txt = m.text();
  for (const s of [PHASE3_FIXED.catalystDraftHeading, PHASE3_FIXED.catalystSaveEditBtn, PHASE3_FIXED.catalystCopyDraftBtn, PHASE3_FIXED.catalystMarkUsedBtn, '/ 4,000자']) assert.ok(txt.includes(s), s);
  const notices = m.dialog.querySelectorAll('.sm-cat-notice');
  assert.equal(notices.length, 1);
  assert.equal(notices[0].textContent, PHASE3_FIXED.catalystHumanNotice);
  const ta = m.dialog.querySelector('textarea');
  assert.ok(ta, '수정 가능한 초안 칸');
  assert.equal(ta.value, '안녕하세요, [직접 입력: 대상]님.');
  // A1 · CA3: UTF-16 maxLength=4000을 두지 않고 코드 포인트 4,000자 기준으로만 검증한다
  assert.notEqual(ta.maxLength, 4000);

  // 바뀐 것이 없으면 보내지 않는다
  const before = m.calls.length;
  await m.click(m.findBtn(PHASE3_FIXED.catalystSaveEditBtn));
  assert.equal(m.calls.length, before);

  // 민감 원사실 거부는 오류 문구로 보이고 입력은 남는다
  ta.value = '안녕하세요, 당뇨 이야기';
  ta.dispatch('input', {});
  await m.click(m.findBtn(PHASE3_FIXED.catalystSaveEditBtn));
  assert.equal(m.calls.at(-1).action, 'editCatalystDraft');
  assert.ok(m.text().includes('민감한 상세 내용'));
  assert.equal(m.dialog.querySelector('textarea').value, '안녕하세요, 당뇨 이야기');

  // 4,000자 초과는 본체로 보내지 않고 안내한다
  const ta2 = m.dialog.querySelector('textarea');
  ta2.value = '가'.repeat(4001);
  ta2.dispatch('input', {});
  assert.ok(m.dialog.querySelector('.sm-draft-count').textContent.startsWith('4,001'));
  const n2 = m.calls.length;
  await m.click(m.findBtn(PHASE3_FIXED.catalystSaveEditBtn));
  assert.equal(m.calls.length, n2);
  assert.ok(m.text().includes('초안은 4,000자 이하로 입력해 주세요.'));

  // 정상 수정 반영
  const ta3 = m.dialog.querySelector('textarea');
  ta3.value = '안녕하세요, [직접 입력: 대상]님. 감사합니다.';
  ta3.dispatch('input', {});
  await m.click(m.findBtn(PHASE3_FIXED.catalystSaveEditBtn));
  assert.deepEqual(m.calls.at(-1), { action: 'editCatalystDraft', input: { proposalId: 'cat-aaa', draftId: 'draft-aaa', editedText: '안녕하세요, [직접 입력: 대상]님. 감사합니다.', compartmentId: 'personal' } });
  assert.ok(m.text().includes('수정 내용을 반영했습니다.'));

  // 복사 → 클립보드 + 확정 라이브 안내
  await m.click(m.findBtn(PHASE3_FIXED.catalystCopyDraftBtn));
  assert.equal(m.clipboard.writes.at(-1), '안녕하세요, [직접 입력: 대상]님. 감사합니다.');
  assert.ok(m.text().includes(PHASE3_FIXED.catalystCopied));

  // 실제 사용: 반영 안 한 수정본이 있으면 먼저 반영하고, humanConfirmed true를 보낸다
  const ta4 = m.dialog.querySelector('textarea');
  ta4.value = '최종 본문';
  ta4.dispatch('input', {});
  await m.click(m.findBtn(PHASE3_FIXED.catalystMarkUsedBtn));
  const tail = m.calls.slice(-2);
  assert.equal(tail[0].action, 'editCatalystDraft');
  assert.equal(tail[0].input.editedText, '최종 본문');
  assert.deepEqual(tail[1], { action: 'markCatalystUsed', input: { proposalId: 'cat-aaa', draftId: 'draft-aaa', humanConfirmed: true, compartmentId: 'personal' } });
  txt = m.text();
  assert.ok(txt.includes(PHASE3_FIXED.catalystUsedDone));
  assert.ok(!m.dialog.querySelector('textarea'), '사용 완료한 초안은 활성 목록에서 빠진다');
  assert.doesNotMatch(txt, BANNED_UI);
  m.view.dispose();
});

test('뷰: 보호 잠금으로 거절된 촉매 동작은 catalystGuarded 문구로 안내하고, 칸을 바꾸면 고른 갈래와 수정본을 비운다', async () => {
  const m = await mountMotif({
    snapshot: catalystSnap({ proposals: [sampleProposal()] }),
    act: async (action, input, now) => {
      if (action === 'acceptCatalyst') return { ok: false, code: 'MOTIF_LOCKED' };
      if (action === 'setCompartment') return { ...now, compartment_id: input.compartmentId, catalyst: emptyCatalyst() };
      return { ok: false, code: 'VALUE' };
    },
  });
  await goCatalyst(m);
  await m.click(m.findBtn('2. 빠른 첫 회신'));
  await m.click(m.findBtn(PHASE3_FIXED.catalystAcceptBtn));
  assert.equal(m.calls.at(-1).input.branchId, 'fast_reply');
  assert.ok(m.text().includes(PHASE3_FIXED.catalystGuarded));
  await m.click(m.findBtn('회사'));
  assert.equal(m.calls.at(-1).action, 'setCompartment');
  assert.ok(m.text().includes(PHASE3_FIXED.catalystEmpty));
  m.view.dispose();
});

test('뷰 원천과 CSS: 제안과 초안 구역은 1px 헤어라인, 글로우 0, 흰 바탕 0, SVG 가로 넘침 0 규칙을 따른다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-motif.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('3단계: 제안과 초안'));
  assert.ok(block.length > 100);
  assert.match(block, /\.sm-cat-map\{[^}]*width:100%[^}]*max-width:100%[^}]*height:auto/);
  assert.match(block, /stroke-width:1/);
  assert.match(block, /\.sm-draft\{[^}]*background:#000/);
  assert.doesNotMatch(block, /box-shadow/);
  assert.doesNotMatch(block, /background:\s*(?:#fff|#ffffff|white|var\(--paper\))/i);
  assert.doesNotMatch(block, /filter:\s*drop-shadow/);
  const viewSrc = fs.readFileSync(new URL('../renderer/solio-motif-view.mjs', import.meta.url), 'utf8');
  assert.match(viewSrc, /createElementNS/);
  assert.match(viewSrc, /humanConfirmed: true/);
  // 뷰 원천에서 화면 문구로 쓰는 따옴표 안 문자열에 금지 문자가 없다(주석은 제외)
  const literals = viewSrc.split('\n').filter(l => !l.trim().startsWith('//') && !l.trim().startsWith('/*') && !l.trim().startsWith('*')).join('\n').match(/'[^'\n]*'|`[^`\n]*`/g) || [];
  for (const lit of literals) assert.doesNotMatch(lit, BANNED_UI, lit);
});

test('R2 데스크톱 UI: 이모지 4,000자 통과(A1/CA3), 기존 제안 0건 추가 안내(A2/CA1), 저장 중 입력 보존(A3/CA2), 좁은 폭 세로 SVG(CA4), 칸 전환 실패 보존(CA6)', async () => {
  let resolveEdit = null;
  const draftSnap = catalystSnap({ proposals: [sampleProposal({ status: 'drafted', accepted_branch_id: 'fast_reply' })], active_drafts: [sampleDraft()], weekly_proposed_count: 1 });
  const m = await mountMotif({
    snapshot: draftSnap,
    act: async (action, input, now) => {
      if (action === 'generateCatalyst') {
        return { ...now, catalyst_result: { generated: 0, blocked_reason: 'no_match', weekly_cap_reached: false } };
      }
      if (action === 'editCatalystDraft') {
        if (input.editedText === '전송중초안') {
          await new Promise(r => { resolveEdit = r; });
        }
        const d = { ...now.catalyst.active_drafts[0], text: input.editedText };
        return { ...now, catalyst: { ...now.catalyst, active_drafts: [d] }, catalyst_result: { edited: true } };
      }
      if (action === 'setCompartment') {
        return { ok: false, code: 'COMPANY_ACCESS_REVOKED' };
      }
      return { ok: false, code: 'VALUE' };
    },
  });
  await goCatalyst(m);

  // A2 · CA1: 이미 활성 제안이 있을 때 generated=0이면 빈 상태 대신 추가 제안 없음 안내
  await m.click(m.findBtn(PHASE3_FIXED.catalystRefreshBtn));
  assert.ok(m.text().includes('지금은 새로 추가할 맞춤 제안이 없습니다.'));
  assert.ok(!m.text().includes(PHASE3_FIXED.catalystEmpty));

  // A1 · CA3: 이모지 4,000 코드포인트(UTF-16 8,000)는 정상 전송되고, 4,001은 차단
  const ta = m.dialog.querySelector('textarea');
  ta.value = '😀'.repeat(4000);
  ta.dispatch('input', {});
  await m.click(m.findBtn(PHASE3_FIXED.catalystSaveEditBtn));
  assert.equal(m.calls.at(-1).action, 'editCatalystDraft');
  assert.equal(m.calls.at(-1).input.editedText, '😀'.repeat(4000));

  const taOver = m.dialog.querySelector('textarea');
  taOver.value = '😀'.repeat(4001);
  taOver.dispatch('input', {});
  const beforeOver = m.calls.length;
  await m.click(m.findBtn(PHASE3_FIXED.catalystSaveEditBtn));
  assert.equal(m.calls.length, beforeOver);
  assert.ok(m.text().includes('초안은 4,000자 이하로 입력해 주세요.'));

  // A3 · CA2: 비동기 저장 요청 도중 추가 타이핑한 내용이 응답 후 덮어써지지 않는다
  const taRace = m.dialog.querySelector('textarea');
  taRace.value = '전송중초안';
  taRace.dispatch('input', {});
  const savePromise = m.click(m.findBtn(PHASE3_FIXED.catalystSaveEditBtn));
  const taDuring = m.dialog.querySelector('textarea');
  taDuring.value = '전송중초안 추가입력';
  taDuring.dispatch('input', {});
  resolveEdit();
  await savePromise;
  assert.equal(m.dialog.querySelector('textarea').value, '전송중초안 추가입력');

  // CA6: setCompartment 실패 시 작성 중이던 수정본이 날아가지 않는다
  await m.click(m.findBtn('회사'));
  assert.equal(m.calls.at(-1).action, 'setCompartment');
  assert.equal(m.dialog.querySelector('textarea').value, '전송중초안 추가입력');

  // CA4: 좁은 폭(390px)에서는 세로 배치 SVG viewBox(340)로 전환된다
  m.doc.defaultView.innerWidth = 390;
  await m.click(m.findBtn('3. 선택지 비교형'));
  const narrowSvg = m.dialog.querySelector('svg');
  assert.ok(narrowSvg.getAttribute('viewBox').startsWith('0 0 340 '));
  m.view.dispose();
});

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

  const palOff = buildCommandPalette({ query: '모티프', motifable: false });
  assert.ok(!palOff.items.some(i => i.id === 'tool:motif'));

  const palOn = buildCommandPalette({ query: '모티프', motifable: true });
  assert.ok(palOn.items.some(i => i.id === 'tool:motif' && i.label === '내 모티프'));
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

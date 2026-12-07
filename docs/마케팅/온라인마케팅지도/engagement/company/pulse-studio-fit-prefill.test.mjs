import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyAnswers, parseFitPrefill, applyFitPrefill } from './public/pulse-app/request-data.mjs';

test('parseFitPrefill validates allowlists, strips control chars, and ignores unknown values', () => {
  const ok = parseFitPrefill('?start=request&fit_kind=food&fit_channel=shorts,youtube,shorts,bad&fit_pkg=s15&fit_win=impact&fit_name=%EC%9A%B0%EB%A6%AC%EB%B0%80%20%EC%BF%A0%ED%82%A4%00&fit_note=%EA%B5%AD%EC%82%B0%20%ED%86%B5%EB%B0%80');
  assert.deepEqual(ok, {
    kind: 'food',
    group: 'product',
    channels: ['shorts', 'youtube'],
    package: 's15',
    win: 'impact',
    name: '우리밀 쿠키',
    note: '국산 통밀',
  });

  // Explicit group without kind works (e.g., product -> etc)
  const groupOnly = parseFitPrefill('?fit_group=place&fit_pkg=s30');
  assert.equal(groupOnly.group, 'place');
  assert.equal(groupOnly.kind, '');
  assert.equal(groupOnly.package, 's30');

  // Unknown / hostile values return null
  assert.equal(parseFitPrefill('?fit_kind=__proto__&fit_group=evil&fit_channel=bad&fit_pkg=free&fit_win=hack'), null);
  assert.equal(parseFitPrefill(''), null);

  // Length caps respected
  const long = parseFitPrefill(`?fit_name=${'가'.repeat(200)}&fit_note=${'나'.repeat(300)}`);
  assert.equal(long.name.length, 120);
  assert.equal(long.note.length, 200);
});

test('applyFitPrefill fills untouched empty drafts only and never overwrites existing drafts', () => {
  const prefill = parseFitPrefill('?fit_kind=beauty&fit_channel=shorts&fit_pkg=photo&fit_win=story&fit_name=세럼&fit_note=촉촉한%20수분감');
  const fresh = emptyAnswers();
  assert.equal(applyFitPrefill(fresh, prefill), true);
  assert.equal(fresh.kind, 'beauty');
  assert.deepEqual(fresh.channels, ['shorts']);
  assert.equal(fresh.package, 'photo');
  assert.equal(fresh.win, 'story');
  assert.equal(fresh.name, '세럼');
  assert.equal(fresh.oneThing, '촉촉한 수분감');
  assert.equal(fresh.screenText, '');

  // Existing draft with user input is protected
  const existing = emptyAnswers();
  existing.name = '이미 적던 브랜드';
  assert.equal(applyFitPrefill(existing, prefill), false);
  assert.equal(existing.name, '이미 적던 브랜드');
  assert.equal(existing.kind, '');
  assert.equal(existing.package, '');

  // Group-only prefill still reports applied so step 0 selects the group
  const fresh2 = emptyAnswers();
  assert.equal(applyFitPrefill(fresh2, parseFitPrefill('?fit_group=product')), true);
});

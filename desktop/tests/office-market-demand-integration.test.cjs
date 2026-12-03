'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { extractProfile } = require('../src/bizplan-profile-extractor.cjs');
const { checkPage } = require('../src/office-bizplan-compose.cjs');
const { sourceList } = require('../src/office-bizplan-docx.cjs');
const feature = require('../src/office-feature-market-demand.cjs');
const { countryRows, isSnapshot } = require('../src/office-market-demand-snapshot.cjs');

const member = 'fixture_member_A';
const other = 'fixture_member_B';
const profile = extractProfile('업종: 교육 서비스\n대상 고객: 직장인');
const request = { member, current: () => true, profile, selectedCountries: ['한국'] };
const now = () => Date.UTC(2026, 11, 3);
const reading = (seriesId, kind, year, value, unit, metricId) =>
  ({ seriesId, ...(metricId ? { metricId } : {}), kind, year, value, unit });
const accountFolder = (root, id = member) => path.join(root, createHash('sha256').update(id).digest('hex'));
function page(country, name, observations, extra = {}) {
  return { country, access: 'public', sourceUrl: 'https://statistics.example/' + name, observations, ...extra };
}
function result(country = 'KR', current = 120) {
  return { country, pages: [
    page(country, 'annual', [
      reading('past', 'demand', 2024, 100, 'households', 'buying-households'),
      reading('buyers', 'demand', 2025, current, 'households', 'buying-households'),
    ]),
    page(country, 'sales', [reading('size', 'marketSize', 2025, 100, 'USD')]),
    page(country, 'fx', [reading('fx', 'exchangeRate', 2025, 1300, 'KRW/USD')]),
  ], estimates: [
    { seriesId: 'change', kind: 'growthRate', operation: 'growth', inputs: ['past', 'buyers'] },
    { seriesId: 'won', kind: 'marketSize', operation: 'convert', inputs: ['size', 'fx'] },
  ] };
}
function snap(answers = result(), revision = 1, inputProfile = profile) {
  return { version: 1, member, revision, researchedAt: '2026-12-03T00:00:00.000Z',
    plan: feature.createPlan(inputProfile, [answers.country]), rows: countryRows(answers.country, answers) };
}
function gap(extra = {}) {
  return { member, revision: 1, placeholder: '[출처]', field: 'lead', n: 2,
    country: 'KR', seriesId: 'buyers', kind: 'demand', year: 2025, value: 120, unit: 'households', ...extra };
}
async function engine(t, reader = async ({ country }) => result(country)) {
  const root = await fs.mkdtemp(path.join(__dirname, '.market-demand-integration-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, api: feature.createMarketDemand({ root, readCountry: reader, now }) };
}

test('free feature belongs to the planning department', () => {
  assert.equal(feature.tier, 'free');
  assert.equal(feature.attach({ name: '기획부' }), true);
  assert.equal(feature.attach({ name: '마케팅부' }), false);
});
test('selected countries drive only their own three queries and persist across restart', async t => {
  const seen = [];
  const { root, api } = await engine(t, async brief => {
    seen.push(brief.country);
    assert.deepEqual(Object.keys(brief).sort(), ['country','industries','queries','targets']);
    assert.deepEqual(brief.queries.map(q => q.country), Array(3).fill(brief.country));
    brief.industries[0] = 'adapter edited its copy';
    return result(brief.country);
  });
  const run = await api.run({ ...request, selectedCountries: ['일본','KR','한국'] });
  assert.deepEqual(seen, ['JP','KR']);
  assert.equal(run.snapshot.rows.length, 12);
  assert.deepEqual(run.snapshot.plan.industries, ['교육 서비스']);
  assert.deepEqual(run.diff, { baseline: null, status: 'first', changes: [] });
  const reopened = feature.createMarketDemand({ root, now, readCountry: () => assert.fail('unexpected call') });
  assert.deepEqual(await reopened.latest(request), run.snapshot);
});
test('invalid selection or missing profile facts stop before adapter and storage', async t => {
  const { api } = await engine(t, () => assert.fail('unexpected call'));
  await assert.rejects(api.run({ ...request, selectedCountries: [] }), { code: 'COUNTRIES_REQUIRED' });
  await assert.rejects(api.run({ ...request, profile: extractProfile('업종: 교육') }), { code: 'MISSING_TARGET' });
  assert.equal(await api.latest(request), null);
});
test('session identity is required even on an offline read', async t => {
  const { api } = await engine(t);
  await assert.rejects(api.run({ ...request, member: '../abc' }), { code: 'ACCOUNT' });
  await assert.rejects(api.latest({ member }), { code: 'AUTH_CHANGED' });
});
test('account switch during a country read commits nothing for either member', async t => {
  let current = true, calls = 0;
  const { api } = await engine(t, ({ country }) => { calls++; current = false; return result(country); });
  await assert.rejects(api.run({ ...request, selectedCountries: ['KR','US'], current: () => current }), { code: 'AUTH_CHANGED' });
  assert.equal(calls, 1);
  assert.equal(await api.latest(request), null);
  assert.equal(await api.latest({ ...request, member: other }), null);
});
test('account B starts its own baseline after account A researches', async t => {
  const { api } = await engine(t);
  await api.run(request);
  const second = await api.run({ ...request, member: other });
  assert.equal(second.snapshot.member, other);
  assert.equal(second.snapshot.revision, 1);
  assert.equal(second.diff.status, 'first');
  assert.equal((await api.latest(request)).member, member);
});
test('a failed second country preserves the previous complete research', async t => {
  const { api } = await engine(t, ({ country }) => { if (country === 'JP') throw Error('fixture unavailable'); return result(country); });
  const first = await api.run(request);
  await assert.rejects(api.run({ ...request, selectedCountries: ['KR','JP'] }), /fixture unavailable/);
  assert.deepEqual(await api.latest(request), first.snapshot);
});
test('one blocked country remains visible without discarding another country’s public findings', async t => {
  const { api } = await engine(t, ({country}) => country === 'JP' ? {
    country, pages:[{country, access:'paywall', sourceUrl:'https://statistics.example/private'}],
  } : result(country));
  const { snapshot } = await api.run({...request,selectedCountries:['JP','KR']});
  assert.deepEqual(await api.latest(request),snapshot);
  const japanese = snapshot.rows.filter(r => r.country === 'JP');
  assert.equal(japanese.length,1);
  assert.deepEqual([japanese[0].evidence.status,japanese[0].evidence.value],['unverified',null]);
  assert.ok(feature.sourceForGap(snapshot,gap()));
});
test('simultaneous successful researches both use the last committed baseline', async t => {
  const { api } = await engine(t);
  const runs = await Promise.all([api.run(request), api.run(request), api.run(request)]);
  runs.sort((a,b) => a.snapshot.revision - b.snapshot.revision);
  assert.deepEqual(runs.map(r => r.diff.baseline), [null,1,2]);
  assert.deepEqual((await api.latest(request)).revision, 3);
});
test('repeating identical offline inputs produces identical evidence and an empty diff', async t => {
  const { api } = await engine(t);
  const first = await api.run(request), second = await api.run(request);
  assert.deepEqual(first.snapshot.rows, second.snapshot.rows);
  assert.deepEqual(second.diff, { baseline: 1, status: 'compared', changes: [] });
});
test('recovery rejects old citation slots even if the new research reports the same number', async t => {
  const { root, api } = await engine(t);
  await api.run(request);
  const second = await api.run(request);
  const folder = path.join(accountFolder(root), 'revision-0000000000000002');
  const tampered = structuredClone(second.snapshot);
  tampered.researchedAt = '2025-01-01T00:00:00.000Z'; // still structurally valid
  assert.ok(isSnapshot(tampered));
  await fs.writeFile(path.join(folder,'snapshot.json'), JSON.stringify(tampered));
  await fs.writeFile(path.join(folder,'backup.json'), 'damaged replica');
  assert.equal((await api.latest(request)).revision,1);
  const rollback = await api.latestWithDiff(request);
  assert.deepEqual(rollback.recovery,{storedRevision:2,returnedRevision:1});
  assert.equal(rollback.snapshot.revision,1);
  const recovered = await api.run(request);
  assert.deepEqual([recovered.snapshot.revision,recovered.diff.baseline],[3,1]);
  assert.equal(feature.sourceForGap(recovered.snapshot,gap({revision:2})),null);
});
test('page metadata overrides a metric claiming that the paywall is public', () => {
  const answers = result();
  Object.assign(answers.pages[0], { paywalled: true });
  Object.assign(answers.pages[0].observations[1], { access: 'public', sourceUrl: 'https://forged.example/' });
  const s = snap(answers);
  for (const key of ['past','buyers','change']) {
    const evidence = s.rows.find(r => r.seriesId === key).evidence;
    assert.equal(evidence.status, 'unverified');
    assert.equal(evidence.value, null);
  }
  assert.equal(feature.sourceForGap(s, gap()), null);
});
test('missing year and missing source hold original metrics and dependent estimates', () => {
  const answers = result();
  delete answers.pages[0].observations[0].year;
  delete answers.pages[1].sourceUrl;
  const s = snap(answers);
  assert.deepEqual(['past','size','won','change'].map(k => s.rows.find(r => r.seriesId === k).evidence.status),
    ['held','held','held','held']);
});
test('an ungrounded calculation embedded in an original observation is held', () => {
  const answers = result();
  answers.pages[0].observations[1].calculation = { operation: 'sum', operands: [] };
  assert.equal(snap(answers).rows[1].evidence.status, 'held');
});
test('a table in millions cannot be misread as a table in base currency', () => {
  for (const owner of ['page','row']) {
    const answers = result(), page = answers.pages[1];
    (owner === 'page' ? page : page.observations[0]).scale = 1_000_000;
    const s = snap(answers);
    assert.equal(s.rows.find(r => r.seriesId === 'size').evidence.reason,'scaled_value');
    assert.equal(s.rows.find(r => r.seriesId === 'won').evidence.status,'held');
  }
});
test('a conflicting country or access qualifier cannot silently change the meaning of a number', () => {
  for (const qualifier of [{country:'JP'}, {access:'paywall'}, {currency:'EUR'}]) {
    const answers = result(); Object.assign(answers.pages[1].observations[0],qualifier);
    assert.throws(() => snap(answers),{code:'INVALID_SERIES'});
  }
});
test('currency estimate retains both original URL/year pairs and formula', () => {
  const e = snap().rows.find(r => r.seriesId === 'won').evidence;
  assert.deepEqual([e.value,e.unit,e.label], [130000,'KRW','추정']);
  assert.deepEqual(e.calculation.operands.map(o => [o.sourceUrl,o.year]),
    [['https://statistics.example/sales',2025],['https://statistics.example/fx',2025]]);
  assert.match(e.calculation.formula, /130000 KRW/);
});
test('a mismatched response country never becomes local evidence', () => {
  assert.throws(() => countryRows('US',result('KR')), { code: 'INVALID_RESPONSE' });
  const answers = result(); answers.pages[0].country = 'US';
  assert.throws(() => snap(answers), { code: 'INVALID_PAGE' });
});
test('duplicate canonical URLs cannot give the same page conflicting access states', () => {
  const answers = result();
  answers.pages.push(page('KR','x',[reading('secret','demand',2025,99,'people')],
    { sourceUrl: 'https://STATISTICS.example:443/annual', access: 'paywall' }));
  assert.throws(() => snap(answers), { code: 'DUPLICATE_PAGE' });
});
test('duplicate series ids cannot silently replace a published reading', () => {
  const answers = result(); answers.pages[1].observations[0].seriesId = 'buyers';
  assert.throws(() => snap(answers), { code: 'INVALID_SERIES' });
});
for (const [title, refs] of [['repeated operand',['buyers','buyers']],['missing operand',['past','bogus']],
  ['nested estimate',['change','buyers']],['foreign country id',['JP/past','buyers']]]) {
  test('refuses a recipe with ' + title, () => {
    const answers = result();
    answers.estimates.push({ seriesId:'extra', kind:'demand', operation:'sum', inputs:refs });
    assert.throws(() => snap(answers), { code:'INVALID_RECIPE' });
  });
}
test('oversized batch is rejected before iterating the entries', () => {
  const pages = new Array(2_000_000); const answers = { country:'KR', pages };
  assert.throws(() => snap(answers), { code:'INVALID_RESPONSE' });
});
test('a revised operand invalidates the previously computed snapshot', () => {
  const s = snap(); s.rows[1].evidence.value = 119;
  assert.equal(isSnapshot(s), false);
  assert.throws(() => feature.sourceForGap(s,gap()), { code:'SNAPSHOT_INVALID' });
});
test('collection dates, owner, unknown fields and country scope are checked on reload', () => {
  for (const edit of [s => { s.researchedAt = '2026-02-30T00:00:00.000Z'; }, s => { s.member = '../../'; },
    s => { s.leaked = 'raw body'; }, s => { s.rows[0].country = 'US'; }]) {
    const s = snap(); edit(s); assert.equal(isSnapshot(s),false);
  }
});
test('directly prepared citation survives the real business-plan composer', () => {
  const { material, cite } = feature.sourceForGap(snap(), gap());
  const dropped = [];
  const checked = checkPage({ lead: cite.quote, cites: [cite] }, { submit:true, part:1, paragraphs:[], files:[material] },
    reason => dropped.push(reason));
  assert.deepEqual(checked.cites, [cite], JSON.stringify(dropped));
  assert.equal(checked.lead, cite.quote);
});
test('a calculated source must be requested as an estimate and include its method', () => {
  const s = snap(), ask = gap({ seriesId:'won', kind:'marketSize', value:130000, unit:'KRW' });
  assert.equal(feature.sourceForGap(s, ask), null);
  const handoff = feature.sourceForGap(s, { ...ask,label:'추정' });
  assert.match(handoff.cite.quote, /추정/);
  assert.ok(handoff.material.lines.includes(handoff.evidence.calculation.formula));
  assert.equal(handoff.evidence.calculation.operands.length,2);
});
test('a filled slot, different figure, year, currency, country or revision is untouched', () => {
  const s = snap();
  for (const extra of [{placeholder:'[출처 1]'},{unit:'people'},{year:2024},{country:'JP'},{value:119},
    {kind:'marketSize'},{revision:2},{n:0},{field:'__proto__'}]) {
    assert.equal(feature.sourceForGap(s,gap(extra)),null);
  }
  assert.throws(() => feature.sourceForGap(s,gap({member:other})), {code:'ACCOUNT'});
});
test('exchange rates are inputs, not a market size citation', () => {
  assert.equal(feature.sourceForGap(snap(),gap({seriesId:'fx',kind:'exchangeRate',value:1300,unit:'KRW/USD'})),null);
});

function composeWith(attachment, lead) {
  return checkPage({ lead, cites: [attachment.cite] },
    { submit:true, part:1, paragraphs:[], files:[attachment.material] }, () => {});
}
for (const [unit, word] of [['USD','달러'],['MNT','투그릭'],['CNY','위안'],['JPY','엔'],['EUR','유로']]) {
  test('composer can distinguish ' + unit + ' from another currency in the document', () => {
    const answers = result();
    answers.pages[1].observations[0].unit = unit;
    const attachment = feature.sourceForGap(snap(answers),gap({ seriesId:'size', kind:'marketSize', value:100, unit }));
    const correct = '시장 규모는 100' + word + '입니다.';
    assert.equal(composeWith(attachment,correct).lead,correct);
    assert.equal(composeWith(attachment,'시장 규모는 100파운드입니다.').lead,'');
  });
}
test('supported reading in a currency the composer cannot distinguish stays in the snapshot', () => {
  const answers = result(); answers.pages[1].observations[0].unit = 'VND';
  const s = snap(answers);
  assert.equal(s.rows.find(r => r.seriesId === 'size').evidence.status,'accepted');
  assert.equal(feature.sourceForGap(s,gap({ seriesId:'size', kind:'marketSize', value:100, unit:'VND' })),null);
});
test('same publisher with separate reports receives distinct Word source numbers', () => {
  const s = snap();
  const first = feature.sourceForGap(s,gap());
  const second = feature.sourceForGap(s,gap({seriesId:'size',kind:'marketSize',value:100,unit:'USD',n:3}));
  const pages = [first,second].map(a => composeWith(a,a.cite.quote));
  assert.deepEqual(sourceList(pages).list,[first.cite.src,second.cite.src]);
  assert.match(first.cite.src,/annual/);
  assert.match(second.cite.src,/sales/);
});
test('long report URLs are preserved and produce distinct source names under the composer limit', () => {
  const urls = ['one','two'].map(end => 'https://statistics.example/' + 'report-'.repeat(22) + end);
  const attachments = urls.map(url => {
    const answers = result(); answers.pages[0].sourceUrl = url;
    const a = feature.sourceForGap(snap(answers),gap());
    assert.ok(a.material.lines.includes(url));
    assert.ok(a.cite.src.length <= 100);
    assert.equal(composeWith(a,a.cite.quote).cites[0].src,a.cite.src);
    return a;
  });
  assert.notEqual(attachments[0].cite.src,attachments[1].cite.src);
});
test('country adapter does not touch a restricted metric body', () => {
  const answers = result(), observation = answers.pages[0].observations[1];
  answers.pages[0].bodyAvailable = false;
  for (const key of ['value','unit','year','calculation']) {
    Object.defineProperty(observation,key,{ get() { throw Error('restricted body touched'); } });
  }
  assert.equal(snap(answers).rows[1].evidence.status,'unverified');
});
test('mixed unavailable and uncited operands remain unverified in either order', () => {
  const answers = result();
  delete answers.pages[1].sourceUrl;
  answers.pages[2].access = 'paywall';
  for (const refs of [['size','fx'],['fx','size']]) {
    answers.estimates = [{seriesId:'combined',kind:'marketSize',operation:'sum',inputs:refs}];
    const s = snap(answers);
    assert.ok(isSnapshot(s));
    assert.equal(s.rows.at(-1).evidence.status,'unverified');
    assert.equal(s.rows.at(-1).evidence.access,'paywall');
  }
});
test('a blocked report with no visible metrics is saved without invented figures or year', () => {
  const a = snap({ country: 'KR', pages: [{country:'KR',sourceUrl:'https://statistics.example/locked',httpStatus:401}] });
  assert.ok(isSnapshot(a));
  const only = a.rows[0].evidence;
  assert.deepEqual([only.status,only.access,only.kind,only.year,only.value],['unverified','login',null,null,null]);
  assert.equal(only.sourceUrl,'https://statistics.example/locked');
});

test('explicit recovery opens a new research baseline and expires slots from the damaged revision', async t => {
  let reads = 0;
  const { api, root } = await engine(t, ({country}) => { reads++; return result(country); });
  const original = await api.run(request);
  const folder = path.join(root, createHash('sha256').update(member).digest('hex'), 'revision-0000000000000001');
  for (const file of ['snapshot.json','backup.json']) await fs.writeFile(path.join(folder,file), 'damaged');
  await assert.rejects(api.latest(request), {code:'SNAPSHOT_CORRUPT'});
  await assert.rejects(api.run({...request,selectedCountries:['KR','JP']}), {code:'SNAPSHOT_CORRUPT'});
  assert.equal(reads,1,'ordinary research must detect total loss before reading any country');
  await assert.rejects(api.run({...request,recoverCorrupt:'true'}), TypeError);
  const reopened = await api.run({...request,recoverCorrupt:true});
  assert.equal(reads,2);
  assert.deepEqual(reopened.diff, {baseline:null,status:'recovered',changes:[]});
  assert.equal(reopened.snapshot.revision,original.snapshot.revision + 1);
  assert.deepEqual(await api.latest(request), reopened.snapshot);
  assert.deepEqual(await api.latestWithDiff(request),reopened);
  assert.equal(feature.sourceForGap(reopened.snapshot,gap({revision:original.snapshot.revision})),null);
  const healthy = await api.run({...request,recoverCorrupt:true});
  assert.equal(healthy.diff.baseline,reopened.snapshot.revision);
  assert.equal(healthy.diff.status,'compared');
});
test('an accessible page with an empty table has no market observation', () => {
  const s = snap({country:'KR',pages:[page('KR','empty',[])]});
  assert.ok(isSnapshot(s));
  assert.deepEqual(s.rows,[]);
});
test('a fragment cannot turn a blocked page into a second independent source', () => {
  const answers = result();
  answers.pages.push(page('KR','annual#preview',[],{paywalled:true}));
  assert.throws(() => snap(answers), {code:'DUPLICATE_PAGE'});
});
test('loading rejects a document presented as both blocked and public under different anchors', () => {
  const s = snap();
  const row = countryRows('KR',{country:'KR',pages:[page('KR','annual#preview',[],{paywalled:true})]})[0];
  s.rows.push(row);
  assert.equal(isSnapshot(s),false);
});
test('pagination cannot overwrite a populated citation and a later revision cannot be a baseline', () => {
  assert.equal(feature.sourceForGap(snap(),gap({src:'통계청 기존 자료'})),null);
  assert.throws(() => feature.compare(snap(result(),3),snap(result(),2)),{code:'REVISION_ORDER'});
});
test('an external recipe cannot supply a result with a conflicting currency', () => {
  const answers = result(); answers.estimates[1].unit = 'USD';
  assert.throws(() => snap(answers), {code:'INVALID_RECIPE'});
});
test('reported decimals are written without exponent notation in the attached material', () => {
  const answers = result(); answers.pages[1].observations[0].value = 1.3e-7;
  const a = feature.sourceForGap(snap(answers),gap({seriesId:'size',kind:'marketSize',value:1.3e-7,unit:'USD'}));
  assert.match(a.cite.quote,/0\.00000013달러/);
  assert.equal(composeWith(a,a.cite.quote).cites[0].src,a.cite.src);
});
test('growth estimates bind both ends of the period; comparisons preserve the horizon', () => {
  const answers = result(), oneYear = snap();
  answers.pages[0].observations[0].year = 2020;
  const longer = snap(answers,2);
  const change = feature.compare(oneYear,longer).changes.find(c => c.seriesId === 'change');
  assert.equal(change.delta,null);
  const slot = gap({seriesId:'change',year:2025,value:20,kind:'growthRate',unit:'%',label:'추정',revision:2});
  assert.equal(feature.sourceForGap(longer,slot),null);
  assert.equal(feature.sourceForGap(longer,{...slot,startYear:2024}),null);
  assert.match(feature.sourceForGap(longer,{...slot,startYear:2020}).cite.quote,/2020년부터 2025년까지/);
});
test('growth rate changes in percentage points; demand changes carry both sources', () => {
  const diff = feature.compare(snap(),snap(result('KR',125),2));
  const growth = diff.changes.find(c => c.seriesId === 'change').delta;
  assert.deepEqual([growth.value,growth.unit,growth.label],[5,'pp','추정']);
  assert.equal(growth.operands[0].year,2025);
  assert.equal(growth.operands[1].sourceUrl,'https://statistics.example/annual');
  assert.match(growth.formula,/25 % − 20 %/);
  assert.equal(diff.changes.find(c => c.seriesId === 'buyers').delta.unit,'households');
});

test('annual source roles keep their identity when the research rolls forward and after restart', async t => {
  let cycle = 0;
  const { root, api } = await engine(t, ({country}) => {
    const answers = result(country);
    const [past, latest] = answers.pages[0].observations;
    if (cycle++) {
      Object.assign(past,{year:2025,value:120});
      Object.assign(latest,{year:2026,value:150});
    }
    return answers;
  });
  assert.equal(await api.latestWithDiff(request),null);
  const first = await api.run(request);
  assert.deepEqual(await api.latestWithDiff(request),first);
  const second = await api.run(request);
  const growth = second.diff.changes.find(c => c.seriesId === 'change');
  assert.deepEqual([growth.before.value,growth.after.value,growth.delta.value,growth.delta.unit],[20,25,5,'pp']);
  const reopened = feature.createMarketDemand({root,readCountry:() => assert.fail('unexpected new research')});
  assert.deepEqual(await reopened.latestWithDiff(request),second);
});
test('an explicit estimated display precision matches the real composer without changing the evidence', () => {
  const answers = result();
  answers.pages[0].observations[0].value = 300;
  answers.pages[0].observations[1].value = 400;
  const s = snap(answers);
  const slot = gap({seriesId:'change',kind:'growthRate',year:2025,startYear:2024,unit:'%',label:'추정',value:33.3});
  assert.equal(feature.sourceForGap(s,slot),null);
  const item = feature.sourceForGap(s,{...slot, displayDecimals:1});
  assert.equal(item.evidence.value,33.3333333333333);
  assert.ok(item.cite.quote.includes('33.3%'));
  assert.ok(item.cite.quote.includes('계산값 33.3333333333333%'));
  const claim = '기간 성장률은 33.3%로 추정됩니다.';
  assert.equal(composeWith(item,claim).lead,claim);
  for (const extra of [{value:33.4},{displayDecimals:18},{unit:'people'},{label:'원문'}]) {
    assert.equal(feature.sourceForGap(s,{...slot,displayDecimals:1,...extra}),null);
  }
  assert.equal(feature.sourceForGap(s,gap({value:400,displayDecimals:0})),null);
});
test('oversized research stops collecting later countries and preserves the last complete snapshot', async t => {
  const calls = [];
  const {api} = await engine(t, ({country}) => {
    calls.push(country);
    if (calls.length === 1) return result(country);
    const ids = Array.from({length:16},(_,i) => 'component-' + i);
    const pages = ids.map(id => page(country, 'x'.repeat(1900) + id, [reading(id,'demand',2025,1,'people')]));
    return {country,pages,estimates:Array.from({length:80},(_,i) => ({
      seriesId:'sum-' + i,kind:'demand',operation:'sum',inputs:ids,
    }))};
  });
  const first = await api.run(request);
  await assert.rejects(api.run({...request,selectedCountries:['KR','JP','US','GB','FR']}),{code:'SNAPSHOT_TOO_LARGE'});
  assert.deepEqual(calls,['KR','KR','JP']);
  assert.deepEqual(await api.latest(request),first.snapshot);
});
test('a profile containing only the privacy mask cannot call the country adapter', async t => {
  const masked = structuredClone(profile);
  Object.assign(masked.fields.industry[0],{value:'[가림]',sourceSnippet:'[가림]'});
  const {api} = await engine(t, () => assert.fail('unexpected call with masked profile'));
  await assert.rejects(api.run({...request,profile:masked}),{code:'INVALID_PROFILE'});
});
test('reordering the components of a sum preserves its identity and comparable delta', () => {
  const answers = result(); answers.pages[0].observations[0].year = 2025;
  answers.estimates = [{ seriesId:'sum',kind:'demand',operation:'sum',inputs:['past','buyers']}];
  const a = snap(answers);
  answers.estimates[0].inputs.reverse();
  assert.deepEqual(feature.compare(a,snap(answers,2)).changes,[]);
  answers.pages[0].observations[0].value += 20;
  const c = feature.compare(a,snap(answers,2)).changes.find(c => c.seriesId === 'sum');
  assert.equal(c.delta.value,20);
});
test('paywall, unit change, disappeared result or unselected country yields no numeric delta', () => {
  const original = snap(), answers = result();
  answers.pages[0].access = 'login';
  answers.pages[1].observations[0].unit = 'EUR';
  answers.pages.pop(); answers.estimates = [];
  const changes = feature.compare(original,snap(answers,2)).changes;
  assert.ok(changes.length >= 4);
  assert.ok(changes.every(c => c.delta === null));
  assert.equal(changes.find(c => c.seriesId === 'fx').type,'missing');
  assert.ok(feature.compare(original,snap(result('JP'),2)).changes.every(c => c.type === 'selection' && c.delta === null));
});
test('a different target starts a comparison scope and another member is rejected', () => {
  const b = snap(result(),2,extractProfile('업종: 교육 서비스\n대상 고객: 학생'));
  assert.deepEqual(feature.compare(snap(),b),{baseline:1,status:'scope_changed',changes:[]});
  b.member = other;
  assert.throws(() => feature.compare(snap(),b),{code:'ACCOUNT'});
});

// 검수 P1-1: Word 출처 목록은 src만 싣는다. 엔진이 계산한 값은 거기서도 추정으로 읽혀야 한다.
test('a calculated figure is labeled an estimate in the Word source list, not only in the quote', () => {
  const s = snap();
  const estimate = feature.sourceForGap(s, gap({ seriesId:'won', kind:'marketSize', value:130000, unit:'KRW', label:'추정' }));
  assert.match(estimate.cite.src, /추정/);
  assert.ok(estimate.material.lines.includes(estimate.cite.src));
  const page = composeWith(estimate, '시장 규모는 130000원입니다.');
  assert.equal(page.cites[0].src, estimate.cite.src);
  const { list } = sourceList([page]);
  assert.equal(list.length, 1);
  assert.match(list[0], /추정/);
  assert.match(list[0], /statistics\.example\/sales/);
  const original = feature.sourceForGap(s, gap());
  assert.doesNotMatch(original.cite.src, /추정/);
  const growth = feature.sourceForGap(s, gap({ seriesId:'change', kind:'growthRate', value:20, unit:'%', label:'추정', startYear:2024 }));
  assert.match(growth.cite.src, /추정/);
  assert.equal(composeWith(growth, growth.cite.quote).cites[0].src, growth.cite.src);
});
test('a shortened source name for long estimate URLs keeps the estimate label', () => {
  const answers = result();
  answers.pages[1].sourceUrl = 'https://statistics.example/' + 'report-'.repeat(22) + 'sales';
  const a = feature.sourceForGap(snap(answers), gap({ seriesId:'won', kind:'marketSize', value:130000, unit:'KRW', label:'추정' }));
  assert.ok(a.cite.src.length <= 100);
  assert.match(a.cite.src, /추정/);
  assert.equal(composeWith(a, a.cite.quote).cites[0].src, a.cite.src);
  assert.match(sourceList([composeWith(a, a.cite.quote)]).list[0], /추정/);
});

// 검수 P1-2 · P2-1: 키가 든 주소나 내부 주소의 페이지는 출처 없는 수치로 보류된다.
test('a page address carrying an API key or pointing inside the network never becomes a citation', () => {
  for (const sourceUrl of ['https://apis.data.example/stat?serviceKey=SECRET123', 'http://127.0.0.1/stat',
    'https://intranet.corp/stat', 'http://[::ffff:127.0.0.1]/stat',
    // 검수 2차 P1: 경로에 키를 싣는 ECOS 요청 주소와 appId에 키를 싣는 e-Stat 주소.
    'https://ecos.bok.or.kr/api/StatisticSearch/ABCD1234EFGH5678IJKL/json/kr/1/10/731Y001/A/2025/2025/0000001',
    'https://www.e-stat.go.jp/dbview?appId=SECRET123&statsDataId=0003410379']) {
    const answers = result(); answers.pages[1].sourceUrl = sourceUrl;
    const s = snap(answers);
    assert.ok(isSnapshot(s));
    assert.deepEqual(['size','won'].map(k => s.rows.find(r => r.seriesId === k).evidence.status), ['held','held']);
    assert.ok(!/SECRET123|ABCD1234EFGH5678IJKL/.test(JSON.stringify(s)));
    assert.equal(feature.sourceForGap(s, gap({ seriesId:'size', kind:'marketSize', value:100, unit:'USD' })), null);
  }
});

// 검수 P2-2: 서로 다른 지표의 두 해로는 성장률을 만들지 않는다.
test('growth across two different series is held while the same series across years is estimated', () => {
  const mixed = { country:'KR', pages:[page('KR','sales',[
    reading('online-2024','marketSize',2024,100,'USD','online-edu'),
    reading('all-2025','marketSize',2025,1000,'USD','all-edu'),
    reading('online-2025','marketSize',2025,150,'USD','online-edu'),
  ])], estimates:[
    { seriesId:'mixed', kind:'growthRate', operation:'growth', inputs:['online-2024','all-2025'] },
    { seriesId:'online', kind:'growthRate', operation:'growth', inputs:['online-2024','online-2025'] },
  ] };
  const s = snap(mixed);
  assert.ok(isSnapshot(s));
  const bad = s.rows.find(r => r.seriesId === 'mixed').evidence;
  assert.deepEqual([bad.status, bad.reason, bad.value], ['held','incompatible_series',null]);
  const good = s.rows.find(r => r.seriesId === 'online').evidence;
  assert.deepEqual([good.status, good.value, good.label], ['accepted',50,'추정']);
  assert.equal(feature.sourceForGap(s, gap({ seriesId:'mixed', kind:'growthRate', value:900, unit:'%', label:'추정', startYear:2024 })), null);
  assert.ok(feature.sourceForGap(s, gap({ seriesId:'online', kind:'growthRate', value:50, unit:'%', label:'추정', startYear:2024 })));
});
test('growth with an unnamed end is held and a stored series key cannot be swapped', () => {
  const answers = result();
  delete answers.pages[0].observations[0].metricId;
  assert.equal(snap(answers).rows.find(r => r.seriesId === 'change').evidence.reason, 'incompatible_series');
  const s = snap();
  s.rows.find(r => r.seriesId === 'past').metricId = 'all-households';
  assert.equal(isSnapshot(s), false);
  const derived = snap(); derived.rows.find(r => r.seriesId === 'change').metricId = 'buying-households';
  assert.equal(isSnapshot(derived), false);
  const malformed = result(); malformed.pages[0].observations[0].metricId = 'Buying Households';
  assert.throws(() => snap(malformed), { code:'INVALID_SERIES' });
});
test('a renamed series between researches yields no numeric delta', () => {
  const answers = result();
  for (const o of answers.pages[0].observations) o.metricId = 'all-households';
  const changes = feature.compare(snap(), snap(answers, 2)).changes;
  for (const key of ['past','buyers','change']) assert.equal(changes.find(c => c.seriesId === key).delta, null);
});

// 검수 P2-3: 페이지나 응답에 붙은 모르는 배수 · 통화 · 단위 한정어는 무시하지 않는다.
test('an unknown multiplier, currency or unit qualifier on a page or response stops the run', async t => {
  for (const qualifier of [{ multiplier:1_000_000 }, { currency:'EUR' }, { unit:'USD' }, { unitMultiplier:1000 }]) {
    const answers = result(); Object.assign(answers.pages[1], qualifier);
    assert.throws(() => snap(answers), { code:'INVALID_PAGE' });
    const blocked = result(); Object.assign(blocked.pages[1], { access:'paywall' }, qualifier);
    assert.throws(() => snap(blocked), { code:'INVALID_PAGE' });
  }
  for (const qualifier of [{ multiplier:1000 }, { currency:'EUR' }, { scale:1000 }]) {
    const answers = { ...result(), ...qualifier };
    assert.throws(() => snap(answers), { code:'INVALID_RESPONSE' });
  }
  const { api } = await engine(t, async ({ country }) => {
    const answers = result(country); answers.pages[1].multiplier = 1_000_000; return answers;
  });
  await assert.rejects(api.run(request), { code:'INVALID_PAGE' });
  assert.equal(await api.latest(request), null);
});

// 검수 P2-4: 정상 사본이 하나도 없을 때 회원이 다시 조사를 시작할 수 있어야 한다.
test('when every copy is damaged, recovery quarantines it and the next research starts fresh', async t => {
  const { root, api } = await engine(t);
  const first = await api.run(request);
  const folder = path.join(accountFolder(root), 'revision-0000000000000001');
  await fs.writeFile(path.join(folder, 'snapshot.json'), '{');
  await fs.writeFile(path.join(folder, 'backup.json'), 'null');
  await assert.rejects(api.latest(request), { code:'SNAPSHOT_CORRUPT' });
  await assert.rejects(api.run(request), { code:'SNAPSHOT_CORRUPT' });
  await assert.rejects(api.recoverCorrupt({ ...request, current: () => false }), { code:'AUTH_CHANGED' });
  await assert.rejects(api.recoverCorrupt({ ...request, member:'../abc' }), { code:'ACCOUNT' });
  const { recovered, quarantine } = await api.recoverCorrupt(request);
  assert.equal(recovered, true);
  const kept = path.join(quarantine, 'revision-0000000000000001');
  assert.equal(await fs.readFile(path.join(kept, 'snapshot.json'), 'utf8'), '{');
  assert.equal(await fs.readFile(path.join(kept, 'backup.json'), 'utf8'), 'null');
  assert.equal(await api.latest(request), null);
  assert.equal(await api.latestWithDiff(request), null);
  const fresh = await api.run(request);
  assert.deepEqual([fresh.snapshot.revision, fresh.diff.status], [2, 'first']);
  assert.deepEqual(fresh.snapshot.rows, first.snapshot.rows);
  assert.deepEqual(await api.latest(request), fresh.snapshot);
  // 병합 검수 #8: 저장 때 알린 상태와 다시 읽은 상태가 같아야 한다.
  assert.deepEqual(await api.latestWithDiff(request), fresh);
  assert.equal(feature.sourceForGap(fresh.snapshot, gap()), null);
  assert.ok(feature.sourceForGap(fresh.snapshot, gap({ revision:2 })));
  assert.deepEqual(await api.recoverCorrupt(request), { recovered:false, quarantine:null });
});

// 병합 검수 #8: 격리 뒤에는 어느 복구 요청으로 조사해도 first, 손상본을 품고 이어 쓴 조사는 recovered로 양쪽이 같다.
test('both recovery paths report the same status on run() and on latestWithDiff()', async t => {
  const { root, api } = await engine(t);
  const damageAll = async n => {
    const folder = path.join(accountFolder(root), 'revision-' + String(n).padStart(16, '0'));
    for (const file of ['snapshot.json','backup.json','previous.json']) await fs.writeFile(path.join(folder, file), '{');
  };
  await api.run(request);
  await damageAll(1);
  assert.equal((await api.recoverCorrupt(request)).recovered, true);
  const afterReset = await api.run({ ...request, recoverCorrupt:true });
  assert.deepEqual([afterReset.snapshot.revision, afterReset.diff], [2, { baseline:null, status:'first', changes:[] }]);
  assert.deepEqual(await api.latestWithDiff(request), afterReset);
  await damageAll(2);
  await assert.rejects(api.run(request), { code:'SNAPSHOT_CORRUPT' });
  const archived = await api.run({ ...request, recoverCorrupt:true });
  assert.deepEqual([archived.snapshot.revision, archived.diff], [3, { baseline:null, status:'recovered', changes:[] }]);
  assert.deepEqual(await api.latestWithDiff(request), archived);
  const next = await api.run(request);
  assert.deepEqual([next.diff.baseline, next.diff.status], [3, 'compared']);
  assert.deepEqual(await api.latestWithDiff(request), next);
});

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {compareRead} = require('../src/office-competitors-compare.cjs');
const fixtureFile = path.join(__dirname, '../tests/fixtures/office-competitors/public-pairs.json');
const root = path.resolve(__dirname, '../..');
const providers = ['claude', 'codex'];

function replay({sources, rounds}) {
  const ids = sources.map(s => s.id);
  assert.equal(new Set(ids).size, 20);
  assert.equal(ids.length, 20);
  assert.equal(rounds.length, 4);
  const list = {own: {pages: []}, rivals: [{id: 'sample', name: '공개 페이지', pages: sources}]};
  return providers.map(provider => {
    const data = [1, 2].map(n => {
      const r = rounds.find(x => x.provider === provider && x.round === n);
      assert.ok(r);
      assert.deepEqual(r.pages.map(p => p.page), ids);
      return r;
    });
    const first = compareRead({list, pages: data[0].pages, readId: 'round-1'});
    const second = compareRead({list, state: {pages: first.nextPages}, pages: data[1].pages, readId: 'round-2'});
    // Older recordings contain only the numbers retained on disk. With a truncated current
    // set, replay can be conservative. New captures save the live verdict before applying the cap.
    const truncated = new Set(data[1].pages.filter(p=>p.priceNumbersTruncated || p.shipNumbersTruncated).map(p=>p.page));
    const verified = second.changes.filter(c=>!truncated.has(c.page));
    const measured = data[1].liveComparison;
    if(measured)assert.deepEqual(verified,measured.changes.filter(c=>!truncated.has(c.page)));
    return {
      provider,
      pairs: ids.length,
      comparable: second.pages.filter(p=>p.status==='ok' && p.baseline).length,
      counted: [first.counted, second.counted],
      alerts: truncated.size ? null : second.changes.length,
      verifiedAlerts: verified.length, truncatedPages: [...truncated],
      ...(measured ? {liveAlerts: measured.changes.length} : {}),
      aiCalls: data.map(r => r.pages.filter(p => p.ai).length),
      tokenReports: data.map(r => r.pages.filter(p => p.tokenUsage).length)
    };
  });
}

// --record reads the public URLs using the same per-page code and CLI fences as the office.
// The original offline fixture stays available for repeatable comparisons.
async function capture(sources) {
  const {createPageFetcher} = require('../src/office-page-fetch.cjs');
  const {readPage, stopsReading} = require('../src/office-feature-competitors.cjs');
  const {employeeEnv, native, featureRun} = require('../src/office-task-runtime.cjs');
  const {LIGHT_MODELS} = require('../src/office-features.cjs');
  const env = employeeEnv(process.env);
  const cwd = path.resolve(root, '../OfficeFeatureRun');
  await fs.mkdir(cwd, {recursive: true});
  if ((await fs.readdir(cwd)).length) throw new Error('OfficeFeatureRun must be empty');
  const fetcher = createPageFetcher();
  const rounds = [];
  for (const provider of providers) {
    const file = await native(provider, env);
    let previous = {};
    for (const round of [1, 2]) {
      const pages = [];
      const capturedAt = new Date().toISOString(), reader = fetcher.newRun();
      const signal = AbortSignal.timeout(20 * 60_000);
      await featureRun({
        spec: {id: randomUUID(), provider, feature: 'competitors'}, file, env, cwd,
        hooks: {signal, checkpoint: async () => !signal.aborted},
        async run({turn}) {
          for (const s of sources) {
            signal.throwIfAborted();
            const usage = {aiPages: 0};
            const row = await readPage({...s, owner: 'sample'}, {turn, model: LIGHT_MODELS[provider]}, reader, signal, usage);
            if (stopsReading(row.aiFailure)) {
              throw Object.assign(new Error(row.aiFailure), {code: row.aiFailure});
            }
            const fields = {...row, at: new Date().toISOString(), ai: usage.aiPages > 0};
            if (usage.inputTokens !== undefined || usage.outputTokens !== undefined) {
              fields.tokenUsage = {inputTokens: usage.inputTokens, outputTokens: usage.outputTokens};
            }
            pages.push(fields);
          }
        }
      });
      const result = compareRead({pages,state:{pages:previous},readId:'round-'+round,list:{rivals:[]}});
      previous = result.nextPages;
      for(const page of pages){
        for(const key of ['priceNumbers','shipNumbers']){
          if(page[key]?.length>300){
            page[key]=page[key].slice(0,300);
            page[key+'Truncated']=true;
          }
        }
      }
      rounds.push({provider, round, capturedAt, model: LIGHT_MODELS[provider].model,
        liveComparison:{changes:result.changes}, pages});
    }
  }
  const dir = path.join(root, '.tmp', 'competitors-evidence');
  await fs.mkdir(dir, {recursive: true});
  const file = path.join(dir, 'public-pairs-' + randomUUID() + '.json');
  const data = {v: 1, sources, rounds};
  await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n', {flag: 'wx'});
  console.log(file);
  return data;
}

async function main(args) {
  if (args.length && (args.length !== 1 || args[0] !== '--record')) throw new Error('Expected no arguments or --record');
  const fixture = JSON.parse(await fs.readFile(fixtureFile, 'utf8'));
  const measured = args.length ? await capture(fixture.sources) : fixture;
  console.log(JSON.stringify(replay(measured), null, 2));
}
module.exports = { replay };
if (require.main === module) main(process.argv.slice(2)).catch(err => {console.error(err.code || err.message); process.exitCode = 1;});

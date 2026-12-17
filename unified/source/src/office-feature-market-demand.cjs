'use strict';

const { createPlan } = require('./office-market-demand-plan.cjs');
const { createStore, MAX_BYTES } = require('./office-market-demand-store.cjs');
const { countryRows, validMember, isSnapshot, compare, sourceForGap } = require('./office-market-demand-snapshot.cjs');

// The host captures the authenticated session (including its generation) in
// current(). A provider receives only the selected country's research brief.
function createMarketDemand({ root, readCountry, now = Date.now }) {
  if (typeof readCountry !== 'function' || typeof now !== 'function') throw new TypeError('Invalid adapter');
  const store = createStore(root, isSnapshot);

  function check(member, current) {
    if (!validMember(member)) throw Object.assign(new Error('ACCOUNT'), { code: 'ACCOUNT' });
    if (typeof current !== 'function' || current() !== true) {
      throw Object.assign(new Error('AUTH_CHANGED'), { code: 'AUTH_CHANGED' });
    }
  }

  async function latest({ member, current }) {
    check(member, current);
    const snapshot = await store.load(member, current);
    check(member, current);
    return snapshot;
  }

  async function latestWithDiff({ member, current }) {
    check(member, current);
    const { snapshot, previous, baselineStatus, recovery } = await store.loadPair(member, current);
    check(member, current);
    if (!snapshot) return null;
    const diff = previous ? compare(previous, snapshot) : { baseline: null, status: baselineStatus, changes: [] };
    return { snapshot, diff, ...(recovery && { recovery }) };
  }

  async function run({ member, current, profile, selectedCountries, recoverCorrupt = false }) {
    check(member, current);
    if (typeof recoverCorrupt !== 'boolean') throw new TypeError('recoverCorrupt must be boolean');
    const plan = createPlan(profile, selectedCountries);
    try {
      await store.load(member, current);
    } catch (cause) {
      if (!recoverCorrupt || cause.code !== 'SNAPSHOT_CORRUPT') throw cause;
    }
    const rows = [];
    // Measure each country once. Revision 1 gives a lower bound until the
    // store allocates the real number and checks the exact serialized size.
    let bytes = Buffer.byteLength(JSON.stringify({ version: 1, member, revision: 1,
      researchedAt: '2000-01-01T00:00:00.000Z', plan, rows }));
    for (const country of plan.countries) {
      check(member, current);
      const result = await readCountry(structuredClone({
        country, industries: plan.industries, targets: plan.targets,
        queries: plan.queries.filter(q => q.country === country),
      }));
      check(member, current);
      const collected = countryRows(country, result);
      if (collected.length) {
        bytes += Buffer.byteLength(JSON.stringify(collected)) - 2 + (rows.length ? 1 : 0);
        if (bytes > MAX_BYTES) throw Object.assign(new Error('SNAPSHOT_TOO_LARGE'), { code: 'SNAPSHOT_TOO_LARGE' });
        rows.push(...collected);
      }
    }
    // Save and select the baseline in one transaction. A concurrent publisher
    // may cause the store to call this builder again with a newer baseline.
    const researchedAt = new Date(now()).toISOString();
    let diff;
    const snapshot = await store.update(member, (previous, revision, { recovered = false } = {}) => {
      check(member, current);
      const next = { version: 1, member, revision, researchedAt, plan, rows };
      diff = compare(previous, next);
      // Only a generation that archives damaged files over its lost baseline is
      // a recovery. The survey after recoverCorrupt()'s reset stays a first survey,
      // as latestWithDiff() reads both of them back.
      if (recovered) diff.status = 'recovered';
      return next;
    }, current, { recoverCorrupt });
    check(member, current);
    return { snapshot, diff };
  }

  // When no verified copy survives, the host offers a fresh start: damaged
  // files move to a quarantine folder and the next run() is a first survey.
  // run({ recoverCorrupt: true }) is the other way out: it keeps the damaged
  // files beside the new survey, which then reports 'recovered'.
  async function recoverCorrupt({ member, current }) {
    check(member, current);
    const result = await store.recoverCorrupt(member, current);
    check(member, current);
    return result;
  }

  return { run, latest, latestWithDiff, recoverCorrupt };
}

module.exports = { id: 'market-demand', name: '시장 수요 조사관', tier: 'free',
  attach: dept => dept?.name === '기획부', createPlan, createMarketDemand, compare, sourceForGap };

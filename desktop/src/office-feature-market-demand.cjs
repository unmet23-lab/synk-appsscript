'use strict';

const { createPlan } = require('./office-market-demand-plan.cjs');
const { createStore } = require('./office-market-demand-store.cjs');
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

  async function run({ member, current, profile, selectedCountries }) {
    check(member, current);
    const plan = createPlan(profile, selectedCountries);
    const rows = [];
    for (const country of plan.countries) {
      check(member, current);
      const result = await readCountry(structuredClone({
        country, industries: plan.industries, targets: plan.targets,
        queries: plan.queries.filter(q => q.country === country),
      }));
      check(member, current);
      rows.push(...countryRows(country, result));
    }
    // Save and select the baseline in one transaction. A concurrent publisher
    // may cause the store to call this builder again with a newer baseline.
    const researchedAt = new Date(now()).toISOString();
    let diff;
    const snapshot = await store.update(member, (previous, revision) => {
      check(member, current);
      const next = { version: 1, member, revision, researchedAt, plan, rows };
      diff = compare(previous, next);
      return next;
    }, current);
    check(member, current);
    return { snapshot, diff };
  }

  // When no verified copy survives, the host offers a fresh start: damaged
  // files move to a quarantine folder and the next run() is a first survey.
  async function recoverCorrupt({ member, current }) {
    check(member, current);
    const result = await store.recoverCorrupt(member, current);
    check(member, current);
    return result;
  }

  return { run, latest, recoverCorrupt };
}

module.exports = { id: 'market-demand', name: '시장 수요 조사관', tier: 'free',
  attach: dept => dept?.name === '기획부', createPlan, createMarketDemand, compare, sourceForGap };

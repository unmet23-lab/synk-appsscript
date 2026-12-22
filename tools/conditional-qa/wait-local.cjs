'use strict';
const path = require('node:path');
const { readManifest } = require('./contract.cjs');
const { REPO, validCommit, status, accepted } = require('./github.cjs');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// The PC owns the status from registration to final verdict. Never write a
// late WAIT over a pass, or cancel a hosted run to represent a pending check.
function localVerdict(current, { count, digest }) {
  if (accepted(current, count, digest)) return 'passed';
  if (!current) return 'missing';
  if (current.state === 'pending') return current.description?.startsWith('NOT RUN:') ? 'not-run' : 'pending';
  return current.state === 'success' ? 'mismatch' : 'failed';
}

const labels = {
  passed: 'Verified the exact local test manifest.',
  pending: 'Registered. PC tests are still pending.',
  'not-run': 'Registered. PC tests were not run. No local pass.'
};

async function wait({ commit, root, read = status, retryPauseMs = 10_000 }) {
  validCommit(commit);
  const manifest = readManifest(root);
  let current;
  for (let attempt = 1; ; attempt++) {
    try { current = read(commit); }
    catch (error) { if (attempt >= 3) throw error; }
    if (current || attempt >= 3) break;
    await pause(retryPauseMs);
  }
  const verdict = localVerdict(current, { count: manifest.cases.filter(row => row.route === 'local').length, digest: manifest.digest });
  if (verdict === 'missing') throw Error('No conditional-qa/local registration for ' + commit);
  if (verdict === 'failed') throw Error('Local QA has not passed: ' + current.description);
  if (verdict === 'mismatch') throw Error('Local status does not match this commit’s manifest: ' + current.description);
  console.log(labels[verdict], commit);
  return verdict;
}
// The daily schedule (2026-12-03) runs the default branch's own code on its newest commit, so it is as trusted as a push.
// It reads that commit's local result the same way: pending confirms registration only.
const TRUSTED_EVENTS = Object.freeze(['push', 'workflow_dispatch', 'schedule']);
function trusted(env = process.env) {
  return env.GITHUB_REPOSITORY === REPO && env.GITHUB_REF === 'refs/heads/master' && TRUSTED_EVENTS.includes(env.GITHUB_EVENT_NAME);
}
if (require.main === module) {
  if (!trusted()) throw Error('Local requests are restricted to the trusted master branch');
  const commit = process.env.GITHUB_SHA;
  wait({ commit, root: path.resolve(__dirname, '../..') }).then(verdict => {
    const summary = process.env.GITHUB_STEP_SUMMARY;
    const label = labels[verdict];
    if (summary) require('node:fs').appendFileSync(summary,
      label + ' [Check conditional-qa/local for ' + commit + '](https://github.com/' + REPO + '/commit/' + commit + '/checks)\n');
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { wait, trusted, TRUSTED_EVENTS, localVerdict };

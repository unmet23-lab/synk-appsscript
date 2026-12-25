'use strict';
const fs = require('node:fs'), path = require('node:path');
const { sha256 } = require('./contract.cjs');

// Known local runners use the reviewed watchdog and file concurrency. Historical
// tests, individual deadlines, input, reporter and judgment stay pinned.
const originalProfile = Object.freeze({
  legacy: '0534d5dcb5675f3696ca4d95a222dd483f89c39a8aee581366680e45ade6ebfe',
  previous: '58a85821dfcf62cfbc8ca0c2e534b80dfae8c9cf5c4cd23446ceb85ea5b80155',
  bounded: '59ea46121cf4ebeb86774a4c4a99f31b91701dac2a0314ad780c28758f2fd359',
  contract: '5a41b5e12c0a982d8ab42bb5adaac3bef0c1bba7cdd9e88e061e5368e6be14f1',
  reporter: '054c1b5949c0ec3a08be382417b66efcac32048405a4a46d6658006aacf0d577',
});
// Never combine an older judge with a newer runner. Changes to any pinned file
// use the checkout's own runner until a new complete tuple has been reviewed.
const orderedProfile = Object.freeze({
  legacy: '9cd1447c0029f7e180eee81d03cec9bd45c4f9eb33e1e6d3ce8a8997da5740f6',
  previous: 'bf1c93af1c75d1a55a7a00a2cab5711f6b5c297c12f862a5139672ef08bdf7c3',
  bounded: '1fe00d25585b839bd06ed6e2a7c68849bbedfd7b040461b37390facf8f2169b1',
  contract: 'bef1b27828b4e2b24443b79239b5393b122841be9d9a2d756da1095755eaa1a6',
  reporter: '054c1b5949c0ec3a08be382417b66efcac32048405a4a46d6658006aacf0d577',
});
const approved = Object.freeze([originalProfile, orderedProfile]);
function digest(folder, file) {
  return sha256(fs.readFileSync(path.join(folder, file), 'utf8').replace(/\r\n/g, '\n'));
}
function matchingProfile(root, operator = __dirname, profiles = approved) {
  const target = path.join(root, 'tools/conditional-qa');
  const requested = digest(target, 'run.cjs');
  for (const pair of [].concat(profiles)) {
    if (requested !== pair.legacy && requested !== pair.previous) continue;
    const executed = digest(operator, 'run.cjs');
    if (executed !== pair.bounded) continue;
    const contract = digest(target, 'contract.cjs');
    if (contract !== pair.contract || digest(operator, 'contract.cjs') !== contract) continue;
    const reporter = digest(target, 'reporter.cjs');
    if (reporter === pair.reporter) return { requested, executed, contract, reporter };
  }
  return null;
}
function runnerFor(root, operator, profiles) {
  return matchingProfile(root, operator, profiles) ? __filename : path.join(root, 'tools/conditional-qa/run.cjs');
}
async function runPreparedLocal(root, output, contextFile) {
  const context = JSON.parse(fs.readFileSync(contextFile, 'utf8'));
  if (!path.isAbsolute(output) || fs.existsSync(path.join(output, 'result.json'))) throw Error('Use a new absolute output directory');
  const profile = matchingProfile(root);
  if (context.version !== 1 || context.candidate || path.resolve(context.root) !== root || !profile) {
    throw Error('Unrecognized local verification context or watchdog');
  }
  fs.writeFileSync(path.join(output, 'profile-watchdog.json'), JSON.stringify({
    inputDigest: context.inputDigest, ...profile,
  }, null, 2), {flag: 'wx'});
  const { run } = require('./run.cjs');
  return run({route: 'local', root, output, context});
}
if (require.main === module) {
  const [routeFlag, route, outFlag, output, contextFlag, context] = process.argv.slice(2);
  if (routeFlag !== '--route' || route !== 'local' || outFlag !== '--output' || contextFlag !== '--context') throw Error('Expected a prepared local run');
  runPreparedLocal(process.cwd(), output, context).then(result => { process.exitCode = result.ok ? 0 : 1; })
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { runnerFor, matchingProfile, approved };

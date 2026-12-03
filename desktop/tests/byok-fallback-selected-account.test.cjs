'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createSubscriptionText} = require('../src/byok-fallback-subscription-text.cjs');
const {createSolioByokApp} = require('../src/solio-byok-app.cjs');

test('한도 판독 뒤 선택 계정이 바뀌면 유료 전송 전에 예약을 풀고, 새 판독 후에만 전송한다', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-selected-row-'));
  const row = {source:'auto', service:'claude', id:'row-a', email:'first@example.invalid', folder:'a'};
  const now = () => Date.UTC(2026, 11, 3);
  const text = createSubscriptionText({rows:() => [row], now, detectTools:async () => {},
    readConfirmed:async account => ({state:'ok', email:account.email, byok:{transportOk:true},
      live:{readAt:now(), weekly:{usedPercent:100, resetsAt:now() + 3600_000}}})});
  let change = () => {}, paid = 0;
  const mask = bytes => Buffer.from(bytes.map(b => b ^ 0xaa));
  // Matches the public envelope header used by the simulated Windows vault.
  const envelope = Buffer.concat([Buffer.from('445041504901000000d08c9ddf0115d1118c7a00c04fc297eb','hex'), Buffer.alloc(100)]);
  fs.writeFileSync(path.join(directory,'Local State'), JSON.stringify({os_crypt:{encrypted_key:envelope.toString('base64')}}));
  const app = createSolioByokApp({directory, sessionDataPath:directory, now,
    accountStatus:() => ({signedIn:true, account:{synk_user_id:'fixture-member'}, sessionGeneration:1}),
    subscriptions:() => text,
    safeStorage:{isEncryptionAvailable:() => true, getSelectedStorageBackend:() => 'gnome_libsecret',
      encryptString:s => mask(Buffer.from(s)), decryptString:b => mask(b).toString()},
    adapters:{claude:{verifyKey:async () => true, prepare(payload) {
      change();
      return {request:payload, maxTokens:{inputTokens:2, outputTokens:2},
        rates:{inputMicrosPerMillion:1_000_000, outputMicrosPerMillion:1_000_000}};
    }, async execute() {
      paid++;
      row.email = 'changed-after-dispatch@example.invalid';
      return {value:'가짜 응답', usage:{inputTokens:1, outputTokens:1}};
    }}}});
  t.after(() => {app.close(); fs.rmSync(directory,{recursive:true, force:true});});
  const scope = {provider:'claude', accountId:row.id};
  const {stamp} = await app.call('state', scope);
  const call = (action, input = {}) => app.call(action, {...scope, stamp, ...input});
  assert.deepEqual(await call('register', {key:'sk-' + 'ant-SYNTHETIC_fixture_only'}), {ok:true});
  assert.deepEqual(await call('policy', {enabled:true, dailyMicros:10, monthlyMicros:10}), {ok:true});
  const ask = requestId => call('ask', {requestId, text:'설치판 합성 질문'});
  for (const field of ['email','folder']) {
    change = () => {row[field] = field === 'email' ? 'second@example.invalid' : 'b';};
    assert.deepEqual(await ask('moved-' + field), {ok:false, code:'account_changed'});
    const state = await call('state');
    assert.equal(state.pending.length, 0);
    assert.deepEqual(state.budget.daily, {spentMicros:0, reservedMicros:0});
    assert.equal(paid, 0);
  }
  change = () => {};
  assert.deepEqual(await ask('confirmed'), {ok:true, route:'byok', chargedMicros:2, value:'가짜 응답'});
  assert.equal(paid, 1);
});

'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {format, inspect} = require('node:util');
const {Console} = require('node:console');
const {Writable} = require('node:stream');
const {createHash} = require('node:crypto');
const {createKeyVault, maskDiagnostics, maskProviderResult, classifyProviderError} = require('../src/byok-fallback-vault.cjs');

const keys = {
  claude: 'sk-' + 'ant-' + 'synthetic_fixture'.repeat(2),
  openai: 'sk-' + 'proj-' + 'synthetic_fixture'.repeat(2),
  gemini: 'AI' + 'za' + 'F'.repeat(35),
};
const assertNoKeys = (...outputs) => {
  for (const output of outputs) {
    for (const key of Object.values(keys)) assert.equal(String(output).includes(key), false);
  }
};

// In this fake OS keyring, ciphertext is just an opaque handle to a separate map.
function fixture(platform = 'win32') {
  const store = new Map();
  const protectedRecords = new Map();
  const accepted = new Set();
  function approve(memberId, provider, key) {
    const fingerprint = createHash('sha256').update(key, 'utf8').digest('hex');
    accepted.add(JSON.stringify([memberId, provider, fingerprint]));
  }
  function isKeyVerified({memberId, provider, fingerprint}) {
    return accepted.has(JSON.stringify([memberId, provider, fingerprint]));
  }
  for (const member of ['alice', 'bob']) {
    for (const [provider, key] of Object.entries(keys)) approve(member, provider, key);
  }
  let nextHandle = 0;
  const safeStorage = {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString(value) {
      const id = 'handle-' + ++nextHandle;
      protectedRecords.set(id, value);
      return Buffer.from(id);
    },
    decryptString(bytes) {
      assert.ok(Buffer.isBuffer(bytes));
      if (!protectedRecords.has(bytes.toString())) throw Error(keys.openai);
      return protectedRecords.get(bytes.toString());
    },
  };
  const vault = createKeyVault({platform, store, safeStorage, isKeyVerified});
  return {store, protectedRecords, safeStorage, isKeyVerified, accepted, approve, vault};
}

for (const [provider, key] of Object.entries(keys)) {
  test(provider + ': encrypted round trip invokes the provider synchronously', async () => {
    const {vault, store} = fixture();
    vault.saveKey('alice', provider, key);
    const [[slot, bytes]] = store;
    assert.ok(Buffer.isBuffer(bytes));
    assertNoKeys(slot, bytes.toString());
    assert.ok(!slot.includes('alice'));
    assert.equal(vault.hasUsableKey('alice', provider), true);
    let calls = 0;
    const response = vault.withKey('alice', provider, actual => {
      assert.equal(actual, key);
      calls++;
      return {usage: {inputTokens: 5, outputTokens: 7}};
    });
    assert.equal(calls, 1);
    assert.deepEqual(await response, {usage: {inputTokens: 5, outputTokens: 7}});
  });
}

test('swapping ciphertext between two members cannot authorize a provider call', async () => {
  const {vault, store} = fixture();
  for (const member of ['alice', 'bob']) vault.saveKey(member, 'openai', keys.openai);
  const [[aliceSlot], [, bobRecord]] = store;
  store.set(aliceSlot, bobRecord);
  assert.equal(vault.hasUsableKey('alice', 'openai'), false);
  await assert.rejects(vault.withKey('alice', 'openai', assert.fail), {code: 'KEY_UNAVAILABLE'});
  assert.equal(vault.hasUsableKey('bob', 'openai'), true);
});

test('ciphertext from another provider is rejected before callback entry', async () => {
  const {store, vault} = fixture();
  vault.saveKey('alice', 'claude', keys.claude);
  vault.saveKey('alice', 'openai', keys.openai);
  const [[, claudeRecord], [openaiSlot]] = store;
  store.set(openaiSlot, claudeRecord);
  await assert.rejects(vault.withKey('alice', 'openai', assert.fail), {code: 'KEY_UNAVAILABLE'});
});

test('hashed slot names are safe for members whose IDs contain path delimiters', () => {
  const {store, vault} = fixture();
  for (const member of ['a/b', 'a_b', '../b', '__proto__']) vault.saveKey(member, 'claude', keys.claude);
  assert.equal(store.size, 4);
  for (const slot of store.keys()) assert.match(slot, /^solio-byok-v1-[a-f0-9]{64}$/);
});

test('a new vault instance reads existing ciphertext with the same OS protector', async () => {
  const {store, vault, safeStorage, isKeyVerified} = fixture();
  vault.saveKey('alice', 'gemini', keys.gemini);
  const reopened = createKeyVault({store, safeStorage, isKeyVerified, platform: 'win32'});
  assert.equal(await reopened.withKey('alice', 'gemini', key => key === keys.gemini), true);
});

test('replacing a key is scoped to its member and provider', async () => {
  const {vault, store, approve} = fixture();
  for (const member of ['alice', 'bob']) vault.saveKey(member, 'openai', keys.openai);
  const next = keys.openai + '-replacement';
  vault.saveKey('alice', 'openai', next);
  assert.equal(store.size, 2);
  assert.equal(vault.hasUsableKey('alice', 'openai'), false);
  await assert.rejects(vault.withKey('alice', 'openai', assert.fail), {code: 'KEY_UNAVAILABLE'});
  approve('alice', 'openai', next);
  assert.equal(await vault.withKey('alice', 'openai', key => key === next), true);
  assert.equal(await vault.withKey('bob', 'openai', key => key === keys.openai), true);
});

test('saving a valid ciphertext cannot create provider verification evidence', async () => {
  const {vault, accepted, approve} = fixture();
  accepted.clear();
  vault.saveKey('alice', 'gemini', keys.gemini);
  assert.equal(accepted.size, 0);
  assert.equal(vault.hasUsableKey('alice', 'gemini'), false);
  await assert.rejects(vault.withKey('alice', 'gemini', assert.fail), {code: 'KEY_UNAVAILABLE'});
  approve('alice', 'gemini', keys.gemini);
  assert.equal(vault.hasUsableKey('alice', 'gemini'), true);
  accepted.clear();
  await assert.rejects(vault.withKey('alice', 'gemini', assert.fail), {code: 'KEY_UNAVAILABLE'});
});

test('evidence for the same bytes under another member or provider cannot authorize this key', () => {
  const {vault, accepted, approve} = fixture();
  accepted.clear();
  vault.saveKey('alice', 'claude', keys.claude);
  approve('bob', 'claude', keys.claude);
  approve('alice', 'openai', keys.claude);
  assert.equal(vault.hasUsableKey('alice', 'claude'), false);
  approve('alice', 'claude', keys.claude);
  assert.equal(vault.hasUsableKey('alice', 'claude'), true);
});

test('missing, failed, truthy and async verification sources are all denied', async () => {
  const {vault, store, safeStorage} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  for (const isKeyVerified of [undefined, () => false, () => 'true', async () => true,
    async () => { throw Error(keys.openai); }, () => { throw Error(keys.claude); }]) {
    const unverified = createKeyVault({store, safeStorage, platform: 'win32', isKeyVerified});
    assert.equal(unverified.hasUsableKey('alice', 'openai'), false);
    await assert.rejects(unverified.withKey('alice', 'openai', assert.fail), {code: 'KEY_UNAVAILABLE'});
  }
});

test('the verification adapter receives only the member, provider and exact UTF-8 SHA-256 digest', async () => {
  const {vault, store, safeStorage} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const fingerprint = createHash('sha256').update(keys.openai, 'utf8').digest('hex');
  let seen;
  const unavailable = createKeyVault({store, safeStorage, platform: 'win32', isKeyVerified(scope) {
    seen = scope;
    throw Error(fingerprint);
  }});
  await assert.rejects(unavailable.withKey('alice', 'openai', assert.fail), error => {
    assert.ok(!inspect(error).includes(fingerprint));
    assertNoKeys(inspect(error));
    return error.code === 'KEY_UNAVAILABLE';
  });
  assert.deepEqual(seen, {memberId: 'alice', provider: 'openai', fingerprint});
  assert.equal(maskDiagnostics(seen).fingerprint, '[REDACTED]');
});

test('removal works even with a locked OS keyring and leaves other slots intact', () => {
  const {store, vault, safeStorage} = fixture();
  for (const provider of ['claude', 'openai']) vault.saveKey('alice', provider, keys[provider]);
  safeStorage.isEncryptionAvailable = () => false;
  vault.removeKey('alice', 'openai');
  vault.removeKey('alice', 'openai');
  safeStorage.isEncryptionAvailable = () => true;
  assert.equal(store.size, 1);
  assert.equal(vault.hasUsableKey('alice', 'openai'), false);
  assert.equal(vault.hasUsableKey('alice', 'claude'), true);
});

test('invalid owner and provider identities cannot create slots', () => {
  const {store, vault} = fixture();
  for (const member of [null, {}, '', '   ', 'alice\n', 'A'.repeat(257)]) {
    assert.throws(() => vault.saveKey(member, 'claude', keys.claude), {code: 'INVALID_KEY_SCOPE'});
  }
  for (const provider of ['constructor', '__proto__', 'company', null]) {
    assert.throws(() => vault.saveKey('alice', provider, keys.claude), {code: 'INVALID_KEY_SCOPE'});
  }
  assert.equal(store.size, 0);
});

test('provider format, size and control characters are checked before encryption', () => {
  const {store, vault} = fixture();
  for (const [provider, bad] of [
    ['openai', keys.claude], ['claude', keys.openai], ['gemini', keys.gemini.slice(0, -1)],
    ['openai', keys.openai + '\n'], ['openai', keys.openai + 'x'.repeat(512)],
    ['claude', 'ant-fake'], ['claude', keys.claude + '/'],
  ]) assert.throws(() => vault.saveKey('alice', provider, bad), {code: 'INVALID_KEY_FORMAT'});
  assert.equal(store.size, 0);
});

test('save fails closed without OS encryption and once protected records become unreadable', async () => {
  const {store, safeStorage, vault} = fixture();
  safeStorage.isEncryptionAvailable = () => false;
  assert.throws(() => vault.saveKey('alice', 'openai', keys.openai), {code: 'SECURE_STORAGE_UNAVAILABLE'});
  assert.equal(store.size, 0);
  safeStorage.isEncryptionAvailable = () => true;
  vault.saveKey('alice', 'openai', keys.openai);
  safeStorage.isEncryptionAvailable = () => { throw Error(keys.openai); };
  assert.equal(vault.hasUsableKey('alice', 'openai'), false);
  await assert.rejects(vault.withKey('alice', 'openai', assert.fail), {code: 'SECURE_STORAGE_UNAVAILABLE'});
});

for (const backend of ['basic_text', 'unknown', undefined]) {
  test('Linux denies unprotected or unknown backend ' + String(backend), () => {
    const {safeStorage, store, vault} = fixture('linux');
    safeStorage.getSelectedStorageBackend = () => backend;
    assert.throws(() => vault.saveKey('alice', 'openai', keys.openai), {code: 'SECURE_STORAGE_UNAVAILABLE'});
    assert.equal(store.size, 0);
  });
}

test('Linux protected keyring and macOS both allow the requested member record', () => {
  for (const platform of ['linux', 'darwin']) {
    const {vault} = fixture(platform);
    vault.saveKey('alice', 'gemini', keys.gemini);
    assert.equal(vault.hasUsableKey('alice', 'gemini'), true);
  }
});

test('an unknown ciphertext, empty record and oversized payload all deny access', async () => {
  const {store, vault} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const [slot] = store.keys();
  for (const bad of [Buffer.from('invalid-handle'), Buffer.alloc(0), Buffer.alloc(65537), keys.openai]) {
    store.set(slot, bad);
    await assert.rejects(vault.withKey('alice', 'openai', assert.fail), error => {
      assertNoKeys(error.message, error.stack, inspect(error));
      return error.code === 'KEY_UNAVAILABLE';
    });
  }
});

test('decrypted records must have the expected schema, version and key form', () => {
  const {store, vault, protectedRecords} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const [[slot, opaque]] = store;
  for (const record of ['null', keys.openai, JSON.stringify({version: 2, slot, key: keys.openai}),
    JSON.stringify({version: 1, slot, key: keys.claude})]) {
    protectedRecords.set(opaque.toString(), record);
    assert.equal(vault.hasUsableKey('alice', 'openai'), false);
  }
});

test('storage and encryption exceptions cannot leak their raw messages or cause', () => {
  const {store, safeStorage, vault} = fixture();
  const fail = () => { throw Error(keys.claude, {cause: keys.gemini}); };
  const cleanError = error => {
    assertNoKeys(error.message, error.stack, JSON.stringify(error), inspect(error));
    return true;
  };
  safeStorage.encryptString = fail;
  assert.throws(() => vault.saveKey('alice', 'claude', keys.claude), cleanError);
  safeStorage.encryptString = () => Buffer.from('opaque');
  store.set = fail;
  store.delete = fail;
  assert.throws(() => vault.saveKey('alice', 'claude', keys.claude), cleanError);
  assert.throws(() => vault.removeKey('alice', 'claude'), cleanError);
});

for (const delayed of [false, true]) {
  test('provider ' + (delayed ? 'async rejection' : 'sync throw') + ' preserves billing code without raw details', async () => {
    const {vault} = fixture();
    vault.saveKey('alice', 'openai', keys.openai);
    const fail = key => {
      const error = Object.assign(Error('failed ' + key, {cause: {key}}), {
        status: 429, error: {code: 'insufficient_quota', message: keys.claude},
        config: {headers: {Authorization: key}},
      });
      if (delayed) return Promise.reject(error);
      throw error;
    };
    await assert.rejects(vault.withKey('alice', 'openai', fail), error => {
      assert.deepEqual({...error}, {code: 'insufficient_quota', status: 429});
      assertNoKeys(error.message, error.stack, inspect(error), JSON.stringify(error));
      return true;
    });
  });
}

test('structured 402, invalid_key and Gemini invalid-key details survive scrubbing', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'gemini', keys.gemini);
  for (const [original, code, status] of [
    [{response: {status: 402}}, 'PROVIDER_FAILED', 402],
    [{code: 'invalid_key'}, 'invalid_key', undefined],
    [{error: {code: 400, details: [{reason: 'API_KEY_INVALID'}]}}, 'invalid_key', 400],
  ]) {
    await assert.rejects(vault.withKey('alice', 'gemini', () => Promise.reject(original)), error => {
      assert.equal(error.code, code);
      assert.equal(error.status, status);
      return true;
    });
  }
});

test('error text alone never becomes a provider billing classification', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  await assert.rejects(vault.withKey('alice', 'openai', () => {
    throw Error('402 / insufficient_quota / invalid_key / ' + keys.openai);
  }), {code: 'PROVIDER_FAILED'});
});

test('HTTP 402 is recognized at every supported wrapper as a number or numeric string', () => {
  for (const value of [402, '402']) {
    for (const raw of [{status: value}, {statusCode: value}, {response: {status: value}},
      {body: {code: value}}, {response: {data: {error: {code: value}}}}]) {
      assert.equal(classifyProviderError(raw).status, 402);
    }
  }
  assert.equal(classifyProviderError({status: '402 '}).status, undefined);
  assert.equal(classifyProviderError({status: true}).status, undefined);
});

test('billing and authentication statuses take priority over transport wrappers', () => {
  assert.equal(classifyProviderError({status: 502, error: {code: '401'}}).status, 401);
  assert.equal(classifyProviderError({status: 401, response: {status: 402}}).status, 402);
  assert.equal(classifyProviderError({status: 402, response: {status: 401}}).status, 402);
});

test('empty outer error cannot hide nested invalid-key or quota classifications', () => {
  for (const code of ['invalid_key', 'invalid_api_key', 'insufficient_quota']) {
    const raw = {error: {}, response: {status: 429, data: {error: {code, message: keys.gemini}}}};
    const clean = classifyProviderError(raw);
    assert.equal(clean.code, code);
    assert.equal(clean.status, 429);
    assertNoKeys(clean.message, clean.stack, inspect(clean));
  }
  const raw = {status: 503, error: {type: 'transport_failure', error: {type: 'authentication_error'}}};
  assert.equal(classifyProviderError(raw).code, 'invalid_key');
});

test('a provider credit_balance_exhausted code maps to insufficient_quota', () => {
  const code = 'credit_balance_exhausted';
  for (const raw of [{code}, {response: {status: 429, data: {error: {code}}}}]) {
    assert.equal(classifyProviderError(raw, 'openai').code, 'insufficient_quota');
  }
  assert.equal(classifyProviderError({status: 429, message: code}, 'openai').code, 'PROVIDER_FAILED');
});

test('Claude HTTP 400 with its structured low-balance message opens the billing classification', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'claude', keys.claude);
  const raw = {status: 400, error: {type: 'error', error: {
    type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. ' + keys.claude,
  }}};
  await assert.rejects(vault.withKey('alice', 'claude', () => Promise.reject(raw)), error => {
    assert.equal(error.status, 400);
    assert.equal(error.code, 'insufficient_quota');
    assertNoKeys(inspect(error));
    return true;
  });
});

test('plain messages, other providers, generic 429 and mismatched fields do not identify low balance', () => {
  const message = 'Your credit balance is too low to access the Anthropic API.';
  const structured = {type: 'invalid_request_error', message};
  for (const [raw, provider] of [
    [{status: 400, message}, 'claude'],
    [{status: 400, error: structured}, 'openai'],
    [{status: 400, error: structured}, 'gemini'],
    [{status: 429, error: structured}, 'claude'],
    [{code: 400, error: structured}, 'claude'],
    [{status: 400, message, error: {type: 'invalid_request_error'}}, 'claude'],
    [{status: 400, error: {...structured, message: 'User text: ' + message}}, 'claude'],
    [{status: 400, error: {...structured, message: 'Your credit balance is too lowered'}}, 'claude'],
    [{status: 400, error: {...structured, type: 'rate_limit_error'}}, 'claude'],
  ]) assert.equal(classifyProviderError(raw, provider).code, 'PROVIDER_FAILED');
});

test('provider success cannot echo credentials in texts, field names, headers or raw buffers', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const result = await vault.withKey('alice', 'openai', async key => ({
    usage: {outputTokens: 7}, [key]: key, output: [keys.claude, keys.gemini], data: Buffer.from(key),
    headers: {authorization: 'Bearer ' + key, 'X-Goog-Api-Key': keys.gemini, cookie: 'session=' + keys.claude},
  }));
  assert.deepEqual(result.usage, {outputTokens: 7});
  assert.equal(result.data, '[REDACTED]');
  assert.deepEqual(result.headers, {authorization: 'Bearer [REDACTED]', 'X-Goog-Api-Key': '[REDACTED]', cookie: 'session=[REDACTED]'});
  assertNoKeys(inspect(result), JSON.stringify(result));
});

// Synthetic shapes only, assembled at run time so the source holds no key-like literal.
const shapes = {
  claude: 'sk-' + 'ant-' + 'api03-' + 'Zq9'.repeat(30),
  project: 'sk-' + 'proj-' + 'Lm4_'.repeat(12),
  service: 'sk-' + 'svcacct-' + 'Rt7-'.repeat(8),
  legacy: 'sk-' + 'T3kz'.repeat(12),
  live: 'sk-' + 'live-' + 'Pw2'.repeat(8),
  gemini: 'AI' + 'za' + 'Sy9_Q-'.repeat(5) + 'abcde',
};
const prose = 'Our risk-adjusted-return model ships in the task-management-app; see desk-test-plan and ' +
  'the bearer of the token, a Bearer authentication flow, and the sk-learn wrapper.';

test('응답 본문의 일반 낱말 · 필드 이름 · base64는 그대로 두고 키만 가린다', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const base64 = 'iVBORw0KGgo' + 'aiza' + 'Q'.repeat(35) + '/xAIza' + 'Q'.repeat(35) + 'AIZA' + 'Q'.repeat(35) + '==';
  const structured = {key: 'primary', token: 'next-page', password: 'hunter2-example', secret: 'plot twist',
    apiKey: 'YOUR_API_KEY', authorization: 'granted', cookie: 'chocolate chip'};
  const result = await vault.withKey('alice', 'openai', () => ({
    value: {text: prose + ' Leaked: ' + shapes.claude + ' and ' + shapes.gemini + '.', structured, image: base64},
  }));
  assert.equal(result.value.text, prose + ' Leaked: [REDACTED] and [REDACTED].');
  assert.deepEqual(result.value.structured, structured);
  assert.equal(result.value.image, base64);
});

test('실제 키 모양은 어느 자리에 있든 본문과 진단 모두에서 빠짐없이 가린다', () => {
  const contexts = [
    k => k, k => 'key ' + k + ' end', k => '"' + k + '"', k => 'x-api-key:' + k, k => 'GOOGLE_API_KEY=' + k,
    k => 'https://example.invalid/v1?key=' + k + '&alt=json', k => 'q=key%3D' + k, k => '(' + k + ')',
    k => 'line one\n' + k + '\nline two', k => 'Authorization: Bearer ' + k,
  ];
  for (const scrub of [value => maskProviderResult(value), maskDiagnostics]) {
    for (const key of Object.values(shapes)) {
      for (const place of contexts) {
        const clean = scrub({text: place(key), list: [place(key)], [place(key)]: 1});
        const output = JSON.stringify(clean);
        assert.ok(!output.includes(key), place(key));
        assert.match(output, /REDACTED/);
      }
    }
  }
});

test('진단은 자격 증명 필드를 가리지만 일반 낱말과 대소문자가 다른 글은 남긴다', () => {
  const clean = maskDiagnostics({text: prose, upper: 'SK-ANT-' + 'X'.repeat(20) + ' aiza' + 'q'.repeat(35),
    key: 'primary', token: 'next-page', password: 'hunter2-example', nested: {apiKey: 'value'}});
  assert.equal(clean.text.startsWith('Our risk-adjusted-return model ships in the task-management-app; see desk-test-plan'), true);
  assert.equal(clean.upper, 'SK-ANT-' + 'X'.repeat(20) + ' aiza' + 'q'.repeat(35));
  assert.deepEqual([clean.key, clean.token, clean.password, clean.nested.apiKey],
    ['[REDACTED]', '[REDACTED]', '[REDACTED]', '[REDACTED]']);
});

test('본문은 등록된 키가 낱말에 붙어 있어도 원문 그대로 찾아 가린다', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const result = await vault.withKey('alice', 'openai', key => ({value: 'prefix' + key + 'suffix', [key + 'x']: 1}));
  assert.equal(result.value, 'prefix[REDACTED]suffix');
  assert.deepEqual(Object.keys(result), ['value', '[REDACTED]x']);
});

test('logs and JSON diagnostics mask multiple unrelated key patterns and bearer tokens', () => {
  const original = {text: Object.values(keys).join(' ; ') + ' Bearer dummy-header', access_token: 'dummy-token'};
  const clean = maskDiagnostics(original);
  assertNoKeys(format('%o', clean), inspect(clean), JSON.stringify(clean));
  assert.ok(!clean.text.includes('dummy-header'));
  assert.equal(clean.access_token, '[REDACTED]');
  assert.ok(original.text.includes(keys.claude));
});

test('structured model results preserve ordinary keys, lexical tokens and bearer-bond prose', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const business = {key: 'invoice-7', token: 'paragraph', text: 'Bearer bonds mature tomorrow'};
  const reply = await vault.withKey('alice', 'openai', key => ({
    rows: [business, {key, token: keys.claude}],
    headers: {key: 'opaque', 'x-auth-token': 'opaque'}, auth: {token: 'opaque'}, id_token: 'opaque',
  }));
  assert.deepEqual(reply.rows[0], business);
  assertNoKeys(inspect(reply));
  assert.ok(!JSON.stringify(reply).includes('opaque'));
  assert.equal(maskDiagnostics(reply).rows[0].token, '[REDACTED]');
});

test('SDK credentials in serialized headers and normalized field names do not reach diagnostics', () => {
  const diagnostics = maskDiagnostics({
    http: '{"Authorization":"Basic opaqueBase64","X-Goog-Api-Key":"opaqueSecret"}',
    trace: 'x-auth-token: opaqueHeader',
    headers: {'X-Auth-Token': 'opaqueHeader', 'id_token': 'opaqueIdentity', privateKey: 'opaqueIdentity'},
  });
  assert.ok(!JSON.stringify(diagnostics).includes('opaque'));
});

test('native fetch Response status is recognized without calling arbitrary or overridden getters', () => {
  const http = new Response(null, {status: 402});
  Object.defineProperty(http, 'status', {get() { throw Error(keys.openai); }});
  assert.equal(classifyProviderError({response: http}, 'openai').status, 402);
  let reads = 0;
  const lookalike = Object.create({get status() { reads++; return 402; }});
  assert.equal(classifyProviderError({response: lookalike}, 'openai').status, undefined);
  assert.equal(reads, 0);
});

test('a missing verifier avoids OS decryption and rotation or deletion invalidates prior readiness', async () => {
  const {vault, store, safeStorage, approve} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const decrypt = safeStorage.decryptString;
  let reads = 0;
  safeStorage.decryptString = bytes => { reads++; return decrypt(bytes); };
  const unavailable = createKeyVault({store, safeStorage, platform: 'win32'});
  assert.equal(unavailable.hasUsableKey('alice', 'openai'), false);
  assert.equal(reads, 0);
  assert.equal(vault.hasUsableKey('alice', 'openai'), true);
  const replacement = keys.openai + '_new';
  await Promise.resolve().then(() => vault.saveKey('alice', 'openai', replacement));
  await assert.rejects(vault.withKey('alice', 'openai', assert.fail), {code: 'KEY_UNAVAILABLE'});
  approve('alice', 'openai', replacement);
  assert.equal(await vault.withKey('alice', 'openai', key => key === replacement), true);
  await Promise.resolve().then(() => vault.removeKey('alice', 'openai'));
  await assert.rejects(vault.withKey('alice', 'openai', assert.fail), {code: 'KEY_UNAVAILABLE'});
});

test('diagnostic export cannot invoke getters, custom inspectors or toJSON hooks', () => {
  let invoked = 0;
  const spy = () => { invoked++; return keys.claude; };
  const payload = {get value() { return spy(); }, toJSON: spy, [Symbol.for('nodejs.util.inspect.custom')]: spy};
  payload.link = payload;
  payload.error = Object.assign(Error(keys.openai, {cause: keys.gemini}), {status: 503});
  Object.defineProperty(payload.error, 'response', {get: spy});
  const clean = maskDiagnostics(payload);
  assert.deepEqual(clean.error, {code: 'PROVIDER_FAILED', status: 503});
  assertNoKeys(JSON.stringify(clean), inspect(clean));
  assert.equal(invoked, 0);
});

test('captured console output and exported diagnostics contain zero fixture credentials', async () => {
  const {vault} = fixture();
  for (const [provider, key] of Object.entries(keys)) vault.saveKey('alice', provider, key);
  let captured = '';
  const sink = new Writable({write(chunk, encoding, done) { captured += chunk.toString(); done(); }});
  const logger = new Console({stdout: sink, stderr: sink});
  for (const provider of Object.keys(keys)) {
    const reply = await vault.withKey('alice', provider, key => ({message: 'echo ' + key}));
    logger.info(reply);
    logger.log(JSON.stringify(maskDiagnostics({reply, headers: {Authorization: keys[provider]}})));
    try {
      await vault.withKey('alice', provider, key => { throw Object.assign(Error(key), {status: 402}); });
      assert.fail('expected a provider error');
    } catch (error) {
      assert.equal(error.status, 402);
      logger.error(error);
    }
  }
  assert.match(captured, /REDACTED/);
  assert.match(captured, /PROVIDER_FAILED/);
  assertNoKeys(captured);
});

test('진단에서 일반적인 task-id와 disk-full은 보존하고 앞말에 붙은 키도 가린다', () => {
  const clean = maskDiagnostics({reason: 'task-id disk-full', text: 'prefix' + keys.openai});
  assert.equal(clean.reason, 'task-id disk-full');
  assertNoKeys(clean.text);
});

test('금고가 받아들이는 키는 모양이 어떻든 진단의 일반 필드에서 빠짐없이 가린다', () => {
  const accepted = {
    openai: ['sk-' + 'fake_test_only_123456789', 'sk-' + 'None-abc123456789', 'sk-' + '-_abcdefgh',
      'sk-' + 'antelope_12345', 'sk-' + 'proj-' + 'Ab_-'.repeat(5), 'sk-' + 'T3kz'.repeat(12)],
    claude: ['sk-' + 'ant-' + 'api03-' + 'Zx_-9'.repeat(4), 'sk-' + 'ant-' + '_abcdefghi'],
    gemini: ['AI' + 'za' + 'Sy-fake_test_only_' + '0'.repeat(17), 'AI' + 'za' + '_-'.repeat(17) + 'Q'],
  };
  const {vault} = fixture();
  for (const [provider, list] of Object.entries(accepted)) {
    for (const key of list) {
      vault.saveKey('alice', provider, key); // The vault's own format check accepts it.
      assert.equal(maskDiagnostics({note: 'retry with ' + key}).note, 'retry with [REDACTED]', key);
      const clean = maskDiagnostics({url: 'https://example.invalid/?q=key%3D' + key, list: ['"' + key + '",']});
      assert.ok(!JSON.stringify(clean).includes(key), key);
    }
  }
});

test('[P2-1] 회원에게 가는 답은 검수에서 깨졌던 낱말을 그대로 두고, 진단만 Bearer 값을 가린다', async () => {
  const {vault} = fixture();
  vault.saveKey('alice', 'openai', keys.openai);
  const text = 'risk-management framework · SK-Hynix 메모리 · Bearer authentication 설명';
  const reply = await vault.withKey('alice', 'openai', () => ({value: text, nested: {notes: [text]}}));
  assert.deepEqual(reply, {value: text, nested: {notes: [text]}});
  assert.equal(maskProviderResult(text), text);
  assert.equal(maskDiagnostics(text), 'risk-management framework · SK-Hynix 메모리 · Bearer [REDACTED] 설명');
});

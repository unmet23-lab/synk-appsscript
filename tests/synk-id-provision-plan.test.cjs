'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {buildProvisionPlan,canonicalMap,digest}=require('../tools/synk-id/provision-plan.cjs');
const {CLIENTS,PRESERVED_CLIENT_BINDINGS}=require('../tools/synk-id/registry.cjs');
const RETIRED=PRESERVED_CLIENT_BINDINGS.filter(row=>row.knownIds.production);
const legacy=CLIENTS.filter(c=>c.knownIds?.production).map(c=>({client_id:c.knownIds.production,client_type:'public',redirect_uris:c.redirectUris}));
const make=(extra={})=>{const mapping=canonicalMap('production');return buildProvisionPlan({environment:'production',clients:legacy,secretDigest:digest(mapping),...extra});};
test('read-only plan preserves verified legacy mapping and distinguishes unfinished adapters',()=>{const p=make();assert.equal(p.readOnly,true);assert.equal(p.mapping.preservedCount,2);assert.ok(p.actions.some(a=>a.registration==='care-native'));assert.ok(!p.actions.some(a=>a.registration==='teacher-browser'));assert.equal(p.registrations.find(x=>x.id==='world-legacy').status,'registered-and-mapped');});

test('PATH includes browser and native registration with public client_name contracts',()=>{const p=make();for(const service of ['path'])for(const runtime of ['browser','native']){const action=p.actions.find(item=>item.registration===`${service}-${runtime}`);assert.ok(action);assert.equal(action.body.client_name,`SYNK ${service}-${runtime} (production)`);assert.equal(action.body.name,undefined);assert.equal(action.body.client_type,'public');assert.equal(action.body.token_endpoint_auth_method,'none');}});
test('unknown product mappings survive only a matching full source digest',()=>{const existingMapping={...canonicalMap('production'),unknown:'platform'};assert.throws(()=>make({secretDigest:digest(existingMapping)}),/지문/);const p=make({existingMapping,secretDigest:digest(existingMapping)});assert.equal(p.mapping.preservedCount,3);});
test('registered new app requires explicit binding and merges without replacing older entries',()=>{const wanted=CLIENTS.find(c=>c.id==='care-native'),clients=[...legacy,{client_id:'new-public-client',client_type:'public',redirect_uris:wanted.redirectUris}];assert.equal(make({clients}).registrations.find(x=>x.id==='care-native').status,'binding-required');const p=make({clients,bindings:{'care-native':'new-public-client'}});const a=p.actions.find(x=>x.action==='merge-product-mapping');assert.deepEqual(a.value,{...canonicalMap('production'),'new-public-client':'platform'});assert.equal(a.expectedDigest,digest(canonicalMap('production')));});
test('redirect or product drift rejects before any mutation plan can be issued',()=>{const clients=structuredClone(legacy);clients[0].redirect_uris=['https://bad.invalid'];assert.throws(()=>make({clients}),/반환 주소/);const mapping=canonicalMap('production');mapping[legacy[0].client_id]='messenger';assert.throws(()=>make({existingMapping:mapping,secretDigest:digest(mapping)}),/덮어쓸/);});

test('safe additional HTTPS callbacks survive planning while required and native scope checks remain', () => {
  const clients = structuredClone(legacy); clients[0].redirect_uris.push('https://synk.im/new-world/');
  assert.equal(make({ clients }).registrations[0].status, 'registered-and-mapped');
  for (const callback of ['http://127.0.0.1:5555/', 'https://synk.im/?code=stale', 'https://user:pass@synk.im/', 'https://synk.im/?a=1&a=2']) {
    const invalid = structuredClone(clients); invalid[0].redirect_uris.push(callback); assert.throws(() => make({ clients: invalid }), /반환 주소/);
  }
});

test('Fortune native/browser role swaps are rejected independently of allowlist set order', () => {
  const clients = [...legacy, ...['fortune-native', 'fortune-browser'].map(id => ({ client_id: 'existing-' + id, client_type: 'public', redirect_uris: CLIENTS.find(row => row.id === id).redirectUris }))];
  assert.throws(() => make({ clients, bindings: { 'fortune-native': 'existing-fortune-browser', 'fortune-browser': 'existing-fortune-native' } }), /반환 주소/);
});

test('travel-only plans target one new browser and never merge an unrelated unmapped client', () => {
  const other = CLIENTS.find(row => row.id === 'care-browser');
  const clients = [...legacy, { client_id: 'existing-unmapped-care', client_type: 'public', redirect_uris: other.redirectUris }];
  const plan = make({ only: 'path-travel-browser', clients, bindings: { 'care-browser': 'existing-unmapped-care' } });
  assert.deepEqual(plan.actions.map(row => row.registration), ['path-travel-browser']);
  assert.deepEqual(plan.actions[0].body.redirect_uris, ['http://127.0.0.1:4303/']);
  assert.equal(plan.mapping.mergedCount, 2);
  assert.equal(plan.registrations.find(row => row.id === 'care-browser').status, 'mapping-needed');
  for (const only of ['', null, [], 'path-travel', 'PATH-TRAVEL-browser', 'teacher-browser']) assert.throws(() => make({ only }), /--only/);
  assert.deepEqual(make({ only: undefined }), make());
});

test('PATH app gets one dedicated browser registration while historical exact bindings and the full map are preserved', () => {
  const bindings = Object.fromEntries(RETIRED.map(row => [row.id, row.knownIds.production]));
  const existingMapping = { ...canonicalMap('production'), unrelated: 'messenger', ...Object.fromEntries(RETIRED.map(row => [row.knownIds.production, row.product])) };
  const before = structuredClone({ bindings, existingMapping });
  const plan = make({ only: 'path-app-browser', bindings, existingMapping, secretDigest: digest(existingMapping) });
  assert.deepEqual(plan.actions.map(row => row.registration), ['path-app-browser']);
  assert.equal(plan.actions[0].product, 'platform');
  assert.deepEqual(plan.actions[0].body.redirect_uris, ['http://127.0.0.1:4326/']);
  assert.equal(plan.mapping.preservedCount, 7); assert.equal(plan.mapping.mergedCount, 7);
  assert.deepEqual({ bindings, existingMapping }, before);
  assert.equal(CLIENTS.some(row => PRESERVED_CLIENT_BINDINGS.some(old => old.id === row.id)), false);
  for (const row of PRESERVED_CLIENT_BINDINGS) assert.throws(() => make({ only: row.id }), /--only/);
});

test('historical preservation rejects unknown names, replaced identities, changed products and active aliases', () => {
  const originalBindings = Object.fromEntries(RETIRED.map(row => [row.id, row.knownIds.production]));
  const originalMapping = { ...canonicalMap('production'), ...Object.fromEntries(RETIRED.map(row => [row.knownIds.production, row.product])) };
  for (const change of [
    data => { data.bindings['unreviewed-retired-browser'] = 'unknown'; },
    data => { data.bindings['rehearsal-browser'] = 'replacement'; data.mapping.replacement = 'platform'; },
    data => { data.mapping[data.bindings['rehearsal-browser']] = 'world'; },
    data => { data.bindings['path-app-browser'] = data.bindings['rehearsal-browser']; },
    data => { data.bindings['rehearsal-native'] = data.bindings['rehearsal-browser']; },
  ]) {
    const data = { bindings: structuredClone(originalBindings), mapping: structuredClone(originalMapping) }; change(data);
    assert.throws(() => make({ only: 'path-app-browser', bindings: data.bindings, existingMapping: data.mapping, secretDigest: digest(data.mapping) }));
  }
  assert.throws(() => make({ bindings: originalBindings, existingMapping: originalMapping }), /지문/);
  assert.throws(() => buildProvisionPlan({ environment: 'rehearsal', clients: [], bindings: originalBindings, existingMapping: originalMapping, secretDigest: digest(originalMapping), only: 'path-app-browser' }), /등록 연결/);
});

test('a client retired in rehearsal keeps its exact binding there and is refused elsewhere', () => {
  const retired = PRESERVED_CLIENT_BINDINGS.find(row => row.id === 'dating-browser'), id = retired.knownIds.rehearsal;
  assert.deepEqual(Object.keys(retired.knownIds), ['rehearsal']);
  const remote = [
    ...CLIENTS.filter(row => row.knownIds?.rehearsal).map(row => ({ client_id: row.knownIds.rehearsal, client_type: 'public', redirect_uris: row.redirectUris })),
    { client_id: id, client_type: 'public', redirect_uris: ['http://127.0.0.1:4300/atlas-lab/dating.html'] },
  ];
  const existingMapping = { ...canonicalMap('rehearsal'), [id]: retired.product };
  const rehearsal = (extra = {}) => buildProvisionPlan({ environment: 'rehearsal', clients: remote, bindings: { [retired.id]: id }, existingMapping, secretDigest: digest(existingMapping), ...extra });
  const plan = rehearsal();
  assert.equal(plan.registrations.some(row => row.id === retired.id), false);
  assert.equal(plan.actions.some(row => row.registration === retired.id || row.action === 'merge-product-mapping'), false);
  assert.equal(plan.mapping.mergedCount, plan.mapping.preservedCount);
  assert.throws(() => rehearsal({ only: retired.id }), /--only/);
  assert.throws(() => rehearsal({ bindings: { [retired.id]: 'replacement' } }), /등록 연결/);
  assert.throws(() => make({ bindings: { [retired.id]: id } }), /등록 연결/);
});

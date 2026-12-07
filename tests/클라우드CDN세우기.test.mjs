import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS,
  CORS_ORIGINS,
  LB_SCHEME,
  parseArgs,
  normalizeObjectPath,
  buildBucketBody,
  buildAddressBody,
  buildBackendBucketBody,
  buildUrlMapBody,
  buildRedirectUrlMapBody,
  buildSslCertBody,
  buildHttpsProxyBody,
  buildHttpProxyBody,
  buildForwardingRuleBody,
  computePlan,
  selfLink,
  summarizeCdnState,
  judgeCdnResponse,
  dnsRecordLine,
  makeApi,
  corsCovers,
  mergeCors,
  refersTo,
  readBucket,
  ensureBucket,
  sameHttpsRedirect,
  verifyLive,
} from '../tools/클라우드CDN세우기.mjs';

const P = 'project-ca6bc991-c9d4-42ba-8b2';
const SELF = `https://www.googleapis.com/compute/v1/projects/${P}/global`;

test('기본값은 unmet25 프로젝트와 약속한 자원 이름이다', () => {
  assert.equal(DEFAULTS.project, P);
  assert.equal(DEFAULTS.domain, 'cdn.synk.im');
  assert.equal(DEFAULTS.bucket, 'synk-cdn-media-unmet25');
  assert.equal(DEFAULTS.location, 'ASIA-NORTHEAST3');
  assert.deepEqual(
    [DEFAULTS.ip, DEFAULTS.backend, DEFAULTS.urlMap, DEFAULTS.cert, DEFAULTS.httpsProxy, DEFAULTS.httpsRule, DEFAULTS.redirectUrlMap, DEFAULTS.httpProxy, DEFAULTS.httpRule],
    ['synk-cdn-ip', 'synk-cdn-backend', 'synk-cdn-urlmap', 'synk-cdn-cert', 'synk-cdn-https-proxy', 'synk-cdn-https-fr', 'synk-cdn-http-redirect-urlmap', 'synk-cdn-http-proxy', 'synk-cdn-http-fr'],
  );
  assert.ok(Object.isFrozen(DEFAULTS));
});

test('parseArgs: 모드는 정확히 하나, 보조 인자는 맞는 모드에서만', () => {
  assert.deepEqual(parseArgs(['--상태', '--json']), { mode: 'status', json: true, preview: false, object: null, project: P, bucket: 'synk-cdn-media-unmet25' });
  assert.equal(parseArgs(['--세우기', '--미리보기']).preview, true);
  assert.equal(parseArgs(['--검증', '--객체', 'pulse/v1/영상.mp4']).object, '/pulse/v1/%EC%98%81%EC%83%81.mp4');
  assert.equal(parseArgs(['--상태', '--프로젝트', 'other-project-1', '--버킷', 'other-media']).project, 'other-project-1');
  assert.throws(() => parseArgs([]), /하나를 지정/);
  assert.throws(() => parseArgs(['--상태', '--세우기']), /하나만/);
  assert.throws(() => parseArgs(['--상태', '--미리보기']), /--세우기와 함께만/);
  assert.throws(() => parseArgs(['--세우기', '--객체', 'a.mp4']), /--검증과 함께만/);
  assert.throws(() => parseArgs(['--검증', '--객체']), /값이 없다/);
  assert.throws(() => parseArgs(['--검증', '--객체', '--json']), /값이 없다/);
  assert.throws(() => parseArgs(['--상태', '--프로젝트', 'Bad_ID']), /프로젝트 ID/);
  assert.throws(() => parseArgs(['--상태', '--모름']), /알 수 없는 인자/);
});

test('normalizeObjectPath는 점 경로 · 쿼리 · 프래그먼트 · 역슬래시 · 퍼센트 · 빈 칸을 막는다', () => {
  assert.equal(normalizeObjectPath('/pulse/v1/x.mp4'), '/pulse/v1/x.mp4');
  assert.equal(normalizeObjectPath('path/한글.mp4'), '/path/%ED%95%9C%EA%B8%80.mp4');
  for (const bad of ['', '/', '../x', 'a/../b', 'a//b', 'a/./b', 'a?x=1', 'a#b', 'a\\b', 'a%2e%2e/b', 'a b', 'x'.repeat(600)]) {
    assert.throws(() => normalizeObjectPath(bad), /객체 경로/, bad);
  }
});

test('버킷 본문: 서울 · UBLA · 공개 액세스 방지 상속 · 네 오리진 CORS(GET/HEAD/OPTIONS)', () => {
  const b = buildBucketBody();
  assert.equal(b.name, 'synk-cdn-media-unmet25');
  assert.equal(b.location, 'ASIA-NORTHEAST3');
  assert.equal(b.iamConfiguration.uniformBucketLevelAccess.enabled, true);
  assert.deepEqual(b.cors[0].origin, ['https://synk.im', 'https://www.synk.im', 'https://workspace.synk.im', 'https://cdn.synk.im']);
  assert.deepEqual(b.cors[0].origin, [...CORS_ORIGINS]);
  assert.deepEqual(b.cors[0].method, ['GET', 'HEAD', 'OPTIONS']);
  assert.ok(b.cors[0].responseHeader.includes('Content-Range'));
  assert.ok(!b.cors[0].origin.includes('*'));
});

test('Backend Bucket · URL Map · 인증서 · 돌려보내기 본문이 약속한 값과 같다', () => {
  assert.deepEqual(buildBackendBucketBody(), {
    name: 'synk-cdn-backend',
    bucketName: 'synk-cdn-media-unmet25',
    enableCdn: true,
    description: 'cdn.synk.im 공개 미디어',
    cdnPolicy: { cacheMode: 'CACHE_ALL_STATIC', defaultTtl: 86400, maxTtl: 31536000, clientTtl: 86400, negativeCaching: true },
  });
  assert.deepEqual(buildUrlMapBody(), { name: 'synk-cdn-urlmap', defaultService: `${SELF}/backendBuckets/synk-cdn-backend` });
  assert.deepEqual(buildSslCertBody(), { name: 'synk-cdn-cert', type: 'MANAGED', managed: { domains: ['cdn.synk.im'] } });
  const r = buildRedirectUrlMapBody();
  assert.equal(r.name, 'synk-cdn-http-redirect-urlmap');
  assert.equal(r.defaultUrlRedirect.httpsRedirect, true);
  assert.equal(r.defaultUrlRedirect.redirectResponseCode, 'MOVED_PERMANENTLY_DEFAULT');
  assert.equal(r.defaultService, undefined, '돌려보내기 지도는 백엔드를 갖지 않는다');
  assert.deepEqual(buildAddressBody().ipVersion, 'IPV4');
  assert.equal(buildAddressBody().name, 'synk-cdn-ip');
  // 다른 프로젝트를 주면 selfLink도 그 프로젝트로
  const cfg = { ...DEFAULTS, project: 'other-project-1' };
  assert.equal(buildUrlMapBody(cfg).defaultService, selfLink('other-project-1', 'backendBuckets', 'synk-cdn-backend'));
});

test('프록시와 전달 규칙은 같은 IP에 443(HTTPS)과 80(돌려보내기)을 건다', () => {
  assert.deepEqual(buildHttpsProxyBody(), {
    name: 'synk-cdn-https-proxy',
    urlMap: `${SELF}/urlMaps/synk-cdn-urlmap`,
    sslCertificates: [`${SELF}/sslCertificates/synk-cdn-cert`],
  });
  assert.deepEqual(buildHttpProxyBody(), { name: 'synk-cdn-http-proxy', urlMap: `${SELF}/urlMaps/synk-cdn-http-redirect-urlmap` });
  const s = buildForwardingRuleBody(DEFAULTS, { https: true });
  const h = buildForwardingRuleBody(DEFAULTS, { https: false });
  assert.equal(s.name, 'synk-cdn-https-fr');
  assert.equal(s.portRange, '443');
  assert.equal(s.target, `${SELF}/targetHttpsProxies/synk-cdn-https-proxy`);
  assert.equal(h.name, 'synk-cdn-http-fr');
  assert.equal(h.portRange, '80');
  assert.equal(h.target, `${SELF}/targetHttpProxies/synk-cdn-http-proxy`);
  assert.equal(s.IPAddress, `${SELF}/addresses/synk-cdn-ip`);
  assert.equal(h.IPAddress, s.IPAddress);
  assert.equal(s.loadBalancingScheme, LB_SCHEME);
  assert.equal(h.loadBalancingScheme, LB_SCHEME);
});

test('computePlan은 의존 순서대로이고 앞 자원이 뒤 자원보다 먼저 선다', () => {
  const plan = computePlan();
  const order = plan.map((s) => s.key);
  assert.deepEqual(order, ['ip', 'backend', 'urlMap', 'cert', 'httpsProxy', 'httpsRule', 'redirectUrlMap', 'httpProxy', 'httpRule']);
  const idx = (k) => order.indexOf(k);
  assert.ok(idx('backend') < idx('urlMap'));
  assert.ok(idx('urlMap') < idx('httpsProxy') && idx('cert') < idx('httpsProxy'));
  assert.ok(idx('httpsProxy') < idx('httpsRule') && idx('ip') < idx('httpsRule'));
  assert.ok(idx('redirectUrlMap') < idx('httpProxy') && idx('httpProxy') < idx('httpRule'));
  for (const s of plan) assert.equal(s.body.name, s.name);
});

const IP = '34.120.1.2';
function fullState(over = {}) {
  return {
    bucket: { exists: true, ubla: true, public: true, cors: buildBucketBody().cors },
    ip: { address: IP },
    backend: { enableCdn: true, bucketName: 'synk-cdn-media-unmet25', cdnPolicy: { cacheMode: 'CACHE_ALL_STATIC' } },
    urlMap: { defaultService: `${SELF}/backendBuckets/synk-cdn-backend` },
    cert: { managed: { status: 'ACTIVE', domainStatus: { 'cdn.synk.im': 'ACTIVE' } } },
    httpsProxy: { urlMap: `${SELF}/urlMaps/synk-cdn-urlmap`, sslCertificates: [`${SELF}/sslCertificates/synk-cdn-cert`] },
    httpsRule: { IPAddress: IP, target: `${SELF}/targetHttpsProxies/synk-cdn-https-proxy` },
    redirectUrlMap: { defaultUrlRedirect: { httpsRedirect: true } },
    httpProxy: { urlMap: `${SELF}/urlMaps/synk-cdn-http-redirect-urlmap` },
    httpRule: { IPAddress: IP, target: `${SELF}/targetHttpProxies/synk-cdn-http-proxy` },
    dns: { a: [IP] },
    ...over,
  };
}

test('summarizeCdnState: 다 서고 DNS · 인증서가 맞으면 ready', () => {
  const s = summarizeCdnState(fullState());
  assert.equal(s.ready, true);
  assert.equal(s.infraReady, true);
  assert.equal(s.ip, IP);
  assert.equal(s.cdnEnabled, true);
  assert.equal(s.certStatus, 'ACTIVE');
  assert.equal(s.dnsMatch, true);
  assert.ok(s.steps.every((x) => x.ok));
  assert.equal(s.dnsRecord, dnsRecordLine('cdn.synk.im', IP));
  assert.match(s.dnsRecord, /^cdn\.synk\.im\s+A\s+34\.120\.1\.2/);
  assert.match(s.nextAction, /--검증/);
});

test('summarizeCdnState: 아무것도 없으면 세우기를, DNS가 다르면 A 레코드를, 인증서가 발급 중이면 기다림을 안내한다', () => {
  const empty = summarizeCdnState({});
  assert.equal(empty.ready, false);
  assert.equal(empty.infraReady, false);
  assert.equal(empty.ip, null);
  assert.match(empty.nextAction, /--세우기/);
  assert.equal(empty.steps.find((x) => x.key === 'bucket').detail, '없음');

  const noDns = summarizeCdnState(fullState({ dns: { a: [] }, cert: { managed: { status: 'PROVISIONING', domainStatus: { 'cdn.synk.im': 'FAILED_NOT_VISIBLE' } } } }));
  assert.equal(noDns.infraReady, true);
  assert.equal(noDns.dnsMatch, false);
  assert.match(noDns.nextAction, /Cloudflare DNS/);
  assert.match(noDns.nextAction, /34\.120\.1\.2/);
  assert.match(noDns.steps.find((x) => x.key === 'cert').detail, /PROVISIONING \(cdn\.synk\.im: FAILED_NOT_VISIBLE\)/);

  const wrongDns = summarizeCdnState(fullState({ dns: { a: ['104.21.0.1'] } }));
  assert.equal(wrongDns.dnsMatch, false, 'Cloudflare 프록시 IP 등 다른 주소면 불일치');
  const mixedDns = summarizeCdnState(fullState({ dns: { a: [IP, '104.21.0.1'] } }));
  assert.equal(mixedDns.dnsMatch, false);

  const waiting = summarizeCdnState(fullState({ cert: { managed: { status: 'PROVISIONING' } } }));
  assert.equal(waiting.ready, false);
  assert.match(waiting.nextAction, /기다리는/);

  const dnsErr = summarizeCdnState(fullState({ dns: { a: [], error: 'ETIMEOUT' } }));
  assert.match(dnsErr.steps.find((x) => x.key === 'dns').detail, /조회 실패\(ETIMEOUT\)/);
});

test('summarizeCdnState: CDN 꺼짐 · 다른 버킷 · 공개 아님 · CORS 모자람 · 규칙 IP 어긋남을 잡는다', () => {
  const off = summarizeCdnState(fullState({ backend: { enableCdn: false, bucketName: 'synk-cdn-media-unmet25' } }));
  assert.equal(off.cdnEnabled, false);
  assert.equal(off.infraReady, false);
  assert.match(off.steps.find((x) => x.key === 'backend').detail, /CDN 꺼짐/);
  const other = summarizeCdnState(fullState({ backend: { enableCdn: true, bucketName: 'evil' } }));
  assert.equal(other.steps.find((x) => x.key === 'backend').ok, false);
  const priv = summarizeCdnState(fullState({ bucket: { exists: true, ubla: true, public: false, cors: buildBucketBody().cors } }));
  assert.match(priv.steps.find((x) => x.key === 'bucket').detail, /공개 읽기 없음/);
  const cors = summarizeCdnState(fullState({ bucket: { exists: true, ubla: true, public: true, cors: [{ origin: ['https://synk.im'] }] } }));
  assert.match(cors.steps.find((x) => x.key === 'bucket').detail, /CORS 모자람/);
  const rule = summarizeCdnState(fullState({ httpRule: { IPAddress: '1.1.1.1' } }));
  assert.equal(rule.steps.find((x) => x.key === 'httpRule').ok, false);
  const noRedirect = summarizeCdnState(fullState({ redirectUrlMap: { defaultService: 'x' } }));
  assert.equal(noRedirect.steps.find((x) => x.key === 'redirectUrlMap').ok, false);
});

test('judgeCdnResponse는 Via google · Age · 돌려보낼 곳을 읽는다', () => {
  const hit = judgeCdnResponse({ status: 206, headers: { Via: '1.1 google', Age: '42', 'Cache-Control': 'public, max-age=31536000' } });
  assert.equal(hit.viaGoogle, true);
  assert.equal(hit.age, 42);
  assert.equal(hit.cacheHit, true);
  assert.equal(hit.cacheControl, 'public, max-age=31536000');
  const miss = judgeCdnResponse({ status: 200, headers: { via: '1.1 varnish' } });
  assert.equal(miss.viaGoogle, false);
  assert.equal(miss.cacheHit, false);
  assert.equal(miss.age, null);
  const redir = judgeCdnResponse({ status: 301, headers: { location: 'https://cdn.synk.im/a.mp4' } });
  assert.equal(redir.location, 'https://cdn.synk.im/a.mp4');
  assert.equal(judgeCdnResponse().status, 0);
});

test('makeApi는 모든 호출에 대상 프로젝트 x-goog-user-project를 싣고, 404는 null로, 작업은 DONE까지 기다린다', async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/missing')) return new Response('{}', { status: 404 });
    if (url.includes('/operations/op1/wait')) return new Response(JSON.stringify({ name: 'op1', status: 'DONE' }), { status: 200 });
    if (url.includes('/operations/op2/wait')) return new Response(JSON.stringify({ name: 'op2', status: 'DONE', error: { errors: [{ message: 'quota' }] } }), { status: 200 });
    return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
  };
  const api = makeApi('tok', P, fakeFetch);
  assert.equal(await api.getOrNull('https://x/missing'), null);
  assert.deepEqual(await api.getOrNull('https://x/there'), { ok: 1 });
  await api.waitOp({ name: 'op1', status: 'RUNNING' });
  await assert.rejects(api.waitOp({ name: 'op2', status: 'PENDING' }), /quota/);
  await api.call('POST', 'https://x/insert', { a: 1 });
  for (const c of calls) {
    assert.equal(c.init.headers['x-goog-user-project'], P);
    assert.equal(c.init.headers.Authorization, 'Bearer tok');
  }
  assert.equal(calls.at(-1).init.headers['Content-Type'], 'application/json; charset=UTF-8');
  assert.ok(calls.some((c) => c.url === `https://compute.googleapis.com/compute/v1/projects/${P}/global/operations/op1/wait`));
});

// ── GPT-B P1 회귀 ─────────────────────────────────────────────────────────

const ST = 'https://storage.googleapis.com/storage/v1';
/** 버킷 · IAM · 프로젝트 번호를 흉내 내는 가짜 GCS. calls에 모든 호출이 남는다. */
function fakeGcs({ bucket, policy = { version: 1, etag: 'CAE=', bindings: [] }, projectNumber = '111', crmStatus = 200 }) {
  const calls = [];
  const state = { bucket: bucket ? structuredClone(bucket) : null, policy: structuredClone(policy) };
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status });
  const fetchImpl = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method, url, body });
    if (url.startsWith('https://cloudresourcemanager.googleapis.com/v1/projects/')) return crmStatus === 200 ? json({ projectNumber }) : json({ error: { message: 'denied' } }, crmStatus);
    if (url.startsWith(`${ST}/b/synk-cdn-media-unmet25/iam`)) {
      if (init.method === 'GET') return json(state.policy);
      if (init.method === 'PUT') { state.policy = body; return json(body); }
    }
    if (url === `${ST}/b/synk-cdn-media-unmet25`) {
      if (!state.bucket) return json({}, 404);
      if (init.method === 'GET') return json(state.bucket);
      if (init.method === 'PATCH') { state.bucket = { ...state.bucket, ...body }; return json(state.bucket); }
    }
    return json({ error: { message: `모르는 호출 ${init.method} ${url}` } }, 500);
  };
  return { api: makeApi('tok', P, fetchImpl), calls, state };
}
const 고침 = (calls) => calls.filter((c) => c.method === 'PATCH' || c.method === 'PUT');

test('GPT-B P1 #3: --프로젝트만 바꾸면 기본 버킷을 쓰지 않고 멈추며, 버킷 projectNumber가 대상과 다르면 PATCH · IAM PUT을 보내지 않는다', async () => {
  assert.throws(() => parseArgs(['--세우기', '--프로젝트', 'other-project-1']), /--버킷/);
  assert.equal(parseArgs(['--세우기', '--프로젝트', 'other-project-1', '--버킷', 'other-media']).bucket, 'other-media');
  assert.equal(parseArgs(['--세우기']).bucket, DEFAULTS.bucket);
  assert.throws(() => parseArgs(['--상태', '--버킷', 'Bad..Name']), /버킷 이름/);

  // 다른 프로젝트(번호 999) 소유 버킷: CORS도 공개도 모자라지만 아무것도 고치지 않는다
  const other = fakeGcs({ bucket: { name: DEFAULTS.bucket, projectNumber: '999', iamConfiguration: { uniformBucketLevelAccess: { enabled: false } } }, projectNumber: '111' });
  await assert.rejects(ensureBucket(other.api, DEFAULTS), /다른 프로젝트 소유의 버킷이다/);
  assert.deepEqual(고침(other.calls), []);
  assert.ok(other.calls.some((c) => c.url.endsWith(`/v1/projects/${P}`)));

  // 프로젝트 번호를 조회하지 못하면 고치지 않는다(닫힌 쪽으로)
  const noCrm = fakeGcs({ bucket: { name: DEFAULTS.bucket, projectNumber: '111' }, crmStatus: 403 });
  await assert.rejects(ensureBucket(noCrm.api, DEFAULTS), /번호를 확인하지 못해/);
  assert.deepEqual(고침(noCrm.calls), []);

  // 번호가 같으면 고친다 · 버킷 메타에 projectNumber가 없으면(옛 응답) 대조 없이 진행한다
  const same = fakeGcs({ bucket: { name: DEFAULTS.bucket, projectNumber: '111' } });
  assert.equal(await ensureBucket(same.api, DEFAULTS), 'updated');
  const legacy = fakeGcs({ bucket: { name: DEFAULTS.bucket } });
  assert.equal(await ensureBucket(legacy.api, DEFAULTS), 'updated');
  assert.ok(!legacy.calls.some((c) => c.url.includes('cloudresourcemanager')));
});

test('GPT-B P1 #4: 기존 버킷의 publicAccessPrevention enforced는 PATCH에서 보존되고 공개 IAM을 붙이기 전에 멈춘다', async () => {
  const g = fakeGcs({ bucket: { name: DEFAULTS.bucket, projectNumber: '111', iamConfiguration: { uniformBucketLevelAccess: { enabled: false }, publicAccessPrevention: 'enforced' } } });
  await assert.rejects(ensureBucket(g.api, DEFAULTS), /공개 접근 차단이 enforced 상태여서 공개 CDN 버킷으로 열 수 없다/);
  const patch = g.calls.find((c) => c.method === 'PATCH');
  assert.equal(patch.body.iamConfiguration.publicAccessPrevention, 'enforced');
  assert.equal(patch.body.iamConfiguration.uniformBucketLevelAccess.enabled, true);
  assert.ok(!JSON.stringify(g.calls.map((c) => c.body)).includes('inherited'));
  assert.ok(!g.calls.some((c) => c.method === 'PUT'), 'allUsers IAM을 붙이면 안 된다');
  // 상태 요약도 enforced 버킷을 공개 버킷으로 치지 않는다
  const s = summarizeCdnState(fullState({ bucket: { ...fullState().bucket, publicAccessPrevention: 'enforced' } }));
  assert.equal(s.steps.find((x) => x.key === 'bucket').ok, false);
  assert.match(s.steps.find((x) => x.key === 'bucket').detail, /enforced/);
});

test('GPT-B P1 #5: URL Map · 프록시 · 전달 규칙이 있기만 하고 연결이 어긋나면 ready가 아니다', () => {
  assert.equal(refersTo(`${SELF}/urlMaps/synk-cdn-urlmap`, P, 'urlMaps', 'synk-cdn-urlmap'), true);
  assert.equal(refersTo(`https://compute.googleapis.com/compute/v1/projects/${P}/global/urlMaps/synk-cdn-urlmap`, P, 'urlMaps', 'synk-cdn-urlmap'), true);
  assert.equal(refersTo(`https://www.googleapis.com/compute/v1/projects/evil-proj/global/urlMaps/synk-cdn-urlmap`, P, 'urlMaps', 'synk-cdn-urlmap'), false);
  assert.equal(refersTo(null, P, 'urlMaps', 'x'), false);
  const cases = {
    urlMap: { urlMap: { defaultService: `${SELF}/backendBuckets/other-backend` } },
    httpsProxy: { httpsProxy: { urlMap: `${SELF}/urlMaps/other-map`, sslCertificates: [`${SELF}/sslCertificates/synk-cdn-cert`] } },
    httpsProxyCert: { httpsProxy: { urlMap: `${SELF}/urlMaps/synk-cdn-urlmap`, sslCertificates: [`${SELF}/sslCertificates/old-cert`] } },
    httpsRule: { httpsRule: { IPAddress: IP, target: `${SELF}/targetHttpsProxies/other-proxy` } },
    httpsRuleIp: { httpsRule: { IPAddress: '9.9.9.9', target: `${SELF}/targetHttpsProxies/synk-cdn-https-proxy` } },
    redirectUrlMap: { redirectUrlMap: { defaultUrlRedirect: { httpsRedirect: false } } },
    httpProxy: { httpProxy: { urlMap: `${SELF}/urlMaps/synk-cdn-urlmap` } },
    httpRule: { httpRule: { IPAddress: IP, target: `${SELF}/targetHttpsProxies/synk-cdn-https-proxy` } },
  };
  for (const [name, over] of Object.entries(cases)) {
    const s = summarizeCdnState(fullState(over));
    const key = Object.keys(over)[0];
    const step = s.steps.find((x) => x.key === key);
    assert.equal(step.ok, false, name);
    assert.equal(s.ready, false, name);
    assert.equal(s.infraReady, false, name);
    if (name !== 'redirectUrlMap') assert.match(step.detail, /연결 어긋남/, name);
  }
  // 빈 객체(옛 판정은 있기만 하면 ok)도 이제 어긋남이다
  assert.equal(summarizeCdnState(fullState({ urlMap: {}, httpsProxy: {}, httpProxy: {} })).ready, false);
  // 고정 IP가 없으면 규칙 IP를 맞다고 치지 않는다
  assert.equal(summarizeCdnState(fullState({ ip: null })).steps.find((x) => x.key === 'httpsRule').ok, false);
});

test('GPT-B P1 #6: --검증은 Via: 1.1 google만으로 통과하지 않고 2차 응답의 실제 캐시 적중을 요구한다', async () => {
  const cfg = DEFAULTS;
  const objectPath = '/pulse/a.mp4';
  const run = (httpsHeaders, { dnsMatch = true, first = httpsHeaders, status = 206 } = {}) => {
    let n = 0;
    const request = async (_mod, { port }) => {
      if (port === 80) return { status: 301, headers: { location: `https://cdn.synk.im${objectPath}` } };
      n += 1;
      return { status, headers: n === 1 ? first : httpsHeaders };
    };
    const fetchImpl = async (_url, init) => new Response('x', { status, headers: { via: '1.1 google', age: '5', 'access-control-allow-origin': init?.headers?.Origin || 'https://synk.im' } });
    return verifyLive(cfg, IP, objectPath, dnsMatch, { request, fetchImpl });
  };
  const viaOnly = await run({ via: '1.1 google', 'cache-control': 'public, max-age=3600' });
  assert.equal(viaOnly.httpsSecond.viaGoogle, true);
  assert.equal(viaOnly.httpsSecond.cacheHit, false);
  assert.equal(viaOnly.ok, false);
  assert.ok(viaOnly.reasons.some((r) => /캐시 적중 아님/.test(r)));

  assert.equal((await run({ via: '1.1 google', age: '0' })).ok, false, 'Age 0은 적중이 아니다');
  assert.equal((await run({ via: '1.1 google', age: '12' })).ok, true);
  assert.equal((await run({ via: '1.1 google', 'cdn-cache-status': 'HIT' })).ok, true);
  assert.equal((await run({ via: '1.1 google', 'cache-status': 'google; hit' })).ok, true);

  const noStore = await run({ via: '1.1 google' }, { first: { via: '1.1 google', 'cache-control': 'private, no-store' } });
  assert.equal(noStore.ok, false);
  assert.ok(noStore.reasons.some((r) => /캐시 불가/.test(r)));
  // DNS가 아직이거나 객체가 200/206이 아니면 적중해도 아니다
  assert.equal((await run({ via: '1.1 google', age: '12' }, { dnsMatch: false })).ok, false);
  assert.equal((await run({ via: '1.1 google', age: '12' }, { status: 404 })).ok, false);
});

test('GPT-B P1 #7: HEAD만 허용한 CORS는 불통과, 병합은 다른 서비스 규칙을 보존, IAM은 버전 3 · etag · 조건 바인딩을 보존한다', async () => {
  const headOnly = [{ origin: [...CORS_ORIGINS], method: ['HEAD'], responseHeader: ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges', 'ETag'] }];
  assert.equal(corsCovers(headOnly).ok, false);
  assert.equal(corsCovers(buildBucketBody().cors).ok, true);
  assert.equal(corsCovers([{ ...buildBucketBody().cors[0], responseHeader: ['Content-Type'] }]).ok, false, '필수 응답 머리 모자람');
  assert.equal(summarizeCdnState(fullState({ bucket: { exists: true, ubla: true, public: true, cors: headOnly } })).steps.find((x) => x.key === 'bucket').ok, false);

  const otherRule = { origin: ['https://partner.example'], method: ['GET', 'PUT'], responseHeader: ['X-Partner'], maxAgeSeconds: 60 };
  const mixed = { origin: ['https://synk.im', 'https://other.example'], method: ['GET', 'POST'], responseHeader: ['X-Extra'], maxAgeSeconds: 7200 };
  const merged = mergeCors([otherRule, mixed, headOnly[0]]);
  assert.equal(corsCovers(merged).ok, true);
  assert.deepEqual(merged.find((r) => r.origin.includes('https://partner.example')), otherRule, '다른 서비스 규칙은 그대로');
  assert.deepEqual(merged.find((r) => r.origin.includes('https://other.example')), mixed, 'SYNK와 섞인 규칙도 남는다');
  assert.ok(merged[0].method.includes('POST') && merged[0].responseHeader.includes('X-Extra') && merged[0].maxAgeSeconds === 7200);
  assert.equal(merged.length, 3, 'SYNK 오리진만 담은 옛 규칙은 새 규칙에 흡수된다');
  const good = buildBucketBody().cors;
  assert.equal(mergeCors(good), good, '이미 맞으면 그대로 돌려준다');

  const cond = { role: 'roles/storage.objectViewer', members: ['user:a@example.com'], condition: { title: 't', expression: 'request.time < timestamp("2027-01-01T00:00:00Z")' } };
  const admin = { role: 'roles/storage.admin', members: ['user:b@example.com'] };
  const g = fakeGcs({
    bucket: { name: DEFAULTS.bucket, projectNumber: '111', iamConfiguration: { uniformBucketLevelAccess: { enabled: true } }, cors: [otherRule, headOnly[0]] },
    policy: { version: 3, etag: 'BwXyz=', bindings: [admin, cond] },
  });
  assert.equal(await ensureBucket(g.api, DEFAULTS), 'updated');
  const iamCalls = g.calls.filter((c) => c.url.includes('/iam'));
  for (const c of iamCalls.filter((x) => x.method === 'GET')) assert.ok(c.url.endsWith('/iam?optionsRequestedPolicyVersion=3'), c.url);
  const patch = g.calls.find((c) => c.method === 'PATCH');
  assert.deepEqual(patch.body.cors.find((r) => r.origin.includes('https://partner.example')), otherRule);
  assert.equal(corsCovers(patch.body.cors).ok, true);
  assert.equal('publicAccessPrevention' in patch.body.iamConfiguration, false, '모르는 값은 보내지 않는다');
  const put = g.calls.find((c) => c.method === 'PUT');
  assert.equal(put.body.version, 3);
  assert.equal(put.body.etag, 'BwXyz=');
  assert.deepEqual(put.body.bindings.find((b) => b.condition), cond, '조건 달린 바인딩은 그대로');
  assert.deepEqual(put.body.bindings.find((b) => b.role === 'roles/storage.admin'), admin);
  const viewer = put.body.bindings.find((b) => b.role === 'roles/storage.objectViewer' && !b.condition);
  assert.deepEqual(viewer.members, ['allUsers']);
  assert.ok(!cond.members.includes('allUsers'));

  // 정책 버전이 1이어도 PUT은 3으로 올리고, readBucket도 v3로 묻는다
  const g1 = fakeGcs({ bucket: { name: DEFAULTS.bucket, iamConfiguration: { uniformBucketLevelAccess: { enabled: true } }, cors: buildBucketBody().cors }, policy: { version: 1, etag: 'E1', bindings: [] } });
  assert.equal((await readBucket(g1.api, DEFAULTS)).public, false);
  await ensureBucket(g1.api, DEFAULTS);
  assert.equal(g1.calls.find((c) => c.method === 'PUT').body.version, 3);
  assert.equal(g1.calls.find((c) => c.method === 'PUT').body.etag, 'E1');
  assert.ok(!g1.calls.some((c) => c.method === 'PATCH'), 'CORS가 맞으면 PATCH하지 않는다');
});

test('sameHttpsRedirect와 verifyLive는 GCP 기본 포트 :443 리다이렉트를 정규화해 인정하고 다른 포트·호스트·평문은 거절한다', async () => {
  assert.equal(sameHttpsRedirect('https://cdn.synk.im:443/health/ping.json', 'https://cdn.synk.im/health/ping.json'), true);
  assert.equal(sameHttpsRedirect('https://cdn.synk.im/health/ping.json', 'https://cdn.synk.im/health/ping.json'), true);
  assert.equal(sameHttpsRedirect('https://cdn.synk.im:8443/health/ping.json', 'https://cdn.synk.im/health/ping.json'), false);
  assert.equal(sameHttpsRedirect('http://cdn.synk.im/health/ping.json', 'https://cdn.synk.im/health/ping.json'), false);
  assert.equal(sameHttpsRedirect('https://evil.example/health/ping.json', 'https://cdn.synk.im/health/ping.json'), false);
  assert.equal(sameHttpsRedirect('not-a-url', 'https://cdn.synk.im/'), false);

  const objectPath = '/site/v1/studio/a.mp4';
  let n = 0;
  const request = async (_mod, { port }) => {
    if (port === 80) return { status: 301, headers: { location: `https://cdn.synk.im:443${objectPath}` } };
    n += 1;
    return { status: 206, headers: n === 1 ? { via: '1.1 google', 'cache-control': 'public, max-age=31536000, immutable' } : { via: '1.1 google', age: '1', 'cache-control': 'public, max-age=31536000, immutable' } };
  };
  const fetchImpl = async (_url, init) => new Response('x', { status: 206, headers: { via: '1.1 google', age: '2', 'access-control-allow-origin': init?.headers?.Origin || 'https://synk.im' } });
  const v = await verifyLive(DEFAULTS, IP, objectPath, true, { request, fetchImpl, delayMs: 0 });
  assert.equal(v.http.redirectsToHttps, true);
  assert.equal(v.direct.corsOk, true);
  assert.equal(v.ok, true);

  // GC2 회귀: CORS 헤더가 없거나 일부 출처가 빠지면 ok: false여야 한다
  const noCorsFetch = async () => new Response('x', { status: 206, headers: { via: '1.1 google', age: '2' } });
  const vNoCors = await verifyLive(DEFAULTS, IP, objectPath, true, { request, fetchImpl: noCorsFetch, delayMs: 0 });
  assert.equal(vNoCors.direct.corsOk, false);
  assert.equal(vNoCors.ok, false);
  assert.ok(vNoCors.reasons.some((r) => /CORS 누락/.test(r)));

  const partialCorsFetch = async (_url, init) => {
    const origin = init?.headers?.Origin;
    const headers = { via: '1.1 google', age: '2' };
    if (origin === 'https://synk.im') headers['access-control-allow-origin'] = origin;
    return new Response('x', { status: 206, headers });
  };
  const vPartial = await verifyLive(DEFAULTS, IP, objectPath, true, { request, fetchImpl: partialCorsFetch, delayMs: 0 });
  assert.equal(vPartial.direct.corsOk, false);
  assert.equal(vPartial.ok, false);
  assert.deepEqual(vPartial.direct.missingCors, ['https://www.synk.im', 'https://workspace.synk.im']);
  const mismatchedOriginFetch = async () => new Response('x', { status: 206, headers: { via: '1.1 google', age: '2', 'access-control-allow-origin': 'https://synk.im' } });
  const vMismatch = await verifyLive(DEFAULTS, IP, objectPath, true, { request, fetchImpl: mismatchedOriginFetch, delayMs: 0 });
  assert.equal(vMismatch.direct.corsOk, false);
  assert.equal(vMismatch.ok, false);
  assert.deepEqual(vMismatch.direct.missingCors, ['https://www.synk.im', 'https://workspace.synk.im']);
});

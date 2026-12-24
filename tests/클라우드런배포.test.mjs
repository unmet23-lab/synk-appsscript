import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  validateServiceName,
  parseEnvEntries,
  buildSourceExcludes,
  collectBuildSourceFiles,
  buildServiceSpec,
  mergeExistingServiceSpec,
  parseArgs,
  currentRevision,
  keepTagged,
  planDeployTraffic,
  planRollback,
} from '../tools/클라우드런배포.mjs';

test('validateServiceName은 유효한 소문자·하이픈 서비스명만 허용한다', () => {
  assert.equal(validateServiceName('synk-edge-gateway'), 'synk-edge-gateway');
  assert.equal(validateServiceName('solio-api-v1'), 'solio-api-v1');
  assert.throws(() => validateServiceName('Bad_Name'), /유효하지 않은/);
  assert.throws(() => validateServiceName('ab'), /유효하지 않은/);
  assert.throws(() => validateServiceName('-leading'), /유효하지 않은/);
});

test('buildServiceSpec은 Scale-to-zero 기본값과 비용·CPU-메모리 조합 상한을 강제한다', () => {
  const spec = buildServiceSpec({ image: 'asia-northeast3-docker.pkg.dev/synk-id-unmet23/synk-services/a:v1' });
  assert.equal(spec.scaling.minInstanceCount, 0);
  assert.equal(spec.scaling.maxInstanceCount, 5);
  assert.equal(spec.template.containers[0].resources.cpuIdle, true);
  assert.equal(buildServiceSpec({ image: 'x:1', cpu: '2', memory: '512Mi' }).template.containers[0].resources.limits.cpu, '2');
  assert.throws(() => buildServiceSpec({ image: 'x:1', minInstances: 5 }), /비용 보호/);
  assert.throws(() => buildServiceSpec({ image: 'x:1', maxInstances: 100 }), /비용 보호/);
  assert.throws(() => buildServiceSpec({ image: 'x:1', memory: '32Gi' }), /허용되지 않는 메모리/);
  assert.throws(() => buildServiceSpec({ image: 'x:1', cpu: '4', memory: '512Mi' }), /최소 2048Mi/);
  assert.throws(() => buildServiceSpec({ image: 'x:1', cpu: '2', memory: '256Mi' }), /최소 512Mi/);
});

test('buildSourceExcludes는 .env·키·안전한 .dockerignore 항목을 제외하고 부정규칙·Dockerfile은 보호한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cr-ignore-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, '.dockerignore'), '# comment\nprivate-data/\nDockerfile\n*.bak\n');
  const ex = buildSourceExcludes(dir);
  assert.ok(ex.includes('--exclude=.env'));
  assert.ok(ex.includes('--exclude=.env.*'));
  assert.ok(ex.includes('--exclude=*.key'));
  assert.ok(ex.includes('--exclude=secrets'));
  assert.ok(ex.includes('--exclude=private-data'));
  assert.ok(ex.includes('--exclude=*.bak'));
  assert.ok(!ex.includes('--exclude=Dockerfile'));
  assert.ok(ex.includes('--exclude=node_modules'));

  // allowlist 형 .dockerignore(* + !src)는 tar --exclude로 오역하지 않는다
  const dirNeg = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cr-neg-'));
  t.after(() => fs.rmSync(dirNeg, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dirNeg, '.dockerignore'), '*\n!src\n!package.json\n');
  const exNeg = buildSourceExcludes(dirNeg);
  assert.ok(!exNeg.includes('--exclude=*'));

  // Dockerfile.dockerignore가 있으면 .dockerignore보다 우선 적용된다
  const dirSpec = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cr-spec-'));
  t.after(() => fs.rmSync(dirSpec, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dirSpec, '.dockerignore'), 'from-generic/\n');
  fs.writeFileSync(path.join(dirSpec, 'Dockerfile.dockerignore'), 'from-specific/\n');
  const exSpec = buildSourceExcludes(dirSpec);
  assert.ok(exSpec.includes('--exclude=from-specific'));
  assert.ok(!exSpec.includes('--exclude=from-generic'));
});

test('collectBuildSourceFiles는 .dockerignore의 부정(!) 규칙과 하드 비밀 차단을 정확히 함께 평가한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cr-collect-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'private-data'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Dockerfile'), 'FROM node:24\n');
  fs.writeFileSync(path.join(dir, '.dockerignore'), 'private-data/\n*.md\n!README.md\nDockerfile\n');
  fs.writeFileSync(path.join(dir, 'private-data', 'client.json'), '{}');
  fs.writeFileSync(path.join(dir, 'README.md'), '# hi');
  fs.writeFileSync(path.join(dir, 'NOTES.md'), 'secret');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
  fs.writeFileSync(path.join(dir, 'src', 'app.mjs'), 'console.log(1);');

  const files = collectBuildSourceFiles(dir);
  assert.ok(files.includes('Dockerfile'));
  assert.ok(files.includes('README.md'));
  assert.ok(files.includes('src/app.mjs'));
  assert.ok(!files.includes('private-data/client.json'));
  assert.ok(!files.includes('NOTES.md'));
  assert.ok(!files.includes('.env'));
});

test('parseArgs는 삭제 시 --확인 또는 --미리보기, 기본 비공개, 환경변수 파싱을 검증한다', () => {
  const d = parseArgs(['배포', 'synk-edge-gateway', '--소스', '.', '--환경변수', 'MODE=prod']);
  assert.equal(d.isPublic, false);
  assert.equal(d.makePrivate, false);
  assert.deepEqual(d.env, [{ name: 'MODE', value: 'prod' }]);
  assert.equal(parseArgs(['삭제', 'synk-edge-gateway', '--미리보기']).preview, true);
  assert.throws(() => parseArgs(['삭제', 'synk-edge-gateway']), /--확인/);
  assert.throws(() => parseArgs(['배포', 'synk-edge-gateway']), /--소스/);
  assert.throws(() => parseArgs(['배포', 'synk-edge-gateway', '--소스', '.', '--공개', '--비공개']), /동시에 지정/);
  assert.throws(() => parseEnvEntries(['bad-key=1']), /유효하지 않은 환경변수/);
});

test('mergeExistingServiceSpec은 재배포 시 미지정 자원·스케일링·포트·사이드카·etag·환경변수·ingress·serviceAccount를 보존한다', () => {
  const existing = {
    etag: '"etag-123"',
    ingress: 'INGRESS_TRAFFIC_INTERNAL_ONLY',
    scaling: { minInstanceCount: 1, maxInstanceCount: 10 },
    template: {
      revision: 'old-rev-0001',
      timeout: '180s',
      maxInstanceRequestConcurrency: 40,
      sessionAffinity: true,
      encryptionKey: 'projects/p/locations/l/keyRings/r/cryptoKeys/k',
      serviceAccount: 'svc@synk-id-unmet23.iam.gserviceaccount.com',
      scaling: { minInstanceCount: 1, maxInstanceCount: 10 },
      containers: [
        {
          image: 'old:1',
          ports: [{ containerPort: 9000 }],
          resources: { limits: { cpu: '2', memory: '2Gi' }, cpuIdle: true },
          env: [
            { name: 'KEEP_ME', value: 'yes' },
            { name: 'OVERRIDE_ME', value: 'old' },
          ],
        },
        { image: 'sidecar:1', name: 'otel-collector' },
      ],
    },
  };
  const next = buildServiceSpec({
    image: 'new:2',
    env: [{ name: 'OVERRIDE_ME', value: 'new' }, { name: 'ADDED', value: '1' }],
  });
  const merged = mergeExistingServiceSpec(existing, next, {
    explicit: { port: false, memory: false, cpu: false, minInstances: false, maxInstances: false },
  });
  assert.equal(merged.etag, '"etag-123"');
  assert.equal(merged.ingress, 'INGRESS_TRAFFIC_INTERNAL_ONLY');
  assert.equal(merged.template.serviceAccount, 'svc@synk-id-unmet23.iam.gserviceaccount.com');
  assert.equal(merged.template.revision, undefined);
  assert.equal(merged.template.timeout, '180s');
  assert.equal(merged.template.maxInstanceRequestConcurrency, 40);
  assert.equal(merged.template.sessionAffinity, true);
  assert.equal(merged.template.encryptionKey, 'projects/p/locations/l/keyRings/r/cryptoKeys/k');
  assert.equal(merged.template.containers.length, 2);
  assert.equal(merged.template.containers[1].name, 'otel-collector');
  assert.deepEqual(merged.scaling, { minInstanceCount: 1, maxInstanceCount: 10 });
  assert.deepEqual(merged.template.scaling, { minInstanceCount: 1, maxInstanceCount: 10 });
  assert.deepEqual(merged.template.containers[0].ports, [{ containerPort: 9000 }]);
  assert.deepEqual(merged.template.containers[0].resources.limits, { cpu: '2', memory: '2Gi' });
  assert.deepEqual(merged.template.containers[0].env, [
    { name: 'KEEP_ME', value: 'yes' },
    { name: 'OVERRIDE_ME', value: 'new' },
    { name: 'ADDED', value: '1' },
  ]);

  // 명시적으로 --메모리 4Gi --최소인스턴스 2 지정 시 그 항목만 갱신
  const updated = mergeExistingServiceSpec(
    existing,
    buildServiceSpec({ image: 'new:3', memory: '4Gi', minInstances: 2, maxInstances: 5 }),
    { explicit: { port: false, memory: true, cpu: false, minInstances: true, maxInstances: false } }
  );
  assert.equal(updated.template.containers[0].resources.limits.memory, '4Gi');
  assert.equal(updated.template.containers[0].resources.limits.cpu, '2');
  assert.deepEqual(updated.scaling, { minInstanceCount: 2, maxInstanceCount: 10 });

  const replaced = mergeExistingServiceSpec(existing, buildServiceSpec({ image: 'new:4', env: [] }), { replaceEnv: true });
  assert.equal(replaced.template.containers[0].env, undefined);

  // 서비스 전체 scaling과 리비전 template.scaling 분리, 0번 사이드카 + 1번 포트 컨테이너, cpuIdle: false 보존 검증
  const splitSvc = {
    ingress: 'INGRESS_TRAFFIC_ALL',
    scaling: { maxInstanceCount: 5 },
    template: {
      scaling: { minInstanceCount: 0, maxInstanceCount: 20 },
      containers: [
        { image: 'sidecar:1', name: 'proxy' },
        {
          image: 'app:1',
          name: 'app',
          ports: [{ containerPort: 9000 }],
          resources: { limits: { cpu: '2', memory: '1Gi' }, cpuIdle: false },
        },
      ],
    },
  };
  const mergedSplit = mergeExistingServiceSpec(splitSvc, buildServiceSpec({ image: 'app:2' }), {
    explicit: { port: false, memory: false, cpu: false, minInstances: false, maxInstances: false },
  });
  assert.deepEqual(mergedSplit.scaling, { maxInstanceCount: 5 });
  assert.deepEqual(mergedSplit.template.scaling, { minInstanceCount: 0, maxInstanceCount: 20 });
  assert.equal(mergedSplit.template.containers[0].image, 'sidecar:1');
  assert.equal(mergedSplit.template.containers[1].image, 'app:2');
  assert.deepEqual(mergedSplit.template.containers[1].ports, [{ containerPort: 9000 }]);
  assert.equal(mergedSplit.template.containers[1].resources.cpuIdle, false);
});

const LATEST = (percent = 100) => ({ type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST', percent });
const PIN = (revision, percent = 100, tag) => ({ type: 'TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION', revision, percent, ...(tag && { tag }) });

test('planRollback은 배포할 때 적어 둔 앞 판으로만 저절로 간다. 만든 때로 짐작하지 않고, 적힌 것이 없으면 고를 판을 보인다', async () => {
  // 1에서 2로, 다시 1로 되돌린 뒤 4를 냈다. 만든 때로는 2가 앞이지만 손님이 쓰던 판은 1이다. 3은 뜨지 못했다
  const rev = (n, prev, state = 'CONDITION_SUCCEEDED') => ({ name: `projects/p/locations/l/services/s/revisions/s-${n}`, createTime: `2026-12-0${n}T00:00:00Z`, conditions: [{ type: 'Ready', state }], ...(prev && { annotations: { 'synk.im/prev-revision': prev } }) });
  const revisions = [rev(1), rev(2, 's-1'), rev(3, 's-1', 'CONDITION_FAILED'), rev(4, 's-1')];
  const read = (traffic) => async (path) => {
    if (!path) return { ok: true, j: { etag: 'e', latestReadyRevision: revisions[3].name, trafficStatuses: traffic } };
    if (path.startsWith('/revisions?')) return { ok: true, j: { revisions } };
    const j = revisions.find((r) => path === `/revisions/${r.name.split('/').pop()}`);
    return j ? { ok: true, j } : { ok: false, status: 404, j: {} };
  };
  const go = async (traffic, opt) => { const r = await planRollback(read(traffic), opt); return [r.current, r.target]; };
  assert.deepEqual(await go([LATEST()]), ['s-4', 's-1']);
  assert.deepEqual(await go([PIN('s-1')], { revision: 's-4' }), ['s-1', 's-4'], '되돌린 뒤 다시 앞으로 갈 수도 있다');
  await assert.rejects(go([PIN('s-1')]), (e) => /s-1에는 .*적혀 있지 않다/.test(e.message) && /s-4 .*\n.*s-2 /.test(e.message) && !/s-3/.test(e.message));
  await assert.rejects(go([LATEST()], { revision: 's-3' }), /정상으로 뜬 판이 아니라/);
  await assert.rejects(go([LATEST()], { revision: 's-9' }), /돌아갈 판 s-9 조회 실패\(404\)/);
  await assert.rejects(go([LATEST()], { revision: 's-4' }), /이미 s-4이 트래픽을 받고 있다/);
  // 준비한 뒤 다른 배포가 나갔거나 일부가 다른 판으로 갔으면, 그 배분을 덮지 않고 멈춘다
  assert.deepEqual(await go([LATEST()], { current: 's-4' }), ['s-4', 's-1']);
  await assert.rejects(go([LATEST()], { current: 's-2' }), /그사이 다른 배포가 나갔으니/);
  await assert.rejects(go([PIN('s-4', 90), PIN('s-2', 10)], { current: 's-4' }), /여러 판에 나뉘어 있다\(s-4 90%, s-2 10%\)/);
  assert.throws(() => currentRevision({}), /못 찾았다/);
});

test('planDeployTraffic은 되돌리기가 묶은 것만 풀고, 손으로 묶은 판과 나눈 배분은 그대로 둔다', () => {
  const service = (traffic, pinned) => ({ latestReadyRevision: 'x/s-4', traffic, trafficStatuses: traffic, ...(pinned && { annotations: { 'synk.im/rolled-back-to': pinned } }) });
  assert.deepEqual(planDeployTraffic(service([LATEST()])), { prev: 's-4', unpin: false, held: [] });
  assert.deepEqual(planDeployTraffic(service([PIN('s-2')], 's-2')), { prev: 's-2', unpin: true, held: [] });
  assert.deepEqual(planDeployTraffic(service([PIN('s-2')])), { prev: 's-2', unpin: false, held: ['s-2'] });
  assert.deepEqual(planDeployTraffic(service([PIN('s-1')], 's-2')).held, ['s-1'], '되돌린 뒤 누가 손으로 다시 묶었다');
  // 시험용 주소가 달린 배분은 손님을 받지 않게만 하고 지우지 않는다
  const { percent, ...zero } = PIN('s-3', 0, 'try'); // 구글은 0인 값을 빼고 준다
  assert.equal(planDeployTraffic(service([PIN('s-2'), zero], 's-2')).unpin, true);
  assert.deepEqual(keepTagged({ traffic: [LATEST(), PIN('s-3', 0, 'try'), PIN('s-2', 100, 'now')] }), [PIN('s-3', 0, 'try'), PIN('s-2', 0, 'now')]);
  assert.deepEqual(planDeployTraffic(service([PIN('s-2', 90), PIN('s-1', 10)], 's-2')), { prev: null, unpin: false, held: ['s-2', 's-1'] });
  assert.throws(() => parseArgs(['되돌리기', 'synk-edge-gateway', '--미리보기', '--확인']), /함께 줄 수 없다/);
  assert.throws(() => parseArgs(['되돌리기', 'synk-edge-gateway', '--확인', '--비공개']), /쓰지 않는 인자다: --비공개/);
  assert.deepEqual([parseArgs(['되돌리기', 'synk-edge-gateway']).confirm, parseArgs(['되돌리기', 'synk-edge-gateway', '--판', 'synk-edge-gateway-00003-cmd']).revision], [false, 'synk-edge-gateway-00003-cmd']);
  assert.equal(parseArgs(['되돌리기', 'synk-edge-gateway', '--판', 'synk-edge-gateway-00003-cmd', '--지금', 'synk-edge-gateway-00004-x5m', '--확인']).current, 'synk-edge-gateway-00004-x5m');
});

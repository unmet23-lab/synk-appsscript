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

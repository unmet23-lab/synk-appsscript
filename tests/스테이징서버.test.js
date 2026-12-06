'use strict';
// 스테이징 서버(synk-staging-1) 관리 도구의 순수 함수 — 운영 격리, 인자, 상시 유지 기한, VM 몸.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 스 = require('../tools/스테이징서버.js');

const 공개키 = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGq0b0eW4m5Wk3oXbYpN0b0cY6m3r6c5Yx3d0F3Jq9Zt synk-staging';

test('고정 대상이 과제와 같다', () => {
  assert.equal(스.프로젝트, 'project-ca6bc991-c9d4-42ba-8b2');
  assert.equal(스.결제, '01EEE4-09F127-F69636');
  assert.equal(스.존, 'asia-northeast3-a');
  assert.equal(스.서버이름, 'synk-staging-1');
  assert.equal(스.머신, 'e2-standard-2');
  assert.equal(스.디스크GB, 50);
  assert.equal(스.디스크종류, 'pd-balanced');
  assert.equal(스.사용자, 'staging');
  assert.equal(path.basename(스.열쇠), 'synk_staging');
  assert.equal(path.basename(스.주소장), 'known_hosts_synk_staging');
  assert.equal(스.상시유지기본초, Date.parse(스.상시유지기본) / 1000);
  assert.equal(스.상시유지기본초, 1799247599);
  assert.equal(스.쉬면끄기분, 120);
});

test('운영격리검증: 운영 서버 · 주소 · 프로젝트를 막는다', () => {
  assert.equal(스.운영격리검증({ 프로젝트: 스.프로젝트, 존: 스.존, 서버이름: 스.서버이름, 주소: '34.64.1.2' }), true);
  assert.throws(() => 스.운영격리검증({ 주소: '34.64.75.9' }), /운영 서버 주소/);
  assert.throws(() => 스.운영격리검증({ 프로젝트: 'synk-bake-unmet27' }), /금지 프로젝트/);
  assert.throws(() => 스.운영격리검증({ 프로젝트: 'synk-radio-live' }), /스테이징 프로젝트가 아니다/);
  assert.throws(() => 스.운영격리검증({ 서버이름: 'synk-company-1' }), /운영 서버/);
  assert.throws(() => 스.운영격리검증({ 서버이름: 'synk-worker-1' }), /스테이징 서버가 아니다/);
  assert.throws(() => 스.운영격리검증({ 존: 'asia-northeast3-b' }), /존/);
  assert.throws(() => 스.운영격리검증({ 주소: 'evil.example' }), /형식/);
});

test('운영격리검증: API 주소는 스테이징 프로젝트 · 서버 · 존 안만 허용한다', () => {
  const 기본 = `https://compute.googleapis.com/compute/v1/projects/${스.프로젝트}`;
  assert.equal(스.운영격리검증({ url: `${기본}/zones/${스.존}/instances/${스.서버이름}/start` }), true);
  assert.equal(스.운영격리검증({ url: `${기본}/global/firewalls/synk-staging-allow` }), true);
  assert.equal(스.운영격리검증({ url: `https://cloudbilling.googleapis.com/v1/projects/${스.프로젝트}/billingInfo` }), true);
  assert.throws(() => 스.운영격리검증({ url: 'https://compute.googleapis.com/compute/v1/projects/synk-bake-unmet27/zones/asia-northeast3-a/instances/x' }), /운영 대상/);
  assert.throws(() => 스.운영격리검증({ url: `${기본}/zones/${스.존}/instances/synk-company-1` }), /운영 대상/);
  assert.throws(() => 스.운영격리검증({ url: `${기본}/zones/${스.존}/instances/synk-worker-1` }), /인스턴스/);
  assert.throws(() => 스.운영격리검증({ url: `${기본}/zones/us-central1-a/instances/${스.서버이름}` }), /존 밖/);
  assert.throws(() => 스.운영격리검증({ url: 'https://compute.googleapis.com/compute/v1/projects/other/zones' }), /프로젝트 밖/);
  assert.throws(() => 스.운영격리검증({ url: `http://compute.googleapis.com/compute/v1/projects/${스.프로젝트}` }), /https/);
  assert.throws(() => 스.운영격리검증({ url: `https://example.com/projects/${스.프로젝트}` }), /허용하지 않은 API/);
  assert.throws(() => 스.운영격리검증({ url: 'http://34.64.75.9:8080/api/health' }), /운영 대상/);
});

test('ssh인자: 고정 열쇠 · 고정 지문 · staging 사용자, 운영 주소는 거절', () => {
  const a = 스.ssh인자('34.22.1.1');
  assert.ok(a.includes('StrictHostKeyChecking=yes'));
  assert.ok(a.includes('BatchMode=yes'));
  assert.ok(a.includes('HostKeyAlias=synk-staging'));
  assert.equal(a.at(-1), 'staging@34.22.1.1');
  assert.throws(() => 스.ssh인자('34.64.75.9'), /운영/);
});

test('인자파싱', () => {
  assert.deepEqual(스.인자파싱([]), { 명령: '상태', json: false, 값: null, 강제: false });
  assert.deepEqual(스.인자파싱(['--json']), { 명령: '상태', json: true, 값: null, 강제: false });
  assert.equal(스.인자파싱(['--상태']).명령, '상태');
  for (const c of ['세우기', '켜기', '끄기', '지우기', '헬스']) assert.equal(스.인자파싱([`--${c}`]).명령, c);
  assert.deepEqual(스.인자파싱(['--상시유지', '2026-12-31', '--강제']), { 명령: '상시유지', json: false, 값: '2026-12-31', 강제: true });
  assert.deepEqual(스.인자파싱(['--명령', 'uptime -p']), { 명령: '명령', json: false, 값: 'uptime -p', 강제: false });
  assert.throws(() => 스.인자파싱(['--켜기', '--끄기']), /하나만/);
  assert.throws(() => 스.인자파싱(['--상시유지']), /값/);
  assert.throws(() => 스.인자파싱(['--명령', '--json']), /값/);
  assert.throws(() => 스.인자파싱(['--없는것']), /모르는 인자/);
});

test('상시유지초계산', () => {
  assert.deepEqual(스.상시유지초계산('끔'), { 초: 0, 뜻: '끔' });
  assert.deepEqual(스.상시유지초계산('상태'), { 초: null, 뜻: '상태' });
  assert.equal(스.상시유지초계산('2027-01-06').초, 1799247599);
  assert.equal(스.상시유지초계산('2026-12-31').초, Date.parse('2026-12-31T23:59:59+09:00') / 1000);
  assert.throws(() => 스.상시유지초계산('2027-01-07'), /--강제/);
  assert.equal(스.상시유지초계산('2027-01-07', { 강제: true }).초, Date.parse('2027-01-07T23:59:59+09:00') / 1000);
  assert.throws(() => 스.상시유지초계산('2026-02-30'), /없는 날짜/);
  assert.throws(() => 스.상시유지초계산('내일'), /YYYY-MM-DD/);
  assert.throws(() => 스.상시유지초계산(''), /YYYY-MM-DD/);
});

test('VM몸통짓기: 서비스 계정 없음 · 고정 사양 · 태그 · 열쇠', () => {
  const b = 스.VM몸통짓기({ 공개키 });
  assert.equal(b.name, 'synk-staging-1');
  assert.deepEqual(b.serviceAccounts, []);
  assert.equal(b.machineType, 'zones/asia-northeast3-a/machineTypes/e2-standard-2');
  assert.equal(b.disks[0].initializeParams.diskSizeGb, '50');
  assert.equal(b.disks[0].initializeParams.diskType, 'zones/asia-northeast3-a/diskTypes/pd-balanced');
  assert.deepEqual(b.tags.items, ['synk-staging']);
  assert.equal(b.scheduling.provisioningModel, 'STANDARD');
  const 메타 = Object.fromEntries(b.metadata.items.map((x) => [x.key, x.value]));
  assert.equal(메타['ssh-keys'], `staging:${공개키}`);
  assert.equal(메타['block-project-ssh-keys'], 'TRUE');
  assert.equal(메타['enable-guest-attributes'], 'TRUE');
  assert.equal(메타['startup-script'], 스.시작스크립트);
  assert.throws(() => 스.VM몸통짓기({ 공개키: 'ssh-rsa AAAA' }), /공개키/);
  assert.throws(() => 스.VM몸통짓기({ 공개키, 머신: 'c2d-highcpu-32' }), /머신/);
});

test('방화벽: 22 · 8080을 synk-staging 태그에만 연다', () => {
  const f = 스.방화벽몸통();
  assert.equal(f.name, 'synk-staging-allow');
  assert.deepEqual(f.allowed, [{ IPProtocol: 'tcp', ports: ['22', '8080'] }]);
  assert.deepEqual(f.targetTags, ['synk-staging']);
});

test('시작스크립트: 스왑 · Docker · Node 24 · 헬스 · 절전 안전장치', () => {
  const s = 스.시작스크립트;
  assert.match(s, /fallocate -l 2G \/swapfile/);
  assert.match(s, /docker\.io/);
  assert.match(s, /setup_24\.x/);
  assert.match(s, /synk-staging-health\.service/);
  assert.match(s, /synk-staging-idle\.timer/);
  assert.match(s, /\[ -s \/opt\/synk-staging\/상시유지\.until \] \|\| echo 1799247599 >/);
  assert.match(s, /\[ -n "\$until" \] \|\| until=1799247599/); // 기한 파일이 깨져도 기본값으로 절전이 걸린다
  assert.match(s, /-gt 7200 \]/);
  assert.ok(!s.includes('${'), '자바스크립트 끼워넣기가 남지 않는다');
  assert.ok(!s.includes('34.64.75.9') && !s.includes('synk-company-1'));
});

test('헬스 서버 글이 문법상 올바르고 약속한 JSON을 낸다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '스테이징헬스-'));
  const f = path.join(dir, 'health.mjs');
  fs.writeFileSync(f, 스.헬스서버글.replace(/\.listen\(8080, '0\.0\.0\.0'\)/, ".listen(0, '127.0.0.1', function () { console.log(this.address().port); })"));
  const { spawn } = require('node:child_process');
  const 자식 = spawn(process.execPath, [f], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise((ok, no) => { 자식.stdout.once('data', (d) => ok(Number(String(d).trim()))); 자식.once('exit', () => no(new Error('죽음'))); });
    const r = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true); assert.equal(j.env, 'staging'); assert.equal(j.host, 'synk-staging-1');
    assert.ok(!Number.isNaN(Date.parse(j.now)));
    assert.equal((await fetch(`http://127.0.0.1:${port}/other`)).status, 404);
  } finally { 자식.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('헬스확인: env · host가 맞을 때만 정상, 운영 주소는 거절', async () => {
  const 가짜 = (몸, status = 200) => async () => ({ status, json: async () => 몸 });
  assert.equal((await 스.헬스확인('34.1.1.1', { fetchImpl: 가짜({ ok: true, env: 'staging', host: 'synk-staging-1', now: 'x' }) })).ok, true);
  assert.equal((await 스.헬스확인('34.1.1.1', { fetchImpl: 가짜({ ok: true, env: 'production', host: 'synk-staging-1' }) })).ok, false);
  assert.equal((await 스.헬스확인('34.1.1.1', { fetchImpl: 가짜({ ok: true, env: 'staging', host: 'synk-staging-1' }, 500) })).ok, false);
  await assert.rejects(() => 스.헬스확인('34.64.75.9', { fetchImpl: 가짜({}) }), /운영/);
});

test('bash가 있으면 시작 스크립트 문법을 확인한다', (t) => {
  let bash = null;
  for (const b of ['bash', 'C:/Program Files/Git/bin/bash.exe']) { try { execFileSync(b, ['--version'], { stdio: 'ignore' }); bash = b; break; } catch { /* 없다 */ } }
  if (!bash) { t.skip('bash 없음'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '스테이징글-'));
  const f = path.join(dir, 's.sh');
  fs.writeFileSync(f, 스.시작스크립트);
  try { execFileSync(bash, ['-n', f.replaceAll('\\', '/')], { stdio: 'pipe' }); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('작업주소정규화: www.googleapis.com의 스테이징 compute 작업 주소만 compute.googleapis.com으로 바꾸고, 타 프로젝트는 그대로 두어 막는다', () => {
  const 경로 = `/compute/v1/projects/${스.프로젝트}/zones/${스.존}/operations/operation-123-abc`;
  const www = `https://www.googleapis.com${경로}?alt=json`;
  const 바꾼 = 스.작업주소정규화(www);
  assert.equal(바꾼, `https://compute.googleapis.com${경로}?alt=json`);
  assert.equal(스.운영격리검증({ url: 바꾼 }), true);
  assert.throws(() => 스.운영격리검증({ url: www }), /허용하지 않은 API/, '정규화 전 주소는 원래대로 막힌다');
  // 이미 compute 호스트면 그대로
  assert.equal(스.작업주소정규화(바꾼), 바꾼);
  // 다른 프로젝트 · 다른 경로 · http · 다른 포트는 바꾸지 않고, 운영격리검증이 막는다
  const 남의것 = 'https://www.googleapis.com/compute/v1/projects/other-project-123/zones/x/operations/op-1';
  assert.equal(스.작업주소정규화(남의것), 남의것);
  assert.throws(() => 스.운영격리검증({ url: 스.작업주소정규화(남의것) }), /운영 격리 위반/);
  const 앞만같은 = `https://www.googleapis.com/compute/v1/projects/${스.프로젝트}-evil/zones/x/operations/op-1`;
  assert.equal(스.작업주소정규화(앞만같은), 앞만같은);
  for (const x of [
    `https://www.googleapis.com/storage/v1/projects/${스.프로젝트}/x`,
    `http://www.googleapis.com${경로}`,
    `https://www.googleapis.com:8443${경로}`,
    `https://evil.example${경로}`,
    'not a url',
  ]) {
    assert.equal(스.작업주소정규화(x), x, x);
  }
  for (const p of 스.금지프로젝트) {
    const u = `https://www.googleapis.com/compute/v1/projects/${p}/zones/x/operations/op-1`;
    assert.throws(() => 스.운영격리검증({ url: 스.작업주소정규화(u) }), /운영 격리 위반/);
  }
});

test('직접실행인가: 링크를 거쳐 띄워도 realpath로 같은 파일이면 참이다', (t) => {
  const 진짜 = require.resolve('../tools/스테이징서버.js');
  assert.equal(스.직접실행인가(진짜, 진짜), true);
  assert.equal(스.직접실행인가(undefined, 진짜), false);
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '스테이징-링크-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 링크 = path.join(집, 'tools');
  try { fs.symlinkSync(path.dirname(진짜), 링크, process.platform === 'win32' ? 'junction' : 'dir'); } catch (e) { t.skip(`링크를 만들 수 없음: ${e.code}`); return; }
  assert.equal(스.직접실행인가(path.join(링크, '스테이징서버.js'), 진짜), true);
});

test('상시유지명령: 고유 임시 파일 · set -e · && 연쇄로 쓰기 · 옮기기 · 읽기 실패를 숨기지 않는다', () => {
  const c = 스.상시유지명령(1799247599);
  assert.match(c, /^set -euo pipefail; /);
  assert.ok(c.includes(`t="${스.상시유지파일}.tmp.$$.$RANDOM"`), '고유 임시 파일');
  assert.ok(c.includes(`trap 'rm -f "$t"' ERR`), '실패 시 임시 파일 삭제');
  assert.ok(c.includes(`sudo tee "$t" >/dev/null && sudo mv -f "$t" ${스.상시유지파일} && cat ${스.상시유지파일} && date +%s`));
  assert.ok(!c.includes('; date +%s'), '; date가 앞선 실패를 덮지 않는다');
  assert.ok(!c.includes(`${스.상시유지파일}.tmp "`) && !c.includes(`${스.상시유지파일}.tmp >`), '고정 .tmp 이름을 쓰지 않는다');
  assert.equal(스.상시유지명령(null), `set -euo pipefail; cat ${스.상시유지파일} && date +%s`);
  assert.throws(() => 스.상시유지명령(-1), /이상하다/);
  assert.throws(() => 스.상시유지명령('1; rm -rf /'), /이상하다/);
});

test('상시유지명령: bash에서 쓰기 실패가 0이 아닌 종료 코드를 낸다', (t) => {
  const 배시 = ['bash', 'C:/Program Files/Git/bin/bash.exe'].find((b) => { try { execFileSync(b, ['-c', 'true'], { stdio: 'ignore' }); return true; } catch { return false; } });
  if (!배시) return t.skip('bash 없음');
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '상시유지-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  // sudo를 흉내 내는 함수: tee가 실패하게 한다.
  const 실패명령 = `sudo() { if [ "$1" = tee ]; then return 1; fi; "$@"; }; ${스.상시유지명령(5).replaceAll(스.상시유지파일, `${폴더.replace(/\\/g, '/')}/u`)}`;
  assert.throws(() => execFileSync(배시, ['-c', 실패명령], { stdio: 'pipe' }));
  const 성공명령 = `sudo() { "$@"; }; ${스.상시유지명령(5).replaceAll(스.상시유지파일, `${폴더.replace(/\\/g, '/')}/u`)}`;
  const 출력 = execFileSync(배시, ['-c', 성공명령], { encoding: 'utf8' }).trim().split('\n');
  assert.equal(출력[0], '5');
  assert.deepEqual(fs.readdirSync(폴더), ['u'], '임시 파일이 남지 않는다');
});

function 세우기모의({ 처음상태 = 'TERMINATED', 헬스 = true, 지문 = true } = {}) {
  const 기록 = { 시작: 0, 헬스: 0 };
  let 상태 = 처음상태;
  const 서버모양 = () => ({ id: '1234567890', status: 상태, networkInterfaces: [{ accessConfigs: [{ natIP: 상태 === 'RUNNING' ? '34.64.1.2' : undefined }] }] });
  const 주입 = {
    부르기: async (_t, 방법, url) => {
      if (url.includes('serviceusage')) return { ok: true, 코드: 200, j: { state: 'ENABLED' } };
      if (url.includes('/global/firewalls/')) return { ok: true, 코드: 200, j: {} };
      throw new Error(`예상 못한 호출 ${방법} ${url}`);
    },
    서버: async () => 서버모양(),
    시작: async () => { 기록.시작++; 상태 = 'RUNNING'; return true; },
    키고정: async (_t, s) => 지문 && s.status === 'RUNNING',
    헬스확인: async () => { 기록.헬스++; return { ok: 헬스, 코드: 헬스 ? 200 : 0 }; },
    열쇠준비: () => false,
    작업기다림: async () => { throw new Error('작업기다림은 부르지 않는다'); },
    잠깐: async () => {},
    로그: () => {},
    지문시도: 3, 헬스시도: 2,
  };
  return { 주입, 기록 };
}

test('세우기: TERMINATED 서버를 켜고 지문 · 헬스까지 확인한다', async () => {
  const { 주입, 기록 } = 세우기모의();
  const r = await 스.세우기('tok', 주입);
  assert.equal(기록.시작, 1);
  assert.deepEqual(r, { ok: true, ip: '34.64.1.2', hostPinned: true, healthy: true, reason: null });
});

test('세우기: 헬스 · 지문 실패나 켜기 실패는 ok가 아니다', async () => {
  let m = 세우기모의({ 헬스: false });
  let r = await 스.세우기('tok', m.주입);
  assert.equal(r.ok, false); assert.equal(r.healthy, false); assert.equal(r.hostPinned, true); assert.match(r.reason, /헬스/);
  m = 세우기모의({ 처음상태: 'RUNNING', 지문: false });
  r = await 스.세우기('tok', m.주입);
  assert.equal(m.기록.시작, 0);
  assert.equal(r.ok, false); assert.equal(r.hostPinned, false); assert.match(r.reason, /지문/);
  m = 세우기모의({ 처음상태: 'STOPPED' });
  m.주입.시작 = async () => false;
  r = await 스.세우기('tok', m.주입);
  assert.equal(r.ok, false); assert.match(r.reason, /켜지 못했다/);
});

test('main --세우기: 세우기가 ok일 때만 0, 헬스 실패면 1을 돌려준다', async (t) => {
  t.mock.method(console, 'error', () => {});
  const 공통 = { 토큰: async () => 'tok', 상태보기: async () => ({}), 상태출력: () => {} };
  const 헬스실패 = 세우기모의({ 헬스: false });
  assert.equal(await 스.main(['--세우기'], { ...공통, 세우기: (tok) => 스.세우기(tok, 헬스실패.주입) }), 1);
  const 정상 = 세우기모의();
  assert.equal(await 스.main(['--세우기'], { ...공통, 세우기: (tok) => 스.세우기(tok, 정상.주입) }), 0);
  assert.equal(정상.기록.시작, 1);
});

#!/usr/bin/env node
/**
 * 스테이징 서버 — 몽글 앱 · SYNK WORLD를 운영에 올리기 전에 먼저 돌려 볼 격리 서버 synk-staging-1을 세우고 켜고 끈다(2026-12-07).
 *
 * 자리: unmet25 프로젝트(project-ca6bc991-c9d4-42ba-8b2, 결제 01EEE4-09F127-F69636) · 서울 asia-northeast3-a.
 * 서버: e2-standard-2(2 vCPU · 8GB) 표준(비선점) · 50GB pd-balanced · 서비스 계정 없음(서버 안에서 클라우드 자격을 얻지 못한다).
 * 돈: 2027-01-06 23:59:59 KST(31일 환영 크레딧 끝)까지는 상시 가동한다. 2027-01-07 00:00 KST부터는 서버가 스스로
 *   「SSH 접속이 120분 없으면 끈다」로 바뀐다(/opt/synk-staging/상시유지.until). 월 $100 한도를 넘지 않게 하는 안전장치다.
 * 문: synk-staging-allow(태그 synk-staging) — SSH 22 · 스테이징 HTTP 8080. 열쇠는 ~/.ssh/synk_staging(없으면 --세우기가 만든다).
 *   서버 열쇠 지문은 구글 API(게스트 속성)에서 읽어 ~/.ssh/known_hosts_synk_staging에 인스턴스 id와 함께 고정한다.
 * 격리: 운영 회사 서버(synk-company-1 · 34.64.75.9)와 굽기 프로젝트(synk-bake-unmet27)는 코드 상수로 막는다 — 모든 API 주소와 SSH 주소를 부르기 전에 검사한다.
 *
 *   node tools/스테이징서버.js [--상태] [--json]   지금 상태만 본다
 *   node tools/스테이징서버.js --세우기              API → 문 → 열쇠 → 서버 → 지문 고정 → 헬스(있는 것은 건너뛴다)
 *   node tools/스테이징서버.js --켜기 | --끄기 | --지우기
 *   node tools/스테이징서버.js --상시유지 <YYYY-MM-DD|끔|상태> [--강제]
 *   node tools/스테이징서버.js --헬스                http://<IP>:8080/api/health 실측
 *   node tools/스테이징서버.js --명령 "<셸 명령>"   서버에서 한 줄을 돌린다(꺼져 있으면 켠다)
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const 프로젝트 = 'project-ca6bc991-c9d4-42ba-8b2'; // unmet25
const 결제 = '01EEE4-09F127-F69636';
const 존 = 'asia-northeast3-a';
const 서버이름 = 'synk-staging-1';
const 머신 = 'e2-standard-2';
const 디스크GB = 50;
const 디스크종류 = 'pd-balanced';
const 사용자 = 'staging';
const 태그 = 'synk-staging';
const 방화벽이름 = 'synk-staging-allow';
const 헬스포트 = 8080;
const 쉬면끄기분 = 120;
const 상시유지기본 = '2027-01-06T23:59:59+09:00';
const 상시유지기본초 = 1799247599; // = Date.parse(상시유지기본) / 1000
const 상시유지파일 = '/opt/synk-staging/상시유지.until';
const 열쇠 = path.join(os.homedir(), '.ssh', 'synk_staging');
const 주소장 = path.join(os.homedir(), '.ssh', 'known_hosts_synk_staging');
const 별칭 = 'synk-staging';
const 자격경로 = path.join(os.homedir(), '.clasprc.json');
const 허용머신꼴 = /^e2-(?:standard-2|standard-4|medium|small)$/;

// 운영 격리 — 이 도구는 아래 이름 · 주소에 절대 닿지 않는다.
const 금지프로젝트 = Object.freeze(['synk-bake-unmet27']);
const 금지서버 = Object.freeze(['synk-company-1']);
const 금지주소 = Object.freeze(['34.64.75.9']);

const 기본 = `https://compute.googleapis.com/compute/v1/projects/${프로젝트}`;
const 인스턴스 = `${기본}/zones/${존}/instances/${서버이름}`;

/**
 * 운영 격리 검사. 주어진 값 중 하나라도 고정 대상이 아니거나 운영 대상을 가리키면 던진다. 통과하면 true.
 * { 프로젝트, 존, 서버이름, 주소, url }
 */
function 운영격리검증(대상 = {}) {
  const 거절 = (m) => { throw new Error(`운영 격리 위반 — ${m}`); };
  if (대상.프로젝트 !== undefined) {
    if (금지프로젝트.includes(대상.프로젝트)) 거절(`금지 프로젝트 ${대상.프로젝트}`);
    if (대상.프로젝트 !== 프로젝트) 거절(`스테이징 프로젝트가 아니다(${대상.프로젝트})`);
  }
  if (대상.존 !== undefined && 대상.존 !== 존) 거절(`스테이징 존이 아니다(${대상.존})`);
  if (대상.서버이름 !== undefined) {
    if (금지서버.includes(대상.서버이름)) 거절(`운영 서버 ${대상.서버이름}`);
    if (대상.서버이름 !== 서버이름) 거절(`스테이징 서버가 아니다(${대상.서버이름})`);
  }
  if (대상.주소 !== undefined) {
    const a = String(대상.주소 || '').trim();
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(a)) 거절(`주소 형식 오류(${a})`);
    if (금지주소.includes(a)) 거절(`운영 서버 주소 ${a}`);
  }
  if (대상.url !== undefined) {
    const u = String(대상.url);
    for (const x of [...금지프로젝트, ...금지서버, ...금지주소]) if (u.includes(x)) 거절(`운영 대상이 든 주소(${x})`);
    let p;
    try { p = new URL(u); } catch { 거절('주소 형식 오류'); }
    if (p.protocol !== 'https:') 거절('https가 아닌 API 주소');
    const 허용호스트 = ['compute.googleapis.com', 'serviceusage.googleapis.com', 'cloudbilling.googleapis.com'];
    if (!허용호스트.includes(p.hostname)) 거절(`허용하지 않은 API(${p.hostname})`);
    const m = p.pathname.match(/\/projects\/([^/]+)/);
    if (!m || decodeURIComponent(m[1]) !== 프로젝트) 거절(`스테이징 프로젝트 밖의 API 주소(${m ? m[1] : '프로젝트 없음'})`);
    const inst = p.pathname.match(/\/instances\/([^/]+)/);
    if (inst && decodeURIComponent(inst[1]) !== 서버이름) 거절(`스테이징 서버 밖의 인스턴스(${inst[1]})`);
    const zone = p.pathname.match(/\/zones\/([^/]+)/);
    if (zone && decodeURIComponent(zone[1]) !== 존) 거절(`스테이징 존 밖(${zone[1]})`);
  }
  return true;
}

/** 명령줄 → { 명령, json, 값, 강제 }. 명령은 하나만 받는다. */
function 인자파싱(argv) {
  const 명령표 = { '--상태': '상태', '--세우기': '세우기', '--켜기': '켜기', '--끄기': '끄기', '--지우기': '지우기', '--상시유지': '상시유지', '--헬스': '헬스', '--명령': '명령' };
  const 값받는 = new Set(['--상시유지', '--명령']);
  const 결과 = { 명령: '상태', json: false, 값: null, 강제: false };
  let 정함 = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') { 결과.json = true; continue; }
    if (a === '--강제') { 결과.강제 = true; continue; }
    if (!명령표[a]) throw new Error(`모르는 인자: ${a}`);
    if (정함) throw new Error(`명령은 하나만 준다(${정함}, ${a})`);
    정함 = a;
    결과.명령 = 명령표[a];
    if (값받는.has(a)) {
      const v = argv[i + 1];
      if (v === undefined || v === '' || /^--/.test(v)) throw new Error(`${a} 뒤에 값을 준다`);
      결과.값 = v;
      i++;
    }
  }
  return 결과;
}

/**
 * --상시유지 값 → { 초, 뜻 }. YYYY-MM-DD는 그날 23:59:59 KST까지 상시 가동, 「끔」은 0(곧바로 120분 절전), 「상태」는 null.
 * 기본 종료일(2027-01-06) 뒤로 늘리려면 강제가 필요하다(환영 크레딧이 끝난 뒤 상시 가동은 월 한도를 갉아먹는다).
 */
function 상시유지초계산(값, { 강제 = false } = {}) {
  const v = String(값 ?? '').trim();
  if (v === '상태') return { 초: null, 뜻: '상태' };
  if (v === '끔') return { 초: 0, 뜻: '끔' };
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`--상시유지 값은 YYYY-MM-DD · 끔 · 상태 중 하나다(${v})`);
  const ms = Date.parse(`${v}T23:59:59+09:00`);
  const 되짚기 = new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
  if (!Number.isFinite(ms) || 되짚기 !== v) throw new Error(`없는 날짜다(${v})`);
  const 초 = Math.floor(ms / 1000);
  if (초 > 상시유지기본초 && !강제) throw new Error(`${v}는 기본 종료일(${상시유지기본.slice(0, 10)}) 뒤다 — 환영 크레딧 밖의 상시 가동이라 --강제를 함께 줘야 한다`);
  return { 초, 뜻: `${v} 23:59:59 KST까지` };
}

const 헬스서버글 = [
  "import http from 'node:http';",
  "// 스테이징 기본 스모크용 헬스 서버. 실제 앱 컨테이너를 배포하면 이 서비스를 끄고 바꾼다.",
  "const HOST = 'synk-staging-1';",
  "http.createServer((q, s) => {",
  "  const u = String(q.url || '').split('?')[0];",
  "  if (q.method === 'GET' && u === '/api/health') {",
  "    s.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });",
  "    s.end(JSON.stringify({ ok: true, env: 'staging', host: HOST, now: new Date().toISOString() }));",
  "    return;",
  "  }",
  "  s.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });",
  "  s.end('{\"ok\":false}');",
  `}).listen(${헬스포트}, '0.0.0.0');`,
].join('\n');

/* 켤 때마다 도는 준비 스크립트. 쉬면 끄기를 맨 먼저 깔고(설치가 실패해도 돈이 새지 않게), 설치는 한 번만 한다. */
const 시작스크립트 = `#!/bin/bash
D=/opt/synk-staging
mkdir -p $D
# 상시 유지 기한(epoch 초). 없거나 비었을 때만 기본값을 쓴다 — --상시유지로 바꾼 값은 재부팅에도 남는다.
[ -s ${상시유지파일} ] || echo ${상시유지기본초} > ${상시유지파일}
cat > $D/쉬면끄기.sh <<'SH'
#!/bin/bash
# ${사용자}의 SSH 세션이 있으면 지금을 마지막 접속으로 적는다. 상시 유지 기한이 지났고 ${쉬면끄기분}분 동안 접속이 없으면 끈다.
# 기한 파일을 못 읽으면 기본값(${상시유지기본})으로 본다 — 그 뒤에는 절전이 걸린다(fail-safe).
D=/opt/synk-staging
f=$D/마지막접속.txt
now=$(date +%s)
until=$(head -n1 ${상시유지파일} 2>/dev/null | tr -cd '0-9')
[ -n "$until" ] || until=${상시유지기본초}
has_session() { id -u ${사용자} >/dev/null 2>&1 || return 1; pgrep -u ${사용자} -x 'sshd|sshd-session' >/dev/null; [ $? -ne 1 ]; }
if has_session; then echo "$now" > "$f"; fi
[ -s "$f" ] || echo "$now" > "$f"
[ "$now" -lt "$until" ] && exit 0
last=$(tr -cd '0-9' < "$f"); [ -n "$last" ] || last=$now
if [ $((now - last)) -gt ${쉬면끄기분 * 60} ] && ! has_session; then
  echo "쉬어서 끔 $(date -Is)" >> $D/켜짐.log
  shutdown -h now
fi
SH
chmod 755 $D/쉬면끄기.sh
cat > /etc/systemd/system/synk-staging-idle.service <<'U'
[Unit]
Description=SYNK staging idle stop
[Service]
Type=oneshot
ExecStart=/opt/synk-staging/쉬면끄기.sh
U
cat > /etc/systemd/system/synk-staging-idle.timer <<'U'
[Unit]
Description=SYNK staging idle stop check every 2 minutes
[Timer]
OnBootSec=5min
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
U
date +%s > $D/마지막접속.txt
systemctl daemon-reload
rc=0
systemctl enable --now synk-staging-idle.timer || { echo "쉬면 끄기 켜기 실패 $(date -Is)" >> $D/켜짐.log; rc=1; }
echo "켜짐 $(date -Is)" >> $D/켜짐.log
# 2GB 스왑(8GB 서버에서 빌드가 몰릴 때 OOM을 막는다)
if [ ! -f /swapfile ]; then
  { fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048; } && chmod 600 /swapfile && mkswap /swapfile \\
    && { grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab; } || { echo "스왑 만들기 실패 $(date -Is)" >> $D/켜짐.log; rc=1; }
fi
swapon --show=NAME --noheadings 2>/dev/null | grep -q '^/swapfile$' || swapon /swapfile 2>/dev/null || true
# 처음 한 번만 깐다(Docker · Node 24). 실패하면 준비.txt를 쓰지 않아 다음 켤 때 다시 한다.
if [ ! -f $D/준비.txt ]; then
  export DEBIAN_FRONTEND=noninteractive
  { id -u ${사용자} >/dev/null 2>&1 || useradd -m -s /bin/bash ${사용자}; } \\
    && apt-get update -y \\
    && apt-get install -y ca-certificates curl git jq docker.io \\
    && curl -fsSL https://deb.nodesource.com/setup_24.x | bash - \\
    && apt-get install -y nodejs \\
    && usermod -aG docker ${사용자} \\
    && systemctl enable --now docker \\
    && echo "준비 끝 $(date -Is) $(node -v)" > $D/준비.txt \\
    || { echo "기본 설치 실패 $(date -Is)" >> $D/켜짐.log; rc=1; }
fi
# 스테이징 헬스 서비스(포트 ${헬스포트}). 켤 때마다 이 판으로 맞춘다.
cat > $D/health.mjs <<'JS'
${헬스서버글}
JS
chmod 644 $D/health.mjs
cat > /etc/systemd/system/synk-staging-health.service <<'U'
[Unit]
Description=SYNK staging health (port ${헬스포트})
After=network-online.target
Wants=network-online.target
[Service]
ExecStart=/usr/bin/node /opt/synk-staging/health.mjs
DynamicUser=yes
NoNewPrivileges=yes
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload
if command -v node >/dev/null 2>&1; then
  systemctl enable synk-staging-health.service && systemctl restart synk-staging-health.service || { echo "헬스 서비스 실패 $(date -Is)" >> $D/켜짐.log; rc=1; }
fi
exit $rc
`;

/** 새 서버 몸. 서비스 계정은 붙이지 않는다(serviceAccounts: []). */
function VM몸통짓기({ 공개키, 머신: 대상머신 = 머신 } = {}) {
  const k = String(공개키 || '').trim();
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]{60,100}(?: [^\n]*)?$/.test(k)) throw new Error('공개키 형식 오류(ssh-ed25519 한 줄이어야 한다)');
  if (!허용머신꼴.test(대상머신)) throw new Error(`허용하지 않는 머신 사양(${대상머신})`);
  운영격리검증({ 프로젝트, 존, 서버이름 });
  return {
    name: 서버이름,
    machineType: `zones/${존}/machineTypes/${대상머신}`,
    disks: [{ boot: true, autoDelete: true, initializeParams: { sourceImage: 'projects/debian-cloud/global/images/family/debian-13', diskSizeGb: String(디스크GB), diskType: `zones/${존}/diskTypes/${디스크종류}` } }],
    networkInterfaces: [{ network: 'global/networks/default', accessConfigs: [{ name: 'External NAT', type: 'ONE_TO_ONE_NAT', networkTier: 'PREMIUM' }] }],
    serviceAccounts: [],
    metadata: { items: [
      { key: 'startup-script', value: 시작스크립트 },
      { key: 'ssh-keys', value: `${사용자}:${k}` },
      { key: 'enable-guest-attributes', value: 'TRUE' },
      { key: 'block-project-ssh-keys', value: 'TRUE' },
    ] },
    tags: { items: [태그] },
    scheduling: { provisioningModel: 'STANDARD', preemptible: false, automaticRestart: true, onHostMaintenance: 'MIGRATE' },
    shieldedInstanceConfig: { enableSecureBoot: true, enableVtpm: true, enableIntegrityMonitoring: true },
    labels: { role: 'staging', owner: 'synk', env: 'staging' },
  };
}

/** 방화벽 몸(SSH 22 · 스테이징 HTTP 8080, 태그 synk-staging에만). */
function 방화벽몸통() {
  return {
    name: 방화벽이름, network: 'global/networks/default', direction: 'INGRESS', priority: 1000,
    allowed: [{ IPProtocol: 'tcp', ports: ['22', String(헬스포트)] }], sourceRanges: ['0.0.0.0/0'], targetTags: [태그],
    description: 'SYNK staging: SSH(key only) + staging HTTP',
  };
}

const 잠깐 = (ms) => new Promise((r) => setTimeout(r, ms));

async function 토큰({ fetchImpl = fetch } = {}) {
  let j;
  try { j = JSON.parse(fs.readFileSync(자격경로, 'utf8')); } catch { throw new Error(`자격 파일을 읽지 못했다(${자격경로}) — npx clasp login`); }
  const t = (j.tokens && j.tokens.default) || j;
  if (!t?.client_id || !t?.client_secret || !t?.refresh_token) throw new Error('자격 파일 형식 오류 — npx clasp login');
  const r = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: t.client_id, client_secret: t.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
  });
  const v = await r.json().catch(() => ({}));
  if (!v.access_token) throw new Error(`토큰 갱신 실패 ${r.status} — npx clasp login`);
  return v.access_token;
}

async function 부르기(tok, 방법, url, 몸, { fetchImpl = fetch, timeoutMs = 30000 } = {}) {
  운영격리검증({ url });
  const r = await fetchImpl(url, {
    method: 방법, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json', 'x-goog-user-project': 프로젝트 },
    ...(몸 ? { body: JSON.stringify(몸) } : {}),
  });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { _raw: t.slice(0, 300) }; }
  return { ok: r.ok, 코드: r.status, j };
}
const 꼭 = (r, 무엇) => { if (!r.ok) throw new Error(`${무엇} 실패 ${r.코드}: ${String(r.j?.error?.message || JSON.stringify(r.j)).slice(0, 300)}`); return r.j; };

/**
 * Compute API가 작업 selfLink를 https://www.googleapis.com/compute/v1/projects/<스테이징>/... 꼴로 돌려줄 때
 * 같은 자원의 compute.googleapis.com 주소로 바꾼다. 스테이징 프로젝트의 compute/v1 경로만 바꾸고,
 * 다른 프로젝트 · 다른 경로 · 다른 호스트는 그대로 두어 운영격리검증이 막게 한다.
 */
function 작업주소정규화(주소) {
  let u;
  try { u = new URL(String(주소)); } catch { return 주소; }
  if (u.protocol !== 'https:' || u.hostname !== 'www.googleapis.com' || u.port || u.username || u.password) return 주소;
  if (!u.pathname.startsWith(`/compute/v1/projects/${프로젝트}/`)) return 주소;
  return `https://compute.googleapis.com${u.pathname}${u.search}`;
}

async function 작업기다림(tok, op, 한도초 = 240) {
  if (!op?.selfLink) return op;
  const 작업주소 = 작업주소정규화(op.selfLink);
  const 끝 = Date.now() + 한도초 * 1000;
  while (Date.now() < 끝) {
    const j = 꼭(await 부르기(tok, 'GET', 작업주소), '작업 조회');
    if (j.status === 'DONE') { if (j.error) throw new Error(`작업 실패: ${JSON.stringify(j.error).slice(0, 300)}`); return j; }
    await 잠깐(3000);
  }
  throw new Error('작업이 제한 시간 안에 끝나지 않았다');
}

async function 서버(tok) {
  const r = await 부르기(tok, 'GET', 인스턴스);
  if (r.코드 === 404) return null;
  return 꼭(r, '서버 조회');
}

function 주소(s) {
  const a = s?.networkInterfaces?.[0]?.accessConfigs?.[0]?.natIP;
  if (!a) return null;
  운영격리검증({ 주소: a });
  return a;
}

/** 서버가 구글에 알린 ed25519 열쇠를 인스턴스 id와 함께 고정한다. 같은 서버의 열쇠가 바뀌었으면 던진다. → 고정했나 */
async function 키고정(tok, s, { known = 주소장 } = {}) {
  const id = String(s?.id || '');
  if (!/^\d{5,30}$/.test(id)) return false;
  const 읽기 = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; return null; } };
  const 있던 = 읽기(known), 있던id = 읽기(`${known}.id`)?.trim() ?? null;
  if (있던 !== null && 있던id === id) return true;
  const r = await 부르기(tok, 'GET', `${인스턴스}/getGuestAttributes?queryPath=hostkeys/`);
  const ed = (r.ok ? (r.j.queryValue?.items || []) : []).find((x) => x.key === 'ssh-ed25519');
  if (!ed || !/^[A-Za-z0-9+/=]{60,120}$/.test(String(ed.value).trim())) return false;
  const 줄 = `${별칭} ssh-ed25519 ${String(ed.value).trim()}\n`;
  if (있던 !== null && 있던id === null && 있던.trim() !== 줄.trim()) throw new Error(`스테이징 서버 SSH 열쇠가 고정한 것과 다르다 — 접속하지 않는다(${known})`);
  fs.mkdirSync(path.dirname(known), { recursive: true });
  // 열쇠를 먼저, id를 나중에 — 사이에 끊기면 다음 접속이 다시 고정한다.
  fs.writeFileSync(known, 줄, { mode: 0o600 });
  fs.writeFileSync(`${known}.id`, `${id}\n`, { mode: 0o600 });
  return true;
}

function ssh인자(대상주소) {
  운영격리검증({ 주소: 대상주소 });
  return ['-i', 열쇠, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${주소장.replaceAll('\\', '/')}`,
    '-o', `HostKeyAlias=${별칭}`, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=20', `${사용자}@${대상주소}`];
}

function ssh실행(대상주소, 명령, { inherit = false, timeout = 60000 } = {}) {
  return spawnSync('ssh', [...ssh인자(대상주소), 명령], inherit ? { stdio: 'inherit', windowsHide: true } : { encoding: 'utf8', timeout, windowsHide: true });
}

async function 헬스확인(대상주소, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  운영격리검증({ 주소: 대상주소 });
  try {
    const r = await fetchImpl(`http://${대상주소}:${헬스포트}/api/health`, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    const j = await r.json().catch(() => null);
    const 맞음 = r.status === 200 && j?.ok === true && j?.env === 'staging' && j?.host === 서버이름;
    return { ok: 맞음, 코드: r.status, 답: j };
  } catch (e) {
    return { ok: false, 코드: 0, 오류: e.message };
  }
}

/** 켜져 있으면 주소. 켜기면 꺼진 서버를 켜고 열쇠를 고정하고 SSH가 받을 때까지 기다린다. */
async function 주소얻기(tok, { 켜기 = false, 최대초 = 180 } = {}) {
  let s = await 서버(tok);
  if (!s) return null;
  const 끝 = Date.now() + 최대초 * 1000;
  if (s.status !== 'RUNNING' && 켜기) {
    if (['TERMINATED', 'STOPPED'].includes(s.status)) await 작업기다림(tok, 꼭(await 부르기(tok, 'POST', `${인스턴스}/start`, {}), '켜기'));
    while (Date.now() < 끝 && s?.status !== 'RUNNING') { await 잠깐(5000); s = await 서버(tok); }
  }
  if (s?.status !== 'RUNNING') return null;
  while (!(await 키고정(tok, s)) && Date.now() < 끝) await 잠깐(4000);
  const a = 주소(s);
  if (!a) return null;
  while (Date.now() < 끝) {
    if (ssh실행(a, 'true', { timeout: 20000 }).status === 0) return a;
    await 잠깐(4000);
  }
  return null;
}

function 열쇠준비() {
  if (fs.existsSync(`${열쇠}.pub`)) return false;
  if (fs.existsSync(열쇠)) throw new Error(`비밀키만 있고 공개키가 없다(${열쇠}.pub) — ssh-keygen -y -f ${열쇠} > ${열쇠}.pub`);
  fs.mkdirSync(path.dirname(열쇠), { recursive: true });
  const r = spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'synk-staging', '-f', 열쇠], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0 || !fs.existsSync(`${열쇠}.pub`)) throw new Error(`전용 SSH 열쇠를 만들지 못했다: ${(r.stderr || r.error?.message || '').trim().slice(0, 200)}`);
  return true;
}

async function 상태보기(tok) {
  const 결과 = { 프로젝트, 존, 서버이름, 결제: null, 서버: null, 방화벽: null, 열쇠: fs.existsSync(열쇠), 지문고정: fs.existsSync(주소장), 헬스: null, 상시유지: null };
  const b = await 부르기(tok, 'GET', `https://cloudbilling.googleapis.com/v1/projects/${프로젝트}/billingInfo`);
  결과.결제 = b.ok ? { 켜짐: !!b.j.billingEnabled, 계정: b.j.billingAccountName?.split('/').pop() || null, 맞음: b.j.billingAccountName?.endsWith(결제) || false } : { 오류: b.코드 };
  const fw = await 부르기(tok, 'GET', `${기본}/global/firewalls/${방화벽이름}`);
  결과.방화벽 = fw.ok ? { 있음: true, 포트: (fw.j.allowed || []).flatMap((a) => a.ports || []) } : { 있음: false, 코드: fw.코드 };
  const s = await 서버(tok);
  if (s) {
    결과.서버 = { 상태: s.status, 머신: String(s.machineType || '').split('/').pop(), 주소: 주소(s), 서비스계정수: (s.serviceAccounts || []).length, 만든때: s.creationTimestamp };
    if (s.status === 'RUNNING' && 결과.서버.주소) {
      결과.헬스 = await 헬스확인(결과.서버.주소);
      if (fs.existsSync(주소장) && await 키고정(tok, s)) {
        const r = ssh실행(결과.서버.주소, `cat ${상시유지파일} 2>/dev/null; date +%s; cat /opt/synk-staging/준비.txt 2>/dev/null || echo 준비중`, { timeout: 30000 });
        if (r.status === 0) {
          const [until, now, 준비] = r.stdout.trim().split('\n');
          const u = Number(until);
          결과.상시유지 = { 기한초: Number.isFinite(u) ? u : null, 기한: u > 0 ? new Date(u * 1000).toISOString() : '끔', 지금상시: u > Number(now), 준비: 준비 || null };
        }
      }
    }
  }
  return 결과;
}

function 상태출력(v) {
  console.log(`\n스테이징 서버 — ${프로젝트}/${서버이름} (${존})\n${'─'.repeat(60)}`);
  console.log(`  결제: ${v.결제.오류 ? `못 봄 ${v.결제.오류}` : `${v.결제.켜짐 ? '켜짐' : '꺼짐'} (${v.결제.계정})${v.결제.맞음 ? '' : ` ⚠ 기대 ${결제}`}`}`);
  console.log(`  문(${방화벽이름}): ${v.방화벽.있음 ? `있음 · ${v.방화벽.포트.join(',')}` : '없음'}`);
  if (!v.서버) console.log('  서버: 없다(--세우기)');
  else console.log(`  서버: ${v.서버.상태} · ${v.서버.머신} · 주소 ${v.서버.주소 || '없음'} · 서비스 계정 ${v.서버.서비스계정수}개 · 만든 때 ${String(v.서버.만든때 || '').slice(0, 16)}`);
  console.log(`  전용 열쇠: ${v.열쇠 ? '있음' : '없음'} · 지문 고정: ${v.지문고정 ? '됨' : '아직'}`);
  if (v.헬스) console.log(`  헬스: ${v.헬스.ok ? `정상 (${v.헬스.답?.now})` : `실패 ${v.헬스.코드 || v.헬스.오류 || ''}`}`);
  if (v.상시유지) console.log(`  상시 유지: ${v.상시유지.기한} · ${v.상시유지.지금상시 ? '지금 상시 가동' : `${쉬면끄기분}분 미접속 시 절전`} · ${v.상시유지.준비}`);
  console.log('─'.repeat(60));
}

/** 꺼진(TERMINATED · STOPPED) 서버를 켜고 RUNNING이 될 때까지 기다린다. → RUNNING이 됐나 */
async function 시작(tok, { 최대초 = 180 } = {}) {
  await 작업기다림(tok, 꼭(await 부르기(tok, 'POST', `${인스턴스}/start`, {}), '켜기'), 300);
  const 끝 = Date.now() + 최대초 * 1000;
  let s = await 서버(tok);
  while (Date.now() < 끝 && s?.status !== 'RUNNING') { await 잠깐(5000); s = await 서버(tok); }
  return s?.status === 'RUNNING';
}

/**
 * --상시유지 원격 명령. 고유 임시 파일에 쓰고 옮긴 뒤 읽는다 — 쓰기 · 옮기기 · 읽기 중 하나라도 실패하면 0이 아닌 코드로 끝난다.
 * 초가 null이면 읽기만 한다.
 */
function 상시유지명령(초) {
  if (초 === null) return `set -euo pipefail; cat ${상시유지파일} && date +%s`;
  if (!Number.isInteger(초) || 초 < 0) throw new Error(`상시 유지 기한 초가 이상하다(${초})`);
  return `set -euo pipefail; t="${상시유지파일}.tmp.$$.$RANDOM"; trap 'rm -f "$t"' ERR; printf '%s\\n' ${초} | sudo tee "$t" >/dev/null && sudo mv -f "$t" ${상시유지파일} && cat ${상시유지파일} && date +%s`;
}

/**
 * 세운다. 꺼진 서버는 켠다. → { ok, ip, hostPinned, healthy, reason } — 지문 고정과 헬스가 모두 되어야 ok.
 * 둘째 인자는 시험용 주입이다.
 */
async function 세우기(tok, 주입 = {}) {
  const {
    부르기 = module.exports.__부르기, 서버 = module.exports.__서버, 키고정 = module.exports.키고정, 헬스확인 = module.exports.헬스확인,
    잠깐 = module.exports.__잠깐, 시작 = module.exports.__시작, 열쇠준비 = module.exports.__열쇠준비, 작업기다림 = module.exports.__작업기다림,
    로그 = globalThis.console.log, 지문시도 = 40, 헬스시도 = 60,
  } = 주입;
  const console = { log: 로그 };
  const sv = await 부르기(tok, 'GET', `https://serviceusage.googleapis.com/v1/projects/${프로젝트}/services/compute.googleapis.com`);
  if (sv.j?.state !== 'ENABLED') {
    console.log('① Compute Engine API를 켠다');
    꼭(await 부르기(tok, 'POST', `https://serviceusage.googleapis.com/v1/projects/${프로젝트}/services/compute.googleapis.com:enable`, {}), 'API 켜기');
    let 됨 = false;
    for (let i = 0; i < 36 && !됨; i++) { await 잠깐(5000); 됨 = (await 부르기(tok, 'GET', `${기본}/zones/${존}`)).ok; }
    if (!됨) throw new Error('Compute Engine API가 3분 안에 켜지지 않았다');
  } else console.log('① Compute Engine API가 켜져 있다');

  const fw = await 부르기(tok, 'GET', `${기본}/global/firewalls/${방화벽이름}`);
  if (fw.코드 === 404) {
    console.log(`② 문을 연다(${방화벽이름}: 22 · ${헬스포트}, 태그 ${태그})`);
    await 작업기다림(tok, 꼭(await 부르기(tok, 'POST', `${기본}/global/firewalls`, 방화벽몸통()), '문 만들기'));
  } else { 꼭(fw, '문 조회'); console.log(`② 문(${방화벽이름})이 있다`); }

  console.log(열쇠준비() ? `③ 전용 SSH 열쇠를 만들었다(${열쇠})` : '③ 전용 SSH 열쇠가 있다');

  const 있던 = await 서버(tok);
  if (있던 && ['TERMINATED', 'STOPPED'].includes(있던.status)) {
    console.log(`④ 서버가 있다 — 꺼져 있어(${있던.status}) 켠다`);
    if (!(await 시작(tok))) return { ok: false, ip: null, hostPinned: false, healthy: false, reason: '꺼진 서버를 켜지 못했다' };
  } else if (있던) console.log('④ 서버가 있다');
  else {
    console.log(`④ 서버를 만든다: ${서버이름} (${머신} · ${존} · ${디스크GB}GB ${디스크종류} · 서비스 계정 없음)`);
    const r = await 부르기(tok, 'POST', `${기본}/zones/${존}/instances`, VM몸통짓기({ 공개키: fs.readFileSync(`${열쇠}.pub`, 'utf8') }));
    if (r.코드 === 409) console.log('   같은 이름의 서버가 이미 있다(다른 실행이 만드는 중일 수 있다)');
    else await 작업기다림(tok, 꼭(r, '서버 만들기'), 300);
  }

  console.log('⑤ 열쇠 지문을 기다린다…');
  let 고정 = false;
  for (let i = 0; i < 지문시도 && !고정; i++) { const s = await 서버(tok); if (s?.status === 'RUNNING') 고정 = await 키고정(tok, s); if (!고정) await 잠깐(5000); }
  console.log(고정 ? '   지문 고정' : '   아직 열쇠가 올라오지 않았다(다음 접속이 고정한다)');

  console.log('⑥ 헬스를 기다린다(첫 부팅은 Docker · Node 설치로 몇 분 걸린다)…');
  const s = await 서버(tok);
  const a = 주소(s);
  let h = null;
  for (let i = 0; i < 헬스시도 && a; i++) { h = await 헬스확인(a); if (h.ok) break; await 잠깐(10000); }
  console.log(h?.ok ? `   헬스 정상: http://${a}:${헬스포트}/api/health` : '   헬스가 아직 응답하지 않는다 — 잠시 뒤 --헬스로 다시 본다');
  const healthy = !!h?.ok;
  const reason = !a ? '서버 주소를 얻지 못했다' : !고정 ? 'SSH 열쇠 지문을 고정하지 못했다' : !healthy ? '헬스가 응답하지 않는다' : null;
  return { ok: !!a && 고정 && healthy, ip: a, hostPinned: 고정, healthy, reason };
}

async function main(argv, 주입 = {}) {
  const { 토큰: 토큰얻기 = 토큰, 세우기: 세우기실행 = 세우기, 상태보기: 상태보기실행 = 상태보기, 상태출력: 상태출력실행 = 상태출력 } = 주입;
  const 인자 = 인자파싱(argv);
  const tok = await 토큰얻기();
  if (인자.명령 === '상태') {
    const v = await 상태보기(tok);
    if (인자.json) console.log(JSON.stringify(v, null, 1)); else 상태출력(v);
    return 0;
  }
  if (인자.명령 === '세우기') {
    const res = await 세우기실행(tok);
    상태출력실행(await 상태보기실행(tok));
    if (res?.ok) return 0;
    console.error(`🔴 세우기를 마치지 못했다: ${res?.reason || '알 수 없음'}`);
    return 1;
  }
  if (['켜기', '끄기', '지우기'].includes(인자.명령)) {
    const s = await 서버(tok);
    if (!s) { console.log('서버가 없다'); return 0; }
    const r = 인자.명령 === '지우기' ? await 부르기(tok, 'DELETE', 인스턴스) : await 부르기(tok, 'POST', `${인스턴스}/${인자.명령 === '켜기' ? 'start' : 'stop'}`, {});
    await 작업기다림(tok, 꼭(r, 인자.명령), 300);
    if (인자.명령 === '켜기') await 주소얻기(tok, { 켜기: false });
    if (인자.명령 === '지우기') console.log(`서버를 지웠다(문 ${방화벽이름}과 전용 열쇠는 남긴다). 지문 고정 파일은 새 서버가 새로 고정한다.`);
    else 상태출력(await 상태보기(tok));
    return 0;
  }
  if (인자.명령 === '헬스') {
    const s = await 서버(tok);
    const a = 주소(s);
    if (!a || s.status !== 'RUNNING') { console.error('서버가 켜져 있지 않다'); return 2; }
    const h = await 헬스확인(a);
    console.log(JSON.stringify({ 주소: `http://${a}:${헬스포트}/api/health`, ...h }));
    return h.ok ? 0 : 1;
  }
  if (인자.명령 === '상시유지') {
    const 값 = 상시유지초계산(인자.값, { 강제: 인자.강제 });
    const a = await 주소얻기(tok, { 켜기: true });
    if (!a) { console.error('서버를 켜지 못했다'); return 2; }
    const 명령 = 상시유지명령(값.초);
    const r = ssh실행(a, 명령, { timeout: 30000 });
    if (r.status !== 0) { console.error(`실패: ${(r.stderr || '').trim().slice(0, 200)}`); return 1; }
    const [u, now] = r.stdout.trim().split('\n').map(Number);
    if (!Number.isFinite(u) || !Number.isFinite(now) || (값.초 !== null && u !== 값.초)) { console.error(`실패: 기한 파일을 확인하지 못했다(${r.stdout.trim().slice(0, 100)})`); return 1; }
    console.log(`상시 유지 기한: ${u > 0 ? new Date(u * 1000).toISOString() : '끔'} — ${u > now ? '지금 상시 가동' : `${쉬면끄기분}분 미접속 시 절전`}${값.초 === null ? '' : ` (${값.뜻}로 바꿈)`}`);
    return 0;
  }
  if (인자.명령 === '명령') {
    const a = await 주소얻기(tok, { 켜기: true });
    if (!a) { console.error('서버를 켜지 못했다'); return 2; }
    return ssh실행(a, 인자.값, { inherit: true }).status ?? 1;
  }
  return 2;
}

/** 직접 띄웠는가(링크 · 정션을 거쳐 띄워도 realpath로 비교한다). */
function 직접실행인가(argv1 = process.argv[1], 이파일 = __filename) {
  if (!argv1) return false;
  try { return fs.realpathSync(argv1) === fs.realpathSync(이파일); } catch { return path.resolve(argv1) === 이파일; }
}

if (require.main === module || 직접실행인가()) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(`\n🔴 ${e.message}\n`); process.exitCode = 1; });
}

module.exports = {
  세우기, main, 상시유지명령,
  __부르기: 부르기, __서버: 서버, __잠깐: 잠깐, __시작: 시작, __열쇠준비: 열쇠준비, __작업기다림: 작업기다림,
  인자파싱, 운영격리검증, 작업주소정규화, 직접실행인가, 상시유지초계산, VM몸통짓기, 방화벽몸통, ssh인자, 헬스확인, 키고정,
  프로젝트, 결제, 존, 서버이름, 머신, 디스크GB, 디스크종류, 사용자, 태그, 방화벽이름, 헬스포트, 쉬면끄기분,
  상시유지기본, 상시유지기본초, 상시유지파일, 열쇠, 주소장, 금지프로젝트, 금지서버, 금지주소, 시작스크립트, 헬스서버글,
};

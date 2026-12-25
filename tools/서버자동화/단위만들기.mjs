#!/usr/bin/env node
// 목록.json에서 예비 노드 systemd 단위(synk-ops-*.service · .timer)를 만든다(PC 전용, 서버에 올리지 않는다).
//   node tools/서버자동화/단위만들기.mjs [--쓰기]  systemd/를 다시 쓴다(LF). 목록.json에 없는 synk-ops-* 파일은 지운다
//   node tools/서버자동화/단위만들기.mjs --검사    쓰지 않고 지금 파일과 다르거나 목록에 없는 synk-ops-* 파일이 남아 있으면 끝 코드 1
// 시각은 UTC로 적는다(자동화 노드 synk-auto-1은 UTC). 사람이 읽는 KST는 주석에 둔다. 단위를 손으로 고치지 말고 목록.json을 고친다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'systemd');
const ARGON = 'synk-argon-ultra';
const AGY홈들 = ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet'];
const NODE = '/opt/synk-ops/bin/node';
const RUN = '/opt/synk-ops/app/tools/서버자동화/bin/실행.mjs';
const R = '/srv/synk-ops';

// 작업마다 쓰기를 여는 자리(그 밖은 읽기 전용). state/는 모두 연다.
// synk-argon-ultra(contest-elig · opensource-collect · site-visits-ai)에는 repo와 exports를 열지 않는다(GPT GB5 · GA1) — 리포는 읽기만, 내보내기는 synk-ops 작업이 베낀다.
export const 쓰기자리 = {
  'account-metrics': ['repo', 'home-metrics'],
  analytics: ['repo', 'data/reaction-report', 'data/site-visits', 'exports/reaction-report', 'exports/site-visits', 'exports/site-visits-ai'],
  'post-perf': ['repo', 'data/post-perf', 'exports/post-perf', 'exports/sns-health'],
  'channel-followers': ['repo', 'data/channel-followers', 'exports/channel-followers', 'exports/sns-health'],
  'media-gc': ['repo', 'data/media-gc', 'exports/media-gc'],
  'path-diff': ['repo', 'exports/path'],
  'path-expiry': ['repo'],
  'contest-alert': ['contest', 'exports/contest', 'contest-share'],
  'contest-elig': ['contest'],
  'contest-map': ['contest', 'exports/contest', 'contest-share'],
  'contest-map-upload': [],
  'opensource-collect': ['data/opensource'],
  'opensource-upload': ['data/opensource', 'exports/opensource'],
  'demand-scan': ['repo', 'data/demand-scan', 'exports/demand-scan'],
  'tool-trends': ['repo', 'data/demand-scan', 'exports/demand-scan'],
  // AI 계정 사용자라 자기 칸에만 쓴다. 장부 합치기와 원문 내보내기는 analytics(synk-ops)가 한다.
  'site-visits-ai': ['data/site-visits-ai'],
  health: [],
};

const 비밀환경 = 'OPENAI_API_KEY CODEX_API_KEY XAI_API_KEY GROK_API_KEY GEMINI_API_KEY GOOGLE_API_KEY GOOGLE_APPLICATION_CREDENTIALS ANTHROPIC_API_KEY SYNK_ALLOW_PAID_API';

export function 서비스글(u, title) {
  const argon = u.user === ARGON;
  const producer = { 'post-perf': 'ops', 'contest-elig': 'argon' }[u.id];
  const box = producer && `/srv/synk-auto/data/ledger-spool-${producer}`;
  const args = [u.job, ...(u.mode ? ['--모드', u.mode] : [])].join(' ');
  const rw = [`${R}/state`, ...쓰기자리[u.id].map((x) => `${R}/${x}`)];
  const lines = [
    `# ${title}${u.mode ? ` — 모드 ${u.mode}` : ''}. KST ${u.kst}. 목록.json에서 만든 단위다(tools/서버자동화/단위만들기.mjs).`,
    `# /etc/synk-ops/off(끔) · off.install(설치 중)이 있으면 돌지 않는다.${argon ? ' AI 계정(agy) 사용자로 돌고 /etc/synk-ops/secrets는 보이지 않는다(받는 자격은 아래 LoadCredential뿐). 리포는 읽기만 한다.' : ''}`,
    '[Unit]',
    `Description=SYNK ops ${u.id}`,
    'Wants=network-online.target',
    'After=network-online.target',
    'ConditionPathExists=!/etc/synk-ops/off',
    'ConditionPathExists=!/etc/synk-ops/off.install',
    `ConditionFileIsExecutable=${NODE}`,
    '',
    '[Service]',
    'Type=oneshot',
    `User=${u.user}`,
    box ? 'SupplementaryGroups=synk-ops-shared synk-auto-spool' : 'SupplementaryGroups=synk-ops-shared',
    ...(box ? [`Environment=SYNK_TIER4_SPOOL_DIR=${box}`] : []),
    `WorkingDirectory=${R}`,
    'Environment=TZ=Asia/Seoul',
    'Environment=LANG=C.UTF-8',
    `Environment=SYNK_OPS_ROOT=${R}`,
    'Environment=SYNK_OPS_ETC=/etc/synk-ops',
    'Environment=PATH=/opt/synk-ops/bin:/usr/local/bin:/usr/bin:/bin',
    `UnsetEnvironment=${비밀환경}`,
    ...u.credentials.map((c) => `LoadCredential=${c}:/etc/synk-ops/secrets/${c}`),
    // 다른 사용자(other)는 아무것도 읽지 못한다. synk-ops는 그룹 쓰기도 닫아(0027) 리포 · 내보내기 파일을 synk-argon-ultra가 고치지 못하게 하고,
    // synk-argon-ultra는 함께 쓰는 contest · data/opensource에 그룹 쓰기가 필요해 0007이다(GPT GA1 · GB5).
    argon ? 'UMask=0007' : 'UMask=0027',
    `ExecStart=${NODE} ${RUN} ${args}`,
    `TimeoutStartSec=${u.timeoutMin}min`,
    'TimeoutStopSec=60s',
    ...(u.memoryMax ? [`MemoryMax=${u.memoryMax}`] : []),
    'KillMode=control-group',
    'Restart=no',
    'Slice=synk-ops.slice',
    'Nice=10',
    'NoNewPrivileges=yes',
    'PrivateTmp=yes',
    'PrivateDevices=yes',
    'ProtectSystem=strict',
    argon ? 'ProtectHome=no' : 'ProtectHome=yes',
    'ProtectKernelTunables=yes',
    'ProtectKernelModules=yes',
    'ProtectKernelLogs=yes',
    'ProtectControlGroups=yes',
    'ProtectClock=yes',
    'ProtectHostname=yes',
    'RestrictSUIDSGID=yes',
    'RestrictRealtime=yes',
    'LockPersonality=yes',
    'CapabilityBoundingSet=',
    `ReadWritePaths=${rw.join(' ')}`,
    ...(box ? [`ReadWritePaths=-${box}`,
      `InaccessiblePaths=-/srv/synk-auto/data/ledger-spool-agent -/srv/synk-auto/data/ledger-spool-${argon ? 'ops' : 'argon'} -/srv/synk-auto/data/ledger-spool-mail -/srv/synk-auto/data/ledger-spool-collect`] : []),
    // agy 계정 홈들(12-11 다중 계정 순환 — lib/작업.mjs 기본AGY홈목록)은 agy가 쓰는 .gemini만 연다(홈 전체를 열지 않는다). `-`라 아직 없는 홈은 systemd가 건너뛴다.
    argon ? `ReadWritePaths=-/home/${ARGON} ${AGY홈들.map((n) => `-/var/lib/synk-argon-${n}/.gemini`).join(' ')}` : 'ReadWritePaths=-/var/lib/synk-ops',
    // 수집 서버 내보내기(공모 보고서)는 읽기만 한다. 수집 서버의 비밀값과 다른 칸은 보이지 않게 막는다.
    'InaccessiblePaths=-/etc/synk-collect -/srv/synk-collect/raw -/srv/synk-collect/cards -/srv/synk-collect/cases -/srv/synk-collect/outbox -/srv/synk-collect/inbox -/srv/synk-collect/judge',
    // off · off.install은 읽어야 하므로 /etc/synk-ops 자체가 아니라 비밀 칸만 막는다(GPT GA2).
    ...(argon ? ['InaccessiblePaths=-/etc/synk-ops/secrets'] : []),
    '',
  ];
  return lines.join('\n');
}

export function 타이머글(u, title) {
  return [
    `# ${title}${u.mode ? ` — 모드 ${u.mode}` : ''}: KST ${u.kst} = UTC ${u.calendarUtc.map((x) => x.replace('*-*-* ', '')).join(' · ')}`,
    '[Unit]',
    `Description=SYNK ops ${u.id} timer`,
    '',
    '[Timer]',
    ...u.calendarUtc.map((x) => `OnCalendar=${x} UTC`),
    'AccuracySec=1min',
    'Persistent=true',
    `Unit=${u.unit}.service`,
    '',
    '[Install]',
    'WantedBy=timers.target',
    '',
  ].join('\n');
}

export const 슬라이스글 = [
  '# SYNK 서버 운영 자동화(tools/서버자동화) 전체 상한. 수집 서버(synk-collect.slice)와 따로 둔다.',
  '[Unit]',
  'Description=SYNK ops automation',
  '',
  '[Slice]',
  'MemoryHigh=2G',
  'MemoryMax=3G',
  'TasksMax=512',
  '',
].join('\n');

export function 단위들() {
  const 목록 = JSON.parse(fs.readFileSync(path.join(HERE, '목록.json'), 'utf8'));
  const files = { 'synk-ops.slice': 슬라이스글 };
  for (const u of 목록.units) {
    const title = 목록.jobs[u.job].title;
    files[`${u.unit}.service`] = 서비스글(u, title);
    if (u.paused !== true) files[`${u.unit}.timer`] = 타이머글(u, title); // 일시정지는 .service만 남긴다(설치가 옛 타이머를 끄고 지운다)
  }
  return files;
}

/** systemd/ 안에서 목록에 없는 synk-ops 단위 파일(잉여). */
export function 잉여단위(files, dir = OUT) {
  let names = [];
  // 폴더가 없을 때(ENOENT)만 잉여 없음이다. 권한 오류 등은 던진다 — 잉여 단위를 못 보고 「같음」으로 통과하지 않게(GPT GB14).
  try { names = fs.readdirSync(dir); } catch (e) { if (e && e.code === 'ENOENT') return []; throw e; }
  return names.filter((n) => /^synk-ops[-.].*\.(service|timer|slice)$/.test(n) && !Object.hasOwn(files, n)).sort();
}

if (process.argv[1] && path.basename(process.argv[1]) === path.basename(fileURLToPath(import.meta.url))) {
  const files = 단위들();
  if (process.argv.includes('--검사')) {
    const bad = Object.entries(files).filter(([n, t]) => { try { return fs.readFileSync(path.join(OUT, n), 'utf8') !== t; } catch { return true; } }).map(([n]) => n);
    const extra = 잉여단위(files);
    if (bad.length) console.error(`목록.json과 다른 단위: ${bad.join(', ')}`);
    if (extra.length) console.error(`목록.json에 없는 단위가 남아 있다(--쓰기로 지운다): ${extra.join(', ')}`);
    if (bad.length || extra.length) process.exitCode = 1; else console.log(`단위 ${Object.keys(files).length}개 같음`);
  } else {
    fs.mkdirSync(OUT, { recursive: true });
    for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(OUT, n), t);
    const extra = 잉여단위(files);
    for (const n of extra) fs.rmSync(path.join(OUT, n), { force: true });
    console.log(`단위 ${Object.keys(files).length}개 씀: ${OUT}${extra.length ? ` · 잉여 ${extra.length}개 지움(${extra.join(', ')})` : ''}`);
  }
}

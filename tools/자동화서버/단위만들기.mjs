#!/usr/bin/env node
// 목록.json에서 systemd 단위(synk-auto.slice · 서비스 17 · 타이머 · 경로)를 만든다. PC에서만 쓴다.
// paused: true인 단위(12-06 앱 · 서버 중복 정리)는 .service만 남기고 .timer · .path를 만들지 않는다 — 서버준비.sh의 remove_stale_units가
// 서버에 남은 그 타이머를 끄고 지운다. 손으로 돌릴 때만 `실행.mjs <id> --강제`로 돈다(lib/작업.mjs 실행()).
// 파일은 늘 LF로 쓴다(설치.mjs가 tools/자동화서버/ 안의 CRLF를 막는다).
//   node tools/자동화서버/단위만들기.mjs [--쓰기]  systemd/를 다시 쓰고, 목록에 없는 synk-auto 단위는 지운다
//   node tools/자동화서버/단위만들기.mjs --검사    지금 파일과 다르거나 남는 파일이 있으면 끝 코드 1
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'systemd');
const NODE = '/opt/synk-auto/bin/node';
const RUN = '/opt/synk-auto/app/tools/자동화서버/bin/실행.mjs';
const R = '/srv/synk-auto';
export const AGENT = 'synk-auto-agent', MAIL = 'synk-auto-mail', BASE = 'synk-auto';

// 단위마다 쓰기를 여는 자리. state/는 모두 연다(메일 상태만 메일 사용자 것이다). 공용 리포는 synk-auto만 쓴다.
export const 쓰기자리 = {
  'tip-sync': ['repo', 'data/tip-cache', 'data/tip-sync-state'],
  'tip-judge': ['work', 'data/ledger-spool-agent', 'data/tip-cache', 'data/tip-sync-state', 'exports/patches'],
  'design-ref': ['repo', 'data/design', 'exports/design'],
  // data/rsi-snapshots는 날짜 스냅샷만 담아 synk-auto(origin-autonomy)가 공유 그룹으로 읽는 순수 POSIX 칸이다(ACL 없음)
  'rsi-health': ['work', 'data/rsi', 'data/rsi-snapshots', 'exports/rsi', 'exports/patches'],
  'seoul-day': ['work', 'exports/patches'],
  'origin-plan': ['work', 'exports/patches'],
  'origin-chief': ['work', 'exports/patches'],
  'origin-build': ['work', 'exports/patches'],
  'path-refresh': ['work', 'data/path-refresh', 'exports/patches'],
  'mail-sweep': ['exports/mail-sweep', 'data/ledger-spool-mail'],
  'nightly-qa': ['repo', 'exports/qa', 'exports/telemetry'],
  // SNS 댓글 자동 소통은 state/sns-comment-auto(state/는 늘 열려 있다), 리포(c.sync()), 익명 이름 후보 내보내기(exports/name-queue)를 쓴다(GC12)
  'sns-comment-auto': ['repo', 'exports/name-queue'],
  // 무비용 Node 단위 3종(트랙 5, 12-12). 자율 엔진 · 기술 흡수는 c.sync()가 공용 리포를 맞추므로 repo를 연다. 고객 원문 자리는 없다.
  'origin-autonomy': ['repo', 'data/autonomy', 'exports/autonomy'],
  'frontier-radar': ['repo', 'data/frontier', 'exports/frontier'],
  // 드레인은 자격을 들고 앱 묶음 도구만 돌린다 — 공용 리포를 맞추지도 쓰지도 않는다(GA2)
  'ledger-drain': ['data/ledger-spool', 'data/ledger-spool-agent', 'data/ledger-spool-mail'],
  'sovereign-refresh': ['sovereign'],
  health: ['exports/telemetry'],
};

// 무비용 단위 셋(트랙 5)이 서로 막는 data 칸(GA1)
export const 서로막기 = {
  'origin-autonomy': ['frontier', 'ledger-spool'],
  'frontier-radar': ['autonomy', 'ledger-spool'],
  'ledger-drain': ['autonomy', 'frontier'],
};

const 비밀환경 = 'OPENAI_API_KEY CODEX_API_KEY XAI_API_KEY GROK_API_KEY GEMINI_API_KEY GOOGLE_API_KEY GOOGLE_APPLICATION_CREDENTIALS ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL CLAUDE_CODE_OAUTH_TOKEN SYNK_ALLOW_PAID_API';

export function 서비스글(u) {
  const spool = ['tip-judge', 'mail-sweep', 'ledger-drain'].includes(u.id);
  const refresh = u.id === 'sovereign-refresh';
  const all = [`${R}/state`, ...쓰기자리[u.id].map((x) => `${R}/${x}`)];
  // 메일 스풀 칸은 서버준비.sh의 tmpfiles가 만든다. 단위를 먼저 실어도 없는 칸 때문에 226/NAMESPACE로 멈추지 않게 '-' 선택 쓰기로 연다.
  const optional = all.filter(dir => dir === `${R}/data/ledger-spool-mail`);
  const rw = all.filter(dir => !optional.includes(dir));
  const blocked = ['agent', 'mail'].map(name => `${R}/data/ledger-spool-${name}`).filter(dir => !all.includes(dir));
  return [
    `# ${u.title}. KST ${u.kst}. 목록.json에서 만든 단위다(tools/자동화서버/단위만들기.mjs).`,
    '[Unit]',
    `Description=SYNK auto ${u.id}`,
    'Wants=network-online.target',
    'After=network-online.target',
    'ConditionPathExists=!/etc/synk-auto/off',
    'ConditionPathExists=!/etc/synk-auto/off.install',
    `ConditionFileIsExecutable=${NODE}`,
    '',
    '[Service]',
    'Type=oneshot',
    `User=${u.user}`,
    `Group=${u.user}`,
    spool ? 'SupplementaryGroups=synk-auto-shared synk-auto-spool' : 'SupplementaryGroups=synk-auto-shared',
    ...(u.id === 'mail-sweep' ? [`Environment=SYNK_TIER4_SPOOL_DIR=${R}/data/ledger-spool-mail`] : []),
    ...(refresh ? ['Environment=SYNK_CORTEX_NATIVE=require'] : []),
    `WorkingDirectory=${R}`,
    'Environment=TZ=Asia/Seoul',
    'Environment=LANG=C.UTF-8',
    `Environment=SYNK_AUTO_ROOT=${R}`,
    'Environment=SYNK_AUTO_ETC=/etc/synk-auto',
    'Environment=PATH=/opt/synk-auto/bin:/opt/synk-auto/venv/bin:/usr/local/bin:/usr/bin:/bin',
    ...(['design-ref', 'nightly-qa'].includes(u.id) ? ['Environment=PLAYWRIGHT_BROWSERS_PATH=/opt/synk-auto/playwright', 'Environment=NODE_PATH=/opt/synk-auto/cli/node_modules'] : []),
    `UnsetEnvironment=${비밀환경}`,
    ...u.credentials.map((c) => `LoadCredential=${c}:/etc/synk-auto/secrets/${c}`),
    // 세 사용자가 state와 팁 캐시를 그룹으로 나눠 쓴다. 다른 사용자(other)는 아무것도 못 읽는다.
    'UMask=0007',
    `ExecStart=${refresh ? '/usr/bin/flock -w 30 /srv/synk-auto/sovereign ' : ''}${NODE} ${RUN} ${u.id}`,
    `ExecStopPost=-${NODE} ${RUN} ${u.id} --정리`,
    `TimeoutStartSec=${u.timeoutMin}min`,
    'TimeoutStopSec=60s',
    `MemoryMax=${u.memoryMax}`,
    'KillMode=control-group',
    'Restart=no',
    'Slice=synk-auto.slice',
    'Nice=10',
    'NoNewPrivileges=yes',
    'PrivateTmp=yes',
    'PrivateDevices=yes',
    'ProtectSystem=strict',
    'ProtectHome=yes',
    'ProtectProc=invisible',
    // 에이전트 단위는 Claude와 시험을 bwrap 안에서 돌린다. /proc 일부를 덮는 두 설정이 있으면 커널이 bwrap의 새 /proc을 막으므로 뺀다.
    // 이 사용자는 권한(capability)이 없어 커널 값을 어차피 바꾸지 못한다.
    ...(u.user === AGENT ? [] : ['ProtectKernelTunables=yes', 'ProtectKernelLogs=yes']),
    'ProtectKernelModules=yes',
    'ProtectControlGroups=yes',
    'ProtectClock=yes',
    'ProtectHostname=yes',
    'RestrictSUIDSGID=yes',
    'RestrictRealtime=yes',
    'LockPersonality=yes',
    'CapabilityBoundingSet=',
    `ReadWritePaths=${rw.join(' ')}`,
    ...(optional.length ? [`ReadWritePaths=-${optional.join(' -')}`] : []),
    `${u.id === 'ledger-drain' ? 'ReadWritePaths' : 'InaccessiblePaths'}=-${R}/data/ledger-spool-ops -${R}/data/ledger-spool-argon -${R}/data/ledger-spool-collect`,
    ...(refresh ? [] : [`ReadWritePaths=-/var/lib/${u.user}`]),
    ...(blocked.length ? [`InaccessiblePaths=-${blocked.join(' -')}`] : []),
    'InaccessiblePaths=-/etc/synk-auto/secrets',
    // GA2: Claude가 도는 사용자는 메일 요약과 메일 상태를 운영체제 수준에서 볼 수 없다.
    ...(u.user === AGENT ? [`InaccessiblePaths=${R}/exports/mail-sweep ${R}/state/mail`] : []),
    // GA1: 무비용 단위 셋은 서로의 data 칸을 읽지 못한다
    ...(서로막기[u.id] ? [`InaccessiblePaths=${서로막기[u.id].map((x) => `-${R}/data/${x}`).join(' ')}`] : []),
    '',
  ].join('\n');
}

export function 타이머글(u) {
  return [
    `# ${u.title}: KST ${u.kst}`,
    '[Unit]',
    `Description=SYNK auto ${u.id} timer`,
    '',
    '[Timer]',
    ...u.calendar.map((x) => `OnCalendar=${x}`),
    'AccuracySec=1min',
    `Persistent=${u.persistent === false ? 'false' : 'true'}`,
    `Unit=${u.unit}.service`,
    '',
    '[Install]',
    'WantedBy=timers.target',
    '',
  ].join('\n');
}

export function 경로글(u) {
  return [
    `# ${u.title}: 새 팁이 오면 바로 돈다(tip-sync가 이 파일에 시각을 쓴다).`,
    '[Unit]',
    `Description=SYNK auto ${u.id} path`,
    '',
    '[Path]',
    `PathChanged=${u.pathChanged}`,
    `Unit=${u.unit}.service`,
    '',
    '[Install]',
    'WantedBy=paths.target',
    '',
  ].join('\n');
}

export const 슬라이스글 = [
  '# SYNK 자동화 서버(tools/자동화서버) 전체 상한.',
  '[Unit]',
  'Description=SYNK automation node',
  '',
  '[Slice]',
  'MemoryMax=3.2G',
  'CPUQuota=160%',
  'TasksMax=1024',
  '',
].join('\n');

export function 단위들(목록 = JSON.parse(fs.readFileSync(path.join(HERE, '목록.json'), 'utf8'))) {
  const files = { 'synk-auto.slice': 슬라이스글 };
  for (const u of 목록.units) {
    files[`${u.unit}.service`] = 서비스글(u);
    if (u.paused === true) continue;
    files[`${u.unit}.timer`] = 타이머글(u);
    if (u.pathChanged) files[`${u.unit}.path`] = 경로글(u);
  }
  return files;
}

/** systemd/ 안에서 목록에 없는 synk-auto 단위(잉여). 폴더가 없을 때만 빈 목록이다. */
export function 잉여단위(files, dir = OUT) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { if (e && e.code === 'ENOENT') return []; throw e; }
  return names.filter((n) => /^synk-auto[-.].*\.(service|timer|slice|path)$|^synk-auto\.slice$/.test(n) && !Object.hasOwn(files, n)).sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = 단위들();
  if (process.argv.includes('--검사')) {
    const bad = Object.entries(files).filter(([n, t]) => { try { return fs.readFileSync(path.join(OUT, n), 'utf8') !== t.replace(/\r\n?/g, '\n'); } catch { return true; } }).map(([n]) => n);
    const extra = 잉여단위(files);
    if (bad.length) console.error(`목록.json과 다른 단위: ${bad.join(', ')}`);
    if (extra.length) console.error(`목록.json에 없는 단위가 남아 있다(--쓰기로 지운다): ${extra.join(', ')}`);
    if (bad.length || extra.length) process.exitCode = 1; else console.log(`단위 ${Object.keys(files).length}개 같음`);
  } else {
    fs.mkdirSync(OUT, { recursive: true });
    for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(OUT, n), t.replace(/\r\n?/g, '\n'));
    const extra = 잉여단위(files);
    for (const n of extra) fs.rmSync(path.join(OUT, n), { force: true });
    console.log(`단위 ${Object.keys(files).length}개 씀: ${OUT}${extra.length ? ` · 잉여 ${extra.length}개 지움(${extra.join(', ')})` : ''}`);
  }
}

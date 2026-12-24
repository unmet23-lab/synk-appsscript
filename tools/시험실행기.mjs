#!/usr/bin/env node
/**
 * 자동 시험(.github/workflows)을 돌리는 우리 실행기를 일꾼 서버의 도커 상자로 세운다.
 *
 *   node tools/시험실행기.mjs                  지금 상태(GitHub 등록 · 서버 상자)
 *   node tools/시험실행기.mjs 설치 [--실행]    상자를 짓고 서비스와 「시험 중이면 서버를 끄지 않는다」 표시를 깐다. 몇 번 돌려도 같다.
 *   node tools/시험실행기.mjs 등록 [--실행]    상자마다 한 시간짜리 등록 토큰을 받아 이 저장소의 실행기로 올린다.
 *   node tools/시험실행기.mjs 빼기 [--실행]    상자를 멈추고 GitHub 등록을 지운다.
 *
 * 등록은 저장소가 비공개일 때만 한다. 공개 저장소에서는 남이 보낸 변경이 우리 서버에서 돌 수 있다.
 * 상자 하나가 코어 넷을 쓴다(GitHub의 ubuntu-24.04와 같다). 상자에서는 서버의 다른 작업과 클라우드 정보 주소가 보이지 않는다.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { 코어수 } = require('./일꾼서버.js');
const 여기 = path.dirname(fileURLToPath(import.meta.url));
export const 저장소 = 'unmet23-lab/synk-appsscript';
// 서버 코어의 뒤쪽 절반을 넷씩 나눠 쓴다. 앞쪽 절반은 올리기 전 시험과 다른 작업 몫이다(16코어면 상자 둘, 32코어면 넷).
export const 상자들 = Object.freeze(Array.from({ length: 코어수 / 8 }, (_, i) => Object.freeze({ n: i + 1, 이름: `synk-ci-${i + 1}`, 코어: `${코어수 / 2 + i * 4}-${코어수 / 2 + i * 4 + 3}` })));
const 파일들 = ['Dockerfile', 'start.sh', 'clean.sh'];

/** systemd 서비스 하나. 상자는 죽으면 새로 뜨고, 등록 정보만 서버에 남는다. */
export const 서비스글 = `[Unit]
Description=SYNK CI runner %i (docs/_ops/자체러너_세우기.md)
Requires=docker.service
After=docker.service network-online.target
ConditionPathExists=/var/lib/synk-ci/%i/ready

[Service]
EnvironmentFile=/etc/synk-ci/%i.env
ExecStartPre=-/usr/bin/docker rm -f synk-ci-%i
ExecStartPre=/opt/synk-ci/deny-metadata.sh
ExecStart=/usr/bin/docker run --rm --init --name synk-ci-%i --hostname synk-ci-%i --cpuset-cpus \${CPUS} --cpu-shares 512 --memory 10g --memory-swap 10g --pids-limit 4096 --shm-size 2g --dns 8.8.8.8 --dns 1.1.1.1 --security-opt seccomp=unconfined -e SYNK_CI_REPO=https://github.com/${저장소} -e SYNK_CI_NAME=synk-ci-%i -v /var/lib/synk-ci/%i:/synk-ci/config synk-ci-runner:latest
ExecStop=/usr/bin/docker stop -t 30 synk-ci-%i
Restart=always
RestartSec=10
TimeoutStartSec=120

[Install]
WantedBy=multi-user.target
`;

/** 서버에서 root로 도는 설치 글. 파일 셋은 base64로 싣는다. */
export function 설치글({ 읽기 = (f) => fs.readFileSync(path.join(여기, '시험실행기', f), 'utf8') } = {}) {
  const 실기 = (자리, 글, 권한) => `base64 -d > ${자리} <<'B64'\n${Buffer.from(글.replace(/\r\n/g, '\n')).toString('base64').replace(/(.{100})/g, '$1\n')}\nB64\nchmod ${권한} ${자리}`;
  return `set -euo pipefail
install -d -m 755 /opt/synk-ci /opt/synk-ci/build /etc/synk-ci
install -d -m 711 /var/lib/synk-ci
${파일들.map((f) => 실기(`/opt/synk-ci/build/${f}`, 읽기(f), 644)).join('\n')}
${실기('/opt/synk-ci/deny-metadata.sh', `#!/bin/bash
# 상자가 클라우드 정보 주소(서버의 권한 표)를 읽지 못하게 막는다.
iptables -C DOCKER-USER -d 169.254.169.254 -j REJECT 2>/dev/null || iptables -I DOCKER-USER -d 169.254.169.254 -j REJECT
`, 755)}
${실기('/opt/synk-ci/busy.sh', `#!/bin/bash
# 시험이 도는 동안에는 일꾼 서버의 「마지막으로 일한 때」를 지금으로 적어, 쉬면 끄기가 시험 도중에 서버를 끄지 않게 한다.
pgrep -x Runner.Worker >/dev/null && date +%s > /opt/synk-worker/마지막일.txt || true
`, 755)}
${실기('/etc/systemd/system/synk-ci@.service', 서비스글, 644)}
${실기('/etc/systemd/system/synk-ci-busy.service', '[Unit]\nDescription=SYNK CI busy mark\n[Service]\nType=oneshot\nExecStart=/opt/synk-ci/busy.sh\n', 644)}
${실기('/etc/systemd/system/synk-ci-busy.timer', '[Unit]\nDescription=SYNK CI busy mark every minute\n[Timer]\nOnBootSec=1min\nOnUnitActiveSec=1min\n[Install]\nWantedBy=timers.target\n', 644)}
${상자들.map(({ n, 코어 }) => `install -d -o 1001 -g 1001 -m 700 /var/lib/synk-ci/${n}\nprintf 'CPUS=${코어}\\n' > /etc/synk-ci/${n}.env`).join('\n')}
docker build -q -t synk-ci-runner:latest /opt/synk-ci/build
systemctl daemon-reload
systemctl enable -q --now synk-ci-busy.timer
${상자들.map(({ n }) => `systemctl enable -q synk-ci@${n}`).join('\n')}
docker run --rm --entrypoint bash synk-ci-runner:latest -c 'git --version; cargo --version; google-chrome --version; ffmpeg -version | head -1; python3 --version; ./actions-runner/config.sh --version'
echo 설치끝
`;
}

/** 토큰을 표준 입력으로 받아 상자 하나를 등록한다. 토큰은 명령줄에 싣지 않는다. */
export const 등록글 = (n) => `set -euo pipefail
IFS= read -r token
umask 077
printf '%s' "$token" > /var/lib/synk-ci/${n}/token
chown 1001:1001 /var/lib/synk-ci/${n}/token
touch /var/lib/synk-ci/${n}/ready
systemctl restart synk-ci@${n}
for i in $(seq 1 45); do [ -s /var/lib/synk-ci/${n}/.runner ] && [ ! -e /var/lib/synk-ci/${n}/token ] && { echo 등록됨; exit 0; }; sleep 2; done
rm -f /var/lib/synk-ci/${n}/token; journalctl -u synk-ci@${n} -n 20 --no-pager >&2; exit 1
`;

const gh = (args) => {
  const r = spawnSync('gh', args, { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  if (r.status !== 0) throw Error(`gh 실패: ${String(r.stderr || r.error?.message || '').slice(-300)}`);
  return String(r.stdout).trim();
};

async function 서버로(명령, 입력, timeout = 900_000) {
  const { 주소얻기상세, ssh인자, 못씀글 } = require('./일꾼서버.js');
  const 상세 = await 주소얻기상세({ 켜기: true });
  if (!상세.주소) throw Error(못씀글(상세));
  const r = spawnSync('ssh', [...ssh인자(상세.주소), 명령], { input: 입력, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) throw Error(`서버 명령 실패(${r.status ?? r.error?.message}): ${String(r.stderr || r.stdout || '').slice(-800)}`);
  return String(r.stdout).trim();
}

/** 공개 저장소에는 등록하지 않는다. */
export function 등록해도되나({ private: 비공개 }) {
  if (비공개 !== true) throw Error('저장소가 공개라 등록하지 않는다. 비공개로 바꾼 뒤 등록한다.');
}

async function main(argv) {
  const [일 = '보기'] = argv, 실행 = argv.includes('--실행');
  if (일 === '보기') {
    const 목록 = JSON.parse(gh(['api', `repos/${저장소}/actions/runners`]));
    console.log(목록.runners.length ? 목록.runners.map((r) => `${r.name} ${r.status}${r.busy ? ' 시험 중' : ''}`).join('\n') : 'GitHub에 등록된 실행기가 없다');
    console.log(await 서버로("docker ps --filter name=synk-ci- --format '{{.Names}} {{.Status}}'", '', 60_000) || '서버에 떠 있는 상자가 없다');
    return 0;
  }
  if (!['설치', '등록', '빼기'].includes(일)) { console.error('쓰는 법은 파일 머리를 본다'); return 2; }
  if (!실행) { console.log(`${일}: 상자 ${상자들.length}개(${상자들.map((b) => b.이름).join(', ')}). 실제로 하려면 --실행을 붙인다.`); return 0; }
  if (일 === '설치') { console.log(await 서버로('sudo -n bash -s', 설치글(), 1_500_000)); return 0; }
  if (일 === '등록') {
    등록해도되나(JSON.parse(gh(['api', `repos/${저장소}`])));
    for (const { n, 이름 } of 상자들) {
      const 토큰 = JSON.parse(gh(['api', '-X', 'POST', `repos/${저장소}/actions/runners/registration-token`])).token;
      console.log(이름, await 서버로(`sudo -n bash -c "$(printf %s ${Buffer.from(등록글(n)).toString('base64')} | base64 -d)"`, 토큰 + '\n', 180_000));
    }
    return 0;
  }
  console.log(await 서버로('sudo -n bash -s', 상자들.map(({ n }) => `systemctl disable --now synk-ci@${n} 2>/dev/null || true\nrm -rf /var/lib/synk-ci/${n}`).join('\n') + '\necho 멈춤\n', 180_000));
  const 이름들 = new Set(상자들.map((b) => b.이름));
  for (const r of JSON.parse(gh(['api', `repos/${저장소}/actions/runners`])).runners) if (이름들.has(r.name)) { gh(['api', '-X', 'DELETE', `repos/${저장소}/actions/runners/${r.id}`]); console.log(r.name, '등록 지움'); }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 1; });

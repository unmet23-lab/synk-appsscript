#!/usr/bin/env node
/**
 * 서버가 비공개 작업 저장소를 읽게 한다 — 서버마다 읽기만 되는 GitHub 열쇠(deploy key) 하나를 단다.
 *
 *   node tools/저장소읽기열쇠.mjs                        서버마다 달린 열쇠와 실제로 읽히는지
 *   node tools/저장소읽기열쇠.mjs 달기 <일꾼|자동화> [--실행]   서버 안에서 열쇠를 만들고 공개 짝만 GitHub에 읽기 전용으로 올린다. 몇 번 돌려도 같다.
 *   node tools/저장소읽기열쇠.mjs 떼기 <일꾼|자동화> [--실행]   GitHub 열쇠와 서버 설정을 지운다.
 *
 * 비밀 짝은 서버 밖으로 나오지 않는다. 서버의 도구는 예전처럼 https 주소를 쓰고, git이 그 주소 하나만 열쇠 길로 바꿔 읽는다.
 * 저장소가 공개인 동안에도 똑같이 읽히므로, 비공개로 바꾸기 전에 달아 두고 확인한다.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
export const 저장소 = 'unmet23-lab/synk-appsscript';
export const 자리 = '/etc/synk-repo-key';
export const https주소 = `https://github.com/${저장소}.git`, ssh주소 = `git@github.com:${저장소}.git`;
/** 열쇠를 읽을 사용자. 그 밖의 사용자(Claude가 도는 사용자 등)는 읽지 못한다. */
export const 서버들 = Object.freeze({
  일꾼: Object.freeze({ 이름: 'synk-worker-1', 사용자: Object.freeze(['runner']) }),
  자동화: Object.freeze({ 이름: 'synk-auto-1', 사용자: Object.freeze(['synk-auto', 'synk-ops']) }),
});
export const 열쇠이름 = (s) => `${s.이름} 읽기`;
const 공개열쇠꼴 = /^ssh-ed25519 [A-Za-z0-9+/=]{50,140}( [\w.@-]+)?$/;
export const ssh명령 = `ssh -F /dev/null -i ${자리}/id_ed25519 -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${자리}/known_hosts`;

/** 서버에서 root로 돈다: 열쇠가 없으면 만들고, 사용자마다 git 설정 두 줄을 넣고, 공개 짝을 찍는다. */
export function 달기글(s, 호스트열쇠) {
  if (!호스트열쇠.length || 호스트열쇠.some((k) => !/^(ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa) [A-Za-z0-9+/=]+$/.test(k))) throw Error('GitHub 호스트 열쇠를 읽지 못했다');
  return `set -euo pipefail
users="${s.사용자.join(' ')}"
for u in $users; do id -u "$u" >/dev/null; done
getent group synk-repo-read >/dev/null || groupadd --system synk-repo-read
for u in $users; do usermod -aG synk-repo-read "$u"; done
install -d -o root -g synk-repo-read -m 750 ${자리}
[ -s ${자리}/id_ed25519 ] || ssh-keygen -q -t ed25519 -N '' -C '${s.이름}' -f ${자리}/id_ed25519
chown root:synk-repo-read ${자리}/id_ed25519 ${자리}/id_ed25519.pub
chmod 640 ${자리}/id_ed25519
chmod 644 ${자리}/id_ed25519.pub
cat > ${자리}/known_hosts <<'K'
${호스트열쇠.map((k) => `github.com ${k}`).join('\n')}
K
chmod 644 ${자리}/known_hosts
for u in root $users; do
  h=$(getent passwd "$u" | cut -d: -f6)
  [ -d "$h" ] || { echo "집 폴더가 없다: $u" >&2; exit 1; }
  run() { if [ "$u" = root ]; then env HOME="$h" "$@"; else runuser -u "$u" -- env HOME="$h" "$@"; fi; }
  run git config --global --replace-all 'url.${ssh주소}.insteadOf' '${https주소}'
  run git config --global --replace-all core.sshCommand '${ssh명령}'
done
cat ${자리}/id_ed25519.pub
`;
}

/** 사용자마다 https 주소로 실제 읽어 본다. 열쇠 길로 바뀌었는지도 함께 본다. */
export function 확인글(s) {
  return `set -u
bad=0
for u in ${s.사용자.join(' ')}; do
  h=$(getent passwd "$u" | cut -d: -f6)
  to=$(runuser -u "$u" -- env HOME="$h" git ls-remote --get-url ${https주소} 2>/dev/null)
  head=$(runuser -u "$u" -- env HOME="$h" GIT_TERMINAL_PROMPT=0 timeout 40 git ls-remote ${https주소} refs/heads/master 2>/dev/null | cut -c1-12)
  if [ "$to" = '${ssh주소}' ] && [ -n "$head" ]; then echo "$u 읽힘 $head"; else echo "$u 못 읽음(길 $to)"; bad=1; fi
done
exit $bad
`;
}

export function 떼기글(s) {
  return `set -u
for u in root ${s.사용자.join(' ')}; do
  h=$(getent passwd "$u" | cut -d: -f6)
  run() { if [ "$u" = root ]; then env HOME="$h" "$@"; else runuser -u "$u" -- env HOME="$h" "$@"; fi; }
  run git config --global --unset-all 'url.${ssh주소}.insteadOf' || true
  run git config --global --unset-all core.sshCommand || true
done
rm -rf ${자리}
echo 지움
`;
}

const gh = (args, input) => {
  const r = spawnSync('gh', args, { encoding: 'utf8', windowsHide: true, timeout: 60_000, ...(input ? { input } : {}) });
  if (r.status !== 0) throw Error(`gh 실패: ${String(r.stderr || r.error?.message || '').slice(-300)}`);
  return String(r.stdout).trim();
};

async function 접속(어느) {
  if (어느 === '일꾼') {
    const { 주소얻기상세, ssh인자, 못씀글 } = require('./일꾼서버.js');
    const 상세 = await 주소얻기상세({ 켜기: true });
    if (!상세.주소) throw Error(못씀글(상세));
    return ssh인자(상세.주소);
  }
  const { currentAddress, sshArgs } = await import('./자동화서버/노드.mjs');
  const a = await currentAddress();
  return sshArgs(typeof a === 'string' ? a : a.address);
}

async function 서버로(어느, 글, { 실패허용 = false } = {}) {
  const r = spawnSync('ssh', [...await 접속(어느), 'sudo -n bash -s'], { input: 글, encoding: 'utf8', windowsHide: true, timeout: 180_000 });
  if (r.status !== 0 && !실패허용) throw Error(`서버 명령 실패(${r.status ?? r.error?.message}): ${String(r.stderr || r.stdout || '').slice(-600)}`);
  return String(r.stdout || '').trim();
}

const 달린것 = () => JSON.parse(gh(['api', `repos/${저장소}/keys`]));

async function main(argv) {
  const [일 = '보기', 어느] = argv, 실행 = argv.includes('--실행');
  if (일 === '보기') {
    for (const k of 달린것()) console.log(`GitHub 열쇠: ${k.title}${k.read_only ? '(읽기만)' : '(쓰기도 됨!)'}`);
    for (const [이름, s] of Object.entries(서버들)) console.log(`${이름}: ${(await 서버로(이름, 확인글(s), { 실패허용: true })).replace(/\n/g, ', ')}`);
    return 0;
  }
  const s = 서버들[어느];
  if (!['달기', '떼기'].includes(일) || !s) { console.error('쓰는 법은 파일 머리를 본다'); return 2; }
  if (!실행) { console.log(`${일}: ${s.이름}의 ${s.사용자.join(', ')}. 실제로 하려면 --실행을 붙인다.`); return 0; }
  const 제것 = () => 달린것().filter((k) => k.title === 열쇠이름(s));
  if (일 === '떼기') {
    for (const k of 제것()) gh(['api', '-X', 'DELETE', `repos/${저장소}/keys/${k.id}`]);
    console.log(await 서버로(어느, 떼기글(s)));
    return 0;
  }
  const 공개짝 = (await 서버로(어느, 달기글(s, JSON.parse(gh(['api', 'meta'])).ssh_keys))).split('\n').at(-1).trim();
  if (!공개열쇠꼴.test(공개짝)) throw Error('서버가 공개 열쇠를 돌려주지 않았다');
  const 몸 = 공개짝.split(' ').slice(0, 2).join(' ');
  for (const k of 제것()) if (k.key.split(' ').slice(0, 2).join(' ') !== 몸) gh(['api', '-X', 'DELETE', `repos/${저장소}/keys/${k.id}`]);
  if (!제것().length) gh(['api', '-X', 'POST', `repos/${저장소}/keys`, '--input', '-'], JSON.stringify({ title: 열쇠이름(s), key: 몸, read_only: true }));
  console.log(await 서버로(어느, 확인글(s)));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 1; });

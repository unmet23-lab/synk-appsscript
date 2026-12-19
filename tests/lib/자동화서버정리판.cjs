'use strict';
/* 서버준비.sh가 서버에 까는 디스크 자동 정리 스크립트(12-10)의 시험 판이다. PC 판(tests/lib/자동화서버PC판.cjs)에 가짜 docker와 systemctl을 둔
 * 정리판을 더한다. tests/자동화서버_디스크정리_*.test.js 일곱 파일과 _서버준비_깃(정리의 git gc)이 쓴다.
 * 정리 한 번이 Git Bash에서 프로세스를 수백 개 띄운다. 12-19에 몹시 바쁜 이 PC(CPU 100%, node 90~130개)에서는 시험 하나가 길게는 10분 걸렸다.
 * 그래서 시험을 성격대로 일곱 파일로 나눠 한 파일이 올리기의 시험 시간 한도를 혼자 넘지 않게 했다. 새 시험은 같은 것을 보는 파일에 넣되, 그 파일이
 * 혼자 1분 남짓(덜 바쁠 때)을 넘기면 새 파일로 나눈다.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 판 = require('./자동화서버PC판.cjs');
const { gitBash, tmp, write, 길, 읽, 준비글 } = 판;

const 정리글 = () => /<<'SYNK_DISK_GC'\n([\s\S]*?)^SYNK_DISK_GC$/m.exec(준비글())[1];
// Windows Git Bash의 ln -sfn이 진짜 심볼릭 링크를 만들게 한다(기존 MSYS의 다른 토큰은 두고 winsymlinks만 바꾼다) — 셸에 $env:MSYS를 따로 두지 않아도 고리 시험이 돈다
const 고리셸환경 = () => {
  if (process.platform !== 'win32') return process.env;
  const 토큰 = String(process.env.MSYS || '').split(/\s+/).filter((x) => x && !/^winsymlinks(?::|$)/.test(x));
  return { ...process.env, MSYS: [...토큰, 'winsymlinks:nativestrict'].join(' ') };
};
/** 정리 스크립트를 임시 폴더로 옮겨 가짜 docker · systemctl로 돌린다(루트 자리는 모두 임시 폴더로 바꾼다). */
function 정리판(t) {
  const d = tmp(t, 'disk-gc');
  // Git Bash의 readlink -f가 내는 꼴(/tmp/… · /c/…)로 맞춘다
  const R = process.platform === 'win32' ? spawnSync(gitBash(), ['-c', 'cygpath -u "$1"', 'sh', d], { encoding: 'utf8' }).stdout.trim() : d;
  const bin = path.join(d, 'bin'), 기록 = path.join(d, 'calls.log');
  const 가짜 = (n, 글) => { const f = write(path.join(bin, n), `#!/bin/bash\n${글}\n`); fs.chmodSync(f, 0o755); };
  for (const x of ['run', 'root', 'etc/synk-auto', 'opt/synk/releases', 'opt/synk/ha-maintenance/light', 'srv/synk-auto/state', 'srv/synk-auto/work', 'c']) fs.mkdirSync(path.join(d, x), { recursive: true });
  fs.writeFileSync(기록, '');
  write(path.join(d, 'proc/self/mountinfo'), '22 1 8:1 / / rw - ext4 /dev/sda1 rw\n');
  // on-log가 있으면 기록 한 줄마다 부른다(정리하는 사이에 세상이 바뀌는 것을 흉내 낸다)
  가짜('logger', `echo "logger $*" >> '${R}/calls.log'\n[ ! -e '${R}/on-log' ] || . '${R}/on-log'`);
  for (const n of ['journalctl', 'apt-get']) 가짜(n, `echo "${n} $*" >> '${R}/calls.log'`);
  // 8 = 설치 잠금 묻기 · 9 = 정리 자신의 잠금
  가짜('flock', `case "$*" in *8) [ ! -e '${R}/install-locked' ] ;; *) [ ! -e '${R}/gc-locked' ] ;; esac`);
  가짜('systemctl', `[ ! -e '${R}/systemctl-fail' ] || exit 1\ncase "$*" in *synk-auto-*) cat '${R}/auto-units' 2>/dev/null ;; *) cat '${R}/units' 2>/dev/null ;; esac\nexit 0`);
  가짜('runuser', 'while [ "$1" != -- ]; do shift; done\nshift\nexec "$@"');
  // 컨테이너 하나 = c/<id>.info 한 줄 + c/<id>.args + c/<id>.mounts(「종류 쓰기 목적지 원본」 줄들)
  가짜('docker', `[ ! -e '${R}/docker-fail' ] || exit 1
cd '${R}/c' || exit 1
case "$1" in
  ps) for f in *.info; do [ -e "$f" ] && echo "\${f%.info}"; done; exit 0 ;;
  inspect) fmt=$5; shift 5; for id in "$@"; do case "$fmt" in *Config.Image*) cat "$id.info" ;; *Config.Cmd*) cat "$id.args" ;; *Destination*) cat "$id.mounts" ;; *) cut -d' ' -f4- "$id.mounts" ;; esac || exit 1; done ;;
  rm) echo "docker $*" >> '${R}/calls.log'; id=\${@: -1}; rm -f "$id.info" "$id.args" "$id.mounts" ;;
  *) echo "docker $*" >> '${R}/calls.log'; exit 1 ;;
esac`);
  const 글 = (바꿈 = (s) => s) => 바꿈(정리글()).replace(/^export PATH=.*$/m, `export PATH='${R}/bin':/usr/bin:/bin:"$PATH"`).replace(/(?<![\w'/])\/(opt\/synk|srv\/synk-auto|run\/|root\/|etc\/synk-auto|proc\/self|var\/lib\/synk-auto)/g, `${R}/$1`);
  const 전 = (시간) => (typeof 시간 === 'string' ? 시간 : 시간 === null ? '0001-01-01T00:00:00Z' : new Date(Date.now() - 시간 * 3600e3).toISOString());
  return {
    d, R, 글,
    폴더: (rel, 일전) => { const p = path.join(d, rel); write(path.join(p, 'sub', 'f.txt'), 'x'); const w = new Date(Date.now() - 일전 * 86400e3); fs.utimesSync(p, w, w); },
    /** 기본값은 하루 넘게 멈춘 고아 시험 컨테이너. mounts: [목적지, 원본, 종류 = bind, 쓰기 = false]. 원본이 「!」로 시작하면 있는 그대로 쓴다. */
    컨테이너: (id, { image = 'synk-company-pulse:abc', running = false, created = 48, started = 48, finished = running ? null : 47, network = 'none', ports = 0, publish = false, args = ['node', '--test', 'a.test.js'], mounts = [], status = running ? 'running' : started === null ? 'created' : 'exited' }) => {
      write(path.join(d, 'c', `${id}.info`), `${image}|${running}|${전(created)}|${전(started)}|${전(finished)}|${network}|${ports}|${publish}|${status}\n`);
      write(path.join(d, 'c', `${id}.args`), `${args.join('\n')}\n\n`);
      write(path.join(d, 'c', `${id}.mounts`), `${mounts.map(([dst, src, type = 'bind', rw = false]) => `${type} ${rw} ${dst} ${src.startsWith('!') ? src.slice(1) : R + src}`).join('\n')}\n\n`);
    },
    둠: (rel, v = '') => write(path.join(d, rel), v),
    치움: (rel) => fs.rmSync(path.join(d, rel), { recursive: true }),
    남은: (rel) => fs.readdirSync(path.join(d, rel)).sort(),
    부른: () => 읽(기록),
    // r3 GA10: -f 없이만 지운다(돌기 시작한 컨테이너는 docker가 거절한다)
    지운컨테이너: () => { assert.doesNotMatch(읽(기록), /^docker rm -f/m); return (읽(기록).match(/^docker rm .*$/gm) || []).map((x) => x.slice('docker rm '.length)).sort(); },
    돌림: (바꿈) => { const f = write(path.join(d, 'gc.sh'), 글(바꿈)); const r = spawnSync(gitBash(), [길(f)], { encoding: 'utf8', env: 고리셸환경() }); assert.equal(r.status, 0, r.stderr); return r; },
  };
}
const 릴리스 = 'opt/synk/releases', 작업방 = 'opt/synk/ha-maintenance/light';
const 시험물림 = (n) => [['/candidate', `/opt/synk/releases/${n}`], ['/parent', '/opt/synk/releases/r0']];
/** 디스크 정리 상태 원장(root 전용, 시험에서는 임시 폴더 아래) */
const 원장자리 = (w) => path.join(w.d, 'var/lib/synk-auto-gc/staged.tsv');
const 원장줄 = (w) => (fs.existsSync(원장자리(w)) ? 읽(원장자리(w)).split('\n').filter(Boolean).map((l) => l.split('\t')) : []);

module.exports = { ...판, 정리글, 고리셸환경, 정리판, 릴리스, 작업방, 시험물림, 원장자리, 원장줄 };

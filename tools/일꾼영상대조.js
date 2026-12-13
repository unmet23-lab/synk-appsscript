#!/usr/bin/env node
'use strict';

// 비교만 한다. 정상 제작·렌더 경로와 원본을 건드리지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 규격확인, 지문계산, 판정 } = require('./lib/영상동등계산.cjs');
function 도구(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 1800000 });
  if (r.error || r.status !== 0 || r.stderr.trim()) throw new Error(cmd + ' 검사 미완료');
  return r.stdout;
}
function 상태(file) {
  const s = fs.lstatSync(file, { bigint: true });
  if (!s.isFile() || !s.size) throw new Error('빈 파일 또는 일반 파일 아님');
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join('/');
}
function 지문(file) {
  const probe = JSON.parse(도구('ffprobe', ['-v','error','-protocol_whitelist','file','-f','mov','-show_streams','-show_format','-show_chapters','-of','json',file]));
  규격확인(probe);
  const rows = 도구('ffmpeg', ['-nostdin','-v','error','-xerror','-threads','2','-protocol_whitelist','file','-f','mov','-i',file,
    '-map','0:v:0','-map','0:a:0?','-c:v','rawvideo','-threads:v','1','-fps_mode','passthrough','-enc_time_base:v','demux',
    '-c:a','pcm_f64le','-f','framehash','-hash','sha256','-']);
  return 지문계산(probe,rows);
}
function 대조(a,b) {
  const files = [a,b].map(p => path.resolve(p));
  const before = files.map(상태);
  if (before[0] === before[1]) throw new Error('서로 다른 두 파일을 지정하세요');
  const [ref, candidate] = files.map(지문);
  if (files.some((p,i) => 상태(p) !== before[i])) throw new Error('대조 중 파일 변경');
  return 판정(ref,candidate);
}
if (require.main === module) {
  try {
    if (process.argv.length !== 4) throw new Error('사용법 node tools/일꾼영상대조.js 기준.mp4 후보.mp4');
    const result = 대조(...process.argv.slice(2));
    console.log(JSON.stringify(result));
    process.exitCode = result.일치 ? 0 : 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
module.exports = { 대조 };

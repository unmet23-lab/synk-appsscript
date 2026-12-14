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
function 묶음대조(기준, 후보) {
  if (!Array.isArray(후보) || !후보.length) throw new Error('후보 파일을 지정하세요');
  const files = [기준,...후보].map(p => path.resolve(p));
  const before = files.map(상태);
  // 같은 경로나 하드링크를 독립적인 여러 번의 결과로 집계하지 않는다.
  const ids = before.map(s => s.split('/',2).join('/'));
  if (new Set(ids).size !== files.length) throw new Error('서로 다른 파일을 지정하세요');
  // 기준은 이 호출 동안에만 보관한다. 각 후보는 매번 끝까지 다시 디코딩한다.
  const ref = 지문(files[0]);
  const 결과 = files.slice(1).map(p => 판정(ref,지문(p)));
  if (files.some((p,i) => 상태(p) !== before[i])) throw new Error('대조 중 파일 변경');
  return {일치:결과.every(r=>r.일치), 후보:결과};
}
function 대조(a,b) {
  return 묶음대조(a,[b]).후보[0];
}
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const 여러개 = args[0] === '--묶음';
    if (여러개) args.shift();
    if (args.length < 2 || (!여러개 && args.length !== 2))
      throw new Error('사용법 node tools/일꾼영상대조.js [--묶음] 기준.mp4 후보.mp4 [후보2.mp4 ...]');
    const result = 여러개 ? 묶음대조(args[0],args.slice(1)) : 대조(...args);
    console.log(JSON.stringify(result));
    process.exitCode = result.일치 ? 0 : 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
module.exports = { 대조, 묶음대조 };

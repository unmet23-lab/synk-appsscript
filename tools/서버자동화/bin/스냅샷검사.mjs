#!/usr/bin/env node
// 받은 게시 성과 스냅샷 파일 하나를 검사한다(스냅샷받기.sh가 부른다). 파일 내용은 어디에도 찍지 않는다.
// 끝 코드: 0 맞음(표준 출력에 `OK checkedAtMs=<epoch ms> channels=… …`) · 3 꼴이 틀림(까닭 코드를 표준 오류에) · 5 일반 파일이 아님(SNAPSHOT_NOT_FILE)
// · 그 밖은 실행 오류. 받는 쪽은 3만 「꼴 틀림(바꿔도 됨)」으로 보고, 다른 코드(5 · 126 · 127 등)는 실패로 가른다(GPT GA4 · 3차 GA5).
// checkedAt이 지금보다 10분 넘게 미래면 SNAPSHOT_FUTURE(3)다 — 판정 작업과 같은 기준(3차 GA4). 시험은 SYNK_OPS_NOW(epoch ms)로 지금을 준다.
import fs from 'node:fs';
import { 스냅샷글검사 } from '../lib/스냅샷.mjs';

const 미래허용ms = 10 * 60_000;
const file = process.argv[2];
const now = Number(process.env.SYNK_OPS_NOW) || Date.now();
let buf;
let fd;
try {
  // 링크를 따라가지 않고, 디렉터리 같은 일반 파일 밖의 것은 꼴 오류(3)가 아니라 따로 가른다(3차 GA5).
  let st = null;
  try { st = fs.lstatSync(file); } catch { process.stderr.write('SNAPSHOT_UNREADABLE\n'); process.exit(3); }
  if (!st.isFile()) { process.stderr.write('SNAPSHOT_NOT_FILE\n'); process.exit(5); }
  fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  if (!fs.fstatSync(fd).isFile()) { process.stderr.write('SNAPSHOT_NOT_FILE\n'); process.exit(5); }
  buf = fs.readFileSync(fd);
} catch { process.stderr.write('SNAPSHOT_UNREADABLE\n'); process.exit(3); } finally { if (fd !== undefined) fs.closeSync(fd); }
const r = 스냅샷글검사(buf);
if (!r.ok) { process.stderr.write(`${r.code}\n`); process.exit(3); }
const ms = Date.parse(r.value.checkedAt);
if (ms - now > 미래허용ms) { process.stderr.write('SNAPSHOT_FUTURE\n'); process.exit(3); }
process.stdout.write(`OK checkedAtMs=${ms} channels=${r.value.channels.length} entries=${r.value.entries.length} posts=${r.value.posts.length} snapshots=${r.value.snapshots.length}\n`);

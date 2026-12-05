// ShiftOps.gs 안의 강의 자료 칸을 data.mjs에서 만들어 넣는다(Apps Script는 data.mjs를 import하지 못한다).
// 손으로 고치지 않고 `node tools/shift-ops/cli.mjs gas --write`로만 바꾼다. 시험이 어긋남을 잡는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_LECTURES, nameOf, studentsOnly } from './catalog.mjs';

export const GAS_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'gas', 'ShiftOps.gs');
const BEGIN = '// <SHIFT_LECTURES:BEGIN> data.mjs에서 만든 칸입니다. 손으로 고치지 마세요.';
const END = '// <SHIFT_LECTURES:END>';

export function gasLectureBlock() {
  const pack = Object.fromEntries(ALL_LECTURES.map((l) => [l.id, {
    name: nameOf(l),
    capacity: l.capacity,
    scalable: !!l.scalable,
    studentsOnly: studentsOnly(l),
    hostPrepare: l.hostPrepare,
    attendeePrepare: l.attendeePrepare,
    boundaries: l.boundaries,
    demoBoundaries: l.demo ? l.demo.boundaries : null,
  }]));
  return `${BEGIN}\nvar SHIFT_LECTURES = ${JSON.stringify(pack, null, 2)};\n${END}`;
}

export function syncGas({ write = false, file = GAS_PATH } = {}) {
  const raw = fs.readFileSync(file, 'utf8');
  // 표시 사이(블록 안쪽)만 바꾼다. 블록 밖의 바이트는 줄 끝(LF/CRLF가 섞여 있어도)까지 한 글자도 건드리지 않는다.
  const i = raw.indexOf(BEGIN);
  const j = i < 0 ? -1 : raw.indexOf(END, i + BEGIN.length);
  if (i < 0 || j < 0) throw new Error('ShiftOps.gs에서 강의 자료 칸 표시를 찾지 못했습니다.');
  const block = raw.slice(i, j + END.length);
  // 블록의 줄 끝은 블록 안에서 정한다(Windows에서 받은 사본은 CRLF일 수 있다). 비교는 LF로 맞춰서 한다.
  const blockEol = block.includes('\r\n') ? '\r\n' : '\n';
  const want = gasLectureBlock();
  const inSync = block.replace(/\r\n/g, '\n') === want;
  if (write && !inSync) {
    const next = raw.slice(0, i) + (blockEol === '\r\n' ? want.replace(/\n/g, '\r\n') : want) + raw.slice(j + END.length);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, next, 'utf8');
    fs.renameSync(tmp, file);
  }
  return { inSync, written: write && !inSync, eol: blockEol };
}

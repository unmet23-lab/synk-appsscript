import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { withStorageLock } from '../../lib/원장스풀러.js';
import { folders, segment, shareSegmentsAt, 링크없는폴더, 보통파일들, 링크오류 } from '../../lib/원장스풀공유.mjs';

export { shareSegmentsAt };

function childDir(base, name) {
  if (!name || name === '.' || name === '..' || path.basename(name) !== name) throw new 링크오류(name);
  return path.join(base, name);
}

export function shareSegments(data, boxName = 'ledger-spool-agent') {
  return shareSegmentsAt(childDir(data, boxName), data);
}

// 보류·격리 처분 때 드레인 도구도 폴더 chmod를 한다. 소유자가 다르면
// 드레인 전용 칸으로 먼저 인수한다. 중단 후에도 이 칸을 매번 다시 살핀다.
export function takeSegments(data, box, primary, inboxName = 'agent-inbox') {
  const inbox = childDir(primary, inboxName);
  링크없는폴더(data, inbox);
  if (링크없는폴더(data, box) === 'missing') return inbox;
  const owner = fs.lstatSync(box, { throwIfNoEntry: false });
  if (!owner || !process.getuid || owner.uid === process.getuid() || (owner.mode & 0o077) !== 0o070) return inbox;
  try {
    withStorageLock(box, () => moveSegments(data, box, inbox, owner), 0);
  } catch (e) {
    if (e.code !== 'SPOOL_BUSY') throw e;
  }
  return inbox;
}

// NTFS 등의 파일 ID는 Number의 정수 정밀도를 넘을 수 있다.
const fileStat = { bigint: true, throwIfNoEntry: false };
function sharedFile(st, owner) {
  return st?.isFile() && st.nlink === 1n && st.uid === BigInt(owner.uid) && st.gid === BigInt(owner.gid) &&
    (st.mode & 0o777n) === 0o660n;
}

function sameFile(current, st) {
  return current?.isFile() && current.dev === st.dev && current.ino === st.ino;
}

function copyAndSync(fd, out) {
  const buffer = Buffer.allocUnsafe(64 * 1024);
  let size;
  while ((size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
    fs.writeFileSync(out, buffer.subarray(0, size));
  }
  fs.fsyncSync(out);
}

// systemd의 개별 쓰기 경로가 서로 다른 마운트이면 인수함 안에서만 rename한다.
function copyAcrossMounts(file, target, st, owner) {
  if (!sameFile(fs.lstatSync(file, fileStat), st)) return;
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ELOOP') return;
    throw e;
  }
  try {
    const opened = fs.fstatSync(fd, { bigint: true });
    if (!sameFile(opened, st) || !sharedFile(opened, owner)) return;
    const tmp = path.join(path.dirname(target), '.take-' + randomUUID() + '.tmp');
    const out = fs.openSync(tmp, 'wx', 0o600);
    let placed = false;
    try {
      try { copyAndSync(fd, out); }
      finally { fs.closeSync(out); }
      // 생산자 잠금을 쥔 동안에도 복사 중 같은 이름이 들어왔는지 다시 확인한다.
      if (fs.lstatSync(target, { throwIfNoEntry: false })) return;
      try { fs.renameSync(tmp, target); }
      catch (e) {
        if (e.code === 'EEXIST') return;
        throw e;
      }
      placed = true;
    } finally {
      if (!placed) fs.rmSync(tmp, { force: true });
    }
    if (sameFile(fs.lstatSync(file, fileStat), st)) fs.unlinkSync(file);
  } finally { fs.closeSync(fd); }
}

function moveSegments(data, box, inbox, owner) {
  for (const folder of folders) {
    const src = path.join(box, folder);
    if (링크없는폴더(data, src) === 'missing') continue;
    const dst = path.join(inbox, folder);
    for (const name of 보통파일들(src, segment)) {
      const file = path.join(src, name);
      const st = fs.lstatSync(file, fileStat);
      if (!sharedFile(st, owner)) continue;
      if (링크없는폴더(data, dst) === 'missing') fs.mkdirSync(dst, { recursive: true, mode: 0o700 });
      const target = path.join(dst, name);
      if (fs.lstatSync(target, { throwIfNoEntry: false })) continue;
      try { fs.renameSync(file, target); }
      catch (err) {
        if (err?.code !== 'EXDEV') throw err;
        copyAcrossMounts(file, target, st, owner);
        continue;
      }
      // 생산자 쪽 경로가 검사와 이동 사이에 바뀌어도 인수한 파일만 다시 검증한다.
      let fd, valid = false;
      try {
        fd = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        const moved = fs.fstatSync(fd, { bigint: true });
        valid = sameFile(moved, st) && moved.nlink === 1n;
      } catch { /* 열 수 없는 항목도 드레인에서 제외한다. */ }
      finally { if (fd !== undefined) fs.closeSync(fd); }
      if (!valid) {
        // 링크는 떼고 디렉터리 등 삭제할 수 없는 항목은 드레인 이름 밖으로 격리한다.
        try { fs.unlinkSync(target); }
        catch (e) {
          if (e.code !== 'ENOENT') fs.renameSync(target, path.join(dst, '.invalid-' + randomUUID()));
        }
      }
    }
  }
}

export function pendingFiles(dir) {
  let count = 0;
  for (const folder of folders) {
    const sub = path.join(dir, folder);
    if (링크없는폴더(dir, sub) === 'ok' && folder !== 'quarantine') {
      count += 보통파일들(sub, segment).filter(name =>
        fs.lstatSync(path.join(sub, name), { throwIfNoEntry: false })?.nlink === 1).length;
    }
  }
  return count;
}

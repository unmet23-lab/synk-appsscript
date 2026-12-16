import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { 링크없는폴더, 보통파일들, 링크오류 } from './shared.mjs';
import { withStorageLock } from '../../lib/원장스풀러.js';

const folders = ['', 'deferred', 'quarantine'];
const segment = name => /^seg-.*\.jsonl$/.test(name);

// 포집이 끝난 뒤 생산자 소유인 단일 일반 파일만 전용 그룹에 넘긴다. SIGKILL 뒤에는 ExecStopPost가 잇는다.
export function shareSegments(data) {
  if (process.platform !== 'linux') return;
  const box = path.join(data, 'ledger-spool-agent');
  if (링크없는폴더(data, box) === 'missing') return;
  const { gid } = fs.statSync(box);
  for (const folder of folders) {
    const dir = path.join(box, folder);
    if (링크없는폴더(data, dir) === 'missing') continue;
    const dh = fs.openSync(dir, fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
    try {
      const st = fs.fstatSync(dh);
      if (st.uid !== process.getuid() || st.gid !== gid) throw new 링크오류(folder);
      for (const name of 보통파일들(dir, segment)) {
        let fd;
        try {
          fd = fs.openSync(path.join(dir, name), fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
          const file = fs.fstatSync(fd);
          if (!file.isFile() || file.nlink !== 1 || file.uid !== st.uid) continue;
          if (file.gid !== gid) fs.fchownSync(fd, file.uid, gid);
          fs.fchmodSync(fd, 0o660);
        } catch (e) { if (e.code !== 'ENOENT') throw e; }
        finally { if (fd !== undefined) fs.closeSync(fd); }
      }
      if ((st.mode & 0o7777) !== 0o2770) {
        try { fs.fchmodSync(dh, 0o2770); }
        catch (e) {
          // RestrictSUIDSGID가 setgid 재설정을 막는 커널에서도 그룹 인수는 계속한다.
          // 위에서 파일마다 전용 gid를 명시하며 다음 tmpfiles 실행이 2770을 복원한다.
          if (e.code !== 'EPERM') throw e;
          fs.fchmodSync(dh, 0o770);
        }
      }
    } finally { fs.closeSync(dh); }
  }
}

// 보류·격리 처분 때 드레인 도구도 폴더 chmod를 한다. 소유자가 다르면 같은 볼륨의
// 드레인 전용 칸으로 먼저 인수한다. 중단 후에도 이 칸을 매번 다시 살핀다.
export function takeSegments(data, box, primary) {
  const inbox = path.join(primary, 'agent-inbox');
  const owner = fs.lstatSync(box, { throwIfNoEntry: false });
  if (!owner || !process.getuid || owner.uid === process.getuid() || (owner.mode & 0o077) !== 0o070) return inbox;
  try {
    withStorageLock(box, () => moveSegments(data, box, inbox, owner), 0);
  } catch (e) {
    if (e.code !== 'SPOOL_BUSY') throw e;
  }
  return inbox;
}

function moveSegments(data, box, inbox, owner) {
  for (const folder of folders) {
    const src = path.join(box, folder);
    if (링크없는폴더(data, src) === 'missing') continue;
    const dst = path.join(inbox, folder);
    for (const name of 보통파일들(src, segment)) {
      const file = path.join(src, name);
      const st = fs.lstatSync(file);
      if (st.nlink !== 1 || !st.isFile() || st.uid !== owner.uid || st.gid !== owner.gid ||
          (st.mode & 0o777) !== 0o660) continue;
      if (링크없는폴더(data, dst) === 'missing') fs.mkdirSync(dst, { recursive: true, mode: 0o700 });
      const target = path.join(dst, name);
      if (fs.lstatSync(target, { throwIfNoEntry: false })) continue;
      fs.renameSync(file, target);
      // 생산자 쪽 경로가 검사와 이동 사이에 바뀌어도 인수한 파일만 다시 검증한다.
      let fd, valid = false;
      try {
        fd = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        const moved = fs.fstatSync(fd);
        valid = moved.isFile() && moved.nlink === 1 && moved.dev === st.dev && moved.ino === st.ino;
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
    if (링크없는폴더(dir, sub) === 'ok' && folder !== 'quarantine') count += 보통파일들(sub, segment).length;
  }
  return count;
}

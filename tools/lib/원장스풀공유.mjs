// 두 자동화 앱에 함께 싣는 생산자 쪽 코드다. 드레인 도구와 자격에는 의존하지 않는다.
import fs from 'node:fs';
import path from 'node:path';

export class 링크오류 extends Error { constructor(where) { super(`심볼릭 링크를 따라가지 않는다: ${where}`); this.code = 'SYMLINK_REJECTED'; } }

/**
 * 뿌리(뿌리 자체는 systemd가 만든 자리) 아래 dir까지 이어지는 폴더들이 심볼릭 링크가 아닌지 본다(GA1).
 * → 'ok' | 'missing'. 링크이거나 폴더가 아니면 링크오류를 던진다. 다른 I/O 오류는 그대로 던진다.
 */
export function 링크없는폴더(뿌리, dir) {
  const rel = path.relative(뿌리, dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new 링크오류(dir);
  let cur = 뿌리;
  for (const part of ['', ...rel.split(path.sep).filter(Boolean)]) {
    cur = part ? path.join(cur, part) : cur;
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return 'missing'; throw e; }
    if (st.isSymbolicLink() || !st.isDirectory()) throw new 링크오류(path.relative(뿌리, cur) || '.');
  }
  return 'ok';
}

/** 보통 파일만(심볼릭 링크 · 폴더 제외) 이름순으로 고른다. 폴더가 없으면 빈 목록, 폴더 자체가 링크면 빈 목록이다(GA1). */
export function 보통파일들(dir, 맞나) {
  try { const st = fs.lstatSync(dir); if (st.isSymbolicLink() || !st.isDirectory()) return []; } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return []; throw e; }
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return []; throw e; }
  return names.filter((n) => 맞나(n) && !n.startsWith('.')).sort().filter((n) => { try { return fs.lstatSync(path.join(dir, n)).isFile(); } catch { return false; } });
}

export const folders = Object.freeze(['', 'deferred', 'quarantine']);
export const segment = name => /^seg-.*\.jsonl$/.test(name);

// 포집이 끝난 뒤 생산자 소유인 단일 일반 파일만 전용 그룹에 넘긴다.
export function shareSegmentsAt(boxDir, rootDir = path.dirname(boxDir)) {
  if (process.platform !== 'linux') return;
  const box = path.resolve(boxDir);
  const data = path.resolve(rootDir);
  if (box === path.parse(box).root) throw new 링크오류(box);
  if (링크없는폴더(data, box) === 'missing') return;
  const { gid } = fs.statSync(box);
  for (const folder of folders) {
    const dir = path.join(box, folder);
    if (링크없는폴더(data, dir) === 'missing') continue;
    const dh = fs.openSync(dir, fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
    try {
      const st = fs.fstatSync(dh);
      if (st.uid !== process.getuid() || st.gid !== gid) throw new 링크오류(folder);
      // 열린 디렉터리에 고정해 검사 중 하위 폴더 이름이 바뀌어도 다른 칸으로 넘어가지 않는다.
      const opened = `/proc/self/fd/${dh}/.`;
      for (const name of 보통파일들(opened, segment)) {
        let fd;
        try {
          fd = fs.openSync(path.join(opened, name), fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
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

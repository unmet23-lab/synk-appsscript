// 여러 창이 블렌더를 한꺼번에 돌리지 않게 줄을 세운다: node experiences/synk-games/bake.mjs <스크립트.py> -- <인자…>
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const BLENDER = 'D:/SYNK_tools/blender-5.3.1-windows-x64/blender.exe';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** 자리를 잡으면 놓는 함수를, 남이 쓰고 있으면 그 사람의 번호를 돌려준다. 주인이 죽은 자리는 치우고 다시 잡는다. */
export function take(file, pid = process.pid, living = alive) {
  for (let i = 0; i < 3; i++) {
    try { const f = openSync(file, 'wx'); writeSync(f, String(pid)); closeSync(f); return () => { try { if (readFileSync(file, 'utf8') === String(pid)) unlinkSync(file); } catch { /* 이미 없다 */ } }; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
    let owner = 0; try { owner = Number(readFileSync(file, 'utf8')); } catch { continue; }
    if (owner && living(owner)) return owner;
    if (!owner) { try { if (Date.now() - statSync(file).mtimeMs < 5000) return -1; } catch { continue; } } // 막 잡아 번호를 적는 중
    try { unlinkSync(file); } catch { /* 다른 창이 먼저 치웠다 */ }
  }
  return -1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [script, ...rest] = process.argv.slice(2);
  if (!script) { console.log('쓰는 법: node experiences/synk-games/bake.mjs <스크립트.py> -- <인자…>'); process.exit(2); }
  const dir = join(homedir(), '.synk'); mkdirSync(dir, { recursive: true }); const file = join(dir, 'blender-bake.lock');
  let free, told = false; while (typeof (free = take(file)) !== 'function') { if (!told) { console.log(`다른 창이 굽고 있다(번호 ${free}). 차례를 기다린다`); told = true; } await new Promise((r) => setTimeout(r, 2000)); }
  const child = spawn(BLENDER, ['-b', '--factory-startup', '-P', script, ...(rest[0] === '--' ? rest : ['--', ...rest])], { stdio: 'inherit' });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill());
  child.on('error', (e) => { free(); console.error(e.message); process.exit(1); });
  child.on('exit', (code) => { free(); process.exit(code ?? 1); });
}

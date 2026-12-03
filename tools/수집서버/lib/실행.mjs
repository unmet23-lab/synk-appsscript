// 바깥 실행 파일(codex · grok · gws)을 셸 없이 한 번 부른다. 시간 한도를 넘기면 나무째 끈다.
import { spawn } from 'node:child_process';

/** 시험에서 가짜 실행 파일을 .mjs · .js로 둘 수 있게 node로 감싼다(서버의 진짜 실행 파일에는 해당하지 않는다). */
export function 명령꼴(bin, args) {
  return /\.(?:c|m)?js$/i.test(bin) ? [process.execPath, [bin, ...args]] : [bin, args];
}

/**
 * → Promise<{ code, signal, out, err, 끊김, 오류 }>. out · err는 끝에서부터 한도만큼만 남긴다.
 * env는 부르는 쪽이 처음부터 만든다(이 프로세스의 환경을 넘기지 않는다).
 */
export function 실행(bin, args, { env, cwd, 입력 = null, 시간ms = 60e3, 출력한도 = 8 * 1024 * 1024, 오류한도 = 64 * 1024 } = {}) {
  return new Promise((resolve) => {
    const [command, argv] = 명령꼴(bin, args);
    const 묶음 = process.platform !== 'win32';
    let out = '', err = '', 끊김 = false, 끝 = false, child;
    const 마침 = (값) => { if (!끝) { 끝 = true; clearTimeout(시계); clearTimeout(마저); resolve({ out, err, 끊김, ...값 }); } };
    let 마저 = null;
    const 끄기 = (sig) => {
      try { if (묶음) process.kill(-child.pid, sig); else child.kill(sig); } catch { try { child.kill(sig); } catch { /* 이미 끝남 */ } }
    };
    try {
      child = spawn(command, argv, { env, cwd, detached: 묶음, windowsHide: true, stdio: [입력 == null ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, signal: null, out, err, 끊김, 오류: e.code || String(e) });
      return;
    }
    const 시계 = setTimeout(() => { 끊김 = true; 끄기('SIGTERM'); 마저 = setTimeout(() => 끄기('SIGKILL'), 5000); }, 시간ms);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; if (out.length > 출력한도) out = out.slice(-출력한도); });
    child.stderr.on('data', (d) => { err += d; if (err.length > 오류한도) err = err.slice(-오류한도); });
    child.on('error', (e) => 마침({ code: -1, signal: null, 오류: e.code || String(e) }));
    child.on('close', (code, signal) => 마침({ code, signal, 오류: null }));
    if (입력 != null) { child.stdin.on('error', () => { /* 먼저 끝난 자식 */ }); child.stdin.end(입력); }
  });
}

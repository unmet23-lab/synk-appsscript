'use strict';
/**
 * ego차례 — 이 PC의 ego 브라우저를 동시에 두드리는 작업 수를 묶는다(설계 docs/설계_PC부하분산_3축_무중단_20261209.md 3-3-3, 축 3-C).
 *
 * 왜: 새벽 05시 무렵 카본조사 · 아르곤웹 · 미학맹검이 ego 하나를 한꺼번에 열어 ego 창이 응답없음이 되었다(12-09 04:53 실측).
 * 어떻게: %LOCALAPPDATA%\synk\ego-slots의 state.json 하나에 들어간 작업을 적고, 짧은 임계 구간만 OS 커널 잠금(OS잠금.js)으로 묶는다.
 *   입장마다 죽은 PID · 6시간 넘은 항목을 치운 뒤 active.length < cap일 때만 들어간다(평시 2, LoRA GPU 학습 중 1 — 두 파일 경합 없음, A7).
 * 실패: 대기 상한(기본 15분)을 넘기거나 잠금 · 파일 오류가 나도 던지지 않고 경고 한 줄 뒤 그대로 진행한다(예약 유실 0건, GA13 · CA5).
 * 재진입: 같은 흐름 안의 중첩 호출(ego실행감싸기 안)은 바로 통과한다(자기 교착 차단, CA5 · A7). SYNK_EGO_SLOT_HELD를 받은 자식은
 *   그 토큰이 state.json의 살아 있는 자리와 맞을 때만 통과하고, 만료 · 반환된 토큰은 일반 입장으로 줄을 선다(GA12).
 * 끄기: SYNK_LOAD_GUARD=off(이 설계의 모든 새 가드) 또는 SYNK_EGO_QUEUE=off(이 차례만).
 *
 *   const { ego실행감싸기 } = require("./lib/ego차례.js"); // tools/ 아래 도구에서(관문 모듈 시험이 주석 속 예시를 의존으로 읽지 않게 큰따옴표)
 *   await ego실행감싸기({ tag: 'argonweb' }, async (손잡이) => { ... });
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');

const 끔값 = /^(?:0|false|off|끔)$/i;
const 기본메타 = 'D:\\SYNK-LoRA\\.gpu_train.meta.json';
const 묵은항목ms = 6 * 60 * 60_000;
const 잠금기다림ms = 5000;
const 흐름 = new AsyncLocalStorage();

/** 이 설계의 모든 새 부하 가드를 끄는 단일 원복 스위치(CA8). */
function 가드꺼짐(env = process.env) {
  return 끔값.test(String(env?.SYNK_LOAD_GUARD ?? '').trim());
}

/** ego 차례만 끄는 스위치(가드 전체가 꺼져도 꺼진다). */
function 차례꺼짐(env = process.env) {
  return 가드꺼짐(env) || 끔값.test(String(env?.SYNK_EGO_QUEUE ?? '').trim());
}

/** pid가 살아 있나 — 권한이 없어 못 보는 프로세스(EPERM)는 살아 있는 것으로 본다. */
function 기본pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

/** 축 1 보조 감지(GA8 · CA2) 결과를 잠깐 기억한다 — 입장 바퀴마다 파이썬을 띄우지 않게. 열쇠는 LoRA 뿌리. */
const 보조감지기억 = new Map();
const 보조감지TTLms = 5000;

/**
 * 무락 ai-toolkit/run.py(잠금 없이 바로 띄운 학습)를 축 1의 gpu_train_lock.py --active-check로 짧게 묻는다.
 * Windows 실사용에서만 부른다. 2초 안에 답이 없거나 파일 · 파이썬이 없으면 false(fail-open) — 던지지 않는다.
 * 답 해석: stdout이 JSON이면 active 값, 글이면 1 · true · active · yes, 출력이 없으면 종료 코드 0을 활성으로 본다.
 */
function 무락학습감지({ env = process.env } = {}) {
  try {
    const root = env?.SYNK_LORA_ROOT || 'D:\\SYNK-LoRA';
    const 지금 = Date.now();
    const 기억 = 보조감지기억.get(root);
    if (기억 && 지금 - 기억.at < 보조감지TTLms) return 기억.active;
    let active = false;
    const script = path.join(root, 'tools', 'gpu_train_lock.py');
    if (fs.existsSync(script)) {
      const venvPy = path.join(root, 'tools', 'ai-toolkit', 'venv', 'Scripts', 'python.exe');
      const py = fs.existsSync(venvPy) ? venvPy : 'python';
      const r = require('node:child_process').spawnSync(py, [script, '--active-check'], { encoding: 'utf8', timeout: 2000, windowsHide: true, env: { ...process.env, ...env } });
      if (!r.error && r.signal == null) {
        const 글 = String(r.stdout || '').trim();
        if (글) {
          let j = null;
          try { j = JSON.parse(글); } catch { /* 글 답 */ }
          if (j && typeof j === 'object') active = j.active === true;
          else active = /^(?:1|true|active|yes)$/i.test(글.split(/\r?\n/).pop().trim());
        } else active = r.status === 0;
      }
    }
    보조감지기억.set(root, { at: 지금, active });
    return active;
  } catch { return false; }
}

/**
 * LoRA GPU 학습이 돌고 있나(축 1의 .gpu_train.meta.json). 공개전점검의 적응 동시성도 이것을 쓴다.
 * SYNK_LORA_ACTIVE=1/0이 있으면 그대로 따른다. 메타 경로는 metaPath → SYNK_LORA_ROOT/.gpu_train.meta.json → 기본(D:)이다(GA8).
 * 메타로 확인되지 않고 metaPath를 따로 주지 않았으면 무락 run.py를 보조로 본다 — processCheck를 주면 그것만, 아니면 Windows 실사용에서만
 * gpu_train_lock.py --active-check(5초 기억 · 2초 상한, CA2). 파일 없음 · JSON 손상 · 비Windows 기본 경로는 false — 던지지 않는다.
 */
function 로라활성인가({ env = process.env, metaPath = null, pidAlive = 기본pidAlive, processCheck = null } = {}) {
  try {
    if (가드꺼짐(env)) return false;
    const 수동 = String(env?.SYNK_LORA_ACTIVE ?? '').trim();
    if (수동 === '1') return true;
    if (수동 === '0') return false;
    const 메타경로 = metaPath || (env?.SYNK_LORA_ROOT ? path.join(env.SYNK_LORA_ROOT, '.gpu_train.meta.json') : null)
      || (process.platform === 'win32' ? 기본메타 : null);
    if (메타경로) {
      try {
        const 메타 = JSON.parse(fs.readFileSync(메타경로, 'utf8'));
        if (메타 && typeof 메타 === 'object' && 메타.state === 'training' && Number.isInteger(메타.pid) && 메타.pid > 0 && pidAlive(메타.pid)) return true;
      } catch { /* 없음 · 손상 — 보조 감지로 */ }
    }
    if (metaPath) return false;
    if (typeof processCheck === 'function') return Boolean(processCheck({ env }));
    if (process.platform === 'win32' && !env?.NODE_TEST_CONTEXT && !process.env.NODE_TEST_CONTEXT) return 무락학습감지({ env });
    return false;
  } catch { return false; }
}

/** 동시 상한 — SYNK_EGO_MAX_SLOTS(양의 정수) → LoRA 학습 중 1 → 평시 2. */
function 상한({ env = process.env, metaPath = null, pidAlive = 기본pidAlive, processCheck = null } = {}) {
  const 수동 = String(env?.SYNK_EGO_MAX_SLOTS ?? '').trim();
  if (/^\d+$/.test(수동) && Number(수동) > 0) return Number(수동);
  return 로라활성인가({ env, metaPath, pidAlive, processCheck }) ? 1 : 2;
}

function 기본상태폴더(env = process.env) {
  return path.join(env?.LOCALAPPDATA || os.tmpdir(), 'synk', 'ego-slots');
}

function 상태읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { active: [] }; throw e; }
  try {
    const j = JSON.parse(글);
    const active = Array.isArray(j?.active) ? j.active.filter((x) => x && typeof x === 'object' && typeof x.id === 'string') : [];
    return { active };
  } catch { return { active: [] }; } // 깨진 상태 파일은 빈 판으로 다시 쓴다(살아 있는 주인은 다음 입장 때 다시 적힌다)
}

function 상태쓰기(파일, 상태) {
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(임시, JSON.stringify(상태, null, 2) + '\n');
    fs.renameSync(임시, 파일);
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ }
    throw e;
  }
}

/** OS 잠금 안에서 상태를 고친다. 잠금이 바쁘면 null(다음 바퀴에 다시). 고치기(상태) → 결과. */
function 잠그고(폴더, 고치기) {
  const { OS잠금 } = require('./OS잠금.js');
  fs.mkdirSync(폴더, { recursive: true });
  const 잠금 = OS잠금(path.join(폴더, 'state.lock.sqlite'), { 기다림ms: 잠금기다림ms });
  if (잠금.busy) return null;
  try {
    const 파일 = path.join(폴더, 'state.json');
    const 상태 = 상태읽기(파일);
    const { 결과, 바뀜 } = 고치기(상태);
    if (바뀜) 상태쓰기(파일, 상태);
    return { 결과 };
  } finally { 잠금.풀기(); }
}

const 통과 = (덧) => ({ acquired: true, ...덧, release() {} });
// 자리가 반환될 때 상태 파일 교체를 감지하면 기존 잠금을 다시 시도한다.
// 알림을 지원하지 않거나 변경을 놓쳐도 이전 주기로 확인한다.
function 빈자리기다림(폴더, ms) {
  return new Promise((resolve) => {
    let 감시;
    const 시한 = setTimeout(깨기, ms);
    function 깨기() {
      clearTimeout(시한);
      감시?.close();
      resolve();
    }
    if (ms < 120) return;
    try {
      감시 = fs.watch(폴더, { persistent: false }, (_, 이름) => {
        if (이름 === 'state.json') 깨기();
      });
      감시.on('error', () => 감시.close());
    } catch { /* 정해진 시간이 지나면 다시 확인한다. */ }
  });
}
const 동기쉼 = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* 무시 */ } };
const 살아있는항목 = (x, pidAlive, 지금) => pidAlive(Number(x.pid)) && !(지금 - Date.parse(x.startedAt) > 묵은항목ms);

/**
 * 이 프로세스가 release 때 잠금 경합 · 오류로 못 지운 자리(id → 상태 폴더, GA11 · CA3).
 * 같은 폴더의 다음 임계 구간(입장 · release)이 active에서 함께 지우고 여기서도 뺀다 — 살아 있는 이 프로세스의 pid라 죽은 PID 청소로는 안 치워진다.
 */
const 미해제목록 = new Map();
function 미해제후보(폴더) {
  const 대상 = [];
  for (const [id, 곳] of 미해제목록) if (곳 === 폴더) 대상.push(id);
  return 대상;
}
function 미해제적용(상태, 대상) {
  if (!대상.length) return false;
  const 집합 = new Set(대상);
  const 앞 = 상태.active.length;
  상태.active = 상태.active.filter((x) => !집합.has(x.id));
  return 상태.active.length !== 앞;
}
function 미해제확정삭제(대상) {
  for (const id of 대상) 미해제목록.delete(id);
}

/** 자식 프로세스가 받은 SYNK_EGO_SLOT_HELD가 지금 살아 있는 자리인가(GA12) — 만료 · 반환 · 없는 토큰은 false. 잠금 없이 읽기만 한다. */
function 살아있는토큰인가(폴더, 토큰, pidAlive) {
  try {
    const 상태 = 상태읽기(path.join(폴더, 'state.json'));
    const 지금 = Date.now();
    return 상태.active.some((x) => x.id === 토큰 && 살아있는항목(x, pidAlive, 지금));
  } catch { return false; }
}

/**
 * ego 자리 하나를 잡는다 → { acquired, release(), id?, env? } (env는 자식 프로세스에 넘길 환경 — 재진입 표시가 붙는다).
 * 통과(bypassed) · 재진입(reentrant) · 대기 상한(timedOut) · 오류(failOpen)도 모두 release가 있는 손잡이를 돌려준다. 던지지 않는다.
 */
async function ego슬롯잡기({ tag = 'ego', maxWaitMs = 15 * 60_000, pollMs = 2000, stateDir = null, env = process.env, pidAlive = 기본pidAlive,
  log = (m) => console.error(m), metaPath = null, processCheck = null, lockImpl = 잠그고 } = {}) {
  if (차례꺼짐(env)) return 통과({ bypassed: true });
  if (흐름.getStore()?.held) return 통과({ reentrant: true });
  if (!stateDir && env?.NODE_TEST_CONTEXT) return 통과({ bypassed: true }); // 시험은 실제 %LOCALAPPDATA% 상태를 건드리지 않는다
  const 폴더 = stateDir || 기본상태폴더(env);
  // 자식 프로세스의 재진입 토큰은 지금 살아 있는 자리와 맞을 때만 믿는다(GA12) — 아니면 아래 일반 입장으로 줄을 선다
  const 토큰 = String(env?.SYNK_EGO_SLOT_HELD ?? '').trim();
  if (토큰 && 살아있는토큰인가(폴더, 토큰, pidAlive)) return 통과({ reentrant: true });
  const id = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const 시작 = Date.now();
  const 기다림 = Math.max(0, Number(maxWaitMs) || 0);
  const 쉼 = Math.max(10, Number(pollMs) || 2000);
  const 진행 = (덧, 글) => { try { log(글); } catch { /* 무시 */ } return { acquired: false, ...덧, release() {} }; };
  let 알림 = false;
  for (;;) {
    let 들어감 = false;
    try {
      const cap = 상한({ env, metaPath, pidAlive, processCheck });
      const 비울대상 = 미해제후보(폴더);
      const r = lockImpl(폴더, (상태) => {
        const 지금 = Date.now();
        const 청소 = 미해제적용(상태, 비울대상);
        const 앞 = 상태.active.length;
        상태.active = 상태.active.filter((x) => 살아있는항목(x, pidAlive, 지금));
        if (상태.active.length < cap) {
          상태.active.push({ id, pid: process.pid, tag: String(tag), startedAt: new Date(지금).toISOString() });
          return { 결과: true, 바뀜: true };
        }
        return { 결과: false, 바뀜: 청소 || 상태.active.length !== 앞, 쥔: 상태.active.map((x) => x.tag) };
      });
      // 디스크 저장이 실제로 끝난 뒤에만 미해제목록에서 뺀다(r2 GA10) — 상태 쓰기 예외 시 목록이 유지된다
      if (r) 미해제확정삭제(비울대상);
      들어감 = Boolean(r && r.결과);
    } catch (e) {
      return 진행({ failOpen: true, error: e }, `[ego차례] 차례 파일을 못 다뤘다(${e?.code || e?.message || e}) — 예약 유실 방지를 위해 진행`);
    }
    if (들어감) {
      let 풀림 = false;
      return {
        acquired: true, id, tag, stateDir: 폴더,
        env: { ...env, SYNK_EGO_SLOT_HELD: id },
        release() {
          if (풀림) return;
          // 잠금을 실제로 잡아 지운 뒤에만 풀림을 확정한다(GA11 · CA3) — 경합(null) · 오류면 미해제목록에 맡겨 다음 임계 구간이 지운다
          let 까닭 = '잠금 경합';
          for (let 번 = 0; 번 < 3; 번++) {
            try {
              const 비울대상 = 미해제후보(폴더);
              const r = lockImpl(폴더, (상태) => {
                const 앞 = 상태.active.length;
                미해제적용(상태, 비울대상);
                상태.active = 상태.active.filter((x) => x.id !== id);
                return { 결과: true, 바뀜: 상태.active.length !== 앞 };
              });
              if (r) { 풀림 = true; 미해제확정삭제(비울대상); 미해제목록.delete(id); return; }
              까닭 = '잠금 경합';
            } catch (e) { 까닭 = e?.code || e?.message || String(e); }
            if (번 < 2) 동기쉼(30);
          }
          미해제목록.set(id, 폴더);
          try { log(`[ego차례] 자리를 못 돌려놓았다(${까닭}) — 다음 임계 구간에서 함께 비운다`); } catch { /* 무시 */ }
        },
      };
    }
    const 지남 = Date.now() - 시작;
    if (지남 >= 기다림) return 진행({ timedOut: true }, '[ego차례] 대기 상한 초과 — 예약 유실 방지를 위해 진행');
    if (!알림) { 알림 = true; try { log(`[ego차례] ${tag}: ego 자리가 다 찼다 — 비기를 기다린다(최대 ${Math.round(기다림 / 60_000)}분)`); } catch { /* 무시 */ } }
    await 빈자리기다림(폴더, Math.min(쉼, 기다림 - 지남));
  }
}

/** 자리를 잡고 fn(손잡이)을 돈 뒤 반드시 돌려놓는다. fn 안의 중첩 ego실행감싸기 · ego슬롯잡기는 바로 통과한다. */
async function ego실행감싸기(opts, fn) {
  const 손잡이 = await ego슬롯잡기(opts || {});
  try {
    return await 흐름.run({ held: true, id: 손잡이.id || null }, () => fn(손잡이));
  } finally { 손잡이.release(); }
}

module.exports = { 가드꺼짐, 차례꺼짐, 로라활성인가, 상한, 기본pidAlive, 기본상태폴더, ego슬롯잡기, ego실행감싸기, 기본메타, 미해제목록, 잠그고 };

/**
 * 워커검수루프 격리 사본용 ESM 읽기 전용 리졸버 (설계서 6-2절 1번).
 *
 * `NODE_OPTIONS=--import "<file URL>"`로 실린다. 해석 규칙은 CJS 리졸버와 같은 함수를 공유한다.
 *  - `@synk/*`·내부 `packages/<name>` → `<SYNK_LOOP_WORKTREE_ROOT>/packages/<name>` 최우선
 *  - 외부 서드파티 → `<SYNK_LOOP_READONLY_NM>` 스냅샷 우선(호출자 기준 중첩 node_modules 먼저), 없으면 node 기본 해석
 *  - 호출 쪽이 준 exports 조건(development·production·browser 등)은 그대로 두고 require/import 방향만 맞춘다.
 */
import module, { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const shared = require('./cjs-readonly-resolver.cjs');

export const { buildSafeNodeOptions, resolveRequest } = shared;

const INSTALLED = Symbol.for('synk.loop.esmReadonlyResolver.installed');

function parentPathOf(context) {
  const url = context && context.parentURL;
  if (typeof url !== 'string' || !url.startsWith('file:')) return null;
  try { return fileURLToPath(url); } catch { return null; }
}

export function resolveHook(specifier, context, nextResolve) {
  // registerHooks는 require()에도 불린다: 호출 쪽 조건의 방향(require/import)만 맞추고 사용자 조건은 보존한다(GB24).
  const given = Array.isArray(context && context.conditions) ? context.conditions : [];
  const direction = given.includes('require') && !given.includes('import') ? 'require' : 'import';
  const conditions = shared.normalizeConditions(given, direction);
  const hit = shared.resolveRequest(specifier, conditions, process.env, parentPathOf(context));
  if (hit) return { url: pathToFileURL(hit.file).href, shortCircuit: true };
  return nextResolve(specifier, context);
}

export function installEsmResolver() {
  if (globalThis[INSTALLED]) return false;
  globalThis[INSTALLED] = true;
  if (typeof module.registerHooks === 'function') {
    module.registerHooks({ resolve: resolveHook });
    return true;
  }
  // 구형 node(registerHooks 없음): 비동기 로더 스레드로 같은 훅을 싣는다.
  // GC20: 로더 스레드용 사본(쿼리 표식)만 재귀 등록을 막고, 일반 앱 Worker에서는 정상 등록한다.
  if (import.meta.url.includes('synk_loader_thread=1')) return false;
  if (typeof module.register !== 'function') return false;
  module.register(new URL('?synk_loader_thread=1', import.meta.url).href, { parentURL: import.meta.url });
  return true;
}

// module.register 경로(로더 스레드)에서 쓰는 비동기 resolve 훅
export async function resolve(specifier, context, nextResolve) {
  return resolveHook(specifier, context, nextResolve);
}

installEsmResolver();

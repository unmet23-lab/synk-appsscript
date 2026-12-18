'use strict';
/* 공용 꾸러미 빌림 훅 — tools/lib/공용꾸러미빌림.cjs가 워크트리 관련 시험 자식의 NODE_OPTIONS에 --require로 건다(2026-12-18).
 *
 * SYNK_공용꾸러미빌림 = [[사본의 꾸러미 폴더, 공용 작업본의 같은 꾸러미 폴더], …](둘 다 실제 경로). 사본 꾸러미 폴더 안 파일이 꾸러미 이름으로
 * 모듈을 찾을 때만 공용 쪽 node_modules를 사본 꾸러미의 node_modules 바로 다음 자리에 더한다 — 그 자리에 정션이 있었다면 찾았을 바로 그 자리다.
 * 꾸러미 밖 파일의 찾기는 그대로라, 엔진 밖 시험이 엔진 의존성을 부르면 CI처럼 깨진다.
 *   CommonJS(require · require.resolve의 paths)는 Module._nodeModulePaths가 맡는다.
 *   ESM(import('jose'))은 module.registerHooks의 resolve가, 그 꾸러미가 공용 쪽 node_modules에 있을 때만 부른 파일을 공용 쪽 같은 자리로
 *   옮겨 찾는다 — 정션이 꾸러미 바깥 자리(뿌리 node_modules 따위)보다 먼저 찾았을 순서 그대로다.
 *   상대 · 절대 경로와 URL은 옮기지 않는다. 사본에 없는 파일을 공용 작업본 것으로 집으면 CI에서 깨질 시험이 여기서 통과한다.
 * 미리 읽기가 던지면 그 Node 프로세스가 시작하지 못한다 — 어떤 경우에도 던지지 않고, 못 하면 그 판의 찾기를 그대로 둔다.
 */
(() => {
  let 짝;
  try { 짝 = JSON.parse(process.env.SYNK_공용꾸러미빌림 || '[]'); } catch { return; }
  if (!Array.isArray(짝)) return;
  const path = require('node:path');
  짝 = 짝.filter((x) => Array.isArray(x) && x.length === 2 && x.every((p) => typeof p === 'string' && path.isAbsolute(p)));
  if (!짝.length) return;
  const fs = require('node:fs');
  const Module = require('node:module');
  // Windows에서는 path.relative가 대소문자를 가리지 않는다
  const 안인가 = (부모, 파일) => {
    const r = path.relative(부모, 파일);
    return r === '' || (!path.isAbsolute(r) && r !== '..' && !r.startsWith(`..${path.sep}`));
  };
  const 찾기 = (파일) => 짝.find(([내]) => 안인가(내, 파일));

  try {
    const 원래 = Module._nodeModulePaths;
    if (typeof 원래 === 'function') {
      Module._nodeModulePaths = function 빌린찾기길(from) {
        const 길 = 원래.call(this, from);
        try {
          const 맞음 = 찾기(path.resolve(String(from)));
          if (!맞음 || !Array.isArray(길)) return 길;
          // 꾸러미 안 자리(…/tests/node_modules, <꾸러미>/node_modules) 다음, 꾸러미 바깥 첫 자리 앞
          let i = 0;
          while (i < 길.length && 안인가(맞음[0], 길[i])) i += 1;
          return [...길.slice(0, i), path.join(맞음[1], 'node_modules'), ...길.slice(i)];
        } catch { return 길; }
      };
    }
  } catch { /* 이 판의 CommonJS 찾기는 그대로 */ }

  try {
    if (typeof Module.registerHooks !== 'function') return;
    const { fileURLToPath, pathToFileURL } = require('node:url');
    // 꾸러미 이름(tar-stream, @scope/name/sub)만 — ./ ../ / \ 로 시작하는 경로, #가져오기, node: · file: · C: 같은 URL은 null
    const 꾸러미이름 = (s) => {
      if (typeof s !== 'string' || !s || /^(?:\.{1,2}(?:[\\/]|$)|[\\/]|#)/.test(s) || /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(s)) return null;
      const 조각 = s.split('/');
      return s.startsWith('@') ? 조각.slice(0, 2).join('/') : 조각[0];
    };
    const 있음 = new Map();
    const 공용에있나 = (공용, 이름) => {
      const p = path.join(공용, 'node_modules', ...이름.split('/'));
      if (!있음.has(p)) {
        let 값 = false;
        try { 값 = fs.statSync(p).isDirectory(); } catch { 값 = false; }
        있음.set(p, 값);
      }
      return 있음.get(p);
    };
    Module.registerHooks({
      resolve(spec, context, next) {
        let 거울 = null;
        try {
          const 조건 = context && context.conditions;
          const 부모URL = context && context.parentURL;
          const 이름 = 꾸러미이름(spec);
          // require는 위 Module._nodeModulePaths가 제자리에 끼워 둔다
          if (이름 && !(Array.isArray(조건) && 조건.includes('require')) && typeof 부모URL === 'string' && 부모URL.startsWith('file:')) {
            const 부모 = fileURLToPath(부모URL), 맞음 = 찾기(부모);
            if (맞음 && 공용에있나(맞음[1], 이름)) 거울 = pathToFileURL(path.join(맞음[1], path.relative(맞음[0], 부모))).href;
          }
        } catch { 거울 = null; }
        // 공용 쪽에 그 꾸러미가 있으면 거기서 찾고(못 풀면 정션 때처럼 그 오류 그대로), 없으면 그대로 찾는다
        return 거울 ? next(spec, { ...context, parentURL: 거울 }) : next(spec, context);
      },
    });
  } catch { /* 이 판의 ESM 찾기는 그대로 */ }
})();

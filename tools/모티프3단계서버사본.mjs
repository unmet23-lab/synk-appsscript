#!/usr/bin/env node
// SYNK 모티프 3단계 서버 자립 사본 생성기(설계서 1절 2항 · 구획 C1).
// packages/motif/src의 정본 코어 8모듈(constants · gate · persona · explore · catalyst · edu-adapter · ledger · voice-vessel)을
// 글자 그대로 옮겨 solio-motif-phase3-core-mirror.mjs에서 동결한 MOTIF_CORE 하나만 내보낸다.
// - 모듈마다 import 줄을 같은 범위의 구조 분해로, export 꾸밈말을 지운 선언으로 바꾸고, 나머지 본문은 한 글자도 바꾸지 않는다.
// - 회사 서버 Dockerfile(COPY company/*.mjs)과 외부 패키지 무의존 원칙을 그대로 지킨다.
// - packages/motif/test/motif-phase3-parity.test.mjs가 서버 파일의 사본 구간이 이 생성기 결과와 바이트 단위로 같은지 확인한다.
//
// 쓰는 법:
//   node tools/모티프3단계서버사본.mjs            차이만 확인(다르면 종료 코드 1)
//   node tools/모티프3단계서버사본.mjs --write    서버 파일의 사본 구간을 새로 쓴다
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const MOTIF_CORE_MIRROR_MODULES = Object.freeze(['constants', 'gate', 'persona', 'explore', 'catalyst', 'edu-adapter', 'ledger', 'voice-vessel']);
export const MOTIF_CORE_MIRROR_TARGET = join(ROOT, 'docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-phase3-core-mirror.mjs');
export const MOTIF_CORE_MIRROR_BEGIN = '// ── BEGIN MOTIF CORE MIRROR (자동 생성: node tools/모티프3단계서버사본.mjs --write · 손으로 고치지 않는다) ──';
export const MOTIF_CORE_MIRROR_END = '// ── END MOTIF CORE MIRROR ──';

const varOf = name => `__motif_${name.replace(/-/g, '_')}`;
const IMPORT_RE = /^import\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+)\.mjs';[ \t]*$/gm;
const EXPORT_DECL_RE = /^export (?=(?:async )?function[ *]|const |let |class )/gm;
const EXPORT_NAME_RE = /^export (?:async )?(?:function\*? ?|const |let |class )([A-Za-z_$][\w$]*)/gm;

function transformModule(name, source) {
  const imports = [];
  const body = source.replace(IMPORT_RE, (_all, list, from) => {
    if (!MOTIF_CORE_MIRROR_MODULES.includes(from)) throw new Error(`${name}.mjs: 사본 범위 밖 모듈 import(${from})`);
    const names = list.split(',').map(s => s.trim()).filter(Boolean).map(spec => {
      const m = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(spec);
      if (!m) throw new Error(`${name}.mjs: 해석할 수 없는 import 항목(${spec})`);
      return m[2] ? `${m[1]}: ${m[2]}` : m[1];
    });
    imports.push(`  const { ${names.join(', ')} } = ${varOf(from)};`);
    return '';
  });
  if (/^\s*import\s/m.test(body)) throw new Error(`${name}.mjs: 옮기지 못한 import가 남았습니다.`);
  const exported = [...body.matchAll(EXPORT_NAME_RE)].map(m => m[1]);
  const stripped = body.replace(EXPORT_DECL_RE, '');
  if (/^export\b/m.test(stripped)) throw new Error(`${name}.mjs: 옮기지 못한 export가 남았습니다.`);
  if (!exported.length) throw new Error(`${name}.mjs: export가 없습니다.`);
  return { imports, exported, body: stripped.replace(/^\n+/, '').replace(/\s+$/, '') };
}

export function buildMotifPhase3CoreMirror({ root = ROOT } = {}) {
  const parts = [MOTIF_CORE_MIRROR_BEGIN];
  const digests = [];
  const all = [];
  const blocks = [];
  for (const name of MOTIF_CORE_MIRROR_MODULES) {
    const source = readFileSync(join(root, 'packages/motif/src', `${name}.mjs`), 'utf8').replace(/\r\n/g, '\n');
    digests.push(`//   ${name}.mjs sha256:${createHash('sha256').update(source).digest('hex').slice(0, 16)}`);
    const mod = transformModule(name, source);
    all.push(...mod.exported);
    blocks.push([
      `  // ── packages/motif/src/${name}.mjs ──`,
      `  const ${varOf(name)} = (() => {`,
      ...mod.imports,
      mod.body,
      `  return Object.freeze({ ${mod.exported.join(', ')} });`,
      '  })();',
    ].join('\n'));
  }
  const dup = all.filter((n, i) => all.indexOf(n) !== i);
  if (dup.length) throw new Error(`코어 모듈 사이 export 이름이 겹칩니다: ${[...new Set(dup)].join(', ')}`);
  parts.push('// 원본 지문(정본이 바뀌면 생성기를 다시 돌린다):', ...digests);
  parts.push('export const MOTIF_CORE = (() => {');
  parts.push(blocks.join('\n'));
  parts.push(`  return Object.freeze({ ${MOTIF_CORE_MIRROR_MODULES.map(n => `...${varOf(n)}`).join(', ')} });`);
  parts.push('})();');
  parts.push(MOTIF_CORE_MIRROR_END);
  return parts.join('\n');
}

export function extractMotifPhase3CoreMirror(text) {
  const norm = String(text ?? '').replace(/\r\n/g, '\n');
  const start = norm.indexOf(MOTIF_CORE_MIRROR_BEGIN);
  const end = norm.indexOf(MOTIF_CORE_MIRROR_END);
  if (start < 0 || end < start) return null;
  return norm.slice(start, end + MOTIF_CORE_MIRROR_END.length);
}

function main(argv) {
  const write = argv.includes('--write');
  const rawTarget = existsSync(MOTIF_CORE_MIRROR_TARGET) ? readFileSync(MOTIF_CORE_MIRROR_TARGET, 'utf8') : '';
  const hasCrlf = rawTarget.includes('\r\n');
  const target = rawTarget.replace(/\r\n/g, '\n');
  if (!write && extractMotifPhase3CoreMirror(target) === null) { console.error('서버 파일에서 사본 구간 표식을 찾지 못했습니다.'); return 2; }
  // 사본 전용 파일이므로 표식 바깥에 코드가 붙어도 차이로 본다.
  const next = buildMotifPhase3CoreMirror() + '\n';
  if (target === next) { console.log('모티프 3단계 서버 사본이 정본과 같습니다.'); return 0; }
  if (!write) { console.error('모티프 3단계 서버 사본이 정본과 다릅니다. --write로 다시 만드세요.'); return 1; }
  writeFileSync(MOTIF_CORE_MIRROR_TARGET, hasCrlf ? next.replace(/\n/g, '\r\n') : next);
  console.log('모티프 3단계 서버 사본을 새로 썼습니다.');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));

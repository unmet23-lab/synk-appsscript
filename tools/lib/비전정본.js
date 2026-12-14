'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sourcePath = path.resolve(__dirname, '../../docs/비전_정본.md');
// 2026-12-14 비전 정본을 두 사업부 여섯 부서로 다시 짰다. 회사와 사업부는 `##`, 부서는 사업부 아래 `###`로 둔다.
// 전면 비전과 서브텍스트는 그 절보다 한 단계 아래 제목(사업부면 `###`, 부서면 `####`) 바로 다음 문단이다.
// 여섯 부서 모두 전면 비전이 있고(12-14 유호님 승인), 서브텍스트는 LIFE만 따로 둔다. SHIFT 세 부서는 SHIFT 서브텍스트 한 문단이 소개를 맡는다.
const brands = { synk: 'SYNK', entertainment: 'SYNK 엔터테인먼트', shift: 'SYNK SHIFT', studios: 'STUDIOS', pulse: 'PULSE', life: 'LIFE', products: 'PRODUCTS', labs: 'LABS', academy: 'ACADEMY' };
const optionalSubtext = new Set(['entertainment', 'studios', 'pulse', 'products', 'labs', 'academy']);

function sectionOf(source, name) {
  const lines = source.split('\n');
  const at = lines.findIndex(line => /^#{2,3} /.test(line) && line.replace(/^#+ /, '').trim() === name);
  if (at < 0) return null;
  const level = lines[at].indexOf(' ');
  let end = lines.length;
  for (let i = at + 1; i < lines.length; i++) {
    const heading = /^(#+) /.exec(lines[i]);
    if (heading && heading[1].length <= level) { end = i; break; }
  }
  return { level, lines: lines.slice(at + 1, end) };
}

function paragraphAfter(section, title) {
  const mark = '#'.repeat(section.level + 1) + ' ' + title;
  const at = section.lines.findIndex(line => line.trim() === mark);
  if (at < 0) return '';
  for (const line of section.lines.slice(at + 1)) {
    if (/^#+ /.test(line)) return '';
    if (line.trim()) return line.trim();
  }
  return '';
}

function loadVisions(input = fs.readFileSync(sourcePath, 'utf8')) {
  const source = input.replace(/\r\n/g, '\n');
  const result = {};
  for (const [key, name] of Object.entries(brands)) {
    const section = sectionOf(source, name);
    const headline = section ? paragraphAfter(section, '전면 비전') : '';
    const subtext = section ? paragraphAfter(section, '서브텍스트') : '';
    if (!headline || (!subtext && !optionalSubtext.has(key))) throw new Error('비전 정본에서 전면 문장과 필요한 서브텍스트를 찾을 수 없습니다: ' + name);
    result[key] = { name, headline, subtext };
  }
  return result;
}

function sourceDigest() {
  return crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex');
}

function withVisionBlock(markdown, key) {
  const vision = loadVisions()[key];
  if (!vision) throw new Error('알 수 없는 비전 브랜드: ' + key);
  const body = ['**' + vision.headline + '**', vision.subtext].filter(Boolean).join('\n\n');
  const block = '<!-- synk-vision:start -->\n## 우리가 지향하는 미래\n\n' + body + '\n<!-- synk-vision:end -->';
  const source = markdown.replace(/\r\n/g, '\n');
  const existing = /<!-- synk-vision:start -->[\s\S]*?<!-- synk-vision:end -->/;
  if (existing.test(source)) return source.replace(existing, block);
  return source.replace(/^(# [^\n]+)\n+/, '$1\n\n' + block + '\n\n');
}

module.exports = { loadVisions, sourcePath, sourceDigest, withVisionBlock };
if (require.main === module) process.stdout.write(JSON.stringify(loadVisions(), null, 2) + '\n');

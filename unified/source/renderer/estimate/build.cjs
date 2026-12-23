'use strict';

// estimate-window.cjs는 기존 진입 파일만 허용하고 build-estimate-demo.cjs는 UI를 그대로 삽입한다.
// 모듈을 해당 함수 안에 조립해 창과 제작표마다 각자의 상태를 유지한다.
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { parse } = require('acorn');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
const modules = new Set(fs.readdirSync(path.join(__dirname, 'modules'), { recursive: true })
  .filter(file => file.endsWith('.js')).map(file => file.split(path.sep).join('/')));

// 함수 이름과 인수, 문자열, 정규식까지 원래 토큰을 그대로 쓴다.
// 줄을 합쳐 자동 세미콜론 삽입 등 해석이 바뀌면 파일을 쓰기 전에 멈춘다.
function tree(source) {
  const ast = parse(source, { ecmaVersion: 'latest' });
  function stripPositions(node) {
    if (!node || typeof node !== 'object') return;
    delete node.start;
    delete node.end;
    for (const child of Object.values(node)) stripPositions(child);
  }
  stripPositions(ast);
  return ast;
}

function compact(source) {
  const tokens = [];
  parse(source, { ecmaVersion: 'latest', onToken: tokens });
  let code = '';
  let last = 0, column = 0;
  for (const { start, end } of tokens) {
    if (start === end) continue;
    if (start > last && last) {
      const newline = source.slice(last, start).includes('\n');
      if (newline && (column >= 1000 || source.startsWith('function ', start) || source.startsWith('async function ', start))) {
        code += '\n';
        column = 0;
      } else {
        code += ' ';
        column++;
      }
    }
    code += source.slice(start, end);
    column += end - start;
    last = end;
  }
  return code;
}

function bundle(entry) {
  const template = read(entry);
  const include = /^( *)\/\/ @include (.+)$/gm;
  const parts = new Map();
  const source = template.replace(include, (_, indent, file) => {
    if (!modules.delete(file)) throw Error(`Unknown or duplicate module in ${entry}: ${file}`);
    const part = read('modules/' + file);
    parts.set(file, compact(part));
    return part;
  });
  const code = `// Generated from ${entry} and modules/ by node desktop/renderer/estimate/build.cjs\n` +
    template.replace(include, (_, indent, file) => `${indent}// modules/${file}\n${parts.get(file)}`);
  if (!isDeepStrictEqual(tree(source), tree(code))) throw Error('Syntax changed while bundling ' + entry);
  return code;
}

if (process.argv.slice(2).some(arg => arg !== '--check')) throw Error('Usage: node build.cjs [--check]');
const outputs = ['ui', 'chat'].map(name => [`estimate-${name}.js`, bundle(name + '.entry.js')]);
if (modules.size) throw Error('Unused modules: ' + [...modules].join(', '));
for (const [file, code] of outputs) {
  if (process.argv.includes('--check')) {
    if (read(file) !== code) throw Error('Rebuild ' + file + ' with node desktop/renderer/estimate/build.cjs');
  } else {
    fs.writeFileSync(path.join(__dirname, file), code);
  }
}

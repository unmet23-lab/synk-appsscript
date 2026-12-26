#!/usr/bin/env node
// synk.im의 앱들이 함께 부르는 파일을 짓는다: node experiences/play-common/me/build.mjs
// dist/assets/me/에 me.js(전역 SynkMe), 카드의 모양과 글꼴, 움직임을 멈추는 calm.css가 나온다. 공개는 node tools/공개.js /assets/me/=<그 폴더>로 하고, 부르는 앱보다 먼저 올린다.
// 앱을 띄워 보는 서버와 화면 시험은 폴더에 짓지 않고 files()가 준 것을 그대로 내준다.
// 어느 앱에서나 같은 판이 돌아야 하므로 부르는 주소에 지문(?v=)을 붙이지 않는다. 그래서 옛 앱이 불러도 그대로 돌게만 고친다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync, transformSync } from 'esbuild';

const HERE = import.meta.dirname;
export const DIST = path.join(HERE, 'dist/assets/me');

/** /assets/me/에 놓일 파일의 이름과 내용 */
export function files() {
  // 몽골에는 iOS 15에서 멈춘 아이폰이 남아 있다. 그 사파리가 읽는 문법으로 낮춘다
  const { outputFiles: [js] } = buildSync({ entryPoints: [path.join(HERE, 'me.mjs')], bundle: true, write: false, minify: true, format: 'iife', globalName: 'SynkMe', target: ['es2020', 'safari15'], charset: 'utf8', legalComments: 'none' });
  const css = (name) => Buffer.from(transformSync(fs.readFileSync(path.join(HERE, name), 'utf8'), { loader: 'css', minify: true, target: 'safari15', charset: 'utf8' }).code);
  const fonts = fs.readdirSync(path.join(HERE, 'fonts')).map((name) => [name, fs.readFileSync(path.join(HERE, 'fonts', name))]);
  return { 'me.js': Buffer.from(js.contents), 'me.css': css('me.css'), 'calm.css': css('calm.css'), ...Object.fromEntries(fonts) };
}
export function build(out = DIST) {
  const made = files();
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  for (const [name, body] of Object.entries(made)) fs.writeFileSync(path.join(out, name), body);
  return out;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = build();
  for (const name of fs.readdirSync(out)) console.log(`${name} ${(fs.statSync(path.join(out, name)).size / 1e3).toFixed(1)}KB`);
}

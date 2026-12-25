#!/usr/bin/env node
// synk.im의 앱들이 함께 부르는 파일을 짓는다: node experiences/play-common/me/build.mjs
// dist/assets/me/에 me.js(전역 SynkMe), 카드의 모양과 글꼴, 움직임을 멈추는 calm.css가 나온다. 공개는 node tools/공개.js /assets/me/=<그 폴더>로 하고, 부르는 앱보다 먼저 올린다.
// 어느 앱에서나 같은 판이 돌아야 하므로 부르는 주소에 지문(?v=)을 붙이지 않는다. 그래서 옛 앱이 불러도 그대로 돌게만 고친다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync, transformSync } from 'esbuild';

const HERE = import.meta.dirname;
export const DIST = path.join(HERE, 'dist/assets/me');

export function build(out = DIST) {
  // 몽골에는 iOS 15에서 멈춘 아이폰이 남아 있다. 그 사파리가 읽는 문법으로 낮춘다
  const { outputFiles: [js] } = buildSync({ entryPoints: [path.join(HERE, 'me.mjs')], bundle: true, write: false, minify: true, format: 'iife', globalName: 'SynkMe', target: ['es2020', 'safari15'], charset: 'utf8', legalComments: 'none' });
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'me.js'), js.contents);
  for (const name of ['me.css', 'calm.css']) fs.writeFileSync(path.join(out, name), transformSync(fs.readFileSync(path.join(HERE, name), 'utf8'), { loader: 'css', minify: true, target: 'safari15', charset: 'utf8' }).code);
  for (const name of fs.readdirSync(path.join(HERE, 'fonts'))) fs.copyFileSync(path.join(HERE, 'fonts', name), path.join(out, name));
  return out;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = build();
  for (const name of fs.readdirSync(out)) console.log(`${name} ${(fs.statSync(path.join(out, name)).size / 1e3).toFixed(1)}KB`);
}

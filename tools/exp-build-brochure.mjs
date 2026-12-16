#!/usr/bin/env node
// EXPERIENCE 3상품 통합 브로슈어를 인터넷 없이 열리는 단일 HTML로 굽는다.
//
// 저장소 원본(docs/오리진/EXPERIENCE/키트/EXPERIENCE_3상품_통합브로슈어.html)은 서체를
// 상대 경로로 불러 가볍게 두고, 메일 첨부나 USB로 건넬 자립형 파일은 이 스크립트가 만든다.
// SUIT Variable은 tools/lib/브랜드폰트.js의 블록()으로 심고(지문 검증 포함), Inter Tight는
// experiences/synk-park/assets/fonts/InterTight.woff2를 data URI로 바꿔 넣는다.
// 결과물은 800KB가 넘으므로 기본 출력은 gitignore 영역(output/)이다.
//
// 쓰기: node tools/exp-build-brochure.mjs [--out <출력 경로>]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const 브랜드폰트 = require('./lib/브랜드폰트.js');

export const SOURCE = path.join(ROOT, 'docs', '오리진', 'EXPERIENCE', '키트', 'EXPERIENCE_3상품_통합브로슈어.html');
export const DEFAULT_OUT = path.join(ROOT, 'output', 'pdf', 'EXPERIENCE_키트_20261215', 'SYNK_EXPERIENCE_3상품_통합브로슈어_자립형.html');
const INTER_TIGHT = path.join(ROOT, 'experiences', 'synk-park', 'assets', 'fonts', 'InterTight.woff2');

const SUIT_FACE = /[ \t]*@font-face\{font-family:'SUIT';src:url\('[^']*SUIT\.woff2'\)[^}]*\}[ \t]*\r?\n?/;
const INTER_URL = /url\('[^']*InterTight\.woff2'\)/;

/** 원본 HTML 문자열을 받아 서체를 모두 안에 심은 자립형 HTML을 돌려준다. */
export function buildStandalone(source) {
  if (!SUIT_FACE.test(source)) throw new Error('원본에서 SUIT 상대 경로 @font-face를 찾지 못했습니다.');
  if (!INTER_URL.test(source)) throw new Error('원본에서 Inter Tight 상대 경로를 찾지 못했습니다.');
  const inter = readFileSync(INTER_TIGHT);
  if (inter.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error('InterTight.woff2가 woff2 파일이 아닙니다.');

  let html = source
    .replace(SUIT_FACE, '')
    .replace(INTER_URL, `url(data:font/woff2;base64,${inter.toString('base64')})`)
    // 심은 서체의 이름은 'SUIT Variable'이다. 글꼴 목록 맨 앞에 세운다.
    .replaceAll("'SUIT',", "'SUIT Variable','SUIT',");

  const { html: embedded } = 브랜드폰트.심기(html);
  html = embedded;

  if (!브랜드폰트.심겼나(html)) throw new Error('SUIT Variable이 심기지 않았습니다.');
  if (/url\(\s*['"]?\.\.?\//.test(html)) throw new Error('상대 경로 자원이 남아 있습니다.');
  if (/https?:\/\//.test(html)) throw new Error('외부 주소가 남아 있습니다.');
  if (/<script\b/i.test(html)) throw new Error('인쇄물에 스크립트가 있으면 안 됩니다.');
  const { 흠 } = 브랜드폰트.발행판정(html);
  if (흠.length) throw new Error(`발행 판정 흠: ${흠.join(' / ')}`);
  return html;
}

function parseOut(argv) {
  const i = argv.indexOf('--out');
  if (i === -1) return DEFAULT_OUT;
  const value = argv[i + 1];
  if (!value || value.startsWith('--')) throw new Error('--out 뒤에 출력 경로를 적어 주세요.');
  return path.resolve(value);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const out = parseOut(process.argv.slice(2));
    const html = buildStandalone(readFileSync(SOURCE, 'utf8'));
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, html);
    const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(0);
    console.log(`자립형 브로슈어를 만들었습니다: ${path.relative(ROOT, out).replace(/\\/g, '/')} (${kb}KB, SUIT Variable 심김 확인)`);
  } catch (err) {
    console.error(`만들지 못했습니다: ${err.message}`);
    process.exit(1);
  }
}

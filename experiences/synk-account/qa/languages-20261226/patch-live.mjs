#!/usr/bin/env node
// 공개된 로그인 화면(synk.im의 id/와 account/)에 영어와 몽골어, 빠져 있던 새 이름(SYNK LEVEL)만 얹은 후보를 짓는다. SYNK LEVEL의 새 화면을 공개할 때 함께 올린다.
// 공개본은 12월 17일 판이라 본선 묶음을 통째로 올리면 아직 내지 않은 다른 앱의 변경까지 함께 나간다. ../level-return-live-20261226/처럼 지금 공개본에서 필요한 자리만 바꾼다.
//   node patch-live.mjs <공개본 폴더> <후보 폴더>     두 폴더 모두 id/와 account/를 담는다. 후보에는 바뀌거나 새로 생긴 파일만 나온다
//   node run.mjs --site=<후보 폴더>                    후보를 진짜 크롬으로 누른다
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const [liveDir, outDir] = process.argv.slice(2), HERE = path.resolve(import.meta.dirname, '../..');
if (!outDir) { console.error('쓰기: node patch-live.mjs <공개본 폴더> <후보 폴더>'); process.exit(2); }
const live = (name) => fs.readFileSync(path.join(liveDir, name), 'utf8'), mine = (name) => fs.readFileSync(path.join(HERE, name));
const count = (text, part) => text.split(part).length - 1, mark = (body) => crypto.createHash('sha256').update(body).digest('hex').slice(0, 12);
const put = (name, body) => { const file = path.join(outDir, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); };
/** [공개본의 글, 바꿀 글]. 하나라도 꼭 한 번 나오지 않으면 멈춘다. 되돌리면 공개본이 그대로 나와야 한다 */
function patch(name, edits) {
  const before = live(name); let next = before;
  for (const [from, to] of edits) { assert.equal(count(next, from), 1, `${name}: 얹을 자리가 공개본에 한 번 있지 않다. 그사이 바뀐 곳을 읽는다: ${from.slice(0, 90)}`); next = next.replace(from, () => to); }
  let back = next; for (const [from, to] of [...edits].reverse()) back = back.replace(to, () => from);
  assert.ok(back === before, `${name}: 되돌린 후보가 공개본과 다르다`);
  // 화면에는 바뀐 말이 서 있다. 앱이 화면의 글을 그대로 읽는 자리가 하나라도 남으면 자기 글을 알아보지 못한다(같은 알림이 두 번 보인다)
  assert.equal(next.match(/.{60}(?:\.textContent[!=]==|=\w+\.textContent[;,]).{0,40}/)?.[0], undefined, `${name}: 화면의 글을 그대로 읽는 자리가 남았다`);
  return next;
}

// 말의 표와 바꿔 보이는 틀은 본선의 코드를 그대로 묶는다
const words = buildSync({ stdin: { resolveDir: path.join(HERE, 'src'), contents: "export { speakSignIn } from './sign-in-words.mjs'; export { written } from './overlay.mjs'; export { countryNames } from './country-names.mjs';" }, bundle: true, write: false, format: 'iife', globalName: 'signInWords', target: 'es2022', charset: 'utf8', minifyWhitespace: true, legalComments: 'none' }).outputFiles[0].text;

// 앱 이름은 12월 17일에 SYNK LEVEL로 정해졌는데 그때 account/만 공개되고 id/가 빠졌다. 본선의 글을 그대로 적어 두고, 공개본에서는 그 자리에 남은 옛 이름을 찾아 바꾼다
const renamed = (repo, old, lines) => lines.map((line) => { assert.equal(count(String(mine(repo)), line), 1, `${repo}: 본선의 글과 다르다: ${line}`); return [line.replace('SYNK LEVEL', old), line]; });

// 바꿀 자리는 본선의 src/app.mjs, portal.mjs, google-auth.mjs, client.mjs, core.mjs에서 바꾼 것과 하나씩 짝이 맞는다
const js = {
  'id/dist/app.js': words + patch('id/dist/app.js', [
    ['if(accountLanguage()==="en")startEnglishOverlay();', 'signInWords.speakSignIn({sorry:"요청을 마치지 못했어요. 입력 내용을 확인하고 다시 시도해 주세요.",accountEnglish:true});'],
    ['const setText=(node,text)=>{if(node.textContent!==text)', 'const setText=(node,text)=>{if(signInWords.written(node)!==text)'],
    ['const page=$2("notice"),text=page.textContent;', 'const page=$2("notice"),text=signInWords.written(page);'],
    ['&&node.textContent===text)||null:null', '&&signInWords.written(node)===text)||null:null'],
    ['$2("notice").textContent===text', 'signInWords.written($2("notice"))===text'],
    ['$2("consent-native")?.textContent===WEB_PLATFORM_CONSENT_NOTE', 'signInWords.written($2("consent-native"))===WEB_PLATFORM_CONSENT_NOTE'],
    ['if(target&&target.textContent!==value)target.textContent=value', 'if(target&&signInWords.written(target)!==value)target.textContent=value'],
    ['{const names=new Intl.DisplayNames(["ko"],{type:"region"});for(const code of[...COUNTRY_CODES].sort((a,b)=>names.of(a).localeCompare(names.of(b),"ko"))){const option=document.createElement("option");option.value=code;option.textContent=names.of(code);countries.append(option)}}',
      '{for(const[code,name]of signInWords.countryNames(COUNTRY_CODES,document.documentElement?.lang)){const option=document.createElement("option");option.value=code;option.textContent=name;countries.append(option)}}'],
    ...renamed('dist/app.js', 'SYNK WORLD', ['PRODUCTS=Object.freeze({platform:"SYNK 플랫폼",world:"SYNK LEVEL"', 'PRODUCT_NAMES=Object.freeze({platform:"SYNK 플랫폼",world:"SYNK LEVEL"', '{id:"world",name:"SYNK LEVEL"']),
    ...renamed('dist/app.js', 'WORLD', ['"SYNK LEVEL·PC 앱 같은 SYNK 앱', 'status("비밀번호를 바꿨어요. 다른 기기와 앱(PC 앱·SYNK LEVEL 포함)', 'notice("새 비밀번호를 저장했어요. 다른 기기와 앱(PC 앱·SYNK LEVEL 포함)', '이용 방식과 SYNK LEVEL 학습 기록을']),
    ['"TOPIK","싱크 타운"]', '"TOPIK","싱크 타운","싱크 레벨","SYNK WORLD","싱크 월드"]'], // 옛 이름으로 찾아도 나온다
  ]),
  // 요청을 지우기 전에 말을 읽어야 하므로 맨 앞에서 부른다
  'account/dist/client.js': `${words}signInWords.speakSignIn({sorry:"계정 연결을 확인하지 못했어요. 다시 시도해 주세요.",accountEnglish:(new URLSearchParams(location.search).get("product")||"platform")==="platform"});\n${patch('account/dist/client.js', [
    ['if(typeof location!=="undefined"&&(new URLSearchParams(location.search).get("product")||"platform")==="platform"&&accountLanguage()==="en")startEnglishOverlay();', '/* 말은 맨 앞에서 고른다 */'],
    ['redirectUri:client.redirectUri,createdAt:now};storage.setItem(`synk.oauth.pending.${product}`', 'redirectUri:client.redirectUri,createdAt:now,...(lang=>["ko","en","mn"].includes(lang)?{lang}:{})(document.documentElement.lang)};storage.setItem(`synk.oauth.pending.${product}`'],
  ])}`,
};
// 모양 파일에는 몽골어 글꼴과 말에 딸린 줄만 끝에 붙인다
const styled = (name, repo, lines) => { const more = String(mine(repo)).split(/\r?\n/).filter((line) => /'SYNK Mongolian'|#connection-restart \[lang="en"\]/.test(line)); assert.equal(more.length, lines, `${repo}: 붙일 줄이 ${lines}개가 아니다`); return `${live(name).trimEnd()}\n${more.join('\n')}\n`; };
const css = { 'id/id.css': styled('id/id.css', 'id.css', 6), 'account/client.css': styled('account/client.css', 'client.css', 5) }, early = mine('dist/early.js');

const pages = [
  ['id/index.html', 'id/id.css', 'id/dist/app.js', [...renamed('index.html', 'WORLD', ['다른 기기와 앱(PC 앱·SYNK LEVEL 포함)']), ...renamed('index.html', 'SYNK WORLD', ['href="https://synk.im/world/">SYNK LEVEL</a>'])]],
  ['account/client.html', 'account/client.css', 'account/dist/client.js', []],
];
for (const [page, style, script, more] of pages) {
  const html = live(page), name = path.basename(style), link = html.match(new RegExp(`href="\\./${name}\\?v=[\\w-]+">`))?.[0], tag = html.match(new RegExp(`src="\\./dist/${path.basename(script)}\\?v=[\\w-]+"`))?.[0];
  assert.ok(link && tag, `${page}: 모양과 묶음을 부르는 태그를 찾지 못했다`);
  new Function(js[script]); // 읽히는 글인지
  put(page, patch(page, [[link, `href="./${name}?v=${mark(css[style])}"><script src="./dist/early.js?v=${mark(early)}"></script>`], [tag, `src="./dist/${path.basename(script)}?v=${mark(js[script])}"`], ...more]));
  put(style, css[style]); put(script, js[script]); put(`${path.dirname(page)}/dist/early.js`, early);
  for (const font of ['Latin-Regular', 'Latin-SemiBold', 'Cyrillic-Regular', 'Cyrillic-SemiBold']) put(`${path.dirname(page)}/assets/SYNK${font}.woff2`, mine(`assets/SYNK${font}.woff2`));
  console.log(`${page}: ${script} ${Buffer.byteLength(live(script))} → ${Buffer.byteLength(js[script])}바이트`);
}

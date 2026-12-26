#!/usr/bin/env node
// 공개된 계정 화면에 SYNK LEVEL의 공부 화면(/level/)으로 돌아오는 길만 얹은 후보를 짓는다. /level/의 새 화면을 공개할 때 함께 올린다.
// 공개본 account/dist/client.js는 본선에서 지은 묶음과 다르다(12월 17일 판). 본선 묶음을 통째로 올리면 아직 내지 않은 다른 앱의 변경까지 함께 나가므로,
// 앞선 공개들처럼 지금 공개본에서 필요한 자리만 바꾼다. 돌아오는 길의 코드는 src/level-login.mjs를 그대로 묶어 넣는다.
//   node patch-live.mjs <공개본 폴더> <후보 폴더> [<지문>]     두 폴더 모두 client.html과 dist/client.js를 담는다. 지문은 공개본이 그사이 바뀌었을 때만 적는다
//   node check.mjs <공개본 폴더> <후보 폴더>          LEVEL에서 온 로그인만 달라졌는지 본다
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const SEEN = '5b6a3b860a03'; // 읽고 확인한 공개본(synk-policy 41062e08, 12월 17일)의 client.html과 dist/client.js를 이은 글의 지문
const [liveDir, outDir, seen = SEEN] = process.argv.slice(2);
if (!outDir) { console.error('쓰기: node patch-live.mjs <공개본 폴더> <후보 폴더> [<지문>]'); process.exit(2); }
const read = (name) => fs.readFileSync(path.join(liveDir, name), 'utf8'), live = read('dist/client.js'), html = read('client.html');
const mark = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12), count = (text, part) => text.split(part).length - 1;
assert.equal(count(live, 'synk.level.login.intent'), 0, '공개본에 이미 LEVEL로 돌아오는 길이 있다. 이 대본은 필요 없다');
// 얹을 글이 그대로 있어도 둘레가 바뀌면 뜻이 달라진다. 처음 보는 공개본이면 사람이 먼저 읽는다
assert.equal(mark(html + live), seen, `처음 보는 공개본이다. synk-policy에서 41062e08 뒤에 account/client.html이나 account/dist/client.js를 바꾼 커밋을 읽고, 로그인 길이 그대로면 끝에 ${mark(html + live)}을 적어 다시 친다. 지은 뒤 check.mjs와 link.mjs를 꼭 돌린다`);
// 쪽이 이 묶음을 정말로 부르는지. 풀이글 속의 줄이나 미리 받는 줄은 부르는 것이 아니다
const tag = html.replace(/<!--[\s\S]*?-->/g, '').match(/<script type="module" src="\.\/dist\/client\.js\?v=[0-9a-f]{12}"><\/script>/)?.[0];
assert.ok(tag && count(html, 'client.js') === 1, '공개된 쪽이 ./dist/client.js를 한 번 부르지 않는다');

const login = buildSync({ entryPoints: [path.join(import.meta.dirname, '../../src/level-login.mjs')], bundle: true, write: false, format: 'iife', globalName: 'levelLogin', target: 'es2022', charset: 'utf8', minifyWhitespace: true, legalComments: 'none' }).outputFiles[0].text.trim();
const SHOW = '$("connect").hidden=false;$("connect").disabled=false;';
// [공개본의 글, 바꿀 글, 나오는 횟수]. 순서와 뜻은 src/client.mjs의 level 줄과 같다
const EDITS = [
  ['var studyReturn=null;var platformReturn=null;var platformEntry=null;', `var studyReturn=null;var levelReturn=null;var levelDoc=false;var platformReturn=null;var platformEntry=null;${login}`, 1],
  ['pendingExchange=null;studyReturn=null;platformReturn=null', 'pendingExchange=null;studyReturn=null;levelReturn=null;platformReturn=null', 4],
  ['studyCallbackIntent({storage:sessionStorage,url:location.href,product}));', 'studyCallbackIntent({storage:sessionStorage,url:location.href,product}));const levelEntry=product==="world"&&!studyEntry&&!!(pendingExchange&&levelReturn||levelDoc||levelLogin.levelIntent({storage:sessionStorage,url:location.href,product}));if(levelEntry)levelDoc=true;', 1],
  ['$("product-copy").textContent="로그인을 마치면 쓰던 한국어 공부 화면으로 돌아가요."}', '$("product-copy").textContent="로그인을 마치면 쓰던 한국어 공부 화면으로 돌아가요."}if(levelEntry){$("product-copy").textContent="로그인을 마치면 SYNK LEVEL로 돌아가요.";const home=document.querySelector(\'.footer-links a[href="https://synk.im/world/"]\');if(home)home.href=levelLogin.LEVEL_HOME}', 1],
  ['if(product==="world"&&!studyEntry){platformEntry||=', 'if(product==="world"&&!studyEntry&&!levelEntry){platformEntry||=', 1],
  ['if(studyEntry)rememberStudyLogin(sessionStorage);', 'if(studyEntry)rememberStudyLogin(sessionStorage);if(levelEntry)levelLogin.rememberLevelLogin(sessionStorage);', 1],
  ['studyReturn=studyCallbackIntent({storage:sessionStorage,url:callbackUrl2,product});', 'studyReturn=studyCallbackIntent({storage:sessionStorage,url:callbackUrl2,product});levelReturn=studyReturn?null:levelLogin.levelIntent({storage:sessionStorage,url:callbackUrl2,product});', 1],
  ['platformReturn=null;studyReturn=null;throw error2', 'platformReturn=null;studyReturn=null;levelReturn=null;throw error2', 1],
  ['studyReturn=null;location.replace(destination);return}', 'studyReturn=null;location.replace(destination);return}if(levelReturn){const destination=levelLogin.finishLevelLogin(sessionStorage,session,levelReturn);try{const left=createPlatformEntry({clientKey:"world",getUrl:()=>location.href,replaceUrl:url=>history.replaceState(null,"",url)});left.restore(sessionStorage);left.resume();left.stop()}catch{}pendingExchange=null;levelReturn=null;location.replace(destination);return}', 1],
  [`${SHOW}notice("한국어 공부로 돌아가려면 SYNK ID를 다시 연결해 주세요.");return}`, `${SHOW}notice("한국어 공부로 돌아가려면 SYNK ID를 다시 연결해 주세요.");return}if(levelEntry){${SHOW}notice("SYNK LEVEL로 돌아가려면 SYNK ID로 다시 로그인해 주세요.");return}`, 1],
];
let next = live;
for (const [from, to, times] of EDITS) { assert.equal(count(next, from), times, `얹을 자리가 공개본에서 ${times}번 나오지 않는다: ${from.slice(0, 90)}`); next = next.replaceAll(from, () => to); }
// 되돌리면 공개본이 그대로 나와야 한다. 바꾼 자리 말고는 한 글자도 다르지 않다는 뜻이다
let back = next;
for (const [from, to, times] of [...EDITS].reverse()) { assert.equal(count(back, to), times, '바꾼 글이 다른 자리에도 있다'); back = back.replaceAll(to, () => from); }
assert.equal(back === live, true, '되돌린 후보가 공개본과 다르다');
new Function(next); // 읽히는 글인지

// 쪽은 부르는 주소의 지문만 바꾼다. 지금 적힌 지문은 앞 판의 것이다(12월 17일 공개가 묶음만 바꿨다)
fs.mkdirSync(path.join(outDir, 'dist'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'dist/client.js'), next); fs.writeFileSync(path.join(outDir, 'client.html'), html.replace(tag, () => tag.replace(/\?v=[0-9a-f]{12}/, `?v=${mark(next)}`)));
console.log(`후보를 지었다: ${EDITS.length}가지를 ${EDITS.reduce((n, e) => n + e[2], 0)}자리에 얹음, ${Buffer.byteLength(live)} → ${Buffer.byteLength(next)}바이트, 지문 ${mark(live)} → ${mark(next)}`);

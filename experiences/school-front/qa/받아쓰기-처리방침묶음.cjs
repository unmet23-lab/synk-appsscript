'use strict';
// WORLD 학교 화면 「말해서 켜기」(브라우저 받아쓰기)의 synk.im/privacy 공개 재료(2026-12-06, 유호님 「한 줄 더해」).
// 공개본 HTML의 「SYNK 계정과 학습 기록」 절에 이 일의 줄만 정확히 한 번씩 얹은 두 폴더(base · new)를 만든다.
// 공개본이 원고(docs/개인정보처리방침_초안_v1.md)보다 앞서므로 원고에서 다시 그리지 않는다(11-04 me2-photo-처리방침묶음.cjs와 같은 꼴).
// 이 절에 기능을 더한 앞선 개정(첫 이야기 · 손글씨 · PATH)처럼 절 머리의 날짜 줄(한 · 영)만 고치고 맨 위 「이번 개정」 날짜는 그대로 둔다.
// 문장의 근거: today3d/hearing.mjs — 한국어 기기 안 인식이 이미 깔려 있고 그 확인이 끝났을 때만 processLocally로 기기 안에서 듣고, 아니면
//   브라우저의 음성 인식 서비스로 듣는다. 그래서 문장은 「기기 밖으로 나가지 않는다」를 약속하지 않고 「보내져 … 처리될 수 있다」로 쓴다(카본 A1).
//   today3d/today.mjs heard() — 들린 글은 그 자리에서 글자를 켜는 데만 쓰고 저장하거나 보내지 않는다.
//   마이크는 「말해서 켜기」를 누를 때만 열린다(orbloom.mjs의 connectMicrophone은 부르는 곳이 없다).
//   node experiences/school-front/qa/받아쓰기-처리방침묶음.cjs [개정일 YYYY-MM-DD, 기본 2026-12-06]
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { execFileSync } = require('node:child_process');
const { 공용작업본 } = require('../../../tools/lib/공용작업본.js');
const ROOT = path.resolve(__dirname, '../../..');
const 날 = process.argv[2] || '2026-12-06';
if (!/^\d{4}-\d{2}-\d{2}$/.test(날)) throw Error('개정일은 YYYY-MM-DD로 준다');
const [y, m, d] = 날.split('-').map(Number);
const 영월 = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1];
const OUT = path.join(공용작업본(ROOT), '.tmp', `school-hear-privacy-${날.replaceAll('-', '')}`);
const 사본 = path.join(os.homedir(), 'Documents', 'synk-vendor', 'synk-policy-publish.git');
execFileSync('git', ['-C', 사본, 'fetch', '-q', 'origin', 'main'], { stdio: 'ignore' });
const live = execFileSync('git', ['-C', 사본, '-c', 'core.autocrlf=false', 'show', 'FETCH_HEAD:privacy/index.html'], { maxBuffer: 1 << 28 }).toString('utf8');

const 구글 = '<a href="https://policies.google.com/privacy">';
const 애플 = '<a href="https://www.apple.com/legal/privacy/">';
const 뒤에 = (앵커, 더함) => [앵커, 앵커 + 더함];
const 자리 = [
  // 절 머리의 날짜 줄
  ['PATH 서류 점검과 면접 연습 추가: 2026년 11월 26일 · SYNK 계정(synk.im/id)',
    `PATH 서류 점검과 면접 연습 추가: 2026년 11월 26일 · 학교 화면 「말해서 켜기」 추가: ${y}년 ${m}월 ${d}일 · SYNK 계정(synk.im/id)`],
  // 한국어 본문 — 「SYNK WORLD 첫 이야기」 문단 바로 뒤
  뒤에('보관과 삭제는 아래 「보관과 선택」을 따릅니다(계정을 지우면 학습 기록과 함께 지웁니다).</p>',
    `\n    <p id="world-hear"><strong>SYNK WORLD 학교 화면의 「말해서 켜기」:</strong> 「오늘의 하루」에서 이 단추를 누르면 쓰고 있는 브라우저의 음성 인식 기능이 말한 소리를 글로 바꾸고, 그 글에 맞춰 화면의 입체 글자가 켜집니다. 이때 목소리는 브라우저나 기기를 만든 회사(예: 크롬은 Google, 아이폰과 사파리는 Apple)의 음성 인식 서비스로 보내져 그 회사의 기준(${구글}Google 개인정보 안내</a>, ${애플}Apple 개인정보 처리방침</a>)에 따라 처리될 수 있습니다. SYNK 서버는 목소리도, 바뀐 글도 받지 않으며, 바뀐 글은 그 자리에서 글자를 켜는 데만 쓰고 남기지 않습니다. 단추를 누르지 않으면 목소리는 어디로도 보내지 않습니다.</p>`),
  // 영어 본문 — 「In the first SYNK WORLD story」 문단 바로 뒤
  뒤에('They are kept and deleted like your learning records below (deleted with your account).</p>',
    `\n      <p id="world-hear-en">“Say it to light up” on the SYNK WORLD school screen: when you tap this button in Today, your browser’s own speech recognition turns what you say into text, and the 3D letters on screen light up to match it. Your voice may be sent to the speech recognition service of the company that makes the browser or device (for example, Google for Chrome and Apple for iPhone and Safari) and handled under that company’s terms (${구글}Google Privacy</a>, ${애플}Apple Privacy</a>). SYNK servers receive neither your voice nor the text; the text is used only to light up the letters on the spot and is not kept. If you do not tap the button, your voice is not sent anywhere.</p>`),
  // 영어 날짜 줄
  ['PATH document check and interview practice added 26 November 2026.',
    `PATH document check and interview practice added 26 November 2026. “Say it to light up” on the school screen added ${d} ${영월} ${y}.`],
];
let html = live;
for (const [from, to] of 자리) {
  if (html.split(from).length !== 2) throw Error('공개본에 정확히 한 번 있어야 한다: ' + from.slice(0, 70));
  html = html.replace(from, () => to);
}
fs.rmSync(OUT, { recursive: true, force: true });
for (const [dir, text] of [['base', live], ['new', html]]) {
  const file = path.join(OUT, dir, 'privacy', 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
const posix = (p) => p.replaceAll('\\', '/');
console.log(['node tools/공개.js 올리기', '--원본', posix(path.join(OUT, 'new')), '--기준폴더', posix(path.join(OUT, 'base')), 'privacy/index.html', '--후보폴더', posix(path.join(OUT, '후보'))].join(' '));

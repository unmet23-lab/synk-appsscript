// 앱 화면에 나가는 글과 글 단추의 꼴을 지킨다.
// 1) 화면 글에는 가운뎃점과 줄표를 쓰지 않는다(AGENTS.md 「글쓰기」 4). 새 방들은 제 시험에서 장면마다 보고,
//    먼저 지은 방들은 여기서 파일의 글자를 훑어 본다. 자료의 열쇠나 동의 문구 원문처럼 그대로 두어야 하는 파일은 넣지 않는다.
// 2) 글 단추에는 밑줄을 긋지 않는다. 누를 곳은 굵기와 테두리로 알린다.
// 3) 일을 시키는 단추는 어느 방에서나 모서리가 같다(큰 것 8px, 작은 것 6px). 양 끝이 둥근 꼴은 고르는 줄(젤리), 켜고 끄는 단추, 막대에만 쓴다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDERER = new URL('../renderer/', import.meta.url);
const read = name => readFileSync(new URL(name, RENDERER), 'utf8').replace(/\r\n/g, '\n');
// 역할별 모듈로 나뉜 화면은 그 폴더까지 함께 읽는다
const FOLDER = { 'orb-face-view': 'orb-face/' };
const pages = name => { const dir = FOLDER[name] || name + '/', url = new URL(dir, RENDERER); return [name + '.mjs', ...(existsSync(url) ? readdirSync(url).filter(file => file.endsWith('.mjs')).map(file => dir + file) : [])]; };
const SCREENS = ['billing-assistant-view', 'card-reconciliation', 'orb-face-view', 'orb-rooms', 'pc-fit-model', 'revenue-business', 'revenue-view', 'solio-backup-model', 'solio-bizplan-view',
  'solio-books', 'solio-brief', 'solio-byok', 'solio-feedback', 'solio-mentor-room', 'solio-mentor-view', 'solio-queue', 'solio-rooms', 'solio-today', 'subscriptions-model'];

// 주석은 화면 글이 아니니 먼저 걷는다
const bare = source => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;,{}()])\/\/.*$/gm, '$1');
/* 파일에서 한글이 든 글자만 뽑는다. 템플릿 안의 식(${…})은 비운다 */
function literals(source) {
  return [/'([^'\n]*[가-힣][^'\n]*)'/g, /"([^"\n]*[가-힣][^"\n]*)"/g, /`([^`]*[가-힣][^`]*)`/g].flatMap(re => [...bare(source).matchAll(re)].map(m => m[1].replace(/\$\{[^{}]*\}/g, '')));
}

test('the literal scan sees banned marks in every kind of quote, and never in a comment', () => {
  for (const source of ["const a = '구독 · 결제';", 'const a = "구독 · 결제";', 'const a = `구독 ${x} · 결제`;', "const a = '구독 — 결제';"]) assert.ok(literals(source).some(text => /[·—]/.test(text)), source);
  assert.deepEqual(literals("// 구독 · 결제\n/* 구독 — 결제 */\nconst a = '구독과 결제';"), ['구독과 결제']);
});

test('the earlier rooms speak in plain sentences: no middle dots or dashes on screen', () => {
  for (const name of SCREENS) {
    const found = pages(name).map(file => [file, literals(read(file))]);
    assert.ok(found.flatMap(([, texts]) => texts).length > 3, name + ': 화면 글을 뽑았다');
    for (const [file, texts] of found) assert.deepEqual(texts.filter(text => /[·—]/.test(text)), [], file);
  }
});

// 앱 이름은 「솔리오」다. 옛 이름은 설치된 앱의 신원(catalog.cjs의 제품 이름, 저장 폴더, 실행 파일)에만 남기고 사람이 읽는 글에는 쓰지 않는다
test('the app calls itself 솔리오 in what people read', () => {
  // 화면 폴더는 한글 없이 이름만 적은 글까지 통째로 본다
  const screens = readdirSync(RENDERER, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile() && /\.(?:mjs|js|html)$/.test(entry.name));
  assert.ok(screens.length > 100, '화면 파일을 읽었다');
  // 이 이름표 한 줄은 웹 계정 화면(synk.im/id)과 함께 쓴다. 앱에서는 솔리오로 바꿔 보이고, 그 화면은 account-page.test.cjs가 본다
  const shared = "platform: 'SYNK 플랫폼', world: 'SYNK LEVEL'";
  assert.deepEqual(screens.filter(entry => /SYNK (?:Platform|플랫폼)/.test(bare(readFileSync(join(entry.parentPath, entry.name), 'utf8')).replace(shared, ''))).map(entry => entry.name), []);
  for (const file of ['account-page.mjs', 'launcher.mjs', 'portal-host.mjs', 'startup-update.mjs', '../src/auth-service.cjs', '../src/connection-content.cjs']) {
    const texts = literals(read(file));
    assert.ok(texts.length > 3, file + ': 화면 글을 뽑았다');
    assert.deepEqual(texts.filter(text => /SYNK Platform|SYNK를 (?:끈|끄)/.test(text)), [], file);
  }
});

test('text buttons carry weight, not underlines', () => {
  // 직원 방의 대화 칸(office-*, off-task-more)은 유호님 계정에만 서는 방이라 여기서 보지 않는다
  for (const name of readdirSync(RENDERER).filter(file => /^(?:orb-face|solio-[\w-]+|startup-update|revenue|billing[\w-]*)\.css$/.test(file))) {
    const rules = read(name).replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) || [];
    assert.deepEqual(rules.filter(rule => /text-decoration(?:-line)?\s*:\s*underline/.test(rule) && !/off-task-more/.test(rule)).map(rule => rule.trim().slice(0, 90)), [], name);
  }
  const face = read('orb-face.css');
  for (const selector of ['#portal-entry .quiet{', '#portal-entry .reread,#portal-entry [data-billing-assistant] button{', '#portal-entry .details{']) {
    const rule = face.slice(face.indexOf(selector), face.indexOf('}', face.indexOf(selector)));
    assert.match(rule, /border-bottom:1px solid transparent/, selector);
    assert.match(rule, /font-weight:600/, selector);
  }
});

test('action buttons share one corner: only the choosing grooves, switches and bars keep round ends', () => {
  // 고르는 줄과 그 칸, 켜고 끄는 단추, 막대와 색 견본, 서재의 값 표시. 여기 없는 단추가 다시 알약이 되면 알린다
  const ROUND = /\.(?:seg|jelly|b-bar|oss-track|sbz-jelly|sbz-jel|sbz-ways|sbz-way|sdz-seg-b|sdz-switch|sf-pick|sf-jelly|fr-pick|fr-jelly|sc-jelly|ssf-jelly|ssf-swatch|wfm-tabs|wfm-track|sb-badge|ck-cta)(?![\w-])/;
  // 직원 방(ofc-*)과 그 사업계획서 방(biz-*)은 유호님 계정에만 선다
  const STAFF = /\.(?:ofc-|biz-)/;
  for (const name of readdirSync(RENDERER).filter(file => /^(?:orb-face|solio-[\w-]+|startup-update)\.css$/.test(file))) {
    const rules = read(name).replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) || [];
    const pills = rules.filter(rule => /border-radius:999px/.test(rule) && !/scrollbar/.test(rule) && !ROUND.test(rule.split('{')[0]) && !STAFF.test(rule.split('{')[0]));
    assert.deepEqual(pills.map(rule => rule.trim().slice(0, 90)), [], name);
  }
});

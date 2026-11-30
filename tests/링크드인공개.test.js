'use strict';
// 링크드인 판 닫기(tools/링크드인공개확인.js · tools/lib/링크드인공개.js, 11-29) — 시각이 지난 링크드인 판을 최근 활동의 실제 글로 닫는다.
// 임시 폴더의 가짜 저장소만 읽고 쓴다. 브라우저는 열지 않는다(--읽기파일 · 읽기함수로 읽은 글을 준다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const L = require('../tools/lib/링크드인공개.js');
const { main } = require('../tools/링크드인공개확인.js');

// 활동 번호는 앞 41비트가 밀리초다 — 시각에서 번호를 만든다
const idAt = (iso) => String((BigInt(Date.parse(iso)) << 22n) + 12345n);
const 원고 = {
  하나: '클로드에게 꽃집 홈페이지 첫 화면을 세 번 맡겨 봤습니다. 세 판 모두 같은 크림색 바탕이 나왔습니다.\n\n요청문 전문은 여기 있습니다.\nhttps://synk.im/prompts/#homepage\n\n영상의 목소리는 AI로 만들었습니다.',
  둘: '회의 녹음을 글로 남길 때마다 받아쓰기 서비스에 올리는 게 마음에 걸려서, 내 컴퓨터에서 돌려 달라고 해 봤습니다.\n\n영상의 목소리는 AI로 만들었습니다.',
  셋: '대화가 길어지면 요약 한 장을 들고 새 대화로 옮겨 봤습니다. 다시 읽는 대화가 크게 줄었습니다.\n\n영상의 목소리는 AI로 만들었습니다.',
};
// 링크드인 글 칸 글 — 이름 칸 · 머리 · 줄인 링크가 섞인다
const 칸 = (caption) => `피드 게시물\n이름 칸\n머리글 1일 •\n${caption.replace(/https?:\/\/\S+/g, 'https://lnkd.in/gAbCdEf')}\n좋아요 3`;

function 저장소(t, { eol = '\r\n' } = {}) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-li-close-test-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.mkdirSync(path.join(repo, 'tools'));
  fs.mkdirSync(path.join(repo, 'docs', '마케팅'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
    'yuhobuilds-linkedin': { platform: 'linkedin', publicUrl: 'https://www.linkedin.com/in/yuhobuilds/', egoProfile: 'Profile 18' },
    'yuho-linkedin-primary': { platform: 'linkedin', publicUrl: 'https://www.linkedin.com/in/someone/', egoProfile: 'Profile 7', dailyOff: '쉼' },
    'yuhobuilds-youtube': { platform: 'youtube', handle: '@yuhobuilds' } } }));
  const 편 = (name, account, caption, rows) => {
    const dir = path.join(repo, 'docs', '마케팅', name, '게시');
    fs.mkdirSync(path.join(dir, '05-li'), { recursive: true });
    fs.writeFileSync(path.join(dir, '05-li', '원고.json'), JSON.stringify({ caption }));
    fs.writeFileSync(path.join(dir, '준비.json'), JSON.stringify({ 브랜드: 'yuhobuilds', 판: [{ 계정: account, 시각: rows[rows.length - 1]?.시각, 원고: `docs/마케팅/${name}/게시/05-li/원고.json` }] }));
    fs.writeFileSync(path.join(dir, '게시결과.json'), JSON.stringify({ 판: rows }, null, 2).replace(/\n/g, eol) + eol);
    return path.join(dir, '게시결과.json');
  };
  return { repo, 편, accounts: JSON.parse(fs.readFileSync(path.join(repo, 'docs', '마케팅', 'sns-계정.json'), 'utf8')).accounts };
}
const 예약줄 = (시각, extra = {}) => ({ 계정: 'yuhobuilds-linkedin', 상태: '예약됨', 시각, 주소: 'https://www.linkedin.com/share/management/', 방법: 'ego', 확인: '예약함 줄', ...extra });
const NOW = Date.parse('2026-11-30T14:00:00+09:00');

test('후보 — 시각이 지났고 글 주소가 없는 대상 계정 판만 고른다(쉬는 계정 · 거둔 줄 · 이은 줄 · 아직 안 된 판 · 14일 밖은 뺀다)', (t) => {
  const s = 저장소(t);
  s.편('a', 'yuhobuilds-linkedin', 원고.하나, [예약줄('2026-11-29T21:00+09:00')]);
  s.편('b-linked', 'yuhobuilds-linkedin', 원고.둘, [예약줄('2026-11-27T21:00+09:00', { 상태: '게시됨', 주소: 'https://www.linkedin.com/feed/update/urn:li:activity:7532051267695620096/' })]);
  s.편('c-future', 'yuhobuilds-linkedin', 원고.셋, [예약줄('2026-12-02T21:00+09:00')]);
  s.편('d-held', 'yuhobuilds-linkedin', 원고.셋, [예약줄('2026-11-25T21:00+09:00'), { 계정: 'yuhobuilds-linkedin', 상태: '보류', 시각: '2026-11-25T21:00+09:00' }]);
  s.편('e-off', 'yuho-linkedin-primary', 원고.셋, [{ ...예약줄('2026-11-26T21:00+09:00'), 계정: 'yuho-linkedin-primary' }]);
  s.편('f-old', 'yuhobuilds-linkedin', 원고.셋, [예약줄('2026-11-10T21:00+09:00')]);
  s.편('g-posted-share', 'yuhobuilds-linkedin', 원고.셋, [예약줄('2026-11-28T21:00+09:00', { 상태: '게시됨' })]);
  const { 후보, 이미 } = L.후보들(s.repo, { now: NOW, accounts: s.accounts });
  assert.deepEqual(후보.map((c) => c.folder).sort(), ['a', 'g-posted-share']);
  assert.equal(이미.get('7532051267695620096'), 'b-linked yuhobuilds-linkedin');
  const a = 후보.find((c) => c.folder === 'a');
  assert.equal(a.조각.length, 2, '링크에서 끊은 두 조각');
  assert.equal(a.링크, 1);
  assert.ok(!a.조각.some((x) => /\s|https?:/.test(x)));
});

test('대조 — 줄인 링크 · 띄어쓰기가 달라도 조각이 다 있으면 잇고, 예약 번호가 같으면 그렇게 적는다', (t) => {
  const s = 저장소(t);
  s.편('a', 'yuhobuilds-linkedin', 원고.하나, [예약줄('2026-11-29T21:00+09:00', { 게시물ID: 'urn:li:ugcPost:7531592628702875648' })]);
  s.편('b', 'yuhobuilds-linkedin', 원고.둘, [예약줄('2026-11-28T21:00+09:00')]);
  const { 후보, 이미 } = L.후보들(s.repo, { now: NOW, accounts: s.accounts });
  const p1 = { id: idAt('2026-11-29T21:01:11+09:00'), urns: ['urn:li:ugcPost:7531592628702875648'], text: 칸(원고.하나).replace(/ /g, '  ') };
  const p2 = { id: idAt('2026-11-28T21:01:05+09:00'), urns: [], text: 칸(원고.둘) };
  const { 이음, 못이음 } = L.대조(후보, { 'yuhobuilds-linkedin': [p1, p2] }, 이미, { now: NOW });
  assert.deepEqual(못이음, []);
  assert.deepEqual(이음.map((m) => [m.후보.folder, m.글.id, m.같은예약번호]).sort(), [['a', p1.id, true], ['b', p2.id, false]]);
});

test('대조 — 손으로 가릴 것은 잇지 않는다: 예약 번호 다름 · 같은 원고 글 둘 · 한 글에 판 둘 · 다른 편에 이미 적힌 글', (t) => {
  const s = 저장소(t);
  s.편('ugc', 'yuhobuilds-linkedin', 원고.하나, [예약줄('2026-11-29T21:00+09:00', { 게시물ID: 'urn:li:ugcPost:1111111111111111111' })]);
  s.편('twice', 'yuhobuilds-linkedin', 원고.둘, [예약줄('2026-11-28T21:00+09:00')]);
  s.편('dup-1', 'yuhobuilds-linkedin', 원고.셋, [예약줄('2026-11-27T21:00+09:00')]);
  s.편('dup-2', 'yuhobuilds-linkedin', 원고.셋, [예약줄('2026-11-26T21:00+09:00')]);
  const { 후보 } = L.후보들(s.repo, { now: NOW, accounts: s.accounts });
  const posts = [
    { id: idAt('2026-11-29T21:01:00+09:00'), urns: ['urn:li:ugcPost:2222222222222222222'], text: 칸(원고.하나) },
    { id: idAt('2026-11-28T21:01:00+09:00'), urns: [], text: 칸(원고.둘) },
    { id: idAt('2026-11-28T22:30:00+09:00'), urns: [], text: 칸(원고.둘) },
    { id: idAt('2026-11-27T21:01:00+09:00'), urns: [], text: 칸(원고.셋) },
  ];
  const { 이음, 못이음 } = L.대조(후보, { 'yuhobuilds-linkedin': posts }, new Map(), { now: NOW });
  assert.deepEqual(이음, []);
  const why = Object.fromEntries(못이음.map((x) => [x.후보.folder, x.까닭]));
  assert.match(why.ugc, /예약 번호가 다르다/);
  assert.match(why.twice, /같은 원고 글이 2개다/);
  assert.match(why['dup-1'], /다른 판 원고로도 읽힌다\(dup-2\)/);
  assert.match(why['dup-2'], /다른 판 원고로도 읽힌다\(dup-1\)/);
  // 다른 편 게시결과에 이미 적힌 글
  s.편('taken', 'yuhobuilds-linkedin', 원고.둘, [예약줄('2026-11-28T21:00+09:00', { 상태: '게시됨', 주소: `https://www.linkedin.com/feed/update/urn:li:activity:${posts[1].id}/` })]);
  const again = L.후보들(s.repo, { now: NOW, accounts: s.accounts, 편: ['twice'] });
  const r = L.대조(again.후보, { 'yuhobuilds-linkedin': [posts[1]] }, again.이미, { now: NOW });
  assert.match(r.못이음[0].까닭, /이미 taken yuhobuilds-linkedin 줄에 적혀 있다/);
});

test('대조 — 글이 없으면 시각으로 가른다: 두 시간 안은 「아직」, 지나면 「놓침 의심」, 읽은 범위보다 옛 판은 「범위 밖」 — 편마다 같은 끝 인사만 맞는 글은 부분 일치로 치지 않는다', (t) => {
  const s = 저장소(t);
  s.편('fresh', 'yuhobuilds-linkedin', 원고.하나, [예약줄('2026-11-30T13:00+09:00')]);
  s.편('missed', 'yuhobuilds-linkedin', 원고.둘, [예약줄('2026-11-28T21:00+09:00')]);
  s.편('old', 'yuhobuilds-linkedin', 원고.셋, [예약줄('2026-11-20T21:00+09:00')]);
  const { 후보 } = L.후보들(s.repo, { now: NOW, accounts: s.accounts });
  const posts = [{ id: idAt('2026-11-27T21:01:00+09:00'), urns: [], text: '다른 글입니다. 영상의 목소리는 AI로 만들었습니다.' },
    { id: idAt('2026-11-24T21:01:00+09:00'), urns: [], text: '또 다른 글' }];
  const { 이음, 못이음 } = L.대조(후보, { 'yuhobuilds-linkedin': posts }, new Map(), { now: NOW });
  assert.deepEqual(이음, []);
  const by = Object.fromEntries(못이음.map((x) => [x.후보.folder, x]));
  assert.match(by.fresh.까닭, /아직 안 보인다/);
  assert.ok(by.missed.놓침);
  assert.doesNotMatch(by.missed.까닭, /만 맞는 글/);
  assert.match(by.old.까닭, /읽은 범위 밖이다/);
});

test('고친 줄 — 게시됨 · 글 주소 · 활동 번호 · 게시관측시각, 예약 번호는 처음게시물ID로, 이름 칸 글은 적지 않는다', () => {
  const c = { folder: 'a', account: 'yuhobuilds-linkedin', handle: 'yuhobuilds', 길이: 120, 링크: 1,
    row: 예약줄('2026-11-29T21:00+09:00', { 게시물ID: 'urn:li:ugcPost:7531592628702875648', 승인: '상시' }) };
  const id = idAt('2026-11-29T21:01:11+09:00');
  const next = L.고친줄({ 후보: c, 글: { id, urns: [], text: 칸(원고.하나) }, 조각수: 2, 예약번호: 'urn:li:ugcPost:7531592628702875648', 같은예약번호: true }, { now: NOW });
  assert.equal(next.상태, '게시됨');
  assert.equal(next.주소, `https://www.linkedin.com/feed/update/urn:li:activity:${id}/`);
  assert.equal(next.게시물ID, `urn:li:activity:${id}`);
  assert.equal(next.처음게시물ID, 'urn:li:ugcPost:7531592628702875648');
  assert.equal(next.게시관측시각, '2026-11-29T12:01:11.000Z');
  assert.equal(next.승인, '상시');
  assert.equal(next.확인, '예약함 줄');
  assert.match(next.주소확인, /조각 2\/2개\(공백 뺀 120자\)/);
  assert.match(next.주소확인, /줄인 주소/);
  assert.doesNotMatch(next.주소확인, /이름 칸|머리글/);
  assert.equal(L.활동번호(next), id);
});

test('명령 — 미리 보기는 쓰지 않고, --실행은 그 줄만 고치고 줄끝을 지킨다. 다시 돌리면 닫을 판이 없다', (t) => {
  const s = 저장소(t);
  const file = s.편('a', 'yuhobuilds-linkedin', 원고.하나, [{ 계정: 'yuhobuilds-youtube', 상태: '게시됨', 주소: 'https://www.youtube.com/watch?v=x' }, 예약줄('2026-11-29T21:00+09:00')]);
  const before = fs.readFileSync(file, 'utf8');
  const p1 = { id: idAt('2026-11-29T21:01:11+09:00'), urns: ['urn:li:ugcPost:7531592628702875648'], text: 칸(원고.하나) };
  const read = path.join(s.repo, '읽음.json');
  fs.writeFileSync(read, JSON.stringify({ 'yuhobuilds-linkedin': [p1] }));
  const lines = [];
  assert.equal(main(['--저장소', s.repo, '--읽기파일', read], { now: NOW, log: (x) => lines.push(x) }), 0);
  assert.equal(fs.readFileSync(file, 'utf8'), before, '미리 보기는 쓰지 않는다');
  assert.ok(lines.some((x) => x.startsWith('✓ a yuhobuilds-linkedin') && x.includes(p1.id)));
  assert.equal(main(['--저장소', s.repo, '--읽기파일', read, '--실행'], { now: NOW, log: (x) => lines.push(x) }), 0);
  const after = fs.readFileSync(file, 'utf8');
  assert.ok(after.includes('\r\n') && !/[^\r]\n/.test(after), 'CRLF 그대로');
  const rows = JSON.parse(after).판;
  assert.equal(rows[0].주소, 'https://www.youtube.com/watch?v=x');
  assert.equal(rows[1].주소, `https://www.linkedin.com/feed/update/urn:li:activity:${p1.id}/`);
  assert.equal(rows[1].처음게시물ID, 'urn:li:ugcPost:7531592628702875648');
  const again = [];
  let opened = false;
  assert.equal(main(['--저장소', s.repo], { now: NOW, log: (x) => again.push(x), 읽기함수: () => { opened = true; return { posts: [] }; } }), 0);
  assert.ok(!opened, '닫을 판이 없으면 브라우저를 열지 않는다');
  assert.ok(again.some((x) => x.startsWith('닫을 판 없음')));
});

test('옮긴 판 — 준비.json 시각이 게시결과 줄보다 늦으면 그 시각으로 본다: 그 전에는 놓침으로 내지 않고, 나간 뒤에는 옛 예약 번호와 견주지 않고 새 시각으로 닫는다(11-30 결제40만원)', (t) => {
  const s = 저장소(t);
  const file = s.편('moved', 'yuhobuilds-linkedin', 원고.하나, [예약줄('2026-11-21T21:00+09:00', { 게시물ID: 'urn:li:ugcPost:1111111111111111111' })]);
  const prepFile = path.join(path.dirname(file), '준비.json');
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  prep.판[0].시각 = '2026-12-05T21:00+09:00';
  fs.writeFileSync(prepFile, JSON.stringify(prep));
  // 옮긴 날 전 — 후보가 아니고 옮김으로만 보인다
  const before = L.후보들(s.repo, { now: Date.parse('2026-11-30T16:00:00+09:00'), accounts: s.accounts });
  assert.deepEqual(before.후보, []);
  assert.deepEqual(before.옮김.map((x) => [x.folder, L.kst(x.줄시각), L.kst(x.판시각)]), [['moved', '11-21 21:00', '12-05 21:00']]);
  // 옮긴 날 뒤 — 새 예약 번호가 든 글로 닫고, 시각은 준비.json 판 시각으로 적는다(옛 시각에서는 14일이 지났다)
  const later = Date.parse('2026-12-06T14:00:00+09:00');
  const { 후보, 이미 } = L.후보들(s.repo, { now: later, accounts: s.accounts });
  assert.equal(후보.length, 1);
  const p = { id: idAt('2026-12-05T21:01:00+09:00'), urns: ['urn:li:ugcPost:7533066088805203968'], text: 칸(원고.하나) };
  const { 이음, 못이음 } = L.대조(후보, { 'yuhobuilds-linkedin': [p] }, 이미, { now: later });
  assert.deepEqual(못이음, []);
  const next = L.고친줄(이음[0], { now: later });
  assert.equal(next.시각, '2026-12-05T21:00+09:00');
  assert.equal(next.처음게시물ID, 'urn:li:ugcPost:7533066088805203968');
  assert.match(next.주소확인, /옮긴 판이라 시각을 준비.json 판 시각으로 적었다\(게시결과 줄은 2026-11-21T21:00\+09:00이었다\)/);
  const lines = [];
  main(['--저장소', s.repo], { now: Date.parse('2026-11-30T16:00:00+09:00'), log: (x) => lines.push(x), 읽기함수: () => { throw new Error('열지 않는다'); } });
  assert.ok(lines.some((x) => /moved yuhobuilds-linkedin — 준비.json 판 시각 12-05 21:00으로 옮긴 판이다. 게시결과 줄은 아직 11-21 21:00이다/.test(x)));
});

test('명령 — 주인 확인이 안 되면 끝 코드 2로 멈추고 아무것도 쓰지 않는다', (t) => {
  const s = 저장소(t, { eol: '\n' });
  const file = s.편('a', 'yuhobuilds-linkedin', 원고.하나, [예약줄('2026-11-29T21:00+09:00')]);
  const before = fs.readFileSync(file, 'utf8');
  const lines = [];
  assert.equal(main(['--저장소', s.repo, '--실행'], { now: NOW, log: (x) => lines.push(x), 읽기함수: () => ({ reason: 'need_owner', where: 'login' }) }), 2);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.ok(lines.some((x) => /최근 활동을 읽지 못함\(need_owner · login\)/.test(x)));
});

test('예약 큐 — 시각이 지났는데 실제 글 주소가 없는 링크드인 판을 경고한다(이은 판 · 쉬는 계정은 뺀다)', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '예약큐-링크드인-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.writeFileSync(path.join(base, 'sns-계정.json'), JSON.stringify({ accounts: {
    'yuhobuilds-linkedin': { platform: 'linkedin', publicUrl: 'https://www.linkedin.com/in/yuhobuilds/', egoProfile: 'Profile 18' },
    'yuho-linkedin-primary': { platform: 'linkedin', publicUrl: 'https://www.linkedin.com/in/someone/', egoProfile: 'Profile 7', dailyOff: '쉼' } } }));
  const 편 = (name, account, 시각, row) => {
    const dir = path.join(base, name, '게시');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '준비.json'), JSON.stringify({ 브랜드: 'yuhobuilds', 슬롯: 시각.slice(0, 10), 성격: '상시', 제목: name, 판: [{ 계정: account, 시각 }] }));
    fs.writeFileSync(path.join(dir, '게시결과.json'), JSON.stringify({ 판: [{ 계정: account, 시각, ...row }] }));
  };
  편('li-share', 'yuhobuilds-linkedin', '2026-11-28T21:00+09:00', { 상태: '게시됨', 주소: 'https://www.linkedin.com/share/management/' });
  편('li-done', 'yuhobuilds-linkedin', '2026-11-27T21:00+09:00', { 상태: '게시됨', 주소: 'https://www.linkedin.com/feed/update/urn:li:activity:7532051267695620096/' });
  편('li-off', 'yuho-linkedin-primary', '2026-11-26T21:00+09:00', { 상태: '예약됨' });
  const r = spawnSync(process.execPath, [path.resolve(__dirname, '..', 'tools', '예약큐.js'), '--폴더', base, '--지금', '2026-11-29T14:00+09:00', '--json'],
    { encoding: 'utf8', env: { ...process.env, SYNK_QUEUE_DIR: path.join(base, '상태'), SYNK_HERMES_EXE: 'file:' + path.join(base, '보낸글.txt') } });
  assert.equal(r.status, 0, r.stderr);
  const warnings = JSON.parse(r.stdout).warnings.filter((w) => w.startsWith('링크드인 판'));
  assert.deepEqual(warnings.map((w) => w.split(' · ').pop().split(' — ')[0]), ['li-share']);
});

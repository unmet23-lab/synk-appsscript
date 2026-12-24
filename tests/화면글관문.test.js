'use strict';
// ㉓ 화면 글 관문(tools/lib/화면글관문.js) — 화면글검사.js가 낸 걸림을 고칠 것 · 확인할 것으로 매기는지, 「화면글판단」 까닭이 고칠 것을 내리는지,
// 같은 영상 · 같은 원본이면 다시 재지 않는지, 관문 밖 편은 묻지 않는지. 렌더하는 도구는 가짜로 바꿔 끼운다(실제 잼은 tests/화면글검사.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { screenTextFindings, applies, FROM, FIX_FROM } = require('../tools/lib/화면글관문.js');
const { FIX, LOOK } = require('../tools/lib/게시글규칙.js');

const 걸림 = [
  { 항목: '머묾', 초: 9.5, 끝초: 10, 글: '꽃', 잰값: 0.5, 필요: 1.2, 비: 0.42, 심함: true, 설명: '「꽃」이 9.5초에 떠 0.5초만 있다(새 글은 1.2초 넘게)' },
  { 항목: '머묾', 초: 9.5, 끝초: 10, 글: 'цэцэг', 잰값: 0.5, 필요: 1.2, 비: 0.42, 심함: true, 설명: '「цэцэг」이 9.5초에 떠 0.5초만 있다(새 글은 1.2초 넘게)' },
  { 항목: '머묾', 초: 1.9, 끝초: 2.8, 글: '개', 잰값: 0.9, 필요: 1.2, 비: 0.75, 심함: false, 설명: '「개」이 1.9초에 떠 0.9초만 있다(새 글은 1.2초 넘게)' },
  { 항목: '읽기', 초: 0, 끝초: 1.5, 글: 'Солонгост', 잰값: 1.5, 필요: 2.6, 비: 0.57, 심함: true, 설명: '긴 줄' },
  { 항목: '핵심', 초: 11.9, 끝초: 13, 글: 'САЛЮТ', 잰값: 1.1, 필요: 2.5, 비: 0.44, 심함: true, 설명: '답 · 뜻풀이 「САЛЮТ」이 1.1초만 있다' },
  { 항목: '새낱말', 초: 9.5, 끝초: 17.8, 글: '물개 · 물 · 개 · 불 · 꽃 · 불꽃 · 불꽃놀이 · 놀이 · 고기', 잰값: 9, 필요: 4, 비: 0.44, 심함: true, 설명: '가르치는 한국어 낱말이 9개다' },
];

function fixture(t, { name = 'LAB_시험_mn_20261124', prep = {} } = {}) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), '화면글관문-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const dir = path.join(repo, 'docs', '마케팅', name);
  fs.mkdirSync(path.join(dir, '게시', '01-ig-fb-mn'), { recursive: true });
  const video = path.join(dir, '게시', '01-ig-fb-mn', 'video.mp4');
  fs.writeFileSync(video, 'video');
  return { bundle: { dir, name, repo, prep: { 브랜드: 'LAB', 슬롯: FROM, ...prep } }, video };
}
const fake = (bundle, video, 결과) => (dir, files) => ({ 꼴: '화면글검사/1', 결과: files.map((f) => ({ 영상: path.relative(bundle.repo, f).split(path.sep).join('/'), 틀: 'm34-mn', 대조: { 비율: 1 }, ...결과 })) });
const codes = (fs_) => fs_.map((f) => `${f.level === FIX ? '고칠' : '확인'}:${f.code}`);

test('새 LAB 편 — 심한 머묾 · 핵심 · 새낱말은 고칠 것, 읽기와 심하지 않은 걸림은 확인할 것, 한 카드의 줄은 한 줄로', (t) => {
  const { bundle, video } = fixture(t);
  const fs_ = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림 }), save: false });
  assert.deepEqual(codes(fs_), ['고칠:screen-text-머묾', '확인:screen-text-머묾', '확인:screen-text-읽기', '고칠:screen-text-핵심', '고칠:screen-text-새낱말']);
  assert.match(fs_[0].message, /카드 「꽃」 · 「цэцэг」가 0\.5초만 있다/);
  assert.match(fs_[0].message, /「화면글판단」 \{"머묾@9\.5": "까닭"\}/);
  assert.match(fs_[4].message, /\{"새낱말": "까닭"\}/);
});

test('「화면글판단」 까닭이 있으면 고칠 것이 확인할 것으로', (t) => {
  const { bundle, video } = fixture(t, { prep: { 화면글판단: { '머묾@9.5': '꽃이 터지는 순간의 장난 글', 새낱말: '복습 편' } } });
  const fs_ = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림 }), save: false });
  const 머묾 = fs_.find((f) => f.code === 'screen-text-머묾' && /꽃/.test(f.message));
  assert.equal(머묾.level, LOOK);
  assert.match(머묾.message, /「화면글판단」: 꽃이 터지는 순간의 장난 글/);
  assert.equal(fs_.find((f) => f.code === 'screen-text-새낱말').level, LOOK);
  assert.equal(fs_.find((f) => f.code === 'screen-text-핵심').level, FIX, '까닭이 없는 항목은 그대로');
});

test(`${FIX_FROM} 앞에 만든 편과 synkbrief는 모두 확인할 것`, (t) => {
  const old = fixture(t, { name: 'LAB_시험_mn_20261121' });
  const a = screenTextFindings(old.bundle, [old.video], { run: fake(old.bundle, old.video, { 걸림 }), save: false });
  assert.equal(a.length, 5, '걸림은 그대로 나온다(한 카드는 한 줄)');
  assert.ok(a.every((f) => f.level === LOOK));
  const sb = fixture(t, { name: 'synkbrief_시험_20261125', prep: { 브랜드: 'synkbrief' } });
  const b = screenTextFindings(sb.bundle, [sb.video], { run: fake(sb.bundle, sb.video, { 걸림 }), save: false });
  assert.equal(b.length, 5);
  assert.ok(b.every((f) => f.level === LOOK));
});

test('관문 밖 — 슬롯이 FROM 앞인 편, 다른 브랜드는 묻지 않는다', (t) => {
  const early = fixture(t, { prep: { 슬롯: '2026-11-20' } });
  let called = false;
  assert.deepEqual(screenTextFindings(early.bundle, [early.video], { run: () => { called = true; return { 결과: [] }; } }), []);
  assert.equal(called, false);
  assert.equal(applies({ prep: { 브랜드: 'PULSE', 슬롯: FROM } }), false);
  assert.equal(applies({ prep: { 브랜드: 'LAB', 슬롯: '2026-11-20', 판: [{ 시각: `${FROM}T21:00:00+09:00` }] } }), true, '판 시각이 FROM 뒤면 든다');
});

test('못 잰 영상과 도구 실패는 확인할 것 한 줄', (t) => {
  const { bundle, video } = fixture(t);
  const a = screenTextFindings(bundle, [video], { run: (dir, files) => ({ 결과: files.map((f) => ({ 영상: path.relative(bundle.repo, f).split(path.sep).join('/'), 못잼: '원본을 다시 그린 그림이 영상과 안 맞는다' })) }), save: false });
  assert.deepEqual(codes(a), ['확인:screen-text-unmeasured']);
  const b = screenTextFindings(bundle, [video], { run: () => { throw new Error('브라우저가 안 붙는다'); }, save: false });
  assert.deepEqual(codes(b), ['확인:screen-text-failed']);
});

test('같은 영상이면 기록(게시/화면글검사.json)을 쓰고 다시 재지 않는다 — 영상이 바뀌면 다시 잰다', (t) => {
  const { bundle, video } = fixture(t);
  let calls = 0;
  const run = (dir, files) => { calls++; return fake(bundle, video, { 걸림: [] })(dir, files); };
  assert.deepEqual(screenTextFindings(bundle, [video], { run }), []);
  assert.deepEqual(screenTextFindings(bundle, [video], { run }), []);
  assert.equal(calls, 1);
  assert.ok(fs.existsSync(path.join(bundle.dir, '게시', '화면글검사.json')));
  fs.writeFileSync(video, 'video v2');
  screenTextFindings(bundle, [video], { run });
  assert.equal(calls, 2);
});

test('못 잰 결과 — 원본과 영상이 다름은 기록해 다시 그리지 않고, 렌더가 멈춘 것은 다음에 다시 잰다', (t) => {
  const { bundle, video } = fixture(t);
  let calls = 0;
  const 못 = (까닭) => (dir, files) => { calls++; return { 결과: files.map((f) => ({ 영상: path.relative(bundle.repo, f).split(path.sep).join('/'), 못잼: 까닭 })) }; };
  screenTextFindings(bundle, [video], { run: 못('렌더하다 멈췄다: 브라우저가 안 붙는다') });
  screenTextFindings(bundle, [video], { run: 못('렌더하다 멈췄다: 브라우저가 안 붙는다') });
  assert.equal(calls, 2, '멈춘 렌더는 다시 잰다');
  screenTextFindings(bundle, [video], { run: 못('원본을 다시 그린 그림이 영상과 안 맞는다') });
  const again = screenTextFindings(bundle, [video], { run: 못('다른 답') });
  assert.equal(calls, 3, '다름은 기록에서 읽는다');
  assert.match(again[0].message, /안 맞는다/);
});

// ── GPT 검수(screen-text-gate-20261123b)가 재현한 꼴 ──
test('GA3 — 재는 사이 영상이 바뀌면 옛 결과를 새 영상의 크기 · 시각으로 남기지 않는다', (t) => {
  const { bundle, video } = fixture(t);
  let calls = 0;
  const run = (dir, files) => { calls++; if (calls === 1) fs.writeFileSync(video, 'video replaced while measuring'); return fake(bundle, video, { 걸림: [] })(dir, files); };
  const first = screenTextFindings(bundle, [video], { run });
  assert.deepEqual(codes(first), ['확인:screen-text-unmeasured'], '재는 사이 바뀐 영상의 결과는 지금 영상에 쓰지 않는다(다시 GA8)');
  screenTextFindings(bundle, [video], { run });
  assert.equal(calls, 2, '바뀐 영상은 다음에 다시 잰다');
});

test('GA4 — 기록을 못 써도 던지지 않고 결과를 낸다', (t) => {
  const { bundle, video } = fixture(t);
  fs.mkdirSync(path.join(bundle.dir, '게시', '화면글검사.json')); // 파일 자리에 폴더 — 쓰기가 실패한다
  const fs_ = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림 }) });
  assert.ok(fs_.some((f) => f.level === FIX && f.code === 'screen-text-핵심'));
  assert.ok(fs_.some((f) => f.level === LOOK && f.code === 'screen-text-cache'), '기록을 못 쓴 것도 알린다(다시 GA5)');
});

test('GA6 — 브랜드나 판의 말이 바뀌면 기록을 다시 쓰지 않고 다시 잰다', (t) => {
  const { bundle, video } = fixture(t, { prep: { 브랜드: 'synkbrief' } });
  let calls = 0;
  const run = (dir, files) => { calls++; return fake(bundle, video, { 걸림: [] })(dir, files); };
  screenTextFindings(bundle, [video], { run });
  bundle.prep = { ...bundle.prep, 브랜드: 'LAB' };
  screenTextFindings(bundle, [video], { run });
  assert.equal(calls, 2);
  bundle.prep = { ...bundle.prep, 판: [{ 파일: 'x.mp4', 언어: 'en' }] };
  screenTextFindings(bundle, [video], { run });
  assert.equal(calls, 3);
});

test('GA7 — 한 줄로 모은 카드는 그 카드의 시각마다 까닭이 있어야 고칠 것이 내려간다', (t) => {
  const 둘 = [
    { 항목: '머묾', 초: 9.5, 끝초: 10, 글: '장식', 잰값: 0.5, 필요: 1.2, 비: 0.42, 심함: true, 설명: '「장식」 0.5초' },
    { 항목: '머묾', 초: 9.6, 끝초: 10.1, 글: '설명 글', 잰값: 0.5, 필요: 1.2, 비: 0.42, 심함: true, 설명: '「설명 글」 0.5초' },
  ];
  const one = fixture(t, { prep: { 화면글판단: { '머묾@9.5': '장식 글' } } });
  const a = screenTextFindings(one.bundle, [one.video], { run: fake(one.bundle, one.video, { 걸림: 둘 }), save: false });
  assert.equal(a[0].level, FIX, '9.6의 설명 글에는 까닭이 없다');
  assert.match(a[0].message, /"머묾@9\.5": "까닭", "머묾@9\.6": "까닭"/);
  const both = fixture(t, { prep: { 화면글판단: { '머묾@9.5': '장식 글', '머묾@9.6': '같은 장난' } } });
  assert.equal(screenTextFindings(both.bundle, [both.video], { run: fake(both.bundle, both.video, { 걸림: 둘 }), save: false })[0].level, LOOK);
});

test('도구가 그 영상의 결과를 빠뜨리면 조용히 넘기지 않고 확인할 것', (t) => {
  const { bundle, video } = fixture(t);
  const fs_ = screenTextFindings(bundle, [video], { run: () => ({ 결과: [] }), save: false });
  assert.deepEqual(codes(fs_), ['확인:screen-text-failed']);
});

test('바뀜은 LAB 새 편에서도 고칠 것이 아니다', (t) => {
  const { bundle, video } = fixture(t);
  const fs_ = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림: [{ 항목: '바뀜', 초: 2, 끝초: 3, 글: '개', 잰값: 0.5, 필요: 0.83, 비: 0.6, 심함: true, 설명: '0.5초 뒤에 또 뜬다' }] }), save: false });
  assert.deepEqual(codes(fs_), ['확인:screen-text-바뀜']);
});

// ── GPT 다시 검수(screen-text-gate-20261123c)가 재현한 꼴 ──
test('다시 GA2 — 심한 줄과 심하지 않은 줄을 모은 카드는 심한 줄의 까닭만으로 내려간다', (t) => {
  const 둘 = [
    { 항목: '머묾', 초: 11, 끝초: 11.7, 글: '앞 글', 잰값: 0.7, 필요: 1.2, 비: 0.58, 심함: true, 설명: '「앞 글」 0.7초' },
    { 항목: '머묾', 초: 11.1, 끝초: 11.84, 글: '뒤 글', 잰값: 0.74, 필요: 1.2, 비: 0.62, 심함: false, 설명: '「뒤 글」 0.74초' },
  ];
  const a = fixture(t);
  const 없음 = screenTextFindings(a.bundle, [a.video], { run: fake(a.bundle, a.video, { 걸림: 둘 }), save: false });
  assert.equal(없음.length, 1);
  assert.equal(없음[0].level, FIX);
  assert.match(없음[0].message, /{"머묾@11": "까닭"}/, '물어보는 열쇠도 심한 줄의 시각만');
  const b = fixture(t, { prep: { 화면글판단: { '머묾@11': '일부러 짧게 둔 장난' } } });
  assert.equal(screenTextFindings(b.bundle, [b.video], { run: fake(b.bundle, b.video, { 걸림: 둘 }), save: false })[0].level, LOOK);
});

test('다시 GA7 — 글 기록 빠짐 · 주입 오류 같은 못잼은 남기지 않고 다음에 다시 잰다', (t) => {
  const { bundle, video } = fixture(t);
  let calls = 0;
  const 못 = (까닭) => (dir, files) => { calls++; return { 결과: files.map((f) => ({ 영상: path.relative(bundle.repo, f).split(path.sep).join('/'), 못잼: 까닭 })) }; };
  for (const 까닭 of ['그린 100장 가운데 12장의 글 기록이 없다(처음 빠진 장 30)', '주입 스크립트가 오류를 냈다(x)', 'Remotion 부품 자리가 없다 — node tools/새편.js로']) {
    screenTextFindings(bundle, [video], { run: 못(까닭) });
  }
  screenTextFindings(bundle, [video], { run: 못('원본에서 화면 글을 하나도 못 읽었다 — 글을 그림 · 영상에 구워 넣은 편이면') });
  screenTextFindings(bundle, [video], { run: 못('다른 답') });
  assert.equal(calls, 4, '앞의 셋은 매번 다시 재고, 글을 하나도 못 읽음은 남긴다');
});

test('다시 GA8 — 크기 · 수정 시각이 같은 바꿔치기도 내용 해시로 가려 다시 잰다', (t) => {
  const { bundle, video } = fixture(t);
  let calls = 0;
  const run = (dir, files) => { calls++; return fake(bundle, video, { 걸림: [] })(dir, files); };
  screenTextFindings(bundle, [video], { run });
  const st = fs.statSync(video);
  fs.writeFileSync(video, 'VIDEO');
  fs.utimesSync(video, st.atime, st.mtime);
  assert.equal(fs.statSync(video).size, st.size);
  screenTextFindings(bundle, [video], { run });
  assert.equal(calls, 2);
});

test('3회차 GA11 — 기록에서 읽은 영상도 다른 영상을 재는 사이 바뀌면 그 결과를 쓰지 않는다', (t) => {
  const { bundle, video } = fixture(t);
  const other = path.join(bundle.dir, '게시', '01-ig-fb-mn', 'other.mp4');
  fs.writeFileSync(other, 'other');
  screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림: [] }) }); // video는 기록에 남는다
  const run = (dir, files) => { assert.deepEqual(files, [other]); fs.writeFileSync(video, 'video replaced'); return fake(bundle, video, { 걸림: [] })(dir, files); };
  const fs_ = screenTextFindings(bundle, [video, other], { run });
  assert.ok(fs_.some((f) => f.code === 'screen-text-unmeasured' && /video\.mp4/.test(f.where)));
});

test('설계 6 — 도구가 낸 원본 지문이 재기 전과 다르면(재는 사이 원본을 고침) 기록에 남기지 않는다', (t) => {
  const { bundle, video } = fixture(t);
  let calls = 0;
  const run = (dir, files) => { calls++; return { ...fake(bundle, video, { 걸림: [] })(dir, files), 원본지문: 'changed-while-measuring' }; };
  screenTextFindings(bundle, [video], { run });
  screenTextFindings(bundle, [video], { run });
  assert.equal(calls, 2);
});

// ── 이해 시험 전(11-23 유호님 「2번: 렌더 직후 먼저」) ──
const { 시험전검사 } = require('../tools/lib/화면글관문.js');
const REPO = path.resolve(__dirname, '..');
const 시험전가짜 = (결과, 셈 = { n: 0 }) => (dir, files, extra) => { 셈.n++; 셈.extra = extra; return { 꼴: '화면글검사/1', 결과: files.map((f) => ({ 영상: path.relative(REPO, f).split(path.sep).join('/'), 틀: 'm34-mn', 대조: { 비율: 1 }, ...결과 })) }; };
const 기록폴더 = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), '화면글시험전-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('이해 시험 전 — LAB 새 편은 준비.json 없이도 재고, 심한 걸림은 고칠 것 · 같은 영상은 다시 재지 않는다', (t) => {
  const { bundle, video } = fixture(t);
  fs.rmSync(path.join(bundle.dir, '게시', '01-ig-fb-mn'), { recursive: true });
  const 렌더 = path.join(bundle.dir, 'out', 'final.mp4');
  fs.mkdirSync(path.dirname(렌더), { recursive: true });
  fs.writeFileSync(렌더, 'video');
  const 셈 = { n: 0 };
  const opts = { 언어: 'mn', run: 시험전가짜({ 걸림 }, 셈), 기록폴더: 기록폴더(t) };
  const r = 시험전검사(렌더, opts);
  assert.equal(r.대상, true);
  assert.equal(r.편, bundle.dir);
  assert.deepEqual(codes(r.줄), ['고칠:screen-text-머묾', '확인:screen-text-머묾', '확인:screen-text-읽기', '고칠:screen-text-핵심', '고칠:screen-text-새낱말']);
  assert.deepEqual(셈.extra, ['--언어', 'mn']);
  시험전검사(렌더, opts);
  assert.equal(셈.n, 1);
  fs.writeFileSync(렌더, 'video v2');
  시험전검사(렌더, opts);
  assert.equal(셈.n, 2);
  void video;
});

test('이해 시험 전 — 준비.json 「화면글판단」 까닭이 있으면 고칠 것이 확인할 것으로', (t) => {
  const { bundle, video } = fixture(t);
  fs.writeFileSync(path.join(bundle.dir, '게시', '준비.json'), JSON.stringify({ 화면글판단: { '머묾@9.5': '장난 글', '핵심@11.9': '다음 장면에 다시 뜬다', 새낱말: '복습 편' } }));
  const r = 시험전검사(video, { run: 시험전가짜({ 걸림 }), 기록폴더: 기록폴더(t) });
  assert.ok(r.줄.every((x) => x.level === LOOK));
});

test('이해 시험 전 — 11-24 앞 LAB 편 · synkbrief · yuhobuilds · 편 폴더 밖 영상은 재지 않는다', (t) => {
  const 셈 = { n: 0 };
  for (const name of ['LAB_옛편_mn_20261123', 'synkbrief_새편_20261125', 'yuhobuilds_새편_20261125']) {
    const { video } = fixture(t, { name });
    assert.equal(시험전검사(video, { run: 시험전가짜({ 걸림 }, 셈), 기록폴더: 기록폴더(t) }).대상, false);
  }
  const 밖 = path.join(기록폴더(t), 'clip.mp4');
  fs.writeFileSync(밖, 'video');
  const 밖결과 = 시험전검사(밖, { run: 시험전가짜({ 걸림 }, 셈), 기록폴더: 기록폴더(t) });
  assert.equal(밖결과.대상, false);
  assert.match(밖결과.까닭, /편 폴더.* 밖 영상이라 재지 않았다/);
  assert.equal(셈.n, 0);
});

test('이해 시험 전 — 못 잰 영상 · 도구 실패는 확인할 것 한 줄이고 던지지 않는다', (t) => {
  const { video } = fixture(t);
  const 못 = 시험전검사(video, { run: 시험전가짜({ 못잼: '원본을 다시 그린 그림이 영상과 안 맞는다(맞는 장 20%)' }), 기록폴더: 기록폴더(t) });
  assert.deepEqual(codes(못.줄), ['확인:screen-text-unmeasured']);
  const 멈춤 = 시험전검사(video, { run: () => { throw new Error('렌더 멈춤'); }, 기록폴더: 기록폴더(t) });
  assert.deepEqual(codes(멈춤.줄), ['확인:screen-text-failed']);
});

// 배우는 말 칸(11-26 유호님) — 렌더한 화면 시간표로 배우는 말 한국어 글이 읽을 만큼 머무는지 잰다. 머물 시간은 만든 날에 따라 다르다(tools/lib/배움기준.js)
const 배움편 = (t, { 계획 = null, prep = {} } = {}) => {
  const f = fixture(t, { name: 'LAB_키읔_20261126', prep });
  if (계획) { fs.mkdirSync(path.join(f.bundle.dir, '영상칸'), { recursive: true }); fs.writeFileSync(path.join(f.bundle.dir, '영상칸', '계획.json'), JSON.stringify(계획)); }
  return f;
};
const ㅋ = { 말: 'ㅋㅋㅋ', 한글: 'ㅋㅋㅋ', 읽기: 'keu-keu-keu', 뜻: 'Korean “lol”', 초: 3.8, 칸: ['s5'], 음성: ['m2', 'm2b'] };
const 시간표 = (머묾) => [['ㅋㅋㅋㅋ', 4, 1.6], ['ㅋㅋㅋㅋㅋㅋㅋㅋ', 5.8, 1.6], ['ㅋㅋㅋ', 7.6, 머묾]];

test('11-26 뒤 LAB 편 — 배우는 말이 화면에 3.5초 넘게 없으면 고칠 것(키읔 3.3초), 3.5초로 잰 칸은 넘긴다', (t) => {
  const { bundle, video } = 배움편(t, { 계획: { _배우는말: [ㅋ] } });
  const 짧음 = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림: [], 시간표: 시간표(3.3) }), save: false });
  assert.deepEqual(codes(짧음), ['고칠:screen-text-배우는말']);
  assert.match(짧음[0].message, /「ㅋㅋㅋ」이 화면에 3\.3초만 있다 — 3\.5초 넘게/);
  assert.deepEqual(codes(screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림: [], 시간표: 시간표(3.5) }), save: false })), []);
});

test('배우는 말 — 기록이 없으면 고칠 것, 정지 그림 판은 준비.json 「배우는말」을 읽고, 「화면글판단」 까닭이 있으면 확인할 것', (t) => {
  const 없음 = 배움편(t);
  const r1 = screenTextFindings(없음.bundle, [없음.video], { run: fake(없음.bundle, 없음.video, { 걸림: [], 시간표: 시간표(3.6) }), save: false });
  assert.deepEqual(codes(r1), ['고칠:screen-text-배우는말']);
  assert.match(r1[0].message, /배우는 말 기록이 없다/);
  const 준비 = 배움편(t, { prep: { 배우는말: [ㅋ] } });
  assert.deepEqual(codes(screenTextFindings(준비.bundle, [준비.video], { run: fake(준비.bundle, 준비.video, { 걸림: [], 시간표: 시간표(3.6) }), save: false })), []);
  const 까닭 = 배움편(t, { prep: { 배우는말: [ㅋ], 화면글판단: { 배우는말: '노래 칸이라 박자에 맞춤' } } });
  const r3 = screenTextFindings(까닭.bundle, [까닭.video], { run: fake(까닭.bundle, 까닭.video, { 걸림: [], 시간표: 시간표(2.0) }), save: false });
  assert.deepEqual(codes(r3), ['확인:screen-text-배우는말']);
  assert.match(r3[0].message, /노래 칸이라/);
});

test('배우는 말 — 긴 글은 초당 13자로 더 두고, 화면에서 못 찾으면 확인할 것, 11-25 편은 묻지 않는다', (t) => {
  const 긴 = { 말: '드세요', 한글: '할머니, 드세요!', 읽기: 'хальмони, тысэё!', 뜻: 'Эмээ, зооглоорой! (ахмад хүнд)', 초: 3.8 };
  const { bundle, video } = 배움편(t, { 계획: { _배우는말: [긴] } });
  const r = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림: [], 시간표: [['할머니, 드세요!', 9, 3.6]] }), save: false });
  assert.deepEqual(codes(r), ['고칠:screen-text-배우는말']);
  assert.match(r[0].message, /3\.6초만 있다 — 4\.\d초 넘게/);
  const 못찾음 = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림: [], 시간표: [['할머니,', 9, 3.6], ['드세요!', 9, 3.6]] }), save: false });
  assert.deepEqual(codes(못찾음), ['확인:screen-text-배우는말']);
  const 옛 = fixture(t, { name: 'LAB_서비스_20261125' });
  assert.deepEqual(codes(screenTextFindings(옛.bundle, [옛.video], { run: fake(옛.bundle, 옛.video, { 걸림: [], 시간표: [] }), save: false })), []);
});

test('끝말 — 11-27부터 만든 LAB 편은 마지막 화면 글이 끝 2초 안까지 남아야 한다(E64 「서비스」 v7 4.6초 빈 끝)', () => {
  const { 끝말줄, END_FROM } = require('../tools/lib/화면글관문.js');
  assert.equal(END_FROM, '20261127');
  const v7 = { 시간표: [['서비스 더 주세요~!', 20.8, 2.4], ['계산서~', 23.4, 1.4], ['Your bill~ 🧾', 23.4, 1.4]] };
  const 새 = 'LAB_무엇_20261128';
  const r = 끝말줄(새, v7, {}, '화면 글', 29.4);
  assert.equal(r.length, 1);
  assert.equal(r[0].level, FIX);
  assert.match(r[0].message, /끝 4\.6초 동안 화면 글이 없다\(마지막 글 「계산서~」이 24\.8초에 사라짐\)/);
  const v8 = { 시간표: [...v7.시간표, ['서비스… 아니에요?!', 27.8, 2.6], ['It’s not free?! 😳', 27.8, 2.6]] };
  assert.deepEqual(끝말줄(새, v8, {}, '화면 글', 30.4), []);
  // 끝에 앞서 배운 말을 다시 띄운 편 — 새 글만 남는 시간표에는 없고 끝글에 있다(12-04 「하얘졌어」 끝 까몽)
  const 다시 = { 시간표: [['머릿속이 하얘졌어…', 18.2, 4.6], ['…너도 그래?', 29.2, 2.5]], 끝글: ['머릿속이 하얘졌어…', 32.5, 1.7] };
  assert.deepEqual(끝말줄(새, 다시, {}, '화면 글', 34.2), []);
  assert.equal(끝말줄(새, { 시간표: 다시.시간표 }, {}, '화면 글', 34.2).length, 1); // 끝글이 없는 옛 기록은 예전처럼 건다
  const 까닭 = 끝말줄(새, v7, { 화면글판단: { 끝말: '끝 화면이 로고 그림' } }, '화면 글', 29.4);
  assert.equal(까닭[0].level, LOOK);
  assert.match(까닭[0].message, /로고 그림/);
  assert.deepEqual(끝말줄('LAB_서비스_20261125', v7, {}, '화면 글', 29.4), []); // 앞에 만든 편은 묻지 않는다
  assert.deepEqual(끝말줄('synkbrief_무엇_20261128', v7, {}, '화면 글', 29.4), []);
  assert.deepEqual(끝말줄(새, { 못잼: '원본 없음' }, {}, '화면 글', 29.4), []);
  assert.deepEqual(끝말줄(새, v7, {}, '화면 글', 0), []); // 길이를 못 읽으면 묻지 않는다
});

// ── 자막튐(12-03, 권고) — 영상마다 확인할 것 한 줄, 고칠 것은 늘지 않는다 ──
test('자막튐은 영상마다 확인할 것 한 줄(막지 않음) — 「화면글판단」 {"자막튐": "까닭"}이면 까닭을 붙이고, 옛 기록(자막튐 칸 없음)은 조용하다', (t) => {
  const { 결과줄, 자막튐줄 } = require('../tools/lib/화면글관문.js');
  const 튐 = [{ 초: 5, 앞초: 2.5, 글: '찍어 주셔서 감사해요!', 앞글: '한 번만 더', 앞y: 1228, y: 1000, 차: 228 }, { 초: 9.2, 앞초: 7.5, 글: '가', 앞글: '나', 앞y: 1000, y: 1228, 차: 228 }];
  const { bundle, video } = fixture(t);
  const fs_ = screenTextFindings(bundle, [video], { run: fake(bundle, video, { 걸림: [], 낱말: [], 핵심: [], 자막튐: 튐 }), save: false });
  assert.deepEqual(codes(fs_), ['확인:screen-text-자막튐']);
  assert.match(fs_[0].message, /아래 자막 높이가 2번 120px 넘게 튄다\(5\.0초 1228→1000px · 9\.2초 1000→1228px\)/);
  assert.match(fs_[0].message, /슬롭 점검표 44/);
  // 기존 걸림 등급은 그대로 — 자막튐 줄만 뒤에 더해진다
  const 섞임 = 결과줄({ 걸림, 자막튐: 튐 }, {}, true, '화면 글');
  assert.deepEqual(codes(섞임), [...codes(결과줄({ 걸림 }, {}, true, '화면 글')), '확인:screen-text-자막튐']);
  assert.match(자막튐줄({ 자막튐: 튐 }, { 화면글판단: { 자막튐: '말풍선을 말한 사람 곁에 다는 편' } }, '화면 글')[0].message, /「화면글판단」: 말풍선을 말한 사람 곁에/);
  assert.deepEqual(자막튐줄({ 걸림: [] }, {}, '화면 글'), [], '옛 기록에는 자막튐 칸이 없다');
});

test('12-07 이후 LAB 편 — 배우는 말 최소 머묾이 2.0초로 완화된다(초당 13자 읽기 시간은 유지)', (t) => {
  const 짧은말 = { 말: '잠깐만', 한글: '잠깐만!', 읽기: 'жамкканман', 뜻: 'Түр хүлээ!', 초: 2.2, 칸: ['s3'], 음성: ['m1'] };
  const f = fixture(t, { name: 'LAB_완화_mn_20261207' });
  fs.mkdirSync(path.join(f.bundle.dir, '영상칸'), { recursive: true });
  fs.writeFileSync(path.join(f.bundle.dir, '영상칸', '계획.json'), JSON.stringify({ _배우는말: [짧은말] }));
  assert.deepEqual(codes(screenTextFindings(f.bundle, [f.video], { run: fake(f.bundle, f.video, { 걸림: [], 시간표: [['잠깐만!', 5, 2.1]] }), save: false })), []);
  const 너무짧음 = screenTextFindings(f.bundle, [f.video], { run: fake(f.bundle, f.video, { 걸림: [], 시간표: [['잠깐만!', 5, 1.8]] }), save: false });
  assert.deepEqual(codes(너무짧음), ['고칠:screen-text-배우는말']);
  assert.match(너무짧음[0].message, /1\.8초만 있다 — 2초 넘게/);
  // 초당 13자 읽기 시간은 12-07 이후에도 유지된다(34자 ÷ 13 = 2.6초 필요 → 2.2초는 걸림)
  const 긴말 = { 말: '잘먹었어', 한글: '잘 먹었어!', 읽기: 'жал могоссо!', 뜻: 'Сайхан хооллолоо!', 초: 2.2, 칸: ['s3'], 음성: ['m1'] };
  fs.writeFileSync(path.join(f.bundle.dir, '영상칸', '계획.json'), JSON.stringify({ _배우는말: [긴말] }));
  const 읽기부족 = screenTextFindings(f.bundle, [f.video], { run: fake(f.bundle, f.video, { 걸림: [], 시간표: [['잘 먹었어!', 5, 2.2]] }), save: false });
  assert.deepEqual(codes(읽기부족), ['고칠:screen-text-배우는말']);
  assert.match(읽기부족[0].message, /2\.2초만 있다 — 2\.[67]초 넘게/);
});

test('12-15 이후 LAB 편 — 세 줄 가운데 가장 긴 줄만 초당 13자로 재고 1.8초를 넘기면 된다. 굽기 전 점검과 같은 값이다', (t) => {
  // 「어떻게 오셨어요」(12-19)는 세 줄을 더하면 3.9초가 필요했다. 칸은 3.5초를 넘길 수 없으니 규칙대로 만들어도 늘 막혔다
  const 말 = { 말: '어떻게 오셨어요', 한글: '어떻게 오셨어요?', 읽기: 'от-то-ке о-щёс-со-ё?', 뜻: 'Ямар хэргээр ирсэн бэ?', 초: 3.5, 칸: ['s7'], 음성: ['s7'] };
  const f = fixture(t, { name: 'LAB_어떻게_mn_20261219', prep: { 배우는말: [말] } });
  const 재기 = (초) => screenTextFindings(f.bundle, [f.video], { run: fake(f.bundle, f.video, { 걸림: [], 시간표: [['어떻게 오셨어요?', 9, 초]] }), save: false });
  assert.deepEqual(codes(재기(3.4)), []);
  assert.deepEqual(codes(재기(1.8)), []);
  assert.deepEqual(codes(재기(1.6)), ['고칠:screen-text-배우는말']);
  assert.match(재기(1.6)[0].message, /1\.6초만 있다 — 1\.8초 넘게/);
  // 가장 긴 줄이 34자면 2.6초가 필요하다
  말.뜻 = 'Та ямар ажлаар энд ирсэн юм бэ дээ';
  assert.match(재기(2.2)[0].message, /2\.2초만 있다 — 2\.6초 넘게/);
});

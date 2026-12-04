'use strict';
// 판본 영상 들이기(tools/판본영상들이기.js) — 회차 사본에 공용 작업본의 git 밖 판본 영상 · 표지를 복사한다(덮지 않는다 · 지우지 않는다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 들이기 } = require('../tools/판본영상들이기.js');

const TOOL = path.join(__dirname, '..', 'tools', '판본영상들이기.js');
const PIECE = path.join('docs', '마케팅', 'LAB_가_mn_20261031');

function 자리() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '판본영상-'));
  const 공용 = path.join(base, '공용');
  const 사본 = path.join(base, '사본');
  const put = (root, rel, text, mtime) => {
    const f = path.join(root, PIECE, '게시', '판본', rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
    if (mtime) fs.utimesSync(f, mtime, mtime);
    return f;
  };
  fs.mkdirSync(path.join(사본, PIECE), { recursive: true });
  return { base, 공용, 사본, put };
}

test('공용 작업본의 판본 영상 · 표지를 사본의 같은 자리로 — 수정 시각은 원본대로', () => {
  const { base, 공용, 사본, put } = 자리();
  try {
    const when = new Date('2026-11-12T03:04:05Z');
    put(공용, 'US/video.mp4', '미국 영상', when);
    put(공용, 'US/cover.png', '미국 표지', when);
    put(공용, 'MN/video.mp4', '몽골 영상', when);
    put(공용, 'US/글.json', '{"git":"안"}');
    put(공용, 'US/낯선파일.mov', '들이지 않는 것');
    put(공용, '_임시/video.mp4', '키 꼴이 아닌 폴더');
    const r = 들이기(사본, 공용, PIECE);
    assert.equal(r.편, 'docs/마케팅/LAB_가_mn_20261031');
    assert.deepEqual(r.들임, ['MN/video.mp4', 'US/video.mp4', 'US/cover.png']);
    assert.equal(r.있음, 0);
    assert.equal(r.바이트, Buffer.byteLength('미국 영상') + Buffer.byteLength('미국 표지') + Buffer.byteLength('몽골 영상'));
    const got = path.join(사본, PIECE, '게시', '판본', 'US', 'video.mp4');
    assert.equal(fs.readFileSync(got, 'utf8'), '미국 영상');
    assert.equal(fs.statSync(got).mtime.toISOString(), when.toISOString());
    assert.ok(!fs.existsSync(path.join(사본, PIECE, '게시', '판본', 'US', '글.json')));
    assert.ok(!fs.existsSync(path.join(사본, PIECE, '게시', '판본', 'US', '낯선파일.mov')));
    assert.ok(!fs.existsSync(path.join(사본, PIECE, '게시', '판본', '_임시')));
    assert.ok(!fs.readdirSync(path.join(사본, PIECE, '게시', '판본', 'US')).some((f) => f.endsWith('.들이는중')));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('사본에 이미 있는 파일은 덮지 않는다 — 이 회차가 방금 구운 판일 수 있다', () => {
  const { base, 공용, 사본, put } = 자리();
  try {
    put(공용, 'BR/video.mp4', '공용의 옛 판');
    put(공용, 'BR/cover.png', '공용 표지');
    put(사본, 'BR/video.mp4', '사본에서 방금 구운 판');
    const r = 들이기(사본, 공용, PIECE);
    assert.deepEqual(r.들임, ['BR/cover.png']);
    assert.equal(r.있음, 1);
    assert.equal(fs.readFileSync(path.join(사본, PIECE, '게시', '판본', 'BR', 'video.mp4'), 'utf8'), '사본에서 방금 구운 판');
    assert.equal(fs.readFileSync(path.join(공용, PIECE, '게시', '판본', 'BR', 'video.mp4'), 'utf8'), '공용의 옛 판');
    const again = 들이기(사본, 공용, PIECE);
    assert.deepEqual(again.들임, []);
    assert.equal(again.있음, 2);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('공용 작업본에서 부르면 · 공용에 판본 폴더가 없으면 들이지 않고 까닭을 준다, 사본 밖 폴더는 거절', () => {
  const { base, 공용, 사본, put } = 자리();
  try {
    put(공용, 'US/video.mp4', '영상');
    assert.equal(들이기(공용, 공용, PIECE).까닭, '공용 작업본이라 들일 것이 없다');
    assert.equal(들이기(사본, 공용, path.join('docs', '마케팅', 'LAB_없는편_mn_20261101')).까닭, '공용 작업본에 그 편의 판본 폴더가 없다');
    assert.throws(() => 들이기(사본, 공용, path.join('..', '공용', PIECE)), /이 사본 안의 편 폴더가 아니다/);
    assert.throws(() => 들이기(사본, 공용, '.'), /이 사본 안의 편 폴더가 아니다/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('명령줄 — 편 여럿 · --json · 인자 없으면 종료 2', () => {
  const { base, 공용, 사본, put } = 자리();
  try {
    put(공용, 'US/video.mp4', '영상');
    const run = (...args) => spawnSync(process.execPath, [TOOL, ...args, '--저장소', 사본, '--공용', 공용], { encoding: 'utf8' });
    const text = run(PIECE, path.join('docs', '마케팅', 'LAB_없는편_mn_20261101'));
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /LAB_가_mn_20261031: 들임 1\(0\.0MB\) · 이미 있음 0 — US/);
    assert.match(text.stdout, /LAB_없는편_mn_20261101: 공용 작업본에 그 편의 판본 폴더가 없다/);
    const json = run(PIECE, '--json');
    assert.equal(json.status, 0, json.stderr);
    const parsed = JSON.parse(json.stdout);
    assert.equal(parsed.편[0].있음, 1);
    assert.deepEqual(parsed.편[0].들임, []);
    assert.equal(run().status, 2);
    assert.equal(run(path.join('..', '바깥')).status, 2);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// 12-05 — 12-03부터 LAB 편 폴더의 새 jpg · wav(인사 그림 · 목소리 · pop.wav)도 git 밖이다. 사본에 없으면 판본 회차가 인사를 켠 판본을 구울 수 없다
test('git 밖 원본 미디어(12-05) — 인사 그림 · 목소리 · pop.wav · public 바로 아래 영상까지 들이고, 코드 · 글 · 사본에 있는 파일은 건드리지 않는다', () => {
  const { base, 공용, 사본 } = 자리();
  try {
    const when = new Date('2026-12-04T13:00:00Z');
    const 쓰기 = (root, rel, text) => {
      const f = path.join(root, PIECE, ...rel.split('/'));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, text);
      fs.utimesSync(f, when, when);
      return f;
    };
    for (const root of [공용, 사본]) {
      쓰기(root, '판본지도.json', JSON.stringify({ 꼴: '판본지도/1', 틀: '이야기', 판본폴더: 'remotion/src/film/판본', 줄: [{ id: 'hook', 칸: '머리', 값: 'hook' }] }));
      쓰기(root, 'remotion/src/film/판본/VN.json', '{"hello":"Xin chào,"}');
    }
    쓰기(공용, 'remotion/public/greet/VN.jpg', '베트남 인사 그림');
    쓰기(공용, 'remotion/public/greet/VN.wav', '베트남 인사 목소리');
    쓰기(공용, 'remotion/public/greet/pop.wav', '공용 pop');
    쓰기(공용, 'remotion/public/move.mp4', '노래 편 움직임');
    쓰기(공용, 'remotion/src/film/배경.png', 'src 안의 그림');
    쓰기(공용, 'remotion/public/greet/메모.txt', '미디어가 아니다');
    쓰기(공용, 'remotion/src/film/새틀.tsx', '// 공용에만 있는 코드');
    쓰기(공용, 'remotion/public/node_modules/x.png', '건너뛰는 폴더');
    쓰기(사본, 'remotion/public/greet/pop.wav', '사본 pop');
    const r = 들이기(사본, 공용, PIECE);
    assert.deepEqual(r.들임, ['greet/VN.jpg', 'greet/VN.wav', 'move.mp4', 'remotion/src/film/배경.png']);
    assert.equal(r.있음, 1, '사본에 있던 pop.wav');
    assert.equal(r.까닭, undefined);
    const got = (rel) => path.join(사본, PIECE, ...rel.split('/'));
    assert.equal(fs.readFileSync(got('remotion/public/greet/VN.jpg'), 'utf8'), '베트남 인사 그림');
    assert.equal(fs.statSync(got('remotion/public/greet/VN.wav')).mtime.toISOString(), when.toISOString());
    assert.equal(fs.readFileSync(got('remotion/public/greet/pop.wav'), 'utf8'), '사본 pop', '사본에 있는 파일은 덮지 않는다');
    for (const rel of ['remotion/public/greet/메모.txt', 'remotion/src/film/새틀.tsx', 'remotion/public/node_modules/x.png']) assert.ok(!fs.existsSync(got(rel)), rel);
    assert.equal(fs.readFileSync(path.join(공용, PIECE, 'remotion', 'public', 'greet', 'pop.wav'), 'utf8'), '공용 pop', '공용 작업본에는 쓰지 않는다');
    // 들인 뒤 렌더 관문의 빠진미디어는 비고, 다시 돌려도 들일 것이 없다
    const 잇기 = require('../tools/lib/판본잇기.js');
    assert.deepEqual(잇기.빠진미디어(path.join(사본, PIECE), 잇기.지도읽기(path.join(사본, PIECE)).지도, path.join(공용, PIECE)), []);
    assert.deepEqual(들이기(사본, 공용, PIECE).들임, []);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('편 전체를 영상으로 만든 LAB 편 — remotion/public/vid의 영상 칸 원천도 들인다(판본 폴더가 아직 없어도)', () => {
  const { base, 공용, 사본 } = 자리();
  try {
    const when = new Date('2026-11-25T05:00:00Z');
    const vid = (root, name, text) => {
      const f = path.join(root, PIECE, 'remotion', 'public', 'vid', name);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, text);
      fs.utimesSync(f, when, when);
      return f;
    };
    vid(공용, 's1.mp4', '샷 하나');
    vid(공용, 's2.mp4', '샷 둘');
    vid(공용, '메모.txt', '들이지 않는 것');
    vid(사본, 's2.mp4', '사본에서 방금 고른 판');
    const r = 들이기(사본, 공용, PIECE);
    assert.deepEqual(r.들임, ['vid/s1.mp4']);
    assert.equal(r.있음, 1);
    assert.equal(r.까닭, undefined);
    const got = path.join(사본, PIECE, 'remotion', 'public', 'vid');
    assert.equal(fs.readFileSync(path.join(got, 's1.mp4'), 'utf8'), '샷 하나');
    assert.equal(fs.readFileSync(path.join(got, 's2.mp4'), 'utf8'), '사본에서 방금 고른 판');
    assert.equal(fs.statSync(path.join(got, 's1.mp4')).mtime.toISOString(), when.toISOString());
    assert.ok(!fs.existsSync(path.join(got, '메모.txt')));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

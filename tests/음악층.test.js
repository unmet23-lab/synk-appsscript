'use strict';

// ⑲ 배경음 층(tools/lib/음악층관문.js · tools/음악층.js) — 렌더 없이 판정만 본다. 칸 줄은 11-08 LAB 두 편을 음악만 렌더해 잰 실측이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 관문 = require('../tools/lib/음악층관문.js');
const 도구 = require('../tools/음악층.js');

// 춥다차갑다(11-08 21:00) 음악만 — 4초 얼음 · 10.5초 찬바람에 일부러 낮춤, 12.5초에 0.5초 돌아온 뒤 13~14초 곡(밝은_052 16초부터) 빈 마디, 17초 끝 얼음
const 춥다 = [-49, -34, -37, -33, -38, -39, -33, -35, -33, -37, -38, -33, -36, -33, -37, -37, -47, -50, -49, -53, -53, -48, -39, -33, -38, -37, -33, -34, -33, -40, -37, -33, -35, -33, -38, -35, -33, -36, -33, -41, -36, -34, -48, -45, -55, -48, -46, -48, -45, -48, -39, -33, -44, -43, -50, -46, -32, -34, -34, -34, -38, -32, -37, -33, -34, -33, -33, -35, -45, -49, -53, -43, -39, -35, -33, -36, -33, -42];
// 잘하고있어(11-08 21:00) 음악만 — 첫 3초는 초침뿐(음악 없음), 6~8초 첫 장에서 낮춤 + 합성 피아노가 듬성한 마디
const 잘하고 = [-180, -180, -180, -180, -180, -180, -180, -180, -180, -180, -180, -180, -54, -42, -38, -28, -26, -25, -26, -24, -26, -32, -33, -27, -36, -41, -29, -27, -32, -38, -32, -36, -31, -33, -29, -30, -34, -27, -28, -33, -38, -22, -26, -31, -28, -25, -26, -26, -23, -24, -29, -34, -24, -30, -34, -23, -22, -26, -31, -22, -24, -20, -22, -20, -25, -30, -26, -27, -32, -37, -22, -27, -36];

test('꺼짐찾기: 유호님이 들은 자리를 다 잡는다 — 잠깐 돌아왔다 곡 빈 마디로 다시 꺼진 3.5초는 한 자리로', () => {
  assert.deepEqual(관문.꺼짐찾기(춥다).map((z) => `${z.시작}~${z.끝}`), ['4~5.5', '10.5~14', '17~17.75']);
  assert.deepEqual(관문.꺼짐찾기(잘하고).map((z) => `${z.시작}~${z.끝}`), ['0.5~3.75', '6~8']);
  assert.equal(관문.꺼짐찾기(잘하고)[0].깊이, 99, '소리가 아예 없으면 99');
});

test('꺼짐찾기: 얕게만 낮은 곡의 조용한 마디 · 0.75초보다 짧은 꺼짐 · 처음과 끝은 꺼짐이 아니다', () => {
  const 고른 = Array(40).fill(-20);
  const 얕은 = 고른.map((v, i) => (i >= 10 && i < 20 ? -28 : v)); // 2.5초 동안 8dB — 10dB 넘게 꺼진 칸이 없다
  assert.deepEqual(관문.꺼짐찾기(얕은), []);
  const 짧은 = 고른.map((v, i) => (i === 10 || i === 11 ? -40 : v)); // 0.5초
  assert.deepEqual(관문.꺼짐찾기(짧은), []);
  const 끝 = 고른.map((v, i) => (i >= 37 ? -60 : v)); // 끝 0.75초 페이드
  assert.deepEqual(관문.꺼짐찾기(끝), []);
});

test('재기: 음악 가운데 · 전체 가운데 · 바닥차를 남긴다', () => {
  const r = 관문.재기(춥다, 춥다.map((v) => v + 13));
  assert.equal(r.바닥차, 13);
  assert.equal(r.꺼짐.length, 3);
  assert.equal(r.길이, 춥다.length * 0.25);
});

function 편(name, prep, 음악층, { bgm = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '음악층시험-'));
  const 편폴더 = path.join(dir, name);
  fs.mkdirSync(path.join(편폴더, '게시'), { recursive: true });
  if (bgm) { fs.mkdirSync(path.join(편폴더, 'remotion', 'public', 'sfx'), { recursive: true }); fs.writeFileSync(path.join(편폴더, 'remotion', 'public', 'sfx', 'bgm.wav'), ''); }
  if (음악층) fs.writeFileSync(path.join(편폴더, '게시', '음악층.json'), JSON.stringify(음악층));
  return { bundle: { dir: 편폴더, name, prep }, 지우기: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const 레벨 = (fs_) => fs_.map((f) => `${f.level}:${f.code}`);

test('⑲ 판정: 11-09부터 만든 편은 잰 기록이 있어야 하고, 꺼짐은 판단이 없으면 고칠 것 · 있으면 확인할 것', () => {
  const 꺼짐 = { 만든때: new Date(Date.now() + 60_000).toISOString(), 꺼짐: [{ 시작: 13, 끝: 14, 깊이: 15 }], 낮음: [], 바닥차: 4 };
  const cases = [
    [편('LAB_새편_20261109', {}, null), ['고칠 것:music-layer-missing']],
    [편('LAB_옛편_20261107', {}, null), []],
    [편('LAB_못함_20261109', { 음악층못함: '진행자 편 — 음악을 ffmpeg로 깜' }, null), ['확인할 것:music-layer-skipped']],
    [편('LAB_꺼짐_20261109', {}, 꺼짐), ['고칠 것:music-layer-drop']],
    [편('LAB_판단_20261109', { 음악꺼짐판단: '얼음 0.5초 — 바람 소리 바닥 깔림' }, 꺼짐), ['확인할 것:music-layer-drop']],
    [편('LAB_바닥_20261109', {}, { ...꺼짐, 꺼짐: [], 바닥차: 13 }), ['확인할 것:music-layer-low']],
    [편('LAB_음악없음_20261109', {}, null, { bgm: false }), []],
  ];
  try {
    for (const [c, 기대] of cases) assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [])), 기대, c.bundle.name);
  } finally { for (const [c] of cases) c.지우기(); }
});

test('⑲ 판정: 잰 뒤 영상이 바뀌면 다시 재라고 한다', () => {
  const c = 편('LAB_늦은편_20261109', {}, { 만든때: '2026-11-08T00:00:00Z', 꺼짐: [], 낮음: [], 바닥차: 3 });
  try {
    const 영상 = path.join(c.bundle.dir, '게시', 'video.mp4');
    fs.writeFileSync(영상, 'x');
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [영상])), ['고칠 것:music-layer-stale']);
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [])), []);
  } finally { c.지우기(); }
});

test('⑲ 판정: 입력지문이 같으면 음량 마감·그림 교체로 영상이 새로 쓰여도 통과하고, 소리·장면 코드가 바뀌면 다시 잰다', () => {
  const c = 편('LAB_지문편_20261201', {}, null);
  try {
    const src = path.join(c.bundle.dir, 'remotion', 'src');
    const img = path.join(c.bundle.dir, 'remotion', 'public', 'img');
    const bgm = path.join(c.bundle.dir, 'remotion', 'public', 'sfx', 'bgm.wav');
    const film = path.join(src, 'Film.tsx');
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(img, { recursive: true });
    fs.writeFileSync(bgm, 'bgm-v1');
    fs.writeFileSync(path.join(img, 'bg.png'), 'img-v1');
    fs.writeFileSync(film, 'export const Film = () => null;\n');
    const 지문 = 관문.소리입력지문(c.bundle.dir);
    assert.match(지문, /^[a-f0-9]{64}$/);
    fs.writeFileSync(path.join(c.bundle.dir, '게시', '음악층.json'), JSON.stringify({
      만든때: '2026-11-08T00:00:00Z', 입력지문: 지문, 꺼짐: [], 낮음: [], 바닥차: 3,
    }));
    const 영상 = path.join(c.bundle.dir, '게시', 'video.mp4');
    fs.writeFileSync(영상, 'remuxed-video');
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [영상])), []);
    fs.writeFileSync(path.join(img, 'bg.png'), 'img-v2');
    assert.equal(관문.소리입력지문(c.bundle.dir), 지문, '그림 파일만 바뀌면 소리 입력 지문은 같다');
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [영상])), []);
    fs.writeFileSync(bgm, 'bgm-v2');
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [영상])), ['고칠 것:music-layer-stale']);
    fs.writeFileSync(bgm, 'bgm-v1');
    fs.writeFileSync(film, 'export const Film = () => 1;\n');
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [영상])), ['고칠 것:music-layer-stale']);
  } finally { c.지우기(); }
});

test('음악층 도구: 인자 · 첫 컴포지션(scene 뺌)', () => {
  assert.deepEqual(도구.인자(['--편', 'x', '--comp', 'e31-en', '--남김']), { 편: 'x', comp: 'e31-en', 남김: true, json: false });
  assert.throws(() => 도구.인자([]), /사용/);
  assert.throws(() => 도구.인자(['--편', 'x', '--모름']), /모르는 인자/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '음악층root-'));
  try {
    const root = path.join(dir, 'Root.tsx');
    fs.writeFileSync(root, '<Composition id="m33-scene" /><Composition id="m33" />');
    assert.equal(도구.첫컴포지션(root), 'm33');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// 12-04 경량화 ① — 잰 기록이 없거나 낡았으면 tools/음악층.js를 한 번 돌려 새로 잰 뒤 같은 판정. 시험은 autoRun을 바꿔 끼운다(실제 렌더 없음)
test('⑲ 자동 갱신: 없거나 낡은 기록은 새로 재고 같은 판정 — 꺼짐은 그대로 고칠 것, 실패하면 예전 고칠 것 글 그대로(까닭은 알림으로만)', () => {
  const 새기록 = (dir, extra = {}) => fs.writeFileSync(path.join(dir, '게시', '음악층.json'), JSON.stringify({ 만든때: new Date(Date.now() + 60_000).toISOString(), 입력지문: 관문.소리입력지문(dir), 꺼짐: [], 낮음: [], 바닥차: 3, ...extra }));
  const 돌림 = (bundle, autoRun, opts = {}) => {
    const 알림 = [];
    const 불림 = [];
    const out = 관문.musicLayerFindings(bundle, opts.videos || [], { autoRefresh: true, autoRun: (d) => { 불림.push(d); return autoRun(d); }, onAutoRefresh: (x) => 알림.push(x), ...opts });
    return { 줄: 레벨(out), 글: out.map((f) => f.message), 알림, 불림 };
  };
  const cases = [];
  const 만들기 = (...a) => { const c = 편(...a); cases.push(c); return c; };
  try {
    // 성공 — 없던 기록을 새로 재면 통과(꺼짐 없음 → 음악층.js 끝 코드 0)
    const a = 만들기('LAB_자동성공_20261204', {}, null);
    const ra = 돌림(a.bundle, (d) => { 새기록(d); return { status: 0 }; });
    assert.deepEqual(ra.줄, []);
    assert.deepEqual(ra.불림, [a.bundle.dir]);
    assert.deepEqual(ra.알림.map((x) => [x.attempted, x.ok]), [[true, true]]);
    // 꺼짐이 있으면 음악층.js는 끝 코드 1로 끝나지만 기록은 남는다 — 실행 완료로 보고 꺼짐은 예전처럼 고칠 것
    const b = 만들기('LAB_자동꺼짐_20261204', {}, null);
    const rb = 돌림(b.bundle, (d) => { 새기록(d, { 꺼짐: [{ 시작: 3, 끝: 4.5, 깊이: 14 }], 낮음: [{ 시작: 8, 끝: 10 }], 바닥차: 13 }); return { status: 1 }; });
    assert.deepEqual(rb.줄, ['고칠 것:music-layer-drop', '확인할 것:music-layer-dip', '확인할 것:music-layer-low']);
    assert.equal(rb.알림[0].ok, true);
    // 낡은 기록(영상이 더 새로움)도 다시 잰다
    const c = 만들기('LAB_자동낡음_20261204', {}, { 만든때: '2026-11-08T00:00:00Z', 꺼짐: [], 낮음: [], 바닥차: 3 });
    const 영상 = path.join(c.bundle.dir, '게시', 'video.mp4');
    fs.writeFileSync(영상, 'x');
    const rc = 돌림(c.bundle, (d) => { 새기록(d); return { status: 0 }; }, { videos: [영상] });
    assert.deepEqual(rc.줄, []);
    assert.equal(rc.불림.length, 1);
    // 실패 — 오류 끝 코드 · 던짐 · 돌렸는데 파일 없음 · 새 기록도 낡음: 예전과 한 글자도 같은 고칠 것, 까닭은 onAutoRefresh로만
    const 없음글 = '음악만 잰 기록이 없다(11-09부터 만든 편) — node tools/음악층.js --편 <편 폴더>. 못 재면 준비.json 「음악층못함」에 까닭';
    const d = 만들기('LAB_자동실패_20261204', {}, null);
    const rd = 돌림(d.bundle, () => ({ status: 2, stderr: '첫 줄\nRemotion 렌더 실패' }));
    assert.deepEqual(rd.줄, ['고칠 것:music-layer-missing']);
    assert.equal(rd.글[0], 없음글);
    assert.deepEqual(rd.알림.map((x) => [x.attempted, x.ok]), [[true, false]]);
    assert.equal(rd.알림[0].reason, '끝 코드 2 — Remotion 렌더 실패');
    const rd2 = 돌림(d.bundle, () => { throw new Error('spawn ENOENT'); });
    assert.equal(rd2.글[0], 없음글);
    assert.equal(rd2.알림[0].reason, 'spawn ENOENT');
    assert.ok(rd2.알림[0].error instanceof Error);
    const rd3 = 돌림(d.bundle, () => ({ status: 0 }));
    assert.deepEqual(rd3.줄, ['고칠 것:music-layer-missing']);
    assert.equal(rd3.글[0], 없음글);
    assert.match(rd3.알림[0].reason, /게시\/음악층\.json이 없거나 깨졌다/);
    const e = 만들기('LAB_자동여전히낡음_20261204', {}, { 만든때: '2026-11-08T00:00:00Z', 꺼짐: [], 낮음: [], 바닥차: 3 });
    const 영상e = path.join(e.bundle.dir, '게시', 'video.mp4');
    fs.writeFileSync(영상e, 'x');
    const re = 돌림(e.bundle, () => ({ status: 0 }), { videos: [영상e] });   // 아무것도 안 쓰고 0 — 기록은 여전히 낡음
    assert.deepEqual(re.줄, ['고칠 것:music-layer-stale']);
    assert.equal(re.글[0], '음악층을 잰 뒤 영상이 바뀌었다(video.mp4) — 다시 잰다');
    // 아무것도 안 쓴 채 남은 옛 기록은 입력지문이 없어 먼저 거절된다(2차 교차 검수 — 입력지문 없는 기록은 받지 않는다)
    assert.match(re.알림[0].reason, /새로 잰 기록도|입력지문/);
    // 「자동 갱신 실패」 꼬리는 어디에도 붙지 않는다
    for (const x of [rd, rd2, rd3, re]) assert.ok(x.글.every((g) => !/자동 갱신/.test(g)));
  } finally { for (const c of cases) c.지우기(); }
});

test('⑲ 자동 갱신 검증(P1-3 · P1-4 · P1-5): 새 기록이 꼴 · 끝 코드 · 신선함 검증을 못 지나면 처음 기록(r0)의 stale · drop이 그대로 남는다', () => {
  const 낡은꺼짐 = { 만든때: '2026-11-08T00:00:00Z', 꺼짐: [{ 시작: 3, 끝: 4.5, 깊이: 14 }], 낮음: [], 바닥차: 3 };
  const 새 = (extra) => ({ 만든때: new Date(Date.now() + 60_000).toISOString(), 꺼짐: [], 낮음: [], 바닥차: 3, ...extra });
  const 바꿔쓰기 = (dir, 값) => () => { fs.writeFileSync(path.join(dir, '게시', '음악층.json'), typeof 값 === 'string' ? 값 : JSON.stringify(값)); return { status: 0 }; };
  const 실패들 = [
    ['꺼짐 목록 없음', (d) => 바꿔쓰기(d, 새({ 꺼짐: undefined }))],
    ['낮음 목록 없음', (d) => 바꿔쓰기(d, 새({ 낮음: 'x' }))],
    ['바닥차 숫자 아님', (d) => 바꿔쓰기(d, 새({ 바닥차: '3' }))],
    ['바닥차 무한', (d) => () => { fs.writeFileSync(path.join(d, '게시', '음악층.json'), JSON.stringify(새({})).replace('"바닥차":3', '"바닥차":1e999')); return { status: 0 }; }],
    ['꺼짐 자리 꼴 틀림(시작 ≥ 끝)', (d) => 바꿔쓰기(d, 새({ 꺼짐: [{ 시작: 5, 끝: 4, 깊이: 12 }] }))],
    ['꺼짐 자리 깊이 없음', (d) => 바꿔쓰기(d, 새({ 꺼짐: [{ 시작: 1, 끝: 2 }] }))],
    ['깨진 JSON', (d) => 바꿔쓰기(d, '{깨짐')],
    ['끝 코드 1인데 꺼짐 비었음', (d) => () => { fs.writeFileSync(path.join(d, '게시', '음악층.json'), JSON.stringify(새({}))); return { status: 1 }; }],
  ];
  for (const [이름, 만들] of 실패들) {
    const c = 편('LAB_검증_20261204', {}, 낡은꺼짐);
    try {
      const 영상 = path.join(c.bundle.dir, '게시', 'video.mp4');
      fs.writeFileSync(영상, 'x');
      const 알림 = [];
      const out = 관문.musicLayerFindings(c.bundle, [영상], { autoRefresh: true, autoRun: 만들(c.bundle.dir), onAutoRefresh: (x) => 알림.push(x) });
      assert.deepEqual(레벨(out), ['고칠 것:music-layer-stale', '고칠 것:music-layer-drop'], 이름);
      assert.equal(out[0].message, '음악층을 잰 뒤 영상이 바뀌었다(video.mp4) — 다시 잰다', 이름);
      assert.equal(알림.length, 1, 이름);
      assert.equal(알림[0].ok, false, 이름);
      assert.ok(알림[0].reason, 이름);
    } finally { c.지우기(); }
  }
  // 끝 코드 1이고 꺼짐이 있으면 받아들인다 · 시험 더미 true는 끝 코드 0과 같다
  const c = 편('LAB_검증통과_20261204', {}, null);
  try {
    const ok = 관문.musicLayerFindings(c.bundle, [], { autoRefresh: true, autoRun: (d) => { fs.writeFileSync(path.join(d, '게시', '음악층.json'), JSON.stringify(새({ 입력지문: 관문.소리입력지문(d) }))); return true; } });
    assert.deepEqual(레벨(ok), []);
    assert.equal(관문.새기록거절(새({ 꺼짐: [{ 시작: 1, 끝: 2, 깊이: 12 }], 입력지문: 관문.소리입력지문(c.bundle.dir) }), 1, c.bundle, []), '');
    assert.match(관문.새기록거절(새({}), 1, c.bundle, []), /끝 코드 1/);
    assert.equal(관문.실행판정(true).status, 0);
  } finally { c.지우기(); }
});

test('⑲ 2차 교차 검수: 입력지문 없는 · 낮음 꼴이 틀린 새 기록은 거절하고, 거절 · 실패하면 디스크의 음악층.json을 처음 바이트로 되돌린다', () => {
  const 새 = (extra) => ({ 만든때: new Date(Date.now() + 60_000).toISOString(), 꺼짐: [], 낮음: [], 바닥차: 3, ...extra });
  const c = 편('LAB_되돌림_20261204', {}, null);
  try {
    const 지문 = 관문.소리입력지문(c.bundle.dir);
    assert.ok(지문, '편에 bgm.wav가 있으면 지문이 있다');
    assert.match(관문.새기록거절(새({}), 0, c.bundle, []), /입력지문/, '입력지문 없는 가짜 기록');
    assert.match(관문.새기록거절(새({ 입력지문: 'a'.repeat(64) }), 0, c.bundle, []), /입력지문/, '다른 입력지문');
    for (const 낮음 of [[1], [null], [[1, 2]], [{ 시작: 2, 끝: 1 }], [{ 시작: 1, 끝: Infinity }]]) {
      assert.match(관문.새기록거절(새({ 입력지문: 지문, 낮음 }), 0, c.bundle, []), /낮음 자리 꼴/, JSON.stringify(낮음));
    }
    assert.equal(관문.새기록거절(새({ 입력지문: 지문, 낮음: [{ 시작: 1, 끝: 2.5 }] }), 0, c.bundle, []), '');
  } finally { c.지우기(); }

  // 원래 기록이 없던 편 — 거절된 새 기록은 지운다(다음 실행에서 「처음 읽은 기록」으로 통과하지 않게)
  const 없던 = 편('LAB_없던기록_20261204', {}, null);
  try {
    const file = path.join(없던.bundle.dir, '게시', '음악층.json');
    const 알림 = [];
    const out = 관문.musicLayerFindings(없던.bundle, [], { autoRefresh: true, autoRun: () => { fs.writeFileSync(file, JSON.stringify(새({}))); return { status: 0 }; }, onAutoRefresh: (x) => 알림.push(x) });
    assert.deepEqual(레벨(out), ['고칠 것:music-layer-missing']);
    assert.match(알림[0].reason, /입력지문/);
    assert.equal(fs.existsSync(file), false, '거절된 파일을 지웠다');
    // 다음 실행(자동 갱신 없이)도 여전히 없음 — 구멍이 닫혔다
    assert.deepEqual(레벨(관문.musicLayerFindings(없던.bundle, [])), ['고칠 것:music-layer-missing']);
    // 실행 실패(끝 코드 2)인데 파일을 남겨도 지운다
    관문.musicLayerFindings(없던.bundle, [], { autoRefresh: true, autoRun: () => { fs.writeFileSync(file, JSON.stringify(새({ 입력지문: 관문.소리입력지문(없던.bundle.dir) }))); return { status: 2 }; } });
    assert.equal(fs.existsSync(file), false, '실패한 실행이 남긴 파일도 지웠다');
  } finally { 없던.지우기(); }

  // 원래 기록이 있던 편 — 거절 · 던짐이면 처음 바이트 그대로 되돌린다
  const 낡은 = { 만든때: '2026-11-08T00:00:00Z', 꺼짐: [{ 시작: 3, 끝: 4.5, 깊이: 14 }], 낮음: [], 바닥차: 3 };
  const 있던 = 편('LAB_있던기록_20261204', {}, 낡은);
  try {
    const file = path.join(있던.bundle.dir, '게시', '음악층.json');
    const 처음 = fs.readFileSync(file);
    const 영상 = path.join(있던.bundle.dir, '게시', 'video.mp4');
    fs.writeFileSync(영상, 'x');
    const out = 관문.musicLayerFindings(있던.bundle, [영상], { autoRefresh: true, autoRun: () => { fs.writeFileSync(file, JSON.stringify(새({ 낮음: ['x'] }))); return { status: 0 }; } });
    assert.deepEqual(레벨(out), ['고칠 것:music-layer-stale', '고칠 것:music-layer-drop']);
    assert.deepEqual(fs.readFileSync(file), 처음, '처음 바이트로 되돌렸다');
    관문.musicLayerFindings(있던.bundle, [영상], { autoRefresh: true, autoRun: () => { fs.writeFileSync(file, '{깨짐'); throw new Error('중간에 죽음'); } });
    assert.deepEqual(fs.readFileSync(file), 처음, '던져도 되돌렸다');
  } finally { 있던.지우기(); }
});

test('⑲ 라이브러리 기본값(P3-15): autoRefresh를 안 주면 autoRun이 있어도 돌리지 않는다 — 올리기 전 검사만 명시적으로 켠다', () => {
  const c = 편('LAB_기본끔_20261204', {}, null);
  const 불림 = [];
  try {
    const out = 관문.musicLayerFindings(c.bundle, [], { autoRun: (d) => { 불림.push(d); return { status: 0 }; } });
    assert.deepEqual(레벨(out), ['고칠 것:music-layer-missing']);
    assert.deepEqual(불림, []);
    const src = fs.readFileSync(path.join(__dirname, '..', 'tools', '올리기전검사.js'), 'utf8');
    assert.match(src, /musicLayerFindings\(bundle, .*\{ autoRefresh: !opts\.skipMusicAuto, noSave: !!opts\.noSave, onAutoRefresh/);
  } finally { c.지우기(); }
});

test('⑲ 자동 갱신을 돌리지 않는 때 — --저장안함 · autoRefresh false · SYNK_음악층자동=끔 · 대상 아님(옛 편 · 음악층못함 · 신선한 기록), node --test 안에서 autoRun이 없을 때', () => {
  const c = 편('LAB_안돌림_20261204', {}, null);
  const 옛 = 편('LAB_옛편안돌림_20261107', {}, null);
  const 못함 = 편('LAB_못함안돌림_20261204', { 음악층못함: '진행자 편 — 음악을 ffmpeg로 깜' }, null);
  const 신선 = 편('LAB_신선_20261204', {}, { 만든때: new Date(Date.now() + 60_000).toISOString(), 꺼짐: [], 낮음: [], 바닥차: 3 });
  const 불림 = [];
  const autoRun = (d) => { 불림.push(d); return { status: 0 }; };
  const 옛env = process.env.SYNK_음악층자동;
  try {
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [], { autoRun, noSave: true })), ['고칠 것:music-layer-missing']);
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [], { autoRun, autoRefresh: false })), ['고칠 것:music-layer-missing']);
    process.env.SYNK_음악층자동 = '끔';
    assert.deepEqual(레벨(관문.musicLayerFindings(c.bundle, [], { autoRun })), ['고칠 것:music-layer-missing']);
    if (옛env === undefined) delete process.env.SYNK_음악층자동; else process.env.SYNK_음악층자동 = 옛env;
    assert.deepEqual(레벨(관문.musicLayerFindings(옛.bundle, [], { autoRun })), []);
    assert.deepEqual(레벨(관문.musicLayerFindings(못함.bundle, [], { autoRun })), ['확인할 것:music-layer-skipped']);
    assert.deepEqual(레벨(관문.musicLayerFindings(신선.bundle, [], { autoRun })), []);
    assert.deepEqual(불림, [], '한 번도 돌리지 않았다');
    // node --test 안(NODE_TEST_CONTEXT)에서는 autoRun이 없으면 실제 음악층.js를 돌리지 않는다 — 예전과 똑같은 글(실패 꼬리 없음)
    assert.ok(process.env.NODE_TEST_CONTEXT, 'node --test 안에서 돈다');
    const 기본 = 관문.musicLayerFindings(c.bundle, []);
    assert.deepEqual(레벨(기본), ['고칠 것:music-layer-missing']);
    assert.doesNotMatch(기본[0].message, /자동 갱신/);
    assert.equal(fs.existsSync(path.join(c.bundle.dir, '게시', '음악층.json')), false, '디스크에 쓰지 않았다');
    // 실행 판정 — 0 · 1은 실행 완료, 2와 오류는 실패
    assert.equal(관문.실행판정({ status: 0 }).ok, true);
    assert.equal(관문.실행판정({ status: 1 }).ok, true);
    assert.equal(관문.실행판정({ status: 2 }).ok, false);
    assert.equal(관문.실행판정({ status: null, error: new Error('timeout') }).ok, false);
    assert.equal(관문.실행판정(true).ok, true);
  } finally {
    if (옛env === undefined) delete process.env.SYNK_음악층자동; else process.env.SYNK_음악층자동 = 옛env;
    for (const x of [c, 옛, 못함, 신선]) x.지우기();
  }
});

test('⑲ 통합 판단: 「판단.음악꺼짐」도 꺼짐을 확인할 것으로 내리고, 영상 지문이 바뀐 {까닭, 판}은 만료된다', () => {
  const 꺼짐 = { 만든때: new Date(Date.now() + 60_000).toISOString(), 꺼짐: [{ 시작: 13, 끝: 14, 깊이: 15 }], 낮음: [], 바닥차: 4 };
  const a = 편('LAB_통합_20261204', { 판단: { 음악꺼짐: '얼음 장면 — 바람 소리 바닥 깔림' } }, 꺼짐);
  const b = 편('LAB_통합판_20261204', { 판단: { 음악꺼짐: { 까닭: '얼음 장면 — 바람 소리 바닥 깔림', 판: 'aaaaaaaaaaaa' } } }, 꺼짐);
  try {
    assert.deepEqual(레벨(관문.musicLayerFindings(a.bundle, [])), ['확인할 것:music-layer-drop']);
    assert.deepEqual(레벨(관문.musicLayerFindings({ ...b.bundle, 판지문: 'aaaaaaaaaaaa' }, [])), ['확인할 것:music-layer-drop']);
    assert.deepEqual(레벨(관문.musicLayerFindings({ ...b.bundle, 판지문: () => 'bbbbbbbbbbbb' }, [])), ['고칠 것:music-layer-drop'], '다시 렌더하면 만료');
  } finally { a.지우기(); b.지우기(); }
});

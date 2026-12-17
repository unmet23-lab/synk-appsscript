'use strict';
// tools/오리지널5종게시.js 단위 시험. 브라우저 · 네트워크 · 작업실은 모두 가짜를 주입한다.
// 실제 저장소를 읽는 시험은 JSON만 본다. 영상과 커버 파일은 CI에 없을 수 있어 임시 폴더에서만 확인한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const 도구 = require('../tools/오리지널5종게시.js');
const { 자식끄기 } = require('./lib/자식끄기.js');

const ROOT = path.resolve(__dirname, '..');
const 마케팅 = path.join('docs', '마케팅');
const 채널키 = ['yt-en', 'yt-kr', 'ig', 'x', 'tt'];
const 지금 = () => new Date('2026-12-10T00:00:00Z');
const 지금글 = '2026-12-10T09:00:00+09:00';
const 로컬경로 = /[A-Za-z]:(?:\\+|\/)Users|\/Users\/|\/home\/|\/tmp\/|synk-orig5-test-/i;
const 목록주소 = { en: 'https://www.youtube.com/playlist?list=EN', kr: 'https://www.youtube.com/playlist?list=KR' };
const 작업실채널 = { 'pulse-youtube': 'ch-yt', 'lab-nz-youtube': 'ch-kr', 'pulse-instagram': 'ch-ig', 'pulse-tiktok': 'ch-tt' };

const 영문꾸러미 = () => ({
  title_en: 'Test Episode',
  platforms: {
    youtubeShorts: { title: 'Test Episode #Shorts', description: 'A tiny workshop story.\n\nCrafted with AI.' },
    instagramReels: { caption: 'A tiny workshop story. Crafted with AI.' },
    xThread: { posts: [{ index: 1, text: 'First post. Crafted with AI.' }, { index: 2, text: 'Second post.' }] },
    tiktok: { caption: 'Tiny story. Crafted with AI.' },
  },
});
const 한글꾸러미 = () => ({ platforms: { youtubeShorts: { title: '시험 편', description: '작은 공방 이야기. AI 기술로 제작했습니다.' } } });
const 행 = (계정, 게시물ID, 주소, 더 = {}) => ({ 계정, 상태: '게시됨', 시각: '2026-12-10T05:00:00+09:00', 주소, 게시물ID, 편ID: 'x', ...더 });
const 쇼츠 = (id) => `https://www.youtube.com/shorts/${id}`;

const json쓰기 = (file, v) => fs.writeFileSync(file, JSON.stringify(v, null, 2) + '\n', 'utf8');
const json읽기 = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** 편들: [{ code, folder, leads, 판 }]. 영상과 커버는 빈 껍데기 파일이면 충분하다. 시즌: 2이거나 시즌밖인 편은 시즌 1 설정에 넣지 않는다. */
function 임시저장소(t, 편들) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-orig5-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const base = path.join(root, 마케팅);
  fs.mkdirSync(path.join(root, 'docs', '_ops'), { recursive: true });
  fs.mkdirSync(base, { recursive: true });
  for (const ep of 편들) {
    const dir = path.join(base, ep.folder);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    fs.mkdirSync(path.join(dir, '영상'));
    json쓰기(path.join(dir, '게시', 'synkpulse_en_package.json'), 영문꾸러미());
    json쓰기(path.join(dir, '게시', 'synkoriginals_kr_package.json'), 한글꾸러미());
    if (ep.판) json쓰기(path.join(dir, '게시', '게시결과.json'), { 판: ep.판 });
    for (const f of ['게시/cover_en_9x16.png', '영상/T_EN_synkpulse.mp4', '영상/T_KR_최종.mp4']) fs.writeFileSync(path.join(dir, f), 'fake');
  }
  json쓰기(path.join(base, '오리지널5종_시즌설정.json'), {
    workspaceOrigin: 'https://workspace.example', workspaceChannels: 작업실채널, workspaceUnlinkedChannels: { 'pulse-x': 'X 채널 미연동' },
    seasons: Object.fromEntries([1, 2].map((시즌) => [시즌, {
      en: { playlistTitle: `Season ${시즌}`, playlistId: 'EN', playlistUrl: 목록주소.en, pinnedComment: 'Meet them all' },
      kr: { playlistTitle: `시즌 ${시즌}`, playlistId: 'KR', playlistUrl: 목록주소.kr, pinnedComment: '모두 만나 보세요' },
      episodes: 편들.filter((e) => !e.시즌밖 && (e.시즌 || 1) === 시즌).map(({ code, folder, leads = [] }) => ({ code, folder, leads })),
    }])),
  });
  return { root, base, 결과: (folder) => json읽기(path.join(base, folder, '게시', '게시결과.json')), 결과글: (folder) => fs.readFileSync(path.join(base, folder, '게시', '게시결과.json'), 'utf8') };
}

const 폴더사진 = (root) => Object.fromEntries(fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name)).sort().map((f) => [path.relative(root, f), fs.readFileSync(f, 'utf8')]));

const 가짜게시물 = {
  'yt-en': { 게시물ID: 'EN000000001', 주소: 쇼츠('EN000000001') },
  'yt-kr': { 게시물ID: 'KR000000001', 주소: 쇼츠('KR000000001') },
  ig: { 게시물ID: 'IGnew', 주소: 'https://www.instagram.com/synkpulse/reel/IGnew/' },
  x: { 게시물ID: '111', 주소: 'https://x.com/synk_pulse/status/111', 답글주소: 'https://x.com/synk_pulse/status/112' },
  tt: { 게시물ID: '222', 주소: 'https://www.tiktok.com/@synkpulse/video/222' },
};
/** 부른 내역을 남기는 가짜들. ego답으로 작업마다 돌려줄 값을 바꾼다. */
function 가짜들(root, ego답 = (_s, { 채널 }) => ({ ok: true, 누름: true, ...가짜게시물[채널] })) {
  const 부름 = { ego: [], oembed: [], post: [] };
  return {
    부름,
    deps: {
      root, now: 지금,
      ego실행: async (script, 정보) => { 부름.ego.push({ script, ...정보 }); return ego답(script, 정보); },
      oEmbed확인: async (주소, 핸들) => { 부름.oembed.push([주소, 핸들]); return { ok: true, status: 200 }; },
      workspaceClient: { post: async (url, body) => { 부름.post.push([url, body]); return { existing: false }; } },
    },
  };
}

/** 다른 실행이 게시결과 OS 잠금을 쥔 것처럼 같은 SQLite 잠금 DB에 BEGIN IMMEDIATE를 건다. 돌려준 함수로 놓는다(실행이 죽은 것과 같다). */
function 잠금쥐기(file) {
  const dbPath = 도구.잠금경로(file);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('BEGIN IMMEDIATE;');
  let 놓음 = false;
  return () => { if (놓음) return; 놓음 = true; try { db.exec('ROLLBACK;'); } catch { /* 이미 풀림 */ } db.close(); };
}
/** 자식 프로세스를 돌리고 끝날 때까지 기다린다. */
const 자식실행 = (코드, 인자) => new Promise((ok, no) => {
  const c = spawn(process.execPath, ['-e', 코드, require.resolve('../tools/오리지널5종게시.js'), ...인자], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '', err = ''; c.stdout.on('data', (x) => { out += x; }); c.stderr.on('data', (x) => { err += x; });
  c.on('error', no); c.on('close', (n) => (n ? no(new Error(err)) : ok(out)));
});

// 1
test('금지어와 문구 검사는 도구명, 부호, 로컬 경로, 고지 누락, 긴 제목을 막는다', () => {
  for (const 이름 of ['Seedance', 'HappyWan', 'Happy Wan', 'Typecast', 'Suno', 'fal.ai']) {
    const v = 도구.금지어검사(`Made using ${이름} today`);
    assert.equal(v.ok, false, 이름);
    assert.deepEqual(v.errors, [`AI 도구명: ${이름}`]);
  }
  assert.deepEqual(도구.금지어검사('하나 · 둘').errors, ['가운뎃점']);
  assert.deepEqual(도구.금지어검사('하나 — 둘').errors, ['줄표']);
  assert.deepEqual(도구.금지어검사('파일 C:\\Users\\tester\\Desktop\\a.mp4').errors, ['로컬 PC 경로']);
  assert.deepEqual(도구.금지어검사('A sparkling, falling snowflake'), { ok: true, errors: [] });

  assert.deepEqual(도구.문구검사(영문꾸러미(), 한글꾸러미()), { ok: true, errors: [] });
  assert.deepEqual(도구.문구검사(영문꾸러미(), null), { ok: true, errors: [] });

  const 바꿔 = (fn) => { const p = 영문꾸러미(); fn(p.platforms); return 도구.문구검사(p, null); };
  const 칸마다 = {
    '유튜브 제목': (p, s) => { p.youtubeShorts.title += s; }, '유튜브 설명': (p, s) => { p.youtubeShorts.description += s; },
    '인스타그램 캡션': (p, s) => { p.instagramReels.caption += s; }, '틱톡 캡션': (p, s) => { p.tiktok.caption += s; },
    'X 2번 글': (p, s) => { p.xThread.posts[1].text += s; },
  };
  for (const [칸, 넣기] of Object.entries(칸마다)) assert.deepEqual(바꿔((p) => 넣기(p, ' Suno')).errors, [`영문판 ${칸}: AI 도구명: Suno`]);

  assert.deepEqual(바꿔((p) => { p.youtubeShorts.title = 'a'.repeat(100); }).errors, []);
  assert.deepEqual(바꿔((p) => { p.youtubeShorts.title = 'a'.repeat(101); }).errors, ['영문판 유튜브 제목: 100자를 넘음']);
  const 고지없음 = JSON.parse(JSON.stringify(영문꾸러미()).replaceAll('Crafted with AI.', 'The end.'));
  assert.deepEqual(도구.문구검사(고지없음, null).errors, ['영문판: AI 제작 고지가 없음']);
  const kr = 한글꾸러미(); kr.platforms.youtubeShorts.description = '고지를 빠뜨린 설명';
  assert.deepEqual(도구.문구검사(영문꾸러미(), kr).errors, ['한국어판: AI 제작 고지가 없음']);
  assert.equal(도구.문구검사(null, null).ok, false);
});

// 2
test('실제 저장소의 시즌 1 여섯 편은 문구 오류 없이 5채널 게시와 재생목록 연결이 끝나 있다', async () => {
  const v = await 도구.실행하기(['점검', '--전체', '--json'], { root: ROOT });
  assert.equal(v.exitCode, 0);
  assert.equal(v.문구오류, 0, JSON.stringify(v.편.map((e) => e.문구.errors)));
  const 설정 = 도구.시즌설정읽기(ROOT), 시즌편 = v.편.filter((e) => e.code); // 뒤에 다른 ORIG5 폴더가 늘어도 시즌 1만 본다
  assert.deepEqual(시즌편.map((e) => e.code), ['EP01', 'EP02', 'EP03', 'EP04', 'EP05', 'EP06']);
  assert.ok(v.게시완료편 >= 6);
  let 연결 = 0, 옛계정 = 0;
  for (const e of 시즌편) {
    assert.deepEqual(e.미게시, [], e.code);
    for (const k of 채널키) assert.equal(e.채널[k].상태, '게시됨', `${e.code} ${k}`);
    assert.match(e.채널.x.주소, /^https:\/\/x\.com\/synk_pulse\/status\/\d+$/);
    for (const [k, 언어] of [['yt-en', 'en'], ['yt-kr', 'kr']]) { assert.equal(e.채널[k].재생목록, 설정[언어].playlistUrl, `${e.code} ${k}`); 연결 += 1; }
    const 판 = json읽기(path.join(ROOT, 마케팅, e.folder, '게시', '게시결과.json')).판;
    for (const r of 판.filter((x) => x.계정 === 'yuhobuilds-x')) { assert.equal(도구.정규계정(r), 'pulse-x'); 옛계정 += 1; }
  }
  assert.equal(연결, 12);
  assert.ok(옛계정 >= 1, 'yuhobuilds-x로 적힌 영수증이 남아 있어야 한다');
});

// 3
test('이미 올라간 채널은 건너뛰고 남은 세 채널만 올리며 기존 영수증을 그대로 둔다', async (t) => {
  const folder = 'ORIG5_시험_EP01';
  const 기존 = [
    행('pulse-youtube', 'OLDEN', 쇼츠('OLDEN')), 행('pulse-instagram', 'OLDIG', 'https://www.instagram.com/synkpulse/reel/OLDIG/'),
    행('yuhobuilds-x', '900', 'https://x.com/yuhobuilds/status/900'), // 다른 계정의 글이라 pulse-x 게시로 치지 않는다
  ];
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder, 판: 기존 }]), { 부름, deps } = 가짜들(저장소.root);

  const 계획 = await 도구.실행하기(['게시', folder], deps);
  assert.deepEqual(계획.올릴채널, ['yt-kr', 'x', 'tt']);
  assert.deepEqual(계획.건너뜀, ['yt-en', 'ig']);
  const v = await 도구.실행하기(['게시', folder, '--실행'], deps);
  assert.equal(v.exitCode, 0);
  assert.deepEqual(부름.ego.map((x) => x.채널), ['yt-kr', 'x', 'tt']);
  const 판 = 저장소.결과(folder).판;
  assert.deepEqual(판.slice(0, 3), 기존);
  assert.deepEqual(판.slice(3).map((r) => r.계정), ['lab-nz-youtube', 'pulse-x', 'pulse-tiktok']);

  const 다시 = await 도구.실행하기(['게시', folder, '--실행'], deps);
  assert.deepEqual(다시.올릴채널, []);
  assert.equal(부름.ego.length, 3);
});

test('yuhobuilds-x로 적힌 synk_pulse 영수증은 pulse-x로 세고 병합해도 바뀌지 않는다', () => {
  const x행 = 행('yuhobuilds-x', '901', 'https://x.com/synk_pulse/status/901');
  const 실계정행 = { ...행('yuhobuilds-x', '902', 'https://x.com/i/status/902'), 실계정: 'pulse-x' };
  for (const r of [x행, 실계정행]) {
    const doc = { 메모: '남김', 판: [r] }, 원본 = structuredClone(doc);
    assert.deepEqual(도구.미게시채널찾기(doc), ['yt-en', 'yt-kr', 'ig', 'tt']);
    const 새 = 도구.게시결과병합(doc, [
      행('pulse-x', '999', 'https://x.com/synk_pulse/status/999'), // 같은 채널의 두 번째 게시는 기존 영수증을 덮지 않고 새 행이 된다
      { 계정: 'pulse-x', 게시물ID: r.게시물ID, 주소: 'https://x.com/other/status/1', 고정댓글상태: '고정됨' },
      행('pulse-tiktok', '222', 가짜게시물.tt.주소),
    ]);
    assert.deepEqual(doc, 원본);
    assert.equal(새.메모, '남김');
    assert.deepEqual(새.판[0], { ...r, 고정댓글상태: '고정됨' });
    assert.deepEqual(새.판.slice(1).map((x) => [x.계정, x.게시물ID]), [['pulse-x', '999'], ['pulse-tiktok', '222']]);
    assert.throws(() => 도구.게시결과병합(doc, { 계정: '바뀐계정', 게시물ID: r.게시물ID, 고정댓글상태: '고정됨' }), /게시 행을 찾지 못/);
  }
  const 고정 = 도구.게시결과병합({ 판: [행('pulse-youtube', 'A', 쇼츠('A'), { 고정댓글상태: '고정됨' })] }, { 계정: 'pulse-youtube', 게시물ID: 'A', 고정댓글상태: '고급기능인증대기' });
  assert.equal(고정.판[0].고정댓글상태, '고정됨');
  assert.throws(() => 도구.게시결과병합({ 판: [] }, { 게시물ID: '없음', 재생목록: 'x' }), /계정 정보가 필요/);
});

test('결과를 확인하지 못한 게시는 확인필요로 남아 다시 올라가지 않는다', async (t) => {
  const folder = 'ORIG5_시험_EP01', 저장소 = 임시저장소(t, [{ code: 'EP01', folder }]);
  const { 부름, deps } = 가짜들(저장소.root, (_s, { 채널 }) => (채널 === 'tt' ? { ok: false, 불확실: true, 오류: '결과 못 읽음' } : { ok: false, 불확실: false, 오류: '로그인이 아님' }));
  const v = await 도구.실행하기(['게시', folder, '--채널', 'ig,tt', '--실행'], deps);
  assert.equal(v.exitCode, 1);
  assert.deepEqual(v.게시.map((x) => [x.채널, x.상태]), [['ig', '실패'], ['tt', '확인필요']]);
  assert.deepEqual(저장소.결과(folder).판.map((r) => [r.계정, r.상태]), [['pulse-tiktok', '확인필요']]);
  const 다시 = await 도구.실행하기(['게시', folder, '--채널', 'tt', '--실행'], deps);
  assert.deepEqual([다시.exitCode, 다시.올릴채널, 다시.확인필요, 부름.ego.length], [1, [], ['tt'], 2]);
});

// 4
test('--실행이 없으면 바깥 호출도 파일 변경도 없다', async (t) => {
  const 저장소 = 임시저장소(t, [
    { code: 'EP01', folder: 'ORIG5_시험_EP01' },
    { code: 'EP02', folder: 'ORIG5_시험_EP02', 판: [행('pulse-youtube', 'A', 쇼츠('A')), 행('lab-nz-youtube', 'B', 쇼츠('B'))] },
  ]);
  const { 부름, deps } = 가짜들(저장소.root), 앞 = 폴더사진(저장소.root);
  const 게시 = await 도구.실행하기(['게시', 'EP01'], deps);
  assert.deepEqual([게시.exitCode, 게시.올릴채널, 게시.부족, 게시.게시], [0, 채널키, [], []]);
  for (const 명령 of ['재생목록', '고정댓글', '성과등록']) {
    const v = await 도구.실행하기([명령, '--전체'], deps);
    assert.deepEqual([v.exitCode, v.실행, v.대상수, v.결과], [0, false, 2, []], 명령);
  }
  assert.deepEqual(부름, { ego: [], oembed: [], post: [] });
  assert.deepEqual(폴더사진(저장소.root), 앞);
});

test('재료가 하나라도 없으면 --실행이어도 아무 채널도 올리지 않는다', async (t) => {
  const folder = 'ORIG5_시험_EP01', 저장소 = 임시저장소(t, [{ code: 'EP01', folder }]);
  fs.rmSync(path.join(저장소.base, folder, '게시', 'cover_en_9x16.png'));
  fs.rmSync(path.join(저장소.base, folder, '영상', 'T_KR_최종.mp4'));
  const { 부름, deps } = 가짜들(저장소.root), v = await 도구.실행하기(['게시', folder, '--실행'], deps);
  assert.equal(v.exitCode, 1);
  assert.deepEqual(v.부족.map((x) => x.채널), ['yt-kr', 'x']);
  assert.equal(부름.ego.length, 0);
  const 미리 = await 도구.실행하기(['게시', folder], deps);
  assert.deepEqual([미리.ok, 미리.exitCode, 미리.부족], [false, 1, v.부족]);
  assert.equal(fs.existsSync(path.join(저장소.base, folder, '게시', '게시결과.json')), false);
});

// 5
test('게시, 재생목록, 고정댓글을 이어서 실행하면 단계마다 영수증에 기록된다', async (t) => {
  const folder = 'ORIG5_시험_EP01', 저장소 = 임시저장소(t, [{ code: 'EP01', folder }]);
  const { 부름, deps } = 가짜들(저장소.root, (_s, { 작업, 채널 }) => {
    if (작업 === '게시') return { ok: true, 누름: true, ...가짜게시물[채널] };
    if (작업 === '재생목록') return { ok: true };
    return 채널 === 'yt-en' ? { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' } : { ok: true, 누름: true, 댓글있음: true, 고정댓글상태: '고급기능인증대기' };
  });

  const 게시 = await 도구.실행하기(['게시', folder, '--실행', '--승인', '유호님 승인 2026-12-10 텔레그램'], deps);
  assert.equal(게시.exitCode, 0);
  assert.deepEqual(부름.ego.map((x) => x.채널), 채널키);
  assert.deepEqual(부름.oembed, [[쇼츠('EN000000001'), '@synkpulse'], [쇼츠('KR000000001'), '@synkoriginals']]);
  const 판 = 저장소.결과(folder).판;
  채널키.forEach((k, i) => {
    assert.equal(판[i].계정, 도구.채널표[k].계정);
    assert.equal(판[i].상태, '게시됨');
    assert.equal(판[i].시각, 지금글);
    for (const [칸, 값] of Object.entries(가짜게시물[k])) assert.equal(판[i][칸], 값);
  });
  assert.equal(판[0].승인, '유호님 승인 2026-12-10 텔레그램');
  assert.ok(판.every((x) => !('진행토큰' in x)));
  assert.doesNotMatch(저장소.결과글(folder), 로컬경로);

  const 목록 = await 도구.실행하기(['재생목록', folder, '--실행'], deps);
  assert.deepEqual([목록.exitCode, 목록.대상수], [0, 2]);
  assert.deepEqual(저장소.결과(folder).판.map((r) => r.재생목록), [목록주소.en, 목록주소.kr, undefined, undefined, undefined]);
  assert.equal((await 도구.실행하기(['재생목록', folder], deps)).대상수, 0);

  const 댓글 = await 도구.실행하기(['고정댓글', folder, '--실행'], deps);
  assert.deepEqual([댓글.exitCode, 댓글.결과.map((x) => [x.ok, x.고정댓글상태])], [1, [[true, '고정됨'], [false, '고급기능인증대기']]]);
  const [en, kr] = 저장소.결과(folder).판;
  assert.deepEqual([en.댓글, en.고정댓글, en.고정댓글상태], [{ 시각: 지금글, 내용: 'Meet them all' }, { 시각: 지금글, 내용: 'Meet them all' }, '고정됨']);
  assert.deepEqual([kr.댓글, kr.고정댓글, kr.고정댓글상태], [{ 시각: 지금글, 내용: '모두 만나 보세요' }, undefined, '고급기능인증대기']);
  assert.ok([en, kr].every((x) => !('댓글진행' in x) && !('충돌댓글' in x)));

  // 다시 돌리면 인증을 기다리는 쪽만 남고, 댓글을 또 쓰지 말라는 표시가 실려 간다
  const 앞횟수 = 부름.ego.length, 다시 = await 도구.실행하기(['고정댓글', folder, '--실행'], deps);
  assert.deepEqual(다시.대상.map((x) => [x.채널, x.이미씀]), [['yt-kr', true]]);
  assert.equal(부름.ego.length, 앞횟수 + 1);
  assert.match(부름.ego.at(-1).script, /"이미씀":true/);
  assert.doesNotMatch(저장소.결과글(folder), 로컬경로);
  assert.deepEqual(fs.readdirSync(path.join(저장소.base, folder, '게시')).filter((f) => f.includes('.tmp')), []);
});

test('원자적JSON저장은 로컬 경로가 든 내용을 거절하고 원래 파일을 남긴다', (t) => {
  const { root } = 임시저장소(t, []), file = path.join(root, 'a.json');
  도구.원자적JSON저장(file, { 값: 1 });
  for (const 값 of ['C:\\Users\\tester\\a.mp4', 'D:\\일감\\a.mp4', '/home/tester/a.mp4']) assert.throws(() => 도구.원자적JSON저장(file, { 값 }), /로컬 PC 경로/);
  assert.deepEqual(json읽기(file), { 값: 1 });
  assert.deepEqual(fs.readdirSync(root).filter((f) => f.includes('.tmp')), []);
});

// 6
test('브라우저 스크립트에는 채널별 AI 표시와 공개 설정 가드가 들어 있고 문법이 맞다', () => {
  const AsyncFunction = (async () => {}).constructor;
  const 만들기 = (종류, 인자) => { const s = 도구.ego스크립트생성(종류, 인자); assert.doesNotThrow(() => new AsyncFunction(s), 종류); return s; };
  const 들어있다 = (s, 글들) => { for (const 글 of 글들) assert.ok(s.includes(글), 글); };
  for (const k of ['yt-en', 'yt-kr']) {
    들어있다(만들기(k, { 제목: 'a', 설명: 'b', 영상: 'v.mp4' }), ["고르기('VIDEO_HAS_ALTERED_CONTENT_YES')", "고르기('VIDEO_MADE_FOR_KIDS_NOT_MFK')", "고르기('PUBLIC')", 도구.채널표[k].채널ID, `"핸들":"${도구.채널표[k].핸들}"`]);
  }
  들어있다(만들기('재생목록', { 채널: 'yt-en', 게시물ID: 'A', 제목: 'S' }), ['studio.youtube.com/video/', 'ytcp-video-metadata-playlists']);
  들어있다(만들기('고정댓글', { 채널: 'yt-kr', 게시물ID: 'A', 내용: 'C' }), ['고급 기능 이용하기', '고급기능인증대기', '고정됨']);
  const ig = 만들기('ig', { 캡션: 'c' });
  들어있다(ig, ['Add AI label', 'const FB이름 = /^(?:Share to Facebook|', "return 'fb';", 'Facebook 공유를 끄지 못함', 'Facebook 공유 상태를 확인하지 못함(실수 공유 방지)', 'ai들[0].켬 === true', 'fb들[0].켬 !== false', 'Share to|다른 앱에 공유', 'article h1', 'els.length !== 1', '캡션맞음(캡션글, a.캡션)', '맞는.length === 1', '"프로필":"Profile 21"', 'function 캡션정규화']);
  assert.ok(!ig.includes('미연결') && !ig.includes('document.body.innerText), a.캡션'), '텍스트로 Facebook 미연결을 짐작하거나 화면 전체 글로 캡션을 대조하지 않는다');
  assert.ok(ig.lastIndexOf('스위치확인(await 스위치(false))') < ig.indexOf("S.누름 = true"), '공유 직전에 스위치를 다시 읽는다');
  들어있다(만들기('x', { 글: ['a', 'b'] }), ['Made with AI', 'Made with AI를 켜지 못함', '제외ID.includes(x.id)', '부모ID', '누적후보.size > 1', 'function X본문정리']);
  const tt = 만들기('tt', { 캡션: 'c' });
  들어있다(tt, ['AI 생성 콘텐츠', 'AI 생성 콘텐츠를 켜지 못함', 'Who can watch', 'browse-video-desc', 'els.length !== 1', '맞는.length === 1']);
  assert.ok(tt.indexOf('틱톡 공개 범위를 전체 공개로 확인하지 못함') < tt.indexOf('S.누름 = true'), '공개 범위를 확인한 뒤에만 누른다');
  들어있다(만들기('재생목록', { 채널: 'yt-en', 게시물ID: 'A', 제목: 'S', playlistId: 'PL1' }), ['"playlistId":"PL1"', "playlist?list=' + a.playlistId", '같은 playlistId의 재생목록이 둘 이상', 'ytd-playlist-header-renderer', '하나만 늘지 않아']);
  for (const 종류 of [...채널키, '재생목록', '고정댓글']) {
    const s = 만들기(종류, { 채널: 채널키.includes(종류) ? undefined : 'yt-en' });
    assert.ok(!s.includes('css:'), 종류);
    assert.doesNotMatch(s, /\.slice\(0, (?:30|40)\)/, 종류);
  }
  // 문구에 따옴표나 줄바꿈이 있어도 코드로 새지 않는다
  들어있다(만들기('tt', { 캡션: '"); process.exit(9); //\n`${x}`' }), ['\\"); process.exit(9); //\\n`${x}`']);
  assert.throws(() => 도구.ego스크립트생성('없는채널'), /모르는 작업/);
});

// 7
test('성과등록은 인스타그램 주소를 정규화하고 이미 있는 것과 새것을 나눠 센다', async (t) => {
  const 저장소 = 임시저장소(t, [
    { code: 'EP01', folder: 'ORIG5_시험_EP01', 판: [
      행('pulse-youtube', 'A', 쇼츠('A')), 행('pulse-instagram', 'IG1', 'https://www.instagram.com/synkpulse/reel/IG1/'),
      행('pulse-x', '1', 'https://x.com/synk_pulse/status/1'), { ...행('pulse-tiktok', '2', 'https://www.tiktok.com/@synkpulse/video/2'), 상태: '확인필요' },
    ] },
    { code: 'EP02', folder: 'ORIG5_시험_EP02', 판: [행('lab-nz-youtube', 'B', 쇼츠('B')), 행('pulse-tiktok', '3', 'https://www.tiktok.com/@synkpulse/video/3')] },
  ]);
  const { 부름, deps } = 가짜들(저장소.root), 있던 = new Set([쇼츠('A')]), 앞 = 폴더사진(저장소.root);
  deps.workspaceClient = { post: async (url, body) => { 부름.post.push([url, body]); const existing = 있던.has(body.url); 있던.add(body.url); return { existing }; } };
  const 센다 = (v) => [v.결과.filter((x) => x.이미있음).length, v.결과.filter((x) => x.ok && !x.이미있음).length];

  const v = await 도구.실행하기(['성과등록', '--전체', '--실행', '--json'], deps);
  assert.deepEqual([v.exitCode, v.대상수, 센다(v)], [0, 4, [1, 3]]);
  assert.deepEqual([v.누락수, v.누락], [1, [{ code: 'EP01', folder: 'ORIG5_시험_EP01', 계정: 'pulse-x', 게시물ID: '1', 사유: 'X 채널 미연동', 예상미연동: true }]]);
  const 공통 = { publishedAt: '2026-12-09T20:00:00.000Z', title: 'Test Episode' };
  assert.deepEqual(부름.post, [
    { channelId: 'ch-yt', url: 쇼츠('A'), ...공통, publicationFormat: 'youtube-shorts' },
    { channelId: 'ch-ig', url: 'https://www.instagram.com/reel/IG1/', ...공통, publicationFormat: 'instagram-reels' },
    { channelId: 'ch-kr', url: 쇼츠('B'), ...공통, publicationFormat: 'youtube-shorts' },
    { channelId: 'ch-tt', url: 'https://www.tiktok.com/@synkpulse/video/3', ...공통 },
  ].map((b) => ['/api/post-performance', b]));
  assert.deepEqual(센다(await 도구.실행하기(['성과등록', '--전체', '--실행', '--json'], deps)), [4, 0]);
  assert.equal(부름.ego.length, 0);
  assert.deepEqual(폴더사진(저장소.root), 앞);

  deps.workspaceClient = { post: async (_u, b) => { if (b.channelId === 'ch-ig') throw new Error('HTTP 500'); return {}; } };
  const 실패 = await 도구.실행하기(['성과등록', '--전체', '--실행'], deps);
  assert.deepEqual([실패.exitCode, 실패.결과.map((x) => x.ok)], [1, [true, false, true, true]]);
});

// 8
test('반응요약은 게시물별 최신 숫자만 더해 편 순위와 캐릭터 평균을 내고 경로 없이 저장한다', async (t) => {
  const 저장소 = 임시저장소(t, [
    { code: 'EP01', folder: 'ORIG5_시험_EP01', leads: ['비토'], 판: [행('pulse-youtube', 'A', 쇼츠('A')), 행('pulse-instagram', 'IG1', 'https://www.instagram.com/synkpulse/reel/IG1/')] },
    { code: 'EP02', folder: 'ORIG5_시험_EP02', leads: ['비토', '유주'], 판: [행('pulse-youtube', 'B', 쇼츠('B'))] },
    { code: 'EP03', folder: 'ORIG5_시험_EP03', leads: ['노야'], 판: [행('pulse-youtube', 'C', 쇼츠('C'))] },
  ]);
  const 줄 = (url, post, observedAt, views, likes, comments) => JSON.stringify({ url, post, observedAt, metrics: { views, likes, comments } });
  fs.writeFileSync(path.join(저장소.root, 'docs', '_ops', '게시성과.jsonl'), [
    줄(쇼츠('A'), undefined, '2026-12-12T00:00:00Z', 100, 10, 1), // 최신이 먼저 나와도 뒤의 옛 숫자에 밀리지 않는다
    줄('https://www.youtube.com/watch?v=A', undefined, '2026-12-11T00:00:00Z', 40, 4, 0),
    '{"url": "깨진 줄',
    줄('https://www.instagram.com/reel/IG1/', undefined, '2026-12-11T00:00:00Z', 5, 1, 0),
    줄('https://www.instagram.com/reel/IG1/', undefined, '2026-12-12T00:00:00Z', 50, 5, 2),
    줄(undefined, 'youtube:B', '2026-12-11T00:00:00Z', 10, 1, 0),
    줄(undefined, 'youtube:B', '2026-12-12T00:00:00Z', 301, 20, 4),
    줄(쇼츠('무관'), undefined, '2026-12-12T00:00:00Z', 9999, 999, 99),
    '',
  ].join('\n'), 'utf8');
  const { 부름, deps } = 가짜들(저장소.root), 저장파일 = path.join(저장소.base, '오리지널5종_시즌1_성과.json');

  const v = await 도구.실행하기(['반응요약', '--전체'], deps);
  assert.equal(v.exitCode, 0);
  assert.equal(fs.existsSync(저장파일), false);
  assert.deepEqual(v.합계, { 조회수: 451, 좋아요: 35, 댓글: 7, 측정: 3, 조회수측정: 3, 좋아요측정: 3, 댓글측정: 3, 게시물: 4 });
  assert.deepEqual(v.편별.map((e) => [e.code, e.조회수, e.측정, e.게시물]), [['EP01', 150, 2, 2], ['EP02', 301, 1, 1], ['EP03', 0, 0, 1]]);
  assert.deepEqual(v.순위.map((r) => [r.순위, r.code, r.조회수]), [[1, 'EP02', 301], [2, 'EP01', 150]]);
  assert.deepEqual(v.채널별['pulse-instagram'], { 조회수: 50, 좋아요: 5, 댓글: 2, 측정: 1, 조회수측정: 1, 좋아요측정: 1, 댓글측정: 1, 게시물: 1 });
  assert.deepEqual(v.캐릭터별, [
    { 이름: '비토', 편수: 2, 측정편수: 2, 평균조회수: 225.5, 평균좋아요: 17.5, 평균댓글: 3.5 },
    { 이름: '유주', 편수: 1, 측정편수: 1, 평균조회수: 301, 평균좋아요: 20, 평균댓글: 4 },
    { 이름: '노야', 편수: 1, 측정편수: 0, 평균조회수: null, 평균좋아요: null, 평균댓글: null },
  ]);

  const 앞 = 폴더사진(저장소.root), 미리 = await 도구.실행하기(['반응요약', '--전체', '--저장'], deps);
  assert.deepEqual([미리.저장예정, 미리.저장], ['docs/마케팅/오리지널5종_시즌1_성과.json', undefined]);
  assert.deepEqual(폴더사진(저장소.root), 앞);
  const 저장 = await 도구.실행하기(['반응요약', '--전체', '--저장', '--실행'], deps);
  assert.equal(저장.저장, 'docs/마케팅/오리지널5종_시즌1_성과.json');
  assert.doesNotMatch(fs.readFileSync(저장파일, 'utf8'), 로컬경로);
  const 자료 = json읽기(저장파일);
  assert.deepEqual([자료.schema, 자료.시즌, 자료.시각], ['synk-orig5-season-reaction/v1', '1', 지금글]);
  for (const k of ['합계', '편별', '순위', '캐릭터별']) assert.deepEqual(자료[k], v[k], k);
  assert.deepEqual(부름, { ego: [], oembed: [], post: [] });
});

test('인자 읽기는 모르는 명령과 옵션, 값 빠짐, 겹친 대상을 거절한다', () => {
  for (const [argv, 글] of [[['없는명령'], /명령은/], [['점검', '--몰라'], /모르는 옵션/], [['게시', 'EP01', '--채널'], /값이 필요/], [['게시', 'EP01', '--채널', '--실행'], /값이 필요/], [['점검', 'EP01', '--전체'], /함께 쓸 수 없/], [['점검', '--채널', 'ig'], /--채널을 쓸 수 없/], [['반응요약', '--채널', 'ig'], /--채널을 쓸 수 없/], [['반응요약', 'EP01', '--저장'], /--저장을 사용할 수 없/],
    [['게시', 'EP01', '--강제'], /--강제는 잠금해제 명령에서만/], [['잠금해제'], /편 폴더를 하나/], [['잠금해제', '--전체'], /편 폴더를 하나/], [['잠금해제', 'EP01', '--채널', 'en'], /--채널을 쓸 수 없/]]) {
    assert.throws(() => 도구.인자읽기(argv), 글);
  }
  assert.equal(도구.인자읽기(['게시', 'EP01']).실행, false);
  assert.deepEqual([도구.인자읽기(['잠금해제', 'EP01', '--실행', '--강제']).강제, 도구.인자읽기(['잠금해제', 'EP01']).강제], [true, false]);
});

// ───────── 교차 검수 r1 회귀 ─────────
const 한편 = 'ORIG5_시험_EP01';
const 결과경로 = (저장소, folder = 한편) => path.join(저장소.base, folder, '게시', '게시결과.json');

// GA1 · GA2
test('게시는 브라우저를 열기 전에 채널을 잡고, 누르기 전 실패면 풀고, 성공하면 최종 행으로 바꾼다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]), 중간 = [];
  let 답 = { ok: false, 불확실: false, 오류: '로그인이 아님 D:\\제작\\비밀.mp4' };
  const { 부름, deps } = 가짜들(저장소.root, () => { 중간.push(저장소.결과(한편).판); return 답; });
  const 돌리기 = () => 도구.실행하기(['게시', 한편, '--채널', 'tt', '--실행'], deps);

  const 실패 = await 돌리기();
  assert.equal(중간[0].length, 1);
  assert.deepEqual([중간[0][0].계정, 중간[0][0].상태, 중간[0][0].편ID], ['pulse-tiktok', '확인필요', 한편]);
  assert.match(중간[0][0].확인, /게시 진행 중/);
  assert.ok(중간[0][0].진행토큰);
  assert.deepEqual([실패.exitCode, 실패.게시], [1, [{ 채널: 'tt', 상태: '실패', 오류: '로그인이 아님 [경로생략]' }]]);
  assert.deepEqual(저장소.결과(한편).판, []);

  답 = { ok: true, ...가짜게시물.tt, 공개범위: '전체 공개' };
  assert.equal((await 돌리기()).exitCode, 0);
  const [첫행] = 저장소.결과(한편).판;
  assert.deepEqual([첫행.상태, 첫행.게시물ID, '진행토큰' in 첫행], ['게시됨', '222', false]);
  assert.match(첫행.방법, /공개 범위 전체 공개/);
  assert.equal((await 돌리기()).게시.length, 0);
  assert.equal(부름.ego.length, 2);
});

test('실행기가 던져도 확인필요로 남고, 중단된 선점은 다음 실행을 막는다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]), { 부름, deps } = 가짜들(저장소.root, () => { throw new Error('연결 끊김'); });
  const v = await 도구.실행하기(['게시', 한편, '--채널', 'ig', '--실행'], deps);
  assert.deepEqual([v.exitCode, v.게시[0].상태], [1, '확인필요']);
  const [첫행] = 저장소.결과(한편).판;
  assert.deepEqual([첫행.상태, '진행토큰' in 첫행], ['확인필요', false]);
  json쓰기(결과경로(저장소), { 판: [{ 계정: 'pulse-tiktok', 상태: '확인필요', 진행토큰: '죽은실행' }] });
  const 다시 = await 도구.실행하기(['게시', 한편, '--채널', 'tt', '--실행'], deps);
  assert.deepEqual([다시.exitCode, 다시.확인필요, 부름.ego.length], [1, ['tt'], 1]);
});

test('두 실행이 겹치면 한쪽만 브라우저를 열고, 앞 채널이 도는 사이 올라간 채널은 건너뛴다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]);
  const { 부름, deps } = 가짜들(저장소.root, async (_s, { 채널 }) => { await new Promise((r) => setTimeout(r, 30)); return { ok: true, ...가짜게시물[채널] }; });
  const argv = ['게시', 한편, '--채널', 'tt', '--실행'], 둘 = await Promise.all([도구.실행하기(argv, deps), 도구.실행하기(argv, deps)]);
  assert.equal(부름.ego.length, 1);
  assert.deepEqual(둘.map((v) => v.exitCode).sort(), [0, 1]);
  assert.deepEqual(저장소.결과(한편).판.map((r) => r.상태), ['게시됨']);

  const 다른 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]);
  const 끼어듦 = 가짜들(다른.root, (_s, { 채널 }) => {
    const doc = 다른.결과(한편);
    doc.판.push(행('pulse-tiktok', '777', 'https://www.tiktok.com/@synkpulse/video/777')); json쓰기(결과경로(다른), doc);
    return { ok: true, ...가짜게시물[채널] };
  });
  const v = await 도구.실행하기(['게시', 한편, '--채널', 'ig,tt', '--실행'], 끼어듦.deps);
  assert.deepEqual([v.exitCode, v.건너뜀, 끼어듦.부름.ego.length], [0, ['tt'], 1]);
  assert.deepEqual(다른.결과(한편).판.map((r) => [r.계정, r.상태]), [['pulse-instagram', '게시됨'], ['pulse-tiktok', '게시됨']]);
});

test('GA1: 여러 프로세스의 결과기록과 잠금해제가 OS SQLite 잠금으로 줄을 서고, 잠금 파일은 지우지 않으며, 주인이 강제 종료되면 OS가 바로 잠금을 푼다', async (t) => {
  const 죽은진행 = { token: '죽음', pid: 2 ** 30, startedAt: Date.now(), 단계: '선점' };
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'), { 고정댓글상태: '댓글진행중', 댓글진행: 죽은진행 })] }]), file = 결과경로(저장소);
  도구.미반영저널저장(file, { 계정: 'pulse-tiktok', 상태: '게시됨', 게시물ID: 'J1', 주소: 'https://www.tiktok.com/@synkpulse/video/J1' });

  // 잠금 DB는 결과 파일 경로만으로 정해진다(TEMP와 무관). 저장소 안이면 git에 올라가지 않는 .tmp/orig5-locks/에 둔다
  const lockDb = 도구.잠금경로(file);
  assert.match(path.relative(저장소.root, lockDb), /^\.tmp[\\/]orig5-locks[\\/][0-9a-f]{24}\.sqlite$/);
  const 옛TEMP = process.env.TEMP;
  process.env.TEMP = path.join(저장소.root, '다른TEMP');
  try { assert.equal(도구.잠금경로(file), lockDb); } finally { if (옛TEMP === undefined) delete process.env.TEMP; else process.env.TEMP = 옛TEMP; }
  const 바깥 = path.join(os.tmpdir(), 'orig5-바깥', '게시결과.json');
  assert.equal(process.platform === 'win32' ? path.dirname(도구.잠금경로(바깥)).toLowerCase() : path.dirname(도구.잠금경로(바깥)), process.platform === 'win32' ? path.join(path.dirname(바깥), '.orig5-locks').toLowerCase() : path.join(path.dirname(바깥), '.orig5-locks'));

  const 쓰기 = 'const t=require(process.argv[1]);for(let i=0;i<5;i+=1){const r=t.결과기록({결과파일:process.argv[2]},{계정:"pulse-x",상태:"게시됨",게시물ID:process.argv[3]+i});if(!r.ok)throw new Error(r.오류)}';
  const 풀기 = 'const t=require(process.argv[1]);t.실행하기(["잠금해제",process.argv[3],"--실행"],{root:process.argv[2]}).then((v)=>process.stdout.write(JSON.stringify(v)))';
  const 결과 = await Promise.all([
    ...['a', 'b', 'c', 'd'].map((이름) => 자식실행(쓰기, [file, 이름])),
    ...[1, 2].map(() => 자식실행(풀기, [저장소.root, 한편])),
  ]);
  const doc = 저장소.결과(한편), 풀림 = 결과.slice(4).map((x) => JSON.parse(x));
  assert.equal(new Set(doc.판.filter((r) => 도구.정규계정(r) === 'pulse-x').map((r) => r.게시물ID)).size, 20); // 하나도 사라지지 않았다
  assert.deepEqual(doc.판.filter((r) => r.게시물ID === 'J1').length, 1); // 저널은 한 번만 합쳤다
  assert.deepEqual([doc.판[0].고정댓글상태, '댓글진행' in doc.판[0]], ['댓글확인필요', false]);
  assert.deepEqual(풀림.map((v) => v.해제).flat().filter((x) => x.startsWith('고정댓글 진행')), ['고정댓글 진행 pulse-youtube A']); // 두 해제가 같은 행을 두 번 풀지 않는다
  assert.deepEqual([도구.저널목록(file), fs.existsSync(`${path.resolve(file)}.lock`), fs.existsSync(lockDb)], [[], false, true]);

  // 잡은 동안 다른 실행은 기다리다 멈추고 fn을 부르지 않는다. 안쪽 오류는 그대로 올라오고 잠금은 풀린다
  const 놓기 = 잠금쥐기(file);
  let 불림 = false;
  assert.throws(() => 도구.파일잠금실행(file, () => { 불림 = true; }, { 대기ms: 80 }), (e) => e.code === 'ORIG5_LOCKED' && /잠금을 잡고 있어 80ms 기다리다 멈췄습니다/.test(e.message));
  assert.equal(불림, false);
  놓기();
  assert.throws(() => 도구.파일잠금실행(file, () => { throw new Error('안쪽 database is locked'); }), /^Error: 안쪽 database is locked$/);
  assert.equal(도구.파일잠금실행(file, () => 'ok'), 'ok');

  // 잠금을 쥔 채 멈춘 프로세스를 강제 종료하면 아무도 파일을 지우지 않아도 OS가 즉시 잠금을 푼다
  const 붙잡기 = 'const t=require(process.argv[1]);t.파일잠금실행(process.argv[2],()=>{require("node:fs").writeSync(1,"held\\n");Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)})';
  const c = spawn(process.execPath, ['-e', 붙잡기, require.resolve('../tools/오리지널5종게시.js'), file], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  t.after(() => c.kill('SIGKILL'));
  // 본문이 깨져도 자식을 끄고 끝난 것을 본 뒤에 나간다. 먼저 건 폴더 지우기(임시저장소)가 자식이 쥔 잠금 DB 때문에 윈도우에서
  // 던지면 위의 자식 끄기가 빠지고, Atomics.wait로 멈춘 자식이 시험 파일을 붙든다(tests/lib/자식끄기.js).
  try {
    await new Promise((ok) => c.stdout.once('data', ok));
    assert.throws(() => 도구.파일잠금실행(file, () => {}, { 대기ms: 80 }), (e) => e.code === 'ORIG5_LOCKED');
    const 끝 = new Promise((ok) => c.once('exit', ok));
    c.kill('SIGKILL');
    await 끝;
    assert.equal(도구.파일잠금실행(file, () => '바로 잡음', { 대기ms: 2000 }), '바로 잡음');
    assert.deepEqual([fs.existsSync(`${path.resolve(file)}.lock`), fs.existsSync(lockDb)], [false, true]);
  } finally {
    await 자식끄기(c);
  }
});

// GA3 · GA4 · A2
test('병합은 없는 게시물ID를 다른 행에 붙이지 않고, 깨진 판을 빈 목록으로 덮지 않는다', async (t) => {
  const A = 행('pulse-youtube', 'A', 쇼츠('A')), B = 행('pulse-youtube', 'B', 쇼츠('B'), { 재생목록: 목록주소.en }), C = 행('pulse-youtube', 'C', 쇼츠('C'));
  const doc = { 판: [A, B] };
  assert.deepEqual(도구.게시결과병합(doc, C).판, [A, B, C]);
  assert.deepEqual(도구.게시결과병합(doc, { ...A, 댓글: { 내용: '새' } }).판, [{ ...A, 댓글: { 내용: '새' } }, B]);
  assert.throws(() => 도구.게시결과병합(doc, { 계정: 'pulse-youtube', 게시물ID: 'Z', 재생목록: 'x' }), /게시 행을 찾지 못/);
  assert.throws(() => 도구.게시결과병합(doc, { 계정: 'lab-nz-youtube', 게시물ID: 'A', 재생목록: 'x' }), /게시 행을 찾지 못/);
  assert.deepEqual(도구.게시결과병합(doc, { 계정: 'pulse-youtube', 고정댓글상태: '고정됨' }).판, [A, { ...B, 고정댓글상태: '고정됨' }]);

  const 선점 = { 계정: 'pulse-x', 상태: '확인필요', 진행토큰: 'T' };
  // 취소는 ID 없는 선점 행만 지운다. 게시물ID가 든 행은 영수증이므로 토큰만 뗀다
  assert.deepEqual(도구.게시결과병합({ 판: [A, 선점, { ...C, 진행토큰: 'T' }, { ...선점, 게시물ID: '9' }] }, { 취소토큰: 'T' }).판, [A, C, { 계정: 'pulse-x', 상태: '확인필요', 게시물ID: '9' }]);
  assert.deepEqual(도구.게시결과병합({ 판: [선점, A] }, { 계정: 'pulse-x', 상태: '게시됨', 게시물ID: '1', 진행토큰: 'T' }).판, [{ 계정: 'pulse-x', 상태: '게시됨', 게시물ID: '1' }, A]);

  for (const 깨짐 of [{ 판: {} }, {}, { 판: null }]) assert.throws(() => 도구.게시결과병합(깨짐, C), /배열이 아닙니다/);
  assert.deepEqual(도구.게시결과병합(null, C).판, [C]);
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]), file = 결과경로(저장소);
  for (const 글 of ['{"판":{"옛기록":1}}', 'null', '[]', '{"판"']) {
    fs.writeFileSync(file, 글);
    const 기록 = 도구.결과기록({ 결과파일: file }, C); // 깨진 판을 덮지 않고, 영수증은 버리지 않고 저널로 남긴다
    assert.deepEqual([기록.ok, 기록.저널보존], [false, true]);
    await assert.rejects(도구.실행하기(['게시', 한편, '--실행'], 가짜들(저장소.root).deps));
    assert.equal(fs.readFileSync(file, 'utf8'), 글);
  }
  assert.equal(도구.저널목록(file).length, 4);
  // 경로가 든 영수증도 버리지 않고 경로만 가려 남긴다
  const 가림 = 도구.결과기록({ 결과파일: file }, { ...C, 확인: '원본 D:\\제작\\a.mp4' });
  assert.deepEqual([가림.저널보존, 가림.주의], [true, ['영수증에 든 로컬 PC 경로를 가려 적음']]);
  const 저널들 = 도구.저널목록(file).map((f) => fs.readFileSync(f, 'utf8'));
  assert.equal(저널들.length, 5);
  assert.ok(저널들.some((글) => 글.includes('원본 [경로생략]')) && 저널들.every((글) => !글.includes('제작')));
});

// GA5 · A3 · GA7
test('고정댓글은 본 댓글만 적고, 고정됨일 때만 성공이며, 걸리는 문구면 브라우저를 열지 않는다', async (t) => {
  const 판 = [행('pulse-youtube', 'A', 쇼츠('A'))], 글 = { 시각: 지금글, 내용: 'Meet them all' };
  const 돌리기 = async (답, 더 = {}) => {
    const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [{ ...판[0], ...더 }] }]), { 부름, deps } = 가짜들(저장소.root, () => 답);
    const v = await 도구.실행하기(['고정댓글', '--실행'], deps), [r] = 저장소.결과(한편).판;
    return { v, 부름, r, deps };
  };
  const 막힘 = await 돌리기({ ok: true, 누름: true, 댓글있음: false, 고정댓글상태: '고급기능인증대기' });
  assert.deepEqual([막힘.v.exitCode, 막힘.r.댓글, 막힘.r.고정댓글상태], [1, undefined, '고급기능인증대기']);
  assert.equal((await 도구.실행하기(['고정댓글'], 막힘.deps)).대상[0].이미씀, false); // 인증 뒤 다시 돌리면 새로 쓴다

  const 핀막힘 = await 돌리기({ ok: true, 댓글있음: true, 고정댓글상태: '고급기능인증대기' });
  assert.deepEqual([핀막힘.v.exitCode, 핀막힘.r.댓글, 핀막힘.r.고정댓글, 핀막힘.r.고정댓글상태], [1, 글, undefined, '고급기능인증대기']);

  const 모름 = await 돌리기({ ok: false, 불확실: true, 오류: '시간 초과' });
  assert.deepEqual([모름.v.exitCode, 모름.r.댓글, 모름.r.고정댓글상태], [1, undefined, '댓글확인필요']);
  await 도구.실행하기(['고정댓글', '--실행'], 모름.deps);
  assert.match(모름.부름.ego.at(-1).script, /"이미씀":false,"불확실재확인":true/);

  const 찾음 = await 돌리기({ ok: true, 댓글있음: true, 고정댓글상태: '고정됨' }, { 고정댓글상태: '댓글확인필요' });
  assert.deepEqual([찾음.v.exitCode, 찾음.r.댓글, 찾음.r.고정댓글, 찾음.r.고정댓글상태], [0, 글, 글, '고정됨']);
  assert.deepEqual((await 돌리기({ ok: false, 불확실: true, 댓글있음: true })).r.댓글, 글);
  assert.equal((await 돌리기({ ok: false, 불확실: false })).r.고정댓글상태, undefined);

  for (const 나쁜글 of ['Made with Suno', '영상 D:\\제작\\최종.mp4', '   ']) {
    const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판 }]), file = path.join(저장소.base, '오리지널5종_시즌설정.json'), 설정 = json읽기(file);
    설정.seasons[1].en.pinnedComment = 나쁜글; json쓰기(file, 설정);
    const { 부름, deps } = 가짜들(저장소.root);
    for (const argv of [['고정댓글'], ['고정댓글', '--실행']]) {
      const v = await 도구.실행하기(argv, deps);
      assert.deepEqual([v.exitCode, v.문구오류.length], [1, 1], 나쁜글);
    }
    assert.equal(부름.ego.length, 0);
  }
});

// ───────── 브라우저 함수를 가짜 화면에서 돌린다 ─────────
const 글마디 = (data) => ({ nodeType: 3, nodeName: '#text', data, textContent: data, childNodes: [] });
const 링크 = (href, 글) => ({ nodeType: 1, nodeName: 'A', href, textContent: 글, innerText: 글, childNodes: [글마디(글)], getAttribute: (k) => (k === 'href' ? href : null), closest: () => null });
/** 댓글 본문(#content-text)이나 답글(ytd-comment-replies-renderer) 안에 든 링크. 남이 붙인 다른 영상 링크를 흉내 낸다. */
const 안쪽링크 = (href, 칸) => ({ ...링크(href, href), closest: (s) => (s === 칸 ? {} : null) });
const 그림글 = (alt) => ({ nodeType: 1, nodeName: 'IMG', alt, textContent: '', childNodes: [] });
const 요소 = (더 = {}) => ({ nodeType: 1, nodeName: 'DIV', innerText: '', childNodes: [], disabled: false, getClientRects: () => [1], getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }), getAttribute: () => null, setAttribute() {}, removeAttribute() {}, scrollIntoView() {}, matches: () => false, click() {}, closest: () => null, querySelector: () => null, querySelectorAll: () => [], ...더 });
const 본문칸 = (마디들) => 요소({ childNodes: 마디들, innerText: 마디들.map((m) => m.textContent).join('') });
const 선 = 도구.유튜브선택자;
/** 실제 유튜브 댓글 스레드의 퍼머링크(/watch?v=<영상>&lc=<댓글ID>). 쇼츠 패널과 일반 영상 모두 스레드 안에 있다(2026-12-10 실측). */
const 퍼머 = (영상 = 'A', lc = 'c1') => 링크(`/watch?v=${영상}&lc=${lc}`, '1일 전');
/**
 * 실제 구조를 따른 댓글 스레드: 작성자(#author-text) · 본문(#content-text) · 퍼머링크 · 고정 표시. 표시(data-synk5m)를 실제로 들고 있다.
 * 퍼머링크들을 주면 그것만 쓴다(없는 스레드 · 다른 영상 · 섞인 영상을 흉내 낸다). 더로 사각형 · 메뉴 단추 등을 갈아 끼운다.
 */
const 댓글스레드 = ({ 마디들, 핸들 = '@synkpulse', 영상 = 'A', 고정 = () => true, 퍼머링크들 = null, 메뉴 = null, 더 = {} }) => {
  const 속성 = {};
  return 요소({
    속성, getAttribute: (k) => 속성[k] ?? null, setAttribute: (k, v) => { 속성[k] = v; }, removeAttribute: (k) => { delete 속성[k]; },
    querySelector: (s) => (s === 선.본문 ? 본문칸(마디들) : s === 선.작성자 ? 요소({ innerText: 핸들, getAttribute: (k) => (k === 'href' ? `/${핸들}` : null) }) : s === '#action-menu button' ? 메뉴 : null),
    querySelectorAll: (s) => (s === 선.퍼머링크 ? (퍼머링크들 ?? [퍼머(영상)]) : s === 선.고정표시 ? (고정() ? [요소({ innerText: 'Pinned by SYNK' })] : []) : []),
    ...더,
  });
};

/** 보낼 스크립트에서 시작 줄만 떼고 함수를 꺼낸다. 실제로 ego에 실리는 글 그대로를 시험한다. */
function 브라우저함수(종류, 인자, 이름, document, location = { href: 'https://www.youtube.com/' }, window = { scrollBy() {} }, 고침 = (s) => s) {
  const s = 도구.ego스크립트생성(종류, 인자), 몸 = 고침(s.slice(0, s.indexOf('\nawait 에고시작(')));
  return new Function('document', 'location', 'window', `${몸}\nreturn ${이름};`)(document, location, window);
}
/**
 * 고르개(selector)마다 무엇이 보이는지를 함수로 정하는 가짜 화면과 페이지. location은 마지막으로 연 주소다(옮겨 가기를 흉내 내려면 기록.옮김에 넣는다). 채널 전환 단추를 실제로 누르면 기록.전환뒤 화면으로 간다(기록.전환막음이면 남는다). window와 고침(보낼 스크립트를 바꿔 보는 함수)은 시험이 갈아 끼울 수 있다.
 * Studio 왼쪽 탐색 서랍은 기본으로 지금 주소의 채널 하위 링크를 그린다(기록.내비: '자기' · 다른 채널 ID · null이면 서랍 없음, 기록.오류화면이면 오류 화면 요소가 있다).
 * Studio 대시보드(ytcd-channel-dashboard)와 카드 열(ytcd-card-column)은 기본으로 보인다(기록.대시보드 · 기록.카드: false면 없음, '빈'이면 크기 0, 카드 열만 '자식없음'이면 빈 틀).
 * 카드 열 안에는 기록.카드글을 품은 보이는 카드 자식이 있다(기록.카드자식: '빈'이면 크기 0 자식).
 * 일반 영상의 ytd-comments는 찾기가 따로 주지 않으면 문서의 스레드를 품은 초기화된 칸을 기본으로 그린다(기록.댓글칸: false면 없음). 꼬리를 내린 block 값은 기록.내림에 남는다.
 * 영상 화면의 계정 메뉴는 기록.활성핸들로 정한다(undefined면 단추 없음, ''면 메뉴는 열리나 핸들 없음). 메뉴를 연 횟수는 기록.계정메뉴에 센다.
 */
function 가짜화면(찾기) {
  const 쓴글 = { 값: '' }, 기록 = { 주소: [], 누름: [], 옮김: {}, 지금: 'https://www.youtube.com/', 전환막음: false, 전환뒤: 'https://www.youtube.com/account', 내비: '자기', 오류화면: false, 활성핸들: undefined, 계정메뉴: 0, 대시보드: true, 카드: true, 카드글: '채널 분석\n지난 28일 조회수 1.2천', 카드자식: true, 댓글칸: true, 내림: [] };
  const location = { get href() { return 기록.옮김[기록.지금] || 기록.지금; }, get pathname() { return new URL(this.href).pathname; } };
  const 기본 = (sel) => {
    if (sel === 'ytcp-navigation-drawer') {
      const id = 기록.내비 === '자기' ? /^https:\/\/studio\.youtube\.com\/channel\/([^/?#]+)/.exec(location.href)?.[1] : 기록.내비;
      return id ? 요소({ querySelectorAll: (s) => (s === 'a[href]' ? [링크('https://support.google.com/youtube', '도움말'), 링크(`/channel/${id}`, '대시보드'), 링크(`/channel/${id}/videos/upload`, '콘텐츠')] : []) }) : [];
    }
    if (sel === 'ytcp-error-page, ytcp-permission-denied, .permission-error') return 기록.오류화면 ? 요소() : [];
    const 빈칸 = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }) };
    if (sel === 선.스튜디오대시보드) return 기록.대시보드 ? 요소(기록.대시보드 === '빈' ? 빈칸 : {}) : [];
    const 카드열 = () => 요소({ ...(기록.카드 === '빈' ? 빈칸 : {}), children: 기록.카드 === '자식없음' ? [] : [요소({ innerText: 기록.카드글, ...(기록.카드자식 === '빈' ? 빈칸 : {}) })] });
    if (sel === 선.스튜디오카드) return 기록.카드 ? [카드열(), 카드열()] : [];
    if (sel === '#avatar-btn') return 기록.활성핸들 === undefined ? [] : 요소({ click() { 기록.계정메뉴 += 1; } });
    if (sel === 'ytd-active-account-header-renderer #channel-handle') return 기록.활성핸들 ? 요소({ innerText: ` ${기록.활성핸들}\n` }) : [];
    return undefined;
  };
  const 모두 = (sel) => {
    const v = [기본(sel) ?? 찾기(sel, 기록, 쓴글) ?? []].flat();
    return v.length || sel !== 선.일반댓글 || !기록.댓글칸 ? v : [댓글칸];
  };
  const 머리 = 요소();
  const 댓글칸 = 요소({
    scrollIntoView: (o) => { 기록.내림.push('칸:' + o?.block); },
    // 스레드가 없으면 실제 빈 댓글 칸처럼 숫자 없는 머리(「댓글」)와 목록 칸(#contents)이 붙어 있다
    querySelectorAll: (s) => (s === 선.스레드 ? 모두(s) : s === 선.초기화표식 ? [머리] : s === 선.댓글머리 ? [요소({ innerText: '댓글' })] : s === 선.목록칸 ? [요소()] : []),
    querySelector: (s) => (s === 선.초기화표식 ? 머리 : s === 선.스레드 ? 모두(s)[0] || null : null),
  });
  const document = { querySelectorAll: 모두, querySelector: (sel) => 모두(sel)[0] || null, body: 요소() };
  const p = {
    goto: async (url) => { 기록.주소.push(url); 기록.지금 = url; 쓴글.값 = ''; }, waitForTimeout: async () => {}, waitForSelector: async () => {}, setInputFiles: async () => {}, click: async (sel) => { 기록.누름.push(sel); if (sel === '[data-synk5-sw="1"]' && !기록.전환막음) 기록.지금 = 기록.전환뒤; },
    evaluate: async (fn, arg) => fn(arg),
    keyboard: { press: async (k) => { if (k === 'Enter') 쓴글.값 += '\n'; if (k === 'Backspace') 쓴글.값 = ''; if (k === 'Escape') 기록.누름.push('Escape'); }, insertText: async (s) => { 쓴글.값 += s; } },
  };
  return { document, p, 기록, location, window: { scrollBy() {}, scrollY: 0, innerWidth: 1280, innerHeight: 720 } };
}
async function 돌려보기(종류, 이름, a, 화면) {
  const S = { 누름: false };
  try { await 브라우저함수(종류, a, 이름, 화면.document, 화면.location, 화면.window, 화면.고침)(화면.p, a, S); return { S, 오류: null }; } catch (e) { return { S, 오류: e.message }; }
}

// GA5 · GA6
test('댓글 찾기는 작성자와 본문 전체를 대조하고, 제출 뒤 인증 창이 뜨면 실제 등록 여부를 본다', async () => {
  const 주소 = 'https://synk.im/en/pulse/casting/#character', 앞글 = 'Meet all five workshop characters in our official Casting Book: ', 내용 = 앞글 + 주소;
  const 감싼 = `https://www.youtube.com/redirect?event=comments&q=${encodeURIComponent(주소)}`, 줄인 = 'https://synk.im/en/pulse/casti...';
  const 댓글 = (마디들, 핸들 = '@synkpulse') => 댓글스레드({ 마디들, 핸들 });
  const 맞는글 = 댓글([글마디(앞글), 링크(감싼, 줄인)]);
  const 돌리기 = async ({ 처음 = [], 제출뒤 = 처음, 모달 = false, 인자 = {} }) => {
    let 냄 = false, 창 = false; // 창: 떠 있으면 뜰 때까지 누른 Escape 수
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      const 누른Esc = 기록.누름.filter((x) => x === 'Escape').length;
      if (창 !== false && 누른Esc > 창) 창 = false; // 창이 뜬 뒤에 누른 Escape만 창을 닫는다(계정 메뉴를 닫은 앞선 Escape는 아니다)
      if (sel === 'ytd-account-item-renderer') return 요소({ innerText: 'SYNK\n@synkpulse' });
      if (sel === 'ytd-comment-thread-renderer') return 냄 ? 제출뒤 : 처음;
      if (sel.includes('#submit-button')) return 요소({ click() { 냄 = true; 창 = 모달 ? 누른Esc : false; } });
      if (sel.includes('#contenteditable-root')) return 요소({ innerText: 쓴글.값 });
      if (sel.includes('#simplebox-placeholder')) return 요소();
      if (sel.includes('ytcp-dialog')) return 창 !== false ? 요소({ innerText: '고급 기능 이용하기' }) : [];
      return [];
    });
    화면.기록.활성핸들 = '@SynkPulse'; // 대소문자만 다른 핸들은 같은 계정이다
    const v = await 돌려보기('고정댓글', '댓글고정하기', { 채널: 'yt-en', 게시물ID: 'A', 내용, 핸들: '@synkpulse', ...인자 }, 화면);
    return { ...v, 냄 };
  };
  for (const 처음 of [[댓글([글마디(내용)])], [맞는글]]) {
    const v = await 돌리기({ 처음 });
    assert.deepEqual([v.오류, v.S.고정댓글상태, v.냄], [null, '고정됨', false]);
  }
  // 앞부분만 같은 글, 핸들이 비슷한 남의 글, 링크가 다른 글은 내 댓글이 아니다
  const 남의것 = [댓글([글마디(앞글)]), 댓글([글마디(내용)], '@synkpulse2'), 댓글([글마디(앞글), 링크(감싼.replace('casting', 'other'), 줄인)])];
  assert.match((await 돌리기({ 처음: 남의것, 인자: { 이미씀: true } })).오류, /찾지 못함/);
  assert.equal((await 돌리기({ 처음: [...남의것, 맞는글], 인자: { 이미씀: true } })).S.고정댓글상태, '고정됨');
  const 재확인 = await 돌리기({ 인자: { 불확실재확인: true } });
  assert.deepEqual([재확인.냄, 재확인.S.누름], [false, false]);
  assert.match(재확인.오류, /두 번 쓰지 않으려고/);

  for (const [제출뒤, 있음] of [[[], false], [[맞는글], true]]) {
    const v = await 돌리기({ 제출뒤, 모달: true });
    assert.deepEqual([v.오류, v.냄, v.S.댓글있음, v.S.고정댓글상태], [null, true, 있음, '고급기능인증대기']);
  }
});

// GA11
test('X는 예전 글을 빼고 본문 전체로 새 글을 찾으며, 답글은 부모 타래 아래에서만 찾는다', async () => {
  const 앞 = 'A tiny workshop story that shares its first forty characters ', 글 = [`${앞}☕ Crafted with AI. https://synk.im/pulse`, 'Second post. synk.im/en/pulse'];
  const 트윗 = (id, 마디들) => 요소({ querySelector: () => 본문칸(마디들), querySelectorAll: () => [링크(`/synk_pulse/status/${id}`, '1m')] });
  const 첫글 = (id) => 트윗(id, [글마디(앞), 그림글('☕'), 글마디(' Crafted with AI. '), 링크('https://t.co/abc', 'synk.im/pulse')]);
  const 답글 = (id) => 트윗(id, [글마디('Second post. '), 링크('https://t.co/def', 'synk.im/en/pulse')]);
  const 비슷한 = 트윗('3', [글마디(`${앞}but differs.`)]);
  const 돌리기 = (새첫글, 타래, 올릴글 = 글) => {
    let 올린수 = 0;
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      if (sel === 'a[data-testid="AppTabBar_Profile_Link"]') return 링크('/synk_pulse', '프로필');
      const 트윗들 = 기록.주소.at(-1).includes('/status/') ? 타래(올린수, 기록.주소.at(-1)) : [첫글('1'), ...(올린수 ? 새첫글 : [])];
      if (sel === 'article[data-testid="tweet"]') return 트윗들;
      if (sel.startsWith('article[data-testid="tweet"] a')) return 트윗들.flatMap((x) => x.querySelectorAll());
      if (sel.includes('tweetTextarea_0')) return 요소({ innerText: 쓴글.값 });
      if (sel.includes('attachments')) return 요소({ querySelector: () => 요소() });
      if (sel === '[role=dialog]') return 요소({ querySelectorAll: (s) => (s.startsWith('input') ? [요소({ parentElement: 요소({ innerText: 'Made with AI' }), matches: () => true, checked: true })] : [요소({ innerText: 'Done' })]) });
      if (sel.includes('tweetButtonInline')) return 요소({ click() { 올린수 += 1; } });
      if (sel.includes('contentDisclosureButton')) return 요소();
      return [];
    });
    return 돌려보기('x', '엑스올리기', { 글: 올릴글, 영상: 'v.mp4', 커버: 'c.png' }, 화면);
  };
  // 1은 같은 본문의 옛 고정 글, 50은 부모 위에 있는 같은 본문의 글
  const 됨 = await 돌리기([비슷한, 첫글('100')], (n) => [답글('50'), 첫글('100'), ...(n > 1 ? [답글('101')] : [])]);
  assert.deepEqual([됨.오류, 됨.S.게시물ID, 됨.S.답글주소], [null, '100', 'https://x.com/synk_pulse/status/101']);
  const 못찾음 = await 돌리기([비슷한], () => []);
  assert.deepEqual([못찾음.오류, 못찾음.S.게시물ID, 못찾음.S.누름], ['올린 첫 글을 찾지 못함', undefined, true]);
  const 답없음 = await 돌리기([첫글('100')], () => [답글('50'), 첫글('100')]);
  assert.deepEqual([답없음.오류, 답없음.S.게시물ID], ['답글을 찾지 못함', '100']);

  // r2 GA7: 주소는 도메인과 경로까지 본다. ep5를 올렸는데 ep6 글이 새로 보이면 그 글이 아니다
  const 주소글 = ['https://synk.im/ep5 Watch now', 'Second post. synk.im/en/pulse'];
  const 주소첫글 = (경로) => 트윗('100', [링크('https://t.co/x', 경로), 글마디(' Watch now')]);
  const 주소타래 = (n) => [주소첫글('https://synk.im/ep5/'), ...(n > 1 ? [답글('101')] : [])];
  const 다른주소 = await 돌리기([주소첫글('synk.im/ep6')], 주소타래, 주소글);
  assert.deepEqual([다른주소.오류, 다른주소.S.게시물ID], ['올린 첫 글을 찾지 못함', undefined]);
  const 같은주소 = await 돌리기([주소첫글('https://synk.im/ep5/')], 주소타래, 주소글); // 숨은 https://와 끝 /는 같은 주소로 본다
  assert.deepEqual([같은주소.오류, 같은주소.S.게시물ID, 같은주소.S.답글주소], [null, '100', 'https://x.com/synk_pulse/status/101']);

  // r2 GA23: 부모 화면에서 아래에 보여도, 그 글 화면에서 바로 위 글이 부모가 아니면 직속 답글이 아니다
  const 남의답 = 트윗('102', [글마디('Someone else replied.')]);
  const 손자 = await 돌리기([첫글('100')], (n, 주소) => (n > 1 || 주소.endsWith('/101') ? [답글('50'), 첫글('100'), 남의답, 답글('101')] : [답글('50'), 첫글('100')]));
  assert.deepEqual([손자.오류, 손자.S.답글주소], ['답글을 찾지 못함', undefined]);
});

// GA18 · r3 GA12
test('재생목록은 보이는 목록 머리 하나의 제목과 list 값을 먼저 보고, 켜진 칸은 다시 누르지 않으며, 체크가 이 목록 하나만 늘 때만 저장한다', async () => {
  const 돌리기 = async (칸들, { 목록안 = true, 머리들 = [{ 제목: 'Season 1', 보임: true }], 처음부터 = false, 옮김 = null, 같이켜짐 = null, 저장뒤보임 = true } = {}) => {
    const 켬 = 칸들.map(([, v]) => v), 누른 = [];
    let 저장 = false;
    const 보임 = (v) => () => (v ? [1] : []);
    const 영상링크 = { ...링크('https://www.youtube.com/watch?v=VID&list=PL1&index=1', ''), closest: () => null };
    const 화면 = 가짜화면((sel) => {
      if (sel === 'ytd-account-item-renderer') return 요소({ innerText: '@synkpulse' });
      // Studio 칸은 Polymer 자료(playlistId)로 목록 ID를 들고 있다. 세 번째 값을 주지 않으면 Season 1은 PL1, 나머지는 다른 ID다
      if (sel.includes('ytcp-checkbox-lit')) return 칸들.map(([제목, , 준ID], i) => {
        const 목록ID = 준ID === undefined ? (제목 === 'Season 1' ? 'PL1' : `PLother${i}xxxxxxxx`) : 준ID;
        const 칸 = { getAttribute: (k) => (k === 'aria-checked' && 켬[i] !== null ? String(켬[i]) : null), click() { 누른.push(제목); 켬[i] = !켬[i]; if (같이켜짐 !== null) 켬[같이켜짐] = true; } };
        return 요소({ parentElement: 요소({ innerText: 제목 }), querySelector: (s) => (s === '[role=checkbox]' ? 칸 : null), ...(목록ID ? { playlistId: 목록ID } : {}) });
      });
      if (sel === 'ytcp-playlist-dialog') return 요소({ querySelectorAll: () => [요소({ innerText: 'Done' })] });
      // 숨은 머리와 그 안의 제목은 화면에 그려지지 않는다. 화면 다른 곳의 #title · h1은 도구가 묻지 않아야 한다
      if (sel === 'ytd-playlist-header-renderer') return 머리들.map((h) => 요소({ getClientRects: 보임(h.보임), querySelectorAll: () => [요소({ innerText: h.제목, getClientRects: 보임(h.보임) })] }));
      if (/^(#title|h1|yt-dynamic-sizing-formatted-string)/.test(sel)) throw new Error('전역 제목을 읽음: ' + sel);
      if (sel === 'a[href]') return 목록안 && (처음부터 || (저장 && 저장뒤보임)) ? [영상링크] : [];
      if (sel === '#save') return 요소({ hasAttribute: () => true, click() { 저장 = true; } });
      return sel.includes('ytcp-video-metadata-playlists') ? 요소() : [];
    });
    if (옮김) 화면.기록.옮김['https://www.youtube.com/playlist?list=PL1'] = 옮김;
    const v = await 돌려보기('재생목록', '재생목록넣기', { 채널: 'yt-en', 핸들: '@synkpulse', 게시물ID: 'VID', 제목: 'Season 1', playlistId: 'PL1' }, 화면);
    return { ...v, 누른, 저장, 켬, 주소: 화면.기록.주소, 스튜디오: 화면.기록.주소.some((u) => u.includes('studio.youtube.com')) };
  };
  const 됨 = await 돌리기([['Season 1', false], ['Other', true]]);
  assert.deepEqual([됨.오류, 됨.누른, 됨.저장, 됨.켬], [null, ['Season 1'], true, [true, true]]);
  assert.deepEqual(됨.주소.slice(1, 3), ['https://www.youtube.com/playlist?list=PL1', 'https://studio.youtube.com/video/VID/edit']); // 채널 전환 뒤 Studio보다 목록을 먼저 연다

  // 이미 켜진 칸은 다시 누르지 않는다. 목록 화면에 아직 안 보이면 확인필요로 멈춘다
  const 이미켬 = await 돌리기([['Season 1', true]]);
  assert.deepEqual([이미켬.누른, 이미켬.저장, 이미켬.켬], [[], false, [true]]);
  assert.match(이미켬.오류, /확인하지 못함\(확인필요, 다시 누르지 않음\): PL1/);
  // 저장했는데 반영이 늦으면 다시 누르지 않고 확인필요로 멈춘다
  const 늦음 = await 돌리기([['Season 1', false]], { 저장뒤보임: false });
  assert.deepEqual([늦음.누른, 늦음.저장], [['Season 1'], true]);
  assert.match(늦음.오류, /확인필요, 다시 누르지 않음/);

  // 같은 제목이 둘, 읽을 수 없는 체크 상태, 다른 칸이 함께 켜진 경우는 누르지 않거나 저장하지 않는다
  const 겹침 = await 돌리기([['Season 1', false], ['Season 1', false]]);
  assert.deepEqual([겹침.누른, 겹침.저장], [[], false]);
  assert.match(겹침.오류, /둘 이상/);
  const 모름 = await 돌리기([['Season 1', false], ['Other', null]]);
  assert.deepEqual([모름.오류, 모름.누른], ['재생목록 체크 상태를 읽지 못함', []]);
  const 같이 = await 돌리기([['Season 1', false], ['Other', false]], { 같이켜짐: 1 });
  assert.deepEqual([같이.오류, 같이.누른, 같이.저장], ['재생목록 체크가 이 목록 하나만 늘지 않아 저장하지 않음', ['Season 1'], false]);

  // 목록 화면: list 값이 다르거나, 보이는 머리의 제목이 하나로 맞지 않으면 Studio를 열지 않는다. 이미 들어 있으면 Studio를 열지 않는다
  const 옮겨감 = await 돌리기([['Season 1', false]], { 옮김: 'https://www.youtube.com/playlist?list=PL2' });
  assert.deepEqual([옮겨감.오류, 옮겨감.스튜디오], ['재생목록 화면의 list 값이 설정과 다름: PL1', false]);
  for (const 머리들 of [[{ 제목: 'Season 1 (old)', 보임: true }], [{ 제목: 'Season 1', 보임: false }], [], [{ 제목: 'Season 1', 보임: true }, { 제목: 'Season 2', 보임: true }], [{ 제목: 'Season 1', 보임: false }, { 제목: 'Season 1 (old)', 보임: true }]]) {
    const v = await 돌리기([['Season 1', false]], { 머리들 });
    assert.deepEqual([v.오류, v.스튜디오, v.누른], ['대상 재생목록의 실제 제목이 설정과 다름: PL1', false, []], JSON.stringify(머리들));
  }
  const 숨은옛머리 = await 돌리기([['Season 1', false]], { 머리들: [{ 제목: 'Season 1 (old)', 보임: false }, { 제목: 'Season 1', 보임: true }] });
  assert.equal(숨은옛머리.오류, null);
  const 이미 = await 돌리기([['Season 1', false]], { 처음부터: true });
  assert.deepEqual([이미.오류, 이미.S.이미있음, 이미.누른, 이미.스튜디오], [null, true, [], false]);
});

test('r2: 재생목록 대상은 list 값을 정확히 비교해 PLabc1234를 PLabc123으로 보지 않는다', () => {
  const 목록 = (id) => `https://www.youtube.com/playlist?list=${id}`;
  const 설정 = { en: { playlistId: 'PLabc123', playlistTitle: 'S1', playlistUrl: 목록('PLabc123') }, kr: { playlistId: 'KR', playlistTitle: '시즌 1', playlistUrl: 목록('KR') } };
  const 편들 = [{ code: 'EP01', folder: 'a', 결과: { 판: [
    행('pulse-youtube', 'A', 쇼츠('A'), { 재생목록: 목록('PLabc1234') }), 행('lab-nz-youtube', 'B', 쇼츠('B'), { 재생목록: 'https://www.youtube.com/watch?v=B&list=KR' }),
  ] } }, { code: 'EP02', folder: 'b', 결과: { 판: [행('pulse-youtube', 'C', 쇼츠('C'), { 재생목록: 목록('PLabc123') }), 행('lab-nz-youtube', 'D', 쇼츠('D'), { 재생목록: '깨진 주소 KR' })] } }];
  assert.deepEqual(도구.재생목록대상찾기(편들, 설정).map((x) => x.게시물ID), ['A', 'D']);
});

// GA9 · GA10 · r3 GA7
test('틱톡은 전체 공개를 확인해야 누르고, 새 영상 화면의 작성자와 전용 캡션 요소 하나가 원고와 정확히 같은 영상이 하나일 때만 주소를 적는다', async () => {
  const 캡션 = 'Tiny story. Crafted with AI. #SYNK';
  /** 새것: [영상ID, 캡션 요소 글(문자열이나 배열), 작성자?]. 목록 줄 요약은 잘려 있어도 상관없다. */
  const 돌리기 = async ({ 범위 = 'Everyone', 고쳐짐 = true, 새것 = [] }) => {
    let 값 = 범위, 올림 = false;
    const 영상줄 = (id) => ({ ...링크(`https://www.tiktok.com/@synkpulse/video/${id}`, 'Tiny story. Craf…'), parentElement: null });
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      const 지금 = 새것.find(([id]) => (기록.주소.at(-1) || '').endsWith(`/video/${id}`));
      if (sel === 'a[href*="/video/"]') return [영상줄('1'), ...(올림 ? 새것.flatMap(([id]) => [영상줄(id), 영상줄(id)]) : [])];
      if (sel === '[data-e2e="browse-video-desc"], [data-e2e="video-desc"]') return 지금 ? [지금[1]].flat().map((글) => 요소({ innerText: 글 })) : [];
      if (sel === '[data-e2e="browse-username"], [data-e2e="video-author-uniqueid"]') return 지금?.[2] ? [요소({ innerText: 지금[2] })] : [];
      if (sel === '*') return [
        요소({ innerText: 'AI-generated content', children: [], querySelector: () => ({ checked: true }) }),
        요소({ innerText: 'Who can watch this video', children: [], parentElement: 요소({ innerText: `Who can watch this video\n${값}`, querySelectorAll: () => [요소({ innerText: 값 })] }) }),
      ];
      if (sel.startsWith('[role=option]')) return 요소({ innerText: 'Everyone' });
      if (sel === 'div.public-DraftEditor-content') return 요소({ innerText: 쓴글.값 });
      if (sel.includes('post_video_button')) return 요소({ click() { 올림 = true; } });
      return [];
    });
    화면.document.body.innerText = 'Uploaded';
    const 원래클릭 = 화면.p.click, 원래평가 = 화면.p.evaluate;
    화면.p.click = async (sel) => { if (sel === '[data-synk5o]' && 고쳐짐) 값 = 'Everyone'; return 원래클릭(sel); };
    화면.p.evaluate = (fn, arg) => (String(fn).includes('passport') ? Promise.resolve('synkpulse') : 원래평가(fn, arg));
    return { ...(await 돌려보기('tt', '틱톡올리기', { 영상: 'v.mp4', 캡션 }, 화면)), 올림 };
  };
  const 됨 = await 돌리기({ 새것: [['2', '다른 글'], ['3', `  ${캡션.replaceAll(' ', '\n')}​`, '@synkpulse']] });
  assert.deepEqual([됨.오류, 됨.S.게시물ID, 됨.S.주소, 됨.S.공개범위], [null, '3', 'https://www.tiktok.com/@synkpulse/video/3', '전체 공개']);
  assert.equal((await 돌리기({ 범위: 'Only you', 새것: [['3', 캡션]] })).S.게시물ID, '3');
  // 없거나, 다른 글이거나, 태그가 더 붙었거나, 캡션 요소가 0개 · 2개거나, 작성자가 다르거나, 맞는 영상이 둘이면 비워 둔다
  for (const 새것 of [[], [['2', '다른 글']], [['3', `${캡션} #teaser`]], [['3', []]], [['3', [캡션, 캡션]]], [['3', 캡션, '@someone']], [['2', 캡션], ['3', 캡션]]]) {
    const v = await 돌리기({ 새것 });
    assert.deepEqual([v.오류, v.올림, v.S.게시물ID, v.S.누름], [null, true, undefined, true], JSON.stringify(새것));
  }
  const 비공개 = await 돌리기({ 범위: 'Friends', 고쳐짐: false });
  assert.match(비공개.오류, /공개 범위/);
  assert.deepEqual([비공개.올림, 비공개.S.누름], [false, false]);
});

// r3 GA7
test('캡션 대조는 전용 캡션 요소의 전체 글이 원고와 정규화 뒤 정확히 같을 때만 맞는다', () => {
  const 캡션 = 'Watch our new film #EP06';
  assert.equal(도구.캡션맞음('Watch our new film #EP06 #teaser', 캡션), false);
  for (const 본문 of ['Watch our new film #EP05', 'Watch our new film #EP060', 'xWatch our new film #EP06', 'synkpulse Watch our new film #EP06', 'synkpulse\nWatch our new film #EP06\n3 likes', 'Watch our new film', 'Watch our new film #EP06.', '']) {
    assert.equal(도구.캡션맞음(본문, 캡션), false, 본문);
  }
  for (const 본문 of [캡션, 'Watch  our\nnew film #EP06\n', `${캡션}​`, `﻿${캡션}`, 'Watch our new film #EP06', `${캡션}\r\n`, `${캡션}️`]) {
    assert.equal(도구.캡션맞음(본문, 캡션), true, JSON.stringify(본문));
  }
  assert.equal(도구.캡션맞음('한글 캡션', '한글 캡션'), true); // 풀어 쓴 한글도 NFC로 맞춘다
  assert.equal(도구.캡션맞음('아무 글', ''), false);
  assert.equal(도구.캡션맞음('', ''), false);
  assert.equal(도구.캡션정규화(' a ​b\r\n c '), 'a b c');
  const 긴 = 'Vito opens the workshop at dawn and the espresso machine answers back. Crafted with AI. #SYNK';
  assert.equal(도구.캡션맞음(긴.replace('Crafted with AI. ', ''), 긴), false);
});

// GA8 · A5
test('로컬 경로는 문구 검사, 저장, 가리기가 같은 기준으로 다루고 웹 주소는 건드리지 않는다', (t) => {
  const { root } = 임시저장소(t, []), file = path.join(root, 'a.json');
  for (const 경로 of ['C:\\video.mp4', 'D:\\제작\\미공개\\최종.mp4', 'D:/video.mp4', '\\\\nas\\share\\a.mp4', '/Users/yuho/a.mp4', '/home/yuho/a.mp4', 'file:///C:/a.mp4']) {
    for (const 글 of [경로, `파일 ${경로} 확인`, `「${경로}」`]) {
      assert.deepEqual(도구.금지어검사(글).errors, ['로컬 PC 경로'], 글);
      for (const v of [{ 값: 글 }, { 안: [{ 값: 글 }] }, { [글]: 1 }]) assert.throws(() => 도구.원자적JSON저장(file, v), /로컬 PC 경로/, 글);
      const 가림 = 도구.경로가리기(글);
      assert.ok(가림.includes('[경로생략]') && !도구.로컬경로포함(가림), 가림);
      도구.원자적JSON저장(file, { 값: 가림 });
    }
  }
  for (const 글 of ['https://synk.im/pulse/casting/#character', 'http://synk.im/Users/a', 'https://synk.im/home/a', '시각 09:30/10:00', 'A/B 시험']) {
    assert.deepEqual(도구.금지어검사(글), { ok: true, errors: [] }, 글);
    assert.equal(도구.경로가리기(글), 글);
    도구.원자적JSON저장(file, { 값: 글 });
  }
});

// A6
test('한글 경로의 영상과 커버는 영문 임시 경로로 넘기고 성공이든 실패든 지운다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]), 본것 = [];
  const { deps } = 가짜들(저장소.root, (script, { 채널 }) => {
    const a = JSON.parse(/\nawait 에고시작\((\{.*\}), [^,]+, \(v\) =>/.exec(script)[1]);
    for (const f of [a.영상, a.커버].filter(Boolean)) 본것.push([f, /^[\x20-\x7E]+$/.test(f), fs.readFileSync(f, 'utf8')]);
    if (채널 === 'x') throw new Error('끊김');
    return { ok: true, ...가짜게시물[채널] };
  });
  await 도구.실행하기(['게시', 한편, '--채널', 'ig,x', '--실행'], deps);
  assert.deepEqual(본것.map(([f, ...더]) => [path.basename(f), ...더]), ['EP01_ig_video.mp4', 'EP01_ig_cover.png', 'EP01_x_video.mp4', 'EP01_x_cover.png'].map((f) => [f, true, 'fake']));
  for (const [f] of 본것) assert.equal(fs.existsSync(path.dirname(f)), false);
  assert.doesNotMatch(저장소.결과글(한편), /orig5-stage/);
});

// GA18
test('옛 재생목록 주소가 적힌 편도 재생목록 대상이 된다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'), { 재생목록: 'https://www.youtube.com/playlist?list=OLD' }), 행('lab-nz-youtube', 'B', 쇼츠('B'), { 재생목록: 목록주소.kr })] }]);
  const { 부름, deps } = 가짜들(저장소.root, () => ({ ok: true }));
  const v = await 도구.실행하기(['재생목록', '--실행'], deps);
  assert.deepEqual(v.대상.map((x) => [x.채널, x.playlistId]), [['yt-en', 'EN']]);
  assert.match(부름.ego[0].script, /"playlistId":"EN"/);
  assert.equal(저장소.결과(한편).판[0].재생목록, 목록주소.en);
  assert.equal((await 도구.실행하기(['재생목록'], deps)).대상수, 0);
});

// GA13 · A1 · GA14
test('다른 시즌 폴더는 점검, 성과등록, 반응요약에 섞이지 않고 시즌별로 따로 저장된다', async (t) => {
  const 둘 = 'ORIG5_시험_S2_EP01', 밖 = 'ORIG5_시험_밖';
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'))] }, { code: 'S2EP01', folder: 둘, 시즌: 2, 판: [행('pulse-youtube', 'B', 쇼츠('B'))] }, { folder: 밖, 시즌밖: true }]);
  fs.writeFileSync(path.join(저장소.base, 한편, '게시', 'synkpulse_en_package.json'), '{"platforms":{}}'); // 시즌 1 문구를 깨뜨린다
  fs.writeFileSync(결과경로(저장소, 밖), '{"판":1}');
  fs.writeFileSync(path.join(저장소.root, 'docs', '_ops', '게시성과.jsonl'), ['A', 'B'].map((id) => JSON.stringify({ url: 쇼츠(id), at: '2026-12-11T00:00:00Z', metrics: { views: id === 'A' ? 1000 : 7 } })).join('\n'));
  const { 부름, deps } = 가짜들(저장소.root);

  const 점검 = await 도구.실행하기(['점검', '--시즌', '2'], deps);
  assert.deepEqual([점검.exitCode, 점검.편수, 점검.편[0].folder, 점검.시즌밖.map((e) => e.folder).sort()], [0, 1, 둘, [한편, 밖].sort()]);
  assert.match(점검.시즌밖.find((e) => e.folder === 밖).읽기오류, /배열이 아닙니다/);
  assert.equal((await 도구.실행하기(['점검', '--시즌', '1'], deps)).exitCode, 1);
  await assert.rejects(도구.실행하기(['점검', 한편, '--시즌', '2'], deps), /시즌 2 설정에 없습니다/); // 콕 집어도 다른 시즌 편은 다루지 않는다

  const 등록 = await 도구.실행하기(['성과등록', '--시즌', '2', '--실행'], deps);
  assert.deepEqual([등록.대상수, 부름.post.map(([, b]) => b.url)], [1, [쇼츠('B')]]);
  const 요약 = await 도구.실행하기(['반응요약', '--시즌', '2', '--저장', '--실행'], deps);
  assert.deepEqual([요약.합계.조회수, 요약.저장], [7, 'docs/마케팅/오리지널5종_시즌2_성과.json']);
  assert.deepEqual(fs.readdirSync(저장소.base).filter((f) => f.endsWith('_성과.json')), ['오리지널5종_시즌2_성과.json']);
  await assert.rejects(도구.실행하기(['반응요약', 'EP01', '--저장', '--실행'], deps), /--저장을 사용할 수 없/);
});

// GA15 · GA16
test('성과등록은 채널을 거르고, 못 넣는 행은 누락으로 드러낸다', async (t) => {
  const 판 = [행('pulse-youtube', 'A', 쇼츠('A')), 행('pulse-x', '1', 'https://x.com/synk_pulse/status/1'), 행('pulse-tiktok', '3', 'https://www.tiktok.com/@synkpulse/video/3')];
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판 }]), { 부름, deps } = 가짜들(저장소.root), 등록 = (...더) => 도구.실행하기(['성과등록', ...더], deps);
  for (const 더 of [[], ['--채널', 'all']]) { const v = await 등록(...더); assert.deepEqual([v.exitCode, v.대상수, v.누락수], [0, 2, 1]); }
  const en = await 등록('--채널', 'yt-en', '--실행');
  assert.deepEqual([en.exitCode, en.누락수, 부름.post.map(([, b]) => b.channelId)], [0, 0, ['ch-yt']]);
  const x = await 등록('--채널', 'x', '--실행');
  assert.deepEqual([x.ok, x.exitCode, x.대상수, x.누락.map((r) => r.계정), 부름.post.length], [false, 1, 0, ['pulse-x'], 1]);
  await assert.rejects(등록('--채널', 'facebook'), /모르는 채널/);

  const 이상한 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('모르는계정', '9', 'https://example.com/9'), { ...판[0], 주소: undefined }] }]);
  const v = await 도구.실행하기(['성과등록'], 가짜들(이상한.root).deps);
  assert.deepEqual([v.exitCode, v.누락.map((r) => [r.계정, r.예상미연동])], [1, [['모르는계정', false], ['pulse-youtube', false]]]);
  const 설정 = 도구.시즌설정읽기(ROOT);
  assert.deepEqual([설정.workspaceChannels['pulse-x'], Boolean(설정.workspaceUnlinkedChannels['pulse-x'])], [undefined, true]);
});

// GA17
test('반응집계는 나중 관측에 빠진 지표를 지우지 않고 실제 0과 미관측을 나눈다', () => {
  const 편들 = [{ code: 'EP01', folder: 'a', leads: ['비토'], 결과: { 판: [행('pulse-youtube', 'A', 쇼츠('A'))] } }, { code: 'EP02', folder: 'b', leads: ['비토'], 결과: { 판: [행('pulse-youtube', 'B', 쇼츠('B'))] } }];
  const 관측 = [{ url: 쇼츠('A'), at: '2026-12-11T09:00:00Z', metrics: { views: 100, likes: 5 } }, { url: 쇼츠('A'), at: '2026-12-11T15:00:00Z', metrics: { likes: 6 } }, { url: 쇼츠('B'), at: '2026-12-11T15:00:00Z', metrics: { likes: 0, views: null } }];
  for (const 행들 of [관측, [...관측].reverse()]) {
    const v = 도구.반응집계(편들, 행들), [a, b] = v.편별;
    assert.deepEqual([a.조회수, a.좋아요, a.조회수측정, a.좋아요측정, a.댓글측정], [100, 6, 1, 1, 0]);
    assert.deepEqual([b.조회수, b.조회수측정, b.좋아요, b.좋아요측정], [0, 0, 0, 1]);
    assert.deepEqual([v.캐릭터별[0].평균조회수, v.캐릭터별[0].평균좋아요, v.캐릭터별[0].평균댓글], [100, 3, null]); // 못 본 조회수를 0으로 섞지 않는다
  }
});

// GA20 · A4
test('platforms로 감싸지 않은 영문 꾸러미도 게시되고, 한국어 꾸러미가 없으면 점검이 알려 준다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]), 게시폴더 = path.join(저장소.base, 한편, '게시');
  json쓰기(path.join(게시폴더, 'synkpulse_en_package.json'), 영문꾸러미().platforms);
  fs.rmSync(path.join(게시폴더, 'synkoriginals_kr_package.json'));
  const { 부름, deps } = 가짜들(저장소.root);
  assert.equal((await 도구.실행하기(['게시', 한편, '--채널', 'yt-en,ig,x,tt'], deps)).exitCode, 0);
  assert.equal((await 도구.실행하기(['게시', 한편, '--채널', 'yt-en,ig,x,tt', '--실행'], deps)).exitCode, 0);
  assert.equal(부름.ego.length, 4);
  const 점검 = await 도구.실행하기(['점검'], deps);
  assert.equal(점검.exitCode, 0);
  assert.match(점검.편[0].문구.경고[0], /synkoriginals_kr_package/);
  const doc = 저장소.결과(한편); doc.판.push(행('lab-nz-youtube', 'K', 쇼츠('K'))); json쓰기(결과경로(저장소), doc);
  assert.equal((await 도구.실행하기(['점검'], deps)).편[0].문구.경고, undefined);
});

// GA10 · GA12 · r3 GA7 · GA10
test('인스타그램은 AI 표시 하나가 확실히 켜지고 Facebook 스위치 하나가 확실히 꺼졌을 때만 공유하고, 새 릴스의 작성자와 전용 캡션 요소 하나가 원고와 같을 때만 적는다', async () => {
  const 캡션 = 'Tiny story. Crafted with AI.';
  /**
   * 스위치들: [이름, 켬(true · false · null), { aria, 안바뀜, 뒤집힘 }]. null은 켬 · 꺼짐을 읽을 수 없는 스위치다.
   * 뒤집힘: 창의 스위치 목록을 그 횟수만큼 읽은 뒤부터 켜짐으로 보인다(공유 직전 재확인 시험).
   * 새것: [릴스ID, h1 글(문자열이나 배열), 작성자 있음(기본 참)].
   */
  const 돌리기 = async ({ 스위치들, 창글 = '', 새것 = [['NEW', 캡션]] }) => {
    let 공유 = false, 누를것 = null, 읽은수 = 0;
    const 켬 = Object.fromEntries(스위치들.map(([이름, v]) => [이름, v])), 단추 = (글) => 요소({ innerText: 글, setAttribute() { 누를것 = 글; } });
    const 스위치 = ([이름, , 옵션 = {}]) => {
      const 값 = () => (옵션.뒤집힘 && 읽은수 >= 옵션.뒤집힘 ? true : 켬[이름]);
      const 누름 = () => { if (!옵션.안바뀜 && 켬[이름] !== null) 켬[이름] = !켬[이름]; };
      const s = 옵션.aria
        ? { matches: () => false, getAttribute: (k) => (k === 'aria-checked' && 값() !== null ? String(값()) : null), click: 누름 }
        : { matches: () => true, get checked() { return 값() === null ? undefined : 값(); }, click: 누름 };
      s.parentElement = { innerText: 이름, querySelectorAll: () => [s] }; // 스위치 하나와 이름만 든 짧은 행
      return s;
    };
    const 창 = 요소({ innerText: `Crop ${창글}`, querySelectorAll: (s) => (s.startsWith('input') ? (읽은수 += 1, 스위치들.map(스위치)) : ['Original', 'Next', 'Share'].map(단추)) });
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      const 지금 = 새것.find(([id]) => (기록.주소.at(-1) || '').endsWith(`/reel/${id}/`));
      if (sel === 'a[href*="/reel/"]') return ['OLD', ...(공유 ? 새것.flatMap(([id]) => [id, id]) : [])].map((id) => 링크(`https://www.instagram.com/synkpulse/reel/${id}/`, '')); // 같은 릴스가 두 번 보여도 한 번만 센다
      if (sel === '[role=dialog]') return 창;
      if (sel.includes('contenteditable')) return 요소({ innerText: 쓴글.값 });
      if (sel.startsWith('article a[href="/synkpulse/"]')) return 지금 && 지금[2] !== false ? [요소()] : [];
      if (sel === 'article h1') return 지금 ? [지금[1]].flat().map((글) => 요소({ innerText: 글 })) : [];
      return sel.includes('svg') ? 요소() : [];
    });
    Object.defineProperty(화면.document.body, 'innerText', { get: () => `Edit profile ${공유 ? 'has been shared' : ''}` });
    화면.p.click = async () => { if (누를것 === 'Share') 공유 = true; };
    return { ...(await 돌려보기('ig', '인스타올리기', { 영상: 'v.mp4', 캡션 }, 화면)), 켬, 공유 };
  };
  const 모두 = await 돌리기({ 스위치들: [['Add AI label', false], ['Share to Facebook', true], ['Hide like count', true], ['Turn off commenting', false]] });
  assert.deepEqual([모두.오류, 모두.S.facebook상태, 모두.S.게시물ID, 모두.S.주소], [null, '꺼짐', 'NEW', 'https://www.instagram.com/synkpulse/reel/NEW/']);
  assert.deepEqual(모두.켬, { 'Add AI label': true, 'Share to Facebook': false, 'Hide like count': true, 'Turn off commenting': false });
  // 실측 화면의 「양유호 Facebook · Friends」, aria-checked로만 상태를 알리는 스위치도 같은 규칙으로 끈다
  const 친구공유 = await 돌리기({ 스위치들: [['Add AI label', false], ['양유호 Facebook · Friends', true, { aria: true }]] });
  assert.deepEqual([친구공유.오류, 친구공유.공유, 친구공유.켬], [null, true, { 'Add AI label': true, '양유호 Facebook · Friends': false }]);

  // Facebook 스위치가 없거나(설명 글만 있음), 상태를 읽을 수 없거나, 둘이거나, 눌러도 안 꺼지거나, 공유 직전에 다시 켜졌으면 공유하지 않는다
  for (const [나쁨, 오류] of [
    [{ 스위치들: [['Add AI label', true]], 창글: 'Facebook Not linked' }, 'Facebook 공유 상태를 확인하지 못함(실수 공유 방지)'],
    [{ 스위치들: [['Add AI label', true]], 창글: 'Facebook offers a preview of your reel' }, 'Facebook 공유 상태를 확인하지 못함(실수 공유 방지)'],
    [{ 스위치들: [['Add AI label', true], ['Share to Facebook', null]] }, 'Facebook 공유를 끄지 못함'],
    [{ 스위치들: [['Add AI label', true], ['Share to Facebook', null, { aria: true }]] }, 'Facebook 공유를 끄지 못함'],
    [{ 스위치들: [['Add AI label', true], ['양유호 Facebook · Friends', false], ['Share to Facebook', false]] }, 'Facebook 공유 상태를 확인하지 못함(실수 공유 방지)'],
    [{ 스위치들: [['Add AI label', true], ['양유호 Facebook · Friends', true, { 안바뀜: true }]], 창글: 'Facebook Off' }, 'Facebook 공유를 끄지 못함'],
    [{ 스위치들: [['Add AI label', true], ['Share to Facebook', false, { 뒤집힘: 5 }]] }, 'Facebook 공유를 끄지 못함'],
    [{ 스위치들: [['Hide like count', false], ['Share to Facebook', false]] }, 'Add AI label을 켜지 못함'],
    [{ 스위치들: [['Add AI label', null], ['Share to Facebook', false]] }, 'Add AI label을 켜지 못함'],
    [{ 스위치들: [['Add AI label', true], ['AI 라벨 추가', true], ['Share to Facebook', false]] }, 'Add AI label을 켜지 못함'],
  ]) {
    const v = await 돌리기(나쁨);
    assert.deepEqual([v.오류, v.공유, v.S.누름], [오류, false, false], JSON.stringify(나쁨));
  }
  // 직전 재확인 바로 전까지는 꺼져 있으면 공유한다(뒤집힘 6 = 공유 뒤)
  assert.equal((await 돌리기({ 스위치들: [['Add AI label', true], ['Share to Facebook', false, { 뒤집힘: 6 }]] })).공유, true);

  // 캡션: 없거나, 다른 글이거나, 태그가 더 붙었거나, h1이 0개 · 2개거나, 작성자가 없거나, 맞는 릴스가 둘이면 비워 두어 확인필요로 남긴다
  const 끔 = [['Add AI label', true], ['Share to Facebook', false]];
  for (const 새것 of [[], [['N1', '다른 글']], [['N1', `${캡션} #teaser`]], [['N1', []]], [['N1', [캡션, 캡션]]], [['N1', 캡션, false]], [['N1', 캡션], ['N2', 캡션]]]) {
    const v = await 돌리기({ 스위치들: 끔, 새것 });
    assert.deepEqual([v.오류, v.공유, v.S.게시물ID], [null, true, undefined], JSON.stringify(새것));
  }
  assert.equal((await 돌리기({ 스위치들: 끔, 새것: [['N1', '다른 글'], ['N2', `${캡션}\n`]] })).S.게시물ID, 'N2');
});

// ───────── 교차 검수 r2 회귀 ─────────
// GA4 · GA5 · GA20 · r3 GA5 · GA6
test('로컬 경로는 괄호 · 확장 경로 · 환경변수 · WSL까지 막고, 시작점부터 같은 줄 끝까지 모두 가리며 웹 주소는 남긴다', () => {
  const 예 = [
    ['원본:D:\\Users\\editor\\미공개.mp4', '원본:[경로생략]'],
    ['D:\\(미공개)\\최종.mp4', '[경로생략]'],
    ['원본:D:\\(미공개)\\최종.mp4 확인', '원본:[경로생략]'],
    ['C:/a.mp4', '[경로생략]'],
    ['C:\\\\Users\\\\a', '[경로생략]'],
    ['\\\\?\\C:\\a', '[경로생략]'],
    ['\\\\편집실\\공유\\최종.mp4', '[경로생략]'],
    ['\\\\편집실\\공유 폴더\\최종.mp4', '[경로생략]'],
    ['\\\\nas\\share\\clip.mp4', '[경로생략]'],
    ['%USERPROFILE%\\Desktop\\a.mp4', '[경로생략]'],
    ['위치 %APPDATA%', '위치 [경로생략]'],
    ['/mnt/c/Users/a.mp4', '[경로생략]'],
    ['/c/Users/editor/a.mp4', '[경로생략]'],
    ['~/Desktop/a.mp4', '[경로생략]'],
    ['~\\Desktop\\a.mp4', '[경로생략]'],
    ['C:\\Users\\editor\\고객 계약 승인.png', '[경로생략]'],
    ['C:\\Users\\editor\\OneDrive (SYNK)\\고객자료\\승인.png', '[경로생략]'],
    ["ENOENT: open 'C:\\Users\\editor\\OneDrive (SYNK)\\고객 계약 승인.png'", "ENOENT: open '[경로생략]"], // 따옴표가 든 폴더 이름(GA7)까지 막으려고 줄 끝까지 덮는다
    ['C:\\Users\\editor\\OneDrive - SYNK\\고객자료\\승인.png 확인됨', '[경로생략]'],
    ['C:/Users/editor/OneDrive - SYNK/승인.png 확인됨', '[경로생략]'],
    ['/Users/yuho/My Drive/a b/c.mp4 끝', '[경로생략]'],
    ['file:///C:/My Files/a.mp4 끝', '[경로생략]'],
    ['오류 「D:\\제작 폴더\\a.mp4」 확인', '오류 「[경로생략]'],
    ['A C:\\x\\y.mp4 그리고 D:/z/w.mp4 끝', 'A [경로생략]'],
    ['줄1 D:\\a\\b.mp4\n줄2 남김', '줄1 [경로생략]\n줄2 남김'],
  ];
  for (const [글, 가림] of 예) {
    assert.deepEqual(도구.금지어검사(글).errors, ['로컬 PC 경로'], 글);
    assert.equal(도구.경로가리기(글), 가림, 글);
    assert.equal(도구.로컬경로포함(도구.경로가리기(글)), false, 글);
  }
  for (const 글 of ['https://synk.im/en/pulse/casting/#character', 'http://synk.im/Users/a', 'https://synk.im/home/a', 'https://synk.im/mnt/c/a', '비율 16:9 / 4:3', 'A/B 시험', 'README.md', '10~/20', '100%', 'x.com/synk_pulse/status/1']) {
    assert.equal(도구.로컬경로포함(글), false, 글);
    assert.equal(도구.경로가리기(글), 글);
  }

  // --승인에 경로가 있으면 받은 글을 되풀이하지 않고 바로 멈춘다
  for (const 승인 of ['승인 C:\\Users\\editor\\고객 계약 승인.png', '%USERPROFILE%\\승인.png', '\\\\nas\\승인\\ok.png']) {
    assert.throws(() => 도구.인자읽기(['게시', 'EP01', '--승인', 승인]), (e) => e.message === '--승인에는 로컬 PC 경로를 넣을 수 없습니다.');
  }
  assert.equal(도구.인자읽기(['게시', 'EP01', '--승인', '유호님 승인 https://synk.im/a']).승인, '유호님 승인 https://synk.im/a');
});

// GA13 · GA25
test('r2: --시즌 2에 시즌 1 폴더를 콕 집으면 모든 명령이 바깥 호출 없이 멈춘다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'))] }, { code: 'S2EP01', folder: 'ORIG5_시험_S2_EP01', 시즌: 2, 판: [] }]);
  const { 부름, deps } = 가짜들(저장소.root), 앞 = 폴더사진(저장소.root);
  for (const 명령 of ['점검', '게시', '재생목록', '고정댓글', '성과등록', '반응요약']) {
    await assert.rejects(도구.실행하기([명령, 한편, '--시즌', '2', '--실행'], deps), /선택한 편은 시즌 2 설정에 없습니다: ORIG5_시험_EP01/, 명령);
  }
  assert.deepEqual(부름, { ego: [], oembed: [], post: [] });
  assert.deepEqual(폴더사진(저장소.root), 앞);
  // 함수로 바로 불러도 시즌 밖 편은 등록 · 집계 · 점검에 들지 않는다
  const 밖편 = { code: null, folder: 'ORIG5_밖', 시즌밖: true, 지정: true, leads: [], 결과: { 판: [행('pulse-youtube', 'Z', 쇼츠('Z'))] } };
  assert.deepEqual(도구.성과등록계획([밖편], { workspaceChannels: 작업실채널 }).대상, []);
  assert.deepEqual(도구.반응집계([밖편], [{ url: 쇼츠('Z'), metrics: { views: 9 } }]).편별, []);
  assert.deepEqual(도구.점검([밖편]).편수, 0);
});

// GA1 · GA14 · GA17
test('r2: 병합은 사람이 고친 행과 메타를 지키고, 같은 글을 한 행으로 모으며, 확인필요를 게시됨으로 올리고, 계정 없는 메타 갱신을 막는다', () => {
  const 선점 = { 계정: 'pulse-youtube', 상태: '확인필요', 진행토큰: 'T' };
  const 최종 = { 계정: 'pulse-youtube', 상태: '게시됨', 시각: 지금글, 주소: 쇼츠('A'), 게시물ID: 'A', 방법: '도구', 확인: 'oEmbed', 진행토큰: 'T' };
  const { 진행토큰: _버림, ...최종행 } = 최종;
  const 게시됨수 = (판) => 판.filter((r) => r.상태 === '게시됨' && r.게시물ID === 'A').length;

  // 선점 행을 사람이 게시됨과 메타로 고쳐 둔 뒤 도구가 끝나도 그 행을 덮지 않는다
  const 사람확정 = { ...선점, 상태: '게시됨', 주소: 쇼츠('A'), 게시물ID: 'A', 확인: '사람', 재생목록: 목록주소.en, 댓글: { 내용: '사람' }, 고정댓글: { 내용: '사람' }, 고정댓글상태: '고정됨' };
  const { 진행토큰: _t1, ...사람확정행 } = 사람확정;
  assert.deepEqual(도구.게시결과병합({ 판: [사람확정] }, 최종).판, [사람확정행]);
  assert.deepEqual(도구.게시결과병합({ 판: [사람확정] }, { ...최종, 상태: '확인필요' }).판, [사람확정행]);

  // 사람이 같은 게시물ID로 행을 따로 적었다. 한 행으로 모이고 선점 행에 붙은 메타도 따라간다
  const 사람행 = 행('pulse-youtube', 'A', 쇼츠('A'), { 확인: '사람', 댓글: { 내용: '사람' }, 고정댓글상태: '고정됨' });
  const 모음 = 도구.게시결과병합({ 판: [{ ...선점, 재생목록: 목록주소.en }, 사람행] }, 최종).판;
  assert.deepEqual(모음, [{ ...사람행, 재생목록: 목록주소.en }]);
  assert.equal(게시됨수(모음), 1);

  // 따로 적은 행이 확인필요면 도구가 확인한 게시됨으로 올리되 두 행의 메타를 모두 지킨다
  const 올림 = 도구.게시결과병합({ 판: [{ ...사람행, 상태: '확인필요', 진행토큰: '옛' }, { ...선점, 재생목록: 목록주소.en }] }, 최종).판;
  assert.deepEqual(올림, [{ ...최종행, 댓글: { 내용: '사람' }, 고정댓글상태: '고정됨', 재생목록: 목록주소.en }]);

  // 토큰 없는 게시됨 행은 같은 글의 확인필요 행을 게시됨으로 올린다
  const tt = 'https://www.tiktok.com/@synkpulse/video/9', 확인필요행 = { 계정: 'pulse-tiktok', 상태: '확인필요', 게시물ID: '9', 진행토큰: '옛', 댓글: { 내용: '사람' } };
  const 새게시 = 행('pulse-tiktok', '9', tt);
  assert.deepEqual(도구.게시결과병합({ 판: [확인필요행] }, 새게시).판, [{ ...새게시, 댓글: { 내용: '사람' } }]);
  assert.deepEqual(도구.게시결과병합({ 판: [새게시] }, { ...새게시, 상태: '확인필요', 확인: '덮으면 안 됨' }).판, [새게시]);

  // 메타만 고칠 때는 계정이 꼭 있어야 하고, 실계정까지 맞는 행에만 붙는다
  const 판 = { 판: [행('pulse-youtube', 'A', 쇼츠('A'))] };
  assert.throws(() => 도구.게시결과병합(판, { 게시물ID: 'A', 재생목록: 'x' }), /메타 갱신에는 계정 정보가 필요합니다/);
  assert.throws(() => 도구.게시결과병합(판, { 재생목록: 'x' }), /메타 갱신에는 계정 정보가 필요합니다/);
  assert.throws(() => 도구.게시결과병합(판, { 계정: 'pulse-youtube', 실계정: 'lab-nz-youtube', 게시물ID: 'A', 재생목록: 'x' }), /게시 행을 찾지 못/);
  assert.equal(도구.게시결과병합(판, { 실계정: 'pulse-youtube', 게시물ID: 'A', 재생목록: 'x' }).판[0].재생목록, 'x');
  // 댓글 선점 칸은 null로 지운다
  const 잡힘 = { 판: [행('pulse-youtube', 'A', 쇼츠('A'), { 댓글진행: { token: 'K', pid: 1 }, 시도댓글: { 내용: 'a' }, 고정댓글상태: '댓글진행중' })] };
  assert.deepEqual(도구.게시결과병합(잡힘, { 계정: 'pulse-youtube', 게시물ID: 'A', 댓글진행: null, 시도댓글: null, 고정댓글상태: null }).판, 판.판);
});

// GA2 · GA3 · GA15 · GA16 · r3 GA2
test('잠금해제는 미리 보기에서 아무것도 바꾸지 않고, OS 잠금 안에서만 죽은 주인의 댓글진행을 풀며, 살아 있는 주인은 --강제로만 풀고, 잠금 파일은 지우지 않는다', async (t) => {
  const 시도 = { 시각: 지금글, 내용: 'Meet them all' };
  const 죽은행 = 행('pulse-youtube', 'A', 쇼츠('A'), { 고정댓글상태: '댓글진행중', 시도댓글: 시도, 댓글진행: { token: '죽음', pid: 2 ** 30, startedAt: Date.now(), 단계: '선점' } });
  const 산행 = 행('lab-nz-youtube', 'B', 쇼츠('B'), { 고정댓글상태: '댓글진행중', 시도댓글: 시도, 댓글진행: { token: '삶', pid: process.pid, startedAt: Date.now(), 단계: '선점' } });
  const 고정행 = 행('pulse-youtube', 'C', 쇼츠('C'), { 고정댓글상태: '고정됨', 댓글진행: { token: '옛', pid: process.pid, startedAt: 1 } }); // 부팅 전에 시작한 주인
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [죽은행, 산행, 고정행] }]), file = 결과경로(저장소), 옛잠금 = `${path.resolve(file)}.lock`;
  const { 부름, deps } = 가짜들(저장소.root), 해제 = (...더) => 도구.실행하기(['잠금해제', 한편, ...더], deps);
  deps.잠금대기ms = 60;
  fs.writeFileSync(옛잠금, JSON.stringify({ pid: 2 ** 30, startedAt: 1 })); // 옛 버전이 남긴 잠금 파일은 지우지 않고, 남아 있는 동안은 멈춘다(r5 GA1)

  const 앞 = 폴더사진(저장소.root);
  for (const 더 of [[], ['--실행'], ['--실행', '--강제']]) {
    const 옛 = await 해제(...더);
    assert.deepEqual([옛.ok, 옛.exitCode, 옛.옛잠금.파일, 옛.해제], [false, 1, '게시결과.json.lock', []], 더.join(' '));
    assert.match(옛.오류, /이전 판의 잠금 파일/);
  }
  assert.deepEqual(폴더사진(저장소.root), 앞);
  fs.rmSync(옛잠금); // 사람이 옛 실행이 없는 것을 보고 지웠다

  const 미리 = await 해제();
  assert.deepEqual([미리.exitCode, 미리.실행, 미리.잠금.상태, '옛잠금' in 미리, 미리.댓글진행.map((x) => [x.게시물ID, x.상태])], [0, false, '비어있음', false, [['A', '사망'], ['B', '살아있음'], ['C', '사망']]]);
  assert.match(도구.사람글(미리), /미리 보기/);

  // 다른 실행이 OS 잠금을 쥐고 있으면 미리 보기는 사용중으로 알리고, --실행은 기다리다 멈출 뿐 아무것도 지우거나 바꾸지 않는다
  const 놓기 = 잠금쥐기(file), 쥔뒤 = 폴더사진(저장소.root);
  assert.equal((await 해제()).잠금.상태, '사용중');
  for (const 더 of [['--실행'], ['--실행', '--강제']]) {
    const 막힘 = await 해제(...더);
    assert.equal(막힘.exitCode, 1, 더.join(' '));
    assert.match(막힘.오류, /잠금을 잡고 있어/);
  }
  assert.deepEqual(폴더사진(저장소.root), 쥔뒤);
  놓기(); // 주인이 죽으면 OS가 푼다. 이 명령이 지울 잠금은 없다

  // 죽은 댓글진행은 시도댓글을 남긴 채 댓글확인필요로 풀고 고정됨은 내리지 않는다. 살아 있는 B는 남긴다
  const v = await 해제('--실행');
  assert.deepEqual([v.exitCode, v.해제, v.남김.map((x) => x.게시물ID)], [1, ['고정댓글 진행 pulse-youtube A', '고정댓글 진행 pulse-youtube C'], ['B']]);
  assert.match(v.오류, /--강제/);
  const [a, b, c] = 저장소.결과(한편).판;
  assert.deepEqual([a.고정댓글상태, a.시도댓글, '댓글진행' in a], ['댓글확인필요', 시도, false]);
  assert.deepEqual([b.고정댓글상태, b.댓글진행.token], ['댓글진행중', '삶']);
  assert.deepEqual([c.고정댓글상태, '댓글진행' in c], ['고정됨', false]);

  // --강제는 살아 있는 주인의 댓글진행도 푼다. 잠금 DB는 그대로다
  const 강제 = await 해제('--실행', '--강제');
  assert.deepEqual([강제.exitCode, 강제.해제], [0, ['고정댓글 진행 lab-nz-youtube B']]);
  assert.equal(fs.existsSync(도구.잠금경로(file)), true);
  const 비 = 저장소.결과(한편).판[1];
  assert.deepEqual([비.고정댓글상태, 비.시도댓글, '댓글진행' in 비], ['댓글확인필요', 시도, false]);
  // 풀린 뒤 고정댓글은 새로 쓰지 않고 시도댓글로 찾아본다
  assert.deepEqual((await 도구.실행하기(['고정댓글'], deps)).대상.map((x) => [x.게시물ID, x.내용, x.이미씀, x.불확실재확인]), [['A', 'Meet them all', false, true], ['B', 'Meet them all', false, true]]);
  assert.deepEqual(부름, { ego: [], oembed: [], post: [] });
  assert.equal((await 해제('--실행')).exitCode, 0); // 풀 것이 없으면 그대로 끝난다
});

// GA8 · GA21
test('r2: 틱톡 시청 범위는 그 칸 안에서만 읽고, 옆 댓글 권한의 Everyone을 시청 범위로 보지 않는다', async () => {
  const 캡션 = 'Tiny story. Crafted with AI.';
  const 돌리기 = async ({ 고쳐짐, 붙음 = false }) => {
    let 시청 = 'Only you', 올림 = false, 표시 = null;
    const 글바꿈 = (e, 글) => Object.defineProperty(e, 'innerText', { get: 글 });
    const 시청칸 = 글바꿈(요소({ setAttribute(k) { if (k === 'data-synk5v') 표시 = '시청'; } }), () => 시청);
    const 댓글칸 = 요소({ innerText: 'Everyone', setAttribute(k) { if (k === 'data-synk5v') 표시 = '댓글'; } });
    const 바깥 = 요소({ innerText: 'Who can watch this video\nOnly you\nAllow users to:\nComment\nEveryone', querySelectorAll: () => [시청칸, 댓글칸] });
    const 시청상자 = 글바꿈(요소({ parentElement: 바깥, querySelectorAll: () => [시청칸] }), () => `Who can watch this video\n${시청}`);
    const 레이블 = 요소({ innerText: 'Who can watch this video', children: [], parentElement: 붙음 ? 바깥 : 시청상자 });
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      if (sel === 'a[href*="/video/"]') return 올림 ? [{ ...링크('https://www.tiktok.com/@synkpulse/video/3', 캡션), parentElement: null }] : [];
      if (sel === '[data-e2e="browse-video-desc"], [data-e2e="video-desc"]') return (기록.주소.at(-1) || '').endsWith('/video/3') ? [요소({ innerText: 캡션 })] : [];
      if (sel === '*') return [요소({ innerText: 'AI-generated content', children: [], querySelector: () => ({ checked: true }) }), 레이블];
      if (sel.startsWith('[role=option]')) return 요소({ innerText: 'Everyone' });
      if (sel === 'div.public-DraftEditor-content') return 요소({ innerText: 쓴글.값 });
      if (sel.includes('post_video_button')) return 요소({ click() { 올림 = true; } });
      return [];
    });
    화면.document.body.innerText = 'Uploaded';
    const 원래클릭 = 화면.p.click, 원래평가 = 화면.p.evaluate;
    화면.p.click = async (sel) => { if (sel === '[data-synk5o]' && 고쳐짐 && 표시 === '시청') 시청 = 'Everyone'; return 원래클릭(sel); };
    화면.p.evaluate = (fn, arg) => (String(fn).includes('passport') ? Promise.resolve('synkpulse') : 원래평가(fn, arg));
    return { ...(await 돌려보기('tt', '틱톡올리기', { 영상: 'v.mp4', 캡션 }, 화면)), 올림, 표시, 시청 };
  };
  const 못고침 = await 돌리기({ 고쳐짐: false });
  assert.deepEqual([못고침.오류, 못고침.표시, 못고침.올림, 못고침.S.누름], ['틱톡 공개 범위를 전체 공개로 확인하지 못함', '시청', false, false]);
  const 고침 = await 돌리기({ 고쳐짐: true });
  assert.deepEqual([고침.오류, 고침.표시, 고침.시청, 고침.S.공개범위, 고침.올림, 고침.S.게시물ID], [null, '시청', 'Everyone', '전체 공개', true, '3']);
  const 붙음 = await 돌리기({ 고쳐짐: true, 붙음: true }); // 레이블 바로 위 상자에 댓글 설정이 섞이면 아무것도 고르지 않고 멈춘다
  assert.deepEqual([붙음.오류, 붙음.표시, 붙음.올림], ['틱톡 공개 범위를 전체 공개로 확인하지 못함', null, false]);
});

// GA9 · GA10 · GA18 · GA19
test('r2: 고정댓글은 브라우저 전에 영상을 잡아 겹친 실행을 막고, 확인 못 한 시도 글로 다시 찾으며, 누르기 전 실패는 되돌린다', async (t) => {
  const 원래행 = 행('pulse-youtube', 'A', 쇼츠('A'));
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [원래행] }]), 중간 = [];
  const { 부름, deps } = 가짜들(저장소.root, async () => { 중간.push(저장소.결과(한편).판[0]); await new Promise((r) => setTimeout(r, 30)); return { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' }; });
  const 둘 = await Promise.all([도구.실행하기(['고정댓글', '--실행'], deps), 도구.실행하기(['고정댓글', '--실행'], deps)]);
  assert.equal(부름.ego.length, 1);
  assert.deepEqual([중간[0].고정댓글상태, typeof 중간[0].댓글진행.token, 중간[0].댓글진행.pid, 중간[0].댓글진행.단계, 중간[0].시도댓글], ['댓글진행중', 'string', process.pid, '선점', { 시각: 지금글, 내용: 'Meet them all' }]);
  assert.deepEqual(둘.map((v) => v.exitCode).sort(), [0, 1]);
  assert.equal(둘.find((v) => v.exitCode).결과[0].오류, '다른 실행이 이 영상의 고정댓글을 처리 중입니다(중단된 작업이면 잠금해제 명령을 사용하세요)');
  const [끝] = 저장소.결과(한편).판;
  assert.deepEqual([끝.고정댓글상태, 끝.댓글, 끝.고정댓글, '댓글진행' in 끝, '시도댓글' in 끝], ['고정됨', { 시각: 지금글, 내용: 'Meet them all' }, { 시각: 지금글, 내용: 'Meet them all' }, false, false]);
  const 다시 = await 도구.실행하기(['고정댓글', '--실행'], deps);
  assert.deepEqual([다시.대상수, 부름.ego.length], [0, 1]);

  // 썼는지 모르는 제출 뒤 시즌 원고가 B로 바뀌어도 앞서 시도한 A로 먼저 찾는다
  const 두번째 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [원래행] }]);
  let 답 = { ok: false, 불확실: true, 누름: true, 오류: '시간 초과' };
  const 가짜 = 가짜들(두번째.root, () => 답);
  const 모름 = await 도구.실행하기(['고정댓글', '--실행'], 가짜.deps);
  assert.deepEqual([모름.exitCode, 모름.결과[0].고정댓글상태], [1, '댓글확인필요']);
  let [r] = 두번째.결과(한편).판;
  assert.deepEqual([r.고정댓글상태, r.시도댓글, '댓글진행' in r, r.댓글], ['댓글확인필요', { 시각: 지금글, 내용: 'Meet them all' }, false, undefined]);
  const 설정파일 = path.join(두번째.base, '오리지널5종_시즌설정.json'), 설정 = json읽기(설정파일);
  설정.seasons[1].en.pinnedComment = 'Brand new copy B'; json쓰기(설정파일, 설정);
  assert.deepEqual((await 도구.실행하기(['고정댓글'], 가짜.deps)).대상.map((x) => [x.내용, x.이미씀, x.불확실재확인]), [['Meet them all', false, true]]);
  답 = { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' };
  assert.equal((await 도구.실행하기(['고정댓글', '--실행'], 가짜.deps)).exitCode, 0);
  assert.match(가짜.부름.ego.at(-1).script, /"내용":"Meet them all","이미씀":false,"불확실재확인":true/);
  [r] = 두번째.결과(한편).판;
  assert.deepEqual([r.고정댓글상태, r.댓글.내용, r.고정댓글.내용, '시도댓글' in r, '댓글진행' in r], ['고정됨', 'Meet them all', 'Meet them all', false, false]);

  // 누르기 전에 멈추면 선점 칸을 모두 거두고 원래 행으로 돌아간다
  const 세번째 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [원래행] }]);
  const 막힘 = await 도구.실행하기(['고정댓글', '--실행'], 가짜들(세번째.root, () => ({ ok: false, 불확실: false, 오류: '로그인이 아님' })).deps);
  assert.equal(막힘.exitCode, 1);
  assert.deepEqual(세번째.결과(한편).판, [원래행]);
});

test('r2: 고정댓글 찾기는 공백을 지우지 않고 하나로만 맞춰 「ep 2」와 「ep2」를 다른 댓글로 본다', async () => {
  const 내용 = 'Watch https://synk.im/ep2';
  const 댓글 = (글) => 댓글스레드({ 마디들: [글마디(글)] });
  const 돌리기 = (보이는글) => 돌려보기('고정댓글', '댓글고정하기', { 채널: 'yt-en', 게시물ID: 'A', 내용, 핸들: '@synkpulse', 이미씀: true }, 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 요소({ innerText: 'SYNK\n@synkpulse' }) : sel === 'ytd-comment-thread-renderer' ? [댓글(보이는글)] : [])));
  for (const 다른글 of ['Watch https://synk.im/ep 2', 'Watch https://synk.im/ep22', 'Wat ch https://synk.im/ep2', 'Watch https://synk.im/ep2 https://synk.im/ep3']) {
    assert.match((await 돌리기(다른글)).오류, /찾지 못함/, 다른글);
  }
  for (const 같은글 of [내용, 'Watch   https://synk.im/ep2\n', '\u200bWatch https://synk.im/ep2']) {
    const v = await 돌리기(같은글);
    assert.deepEqual([v.오류, v.S.고정댓글상태], [null, '고정됨'], 같은글);
  }
});

// GA11 · GA12
test('r2: 인스타그램 게시물ID가 비면 주소에서 읽고 못 읽거나 어긋나면 누락으로 두며, 조회수를 못 잰 편은 순위와 글에 측정 전으로 나온다', async (t) => {
  const 릴스 = (id) => `https://www.instagram.com/synkpulse/reel/${id}/`;
  const 저장소 = 임시저장소(t, [
    { code: 'EP01', folder: 'ORIG5_시험_EP01', 판: [행('pulse-instagram', undefined, 릴스('IGurl')), 행('pulse-youtube', 'A', 쇼츠('A'))] },
    { code: 'EP02', folder: 'ORIG5_시험_EP02', 판: [행('pulse-instagram', undefined, 'https://www.instagram.com/synkpulse/'), 행('pulse-youtube', 'B', 쇼츠('B'))] },
    { code: 'EP03', folder: 'ORIG5_시험_EP03', 판: [행('pulse-instagram', 'A1', 릴스('B2'))] },
  ]);
  const { 부름, deps } = 가짜들(저장소.root);
  const 등록 = await 도구.실행하기(['성과등록', '--실행'], deps);
  assert.deepEqual([등록.ok, 등록.exitCode], [false, 1]);
  assert.deepEqual(등록.누락.map((x) => [x.code, x.사유, x.예상미연동]), [['EP02', '인스타그램 릴스 ID를 확정할 수 없음', false], ['EP03', '인스타그램 릴스 ID를 확정할 수 없음', false]]);
  const 주소들 = 부름.post.map(([, b]) => b.url);
  assert.ok(주소들.includes('https://www.instagram.com/reel/IGurl/'), 주소들.join());
  assert.ok(!주소들.some((u) => u.includes('undefined')), 주소들.join());

  fs.writeFileSync(path.join(저장소.root, 'docs', '_ops', '게시성과.jsonl'), [
    { url: 쇼츠('A'), at: '2026-12-11T00:00:00Z', metrics: { likes: 6 } }, // 조회수는 아직 못 쟀다
    { url: 쇼츠('B'), at: '2026-12-11T00:00:00Z', metrics: { views: 0, likes: 0 } }, // 실제 0
  ].map((x) => JSON.stringify(x)).join('\n'));
  const 요약 = await 도구.실행하기(['반응요약'], deps);
  assert.deepEqual(요약.순위, [
    { 순위: 1, code: 'EP02', folder: 'ORIG5_시험_EP02', 조회수: 0, 좋아요: 0, 댓글: null, 조회수측정: 1, 좋아요측정: 1, 댓글측정: 0 },
    { 순위: 2, code: 'EP01', folder: 'ORIG5_시험_EP01', 조회수: null, 좋아요: 6, 댓글: null, 조회수측정: 0, 좋아요측정: 1, 댓글측정: 0 },
  ]);
  const 글 = 도구.사람글(요약);
  assert.match(글, /조회 0, 좋아요 6, 댓글 측정 전/);
  assert.match(글, /1위 EP02: 조회 0\n2위 EP01: 조회 측정 전/);
  const 빈합계 = { 조회수: 0, 좋아요: 6, 댓글: 0, 측정: 1, 조회수측정: 0, 좋아요측정: 1, 댓글측정: 0, 게시물: 1 };
  assert.match(도구.사람글({ 명령: '반응요약', 시즌: '1', ok: true, 실행: false, 합계: 빈합계, 순위: [{ 순위: 1, code: 'EP01', 조회수: null, 조회수측정: 0 }] }), /조회 측정 전, 좋아요 6, 댓글 측정 전[^\n]*\n1위 EP01: 조회 측정 전/);
});

// ───────── 교차 검수 r3 회귀(Fable 5.2 설계 검토의 불변식) ─────────
// r3 GA2 ①
test('r3: 게시가 끝난 뒤 잠금을 못 잡으면 영수증을 미반영 저널로 남기고, 잠금 밖 읽기는 겹쳐 보며, 다음 실행이 잠금을 잡자마자 합친 뒤 저널을 지운다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]), file = 결과경로(저장소);
  let 놓기 = () => {};
  t.after(() => 놓기());
  const { 부름, deps } = 가짜들(저장소.root, (_s, { 채널 }) => { 놓기 = 잠금쥐기(file); return { ok: true, ...가짜게시물[채널] }; }); // 브라우저가 도는 사이 다른 실행이 잠금을 쥐었다
  deps.잠금대기ms = 60;
  const v = await 도구.실행하기(['게시', 한편, '--채널', 'tt', '--실행'], deps);
  assert.deepEqual([v.exitCode, v.게시[0].상태, v.게시[0].저널보존], [1, '게시됨', true]);
  assert.match(v.게시[0].경고.join(' '), /게시결과\.미반영-[0-9a-f-]{36}\.json에 보존함.*잠금을 잡고 있어/);
  assert.equal(fs.existsSync(`${path.resolve(file)}.lock`), false); // 남의 잠금을 지우거나 만들지 않는다
  const 저널 = 도구.저널목록(file);
  assert.equal(저널.length, 1);
  assert.match(path.basename(저널[0]), /^게시결과\.미반영-[0-9a-f-]{36}\.json$/);
  assert.equal(json읽기(저널[0]).updates[0].게시물ID, '222');
  assert.deepEqual(저장소.결과(한편).판.map((r) => [r.상태, typeof r.진행토큰]), [['확인필요', 'string']]); // 파일에는 아직 선점 행만 있다

  // 잠금 밖 읽기(점검 · 미리 보기)는 저널을 겹쳐 보여 주되 파일은 바꾸지 않는다. 겹쳐 본 값으로도 다시 올리지 않는다
  const 앞 = 폴더사진(저장소.root);
  assert.equal((await 도구.실행하기(['점검'], deps)).편[0].채널.tt.상태, '게시됨');
  assert.deepEqual((await 도구.실행하기(['게시', 한편, '--채널', 'tt'], deps)).건너뜀, ['tt']);
  assert.deepEqual(폴더사진(저장소.root), 앞);

  // 잠금이 풀리면 다음 실행이 잠금을 잡자마자 저널을 합치고 지운다. 브라우저는 다시 열지 않는다
  놓기();
  const 다음 = await 도구.실행하기(['게시', 한편, '--채널', 'tt', '--실행'], deps);
  assert.deepEqual([다음.exitCode, 다음.건너뜀, 부름.ego.length], [0, ['tt'], 1]);
  const doc = 저장소.결과(한편);
  assert.deepEqual(doc.판.map((r) => [r.상태, r.게시물ID, '진행토큰' in r]), [['게시됨', '222', false]]);
  assert.deepEqual([도구.저널목록(file), doc.반영저널.length], [[], 1]);
  // 같은 저널이 다시 나타나도(지우기 전에 멈춘 경우) 두 번 합치지 않는다
  fs.writeFileSync(저널[0], JSON.stringify({ id: doc.반영저널[0], 저장시각: 1, updates: [{ 계정: 'pulse-tiktok', 상태: '확인필요', 시각: 지금글 }] }));
  await 도구.실행하기(['게시', 한편, '--채널', 'tt', '--실행'], deps);
  assert.deepEqual([저장소.결과(한편).판.length, 도구.저널목록(file)], [1, []]);
});

// r3 GA2 ① · GA4
test('r3: 고정댓글 결과도 잠금을 못 잡으면 저널로 남고, 합칠 때 같은 주인 확인을 거친다', async (t) => {
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'))] }]), file = 결과경로(저장소);
  let 놓기 = () => {};
  t.after(() => 놓기());
  const { 부름, deps } = 가짜들(저장소.root, () => { 놓기 = 잠금쥐기(file); return { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' }; });
  deps.잠금대기ms = 60;
  const v = await 도구.실행하기(['고정댓글', '--채널', 'en', '--실행'], deps);
  assert.deepEqual([v.exitCode, v.결과[0].ok, v.결과[0].저널보존], [1, false, true]);
  assert.match(v.결과[0].주의, /미반영-.*보존함/);
  assert.equal(저장소.결과(한편).판[0].고정댓글상태, '댓글진행중');
  assert.equal(도구.저널목록(file).length, 1);
  // 잠금 밖에서도 고정됨으로 보여 다시 열지 않는다
  assert.equal((await 도구.실행하기(['고정댓글', '--채널', 'en'], deps)).대상수, 0);
  // 잠금을 쥔 실행이 죽으면 OS가 잠금을 풀고, 운영자의 잠금해제는 그 잠금 안에서 저널을 합친다
  놓기();
  const 해제 = await 도구.실행하기(['잠금해제', 한편, '--실행'], deps);
  assert.deepEqual([해제.exitCode, 해제.해제[0], 해제.미반영저널], [0, '미반영 저널 1건 반영', []]);
  const [r] = 저장소.결과(한편).판;
  assert.deepEqual([r.고정댓글상태, r.댓글.내용, r.고정댓글.내용, '댓글진행' in r, '시도댓글' in r], ['고정됨', 'Meet them all', 'Meet them all', false, false]);
  assert.equal(부름.ego.length, 1);
});

// r3 GA1 ③
test('r3: 브라우저가 도는 사이 사람이 선점 행을 다른 ID로 확정하면 두 영수증을 모두 남기고 중복의심으로 뒤 단계를 모두 막는다', async (t) => {
  const 계정 = 'pulse-youtube', 사람A = { 계정, 상태: '게시됨', 게시물ID: 'AAAAAAAAAAA', 주소: 쇼츠('AAAAAAAAAAA'), 확인: '사람', 재생목록: 목록주소.en, 진행토큰: 'T' };
  const 브라우저B = { 계정, 상태: '게시됨', 시각: 지금글, 게시물ID: 'BBBBBBBBBBB', 주소: 쇼츠('BBBBBBBBBBB'), 확인: '도구', 진행토큰: 'T' };
  const { 진행토큰: _a, ...A행 } = 사람A, { 진행토큰: _b, ...B행 } = 브라우저B, 보고 = {};
  assert.deepEqual(도구.게시결과병합({ 판: [사람A] }, 브라우저B, 보고).판, [{ ...A행, 중복의심: true }, { ...B행, 중복의심: true }]);
  assert.match(보고.주의[0], /중복의심: 사람이 적은 AAAAAAAAAAA와 브라우저가 본 BBBBBBBBBBB/);
  // 같은 ID면 사람 행을 지킨 채 하나로 둔다. ID 없는 확인필요는 게시됨을 내리지 않는다
  assert.deepEqual(도구.게시결과병합({ 판: [사람A] }, { ...브라우저B, 게시물ID: 'AAAAAAAAAAA' }).판, [A행]);
  assert.deepEqual(도구.게시결과병합({ 판: [사람A] }, { 계정, 상태: '확인필요', 시각: 지금글, 진행토큰: 'T' }).판, [A행]);
  // ID가 다른 확인필요도 버리지 않고 따로 남긴다
  assert.deepEqual(도구.게시결과병합({ 판: [사람A] }, { 계정, 상태: '확인필요', 게시물ID: 'CCC', 진행토큰: 'T' }).판.map((r) => [r.게시물ID, r.상태, r.중복의심]), [['AAAAAAAAAAA', '게시됨', true], ['CCC', '확인필요', true]]);
  // 사람이 확인필요 행에 다른 ID를 적어 둔 경우도 사람의 영수증이다
  assert.deepEqual(도구.게시결과병합({ 판: [{ ...사람A, 상태: '확인필요' }] }, 브라우저B).판.map((r) => [r.게시물ID, r.중복의심]), [['AAAAAAAAAAA', true], ['BBBBBBBBBBB', true]]);
  // 중복의심은 행이 합쳐져도 남는다
  assert.equal(도구.게시결과병합({ 판: [{ ...B행, 상태: '확인필요', 중복의심: true }] }, { ...B행, 상태: '게시됨' }).판[0].중복의심, true);
  // 게시물ID는 글자 그대로 비교한다
  assert.equal(도구.게시결과병합({ 판: [행('pulse-x', 111, 'https://x.com/synk_pulse/status/111')] }, { 계정: 'pulse-x', 게시물ID: '111', 고정댓글상태: '고정됨' }).판[0].고정댓글상태, '고정됨');
  assert.throws(() => 도구.게시결과병합({ 판: [행('pulse-instagram', 'AbC', '')] }, { 계정: 'pulse-instagram', 게시물ID: 'abc', 재생목록: 'x' }), /게시 행을 찾지 못/);

  // 명령 단위: 브라우저가 도는 사이 사람이 파일의 선점 행을 A로 확정했다
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]);
  const { 부름, deps } = 가짜들(저장소.root, (_s, { 작업, 채널 }) => {
    if (작업 === '게시') { const doc = 저장소.결과(한편); Object.assign(doc.판[0], { 상태: '게시됨', 게시물ID: 'AAAAAAAAAAA', 주소: 쇼츠('AAAAAAAAAAA'), 확인: '사람' }); json쓰기(결과경로(저장소), doc); }
    return { ok: true, ...가짜게시물[채널] };
  });
  const v = await 도구.실행하기(['게시', 한편, '--채널', 'yt-en', '--실행'], deps);
  assert.deepEqual([v.exitCode, v.게시[0].중복의심], [1, true]);
  assert.match(v.게시[0].경고.join(' '), /중복의심/);
  assert.deepEqual(저장소.결과(한편).판.map((r) => [r.게시물ID, r.상태, r.중복의심, '진행토큰' in r]), [['AAAAAAAAAAA', '게시됨', true, false], ['EN000000001', '게시됨', true, false]]);
  for (const 명령 of ['재생목록', '고정댓글']) {
    for (const 더 of [[], ['--실행']]) {
      const r = await 도구.실행하기([명령, ...더], deps);
      assert.deepEqual([r.exitCode, r.대상수, r.차단.map((x) => [x.채널, x.code])], [1, 0, [['yt-en', 'EP01']]], 명령);
    }
  }
  const 등록 = await 도구.실행하기(['성과등록', '--실행'], deps);
  assert.deepEqual([등록.exitCode, 등록.대상수, 등록.누락.map((x) => [x.게시물ID, x.예상미연동])], [1, 0, [['AAAAAAAAAAA', false], ['EN000000001', false]]]);
  assert.match(등록.누락[0].사유, /중복의심/);
  assert.deepEqual([부름.ego.length, 부름.post.length], [1, 0]);
});

// r3 GA3 ②
test('r3: 댓글진행 주인 확인은 없는 pid · 부팅 전 시작 · 번호를 물려받은 프로세스를 죽은 것으로, 확인할 수 없는 주인을 살아 있는 것으로 본다', () => {
  const 지금 = Date.now(), 부르면안됨 = { pid생성시각조회: () => { throw new Error('부르면 안 됨'); } };
  assert.equal(도구.pid상태확인({ pid: 2 ** 30, startedAt: 지금 }, 부르면안됨), '사망');
  assert.equal(도구.pid상태확인({ pid: process.ppid, startedAt: 1 }, 부르면안됨), '사망');
  assert.equal(도구.pid상태확인({ pid: process.pid, startedAt: 지금 }, 부르면안됨), '살아있음');
  assert.equal(도구.pid상태확인({ pid: process.pid, startedAt: 도구.현재PID생성시각() - 60000 }, 부르면안됨), '사망'); // 같은 번호를 쓰던 앞 프로세스
  for (const 진행 of [{}, { pid: 'x', startedAt: 지금 }, { pid: -1 }, null]) assert.equal(도구.pid상태확인(진행, 부르면안됨), '불명');
  assert.equal(도구.pid상태확인({ pid: process.ppid, startedAt: 지금 - 60000 }, { pid생성시각조회: () => 지금 }), '사망');
  assert.equal(도구.pid상태확인({ pid: process.ppid, startedAt: 지금 }, { pid생성시각조회: () => 지금 - 3600000 }), '살아있음');
  assert.equal(도구.pid상태확인({ pid: process.ppid, startedAt: 지금 }, { pid생성시각조회: () => null }), '살아있음');
  assert.equal(도구.pid상태확인({ pid: process.ppid, startedAt: 지금 }, { pid생성시각조회: () => { throw new Error('PowerShell 없음'); } }), '살아있음');
});

// r3 GA3 ②
test('r3: 죽은 실행의 댓글진행은 잠금 안에서 넘겨받아 새로 쓰지 않는 재확인으로 이어 가고, 살아 있는 다른 실행은 기다린다', async (t) => {
  const 기본 = { 고정댓글상태: '댓글진행중', 시도댓글: { 시각: 지금글, 내용: 'Old copy A' } };
  for (const [이름, 주인, 조회, 넘겨받음] of [
    ['없는 pid', { pid: 2 ** 30, startedAt: Date.now() }, () => null, true],
    ['부팅 전 시작', { pid: process.ppid, startedAt: 1 }, () => null, true],
    ['번호를 물려받은 다른 프로세스', { pid: process.ppid, startedAt: Date.now() - 60000 }, () => Date.now(), true],
    ['살아 있는 다른 실행', { pid: process.ppid, startedAt: Date.now() }, () => Date.now() - 3600000, false],
    ['생성 시각을 모르는 다른 실행', { pid: process.ppid, startedAt: Date.now() }, () => null, false],
    ['옛 모양(주인 모름)', null, () => null, false],
  ]) {
    const 진행 = 주인 ? { 댓글진행: { token: '옛', ...주인, 단계: '선점' } } : { 댓글진행토큰: '옛' };
    const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'), { ...기본, ...진행 })] }]);
    let 중간 = null;
    const { 부름, deps } = 가짜들(저장소.root, () => { 중간 = 저장소.결과(한편).판[0]; return { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' }; });
    deps.pid생성시각조회 = 조회;
    const v = await 도구.실행하기(['고정댓글', '--채널', 'en', '--실행'], deps), [r] = 저장소.결과(한편).판;
    if (넘겨받음) {
      assert.equal(v.exitCode, 0, 이름);
      assert.deepEqual([중간.댓글진행.단계, 중간.댓글진행.pid, 중간.댓글진행.token === '옛'], ['재확인', process.pid, false], 이름);
      assert.match(부름.ego[0].script, /"내용":"Old copy A","이미씀":false,"불확실재확인":true/, 이름); // 시즌 원고가 아니라 앞서 시도한 글로 찾고, 새로 쓰지 않는다
      assert.deepEqual([r.고정댓글상태, r.고정댓글.내용, '댓글진행' in r, '시도댓글' in r], ['고정됨', 'Old copy A', false, false], 이름);
    } else {
      assert.deepEqual([v.exitCode, 부름.ego.length], [1, 0], 이름);
      assert.equal(v.결과[0].오류, '다른 실행이 이 영상의 고정댓글을 처리 중입니다(중단된 작업이면 잠금해제 명령을 사용하세요)', 이름);
      assert.deepEqual([r.고정댓글상태, r.댓글진행?.token ?? r.댓글진행토큰], ['댓글진행중', '옛'], 이름);
    }
  }
});

// r3 GA4 ②
test('r3: 브라우저가 도는 사이 고정됨이 되거나 주인이 바뀌면 늦은 결과는 상태를 덮지 않고, 다른 댓글을 썼거나 봤으면 충돌댓글로 남긴다', async (t) => {
  const 사람글 = { 시각: '2026-12-10T08:00:00+09:00', 내용: 'Operator pinned this' };
  for (const [답, 충돌] of [
    [{ ok: false, 불확실: true, 누름: true, 오류: '시간 초과' }, { 내용: 'Meet them all', 상태: '불확실' }],
    [{ ok: true, 누름: true, 댓글있음: true, 고정댓글상태: '고급기능인증대기' }, { 내용: 'Meet them all', 상태: '고급기능인증대기' }],
    [{ ok: true, 댓글있음: true, 고정댓글상태: '고정됨' }, { 내용: 'Meet them all', 상태: '고정됨' }],
    [{ ok: false, 불확실: false, 오류: '로그인이 아님' }, null],
  ]) {
    const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'))] }]);
    const { deps } = 가짜들(저장소.root, () => {
      const doc = 저장소.결과(한편);
      Object.assign(doc.판[0], { 댓글: 사람글, 고정댓글: 사람글, 고정댓글상태: '고정됨' }); json쓰기(결과경로(저장소), doc);
      return 답;
    });
    const v = await 도구.실행하기(['고정댓글', '--채널', 'en', '--실행'], deps), [r] = 저장소.결과(한편).판;
    assert.deepEqual([r.고정댓글상태, r.댓글, r.고정댓글, '댓글진행' in r], ['고정됨', 사람글, 사람글, false], JSON.stringify(답));
    assert.deepEqual(r.충돌댓글?.map(({ 내용, 상태 }) => ({ 내용, 상태 })) ?? null, 충돌 && [충돌], JSON.stringify(답));
    if (충돌) assert.match(v.결과[0].주의, /충돌댓글/);
  }
  // 같은 글을 고정했으면 충돌이 아니다
  const 같은 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'))] }]);
  const 같은글 = { 시각: 지금글, 내용: 'Meet them all' };
  await 도구.실행하기(['고정댓글', '--채널', 'en', '--실행'], 가짜들(같은.root, () => {
    const doc = 같은.결과(한편); Object.assign(doc.판[0], { 고정댓글: 같은글, 고정댓글상태: '고정됨' }); json쓰기(결과경로(같은), doc);
    return { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' };
  }).deps);
  assert.equal('충돌댓글' in 같은.결과(한편).판[0], false);

  // 주인이 바뀌었다(다른 실행이 넘겨받음): 그 실행의 댓글진행과 상태를 건드리지 않는다
  const 넘김 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'))] }]);
  const 남의진행 = { token: '남', pid: process.pid, startedAt: Date.now(), 단계: '재확인' };
  const v = await 도구.실행하기(['고정댓글', '--채널', 'en', '--실행'], 가짜들(넘김.root, () => {
    const doc = 넘김.결과(한편); doc.판[0].댓글진행 = 남의진행; json쓰기(결과경로(넘김), doc);
    return { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' };
  }).deps);
  const [r] = 넘김.결과(한편).판;
  assert.deepEqual([v.exitCode, r.고정댓글상태, r.댓글진행, r.댓글, r.충돌댓글.map((x) => x.상태)], [1, '댓글진행중', 남의진행, undefined, ['고정됨']]);
});

// r3 GA8 · GA9 ⑥
test('r3: X는 원고와 화면 주소를 같은 규칙으로 맞추고, 같은 글이 두 번 보여도 한 번만 세며, 서로 다른 후보가 둘이면 첫 글도 고르지 않는다', async () => {
  for (const [가, 나] of [['Watch synk.im/ep6/', 'Watch https://synk.im/ep6'], ['Go https://SYNK.im/EP6/.', 'Go synk.im/EP6.'], ['a https://synk.im/ep6/ b', 'a synk.im/ep6 b'], ['synk.im/ep6/.', 'synk.im/ep6.']]) {
    assert.equal(도구.X본문정리(가), 도구.X본문정리(나), 가);
  }
  assert.notEqual(도구.X본문정리('synk.im/ep5'), 도구.X본문정리('synk.im/ep6'));
  assert.notEqual(도구.X본문정리('https://synk.im/EP6'), 도구.X본문정리('https://synk.im/ep6')); // 경로 대소문자는 지킨다
  for (const 글 of ['See README.md now', 'mail a@synk.im', 'v1.2.3', 'ver.Final']) assert.equal(도구.X본문정리(글), 글);
  assert.equal(도구.X본문정리('See README.md'), 'See README.md');
  assert.notEqual(도구.X본문정리('README.md'), 도구.X본문정리('readme.md'));

  const 글 = ['First post. Crafted with AI. https://synk.im/ep6', 'Second post.'];
  const 트윗 = (id, 마디들) => 요소({ querySelector: () => 본문칸(마디들), querySelectorAll: () => [링크(`/synk_pulse/status/${id}`, '1m')] });
  const 첫글 = (id, 주소마디 = 링크('https://t.co/a', 'synk.im/ep6/')) => 트윗(id, [글마디('First post. Crafted with AI. '), 주소마디]);
  const 답글 = (id) => 트윗(id, [글마디('Second post.')]);
  const 돌리기 = (새것, 타래 = (n) => [첫글('100'), ...(n > 1 ? [답글('101')] : [])]) => {
    let 올린수 = 0;
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      if (sel === 'a[data-testid="AppTabBar_Profile_Link"]') return 링크('/synk_pulse', '프로필');
      const 트윗들 = 기록.주소.at(-1).includes('/status/') ? 타래(올린수) : [첫글('1', 글마디('old')), ...(올린수 ? 새것 : [])];
      if (sel === 'article[data-testid="tweet"]') return 트윗들;
      if (sel.startsWith('article[data-testid="tweet"] a')) return 트윗들.flatMap((x) => x.querySelectorAll());
      if (sel.includes('tweetTextarea_0')) return 요소({ innerText: 쓴글.값 });
      if (sel.includes('attachments')) return 요소({ querySelector: () => 요소() });
      if (sel === '[role=dialog]') return 요소({ querySelectorAll: (s) => (s.startsWith('input') ? [요소({ parentElement: 요소({ innerText: 'Made with AI' }), matches: () => true, checked: true })] : [요소({ innerText: 'Done' })]) });
      if (sel.includes('tweetButtonInline')) return 요소({ click() { 올린수 += 1; } });
      if (sel.includes('contentDisclosureButton')) return 요소();
      return [];
    });
    return 돌려보기('x', '엑스올리기', { 글, 영상: 'v.mp4', 커버: 'c.png' }, 화면).then((v) => ({ ...v, 올린수 }));
  };
  // 고정 글이 위와 제자리에 두 번 보여도 같은 ID 하나다. 화면 주소의 끝 /는 원고와 같게 본다
  const 됨 = await 돌리기([첫글('100'), 첫글('100')]);
  assert.deepEqual([됨.오류, 됨.S.게시물ID, 됨.S.답글주소, 됨.올린수], [null, '100', 'https://x.com/synk_pulse/status/101', 2]);
  // 같은 본문의 서로 다른 글이 둘이면 첫 글을 고르지 않고 답글도 달지 않는다
  const 둘 = await 돌리기([첫글('100'), 첫글('200')]);
  assert.deepEqual([둘.오류, 둘.S.게시물ID, 둘.S.답글주소, 둘.올린수], ['올린 첫 글을 찾지 못함', undefined, undefined, 1]);
  // 주소가 말줄임(…)으로만 보이고 title이 없으면 대조하지 않는다. title에 전체 주소가 있으면 그것으로 본다
  const 말줄임 = await 돌리기([첫글('100', 링크('https://t.co/a', 'synk.im/e…'))]);
  assert.deepEqual([말줄임.오류, 말줄임.S.게시물ID], ['올린 첫 글을 찾지 못함', undefined]);
  const 제목있음 = { ...링크('https://t.co/a', 'synk.im/e…'), getAttribute: (k) => (k === 'href' ? 'https://t.co/a' : k === 'title' ? 'https://synk.im/ep6' : null) };
  assert.equal((await 돌리기([첫글('100', 제목있음)])).S.게시물ID, '100');
});

// r3 GA11 ⑧
test('r3: 인스타그램 릴스 ID는 instagram.com의 정규 릴스 주소에서만 읽고, 공유 · 오디오 · 다른 계정 주소는 성과등록에서 누락으로 막는다', async (t) => {
  for (const [주소, id] of [
    ['https://www.instagram.com/synkpulse/reel/Dgv123/', 'Dgv123'], ['https://www.instagram.com/reel/Dgv123/', 'Dgv123'], ['https://instagram.com/reels/Dgv_1-2', 'Dgv_1-2'],
    ['https://www.instagram.com/reels/audio/12345/', null], ['https://www.instagram.com/share/reel/abc/', null], ['https://www.instagram.com/other/reel/Dgv123/', null],
    ['https://www.instagram.com/synkpulse/', null], ['https://evil.example/reel/Dgv123/', null], ['https://www.instagram.com.evil.example/reel/Dgv123/', null], ['/reel/Dgv123/', null], [undefined, null],
  ]) assert.equal(도구.인스타릴스ID추출(주소), id, String(주소));

  const 릴스 = (경로) => `https://www.instagram.com${경로}`;
  const 저장소 = 임시저장소(t, [
    { code: 'EP01', folder: 'ORIG5_시험_EP01', 판: [행('pulse-instagram', 'Dgv123', 릴스('/synkpulse/reel/Dgv123/'))] },
    { code: 'EP02', folder: 'ORIG5_시험_EP02', 판: [행('pulse-instagram', undefined, 릴스('/share/reel/abc/'))] },
    { code: 'EP03', folder: 'ORIG5_시험_EP03', 판: [행('pulse-instagram', '12345', 릴스('/reels/audio/12345/'))] },
    { code: 'EP04', folder: 'ORIG5_시험_EP04', 판: [행('pulse-instagram', 'Xyz', 'https://www.instagram.com/synkpulse/')] },
  ]);
  const { 부름, deps } = 가짜들(저장소.root), v = await 도구.실행하기(['성과등록', '--실행'], deps);
  assert.deepEqual([v.exitCode, v.대상수, 부름.post.map(([, b]) => b.url)], [1, 1, ['https://www.instagram.com/reel/Dgv123/']]);
  assert.deepEqual(v.누락.map((x) => [x.code, x.사유, x.예상미연동]), ['EP02', 'EP03', 'EP04'].map((c) => [c, '인스타그램 릴스 ID를 확정할 수 없음', false]));
});

// ───────── 교차 검수 r4 회귀(GA1은 위 다중 프로세스 시험) ─────────
// r4 GA2
test('r4 GA2: startedAt이 null이거나 옛 createdAt만 있는 살아 있는 주인은 사망으로 보지 않는다', async (t) => {
  const 지금 = Date.now(), 오래된조회 = { pid생성시각조회: () => 지금 - 3600000 };
  assert.equal(도구.pid상태확인({ pid: process.ppid, startedAt: null }, { pid생성시각조회: () => 지금 }), '살아있음'); // Number(null) === 0을 부팅 전으로 보지 않는다
  assert.equal(도구.pid상태확인({ pid: process.pid, startedAt: null }), '살아있음');
  for (const 이상한 of [0, '', '2026-12-10', -5]) assert.equal(도구.pid상태확인({ pid: process.ppid, startedAt: 이상한 }, 오래된조회), '살아있음', String(이상한));
  assert.equal(도구.pid상태확인({ pid: process.ppid, createdAt: 지금 }, 오래된조회), '살아있음');
  assert.equal(도구.pid상태확인({ pid: process.ppid, createdAt: 1 }, 오래된조회), '사망'); // createdAt도 시각으로 읽는다
  assert.equal(도구.pid상태확인({ pid: process.ppid, createdAt: 지금 - 60000 }, { pid생성시각조회: () => 지금 }), '사망');
  assert.equal(도구.pid상태확인({ pid: 2 ** 30, startedAt: null }), '사망'); // 없는 pid는 시각이 없어도 사망

  // 명령 단위: 시각 없는 살아 있는 주인의 댓글진행은 넘겨받지도, 잠금해제로 풀지도 않는다
  for (const 진행 of [{ token: '옛', pid: process.ppid, startedAt: null }, { token: '옛', pid: process.ppid, createdAt: 지금 }]) {
    const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판: [행('pulse-youtube', 'A', 쇼츠('A'), { 고정댓글상태: '댓글진행중', 댓글진행: 진행 })] }]);
    const { 부름, deps } = 가짜들(저장소.root, () => ({ ok: true, 댓글있음: true, 고정댓글상태: '고정됨' }));
    deps.pid생성시각조회 = () => 지금 - 3600000;
    const v = await 도구.실행하기(['고정댓글', '--채널', 'en', '--실행'], deps);
    assert.deepEqual([v.exitCode, 부름.ego.length], [1, 0], JSON.stringify(진행));
    const 미리 = await 도구.실행하기(['잠금해제', 한편], deps);
    assert.deepEqual(미리.댓글진행.map((x) => [x.상태, x.주인.startedAt]), [['살아있음', 진행.startedAt ?? 진행.createdAt ?? null]]);
    const 풀기 = await 도구.실행하기(['잠금해제', 한편, '--실행'], deps);
    assert.deepEqual([풀기.exitCode, 풀기.남김.length, 저장소.결과(한편).판[0].댓글진행.token], [1, 1, '옛']);
  }
});

// r4 GA3
test('r4 GA3: 선점 행과 사람이 따로 적은 행이 같은 계정 · 같은 ID A로 게시됨이면 메타를 모두 살린 한 행으로 합친다', () => {
  const 계정 = 'pulse-youtube', A = 'AAAAAAAAAAA';
  const 선점 = { 계정, 상태: '게시됨', 게시물ID: A, 주소: 쇼츠(A), 확인: '사람', 재생목록: 목록주소.en, 진행토큰: 'T' };
  const 수동 = { 계정, 상태: '게시됨', 게시물ID: A, 주소: 쇼츠(A), 확인: '사람 따로', 고정댓글상태: '고정됨', 고정댓글: { 시각: 지금글, 내용: 'Meet them all' }, 댓글: { 시각: 지금글, 내용: 'Meet them all' } };
  const 남 = 행('pulse-x', '111', 'https://x.com/synk_pulse/status/111');
  const 보고 = {}, doc = 도구.게시결과병합({ 판: [선점, 남, 수동] }, { 계정, 상태: '게시됨', 시각: 지금글, 게시물ID: A, 주소: 쇼츠(A), 확인: '도구', 진행토큰: 'T' }, 보고);
  const 같은 = doc.판.filter((r) => r.계정 === 계정 && r.게시물ID === A);
  assert.equal(같은.length, 1);
  assert.deepEqual([같은[0].재생목록, 같은[0].고정댓글상태, 같은[0].고정댓글.내용, 같은[0].댓글.내용, '진행토큰' in 같은[0], 같은[0].중복의심], [목록주소.en, '고정됨', 'Meet them all', 'Meet them all', false, undefined]);
  assert.deepEqual(doc.판.find((r) => r.계정 === 'pulse-x'), 남);
  assert.equal(doc.판.length, 2);
  // 미확정 선점 행이 확정될 때도 사람이 따로 적은 같은 ID 행들을 하나로 모은다
  const 미확정 = { 계정, 상태: '확인필요', 진행토큰: 'T' };
  const 둘 = 도구.게시결과병합({ 판: [미확정, 수동, { ...수동, 재생목록: 목록주소.en, 고정댓글상태: undefined }] }, { 계정, 상태: '게시됨', 게시물ID: A, 주소: 쇼츠(A), 진행토큰: 'T' });
  assert.deepEqual(둘.판.map((r) => [r.게시물ID, r.고정댓글상태, r.재생목록, '진행토큰' in r]), [[A, '고정됨', 목록주소.en, false]]);
});

// r4 GA4
test('r4 GA4: 미확정 선점 행이 B로 확정될 때 같은 채널에 따로 적힌 게시됨 A가 있으면 A · B를 모두 남기고 양쪽에 중복의심을 붙인다', async (t) => {
  const 계정 = 'pulse-youtube', 보고 = {};
  const 사람A = { 계정, 상태: '게시됨', 게시물ID: 'AAAAAAAAAAA', 주소: 쇼츠('AAAAAAAAAAA'), 확인: '사람' };
  const doc = 도구.게시결과병합({ 판: [{ 계정, 상태: '확인필요', 진행토큰: 'T' }, 사람A] }, { 계정, 상태: '게시됨', 게시물ID: 'BBBBBBBBBBB', 주소: 쇼츠('BBBBBBBBBBB'), 진행토큰: 'T' }, 보고);
  assert.deepEqual(doc.판.map((r) => [r.게시물ID, r.상태, r.중복의심, '진행토큰' in r]), [['BBBBBBBBBBB', '게시됨', true, false], ['AAAAAAAAAAA', '게시됨', true, false]]);
  assert.match(보고.주의.join(' '), /중복의심: 따로 적힌 AAAAAAAAAAA와 브라우저가 본 BBBBBBBBBBB/);
  // 진행토큰 없는 메타 갱신과 이미 적힌 두 행 읽기는 중복의심을 새로 붙이지 않는다
  const 둘 = { 판: [사람A, { ...사람A, 게시물ID: 'CCCCCCCCCCC' }] };
  assert.deepEqual(도구.게시결과병합(둘, { 계정, 게시물ID: 'AAAAAAAAAAA', 재생목록: 목록주소.en }).판.map((r) => r.중복의심), [undefined, undefined]);
  assert.deepEqual(도구.게시결과병합(둘, []).판, 둘.판);

  // 명령 단위: 브라우저가 도는 사이 사람이 같은 채널에 A를 따로 적었고 브라우저는 B를 돌려준다
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편 }]);
  const { 부름, deps } = 가짜들(저장소.root, (_s, { 채널 }) => {
    const 지금판 = 저장소.결과(한편);
    지금판.판.push({ ...사람A });
    json쓰기(결과경로(저장소), 지금판);
    return { ok: true, ...가짜게시물[채널] };
  });
  const v = await 도구.실행하기(['게시', 한편, '--채널', 'yt-en', '--실행'], deps);
  assert.deepEqual([v.exitCode, v.게시[0].중복의심, 부름.ego.length], [1, true, 1]);
  assert.deepEqual(저장소.결과(한편).판.map((r) => [r.게시물ID, r.중복의심]).sort(), [['AAAAAAAAAAA', true], ['EN000000001', true]]);
});

// r4 GA5
test('r4 GA5: 이미 중복의심인 채널을 고르면 미리 보기와 --실행 모두 ok false로 멈추고 브라우저를 열지 않는다', async (t) => {
  const 판 = [행('pulse-youtube', 'AAAAAAAAAAA', 쇼츠('AAAAAAAAAAA'), { 중복의심: true }), 행('pulse-youtube', 'BBBBBBBBBBB', 쇼츠('BBBBBBBBBBB'), { 중복의심: true })];
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판 }]), { 부름, deps } = 가짜들(저장소.root), 앞 = 폴더사진(저장소.root);
  for (const 더 of [['--채널', 'yt-en'], ['--채널', 'yt-en', '--실행'], [], ['--실행']]) {
    const v = await 도구.실행하기(['게시', 한편, ...더], deps);
    assert.deepEqual([v.ok, v.exitCode, v.중복의심], [false, 1, ['yt-en']], 더.join(' '));
    assert.ok(!v.건너뜀.includes('yt-en') && !v.올릴채널.includes('yt-en'), 더.join(' '));
    assert.match(v.오류, /중복의심/);
  }
  assert.deepEqual([부름.ego.length, 부름.oembed.length], [0, 0]);
  assert.deepEqual(폴더사진(저장소.root), 앞);
});

// r4 GA6
test('r4 GA6: 대상을 고른 뒤 그사이 생긴 중복의심은 고정댓글 선점 잠금 안과 재생목록 실행 직전에 다시 보고 브라우저를 열지 않는다', async (t) => {
  const 판 = [행('pulse-youtube', 'A', 쇼츠('A')), 행('lab-nz-youtube', 'K', 쇼츠('K'))];
  const 중복심기 = (저장소) => {
    const doc = 저장소.결과(한편);
    doc.판[1].중복의심 = true;
    doc.판.push(행('lab-nz-youtube', 'K2', 쇼츠('K2'), { 중복의심: true }));
    json쓰기(결과경로(저장소), doc);
  };
  // 고정댓글: en을 처리하는 브라우저가 도는 사이 kr 채널에 중복의심이 생겼다
  const 고정 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판 }]);
  const 가짜고정 = 가짜들(고정.root, () => { if (가짜고정.부름.ego.length === 1) 중복심기(고정); return { ok: true, 댓글있음: true, 고정댓글상태: '고정됨' }; });
  const v = await 도구.실행하기(['고정댓글', '--실행'], 가짜고정.deps);
  const kr = v.결과.find((x) => x.채널 === 'yt-kr');
  assert.deepEqual([v.exitCode, 가짜고정.부름.ego.length, kr.ok, kr.오류], [1, 1, false, '같은 채널에 중복의심 영수증이 있어 고정댓글을 중단합니다']);
  assert.deepEqual(고정.결과(한편).판.filter((r) => r.계정 === 'lab-nz-youtube').map((r) => [r.고정댓글상태, '댓글진행' in r]), [[undefined, false], [undefined, false]]); // 선점 표시도 남기지 않는다

  // 재생목록: 같은 상황에서 kr 대상은 실행 직전에 막는다
  const 목록 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판 }]);
  const 가짜목록 = 가짜들(목록.root, () => { if (가짜목록.부름.ego.length === 1) 중복심기(목록); return { ok: true }; });
  const w = await 도구.실행하기(['재생목록', '--실행'], 가짜목록.deps);
  const 막힌 = w.결과.find((x) => x.채널 === 'yt-kr');
  assert.deepEqual([w.exitCode, 가짜목록.부름.ego.length, 막힌.ok], [1, 1, false]);
  assert.match(막힌.오류, /중복의심/);
  assert.equal(목록.결과(한편).판.find((r) => r.게시물ID === 'K').재생목록, undefined);
});

// r4 GA7
test('r4 GA7: 따옴표가 든 폴더 이름도 경로 시작점부터 줄 끝까지 가려 고객명 · 파일명을 남기지 않는다', () => {
  assert.equal(도구.경로가리기("open 'D:\\Director's Cut\\미공개 고객\\승인.png'"), "open '[경로생략]");
  assert.equal(도구.경로가리기('C:\\Users\\editor\\고객 계약 승인.png'), '[경로생략]');
  assert.equal(도구.경로가리기('https://synk.im/en/pulse/casting/#character'), 'https://synk.im/en/pulse/casting/#character');
  for (const 글 of ["open 'D:\\Director's Cut\\미공개 고객\\승인.png'", 'x "C:\\a\\it"s\\b.png" y', 'ENOENT \\\\nas\\편집\\O\'Brien 고객\\a.mp4', "~/Director's Cut/고객.mp4", "file:///C:/Bob's/고객.png"]) {
    const 가림 = 도구.경로가리기(글);
    assert.equal(도구.로컬경로포함(가림), false, 글);
    assert.doesNotMatch(가림, /Cut|고객|승인|Brien|Bob|\.png|\.mp4/, 글);
  }
});

// r4 GA8
test('r4 GA8: X 첫 글 찾기에서 한 번이라도 같은 본문의 서로 다른 글이 둘 보였으면 뒤에 하나만 남아도 고르지 않는다', async () => {
  const 글 = ['First post. Crafted with AI.', 'Second post.'];
  const 트윗 = (id, 본문) => 요소({ querySelector: () => 본문칸([글마디(본문)]), querySelectorAll: () => [링크(`/synk_pulse/status/${id}`, '1m')] });
  const 돌리기 = (회차별) => {
    let 올린수 = 0, 본횟수 = 0;
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      if (sel === 'a[data-testid="AppTabBar_Profile_Link"]') return 링크('/synk_pulse', '프로필');
      const 주소 = 기록.주소.at(-1);
      let 트윗들 = [];
      if (주소.includes('/status/')) 트윗들 = [트윗('100', 글[0]), ...(올린수 > 1 ? [트윗('101', 글[1])] : [])];
      else if (주소 === 'https://x.com/synk_pulse') 트윗들 = 올린수 ? 회차별(본횟수).map(([id, 본문]) => 트윗(id, 본문)) : [트윗('1', 'old')];
      if (sel === 'article[data-testid="tweet"]') {
        if (올린수 && 주소 === 'https://x.com/synk_pulse') 본횟수 += 1;
        return 트윗들;
      }
      if (sel.startsWith('article[data-testid="tweet"] a')) return 트윗들.flatMap((x) => x.querySelectorAll());
      if (sel.includes('tweetTextarea_0')) return 요소({ innerText: 쓴글.값 });
      if (sel.includes('attachments')) return 요소({ querySelector: () => 요소() });
      if (sel === '[role=dialog]') return 요소({ querySelectorAll: (s) => (s.startsWith('input') ? [요소({ parentElement: 요소({ innerText: 'Made with AI' }), matches: () => true, checked: true })] : [요소({ innerText: 'Done' })]) });
      if (sel.includes('tweetButtonInline')) return 요소({ click() { 올린수 += 1; } });
      if (sel.includes('contentDisclosureButton')) return 요소();
      return [];
    });
    return 돌려보기('x', '엑스올리기', { 글, 영상: 'v.mp4', 커버: 'c.png' }, 화면).then((v) => ({ ...v, 올린수 }));
  };
  // 1회차에 예약 글(900)과 이번 글(100)이 함께 보이고, 2회차에 예약 글만 남는다
  const 예약 = await 돌리기((n) => (n <= 1 ? [['900', 글[0]], ['100', 글[0]]] : [['900', 글[0]]]));
  assert.deepEqual([예약.오류, 예약.S.게시물ID, 예약.올린수], ['올린 첫 글을 찾지 못함', undefined, 1]);
  // 1회차에 안 보이다가 2회차에 하나만 보이면 그 글을 고른다
  const 늦음 = await 돌리기((n) => (n <= 1 ? [] : [['100', 글[0]]]));
  assert.deepEqual([늦음.오류, 늦음.S.게시물ID, 늦음.S.답글주소], [null, '100', 'https://x.com/synk_pulse/status/101']);
});

// r4 GA9
test('r4 GA9: 인스타그램 스위치는 자기 접근성 이름을 먼저 쓰고, 위로 올라갈 때도 안내 문구나 여러 스위치를 품은 상자를 Facebook 행으로 보지 않는다', async () => {
  const 캡션 = 'Tiny story. Crafted with AI.';
  /** 스위치들: [키, 켬, { 이름표, 부모글, 부모스위치수 }]. 이름표는 aria-label, 부모글은 위 상자의 글이다. */
  const 돌리기 = async (스위치들) => {
    let 공유 = false, 누를것 = null;
    const 켬 = Object.fromEntries(스위치들.map(([키, v]) => [키, v])), 단추 = (글) => 요소({ innerText: 글, setAttribute() { 누를것 = 글; } });
    const 만들기 = ([키, , 옵션 = {}]) => {
      const s = { matches: () => true, get checked() { return 켬[키]; }, click() { 켬[키] = !켬[키]; }, getAttribute: (k) => (k === 'aria-label' ? 옵션.이름표 ?? null : null) };
      s.parentElement = { innerText: 옵션.부모글 ?? 키, querySelectorAll: () => Array(옵션.부모스위치수 ?? 1).fill(s) };
      return s;
    };
    const 창 = 요소({ innerText: 'Crop', querySelectorAll: (s) => (s.startsWith('input') ? 스위치들.map(만들기) : ['Original', 'Next', 'Share'].map(단추)) });
    const 화면 = 가짜화면((sel, 기록, 쓴글) => {
      const 새것 = (기록.주소.at(-1) || '').endsWith('/reel/NEW/');
      if (sel === 'a[href*="/reel/"]') return ['OLD', ...(공유 ? ['NEW'] : [])].map((id) => 링크(`https://www.instagram.com/synkpulse/reel/${id}/`, ''));
      if (sel === '[role=dialog]') return 창;
      if (sel.includes('contenteditable')) return 요소({ innerText: 쓴글.값 });
      if (sel.startsWith('article a[href="/synkpulse/"]')) return 새것 ? [요소()] : [];
      if (sel === 'article h1') return 새것 ? [요소({ innerText: 캡션 })] : [];
      return sel.includes('svg') ? 요소() : [];
    });
    Object.defineProperty(화면.document.body, 'innerText', { get: () => `Edit profile ${공유 ? 'has been shared' : ''}` });
    화면.p.click = async () => { if (누를것 === 'Share') 공유 = true; };
    return { ...(await 돌려보기('ig', '인스타올리기', { 영상: 'v.mp4', 캡션 }, 화면)), 켬, 공유 };
  };
  const 배너 = 'Facebook offers a preview of your reel';
  // aria-label이 Allow comments인 스위치는 위 상자가 Facebook 안내여도 Facebook 스위치가 아니다. 켜져 있어도 끄지 않고, Facebook을 확인하지 못했으니 공유하지 않는다
  const 댓글 = await 돌리기([['AI', true, { 이름표: 'Add AI label' }], ['댓글', true, { 이름표: 'Allow comments', 부모글: 배너 }]]);
  assert.deepEqual([댓글.오류, 댓글.공유, 댓글.켬.댓글], ['Facebook 공유 상태를 확인하지 못함(실수 공유 방지)', false, true]);
  // 이름 없는 스위치가 안내 문구 상자, 여러 스위치를 품은 상자, 120자를 넘는 상자 안에 있으면 행 이름으로 쓰지 않는다
  for (const 옵션 of [{ 부모글: 배너 }, { 부모글: 'Share to Facebook', 부모스위치수: 2 }, { 부모글: `Share to Facebook ${'x'.repeat(120)}` }, { 부모글: 'Share to Facebook. Learn more' }]) {
    const v = await 돌리기([['AI', true, { 이름표: 'Add AI label' }], ['fb', true, 옵션]]);
    assert.deepEqual([v.오류, v.공유, v.켬.fb], ['Facebook 공유 상태를 확인하지 못함(실수 공유 방지)', false, true], JSON.stringify(옵션));
  }
  // 이름표에 offers · preview가 든 것도 Facebook 스위치로 보지 않는다
  assert.equal((await 돌리기([['AI', true, { 이름표: 'Add AI label' }], ['fb', true, { 이름표: 'Facebook preview' }]])).공유, false);
  // 자기 이름표가 Share to Facebook이면 위 상자가 안내 문구여도 그 이름을 쓰고 꺼서 공유한다
  const 됨 = await 돌리기([['AI', false, { 부모글: 'Add AI label' }], ['fb', true, { 이름표: 'Share to Facebook', 부모글: 배너 }], ['댓글', true, { 이름표: 'Allow comments', 부모글: 배너 }]]);
  assert.deepEqual([됨.오류, 됨.공유, 됨.켬, 됨.S.게시물ID], [null, true, { AI: true, fb: false, 댓글: true }, 'NEW']);
});

// r4 GA10
test('r4 GA10: Studio 재생목록은 칸의 playlistId가 대상과 정확히 같은 한 칸만 누르고, 동명 목록이나 ID를 못 읽은 칸이면 누르기와 저장 전에 멈춘다', async () => {
  const 대상 = 'PLsynkSeason1AAAA';
  /** 칸들: [제목, 켬, { id, 속성, 링크, 부모ID, 부모칸수 }]. id는 Polymer 자료, 속성은 data-playlist-id, 링크는 행 안 목록 링크, 부모ID는 위 상자의 자료다. */
  const 돌리기 = async (칸들, { 같이켜짐 = null } = {}) => {
    const 켬 = 칸들.map(([, v]) => v), 누른 = [];
    let 저장 = false;
    const 영상링크 = { ...링크(`https://www.youtube.com/watch?v=VID&list=${대상}&index=1`, ''), closest: () => null };
    const 화면 = 가짜화면((sel) => {
      if (sel === 'ytd-account-item-renderer') return 요소({ innerText: '@synkpulse' });
      if (sel.includes('ytcp-checkbox-lit')) return 칸들.map(([제목, , 옵션 = {}], i) => {
        const 칸 = { getAttribute: (k) => (k === 'aria-checked' ? String(켬[i]) : null), click() { 누른.push(i); 켬[i] = !켬[i]; if (같이켜짐 !== null) 켬[같이켜짐] = true; } };
        const 부모 = 요소({ innerText: 제목, querySelectorAll: () => Array(옵션.부모칸수 ?? 1).fill(1), ...(옵션.부모ID ? { __data: { item: { playlistId: 옵션.부모ID } } } : {}), querySelector: (s) => (s.startsWith('a[href') && 옵션.링크 ? 링크(옵션.링크, 제목) : null) });
        return 요소({ parentElement: 부모, getAttribute: (k) => (k === 'data-playlist-id' ? 옵션.속성 ?? null : null), querySelector: (s) => (s === '[role=checkbox]' ? 칸 : null), ...(옵션.id ? { playlistId: 옵션.id } : {}) });
      });
      if (sel === 'ytcp-playlist-dialog') return 요소({ querySelectorAll: () => [요소({ innerText: 'Done' })] });
      if (sel === 'ytd-playlist-header-renderer') return [요소({ querySelectorAll: () => [요소({ innerText: 'Season 1' })] })];
      if (sel === 'a[href]') return 저장 ? [영상링크] : [];
      if (sel === '#save') return 요소({ hasAttribute: () => true, click() { 저장 = true; } });
      return sel.includes('ytcp-video-metadata-playlists') ? 요소() : [];
    });
    const v = await 돌려보기('재생목록', '재생목록넣기', { 채널: 'yt-en', 핸들: '@synkpulse', 게시물ID: 'VID', 제목: 'Season 1', playlistId: 대상 }, 화면);
    return { ...v, 누른, 저장, 저장누름: 화면.기록.누름.includes('#save') };
  };
  const 못찾음 = `Studio 재생목록 다이얼로그에서 대상 playlistId(${대상})를 확인하지 못함`;
  // 공개 머리의 제목은 Season 1(A)인데 Studio에는 같은 제목의 다른 목록 B만 있다. 누르지도 저장하지도 않는다
  for (const 칸들 of [[['Season 1', false, { id: 'PL_OTHER_B' }]], [['Season 1', false]], [['Season 1', false, { 부모ID: 대상, 부모칸수: 2 }]], [['Season 1', false, { id: 대상, 속성: 'PL_OTHER_B' }]]]) {
    const v = await 돌리기(칸들);
    assert.deepEqual([v.오류, v.누른, v.저장, v.저장누름], [못찾음, [], false, false], JSON.stringify(칸들));
  }
  // r5 GA8: 행 상자 안의 목록 링크는 다른 목록의 것일 수 있어 ID로 쓰지 않는다
  const 링크만 = await 돌리기([['Season 1', false, { 링크: `/playlist?list=${대상}` }]]);
  assert.deepEqual([링크만.오류, 링크만.누른, 링크만.저장], [못찾음, [], false]);
  // 대상 ID는 Polymer 자료 · data-playlist-id · 다른 칸을 품지 않은 행 상자의 자료에서 읽는다. 그 한 칸만 누르고 ID 집합이 대상 하나만 늘었을 때 저장한다
  for (const 옵션 of [{ id: 대상 }, { 속성: 대상 }, { 부모ID: 대상 }]) {
    const v = await 돌리기([['Season 1', false, { id: 'PL_OTHER_B' }], ['Season 1', false, 옵션], ['Other', true, { id: 'PL_OTHER_C' }]]);
    assert.deepEqual([v.오류, v.누른, v.저장], [null, [1], true], JSON.stringify(옵션));
  }
  // 대상 ID 칸의 제목이 설정과 다르거나, 대상 ID 칸이 둘이거나, 다른 칸이 같이 켜지면 저장하지 않는다
  const 제목다름 = await 돌리기([['Season 1 (old)', false, { id: 대상 }]]);
  assert.deepEqual([제목다름.누른, 제목다름.저장], [[], false]);
  assert.match(제목다름.오류, /제목이 설정과 다름/);
  const 둘 = await 돌리기([['Season 1', false, { id: 대상 }], ['Season 1', false, { 속성: 대상 }]]);
  assert.deepEqual([둘.누른, 둘.저장], [[], false]);
  assert.match(둘.오류, /둘 이상/);
  const 같이 = await 돌리기([['Season 1', false, { id: 대상 }], ['Season 1', false, { id: 'PL_OTHER_B' }]], { 같이켜짐: 1 });
  assert.deepEqual([같이.오류, 같이.누른, 같이.저장], ['재생목록 체크가 이 목록 하나만 늘지 않아 저장하지 않음', [0], false]);
});

// ───────── r5 (GA1 ~ GA9) ─────────
// r5 GA1
test('r5 GA1: 이전 판의 게시결과.json.lock이 남아 있으면 잠금 안의 쓰기 · 결과기록 · 게시가 쓰기 전에 멈추고, 그 파일은 지우지 않는다', async (t) => {
  const 판 = [행('pulse-x', '111', 'https://x.com/synk_pulse/status/111')];
  const 저장소 = 임시저장소(t, [{ code: 'EP01', folder: 한편, 판 }]), file = 결과경로(저장소), 옛잠금 = `${path.resolve(file)}.lock`;
  fs.writeFileSync(옛잠금, '{"pid":1}');
  const 앞글 = 저장소.결과글(한편);
  let 불림 = false;
  assert.throws(() => 도구.파일잠금실행(file, () => { 불림 = true; }), (e) => e.code === 'ORIG5_OLD_LOCK' && /이전 판의 잠금 파일\(게시결과\.json\.lock\)이 남아 있어/.test(e.message));
  assert.equal(불림, false);
  const 기록 = 도구.결과기록({ 결과파일: file }, { 계정: 'pulse-youtube', 상태: '게시됨', 게시물ID: 'EN000000001', 주소: 쇼츠('EN000000001') });
  assert.deepEqual([기록.ok, 기록.저널보존], [false, true]); // 결과 파일은 그대로, 영수증은 저널로만 남긴다
  assert.match(기록.오류, /이전 판의 잠금 파일/);
  assert.equal(저장소.결과글(한편), 앞글);
  const { 부름, deps } = 가짜들(저장소.root);
  const v = await 도구.실행하기(['게시', 한편, '--채널', 'yt-kr', '--실행'], deps); // 저널에 남은 yt-en과 겹치지 않는 채널
  assert.deepEqual([v.exitCode, v.게시.map((x) => [x.채널, x.상태])], [1, [['yt-kr', '실패']]]);
  assert.match(v.게시[0].오류, /이전 판의 잠금 파일/);
  assert.deepEqual(부름.ego, []);
  assert.equal(저장소.결과글(한편), 앞글);
  assert.equal(fs.existsSync(옛잠금), true);
  fs.rmSync(옛잠금); // 사람이 확인하고 지우면 다시 쓸 수 있다
  assert.equal(도구.파일잠금실행(file, () => 'ok'), 'ok');
});

// r5 GA2
test('r5 GA2: 윈도에서는 docs · DOCS처럼 대소문자만 다른 경로가 같은 잠금 DB를 본다', (t) => {
  const 원래 = Object.getOwnPropertyDescriptor(process, 'platform');
  t.after(() => Object.defineProperty(process, 'platform', 원래));
  const 가 = '/없는/저장소/docs/마케팅/ORIG5_A/게시/게시결과.json', 나 = '/없는/저장소/DOCS/마케팅/ORIG5_A/게시/게시결과.JSON';
  Object.defineProperty(process, 'platform', { ...원래, value: 'win32' });
  const 윈도가 = 도구.잠금경로(가), 윈도나 = 도구.잠금경로(나);
  assert.equal(윈도가, 윈도나);
  assert.match(윈도가, /orig5-locks/);
  assert.ok(윈도가.includes(`${path.sep}.tmp${path.sep}orig5-locks${path.sep}`), 윈도가); // DOCS도 docs/마케팅 조상으로 찾아 저장소 .tmp에 둔다
  Object.defineProperty(process, 'platform', { ...원래, value: 'linux' });
  assert.notEqual(도구.잠금경로(가), 도구.잠금경로(나)); // 대소문자를 가리는 파일 시스템에서는 다른 파일이다
});

// r5 GA3
test('r5 GA3: 이미 게시됨 A인 선점 행과 따로 적힌 게시됨 A가 있을 때 브라우저가 확인필요(ID A 또는 없음)를 돌려도 한 행으로 모으고 게시됨을 지킨다', () => {
  const 계정 = 'pulse-youtube', A = 'AAAAAAAAAAA';
  const 선점 = { 계정, 상태: '게시됨', 게시물ID: A, 주소: 쇼츠(A), 확인: '사람', 재생목록: 목록주소.en, 진행토큰: 'T' };
  const 수동 = { 계정, 상태: '게시됨', 게시물ID: A, 주소: 쇼츠(A), 확인: '사람 따로', 고정댓글상태: '고정됨' };
  const 남 = 행('pulse-x', '111', 'https://x.com/synk_pulse/status/111');
  for (const u of [{ 계정, 상태: '확인필요', 시각: 지금글, 진행토큰: 'T' }, { 계정, 상태: '확인필요', 시각: 지금글, 게시물ID: A, 진행토큰: 'T' }]) {
    const 보고 = {}, doc = 도구.게시결과병합({ 판: [선점, 남, 수동] }, u, 보고);
    const 같은 = doc.판.filter((r) => r.계정 === 계정);
    assert.deepEqual(같은.map((r) => [r.게시물ID, r.상태, r.재생목록, r.고정댓글상태, '진행토큰' in r, r.중복의심]), [[A, '게시됨', 목록주소.en, '고정됨', false, undefined]], JSON.stringify(u));
    assert.deepEqual(doc.판.find((r) => r.계정 === 'pulse-x'), 남);
    assert.deepEqual(보고.주의, []);
  }
});

// r5 GA4
test('r5 GA4: 선점 행이 이미 게시됨 B이고 같은 채널에 따로 게시됨 A가 있을 때 브라우저가 B를 돌려도 A · B 모두 중복의심이다', () => {
  const 계정 = 'pulse-youtube', A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB';
  const 선점B = { 계정, 상태: '게시됨', 게시물ID: B, 주소: 쇼츠(B), 확인: '사람', 진행토큰: 'T' }, 따로A = { 계정, 상태: '게시됨', 게시물ID: A, 주소: 쇼츠(A), 확인: '사람' };
  for (const u of [{ 계정, 상태: '게시됨', 게시물ID: B, 주소: 쇼츠(B), 진행토큰: 'T' }, { 계정, 상태: '확인필요', 진행토큰: 'T' }]) {
    const 보고 = {}, doc = 도구.게시결과병합({ 판: [선점B, 따로A] }, u, 보고);
    assert.deepEqual(doc.판.map((r) => [r.게시물ID, r.상태, r.중복의심, '진행토큰' in r]), [[B, '게시됨', true, false], [A, '게시됨', true, false]], u.상태);
    assert.match(보고.주의.join(' '), /중복의심/);
  }
});

// r5 GA5
test('r5 GA5: 따옴표로 시작하는 폴더 이름(D:\\\'26년 고객)도 로컬 경로로 막고 가리며, 웹 주소는 그대로 둔다', () => {
  const 경로 = "D:\\'26년 고객\\승인.png";
  assert.equal(도구.로컬경로포함(경로), true);
  assert.equal(도구.경로가리기(경로), '[경로생략]');
  assert.throws(() => 도구.인자읽기(['게시', 'EP01', '--승인', 경로]), (e) => /로컬 PC 경로/.test(e.message) && !e.message.includes('고객'));
  for (const 글 of ['C:/"미공개"/a.png', 'x E:\\`비밀`\\b.mp4', '~/\'고객\'/a.png']) {
    assert.equal(도구.로컬경로포함(글), true, 글);
    assert.equal(도구.로컬경로포함(도구.경로가리기(글)), false, 글);
  }
  assert.equal(도구.로컬경로포함('https://synk.im/en/pulse/casting/#character'), false);
  assert.equal(도구.로컬경로포함("open 'D:\\Director's Cut\\미공개 고객\\승인.png'"), true);
  assert.equal(도구.경로가리기("open 'D:\\Director's Cut\\미공개 고객\\승인.png'"), "open '[경로생략]");
  assert.equal(도구.금지어검사(`승인본 ${경로}`).ok, false);
});

/** X 게시 가짜 화면. 회차별(n)은 n번째로 본 프로필 화면의 [id, 본문] 목록이다. 응답들을 주면 p.on으로 CreateTweet 응답을 흉내 낸다. */
function 엑스돌리기(글, 회차별, { 응답들 = null, 타래 = null } = {}) {
  const 트윗 = (id, 본문) => 요소({ querySelector: () => 본문칸([글마디(본문)]), querySelectorAll: () => [링크(`/synk_pulse/status/${id}`, '1m')] });
  let 올린수 = 0, 본횟수 = 0;
  const 듣기들 = [];
  const 화면 = 가짜화면((sel, 기록, 쓴글) => {
    if (sel === 'a[data-testid="AppTabBar_Profile_Link"]') return 링크('/synk_pulse', '프로필');
    const 주소 = 기록.주소.at(-1);
    let 트윗들 = [];
    if (주소.includes('/status/')) 트윗들 = (타래 ? 타래(올린수) : [['100', 글[0]], ...(올린수 > 1 ? [['101', 글[1]]] : [])]).map(([id, 본문]) => 트윗(id, 본문));
    else if (주소 === 'https://x.com/synk_pulse') 트윗들 = 올린수 ? 회차별(본횟수).map(([id, 본문]) => 트윗(id, 본문)) : [트윗('1', 'old')];
    if (sel === 'article[data-testid="tweet"]') {
      if (올린수 && 주소 === 'https://x.com/synk_pulse') 본횟수 += 1;
      return 트윗들;
    }
    if (sel.startsWith('article[data-testid="tweet"] a')) return 트윗들.flatMap((x) => x.querySelectorAll());
    if (sel.includes('tweetTextarea_0')) return 요소({ innerText: 쓴글.값 });
    if (sel.includes('attachments')) return 요소({ querySelector: () => 요소() });
    if (sel === '[role=dialog]') return 요소({ querySelectorAll: (s) => (s.startsWith('input') ? [요소({ parentElement: 요소({ innerText: 'Made with AI' }), matches: () => true, checked: true })] : [요소({ innerText: 'Done' })]) });
    if (sel.includes('tweetButtonInline')) {
      return 요소({
        click() {
          올린수 += 1;
          for (const r of 응답들?.[올린수 - 1] || []) for (const f of 듣기들) f({ url: () => r.url ?? 'https://x.com/i/api/graphql/abc/CreateTweet', json: async () => r.json });
        },
      });
    }
    if (sel.includes('contentDisclosureButton')) return 요소();
    return [];
  });
  if (응답들) { 화면.p.on = (이름, f) => { if (이름 === 'response') 듣기들.push(f); }; 화면.p.off = (이름, f) => { const i = 듣기들.indexOf(f); if (i >= 0) 듣기들.splice(i, 1); }; }
  return 돌려보기('x', '엑스올리기', { 글, 영상: 'v.mp4', 커버: 'c.png' }, 화면).then((v) => ({ ...v, 올린수, 본횟수, 듣기남음: 듣기들.length }));
}
const 트윗응답 = (id, 부모 = null) => ({ json: { data: { create_tweet: { tweet_results: { result: { rest_id: id, legacy: { in_reply_to_status_id_str: 부모 } } } } } } });

// r5 GA6
test('r5 GA6: X 첫 글은 처음 하나가 보여도 한 번 더 보고, [예약 글] 뒤에 [예약 글, 이번 글]이 보이면 고르지 않으며, CreateTweet 응답 ID가 있으면 그것을 쓴다', async () => {
  const 글 = ['First post. Crafted with AI.', 'Second post.'];
  // 1회차(n = 0)에는 예약 글(900)만, 2회차부터 예약 글과 이번 글(100)이 함께 보인다. 1회차에 900을 고르면 안 된다
  const 예약 = await 엑스돌리기(글, (n) => (n === 0 ? [['900', 글[0]]] : [['900', 글[0]], ['100', 글[0]]]));
  assert.deepEqual([예약.오류, 예약.S.게시물ID, 예약.올린수, 예약.본횟수], ['올린 첫 글을 찾지 못함', undefined, 1, 2]);
  // 하나만 계속 보이면 두 번째 확인에서 고른다
  const 하나 = await 엑스돌리기(글, () => [['100', 글[0]]]);
  assert.deepEqual([하나.오류, 하나.S.게시물ID, 하나.S.답글주소, 하나.본횟수], [null, '100', 'https://x.com/synk_pulse/status/101', 2]);
  // 다섯 번째에 처음 보이면 더 확인할 기회가 없으니 고르지 않는다
  const 늦음 = await 엑스돌리기(글, (n) => (n < 4 ? [] : [['100', 글[0]]]));
  assert.deepEqual([늦음.오류, 늦음.S.게시물ID, 늦음.본횟수], ['올린 첫 글을 찾지 못함', undefined, 5]);

  // CreateTweet 응답이 있으면 화면이 모호해도 응답의 ID를 쓰고, 듣기는 제출 뒤 떼어 낸다
  const 응답 = await 엑스돌리기(글, () => [['900', 글[0]], ['100', 글[0]]], { 응답들: [[트윗응답('100')], [트윗응답('101', '100')]] });
  assert.deepEqual([응답.오류, 응답.S.게시물ID, 응답.S.답글주소, 응답.본횟수, 응답.듣기남음], [null, '100', 'https://x.com/synk_pulse/status/101', 0, 0]);
  // 답글 응답의 부모가 앞 글이 아니면 화면으로 넘어가지 않고 멈춘다
  const 엉뚱 = await 엑스돌리기(글, () => [['100', 글[0]]], { 응답들: [[트윗응답('100')], [트윗응답('101', '900')]] });
  assert.deepEqual([엉뚱.오류, 엉뚱.S.게시물ID, 엉뚱.S.답글주소], ['답글을 찾지 못함', '100', undefined]);
  // 응답이 둘이거나 ID를 못 읽으면 고르지 않는다
  for (const 첫응답 of [[트윗응답('100'), 트윗응답('900')], [{ json: { data: {} } }], [트윗응답('100', '5')]]) {
    const v = await 엑스돌리기(글, () => [['100', 글[0]]], { 응답들: [첫응답] });
    assert.deepEqual([v.오류, v.S.게시물ID], ['올린 첫 글을 찾지 못함', undefined], JSON.stringify(첫응답));
  }
  // CreateTweet이 아닌 응답은 듣지 않고 화면으로 찾는다
  const 딴응답 = await 엑스돌리기(글, () => [['100', 글[0]]], { 응답들: [[{ url: 'https://x.com/i/api/graphql/abc/HomeTimeline', json: {} }]] });
  assert.deepEqual([딴응답.오류, 딴응답.S.게시물ID], [null, '100']);
});

/** 인스타그램 스위치 가짜 화면. 스위치들: [키, 켬, { 이름표, 부모글, 부모스위치수 }]. */
async function 인스타돌리기(스위치들) {
  const 캡션 = 'Tiny story. Crafted with AI.';
  let 공유 = false, 누를것 = null;
  const 켬 = Object.fromEntries(스위치들.map(([키, v]) => [키, v])), 단추 = (글) => 요소({ innerText: 글, setAttribute() { 누를것 = 글; } });
  const 만들기 = ([키, , 옵션 = {}]) => {
    const s = { matches: () => true, get checked() { return 켬[키]; }, click() { 켬[키] = !켬[키]; }, getAttribute: (k) => (k === 'aria-label' ? 옵션.이름표 ?? null : null) };
    s.parentElement = { innerText: 옵션.부모글 ?? 키, querySelectorAll: () => Array(옵션.부모스위치수 ?? 1).fill(s) };
    return s;
  };
  const 창 = 요소({ innerText: 'Crop', querySelectorAll: (s) => (s.startsWith('input') ? 스위치들.map(만들기) : ['Original', 'Next', 'Share'].map(단추)) });
  const 화면 = 가짜화면((sel, 기록, 쓴글) => {
    const 새것 = (기록.주소.at(-1) || '').endsWith('/reel/NEW/');
    if (sel === 'a[href*="/reel/"]') return ['OLD', ...(공유 ? ['NEW'] : [])].map((id) => 링크(`https://www.instagram.com/synkpulse/reel/${id}/`, ''));
    if (sel === '[role=dialog]') return 창;
    if (sel.includes('contenteditable')) return 요소({ innerText: 쓴글.값 });
    if (sel.startsWith('article a[href="/synkpulse/"]')) return 새것 ? [요소()] : [];
    if (sel === 'article h1') return 새것 ? [요소({ innerText: 캡션 })] : [];
    return sel.includes('svg') ? 요소() : [];
  });
  Object.defineProperty(화면.document.body, 'innerText', { get: () => `Edit profile ${공유 ? 'has been shared' : ''}` });
  화면.p.click = async () => { if (누를것 === 'Share') 공유 = true; };
  return { ...(await 돌려보기('ig', '인스타올리기', { 영상: 'v.mp4', 캡션 }, 화면)), 켬, 공유 };
}

// r5 GA7
test('r5 GA7: 인스타그램 스위치는 허용 목록에 전체 글이 맞을 때만 Facebook으로 보고, 여러 줄 안내 상자의 꺼진 체크칸은 Facebook으로 보지 않아 공유하지 않는다', async () => {
  const AI = ['AI', true, { 이름표: 'Add AI label' }], 못봄 = 'Facebook 공유 상태를 확인하지 못함(실수 공유 방지)';
  // 이름 없는 꺼진 체크칸이 「Facebook에서 미리보기를 제공합니다 / 댓글 허용」 두 줄 상자 안에 있다. 첫 줄만 읽어 Facebook 행으로 보면 꺼져 있다고 통과해 버린다
  for (const 부모글 of ['Facebook에서 미리보기를 제공합니다\n댓글 허용', 'Facebook에서 미리보기를 제공합니다', 'Facebook\n댓글 허용', 'Facebook으로 공유하면 미리보기가 보입니다', 'Facebook · Friends 미리보기', 'Allow comments on Facebook']) {
    const v = await 인스타돌리기([AI, ['fb', false, { 부모글 }]]);
    assert.deepEqual([v.오류, v.공유], [못봄, false], 부모글);
  }
  // 자기 이름표도 허용 목록으로 본다
  for (const 이름표 of ['Facebook에서 미리보기를 제공합니다', 'Share to Facebook preview', 'Facebook 댓글']) {
    const v = await 인스타돌리기([AI, ['fb', false, { 이름표 }]]);
    assert.deepEqual([v.오류, v.공유], [못봄, false], 이름표);
  }
  // AI 행도 허용 목록이다. 댓글 안내가 둘째 줄에 붙은 상자는 AI 스위치가 아니다
  const AI아님 = await 인스타돌리기([['AI', false, { 부모글: 'Add AI label\nAllow comments' }], ['fb', true, { 이름표: 'Share to Facebook' }]]);
  assert.deepEqual([AI아님.오류, AI아님.공유, AI아님.켬.AI], ['Add AI label을 켜지 못함', false, false]);
  // 실측 「양유호 Facebook · Friends」와 Share to Facebook · Facebook에 공유 · Facebook은 Facebook 행이고 꺼서 공유한다
  for (const 부모글 of ['양유호 Facebook · Friends', 'Share to Facebook', 'Facebook에 공유', 'Facebook']) {
    const v = await 인스타돌리기([['AI', false, { 부모글: 'Add AI label' }], ['fb', true, { 부모글 }]]);
    assert.deepEqual([v.오류, v.공유, v.켬], [null, true, { AI: true, fb: false }], 부모글);
  }
  // AI 레이블 아래 공식 보조 설명 한 줄은 받는다
  const 설명 = await 인스타돌리기([['AI', false, { 부모글: 'Add AI label\nWe require you to label certain realistic content that\'s made with AI.' }], ['fb', true, { 이름표: 'Share to Facebook' }]]);
  assert.deepEqual([설명.오류, 설명.공유], [null, true]);
});

/** Studio 재생목록 가짜 화면. 칸들: [제목, 켬, { id, 속성, 링크, 부모ID, 부모칸수 }]. 같이켜짐은 누를 때 함께 켜지는 칸 번호다. */
async function 재생목록돌리기(대상, 칸들, { 같이켜짐 = null, 같이꺼짐 = null } = {}) {
  const 켬 = 칸들.map(([, v]) => v), 누른 = [];
  let 저장 = false;
  const 영상링크 = { ...링크(`https://www.youtube.com/watch?v=VID&list=${대상}&index=1`, ''), closest: () => null };
  const 화면 = 가짜화면((sel) => {
    if (sel === 'ytd-account-item-renderer') return 요소({ innerText: '@synkpulse' });
    if (sel.includes('ytcp-checkbox-lit')) return 칸들.map(([제목, , 옵션 = {}], i) => {
      const 칸 = { getAttribute: (k) => (k === 'aria-checked' ? String(켬[i]) : null), click() { 누른.push(i); 켬[i] = !켬[i]; if (같이켜짐 !== null) 켬[같이켜짐] = true; if (같이꺼짐 !== null) 켬[같이꺼짐] = false; } };
      const 부모 = 요소({ innerText: 제목, querySelectorAll: () => Array(옵션.부모칸수 ?? 1).fill(1), ...(옵션.부모ID ? { __data: { item: { playlistId: 옵션.부모ID } } } : {}), querySelector: (s) => (s.startsWith('a[href') && 옵션.링크 ? 링크(옵션.링크, 제목) : null) });
      return 요소({ parentElement: 부모, getAttribute: (k) => (k === 'data-playlist-id' ? 옵션.속성 ?? null : null), querySelector: (s) => (s === '[role=checkbox]' ? 칸 : null), ...(옵션.id ? { playlistId: 옵션.id } : {}) });
    });
    if (sel === 'ytcp-playlist-dialog') return 요소({ querySelectorAll: () => [요소({ innerText: 'Done' })] });
    if (sel === 'ytd-playlist-header-renderer') return [요소({ querySelectorAll: () => [요소({ innerText: 'Season 1' })] })];
    if (sel === 'a[href]') return 저장 ? [영상링크] : [];
    if (sel === '#save') return 요소({ hasAttribute: () => true, click() { 저장 = true; } });
    return sel.includes('ytcp-video-metadata-playlists') ? 요소() : [];
  });
  const v = await 돌려보기('재생목록', '재생목록넣기', { 채널: 'yt-en', 핸들: '@synkpulse', 게시물ID: 'VID', 제목: 'Season 1', playlistId: 대상 }, 화면);
  return { ...v, 누른, 저장, 저장누름: 화면.기록.누름.includes('#save') };
}

// r5 GA8
test('r5 GA8: Studio 재생목록은 ID 없는 동명 칸 B를 위 상자의 다른 목록 A 링크로 읽지 않고, 누르기와 저장 전에 멈춘다', async () => {
  const 대상 = 'PLsynkSeason1AAAA', 못찾음 = `Studio 재생목록 다이얼로그에서 대상 playlistId(${대상})를 확인하지 못함`;
  for (const 옵션 of [{ 링크: `/playlist?list=${대상}` }, { 링크: `https://www.youtube.com/watch?v=x&list=${대상}`, 부모칸수: 2 }, { 링크: `/playlist?list=${대상}`, 부모칸수: 1 }]) {
    const v = await 재생목록돌리기(대상, [['Season 1', false, 옵션]]);
    assert.deepEqual([v.오류, v.누른, v.저장, v.저장누름], [못찾음, [], false, false], JSON.stringify(옵션));
  }
  // 다른 칸까지 품은 상자의 Polymer 자료도 이 칸의 ID가 아니다
  const 상자 = await 재생목록돌리기(대상, [['Season 1', false, { 부모ID: 대상, 부모칸수: 3 }]]);
  assert.deepEqual([상자.오류, 상자.누른, 상자.저장], [못찾음, [], false]);
  const 스크립트 = 도구.ego스크립트생성('재생목록', { 채널: 'yt-en', 게시물ID: 'A', 제목: 'S', playlistId: 'PL1' });
  assert.ok(!스크립트.includes(`querySelector('a[href*="list="]')`), '재생목록 칸의 ID를 링크에서 읽지 않는다');
  assert.ok(!스크립트.includes('제목:${'), '제목으로 ID를 대신하지 않는다');
});

// r5 GA9
test('r5 GA9: Studio 재생목록은 켜진 칸의 playlistId를 모두 확인해야 누르고, 누른 뒤 ID 없는 칸이 켜지거나 바뀌면 #save 전에 멈춘다', async () => {
  const 대상 = 'PLsynkSeason1AAAA', ID모름 = 'Studio 재생목록 항목의 playlistId를 모두 확인하지 못함';
  // ID를 못 읽은 동명 칸 B가 이미 켜져 있다. 제목으로 대신하지 않고 누르기 전에 멈춘다
  const 앞모름 = await 재생목록돌리기(대상, [['Season 1', false, { id: 대상 }], ['Season 1', true]]);
  assert.deepEqual([앞모름.오류, 앞모름.누른, 앞모름.저장, 앞모름.저장누름], [ID모름, [], false, false]);
  const 딴제목 = await 재생목록돌리기(대상, [['Season 1', false, { id: 대상 }], ['Other', true]]);
  assert.deepEqual([딴제목.오류, 딴제목.누른, 딴제목.저장], [ID모름, [], false]);
  // 누른 뒤 ID 없는 C가 켜지고 B가 꺼졌다(B → C). 켜진 칸 ID를 모두 확인할 수 없으니 저장하지 않는다
  const 바뀜 = await 재생목록돌리기(대상, [['Season 1', false, { id: 대상 }], ['B', true, { id: 'PL_OTHER_BBBB' }], ['C', false]], { 같이켜짐: 2, 같이꺼짐: 1 });
  assert.deepEqual([바뀜.오류, 바뀜.누른, 바뀜.저장, 바뀜.저장누름], [ID모름, [0], false, false]);
  // 켜진 칸이 모두 ID로 확인되고 정확히 대상 하나만 늘면 저장한다
  const 됨 = await 재생목록돌리기(대상, [['Season 1', false, { id: 대상 }], ['B', true, { id: 'PL_OTHER_BBBB' }], ['C', false]]);
  assert.deepEqual([됨.오류, 됨.누른, 됨.저장], [null, [0], true]);
  // ID가 확인된 B가 꺼지고 대상이 켜진 경우도 집합이 다르니 저장하지 않는다
  const 빠짐 = await 재생목록돌리기(대상, [['Season 1', false, { id: 대상 }], ['B', true, { id: 'PL_OTHER_BBBB' }]], { 같이꺼짐: 1 });
  assert.deepEqual([빠짐.오류, 빠짐.누른, 빠짐.저장], ['재생목록 체크가 이 목록 하나만 늘지 않아 저장하지 않음', [0], false]);
});

// ───────── r6 (2026-12-10 실기에서 나온 유튜브 결함 3건) ─────────
/** 속성을 실제로 들고 있는 요소. 표시를 달고 떼는 것을 본다. */
const 속성요소 = (속성 = {}, 더 = {}) => {
  return 요소({ 속성, getAttribute: (k) => 속성[k] ?? null, setAttribute: (k, v) => { 속성[k] = v; }, removeAttribute: (k) => { delete 속성[k]; }, ...더 });
};
const 전환단추 = '[data-synk5-sw="1"]';

test('r6: 유튜브 전환은 핸들이 정확히 같은 항목만 표시해 실제로 누르고, 전환 화면을 못 벗어나면 멈춘다', async () => {
  const 돌리기 = async (핸들들, { 전환막음 = false, 안쪽 = true } = {}) => {
    let 합성 = 0;
    const 칸들 = 핸들들.map(() => 속성요소({ 'data-synk5-sw': '1' }, { click() { 합성 += 1; } })); // 앞 실행의 표시가 모두 남아 있다
    const 항목들 = 핸들들.map((h, i) => (안쪽 ? 요소({ innerText: `SYNK\n${h}\n구독자 1명`, click() { 합성 += 1; }, querySelector: (s) => (s === 'tp-yt-paper-icon-item' ? 칸들[i] : null) }) : Object.assign(칸들[i], { innerText: h })));
    const 화면 = 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 항목들 : sel === '[data-synk5-sw]' ? 칸들.filter((e) => e.속성['data-synk5-sw']) : []));
    화면.기록.전환막음 = 전환막음;
    let 오류 = null;
    try { await 브라우저함수('고정댓글', { 채널: 'yt-en' }, '유튜브전환', 화면.document, 화면.location)(화면.p, '@synkpulse'); } catch (e) { 오류 = e.message; }
    return { 오류, 합성, 표시: 칸들.map((e) => e.속성['data-synk5-sw'] ?? null), 누름: 화면.기록.누름, 주소: 화면.기록.주소 };
  };
  const 전환주소 = 'https://www.youtube.com/channel_switcher?next=%2Faccount';
  for (const 안쪽 of [true, false]) {
    const v = await 돌리기(['@synkpulse2', '@synkpulse', '@synkoriginals'], { 안쪽 });
    assert.deepEqual(v, { 오류: null, 합성: 0, 표시: [null, '1', null], 누름: [전환단추], 주소: [전환주소] });
  }
  const 막힘 = await 돌리기(['@synkpulse'], { 전환막음: true });
  assert.match(막힘.오류, /채널 전환 뒤 계정 화면 도착 @synkpulse/);
  assert.deepEqual(막힘.누름, [전환단추]);
  const 없음 = await 돌리기(['@synkpulse2']);
  assert.match(없음.오류, /채널 전환 @synkpulse/);
  assert.deepEqual(없음.누름, []);
});

test('r6: 채널ID를 주면 Studio 루트로 세션을 맞춘 뒤에만 나아가고, 권한 오류나 다른 채널이면 멈춘다', async () => {
  const 루트 = 'https://studio.youtube.com/', 채널ID = 도구.채널표['yt-kr'].채널ID, 핸들 = 도구.채널표['yt-kr'].핸들;
  const 돌리기 = async (종류, 이름, 열린채널, 글 = '채널 대시보드', { 내비 = '자기', 오류화면 = false, 주소 = null } = {}) => {
    const 화면 = 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 요소({ innerText: 핸들 }) : []));
    화면.document.body.innerText = 글;
    Object.assign(화면.기록, { 내비, 오류화면 });
    화면.기록.옮김[루트] = 주소 ? 주소 : 열린채널 ? `${루트}channel/${열린채널}` : 루트;
    const v = await 돌려보기(종류, 이름, { 채널: 'yt-kr', 핸들, 채널ID, 게시물ID: 'VID', 제목: 'S', playlistId: 'PL1' }, 화면);
    return { ...v, 뒤주소: 화면.기록.주소.slice(1) };
  };
  const 일들 = [['yt-kr', '유튜브올리기', `${루트}channel/${채널ID}/videos/upload?d=ud`], ['재생목록', '재생목록넣기', 'https://www.youtube.com/playlist?list=PL1']];
  for (const [종류, 이름, 다음] of 일들) {
    assert.deepEqual((await 돌리기(종류, 이름, 채널ID)).뒤주소.slice(0, 2), [루트, 다음], 이름);
    // 권한 오류 · 빈 로딩 화면에는 이 채널의 탐색 서랍 링크가 그려지지 않는다. 문구가 무엇이든(또는 비었든) 서랍으로 가린다
    for (const [열린, 글, 더] of [['UC_OTHER', undefined], [null, undefined],
      [채널ID, '이 페이지를 볼 권한이 없습니다', { 내비: null }], [채널ID, 'You have No Permission to view this page', { 내비: null }], [채널ID, '', { 내비: null }],
      [채널ID, "Oops, you don't have permission to view this page", { 내비: null }], [채널ID, 'Zugriff verweigert', { 내비: null }],
      [채널ID, '채널 대시보드', { 내비: 'UC_OTHER' }], [채널ID, '채널 대시보드', { 오류화면: true }],
      [`${채널ID}X`, undefined], [null, undefined, { 주소: `https://accounts.google.com/v3/signin?continue=${루트}channel/${채널ID}` }]]) {
      const v = await 돌리기(종류, 이름, 열린, 글, 더);
      assert.deepEqual([v.오류, v.뒤주소, v.S], [`YouTube Studio 채널 전환을 확인하지 못함: ${핸들}`, [루트], { 누름: false }], `${이름} ${열린} ${글}`);
    }
  }
});

/**
 * 2026-12-10 실측 쇼츠 화면. 댓글 패널은 릴스 밖 전역 하나이고, 닫기는 패널 안 #visibility-button button,
 * 열기는 reel-action-bar-view-model의 댓글 단추다. 화면은 1280 × 720, 패널은 화면 오른쪽(위 60 ~ 아래 700)이다.
 * 패널 안에는 남의 스레드 하나, 내 스레드(있으면), 최상위 연속 항목(남은 쪽이 있으면)이 있다. 꼬리는 scrollIntoView({ block: 'end' })를 받아야 패널 안에 들어온다.
 * 옵션: 열림(들어올 때 패널이 이전 영상 내용으로 이미 펼쳐짐) · 못닫음 · 같이열림(단추를 누르면 다른 패널도 펼쳐짐) · 추가열린(이미 펼쳐진 다른 패널 수)
 * · 연속(최상위 연속 항목이 남은 쪽 수, Infinity면 끝없음) · 막힘(꼬리를 내려도 화면 밖에 남음) · 패널밖꼬리(꼬리가 화면 안이나 패널 아래로 삐져나옴)
 * · 스피너 · 답글더보기 · 옛댓글(같은 작성자 · 본문인데 퍼머링크가 v=OLD_ID인 스레드) · 스크롤뒤(내 스레드는 연속 항목을 다 내린 뒤에 나타남).
 */
async function 쇼츠댓글돌리기({ 옮김 = '/shorts/VID', 열림 = false, 못닫음 = false, 단추 = true, 열리나 = true, 처음 = false, 고정 = false, 제출모달 = false, 고정모달 = null, 인자 = {}, 쓰다옮김 = null, 스크롤뒤 = false, Esc닫힘 = false, 남은단추 = null, 둘단추 = false, 연속 = 1, 막힘 = false, 패널밖꼬리 = false, 스피너 = false, 채널 = 'yt-en', 스튜디오 = true, 고침, 활성핸들, 같이열림 = false, 추가열린 = 0, 답글더보기 = false, 옛댓글 = false, 큰꼬리 = false } = {}) {
  const 내용 = 'Meet them all', 핸들 = 도구.채널표[채널].핸들;
  const 상태 = { 열림, 내용: 열림 ? '옛' : '지금', 있음: 처음, 고정, 창: false, 메뉴: false, 확인: false, 제출: 0, 연횟수: 0, 닫음: 0, 밖읽음: 0, 연속, 끝으로: 0, 딴단추: 0, 토큰들: [] };
  const 펼침 = 선.패널펼침, 숨김 = 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN';
  const 안 = { left: 800, right: 1200, top: 60, bottom: 700, width: 400, height: 640 }, 밖 = { ...안, top: 780, bottom: 1420 };
  const 꼬리안 = { left: 800, right: 1200, top: 600, bottom: 690, width: 400, height: 90 }, 꼬리아래 = { ...꼬리안, top: 1960, bottom: 2600, height: 640 };
  const 꼬리삐짐 = { ...꼬리안, top: 625, bottom: 715 }; // 화면(720 + 8) 안이지만 패널 바닥(700 + 8) 아래
  const 꼬리큼 = { ...꼬리안, top: -5, bottom: 695, height: 700 }; // 패널(640)보다 키가 큰 마지막 스레드가 패널 바닥에 닿음
  /** 꼬리가 될 수 있는 요소. block: 'end'로 내려야 보이는 자리에 온다(막힘이면 그대로 화면 밖). */
  const 꼬리요소 = (더 = {}) => {
    const 나 = { 내려옴: false };
    return {
      scrollIntoView: (o) => { if (o?.block === 'end') { 상태.끝으로 += 1; if (!막힘) 나.내려옴 = true; } },
      getBoundingClientRect: () => (!나.내려옴 ? 꼬리아래 : 패널밖꼬리 ? 꼬리삐짐 : 큰꼬리 ? 꼬리큼 : 꼬리안), ...더,
    };
  };
  const 메뉴단추 = 요소({ click() { 상태.메뉴 = true; } });
  const 스레드 = 댓글스레드({ 마디들: [글마디(내용)], 핸들, 영상: 'VID', 고정: () => 상태.고정, 메뉴: 메뉴단추, 더: 꼬리요소() });
  const 남의스레드 = 댓글스레드({ 마디들: [글마디('So cute')], 핸들: '@viewer', 영상: 'VID', 고정: () => false, 더: 꼬리요소() });
  // 이전 영상의 댓글. 같은 작성자 · 같은 글이 이미 고정돼 있어, 퍼머링크를 보지 않으면 고정됨으로 적힌다
  const 옛스레드 = 댓글스레드({ 마디들: [글마디(내용)], 핸들, 영상: 'OLD_ID', 메뉴: 요소({ click() { 상태.옛메뉴 = true; } }), 더: 꼬리요소() });
  const 연속칸 = 요소(꼬리요소({ scrollIntoView: (o) => { if (o?.block === 'end') { 상태.끝으로 += 1; if (!막힘 && 상태.연속 > 0) 상태.연속 -= 1; } } }));
  const 답글줄 = 요소({ closest: (s) => (s === 선.답글 ? 요소() : null) }); // 개별 댓글 아래 「답글 더 보기」
  const 머리 = 요소();
  const 스레드들 = () => {
    if (상태.내용 === '옛') return [옛스레드];
    return [남의스레드, ...(옛댓글 ? [옛스레드] : []), ...(상태.있음 && (!스크롤뒤 || 상태.연속 === 0) ? [스레드] : [])];
  };
  /** 속성을 실제로 들고, visibility는 열림 함수로 정해지는 패널. 닫기 단추를 누르면(못닫음이 아니면) 닫힌다. */
  const 패널만들기 = (열림값, 닫기, 더 = {}) => {
    const 속성 = {};
    const 닫기단추 = 속성요소({}, { 누르면: () => { 상태.닫음 += 1; if (!못닫음) 닫기(); } });
    return 요소({
      속성, 닫기단추, setAttribute: (k, v) => { 속성[k] = v; }, removeAttribute: (k) => { delete 속성[k]; },
      getAttribute: (k) => (k === 'visibility' ? (열림값() ? 펼침 : 숨김) : 속성[k] ?? null),
      getClientRects: () => (열림값() ? [1] : []), getBoundingClientRect: () => 안,
      querySelector: (s) => (s === 선.패널닫기 ? 닫기단추 : null), querySelectorAll: () => [], ...더,
    });
  };
  const 패널 = 패널만들기(() => 상태.열림, () => { 상태.열림 = false; }, {
    querySelector: (s) => (s === 선.패널닫기 ? 패널.닫기단추 : s === 선.초기화표식 ? 머리 : null),
    querySelectorAll: (s) => (s === 선.연속항목 ? [...(상태.연속 > 0 ? [연속칸] : []), ...(답글더보기 ? [답글줄] : [])]
      : s === 선.스레드 ? 스레드들() : s === 선.초기화표식 ? [머리] : s === 선.스피너 ? (스피너 ? [요소()] : []) : []),
  });
  const 딴패널상태 = { 같이: false, 추가: Array.from({ length: 추가열린 }, () => true) };
  const 같이패널 = 패널만들기(() => 딴패널상태.같이, () => { 딴패널상태.같이 = false; });
  const 추가패널들 = 딴패널상태.추가.map((_, i) => 패널만들기(() => 딴패널상태.추가[i], () => { 딴패널상태.추가[i] = false; }));
  const 숨은패널 = 패널만들기(() => false, () => {});
  const 패널들 = [숨은패널, ...추가패널들, 같이패널, 패널];
  // 열기 단추: 비활성 릴스 안이나 화면 밖의 단추는 다른 영상의 것이다
  const 비활성릴스 = (활성) => (s) => (s === 선.비활성릴스 && !활성 ? 요소() : null);
  const 단추자리 = ({ 활성 = true, 화면밖 = false } = {}) => ({ getBoundingClientRect: () => (화면밖 ? 밖 : 안), closest: 비활성릴스(활성) });
  const 댓글단추 = 속성요소({}, 단추자리()), 둘째단추 = 속성요소({}, 단추자리()), 딴단추 = 남은단추 ? [속성요소({}, 단추자리(남은단추))] : [], 숨은단추 = 속성요소({}, { getClientRects: () => [] });
  const 열기단추들 = () => [...딴단추, 숨은단추, ...(단추 ? [댓글단추] : []), ...(둘단추 ? [둘째단추] : [])];
  const 토큰패널 = (토큰) => 패널들.filter((e) => e.속성['data-synk5-panel'] === 토큰);
  const 화면 = 가짜화면((sel, 기록, 쓴글) => {
    if (sel === 'ytd-account-item-renderer') return 요소({ innerText: 핸들 });
    if (sel === 선.쇼츠패널) return 패널들;
    if (sel === 선.쇼츠열기) return 열기단추들();
    if (sel === '[data-synk5-open]') return 열기단추들().filter((e) => e.속성['data-synk5-open']);
    if (sel === '[data-synk5-close]') return 패널들.map((e) => e.닫기단추).filter((e) => e.속성['data-synk5-close'] !== undefined);
    if (sel === '[data-synk5-panel]') return 패널들.filter((e) => e.속성['data-synk5-panel']);
    const 토큰칸 = /^\[data-synk5-panel="([^"]+)"\](?: (.+))?$/.exec(sel);
    if (토큰칸) {
      const [, 토큰, 안쪽] = 토큰칸;
      if (!토큰패널(토큰).length) return [];
      if (!안쪽) return 토큰패널(토큰);
      if (안쪽 === '#simplebox-placeholder') return 요소();
      if (안쪽 === '#contenteditable-root') { if (쓰다옮김) 기록.옮김['https://www.youtube.com/watch?v=VID'] = 쓰다옮김; return 요소({ innerText: 쓴글.값 }); }
      if (안쪽 === '#submit-button button') return 요소({ click() { 상태.제출 += 1; 상태.있음 = true; 상태.창 = 제출모달; } });
      return [];
    }
    if (sel === 선.스레드 || sel.startsWith(선.일반댓글)) { 상태.밖읽음 += 1; return [스레드]; }
    const 표시된 = [스레드, 남의스레드, 옛스레드].filter((e) => e.속성['data-synk5m'] === '1');
    if (sel === '[data-synk5m]') return 표시된;
    if (sel === '[data-synk5m] #action-menu button') return 표시된.map((e) => e.querySelector('#action-menu button')).filter(Boolean); // 표시가 달린 스레드의 메뉴만
    if (sel === 'ytd-menu-popup-renderer') return 상태.메뉴 ? 요소({ querySelectorAll: () => [요소({ innerText: '고정' })] }) : [];
    if (sel.includes('ytcp-dialog')) return 상태.창 ? 요소({ innerText: '고급 기능 이용하기' }) : [];
    if (sel === 'yt-confirm-dialog-renderer, tp-yt-paper-dialog') return 상태.확인 ? 요소({ querySelectorAll: () => [요소({ innerText: '고정' })] }) : [];
    return [];
  });
  화면.document.body.innerText = '채널 대시보드';
  화면.window = { scrollBy() { throw new Error('창을 직접 내림'); }, scrollY: 0, innerWidth: 1280, innerHeight: 720 };
  화면.고침 = 고침;
  화면.기록.옮김['https://studio.youtube.com/'] = `https://studio.youtube.com/channel/${도구.채널표[스튜디오 ? 채널 : 'yt-en'].채널ID}`;
  화면.기록.옮김['https://www.youtube.com/watch?v=VID'] = `https://www.youtube.com${옮김}`;
  화면.기록.활성핸들 = 활성핸들 === undefined ? 핸들 : 활성핸들 === null ? undefined : 활성핸들; // null이면 계정 단추가 없는 화면
  const 누르기 = 화면.p.click, 키 = 화면.p.keyboard.press;
  화면.p.click = async (sel, 더) => {
    await 누르기(sel, 더);
    const 닫기 = /^\[data-synk5-close="(\d+)"\]$/.exec(sel);
    if (닫기) { 패널들.map((e) => e.닫기단추).find((b) => b.속성['data-synk5-close'] === 닫기[1])?.누르면(); return; }
    if (sel === '[data-synk5-open="1"]') {
      const b = 열기단추들().find((e) => e.속성['data-synk5-open'] === '1');
      if (딴단추.includes(b)) 상태.딴단추 += 1;
      else if (b) { 상태.연횟수 += 1; 상태.열림 = 열리나; 상태.내용 = '지금'; if (같이열림) 딴패널상태.같이 = true; }
      return;
    }
    if (sel !== '[data-synk5="t"]') return;
    if (상태.메뉴) { 상태.메뉴 = false; if (고정모달 === '메뉴') 상태.창 = true; else 상태.확인 = true; } // 메뉴의 고정
    else if (상태.확인) { 상태.확인 = false; if (고정모달 === '확인') 상태.창 = true; else 상태.고정 = true; } // 확인 창의 고정
  };
  화면.p.keyboard.press = async (k) => { await 키(k); if (k === 'Escape') { 상태.창 = false; if (Esc닫힘) 상태.열림 = false; } };
  const 원래평가 = 화면.p.evaluate;
  화면.p.evaluate = async (fn, arg) => { const v = await 원래평가(fn, arg); const t = 패널.속성['data-synk5-panel']; if (t && !상태.토큰들.includes(t)) 상태.토큰들.push(t); return v; };
  const v = await 돌려보기('고정댓글', '댓글고정하기', { 채널, 게시물ID: 'VID', 내용, 핸들, 채널ID: 도구.채널표[채널].채널ID, ...인자 }, 화면);
  return { ...v, ...상태, 옛표시: 옛스레드.속성['data-synk5m'] ?? null, 누른것: 화면.기록.누름, 주소: 화면.기록.주소, 계정메뉴: 화면.기록.계정메뉴 };
}

test('r6: 쇼츠로 옮겨지면 댓글 서랍을 열고 그 패널 안에서만 읽고 쓰고 고정한다', async () => {
  const 새로 = await 쇼츠댓글돌리기();
  assert.deepEqual([새로.오류, 새로.S, 새로.제출, 새로.연횟수, 새로.밖읽음], [null, { 누름: true, 댓글있음: true, 고정댓글상태: '고정됨' }, 1, 1, 0]);
  // 이미 열린 패널은 재사용하지 않고 닫은 뒤 다시 연다. 있던 댓글은 패널 안 꼬리를 내려 찾고 새로 쓰지 않는다
  const 있던 = await 쇼츠댓글돌리기({ 열림: true, 처음: true, 스크롤뒤: true, 인자: { 이미씀: true } });
  assert.deepEqual([있던.오류, 있던.S.고정댓글상태, 있던.제출, 있던.닫음, 있던.연횟수, 있던.연속, 있던.밖읽음], [null, '고정됨', 0, 1, 1, 0, 0]);
  // 숨은 릴스에만 같은 댓글이 있으면 찾은 것이 아니고, 두 번 쓰지 않는 가드도 그대로다
  for (const 인자 of [{ 이미씀: true }, { 불확실재확인: true }]) {
    const v = await 쇼츠댓글돌리기({ 인자 });
    assert.match(v.오류, /두 번 쓰지 않으려고 멈춤/);
    assert.deepEqual([v.제출, v.S], [0, { 누름: false }]);
  }
});

test('r6: 다른 영상으로 옮겨졌거나 댓글 패널을 못 열면 아무것도 쓰지 않고 멈춘다', async () => {
  for (const 옮김 of ['/shorts/OTHER', '/shorts/VID2', '/watch?v=OTHER', '/']) {
    const v = await 쇼츠댓글돌리기({ 옮김 });
    assert.deepEqual([v.오류, v.제출, v.S, v.누른것], ['댓글을 달 영상이 아닌 화면이 열림: VID', 0, { 누름: false }, [전환단추]], 옮김);
  }
  const 안열림 = await 쇼츠댓글돌리기({ 열리나: false });
  assert.deepEqual([안열림.오류, 안열림.연횟수, 안열림.제출, 안열림.S], ['쇼츠 댓글 패널을 열지 못함', 1, 0, { 누름: false }]);
  const 단추없음 = await 쇼츠댓글돌리기({ 단추: false });
  assert.match(단추없음.오류, /쇼츠 댓글 단추/);
  assert.deepEqual(단추없음.누른것, [전환단추]);
  // 쓰는 사이 다음 쇼츠로 넘어가면 올리기 전에 멈춘다
  const 넘어감 = await 쇼츠댓글돌리기({ 쓰다옮김: 'https://www.youtube.com/shorts/OTHER' });
  assert.deepEqual([넘어감.오류, 넘어감.제출, 넘어감.S], ['댓글을 달 영상이 아닌 화면이 열림: VID', 0, { 누름: false }]);
});

test('r6: 고정하다 고급 기능 창이 뜨면 닫고 인증대기로 끝내며, 창을 닫다 서랍까지 닫혀도 다시 열어 댓글을 확인한다', async () => {
  for (const 고정모달 of ['메뉴', '확인']) {
    const v = await 쇼츠댓글돌리기({ 처음: true, 고정모달 });
    assert.deepEqual([v.오류, v.S, v.창, v.누른것.filter((x) => x === 'Escape').length], [null, { 누름: false, 댓글있음: true, 고정댓글상태: '고급기능인증대기' }, false, 1], 고정모달);
  }
  const 제출창 = await 쇼츠댓글돌리기({ 제출모달: true, Esc닫힘: true });
  // 계정 메뉴를 닫는 Escape에도 서랍이 닫히므로, 쓰기 전과 창을 닫은 뒤에 한 번씩 다시 연다
  assert.deepEqual([제출창.오류, 제출창.S, 제출창.제출, 제출창.연횟수, 제출창.계정메뉴], [null, { 누름: true, 댓글있음: true, 고정댓글상태: '고급기능인증대기' }, 1, 3, 1]);
});

test('r6: ego 결과 표식이 없으면 불확실을 지키고, 출력은 옮기지 않고 정해진 까닭 하나만 붙인다', () => {
  const 읽기 = 도구.ego결과읽기, 못읽음 = 'ego 결과를 읽지 못함';
  assert.deepEqual(읽기({ stdout: '잡담\n@@ORIG5@@{"ok":true,"누름":true}\n', stderr: '' }), { ok: true, 누름: true });
  assert.deepEqual(읽기({ stdout: '', stderr: 'file:///C:/Users/kim/ego.mjs:3\r\nError: profile locked\r\n    at C:\\Users\\kim\\고객 이름\\run.js:1:2\n    at /home/kim/secret/run.js:3:4' }),
    { ok: false, 오류: `${못읽음}(프로필 잠김)`, 불확실: true });
  // 색 코드와 경로가 섞인 알 수 없는 글은 아무 글자도 옮기지 않는다
  assert.deepEqual(읽기({ stdout: '\u001b[31mC:\\Users\\kim\\a.js\u001b[0m\nboom', stderr: null }), { ok: false, 오류: 못읽음, 불확실: true });
  // 진단할 글이 없거나, 결과 줄이 깨졌거나, 시간 초과거나, 실행 파일이 없으면 정해진 글이다
  assert.deepEqual(읽기({ stdout: ' \n', stderr: '' }), { ok: false, 오류: 못읽음, 불확실: true });
  assert.deepEqual(읽기({ stdout: '@@ORIG5@@{깨짐', stderr: '' }), { ok: false, 오류: 못읽음, 불확실: true });
  assert.deepEqual(읽기({ error: { code: 'ETIMEDOUT' }, stdout: '도는 중', stderr: '' }), { ok: false, 오류: 'ego 시간 초과', 불확실: true });
  assert.deepEqual(읽기({ error: { code: 'ENOENT' } }), { ok: false, 오류: 'ego-browser를 찾지 못함', 불확실: false });
});

// ───────── r7 (2026-12-10 교차 검수 A1 ~ A3, GA1 ~ GA6) ─────────
test('r7 A1: 전환을 누른 뒤 로그인 화면이나 다른 화면으로 튕기면 전환으로 보지 않고 멈춘다', async () => {
  const 돌리기 = async (전환뒤) => {
    const 화면 = 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 요소({ innerText: '@synkpulse' }) : []));
    화면.기록.전환뒤 = 전환뒤;
    let 오류 = null;
    try { await 브라우저함수('고정댓글', { 채널: 'yt-en' }, '유튜브전환', 화면.document, 화면.location)(화면.p, '@synkpulse'); } catch (e) { 오류 = e.message; }
    return { 오류, 주소: 화면.기록.주소 };
  };
  for (const 전환뒤 of ['https://accounts.google.com/v3/signin/identifier?continue=https://www.youtube.com/account', 'https://accounts.google.com/account', 'https://www.youtube.com/signin?next=%2Faccount', 'https://www.youtube.com/', 'https://www.youtube.com/account_advanced']) {
    const v = await 돌리기(전환뒤);
    assert.match(v.오류 || '', /채널 전환 뒤 계정 화면 도착 @synkpulse/, 전환뒤);
    assert.equal(v.주소.length, 1, 전환뒤);
  }
  for (const 전환뒤 of ['https://www.youtube.com/account', 'https://www.youtube.com/account/']) assert.equal((await 돌리기(전환뒤)).오류, null, 전환뒤);
});

test('r7 GA1: 고정댓글도 Studio 채널 ID까지 확인하고, 전환이 안 풀렸으면 영상을 열지도 댓글을 쓰지도 않으며, 원복도 채널 ID로 확인한다', async () => {
  const 막힘 = await 쇼츠댓글돌리기({ 채널: 'yt-kr', 스튜디오: false });
  assert.deepEqual([막힘.오류, 막힘.제출, 막힘.S, 막힘.주소.slice(1)], ['YouTube Studio 채널 전환을 확인하지 못함: @synkoriginals', 0, { 누름: false }, ['https://studio.youtube.com/']]);
  const 됨 = await 쇼츠댓글돌리기({ 채널: 'yt-kr' });
  assert.deepEqual([됨.오류, 됨.S.고정댓글상태, 됨.제출], [null, '고정됨', 1]);

  const 인자읽기 = (종류, 채널) => JSON.parse(/\nawait 에고시작\((\{.*\}), [^,]+, \(v\) =>/.exec(도구.ego스크립트생성(종류, { 채널 }))[1]);
  const { 핸들, 채널ID } = 도구.채널표['yt-en'], kr = 인자읽기('고정댓글', 'yt-kr'), ig = 인자읽기('ig');
  assert.deepEqual([kr.채널ID, kr.원복, kr.원복채널ID, ig.원복, ig.원복채널ID], [도구.채널표['yt-kr'].채널ID, 핸들, 채널ID, null, null]);
  // 일이 끝난 뒤 되돌리기가 실제로 채널 ID를 넘겨 확인한다
  for (const [열린, 실패] of [[채널ID, undefined], [도구.채널표['yt-kr'].채널ID, true]]) {
    const 화면 = 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 요소({ innerText: 핸들 }) : []));
    화면.document.body.innerText = '채널 대시보드';
    화면.기록.옮김['https://studio.youtube.com/'] = `https://studio.youtube.com/channel/${열린}`;
    const s = 도구.ego스크립트생성('고정댓글', { 채널: 'yt-kr' });
    const 시작 = new Function('document', 'location', 'window', 'taskSpace', `${s.slice(0, s.indexOf('\nawait 에고시작('))}\nreturn 에고시작;`)(화면.document, 화면.location, 화면.window, async () => ({ page: () => 화면.p, finish: async () => {} }));
    let 답 = null;
    await 시작(kr, async () => {}, (v) => { 답 = v; });
    assert.deepEqual([답.ok, 답.원복실패, 화면.기록.주소.at(-1)], [true, 실패, 'https://studio.youtube.com/']);
  }
});

test('r7 A3 · GA2: 비활성 릴스 · 화면 밖 · 숨은 단추는 누르지 않고, 화면 안 단추가 둘이면 고르지 않으며, 숨은 패널은 닫을 대상이 아니다', async () => {
  for (const 남은단추 of [{ 활성: false }, { 화면밖: true }]) {
    const v = await 쇼츠댓글돌리기({ 남은단추 });
    assert.deepEqual([v.오류, v.딴단추, v.연횟수, v.닫음, v.S.고정댓글상태], [null, 0, 1, 0, '고정됨'], JSON.stringify(남은단추));
  }
  const 둘 = await 쇼츠댓글돌리기({ 둘단추: true });
  assert.deepEqual([둘.오류, 둘.연횟수, 둘.제출, 둘.누른것.filter((x) => x.startsWith('[data-synk5-open'))], ['화면 안의 쇼츠 댓글 단추가 둘 이상이라 누를 단추를 확정하지 못함', 0, 0, []]);
  // 서랍이 끝내 안 열리면 다른 패널로 대신하지 않는다
  const 안열림 = await 쇼츠댓글돌리기({ 열림: true, 열리나: false });
  assert.deepEqual([안열림.오류, 안열림.닫음, 안열림.S], ['쇼츠 댓글 패널을 열지 못함', 1, { 누름: false }]);
});

test('r7 GA3: 목록 끝을 확인하지 못하면 새 댓글을 쓰지 않고 멈추고, 끝까지 봤을 때만 쓴다', async () => {
  for (const 옵션 of [{ 연속: Infinity }, { 막힘: true }, { 스피너: true }, { 패널밖꼬리: true }]) {
    const v = await 쇼츠댓글돌리기(옵션);
    assert.deepEqual([v.오류, v.제출, v.S], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', 0, { 누름: false }], JSON.stringify(옵션));
  }
  const 끝 = await 쇼츠댓글돌리기({ 연속: 3 });
  assert.deepEqual([끝.오류, 끝.제출, 끝.연속], [null, 1, 0]); // 최상위 연속 항목 셋을 꼬리 내리기로 모두 불러온 뒤에 쓴다
  assert.ok(끝.끝으로 >= 5, String(끝.끝으로));
});

/** 일반 영상 화면. ytd-comments는 가짜화면 기본 칸을 쓰고, 스레드 · 연속 항목 · 초기화 표식 · 꼬리 자리를 옵션으로 바꾼다. */
async function 일반댓글돌리기({ 칸 = true, 초기화 = true, 연속 = 0, 꼬리밖 = false, 스레드들 = null, 인자 = {}, 수글 = null, 머리글 = '댓글', 목록칸 = true } = {}) {
  let 냄 = false, 남은 = 연속;
  const 내것 = 댓글스레드({ 마디들: [글마디('Hi')], 영상: 'A' });
  const 남의것 = 댓글스레드({ 마디들: [글마디('Nice')], 핸들: '@viewer', 고정: () => false, 영상: 'A', 더: 꼬리밖 ? { getBoundingClientRect: () => ({ left: 0, right: 800, top: 1960, bottom: 2600, width: 800, height: 640 }) } : {} });
  const 연속칸 = 요소({ scrollIntoView: (o) => { if (o?.block === 'end' && 남은 > 0) 남은 -= 1; } });
  const 머리 = 요소();
  const 화면 = 가짜화면((sel, 기록, 쓴글) => {
    if (sel === 'ytd-account-item-renderer') return 요소({ innerText: '@synkpulse' });
    const 목록 = () => (스레드들 ? 스레드들(냄, 내것) : [남의것, ...(냄 ? [내것] : [])]);
    if (sel === 선.일반댓글) {
      return 칸 ? 요소({
        scrollIntoView: (o) => { 기록.내림.push('칸:' + o?.block); },
        querySelector: (s) => (s === 선.초기화표식 && 초기화 ? 머리 : null),
        querySelectorAll: (s) => (s === 선.스레드 ? 목록() : s === 선.초기화표식 ? (초기화 ? [머리] : []) : s === 선.연속항목 ? (남은 > 0 ? [연속칸] : [])
          : s === 선.댓글수 ? (수글 === null ? [] : [요소({ innerText: 수글 })]) : s === 선.댓글머리 ? (머리글 === null ? [] : [요소({ innerText: 머리글 })])
            : s === 선.목록칸 ? (목록칸 ? [요소()] : []) : []),
      }) : [];
    }
    if (sel.includes('#submit-button')) return 요소({ click() { 냄 = true; } });
    if (sel.includes('#contenteditable-root')) return 요소({ innerText: 쓴글.값 });
    return sel.includes('#simplebox-placeholder') ? 요소() : [];
  });
  화면.기록.댓글칸 = false;
  화면.window = { scrollY: 0, innerHeight: 720, innerWidth: 1280, scrollBy() { throw new Error('창을 직접 내림'); } };
  화면.기록.활성핸들 = '@synkpulse';
  const v = await 돌려보기('고정댓글', '댓글고정하기', { 채널: 'yt-en', 게시물ID: 'A', 내용: 'Hi', 핸들: '@synkpulse', ...인자 }, 화면);
  return { ...v, 냄, 남은, 내림: 화면.기록.내림, 내표시: 내것.속성['data-synk5m'] ?? null };
}

test('r7 GA3: 일반 영상 화면도 같은 알고리즘으로 댓글 칸이 초기화되고 끝까지 보여야 새 댓글을 쓴다', async () => {
  const 됨 = await 일반댓글돌리기({ 연속: 2 });
  assert.deepEqual([됨.오류, 됨.냄, 됨.S.고정댓글상태, 됨.남은], [null, true, '고정됨', 0]);
  for (const 옵션 of [{ 칸: false }, { 초기화: false }, { 꼬리밖: true }, { 연속: Infinity }]) {
    const v = await 일반댓글돌리기(옵션);
    assert.deepEqual([v.오류, v.냄], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', false], JSON.stringify(옵션));
  }
  // 아직 안 그려진 댓글 칸은 칸 자체를 화면 위쪽으로 끌어온다
  assert.ok((await 일반댓글돌리기({ 초기화: false })).내림.includes('칸:start'));
});

test('r7 GA5: ego 진단은 허용된 까닭 분류표 안의 고정 글만 돌려준다', () => {
  const 글 = (stdout, 더 = {}) => 도구.ego결과읽기({ stdout, stderr: '', ...더 }).오류;
  const 표 = [
    ['Error: task space is no longer assigned to this client', 'ego 결과를 읽지 못함(작업 공간 종료됨)'],
    ['at claimTaskSpace (x.js:1:1)', 'ego 결과를 읽지 못함(작업 공간 종료됨)'],
    ['connect ECONNREFUSED 127.0.0.1:9222', 'ego 결과를 읽지 못함(브라우저 연결 끊김)'],
    ['Error: socket hang up', 'ego 결과를 읽지 못함(브라우저 연결 끊김)'],
    ['DevTools listening closed', 'ego 결과를 읽지 못함(브라우저 연결 끊김)'],
    ['SyntaxError: Unexpected token', 'ego 결과를 읽지 못함(스크립트 실행 오류)'],
    ['TypeError: x is not a function', 'ego 결과를 읽지 못함(스크립트 실행 오류)'],
    ['Error: profile locked for editor@example.com', 'ego 결과를 읽지 못함(프로필 잠김)'],
    ['Failed: SingletonLock exists', 'ego 결과를 읽지 못함(프로필 잠김)'],
    ['user data directory is already in use', 'ego 결과를 읽지 못함(프로필 잠김)'],
  ];
  for (const [입력, 답] of 표) assert.equal(글(입력), 답, 입력);
  assert.equal(글('boom', { status: 3 }), 'ego 결과를 읽지 못함(종료 코드 3)');
  assert.equal(글('boom', { status: 0 }), 'ego 결과를 읽지 못함');
  assert.equal(글('Authorization: Bearer secretToken12345\nGET https://example.com/cb?code=abc'), 'ego 결과를 읽지 못함');
});

test('r7 GA6: 고정 메뉴는 찾은 댓글에 data-synk5m 표시가 있어야만 눌린다', async () => {
  const 표시 = "t.setAttribute('data-synk5m', '1');";
  const v = await 쇼츠댓글돌리기({ 처음: true, 고침: (s) => { assert.ok(s.includes(표시)); return s.replace(표시, ''); } });
  assert.deepEqual([v.오류, v.S.고정댓글상태, v.고정], ['단추 없음: [data-synk5m] #action-menu button', undefined, false]);
  const 됨 = await 쇼츠댓글돌리기({ 처음: true });
  assert.deepEqual([됨.오류, 됨.S.고정댓글상태, 됨.고정], [null, '고정됨', true]);
});

// ───────── r8 (2026-12-10 아스트라 2회차 GA1 ~ GA7) ─────────
/** Studio 전환 확인만 돌린다. 화면.기록의 내비 · 오류화면과 본문 글을 바꿔 본다. */
async function 스튜디오전환돌리기({ 글 = '채널 대시보드', 내비 = '자기', 오류화면 = false } = {}) {
  const { 핸들, 채널ID } = 도구.채널표['yt-kr'];
  const 화면 = 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 요소({ innerText: 핸들 }) : []));
  화면.document.body.innerText = 글;
  Object.assign(화면.기록, { 내비, 오류화면 });
  화면.기록.옮김['https://studio.youtube.com/'] = `https://studio.youtube.com/channel/${채널ID}`;
  try { await 브라우저함수('yt-kr', { 채널: 'yt-kr' }, '유튜브전환', 화면.document, 화면.location, 화면.window)(화면.p, 핸들, 채널ID); return null; } catch (e) { return e.message; }
}

test('r8 GA1: 정상 Studio 대시보드에 「Access Denied」 제목의 영상이 있어도 탐색 서랍에 이 채널 링크가 있으면 통과한다', async () => {
  for (const 글 of ['최근 영상\nAccess Denied | 단편 영화\n조회수 1.2천', '권한이 없습니다 (뮤직비디오)', 'You don\'t have permission — official trailer']) {
    assert.equal(await 스튜디오전환돌리기({ 글 }), null, 글);
  }
});

test('r8 GA6: 주소가 맞아도 탐색 서랍이 없거나 다른 채널 링크만 있거나 오류 화면 요소가 있으면, 문구와 상관없이 멈춘다', async () => {
  const 멈춤 = `YouTube Studio 채널 전환을 확인하지 못함: ${도구.채널표['yt-kr'].핸들}`;
  for (const 경우 of [
    { 글: 'You do not have permission to view this page', 내비: null },
    { 글: 'Vous n’avez pas l’autorisation d’afficher cette page', 내비: null },
    { 글: '', 내비: null },
    { 글: '채널 대시보드', 내비: 'UC_OTHER_CHANNEL' },
    { 글: '채널 대시보드', 오류화면: true },
  ]) assert.equal(await 스튜디오전환돌리기(경우), 멈춤, JSON.stringify(경우));
});

test('r8 GA2: 최상위 목록이 끝났으면 개별 댓글의 「답글 더 보기」가 남아 있어도 목록 끝으로 보고 진행한다', async () => {
  const v = await 쇼츠댓글돌리기({ 답글더보기: true });
  assert.deepEqual([v.오류, v.제출, v.S], [null, 1, { 누름: true, 댓글있음: true, 고정댓글상태: '고정됨' }]);
  // 최상위 목록의 연속 항목은 여전히 막는다
  const 막힘 = await 쇼츠댓글돌리기({ 답글더보기: true, 연속: Infinity });
  assert.deepEqual([막힘.오류, 막힘.제출], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', 0]);
});

test('r8 GA3: Studio 전환을 통과해도 영상 화면의 활성 계정 핸들이 목표와 다르면 새 댓글을 제출하지 않고, 계정 메뉴는 닫는다', async () => {
  for (const 활성핸들 of ['@synkoriginals', '@synkpulse2', '']) {
    const v = await 쇼츠댓글돌리기({ 활성핸들 });
    assert.deepEqual([v.오류, v.제출, v.S, v.계정메뉴], ['영상 화면의 활성 계정이 목표 핸들과 다름: @synkpulse', 0, { 누름: false }, 1], 활성핸들);
    assert.equal(v.누른것.at(-1), 'Escape', 활성핸들);
  }
  const 단추없음 = await 쇼츠댓글돌리기({ 활성핸들: null });
  assert.deepEqual([단추없음.오류, 단추없음.제출], ['단추 없음: #avatar-btn', 0]);
  // 핸들이 맞으면 메뉴를 닫고 쓴다. 이미 있는 댓글을 고정만 할 때는 계정 메뉴를 열지 않는다
  const 됨 = await 쇼츠댓글돌리기();
  assert.deepEqual([됨.오류, 됨.제출, 됨.계정메뉴, 됨.누른것.filter((x) => x === 'Escape').length], [null, 1, 1, 1]);
  const 고정만 = await 쇼츠댓글돌리기({ 처음: true, 활성핸들: '@other' });
  assert.deepEqual([고정만.오류, 고정만.계정메뉴, 고정만.S.고정댓글상태], [null, 0, '고정됨']);
});

test('r8 GA4: 단추를 누른 뒤 펼친 쇼츠 댓글 패널이 둘 이상이면 어느 영상인지 확정하지 못한 것으로 보고 멈춘다', async () => {
  const 모호 = '열린 쇼츠 댓글 패널이 둘 이상이라 대상 영상을 확정하지 못함';
  for (const 옵션 of [{ 같이열림: true }, { 같이열림: true, 열림: true }]) {
    const v = await 쇼츠댓글돌리기(옵션);
    assert.deepEqual([v.오류, v.제출, v.S, v.토큰들], [모호, 0, { 누름: false }, []], JSON.stringify(옵션));
  }
  // 들어올 때 이미 펼쳐진 패널이 여럿이어도 모두 닫고(0개 확인) 새로 연 하나로 진행한다
  const v = await 쇼츠댓글돌리기({ 열림: true, 추가열린: 2 });
  assert.deepEqual([v.오류, v.닫음, v.연횟수, v.제출, v.S.고정댓글상태], [null, 3, 1, 1, '고정됨']);
});

test('r8 GA5: 꼬리를 내려도 화면 밖에 남으면 위치 · 높이 · 스레드가 그대로여도 끝으로 보지 않고 새 댓글을 쓰지 않는다', async () => {
  const 쇼츠 = await 쇼츠댓글돌리기({ 막힘: true });
  assert.deepEqual([쇼츠.오류, 쇼츠.제출, 쇼츠.S], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', 0, { 누름: false }]);
  assert.ok(쇼츠.끝으로 > 0);
  // 일반 영상: 꼬리(마지막 스레드)가 화면 아래(2600 > 720 + 8)에 남아 있으면 문서 바닥 여부와 상관없이 멈춘다
  const 멈춤 = await 일반댓글돌리기({ 꼬리밖: true });
  assert.deepEqual([멈춤.오류, 멈춤.냄], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', false]);
});

test('r8 GA7: ego 출력에 이메일 · 경로 · 토큰이 있어도 원문은 한 글자도 옮기지 않고 허용된 고정 글만 돌려준다', () => {
  const 허용 = new Set(['ego-browser를 찾지 못함', 'ego 시간 초과', 'ego 결과를 읽지 못함', 'ego 결과를 읽지 못함(작업 공간 종료됨)', 'ego 결과를 읽지 못함(브라우저 연결 끊김)',
    'ego 결과를 읽지 못함(스크립트 실행 오류)', 'ego 결과를 읽지 못함(프로필 잠김)']);
  const 비밀 = ['편집자@example.com', 'C:\\Users\\q1212\\고객\\run.js', 'Bearer abcDEF123456secret', 'SAPISID=zzz9cookie'];
  const 몸 = `Error: profile locked for ${비밀[0]}\n    at ${비밀[1]}:1:2\nAuthorization: ${비밀[2]}\nCookie: ${비밀[3]}`;
  const 경우 = [
    [{ stdout: '', stderr: 몸 }, 'ego 결과를 읽지 못함(프로필 잠김)'],
    [{ stdout: 몸, stderr: 'socket hang up' }, 'ego 결과를 읽지 못함(브라우저 연결 끊김)'],
    [{ stdout: '', stderr: 몸.replace('profile locked', 'boom'), status: 7 }, 'ego 결과를 읽지 못함(종료 코드 7)'],
    [{ stdout: '', stderr: 몸.replace('profile locked', 'boom') }, 'ego 결과를 읽지 못함'],
  ];
  for (const [r, 답] of 경우) {
    const v = 도구.ego결과읽기(r);
    assert.deepEqual(v, { ok: false, 오류: 답, 불확실: true });
    assert.ok(허용.has(v.오류.replace(/\(종료 코드 \d+\)$/, '')), v.오류);
    for (const 조각 of [...비밀, 'example', 'q1212', 'Bearer', 'SAPISID', '편집자']) assert.ok(!JSON.stringify(v).includes(조각), 조각);
  }
});

// ───────── r4 구조 불변식 (Fable 5.2 설계 검토 · 2026-12-10 ego Profile 7 라이브 DOM 실측) ─────────
test('r4 불변식 ①: Studio는 정확한 대시보드 경로 · 보이는 대시보드 · 보이는 카드 열 · 서랍의 채널 링크가 모두 있어야 통과한다', async () => {
  const { 핸들, 채널ID } = 도구.채널표['yt-kr'], 멈춤 = `YouTube Studio 채널 전환을 확인하지 못함: ${핸들}`;
  const 돌리기 = async (기록더 = {}, 글 = '채널 대시보드', 열린 = `https://studio.youtube.com/channel/${채널ID}`) => {
    const 화면 = 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 요소({ innerText: 핸들 }) : []));
    화면.document.body.innerText = 글;
    Object.assign(화면.기록, 기록더);
    화면.기록.옮김['https://studio.youtube.com/'] = 열린;
    try { await 브라우저함수('yt-kr', { 채널: 'yt-kr' }, '유튜브전환', 화면.document, 화면.location, 화면.window)(화면.p, 핸들, 채널ID); return null; } catch (e) { return e.message; }
  };
  // 서랍에 이 채널 링크가 있어도 대시보드나 카드 열이 없거나 크기가 0이면 멈춘다(GA3 · GA6)
  for (const 더 of [{ 대시보드: false }, { 카드: false }, { 대시보드: '빈' }, { 카드: '빈' }, { 대시보드: false, 카드: false }]) {
    assert.equal(await 돌리기(더), 멈춤, JSON.stringify(더));
  }
  // 루트로 들어갔으니 하위 경로(업로드 · 콘텐츠)에 도착한 것은 대시보드가 아니다
  for (const 경로 of ['/videos/upload', '/content', 'X']) assert.equal(await 돌리기({}, '채널 대시보드', `https://studio.youtube.com/channel/${채널ID}${경로}`), 멈춤, 경로);
  // 카드 열 틀만 있고 가시 카드 자식이 없거나, 자식이 크기 0이거나 글이 비었으면 멈춘다(GA2 · GA6 · GA8)
  for (const 더 of [{ 카드: '자식없음' }, { 카드자식: '빈' }, { 카드글: '' }, { 카드글: ' \n\t ' }]) assert.equal(await 돌리기(더), 멈춤, JSON.stringify(더));
  // 가시 카드 자식이 그려진 정상 대시보드는 카드에 「Access Denied」 제목 영상이 있어도 통과한다(GA1)
  for (const 카드글 of ['최근 영상\nAccess Denied | 단편 영화\n조회수 1.2천', '채널 분석\n지난 28일 조회수 1.2천']) assert.equal(await 돌리기({ 카드글 }, '채널 대시보드'), null, 카드글);
  assert.equal(await 돌리기({}, '', `https://studio.youtube.com/channel/${채널ID}/`), null);
  // 보낼 스크립트는 실측 선택자 표를 상수로 싣고, 문법이 맞다
  const s = 도구.ego스크립트생성('고정댓글', { 채널: 'yt-kr', 게시물ID: 'VID', 내용: 'x' });
  assert.ok(s.startsWith(`const 유튜브선택자 = ${JSON.stringify(도구.유튜브선택자)};`));
  assert.doesNotThrow(() => new (async () => {}).constructor(s));
});

test('r4 불변식 ②: 쇼츠 진입 때 이미 펼쳐진 전역 패널은 닫기 단추로 먼저 닫고 0개를 확인한 뒤 새로 열며, 못 닫으면 바로 멈춘다', async () => {
  const v = await 쇼츠댓글돌리기({ 열림: true });
  const 순서 = v.누른것.filter((x) => /data-synk5-(close|open)/.test(x));
  assert.deepEqual([v.오류, v.닫음, v.연횟수, v.제출, v.S.고정댓글상태, 순서], [null, 1, 1, 1, '고정됨', ['[data-synk5-close="0"]', '[data-synk5-open="1"]']]);
  // 이전 영상 패널을 그대로 읽었다면 이미 고정된 옛 댓글을 고정됨으로 적었을 것이다
  assert.equal(v.옛표시, null);
  const 못닫음 = await 쇼츠댓글돌리기({ 열림: true, 못닫음: true, 처음: true });
  assert.deepEqual([못닫음.오류, 못닫음.닫음, 못닫음.연횟수, 못닫음.제출, 못닫음.S, 못닫음.토큰들], ['이미 열린 쇼츠 댓글 패널을 닫지 못함', 1, 0, 0, { 누름: false }, []]);
});

test('r4 불변식 ②: 이전 영상 퍼머링크(v=OLD_ID)가 붙은 댓글은 작성자와 본문이 같아도 맞는 댓글로 보지 않는다', async () => {
  const 재확인 = await 쇼츠댓글돌리기({ 옛댓글: true, 인자: { 이미씀: true } });
  assert.deepEqual([재확인.오류, 재확인.옛표시, 재확인.제출, 재확인.S], ['앞서 쓴 댓글을 화면에서 찾지 못함(두 번 쓰지 않으려고 멈춤)', null, 0, { 누름: false }]);
  const 새로 = await 쇼츠댓글돌리기({ 옛댓글: true });
  assert.deepEqual([새로.오류, 새로.제출, 새로.고정, 새로.옛표시, 새로.옛메뉴], [null, 1, true, null, undefined]);
  // 일반 영상도 같다. 퍼머링크가 없거나, 다른 영상이거나, 서로 다른 v가 섞이면 거절한다
  const 일반 = (퍼머링크들) => 일반댓글돌리기({ 인자: { 이미씀: true }, 스레드들: () => [댓글스레드({ 마디들: [글마디('Hi')], 퍼머링크들 })] });
  for (const 링크들 of [[], [링크('/watch?v=A', '1일 전')], [퍼머('OTHER')], [퍼머('A'), 퍼머('OTHER', 'c2')], [링크('/@synkpulse', '@synkpulse')]]) {
    assert.match((await 일반(링크들)).오류, /두 번 쓰지 않으려고/, JSON.stringify(링크들.map((x) => x.href)));
  }
  for (const 링크들 of [[퍼머('A')], [링크('/@synkpulse', '@synkpulse'), 퍼머('A'), 퍼머('A', 'c1.r1')], [링크('https://www.youtube.com/watch?lc=c9&v=A', '1일 전')]]) {
    const v = await 일반(링크들);
    assert.deepEqual([v.오류, v.S.고정댓글상태], [null, '고정됨'], JSON.stringify(링크들.map((x) => x.href)));
  }
});

test('r4 불변식 ②: 패널 토큰은 실행마다 난수이고 한 번 연 패널에만 달리며, Escape로 서랍이 닫히면 명시적으로 다시 열어 새 토큰을 단다', async () => {
  const 한번 = await 쇼츠댓글돌리기(), 또 = await 쇼츠댓글돌리기();
  assert.equal(한번.토큰들.length, 1);
  assert.match(한번.토큰들[0], /^synk5-[a-z0-9]+-[a-z0-9]+$/);
  assert.notEqual(한번.토큰들[0], 또.토큰들[0]);
  const 다시 = await 쇼츠댓글돌리기({ 제출모달: true, Esc닫힘: true });
  assert.deepEqual([다시.오류, 다시.연횟수, new Set(다시.토큰들).size], [null, 3, 3]);
});

test('r4 불변식 ③: 꼬리를 scrollIntoView({ block: \'end\' })로 내려 최상위 연속 항목이 0개이고 꼬리가 화면과 패널 안에 든 관측이 연속 두 번일 때만 끝이다', async () => {
  // 최상위 연속 항목이 남아 있으면 끝이 아니다
  const 남음 = await 쇼츠댓글돌리기({ 연속: Infinity });
  assert.deepEqual([남음.오류, 남음.제출], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', 0]);
  // 내려도 꼬리가 화면 아래(2600 > 720 + 8)에 남거나, 화면 안이지만 패널 바닥 아래로 삐져나오면 끝이 아니다
  for (const 옵션 of [{ 막힘: true }, { 패널밖꼬리: true }]) {
    const v = await 쇼츠댓글돌리기(옵션);
    assert.deepEqual([v.오류, v.제출], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', 0], JSON.stringify(옵션));
  }
  // 최상위 연속 항목 0 + 답글 안의 연속 항목만 남음 + 꼬리가 패널 안이면 끝으로 보고 정상 진행한다. 창을 직접 내리지 않는다(내리면 시험 창이 던진다)
  const 끝 = await 쇼츠댓글돌리기({ 연속: 0, 답글더보기: true });
  assert.deepEqual([끝.오류, 끝.제출, 끝.S.고정댓글상태], [null, 1, '고정됨']);
  assert.ok(끝.끝으로 >= 2, String(끝.끝으로));
  // 연속 항목 없이 꼬리가 보여도, 관측 사이에 최상위 스레드 수가 계속 늘면 끝이 아니다(안정 횟수가 0으로 돌아간다)
  let 늘림 = 0;
  const 늘어남 = await 일반댓글돌리기({ 스레드들: () => Array.from({ length: 1 + 늘림++ }, (_, i) => 댓글스레드({ 마디들: [글마디('n' + i)], 핸들: '@viewer', 고정: () => false })) });
  assert.deepEqual([늘어남.오류, 늘어남.냄], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', false]);
});

// ───────── r5 (2026-12-10 아스트라 4회차 GA1 ~ GA8) ─────────
test('r5 GA1 · GA5 · GA7: 스레드가 0개이면 머리 댓글 수가 0이고 목록 칸이 붙어 있을 때만 끝으로 보고, 양수 댓글 수면 불러오는 중으로 보고 멈춘다', async () => {
  const 멈춤 = '댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤';
  const 빈목록 = (냄, 내것) => (냄 ? [내것] : []);
  for (const 옵션 of [{ 수글: '댓글 1개' }, { 수글: '12 Comments' }, { 수글: '1' }, { 수글: '1,234' }, { 수글: null, 머리글: '댓글 3' },
    { 수글: '댓글 0개', 목록칸: false }, { 수글: '0', 목록칸: false }, { 수글: null, 머리글: null }, { 수글: '0', 머리글: null, 목록칸: false }]) {
    const v = await 일반댓글돌리기({ 스레드들: 빈목록, ...옵션 });
    assert.deepEqual([v.오류, v.냄], [멈춤, false], JSON.stringify(옵션));
  }
  for (const 옵션 of [{ 수글: '댓글 0개' }, { 수글: '0' }, { 수글: '0 Comments' }, { 수글: null, 머리글: '댓글' }]) {
    const v = await 일반댓글돌리기({ 스레드들: 빈목록, ...옵션 });
    assert.deepEqual([v.오류, v.냄, v.S.고정댓글상태], [null, true, '고정됨'], JSON.stringify(옵션));
  }
});

test('r5 GA2 · GA6 · GA8: Studio 카드 열이 빈 틀이면 멈추고, 가시 카드가 그려진 대시보드는 「Access Denied」 제목이 있어도 통과한다', async () => {
  const { 핸들, 채널ID } = 도구.채널표['yt-kr'];
  const 돌리기 = async (기록더) => {
    const 화면 = 가짜화면((sel) => (sel === 'ytd-account-item-renderer' ? 요소({ innerText: 핸들 }) : []));
    Object.assign(화면.기록, 기록더);
    화면.기록.옮김['https://studio.youtube.com/'] = `https://studio.youtube.com/channel/${채널ID}`;
    try { await 브라우저함수('yt-kr', { 채널: 'yt-kr' }, '유튜브전환', 화면.document, 화면.location, 화면.window)(화면.p, 핸들, 채널ID); return null; } catch (e) { return e.message; }
  };
  assert.equal(await 돌리기({ 카드: '자식없음' }), `YouTube Studio 채널 전환을 확인하지 못함: ${핸들}`);
  assert.equal(await 돌리기({ 카드글: '최근 영상\nAccess Denied | 단편 영화' }), null);
});

test('r5 GA3: 최상위 머리 퍼머링크만 대조한다. 본문 · 답글의 다른 영상 링크는 무시하고, 머리 퍼머링크가 다른 영상이거나 없으면 거절한다', async () => {
  const 섞임 = [퍼머('A'), 안쪽링크('/watch?v=OTHER&lc=x', 선.본문), 안쪽링크('https://www.youtube.com/watch?v=OTHER&lc=y', 선.답글)];
  const 스레드 = (퍼머링크들) => 댓글스레드({ 마디들: [글마디('Hi')], 퍼머링크들 });
  // ① 이미 쓴 내 댓글: 본문 · 답글에 다른 영상 댓글 링크가 섞여도 내 댓글로 찾고, 새로 쓰지 않는다
  for (const 인자 of [{ 이미씀: true }, {}]) {
    const v = await 일반댓글돌리기({ 인자, 스레드들: () => [스레드(섞임)] });
    assert.deepEqual([v.오류, v.냄, v.S.고정댓글상태, v.S.누름], [null, false, '고정됨', false], JSON.stringify(인자));
  }
  // ② 머리 퍼머링크가 다른 영상이면(본문에 이 영상 링크가 있어도) 거절하고, 머리 퍼머링크 없이 본문 · 답글 링크만 있어도 거절한다
  for (const 링크들 of [[퍼머('OLD_ID', 'c1')], [퍼머('OLD_ID', 'c1'), 안쪽링크('/watch?v=A&lc=c2', 선.본문)], [안쪽링크('/watch?v=A&lc=c2', 선.본문), 안쪽링크('/watch?v=A&lc=c3', 선.답글)]]) {
    const v = await 일반댓글돌리기({ 인자: { 이미씀: true }, 스레드들: () => [스레드(링크들)] });
    assert.deepEqual([v.냄, /두 번 쓰지 않으려고/.test(v.오류)], [false, true], JSON.stringify(링크들.map((x) => x.href)));
  }
});

test('r5 GA4: 패널(640)보다 키가 큰 마지막 스레드(700)도 하단이 패널 바닥에 닿으면 목록 끝으로 보고 진행한다', async () => {
  const v = await 쇼츠댓글돌리기({ 큰꼬리: true });
  assert.deepEqual([v.오류, v.제출, v.S.고정댓글상태], [null, 1, '고정됨']);
  // 하단이 여전히 패널 바닥 아래로 삐져나오면 끝이 아니다
  const 삐짐 = await 쇼츠댓글돌리기({ 패널밖꼬리: true });
  assert.deepEqual([삐짐.오류, 삐짐.제출], ['댓글 목록 끝까지 확인하지 못해 중복 방지를 위해 멈춤', 0]);
});

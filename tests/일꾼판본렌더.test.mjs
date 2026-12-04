import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { 로컬글꼴필요, 인자파싱, 편설정읽기, 원격판본스크립트짓기, 원격출력파싱, 마감하기, 게시잠금으로, 실행 } from '../tools/일꾼판본렌더.mjs';

const 뿌리 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 마케팅 = path.join(뿌리, 'docs', '마케팅');
const 해시 = 'a'.repeat(64);
function 임시폴더(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-판본-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }));
  return d;
}
/** 한 시험에서 여러 번 불러도 모의를 겹치지 않는다 — 겹치면 시험이 끝나도 안쪽 모의가 남는다. */
function 조용히(t) {
  for (const 이름 of ['log', 'error']) if (!console[이름].mock) t.mock.method(console, 이름, () => {});
}

test('편설정읽기: 실제 편의 설정을 읽는다', () => {
  assert.deepEqual(편설정읽기(path.join(마케팅, 'LAB_거절_mn_20261121')), { 접두: 'm68', 판본폴더: 'remotion/src/film/판본' });
  assert.deepEqual(편설정읽기(path.join(마케팅, 'LAB_형오빠_mn_20261030')), { 접두: 'm19', 판본폴더: 'remotion/src/m19/판본', 음량: ['--어택', '0.3', '--릴리스', '6'] });
  for (const d of fs.readdirSync(마케팅).filter((x) => x.startsWith('LAB_') && fs.existsSync(path.join(마케팅, x, '판본렌더.mjs')))) {
    assert.ok(편설정읽기(path.join(마케팅, d)), d);
  }
});

test('편설정읽기: 잘못된 설정은 실행하지 않고 null', (t) => {
  const d = 임시폴더(t);
  assert.equal(편설정읽기(d), null, '파일 없음');
  const 봄 = (글) => { fs.writeFileSync(path.join(d, '판본렌더.mjs'), 글); return 편설정읽기(d); };
  assert.deepEqual(봄("const 편 = {\r\n  접두: \"a\",\r\n  판본폴더: 'remotion/src/판본',\r\n};\r\n"), { 접두: 'a', 판본폴더: 'remotion/src/판본' });
  for (const 글 of [
    'const 다른 = 1;',
    "const 편 = { 접두: 'a' };",
    "const 편 = { 접두: 'a', 판본폴더: '../밖' };",
    "const 편 = { 접두: 'a', 판본폴더: 'remotion/../../밖' };",
    "const 편 = { 접두: 'a', 판본폴더: 'C:/밖' };",
    "const 편 = { 접두: 'a;id', 판본폴더: 'remotion/src/판본' };",
    "const 편 = { 접두: '-a', 판본폴더: 'remotion/src/판본' };",
    "const 편 = { 접두: 'a', 접두: 'b', 판본폴더: 'remotion/src/판본' };",
    "const 편 = { 접두: 'a', 판본폴더: 'remotion/src/판본', 모름: 'x' };",
    "const 편 = { 접두: 'a', 판본폴더: 'remotion/src/판본', 음량: '--어택' };",
    "const 편 = { 접두: 'a', 판본폴더: 'remotion/src/판본', 음량: [1] };",
    "const 편 = { 접두: process.exit(9), 판본폴더: 'remotion/src/판본' };",
    "const 편 = { 접두: 'a' + 'b', 판본폴더: 'remotion/src/판본' };",
    "const 편 = { 접두: 'a', 판본폴더: 'remotion/a' };\nconst 편 = { 접두: 'b', 판본폴더: 'remotion/b' };",
  ]) assert.equal(봄(글), null, 글);
});

test('로컬글꼴필요: 허용 목록 밖 글꼴이 있거나 font 칸이 비면 안전하게 이 PC', () => {
  for (const font of ["'Inter Tight', 'SUIT', sans-serif", '"SUIT Variable",INTER, DM Mono', "'Noto Sans KR', 'Noto Serif', 'Noto Color Emoji', 'DejaVu Sans', Pretendard, serif, monospace, system-ui, ui-sans-serif, emoji, 'Apple Color Emoji', 'Segoe UI Emoji'"]) {
    assert.equal(로컬글꼴필요({ font }), false, String(font));
  }
  for (const font of [undefined, null, 3, ['Nirmala UI'], '', ' , ']) {
    assert.equal(로컬글꼴필요({ font }), true, `비거나 글자 아님: ${String(font)}`);
  }
  for (const pack of [undefined, null, {}]) assert.equal(로컬글꼴필요(pack), true);
  for (const 이름 of ['Nirmala UI', 'Leelawadee UI', 'Myanmar Text', 'Microsoft YaHei', 'Microsoft JhengHei', 'Yu Gothic', 'Malgun Gothic', 'Segoe UI', 'Meiryo', 'SimSun', 'SimHei', '모르는 글꼴', 'Noto Sansx']) {
    assert.equal(로컬글꼴필요({ font: `'${이름}', 'SUIT', sans-serif` }), true, 이름);
    assert.equal(로컬글꼴필요({ font: `'Inter Tight', "${이름}"` }), true, `뒤 ${이름}`);
  }
});

test('로컬글꼴필요: 실제 LAB 편의 글을 빠짐없이 가른다', () => {
  // 편과 글꼴이 늘거나 줄어도 깨지지 않게, 확실히 아는 글만 판정을 견준다.
  const 윈도우 = /Nirmala UI|Leelawadee UI|Myanmar Text|Microsoft (?:YaHei|JhengHei)|Yu Gothic|Malgun Gothic|Meiryo|SimSun|SimHei|Segoe UI(?! Emoji)/i;
  const 서버만 = /^(?:suit(?: variable)?|inter(?: tight)?|dm mono|pretendard(?: variable)?|dejavu sans|noto (?:sans|serif)(?: .+)?|noto color emoji|sans-serif|serif|monospace|system-ui)$/i;
  let 편수 = 0, 서버 = 0, 로컬 = 0;
  for (const d of fs.readdirSync(마케팅).filter((x) => x.startsWith('LAB_') && fs.existsSync(path.join(마케팅, x, '판본렌더.mjs')))) {
    const 폴더 = path.join(마케팅, d, 편설정읽기(path.join(마케팅, d)).판본폴더);
    if (!fs.existsSync(폴더)) continue;
    편수++;
    for (const f of fs.readdirSync(폴더).filter((x) => /^[A-Z]{2}\.json$/.test(x))) {
      const pack = JSON.parse(fs.readFileSync(path.join(폴더, f), 'utf8').replace(/^\uFEFF/, ''));
      if (typeof pack.font !== 'string') continue;
      const 값 = 로컬글꼴필요(pack);
      const 이름들 = pack.font.split(',').map((x) => x.replace(/["']/g, '').trim()).filter(Boolean);
      if (윈도우.test(pack.font)) assert.equal(값, true, `${d}/${f}: ${pack.font}`);
      else if (이름들.length && 이름들.every((x) => 서버만.test(x))) assert.equal(값, false, `${d}/${f}: ${pack.font}`);
      if (값) 로컬++; else 서버++;
    }
  }
  assert.ok(편수 >= 1 && 서버 >= 1 && 로컬 >= 1, `${편수}편 · 서버 ${서버} · 이 PC ${로컬}`);
});

test('인자파싱: 키 · 동시를 검증하고 감싼 도구만의 옵션은 로컬 인자에서 뺀다', () => {
  const o = 인자파싱(['편', 'mn', 'US', '--동시', '24', '--표지만', '--로컬만']);
  assert.deepEqual([o.편폴더, o.키인자, o.동시, o.표지만, o.로컬만, o.확인], ['편', ['mn', 'US'], 24, true, true, false]);
  assert.deepEqual(o.로컬인자, ['mn', 'US', '--표지만']);
  assert.equal(인자파싱(['편', '전부']).동시, 16);
  for (const a of [[], ['편'], ['편', 'MN', '--동시'], ['편', 'MN', '--동시', '0'], ['편', 'MN', '--동시', '33'], ['편', 'MN', '--동시', '1e1'], ['편', 'MN', '--모름'], ['편', 'MNG'], ['편', '$(id)']]) {
    assert.throws(() => 인자파싱(a), Error, JSON.stringify(a));
  }
});

test('원격판본스크립트짓기: 번들 한 번 · 키마다 표식 · 활성 PID 보호 · 인젝션 거부', () => {
  const s = 원격판본스크립트짓기({ 작업ID: 'v-1-abc', 접두: 'm68', 키목록: ['MN', 'US', 'MN'], 동시: 20, 캐시사용: true });
  assert.equal(s.match(/remotion bundle src\/index\.ts --out-dir _worker_bundle/g).length, 1);
  assert.equal(s.match(/compositions _worker_bundle --quiet --browser-executable=\/usr\/bin\/chromium/g).length, 1);
  assert.equal(s.match(/remotion render _worker_bundle/g).length, 2, '같은 키는 한 번');
  assert.match(s, /render _worker_bundle 'm68-MN' 'out\/판본_MN\.mp4' --audio-bitrate=384k --browser-executable=\/usr\/bin\/chromium --concurrency=20 <\/dev\/null/);
  assert.match(s, /@@KEY_OK US \$SHA \$BYTES/);
  assert.match(s, /'@@KEY_SKIP US'/);
  assert.match(s, /\.active\.pid/);
  assert.match(s, /kill -0/);
  assert.match(s, /ln -s ~\/remotion-cache\/node_modules node_modules/);
  assert.match(s, /export SYNK_RENDER_CPU=1/);
  const 기본 = { 작업ID: 'v-1-abc', 접두: 'm68', 키목록: ['MN'], 동시: 16, 캐시사용: false };
  assert.match(원격판본스크립트짓기(기본), /npm install [^\n]*<\/dev\/null/);
  for (const 나쁨 of [{ 작업ID: '../x' }, { 작업ID: 'a;id' }, { 접두: "a'; id #" }, { 키목록: [] }, { 키목록: ['M;'] }, { 키목록: ['../'] }, { 동시: 33 }, { 동시: '1;id' }]) {
    assert.throws(() => 원격판본스크립트짓기({ ...기본, ...나쁨 }), Error, JSON.stringify(나쁨));
  }
});

test('원격판본스크립트짓기: bash로 실제로 돌려 성공 · 건너뜀 · 실패 표식을 낸다', (t) => {
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
  if (!fs.existsSync(bash)) return t.skip('bash 없음');
  const 집 = 임시폴더(t);
  const 일 = path.join(집, 'render-jobs', 'v-1-abc');
  const bin = path.join(일, 'node_modules', '.bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'remotion'), '#!/bin/bash\ncat >/dev/null\necho "$1" >> calls.txt\ncase "$1" in compositions) echo "m68-MN m68-CN other";; render) [ "$3" = m68-CN ] && exit 4; printf DATA > "$4";; esac\nexit 0\n', { mode: 0o755 });
  const r = spawnSync(bash, ['-s'], {
    input: 원격판본스크립트짓기({ 작업ID: 'v-1-abc', 접두: 'm68', 키목록: ['CN', 'US', 'MN'], 동시: 2, 캐시사용: false }),
    env: { ...process.env, HOME: 집.replace(/\\/g, '/') }, encoding: 'utf8', windowsHide: true, timeout: 60000,
  });
  assert.equal(r.status, 0, r.stderr);
  const p = 원격출력파싱(r.stdout, ['CN', 'US', 'MN']);
  assert.deepEqual([[...p.완료.keys()], [...p.건너뜀], [...p.실패]], [['MN'], ['US'], ['CN']], r.stdout);
  assert.equal(p.완료.get('MN').bytes, 4);
  assert.deepEqual(fs.readFileSync(path.join(일, 'calls.txt'), 'utf8').trim().split('\n'), ['bundle', 'compositions', 'render', 'render']);
  assert.equal(fs.existsSync(path.join(일, '.active.pid')), false);
});

test('원격출력파싱: 표식만 읽고, 잘린 줄 · 부르지 않은 키 · 꼴이 다른 줄은 버린다', () => {
  const p = 원격출력파싱(`잡음\n@@KEY_OK MN ${해시} 123\r\n@@KEY_SKIP US\n@@KEY_FAIL CN\n x @@KEY_OK VN ${해시} 5\n@@KEY_OK UZ abc 5\n@@KEY_OK TH ${해시} 0\n@@KEY_OK JP ${해시} 9\n@@KEY_OK EN ${해시} 12`, ['MN', 'US', 'CN', 'EN', 'TH']);
  assert.deepEqual([...p.완료], [['MN', { sha256: 해시, bytes: 123 }]]);
  assert.deepEqual([...p.건너뜀], ['US']);
  assert.deepEqual([...p.실패], ['CN']);
  assert.equal(원격출력파싱(undefined).완료.size, 0);
});

function 가짜판(t, 키들 = ['CN', 'MN', 'US']) {
  const d = 임시폴더(t);
  const 편 = path.join(d, 'docs', '마케팅', 'LAB_시험');
  const 판본 = path.join(편, 'remotion', 'src', '판본');
  fs.mkdirSync(판본, { recursive: true });
  fs.mkdirSync(path.join(d, 'tools', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(d, 'tools', '음량마감.mjs'), '');
  fs.writeFileSync(path.join(d, 'tools', 'lib', '판본잇기.js'), "const fs=require('fs'),path=require('path');module.exports={있나:()=>false,자산지문:(편)=>({지문:fs.readFileSync(path.join(편,'자산'),'utf8'),수:1})};");
  fs.writeFileSync(path.join(편, '자산'), '1');
  fs.writeFileSync(path.join(편, '판본렌더.mjs'), "const 편 = { 접두: 'm1', 판본폴더: 'remotion/src/판본' };\n");
  for (const k of 키들) fs.writeFileSync(path.join(판본, `${k}.json`), JSON.stringify({ lang: k, coverAt: 1, font: "'Inter Tight', 'SUIT', sans-serif" }));
  const 호출 = { 로컬: [], 마감: [], 명령: [], 회수: [], 전송: 0 };
  const 덧 = {
    일꾼서버: { 주소얻기: async () => '주소' },
    일꾼렌더: {
      원격비활성까닭: () => null,
      프로젝트전송: async () => { 호출.전송++; },
      원격캐시사용여부: () => true,
      원격실행: (주소, 명령) => { 호출.명령.push(명령); return { status: 0, stdout: 명령 === 'bash -s' ? 키들.map((k) => `@@KEY_OK ${k} ${해시} 4\n`).join('') : '', stderr: '' }; },
      결과회수: async (주소, 원격, 로컬) => { 호출.회수.push(원격); fs.mkdirSync(path.dirname(로컬), { recursive: true }); fs.writeFileSync(로컬, 'DATA'); },
    },
    로컬실행: (편폴더, 인자) => { 호출.로컬.push(인자); return 0; },
    마감: async (판, 값) => { 호출.마감.push(값.키); return null; },
  };
  조용히(t);
  return { 편, 판본, 호출, 덧 };
}
const 정리됨 = (호출) => /rm -rf "\$d"$/.test(호출.명령.at(-1));

test('실행: 전부 — 한 번 올려 키마다 받고 마감하며 작업 폴더를 치운다', async (t) => {
  const { 편, 호출, 덧 } = 가짜판(t);
  assert.equal(await 실행([편, '전부'], 덧), 0);
  assert.equal(호출.전송, 1);
  assert.deepEqual(호출.마감, ['CN', 'MN', 'US']);
  assert.deepEqual(호출.로컬, []);
  assert.match(호출.회수[1], /^\/home\/runner\/render-jobs\/v-[0-9]+-[0-9a-f]{6}\/out\/판본_MN\.mp4$/);
  assert.ok(정리됨(호출));
});

test('실행: --확인 · --표지만 · --로컬만 · 서버 끔 · 설정 못 읽음은 곧바로 로컬이고 종료 코드를 그대로 돌려준다', async (t) => {
  const { 편, 호출, 덧 } = 가짜판(t);
  덧.로컬실행 = (_, 인자) => { 호출.로컬.push(인자); return 7; };
  assert.equal(await 실행([편, 'MN', '--확인'], 덧), 7);
  assert.equal(await 실행([편, 'MN', '--표지만'], 덧), 7);
  assert.equal(await 실행([편, 'MN', '--로컬만', '--동시', '8'], 덧), 7);
  덧.일꾼렌더.원격비활성까닭 = () => 'SYNK_일꾼=끔';
  assert.equal(await 실행([편, 'MN'], 덧), 7);
  덧.일꾼렌더.원격비활성까닭 = () => null;
  fs.writeFileSync(path.join(편, '판본렌더.mjs'), 'const 편 = 없음;');
  assert.equal(await 실행([편, 'mn'], 덧), 7);
  assert.deepEqual(호출.로컬, [['MN', '--확인'], ['MN', '--표지만'], ['MN'], ['MN'], ['mn']]);
  assert.equal(호출.전송, 0);
});

test('실행: 서버를 못 켜면 모두, 도중에 끊기거나 회수가 깨지면 남은 키만 로컬로 잇는다', async (t) => {
  const { 편, 호출, 덧 } = 가짜판(t);
  const 켜기 = 덧.일꾼서버.주소얻기;
  덧.일꾼서버.주소얻기 = async () => null;
  assert.equal(await 실행([편, '전부'], 덧), 0);
  assert.deepEqual(호출.로컬.pop(), ['CN', 'MN', 'US']);
  덧.일꾼서버.주소얻기 = 켜기;
  const 원격 = 덧.일꾼렌더.원격실행;
  덧.일꾼렌더.원격실행 = (a, 명령) => { 원격(a, 명령); return 명령 === 'bash -s' ? { status: 255, stdout: `@@KEY_OK MN ${해시} 4\n@@KEY_SKIP US\n`, stderr: '' } : { status: 0 }; };
  assert.equal(await 실행([편, '전부'], 덧), 0);
  assert.deepEqual(호출.마감, ['MN']);
  assert.deepEqual(호출.로컬.pop(), ['CN']);
  assert.ok(정리됨(호출));
  덧.일꾼렌더.원격실행 = 원격;
  const 회수 = 덧.일꾼렌더.결과회수;
  덧.일꾼렌더.결과회수 = async (a, 길, ...b) => { if (길.includes('판본_US')) throw new Error('무결성 불일치'); return 회수(a, 길, ...b); };
  assert.equal(await 실행([편, '전부'], 덧), 0);
  assert.deepEqual(호출.로컬.pop(), ['US']);
});

const 윈도우글 = (판본, k) => fs.writeFileSync(path.join(판본, `${k}.json`), JSON.stringify({ lang: k, coverAt: 1, font: "'Inter Tight', 'Microsoft YaHei', sans-serif" }));

test('실행: 모두 윈도우 글꼴이면 서버를 켜지 않고 이 PC에서 굽는다', async (t) => {
  const { 편, 판본, 호출, 덧 } = 가짜판(t);
  for (const k of ['CN', 'MN', 'US']) 윈도우글(판본, k);
  덧.일꾼서버.주소얻기 = async () => assert.fail('서버를 켰다');
  덧.로컬실행 = (_, 인자) => { 호출.로컬.push(인자); return 5; };
  assert.equal(await 실행([편, '전부'], 덧), 5);
  assert.deepEqual([호출.로컬, 호출.전송, 호출.명령], [[['CN', 'MN', 'US']], 0, []]);
});

test('실행: 섞이면 서버 키만 서버에서 굽고, 윈도우 글꼴 키와 실패한 서버 키는 정리 뒤 한 번에 이 PC에서 굽는다', async (t) => {
  const { 편, 판본, 호출, 덧 } = 가짜판(t);
  윈도우글(판본, 'CN');
  let 스크립트 = '';
  const 원격 = 덧.일꾼렌더.원격실행;
  덧.일꾼렌더.원격실행 = (a, 명령, o) => { if (명령 === 'bash -s') 스크립트 = o.input; return 원격(a, 명령, o); };
  덧.로컬실행 = (_, 인자) => { assert.ok(정리됨(호출)); 호출.로컬.push(인자); return 0; };
  assert.equal(await 실행([편, '전부'], 덧), 0);
  assert.deepEqual([호출.마감, 호출.로컬.pop()], [['MN', 'US'], ['CN']]);
  assert.doesNotMatch(스크립트, /m1-CN/);
  assert.match(스크립트, /m1-MN/);
  assert.ok(console.error.mock.calls.some((c) => /글꼴.*1개\(CN\)/.test(c.arguments[0])));
  덧.일꾼렌더.원격실행 = (a, 명령) => { 원격(a, 명령); return 명령 === 'bash -s' ? { status: 0, stdout: `@@KEY_OK MN ${해시} 4\n@@KEY_FAIL US\n`, stderr: '' } : { status: 0 }; };
  assert.equal(await 실행([편, '전부'], 덧), 0);
  assert.deepEqual(호출.로컬.pop(), ['CN', 'US']);
  덧.일꾼렌더.원격실행 = 원격;
  덧.마감 = async () => '음량 마감 미통과';
  assert.equal(await 실행([편, '전부'], 덧), 1, '서버 쪽 실패는 이 PC 성공에 묻히지 않는다');
  assert.deepEqual(호출.로컬.pop(), ['CN']);
});

test('실행: 굽는 사이 공용 자산만 바뀌면 경고 한 번 하고 올린 때 지문으로 마감한다', async (t) => {
  const { 편, 호출, 덧 } = 가짜판(t);
  const 회수 = 덧.일꾼렌더.결과회수;
  덧.일꾼렌더.결과회수 = async (...a) => { await 회수(...a); fs.writeFileSync(path.join(편, '자산'), '2'); };
  덧.마감 = async (판, 값) => { 호출.마감.push(`${값.키}${값.자산.지문}`); return null; };
  assert.equal(await 실행([편, '전부'], 덧), 0);
  assert.deepEqual([호출.마감, 호출.로컬], [['CN1', 'MN1', 'US1'], []]);
  assert.equal(console.error.mock.calls.filter((c) => /경고/.test(c.arguments[0])).length, 1);
});

test('실행: 굽는 사이 원천이 바뀐 판은 쓰지 않고, 마감 실패는 1로 끝난다', async (t) => {
  const { 편, 판본, 호출, 덧 } = 가짜판(t, ['MN', 'US']);
  const 회수 = 덧.일꾼렌더.결과회수;
  덧.일꾼렌더.결과회수 = async (...a) => { await 회수(...a); fs.writeFileSync(path.join(판본, 'US.json'), '{"lang":"새 글"}'); };
  assert.equal(await 실행([편, '전부'], 덧), 1);
  assert.deepEqual([호출.마감, 호출.로컬], [['MN'], []]);
  덧.일꾼렌더.결과회수 = 회수;
  덧.일꾼렌더.프로젝트전송 = async () => { fs.writeFileSync(path.join(편, '자산'), '2'); };
  assert.equal(await 실행([편, '전부'], 덧), 1);
  assert.deepEqual([호출.마감, 호출.로컬], [['MN'], []], '올리는 사이 자산이 바뀌면 렌더하지 않는다');
  assert.ok(정리됨(호출));
  덧.일꾼렌더.프로젝트전송 = async () => {};
  덧.마감 = async () => '음량 마감 미통과';
  assert.equal(await 실행([편, 'MN'], 덧), 1);
  assert.deepEqual(호출.로컬, []);
});

test('실행: 받은 원본은 작업마다 다른 이름이고, 성공하면 참고용으로 남기며 실패하면 지운다', async (t) => {
  const { 편, 호출, 덧 } = 가짜판(t, ['MN']);
  const out = path.join(편, 'remotion', 'out');
  const 길들 = [];
  덧.마감 = async (판, 값) => { 길들.push(값.날것); assert.equal(fs.readFileSync(값.날것, 'utf8'), 'DATA'); assert.equal(값.pack.lang, 'MN'); return 길들.length < 3 ? null : '실패'; };
  assert.equal(await 실행([편, 'MN'], 덧), 0);
  assert.equal(await 실행([편, 'MN'], 덧), 0);
  assert.notEqual(길들[0], 길들[1]);
  for (const 길 of 길들) assert.match(path.basename(길), /^판본_MN\.v-\d+-[0-9a-f]{6}\.tmp\.mp4$/);
  assert.deepEqual(fs.readdirSync(out).sort(), ['판본_MN.log', '판본_MN.mp4']);
  fs.writeFileSync(path.join(out, '판본_MN.mp4'), 'OLD');
  assert.equal(await 실행([편, 'MN'], 덧), 1);
  assert.equal(fs.readFileSync(path.join(out, '판본_MN.mp4'), 'utf8'), 'OLD');
  assert.deepEqual(fs.readdirSync(out).sort(), ['판본_MN.log', '판본_MN.mp4']);
  assert.deepEqual(호출.로컬, []);
});

// ── 마감하기 — 음량마감 · ffprobe · ffmpeg만 가짜로 바꾸고 파일은 진짜로 쓴다
const 해시내기 = (x) => crypto.createHash('sha256').update(x).digest('hex');
const 게시셋 = ['cover.png', 'video.mp4', '렌더.json'];
function 마감판(t, { 비트 = 9e6, 표지코드 = 0, 비트코드 = 0, 음량 = null, ffprobe깨짐 = false } = {}) {
  const 뿌리 = 임시폴더(t);
  const 여기 = path.join(뿌리, 'docs', '마케팅', 'LAB_시험');
  const 글파일 = path.join(여기, 'remotion', 'src', '판본', 'MN.json');
  fs.mkdirSync(path.dirname(글파일), { recursive: true });
  fs.mkdirSync(path.join(뿌리, 'tools'));
  fs.writeFileSync(path.join(뿌리, 'tools', '음량마감.mjs'), 'export const measure = async () => ({ I: -14.5, peak: -2 });');
  const pack = { lang: 'mn', coverAt: 2.5 };
  fs.writeFileSync(글파일, JSON.stringify(pack));
  const 날것 = path.join(여기, '날것.mp4'), 로그 = path.join(여기, '로그.log');
  fs.writeFileSync(날것, '날것');
  fs.writeFileSync(로그, '');
  const 폴더 = path.join(여기, '게시', '판본', 'MN');
  const 부름 = [];
  let 구운비트 = 비트;
  const 자식실행 = async (cmd, args) => {
    const 끝 = args.at(-1);
    if (cmd === process.execPath) {
      부름.push('음량');
      if (음량) return 음량(args[2]);
      fs.writeFileSync(args[2], '새 영상');
      return { code: 0, out: JSON.stringify({ ok: true, written: true, after: { I: -14.5, peak: -2 } }) };
    }
    if (cmd === 'ffprobe') return { code: 0, out: ffprobe깨짐 ? '깨짐' : JSON.stringify({ streams: [{ codec_type: 'video', bit_rate: 구운비트, nb_frames: 300 }, { codec_type: 'audio', bit_rate: 384000 }], format: { duration: '10' } }) };
    const 종류 = args.includes('twoloop') ? 'aac' : args.includes('libx264') ? 'cbr' : '표지';
    부름.push(종류);
    fs.writeFileSync(끝, 종류 === 'cbr' ? 'CBR 영상' : `새 ${종류}`); // 실패해도 반쯤 쓴 파일이 남은 상황
    if (종류 === '표지') { assert.equal(args[args.indexOf('-vf') + 1], `select=eq(n\\,${Math.round(pack.coverAt * 30)})`); assert.notEqual(path.basename(args[args.indexOf('-i') + 1]), 'video.mp4'); return { code: 표지코드, out: '' }; }
    if (종류 === 'cbr') { if (!비트코드) 구운비트 = 1e7; return { code: 비트코드, out: '' }; }
    return { code: 0, out: '' };
  };
  const 판 = { 편: { 접두: 'm1' }, 여기, 뿌리, 잇기: { 있나: () => false }, 글파일: () => 글파일, rel: (p) => path.relative(뿌리, p).split(path.sep).join('/'), 자식실행 };
  const 값 = { 키: 'MN', 글지문: 해시내기(JSON.stringify(pack)), pack, 자산: { 지문: 'b'.repeat(64), 수: 3 }, 인사: null, 인사켜짐: 0, 날것, 로그, t0: Date.now() };
  조용히(t);
  const 옛판 = () => { fs.mkdirSync(폴더, { recursive: true }); for (const f of 게시셋) fs.writeFileSync(path.join(폴더, f), `옛 ${f}`); };
  const 옛그대로 = (말) => { assert.deepEqual(fs.readdirSync(폴더).sort(), 게시셋, `${말}: 임시 파일 없음`); for (const f of 게시셋) assert.equal(fs.readFileSync(path.join(폴더, f), 'utf8'), `옛 ${f}`, `${말}: ${f}`); };
  return { 판, 값, 폴더, 글파일, 부름, 옛판, 옛그대로 };
}

test('마감하기: 세 파일을 만들고 렌더.json에 필수 칸과 실제 지문을 적는다', async (t) => {
  for (const [비트, 내용, 순서] of [[9e6, '새 영상', ['음량', '표지']], [5e6, 'CBR 영상', ['음량', 'cbr', '표지']]]) {
    const { 판, 값, 폴더, 부름, 옛판 } = 마감판(t, { 비트 });
    if (비트 === 5e6) 옛판(); // 있던 판을 덮는 길도 본다
    assert.equal(await 마감하기(판, 값), null);
    assert.deepEqual(부름, 순서);
    assert.deepEqual(fs.readdirSync(폴더).sort(), 게시셋);
    assert.equal(fs.readFileSync(path.join(폴더, 'video.mp4'), 'utf8'), 내용);
    assert.equal(fs.readFileSync(path.join(폴더, 'cover.png'), 'utf8'), '새 표지');
    const j = JSON.parse(fs.readFileSync(path.join(폴더, '렌더.json'), 'utf8'));
    for (const k of ['판본', '컴포지션', '언어', '글', '글sha256', '영상', '표지', '표지초', '돌림판본', '음량', '영상sha256', '자산sha256', '표지프레임', '시각']) assert.ok(j[k] !== undefined && j[k] !== null, k);
    assert.deepEqual([j.판본, j.컴포지션, j.언어, j.글sha256, j.표지초, j.표지프레임, j.영상sha256, j.자산sha256], ['MN', 'm1-MN', 'mn', 값.글지문, 2.5, 75, 해시내기(내용), 값.자산.지문]);
    assert.match(j.영상, /게시\/판본\/MN\/video\.mp4$/);
    assert.match(j.표지, /게시\/판본\/MN\/cover\.png$/);
  }
});

test('마감하기: 어느 단계에서 실패해도 있던 세 파일은 그대로이고 임시 파일이 남지 않는다', async (t) => {
  const 미통과 = (길) => { fs.writeFileSync(길, '작은 소리'); return { code: 1, out: '{}' }; };
  for (const [말, 옵션, 까닭] of [['표지', { 표지코드: 1 }, /^표지 실패/], ['CBR 뒤 표지', { 비트: 5e6, 표지코드: 1 }, /^표지 실패/], ['CBR', { 비트: 5e6, 비트코드: 1 }, /고정 10Mbps/], ['음량', { 음량: 미통과 }, /음량 마감 미통과/]]) {
    const { 판, 값, 옛판, 옛그대로 } = 마감판(t, 옵션);
    옛판();
    assert.match(await 마감하기(판, 값), 까닭, 말);
    옛그대로(말);
  }
  const 깨짐 = 마감판(t, { ffprobe깨짐: true });
  깨짐.옛판();
  await assert.rejects(마감하기(깨짐.판, 깨짐.값), SyntaxError);
  깨짐.옛그대로('ffprobe 깨짐');
});

test('마감하기: 마지막 교체가 도중에 실패하면 이미 바꾼 파일도 되돌린다', async (t) => {
  const { 판, 값, 옛판, 옛그대로 } = 마감판(t);
  옛판();
  const 진짜 = fs.renameSync;
  t.mock.method(fs, 'renameSync', (a, b) => { if (path.basename(b) === '렌더.json') throw new Error('잠김'); return 진짜(a, b); });
  await assert.rejects(마감하기(판, 값), /잠김/);
  옛그대로('교체');
});

test('마감하기: AAC를 다시 담는 길도 임시 파일에서 하고 치운다', async (t) => {
  const { 판, 값, 폴더, 부름 } = 마감판(t, { 음량: (길) => {
    const 검토 = path.join(path.dirname(길), '음량마감-검토-x');
    fs.mkdirSync(검토, { recursive: true });
    fs.writeFileSync(path.join(검토, 'v.mp4'), '검토본');
    return { code: 1, out: JSON.stringify({ ok: false, written: false, after: { I: -14.5, peak: -2 }, window: [-15, -14], ceiling: -1.2, bitrate: { ok: false, actualBps: 1 }, reviewPath: path.join(검토, 'v.mp4') }) };
  } });
  assert.equal(await 마감하기(판, 값), null);
  assert.deepEqual(부름, ['음량', 'aac', '표지']);
  assert.equal(fs.readFileSync(path.join(폴더, 'video.mp4'), 'utf8'), '새 aac');
  assert.deepEqual(fs.readdirSync(폴더).sort(), 게시셋);
});

/** 음량 마감이 도는 때에 일을 하나 끼운다. */
const 음량중에 = (일) => async (길) => {
  await 일();
  fs.writeFileSync(길, '새 영상');
  return { code: 0, out: JSON.stringify({ ok: true, written: true, after: { I: -14.5, peak: -2 } }) };
};

test('마감하기: 음량 마감 중 판본 글이 바뀌거나 없어지면 게시하지 않고 옛 세 파일을 지킨다', async (t) => {
  const 글 = (f) => fs.writeFileSync(f, JSON.stringify({ lang: 'mn', coverAt: 9 }));
  const 폴더로 = (f) => { fs.rmSync(f); fs.mkdirSync(f); };
  for (const [말, 바꾸기, 까닭] of [['바꿈', 글, /판본 글\(MN\.json\)이 바뀌었다 — 게시하지 않았다/], ['지움', (f) => fs.rmSync(f), /판본 글\(MN\.json\)이 바뀌었다/], ['못 읽음', 폴더로, /다시 읽지 못했다/]]) {
    let 하네스;
    하네스 = 마감판(t, { 음량: 음량중에(() => 바꾸기(하네스.글파일)) });
    하네스.옛판();
    assert.match(await 마감하기(하네스.판, 하네스.값), 까닭, 말);
    assert.deepEqual(하네스.부름, ['음량', '표지'], 말);
    하네스.옛그대로(말);
  }
});

test('마감하기: 시작 전에 글이 바뀌거나 없어졌으면 아무것도 돌리지 않고 같은 까닭을 돌려준다', async (t) => {
  for (const 바꾸기 of [(f) => fs.writeFileSync(f, '{"lang":"xx"}'), (f) => fs.rmSync(f)]) {
    const { 판, 값, 글파일, 부름, 옛판, 옛그대로 } = 마감판(t);
    옛판();
    판.잇기 = { 있나: () => true, 지도읽기: () => ({ 지도: {} }), 인사초: () => 0, 돌림판본: () => { throw new Error('글 없음'); } };
    바꾸기(글파일);
    assert.match(await 마감하기(판, 값), /판본 글\(MN\.json\)이 바뀌었다/);
    assert.deepEqual(부름, []);
    옛그대로('시작 전');
  }
});

test('마감하기: 첫 확인 뒤 돌림판본을 읽는 사이 글이 없어져도 던지지 않고 까닭을 돌려준다', async (t) => {
  const { 판, 값, 글파일, 부름, 옛판, 옛그대로 } = 마감판(t);
  옛판();
  판.잇기 = { 있나: () => true, 지도읽기: () => ({ 지도: {} }), 인사초: () => 0, 돌림판본: () => { fs.rmSync(글파일); return JSON.parse(fs.readFileSync(글파일, 'utf8')); } };
  assert.match(await 마감하기(판, 값), /판본 글\(MN\.json\)이 바뀌었다/);
  assert.deepEqual(부름, []);
  옛그대로('돌림판본');
});

// 진짜 판본잇기로 인사가 켜진 편을 만든다
const 판본잇기 = createRequire(import.meta.url)('../tools/lib/판본잇기.js');
function 인사마감판(t, 일 = () => {}) {
  const h = 마감판(t, { 음량: 음량중에(() => 일(h)) });
  const 인사폴더 = path.join(h.판.여기, 'remotion', 'public', 'greet');
  fs.mkdirSync(인사폴더, { recursive: true });
  h.인사파일 = path.join(인사폴더, 'MN.mp3');
  h.지도파일 = path.join(h.판.여기, '판본지도.json');
  fs.writeFileSync(h.인사파일, '인사 목소리');
  fs.writeFileSync(path.join(인사폴더, 'MN.png'), '인사 그림');
  h.지도 = { 꼴: '판본지도/1', 틀: '이야기', 판본폴더: 'remotion/src/판본', 줄: [{ id: '첫줄', 칸: '머리', 값: 'hook' }], 인사: { 켬: 'hello', 초: 1, 자산: 'remotion/public/greet', 줄: [{ id: '인사', 칸: '진행', 값: 'hello' }] } };
  fs.writeFileSync(h.지도파일, JSON.stringify(h.지도));
  Object.assign(h.값.pack, { hook: '안녕', hello: '안녕하세요' });
  const 글 = JSON.stringify(h.값.pack);
  fs.writeFileSync(h.글파일, 글);
  h.판.잇기 = 판본잇기;
  Object.assign(h.값, { 글지문: 해시내기(글), 인사: 판본잇기.인사지문(h.판.여기, h.지도, 'MN'), 인사켜짐: 1 });
  h.옛판();
  return h;
}

test('마감하기: 인사가 그대로면 게시하고, 음량 마감 중 인사 파일 · 지도가 바뀌거나 없어지면 게시하지 않는다', async (t) => {
  const 그대로 = 인사마감판(t);
  assert.equal(await 마감하기(그대로.판, 그대로.값), null);
  const j = JSON.parse(fs.readFileSync(path.join(그대로.폴더, '렌더.json'), 'utf8'));
  assert.deepEqual([j.인사sha256, j.인사초], [그대로.값.인사.지문, 1]);
  const 인사끔 = (h) => { const { 인사, ...나머지 } = h.지도; fs.writeFileSync(h.지도파일, JSON.stringify(나머지)); };
  for (const [말, 일, 까닭] of [
    ['바이트 바꿈', (h) => fs.writeFileSync(h.인사파일, '다른 목소리'), /인사 그림 · 목소리\(MN\)가 바뀌었다/],
    ['하나 지움', (h) => fs.rmSync(h.인사파일), /인사 그림 · 목소리\(MN\)가 바뀌었다/],
    ['모두 지움', (h) => fs.rmSync(path.dirname(h.인사파일), { recursive: true }), /인사\(MN\)를 확인하지 못했다/],
    ['지도 지움', (h) => fs.rmSync(h.지도파일), /판본지도\.json이 없어졌다/],
    ['지도 깨짐', (h) => fs.writeFileSync(h.지도파일, '{'), /다시 읽지 못했다/],
    ['지도에서 인사 끔', 인사끔, /인사 그림 · 목소리\(MN\)가 바뀌었다/],
  ]) {
    const h = 인사마감판(t, 일);
    assert.match(await 마감하기(h.판, h.값), 까닭, 말);
    assert.deepEqual(h.부름, ['음량', '표지'], 말);
    h.옛그대로(말);
  }
});

// ── 게시 잠금 — OS 커널 배타 잠금(SQLite)
const 잠금자리 = (h) => path.join(h.판.여기, '게시', '판본', '.publish.MN.lock.sqlite');
const 세션 = (h, 이름) => ({ ...h.판, 자식실행: async (cmd, args, o) => {
  const r = await h.판.자식실행(cmd, args, o);
  if (cmd === process.execPath) fs.writeFileSync(args[2], `${이름} 영상`);
  else if (cmd === 'ffmpeg') fs.writeFileSync(args.at(-1), `${이름} 표지`);
  return r;
} });
const 한세트 = (폴더, 이름) => {
  assert.deepEqual(fs.readdirSync(폴더).sort(), 게시셋, '잠금 · 임시 파일 없음');
  assert.equal(fs.readFileSync(path.join(폴더, 'video.mp4'), 'utf8'), `${이름} 영상`);
  assert.equal(fs.readFileSync(path.join(폴더, 'cover.png'), 'utf8'), `${이름} 표지`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(폴더, '렌더.json'), 'utf8')).영상sha256, 해시내기(`${이름} 영상`));
};
/** 다른 프로세스가 배타 잠금을 쥔 채 살아 있게 한다. 끝내기()는 SIGKILL로 죽이고 다 죽을 때까지 기다린다. */
async function 남이쥠(잠금파일) {
  fs.mkdirSync(path.dirname(잠금파일), { recursive: true });
  const 글 = `import { DatabaseSync } from 'node:sqlite'; globalThis.db = new DatabaseSync(${JSON.stringify(잠금파일)}); db.exec('BEGIN EXCLUSIVE'); console.log('쥠'); setInterval(() => db.isTransaction, 1000);`;
  const 자식 = spawn(process.execPath, ['--input-type=module', '-e', 글], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const 죽음 = new Promise((r) => { 자식.once('exit', r); });
  let 오류 = '';
  자식.stderr.on('data', (x) => { 오류 += x; });
  await new Promise((r, 실패) => {
    자식.stdout.once('data', r);
    자식.once('error', 실패);
    죽음.then(() => 실패(new Error(`잠금을 쥐기 전에 죽었다: ${오류}`)));
  });
  return { 자식, 끝내기: () => { 자식.kill('SIGKILL'); return 죽음; } };
}

test('게시잠금으로: 같은 프로세스에서 한 번에 하나만 돌고, 던져도 풀며, 안 풀리면 시간 초과로 던진다', async (t) => {
  const 잠금 = path.join(임시폴더(t), '게시', '판본', '.publish.MN.lock.sqlite');
  let 안 = 0, 가장 = 0, 모두 = 0;
  await Promise.all([1, 2, 3, 4].map(() => 게시잠금으로(잠금, async () => {
    가장 = Math.max(가장, ++안);
    모두++;
    await new Promise((r) => setTimeout(r, 20));
    안--;
  })));
  assert.deepEqual([가장, 모두], [1, 4]);
  await assert.rejects(게시잠금으로(잠금, () => { throw new Error('안에서'); }), /안에서/);
  assert.equal(await 게시잠금으로(잠금, () => '다시 잡음', { 최대대기ms: 0 }), '다시 잡음');
  let 풀기;
  const 잡음 = 게시잠금으로(잠금, () => new Promise((r) => { 풀기 = r; }));
  await assert.rejects(게시잠금으로(잠금, () => assert.fail('돌면 안 된다'), { 최대대기ms: 150 }), /게시 잠금을 150ms 안에 못 잡았다/);
  풀기();
  await 잡음;
  assert.equal(await 게시잠금으로(잠금, () => 7, { 최대대기ms: 0 }), 7, '시간 초과한 호출이 줄을 막지 않는다');
  assert.ok(fs.existsSync(잠금), '잠금 파일은 지우지 않는다');
});

test('마감하기: 잠금을 기다리는 두 마감은 차례로 교체하고 세 파일은 한 세션의 것이다', async (t) => {
  const h = 마감판(t);
  h.옛판();
  const 순서 = [];
  const 진짜 = fs.renameSync;
  t.mock.method(fs, 'renameSync', (a, b) => {
    const 이름 = path.basename(b);
    if (path.dirname(b) === h.폴더 && 게시셋.includes(이름)) {
      if (이름 === 'video.mp4') 순서.push(fs.readFileSync(a, 'utf8')[0]);
      순서.push(이름);
    }
    return 진짜(a, b);
  });
  let 풀기;
  const 잡음 = 게시잠금으로(잠금자리(h), () => new Promise((r) => { 풀기 = r; }));
  const 둘 = Promise.all(['A', 'B'].map((이름) => 마감하기(세션(h, 이름), h.값)));
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(순서, [], '잠긴 동안에는 바꾸지 않는다');
  for (const f of 게시셋) assert.equal(fs.readFileSync(path.join(h.폴더, f), 'utf8'), `옛 ${f}`);
  풀기();
  await 잡음;
  assert.deepEqual(await 둘, [null, null]);
  const 차례 = ['video.mp4', 'cover.png', '렌더.json'];
  assert.deepEqual(순서, [순서[0], ...차례, 순서[4], ...차례]);
  assert.deepEqual([순서[0], 순서[4]].sort(), ['A', 'B']);
  한세트(h.폴더, 순서[4]);
});

test('마감하기: 한 세션이 교체하는 도중에는 다른 프로세스가 끼어들지 못한다', async (t) => {
  const h = 마감판(t);
  h.옛판();
  const 모듈 = pathToFileURL(path.join(뿌리, 'tools', '일꾼판본렌더.mjs')).href;
  const 글 = `const { 게시잠금으로 } = await import(${JSON.stringify(모듈)}); try { await 게시잠금으로(${JSON.stringify(잠금자리(h))}, () => {}, { 최대대기ms: 150 }); process.exitCode = 5; } catch (e) { console.log(e.message); process.exitCode = 3; }`;
  const 끼어들기 = () => spawnSync(process.execPath, ['--input-type=module', '-e', 글], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  const 진짜 = fs.renameSync;
  const 남들 = [];
  t.mock.method(fs, 'renameSync', (a, b) => {
    const r = 진짜(a, b);
    if (path.dirname(b) === h.폴더 && 게시셋.includes(path.basename(b))) 남들.push(끼어들기());
    return r;
  });
  assert.equal(await 마감하기(세션(h, 'A'), h.값), null);
  assert.equal(남들.length, 3);
  for (const 남 of 남들) {
    assert.equal(남.status, 3, 남.stderr);
    assert.match(남.stdout, /게시 잠금을 150ms 안에 못 잡았다\(.* · SQLITE_BUSY\)/);
  }
  한세트(h.폴더, 'A');
  assert.equal(끼어들기().status, 5, '교체가 끝나면 잡힌다');
});

test('마감하기: 살아 있는 프로세스가 쥔 잠금은 아무리 오래돼도 빼앗지 않고 옛 세 파일을 지킨다', async (t) => {
  const h = 마감판(t);
  h.옛판();
  const 남 = await 남이쥠(잠금자리(h));
  try {
    const 어제 = new Date(Date.now() - 86400000);
    fs.utimesSync(잠금자리(h), 어제, 어제);
    for (let i = 0; i < 2; i++) {
      await assert.rejects(마감하기({ ...h.판, 잠금옵션: { 최대대기ms: 200 } }, h.값), /게시 잠금을 200ms 안에 못 잡았다\(.* · SQLITE_BUSY\)/);
      h.옛그대로('남이 쥠');
    }
    assert.equal(남.자식.exitCode, null, '보유자는 살아 있다');
  } finally { await 남.끝내기(); }
});

test('마감하기: 잠금을 쥔 프로세스가 SIGKILL로 죽으면 OS가 곧바로 풀어 게시한다', async (t) => {
  for (const 먼저기다림 of [false, true]) {
    const h = 마감판(t);
    h.옛판();
    const 남 = await 남이쥠(잠금자리(h));
    let 마감;
    try {
      await assert.rejects(게시잠금으로(잠금자리(h), () => assert.fail('돌면 안 된다'), { 최대대기ms: 100 }), /못 잡았다/);
      if (먼저기다림) {
        마감 = 마감하기({ ...세션(h, 'A'), 잠금옵션: { 최대대기ms: 10000 } }, h.값);
        await new Promise((r) => setTimeout(r, 200));
        for (const f of 게시셋) assert.equal(fs.readFileSync(path.join(h.폴더, f), 'utf8'), `옛 ${f}`);
      }
    } finally { await 남.끝내기(); }
    마감 ??= 마감하기({ ...세션(h, 'A'), 잠금옵션: { 최대대기ms: 3000 } }, h.값);
    assert.equal(await 마감, null);
    한세트(h.폴더, 'A');
  }
});

test('마감하기: 잠금 파일이 깨졌으면 건너뛰지 않고 던지며 옛 세 파일을 지킨다', async (t) => {
  for (const 쓰레기 of ['SQLite가 아닌 글', 'x'.repeat(8192)]) {
    const h = 마감판(t);
    h.옛판();
    fs.writeFileSync(잠금자리(h), 쓰레기);
    const t0 = Date.now();
    await assert.rejects(마감하기(h.판, h.값), /not a database/);
    assert.ok(Date.now() - t0 < 10000, '기다리지 않고 바로 던진다');
    assert.equal(fs.readFileSync(잠금자리(h), 'utf8'), 쓰레기);
    h.옛그대로('깨진 잠금');
  }
});

test('마감하기: 잠금 파일이 읽기 전용이면 잠금 없이 지나가지 않고 던지며 옛 세 파일을 지킨다', async (t) => {
  const h = 마감판(t);
  h.옛판();
  const 잠금 = 잠금자리(h);
  fs.writeFileSync(잠금, '');
  fs.chmodSync(잠금, 0o444);
  try {
    // Linux root(CAP_DAC_OVERRIDE) 환경에서는 0444도 쓰기가 열리므로 실제 쓰기 불가일 때만 검증한다
    let 쓰기가능 = false;
    try { fs.closeSync(fs.openSync(잠금, 'a+')); 쓰기가능 = true; } catch { /* 쓰기 불가 확인됨 */ }
    if (쓰기가능) return t.skip('현재 권한에서는 0444 잠금 파일에도 쓰기가 허용된다(root/CAP_DAC_OVERRIDE)');
    await assert.rejects(마감하기(h.판, h.값), /readonly/i);
    h.옛그대로('읽기 전용 잠금');
  } finally {
    fs.chmodSync(잠금, 0o666);
  }
});

test('시험 도우미: 한 시험에서 여러 번 불러도 끝나면 console 모의가 남지 않는다', async (t) => {
  const 원래 = [console.log, console.error];
  await t.test('겹쳐 부르기', (t2) => {
    마감판(t2); 마감판(t2); 가짜판(t2); 가짜판(t2);
    assert.ok(console.log.mock && console.error.mock);
  });
  assert.deepEqual([console.log.mock, console.error.mock], [undefined, undefined]);
  assert.ok(console.log === 원래[0] && console.error === 원래[1]);
});

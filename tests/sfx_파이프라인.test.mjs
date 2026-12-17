// SFX 파이프라인(Openverse 수집 · 네온 큐 검증 · ffmpeg 믹스) 단위 시험 — 네트워크 없이 모의 데이터로만 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import {
  라이선스정규화, 금지라이선스인가, 허용라이선스목록, 라이선스통과, 길이초, 후보거르기, 검색주소, 검색,
  받아오기, earshot결과읽기, 큐항목들, 라이선스장부합치기, 일괄, WAV변환명령, 받기, 라이선스증빙,
} from '../tools/sfx_오픈버스.mjs';
import {
  큐검증, 믹스계획, ffprobe정보읽기, 컷표요약, 지시문만들기, 매칭맵, 설계실행, SFX_QUEUE_SCHEMA, main as 설계CLI,
  소리악보요약, 사전갈래요약, 덕킹mix, 덕킹필터, me스템인자만들기, 판본큐맞추기, 샷목록읽기,
} from '../tools/sfx_네온설계.mjs';
import {
  사전읽기, 사전검증, 항목문제, 개인경로찾기, 갈래고르기, 큐매칭, 사전채우기, 리모션트랙만들기, 리모션복사계획, dB선형,
  보관폴더정하기, 쓸수있는항목, 항목파일확인, 매칭공개본, 리모션변환검증,
} from '../tools/sfx_사전.mjs';
import { spawnSync } from 'node:child_process';

const 결과 = (over) => ({ id: 'a1', title: 'Door', creator: 'kim', license: 'cc0', license_version: '1.0', url: 'https://x/a.mp3', duration: 1500, ...over });

// ─────────────── 라이선스

test('cc0와 pdm은 기본으로 통과한다', () => {
  assert.equal(라이선스통과(결과({ license: 'cc0' })), true);
  assert.equal(라이선스통과(결과({ license: 'pdm' })), true);
  assert.equal(라이선스통과(결과({ license: 'CC0' })), true);
});

test('NC · ND가 붙은 라이선스는 --by허용이어도 막는다', () => {
  for (const lic of ['by-nc', 'by-nd', 'by-nc-sa', 'by-nc-nd', 'nc', 'nd', 'CC BY-NC 4.0', 'BY_NC_SA']) {
    assert.equal(금지라이선스인가(lic), true, lic);
    assert.equal(라이선스통과(결과({ license: lic })), false, lic);
    assert.equal(라이선스통과(결과({ license: lic }), { by허용: true }), false, `${lic} + by허용`);
    assert.equal(라이선스통과(결과({ license: lic }), { 라이선스: `cc0,${lic}`, by허용: true }), false, `${lic} 직접 요청`);
  }
});

test('license_url이 NC 주소면 이름이 by여도 막는다', () => {
  assert.equal(라이선스통과(결과({ license: 'by', license_url: 'https://creativecommons.org/licenses/by-nc/3.0/' }), { by허용: true }), false);
});

test('--by허용 토글: 끄면 by를 막고 켜면 통과시킨다', () => {
  assert.equal(라이선스통과(결과({ license: 'by' })), false);
  assert.equal(라이선스통과(결과({ license: 'by' }), { by허용: true }), true);
  assert.deepEqual(허용라이선스목록(), ['cc0', 'pdm']);
  assert.deepEqual(허용라이선스목록({ by허용: true }), ['cc0', 'pdm', 'by']);
  assert.deepEqual(허용라이선스목록({ 라이선스: 'cc0,by,by-nc' }), ['cc0'], 'by허용 없이 by를 적어도 빼고, by-nc는 늘 뺀다');
  assert.equal(라이선스정규화('CC BY 4.0'), 'by');
  assert.equal(라이선스통과(결과({ license: 'by-sa' }), { by허용: true }), false, 'by-sa는 명시하지 않으면 받지 않는다');
});

test('검색 주소에 금지 라이선스가 실리지 않고 sound_effect · page_size가 붙는다', () => {
  const u = new URL(검색주소('door slam', { 라이선스: 'cc0,by-nc', by허용: true, page_size: 50 }));
  assert.equal(u.searchParams.get('license'), 'cc0,by');
  assert.equal(u.searchParams.get('category'), 'sound_effect');
  assert.equal(u.searchParams.get('page_size'), '20');
  assert.equal(u.searchParams.get('q'), 'door slam');
});

// ─────────────── 길이

test('duration(ms)과 duration_seconds(초)를 같은 초로 맞춘다', () => {
  assert.equal(길이초({ duration: 1500 }), 1.5);
  assert.equal(길이초({ duration: '2500' }), 2.5);
  assert.equal(길이초({ duration_seconds: 1.5 }), 1.5);
  assert.equal(길이초({ duration_seconds: 3, duration: 9999 }), 3, 'duration_seconds가 먼저');
  assert.equal(길이초({ duration: '00:03.5' }), 3.5);
  assert.equal(길이초({ duration: null }), null);
  assert.equal(길이초({}), null);
  assert.equal(길이초({ duration: 'abc' }), null);
});

test('후보거르기: 라이선스 · 길이 · 주소로 거르고 길이 모르는 후보는 뒤로 보낸다', () => {
  const { 통과, 제외 } = 후보거르기([
    결과({ id: 'u', duration: null }),
    결과({ id: 'ok', duration: 2000 }),
    결과({ id: 'long', duration: 30000 }),
    결과({ id: 'sec', duration: undefined, duration_seconds: 4 }),
    결과({ id: 'nc', license: 'by-nc' }),
    결과({ id: 'nourl', url: '' }),
  ], { 최대초: 10, query: 'door' });
  assert.deepEqual(통과.map((x) => x.id), ['ok', 'sec', 'u']);
  assert.equal(통과[0].durationSec, 2);
  assert.equal(통과[0].query, 'door');
  assert.deepEqual(제외.map((x) => x.id).sort(), ['long', 'nc', 'nourl']);
});

test('검색: 모의 fetch로 걸러진 후보를 돌려주고 User-Agent를 보낸다', async () => {
  let 헤더;
  const fetchImpl = async (url, opt) => {
    헤더 = opt.headers;
    return { ok: true, status: 200, json: async () => ({ page_count: 1, results: [결과({ id: 'a' }), 결과({ id: 'b', license: 'by-nd' }), 결과({ id: 'c', license: 'pdm', duration: 800 })] }) };
  };
  const r = await 검색('door', { 개수: 5, fetchImpl });
  assert.deepEqual(r.후보.map((x) => x.id), ['a', 'c']);
  assert.equal(헤더['User-Agent'], 'SYNK-SFX-Collector/1.0');
});

test('받아오기: 429면 한 번 쉬고 다시 부른다', async () => {
  let 회 = 0;
  const fetchImpl = async () => (++회 === 1
    ? { ok: false, status: 429, statusText: 'Too Many', headers: { get: () => null } }
    : { ok: true, status: 200, json: async () => ({ ok: 1 }) });
  const r = await 받아오기('https://x', { fetchImpl, 쉼ms: 1 });
  assert.deepEqual(r, { ok: 1 });
  assert.equal(회, 2);
});

test('받아오기: 404는 다시 부르지 않고 바로 실패한다', async () => {
  let 회 = 0;
  const fetchImpl = async () => { 회++; return { ok: false, status: 404, statusText: 'Not Found', headers: { get: () => null } }; };
  await assert.rejects(받아오기('https://x', { fetchImpl, 쉼ms: 1 }), /404/);
  assert.equal(회, 1);
});

test('라이선스 장부는 같은 id · 파일을 바꿔 끼우고 나머지는 쌓는다', () => {
  const 합 = 라이선스장부합치기([{ id: '1', file: 'a.wav', v: 1 }, { id: '2', file: 'b.wav' }], [{ id: '1', file: 'a.wav', v: 2 }, { id: '3', file: 'c.wav' }]);
  assert.equal(합.length, 3);
  assert.equal(합.find((x) => x.id === '1').v, 2);
});

test('WAV 변환 명령은 48kHz 스테레오 PCM에 -nostdin을 붙인다', () => {
  const a = WAV변환명령('원본.mp3', '대상.wav');
  assert.equal(a[0], '-nostdin');
  for (const x of ['-ar', '48000', '-ac', '2', 'pcm_s16le', '-y']) assert.ok(a.includes(x), x);
});

// ─────────────── EarShot

test('earshot rank JSON과 글 출력을 둘 다 읽는다', () => {
  const j = JSON.stringify({ summary: 's', results: [
    { path: 'D:\\폴더\\b.wav', name: 'b.wav', z: 2.1, verdict: 'strong', cosine: 0.41, sounds_most_like: 'door', near_silent: false },
    { path: 'D:\\폴더\\a.wav', name: 'a.wav', z: 0.3, verdict: 'weak', cosine: 0.2, sounds_most_like: 'wind', near_silent: true },
  ] });
  const r = earshot결과읽기(`로그 한 줄\n${j}`);
  assert.equal(r[0].name, 'b.wav');
  assert.equal(r[0].z, 2.1);
  assert.equal(r[1].nearSilent, true);

  const 글 = 'ranked 2 files\n\n  1. z +1.85  good      cos 0.388  slam.wav  (sounds most like door)\n  2. z  0.10  weak      cos 0.120  wind.wav  (sounds most like wind)  NEAR-SILENT';
  const t = earshot결과읽기(글);
  assert.equal(t.length, 2);
  assert.equal(t[0].name, 'slam.wav');
  assert.equal(t[0].z, 1.85);
  assert.equal(t[1].nearSilent, true);
});

test('큐항목들: 네온 events 꼴에서 query · earshotDesc · maxSec을 뽑는다', () => {
  const r = 큐항목들({ events: [{ id: 'e01', query: 'door slam', earshotDesc: 'heavy door', durSec: 0.6 }, { id: 'x', query: '' }] });
  assert.equal(r.length, 1);
  assert.equal(r[0].description, 'heavy door');
  assert.equal(r[0].maxSec, 3);
  assert.equal(큐항목들([{ id: 'a', query: 'q', description: 'd', maxSec: 7 }])[0].maxSec, 7);
});

test('일괄: 받기와 earshot을 모의로 바꿔 1순위를 확정하고 매칭결과.json을 쓴다', async () => {
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'sfx_일괄_'));
  const 큐파일 = path.join(밖, '큐.json');
  fs.writeFileSync(큐파일, JSON.stringify({ events: [{ id: 'e01', query: 'door slam', earshotDesc: 'heavy door slam', durSec: 0.5 }] }));
  const 받기Impl = async (q, o) => ({ 받은것: [
    { id: 'o1', file: 'ov_1.wav', license: 'cc0', durationSec: 1 },
    { id: 'o2', file: 'ov_2.wav', license: 'pdm', durationSec: 0.8 },
  ], 실패: [], 폴더: o.밖 });
  const 순위Impl = (설명, 파일들) => {
    assert.equal(설명, 'heavy door slam');
    assert.equal(파일들.length, 2);
    return [{ 순위: 1, name: 'ov_2.wav', path: 파일들[1], z: 1.9, verdict: 'good', cosine: 0.4 }];
  };
  const 원래log = console.log;
  console.log = () => {};
  try {
    const r = await 일괄(큐파일, { 밖, earshot: true, 받기Impl, 순위Impl });
    assert.equal(r.matches[0].file, 'e01/ov_2.wav');
    assert.equal(r.matches[0].선별, 'earshot');
    const 저장 = JSON.parse(fs.readFileSync(path.join(밖, '매칭결과.json'), 'utf8'));
    assert.equal(저장.matches[0].license, 'pdm');
    assert.equal(매칭맵(저장, path.join(밖, '매칭결과.json')).get('e01'), path.resolve(밖, 'e01', 'ov_2.wav'));
  } finally {
    console.log = 원래log;
    fs.rmSync(밖, { recursive: true, force: true });
  }
});

// ─────────────── 네온 큐 검증

const 정상큐 = () => ({
  durationSec: 10,
  events: [
    { id: 'e01', atSec: 1.2, durSec: 0.6, layer: '사건', sceneEvent: '문이 닫힌다', query: 'door slam', earshotDesc: 'heavy wooden door slam', gainDb: -12, fadeInSec: 0, fadeOutSec: 0.1 },
    { id: 'b01', atSec: 0, durSec: 8, layer: '바탕', sceneEvent: '사무실 공기', query: 'office room tone', earshotDesc: 'quiet office room tone', gainDb: -30, fadeInSec: 0.5, fadeOutSec: 0.8 },
    { id: 'f01', atSec: 5, durSec: 1, layer: '연출', sceneEvent: '컷 전환', query: 'whoosh', earshotDesc: 'soft airy whoosh', gainDb: -16, fadeInSec: 0.05, fadeOutSec: 0.2 },
  ],
});

function 설계입력(t) {
  const dir = 임시(t, 'sfx-auto-');
  const 영상 = path.join(dir, '고객이름.mp4'), 밖 = path.join(dir, '큐.json'), 컷표 = path.join(dir, '컷표.json');
  fs.writeFileSync(영상, 'movie');
  fs.writeFileSync(컷표, JSON.stringify({ 편: { 이름: 영상 + ' /home/person/cut.mp4' } }));
  const event = { ...정상큐().events[0], descKo: '문 닫힘', descEn: 'door closes' };
  const 답 = { video: 'C:\\Users\\person\\영상.mp4', durationSec: 10, events: [event] };
  const opts = { 영상, 밖, 컷표, probeImpl: () => ({ 읽음: true, durationSec: 10, hasAudio: true }), watchImpl: () => JSON.stringify(답) };
  return { dir, opts, 답 };
}

test('설계는 익명 MP4와 SHA-256을 보내고 코드펜스 안의 큐를 원자 저장한다', async t => {
  const { opts, dir, 답 } = 설계입력(t);
  fs.writeFileSync(opts.밖, 'old');
  답.events[0].descKo += ' /home/person/secret.wav';
  const r = await 설계실행({ ...opts, 제한초: 55, watchImpl: ({ files, request, timeoutMs }) => {
    assert.equal(timeoutMs, 55000);
    assert.deepEqual(files, [{ name: 'target.mp4', videoPath: opts.영상, videoSha256: sha('movie') }]);
    assert.equal(request.responseSchema, SFX_QUEUE_SCHEMA);
    assert.equal(request.model, 'gemini-4-carbon');
    assert.equal(request.thinking, 'high');
    assert.match(request.prompt, /target\.mp4/);
    assert.doesNotMatch(request.prompt, /고객이름|[A-Z]:[\\/]+Users|\/home\/|person/i);
    return '```json\n' + JSON.stringify(답) + '\n```';
  } });
  const text = fs.readFileSync(opts.밖, 'utf8');
  assert.doesNotMatch(text, /[A-Z]:[\\/]+Users|\/home\/|person/i);
  assert.deepEqual(JSON.parse(text), r.큐);
  assert.equal(r.큐.video, path.basename(opts.영상));
  assert.equal(r.큐.designedBy, 'gemini-4-carbon');
  assert.equal(r.큐.durationSec, 10);
  assert.equal(r.큐.videoSha256, sha('movie'));
  assert.ok(!fs.readdirSync(dir).some(f => f.includes('.tmp')));
});

test('모델의 길이를 검증한 뒤 ffprobe 실측을 우선 저장하고 실측이 없으면 모델 길이를 쓴다', async t => {
  const { opts, 답 } = 설계입력(t);
  opts.probeImpl = () => ({ 읽음: true, durationSec: 10.5 });
  답.durationSec = 12;
  assert.equal((await 설계실행(opts)).큐.durationSec, 10.5);
  assert.equal(JSON.parse(fs.readFileSync(opts.밖)).durationSec, 10.5);
  for (const durationSec of [-1, 0, '12', null, undefined]) {
    답.durationSec = durationSec;
    await assert.rejects(설계실행(opts), /durationSec/);
  }
  답.durationSec = 12;
  const r = await 설계실행({ ...opts, probeImpl: () => ffprobe정보읽기(null) });
  assert.equal(r.큐.durationSec, 12);
});

test('--json 설계도 진행 로그를 가려 stderr에 쓰고 stdout에는 JSON 하나만 쓴다', t => {
  const { opts } = 설계입력(t);
  // 외부 모델 호출 없이 CLI가 설치한 콘솔로 진행 메시지를 보낸다.
  const 로그 = "process.on('beforeExit', () => console.log('수집 /home/person/secret.wav'))";
  const r = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(로그),
    'tools/sfx_네온설계.mjs', '--json', '설계', '--영상', opts.영상, '--밖', opts.밖, '--모델', 'other'],
  { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 2);
  assert.equal(JSON.parse(r.stdout).코드, 2);
  assert.match(r.stderr, /수집 .*secret\.wav/);
  assert.doesNotMatch(r.stdout + r.stderr, /person|[A-Z]:[\\/]+Users|\/home\//i);
});

test('설계 검증과 JSON 파싱 실패는 종료 1이고 기존 큐를 건드리지 않는다', async t => {
  const { opts, 답 } = 설계입력(t);
  const argv = ['설계', '--영상', opts.영상, '--밖', opts.밖];
  fs.writeFileSync(opts.밖, '기존 큐');
  const fence = '```json\n' + JSON.stringify(답) + '\n```';
  for (const raw of ['{', '실패\n' + fence, fence + ' 끝', fence + fence, 'null', '{}', JSON.stringify({ ...답, events: [{ ...답.events[0], atSec: 10 }] })]) {
    assert.equal(await 설계CLI(argv, { probeImpl: opts.probeImpl, watchImpl: () => raw }), 1);
    assert.equal(fs.readFileSync(opts.밖, 'utf8'), '기존 큐');
  }
  await assert.rejects(설계실행({ ...opts, watchImpl: undefined }), /watchImpl/);
  await assert.rejects(설계실행({ ...opts, 자동수집: '수집' }), /collectImpl/);
  await assert.rejects(설계실행({ ...opts, watchImpl: () => { throw new Error('실패 /home/person/a.mp4'); } }), e => !e.message.includes('person'));
  await assert.rejects(설계실행({ ...opts, watchImpl: () => { fs.writeFileSync(opts.영상, 'changed'); return JSON.stringify(답); } }), /바뀌었습니다/);
  assert.equal(fs.readFileSync(opts.밖, 'utf8'), '기존 큐');
  for (const args of [['--모델', 'other'], []]) {
    if (!args.length) fs.writeFileSync(opts.영상, '');
    const r = spawnSync(process.execPath, ['tools/sfx_네온설계.mjs', ...argv, ...args, '--json'], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 2);
    assert.equal(JSON.parse(r.stdout).코드, 2);
    assert.doesNotMatch(r.stdout + r.stderr, /[A-Z]:[\\/]+Users|\/home\//i);
  }
});

test('수집이나 믹스가 실패하면 종료 1이며 기존 큐를 보존하고 임시 큐를 지운다', async t => {
  const { dir, opts } = 설계입력(t);
  const 기존 = Buffer.from('기존 큐\r\n');
  fs.writeFileSync(opts.밖, 기존);
  const argv = ['설계', '--영상', opts.영상, '--밖', opts.밖, '--자동수집', path.join(dir, '수집')];
  for (const 단계 of ['수집', '믹스']) {
    const 호출 = [];
    const code = await 설계CLI(단계 === '수집' ? argv : [...argv, '--믹스', path.join(dir, '합본.mp4')], {
      probeImpl: opts.probeImpl, watchImpl: opts.watchImpl,
      collectImpl(file) {
        assert.equal(path.dirname(file), dir);
        assert.notEqual(file, opts.밖);
        assert.deepEqual(fs.readFileSync(opts.밖), 기존);
        호출.push('수집');
        if (단계 === '수집') throw new Error('수집 실패');
        return { matches: [{ id: 'e01', file: 'door.wav' }] };
      },
      mixImpl() {
        assert.deepEqual(fs.readFileSync(opts.밖), 기존);
        호출.push('믹스');
        throw new Error('믹스 실패');
      },
    });
    assert.equal(code, 1);
    assert.deepEqual(호출, 단계 === '수집' ? ['수집'] : ['수집', '믹스']);
    assert.deepEqual(fs.readFileSync(opts.밖), 기존);
    assert.ok(!fs.readdirSync(dir).some(f => f.endsWith('.stage.json')));
  }
});

test('네온 설계가 일괄 수집과 덕킹 믹스까지 이어지고 매칭 파일은 상대 경로로 재사용된다', async t => {
  const { opts, dir } = 설계입력(t);
  const 자동수집 = path.join(dir, '수집'), 믹스 = path.join(dir, '합본.mp4');
  const calls = [];
  const r = await 설계실행({ ...opts, 모델: 'neon', 자동수집, earshot: true, 믹스, 덕킹dB: 9,
    collectImpl: (file, { 밖, earshot }) => {
      calls.push('수집');
      assert.equal(JSON.parse(fs.readFileSync(file)).designedBy, 'gemini-4-neon');
      assert.equal(밖, 자동수집);
      assert.equal(earshot, true);
      return { 폴더: 밖, 큐: file, matches: [{ id: 'e01', file: 'door.wav', 파일절대경로: path.join(밖, 'door.wav') }] };
    },
    mixImpl: ({ 계획, 밖 }) => {
      calls.push('믹스');
      assert.equal(밖, 믹스);
      assert.equal(계획.덕킹.dB, 9);
      assert.match(계획.filterGraph, /sidechaincompress/);
      assert.equal(계획.쓴것[0].파일, path.join(자동수집, 'door.wav'));
    },
  });
  assert.equal(r.수집, 1);
  assert.deepEqual(calls, ['수집', '믹스']);
  const file = path.join(자동수집, '매칭결과.json');
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(JSON.parse(text).큐, path.basename(opts.밖));
  assert.deepEqual(JSON.parse(fs.readFileSync(opts.밖)), r.큐);
  assert.ok(!fs.readdirSync(dir).some(f => f.endsWith('.stage.json')));
  assert.doesNotMatch(text, /[A-Z]:[\\/]+Users|\/home\/|파일절대경로/i);
  assert.equal(매칭맵(JSON.parse(text), file).get('e01'), path.join(자동수집, 'door.wav'));
});

test('정상 큐 시트는 통과하고 층별 통계를 낸다', () => {
  const r = 큐검증(정상큐(), { 영상길이: 10 });
  assert.equal(r.통과, true, r.오류.join('\n'));
  assert.deepEqual(r.통계.층별, { 사건: 1, 바탕: 1, 연출: 1 });
});

test('시각 초과 · 음수 시각을 막는다', () => {
  const q = 정상큐();
  q.events[0].atSec = 12;
  q.events[1].atSec = -1;
  const r = 큐검증(q, { 영상길이: 10 });
  assert.equal(r.통과, false);
  assert.ok(r.오류.some((x) => /e01.*영상 길이/.test(x)));
  assert.ok(r.오류.some((x) => /b01.*음수/.test(x)));
});

test('필수 키 누락과 빈 query · earshotDesc를 막는다', () => {
  const q = 정상큐();
  delete q.events[0].earshotDesc;
  q.events[1].query = '  ';
  const r = 큐검증(q, { 영상길이: 10 });
  assert.equal(r.통과, false);
  assert.ok(r.오류.some((x) => /earshotDesc/.test(x)));
  assert.ok(r.오류.some((x) => /b01.*query가 비었/.test(x)));
});

test('금지된 layer와 gainDb 범위 초과를 막는다', () => {
  const q = 정상큐();
  q.events[0].layer = 'BGM';
  q.events[1].gainDb = -60;
  q.events[2].gainDb = 9;
  const r = 큐검증(q, { 영상길이: 10 });
  assert.equal(r.통과, false);
  assert.ok(r.오류.some((x) => /layer/.test(x)));
  assert.ok(r.오류.some((x) => /b01.*gainDb/.test(x)));
  assert.ok(r.오류.some((x) => /f01.*gainDb/.test(x)));
});

test('events가 없거나 id가 겹치면 막고, 0.1초 단위 어긋남은 경고만 한다', () => {
  assert.equal(큐검증({}).통과, false);
  const q = 정상큐();
  q.events[2].id = 'e01';
  q.events[0].atSec = 1.23;
  const r = 큐검증(q, { 영상길이: 10 });
  assert.ok(r.오류.some((x) => /겹칩니다/.test(x)));
  assert.ok(r.경고.some((x) => /0\.1초 단위/.test(x)));
});

// ─────────────── 믹스

test('믹스 그래프: -nostdin · anullsrc+concat 늦춤 · apad/atrim 길이 고정 · amix normalize=0', () => {
  const 파일맵 = new Map([['e01', 'C:\\소리\\문.wav'], ['b01', 'C:\\소리\\공기.wav'], ['f01', 'C:\\소리\\휙.wav']]);
  const p = 믹스계획({ 큐: 정상큐(), 파일맵, 영상: '입력.mp4', 밖: 'C:\\밖\\출력.mp4', 영상길이: 10, 원음있음: true });
  assert.equal(p.args[0], '-nostdin');
  assert.ok(p.args.includes('-filter_complex'));
  const g = p.filterGraph;
  assert.ok(g.includes('atrim=0:10'));
  assert.ok(g.includes('apad=whole_dur=10'));
  assert.ok(/amix=inputs=3:normalize=0:dropout_transition=0/.test(g));
  assert.ok(/amix=inputs=2:normalize=0:dropout_transition=0/.test(g), '원래 소리와 섞는 amix');
  assert.ok(!/adelay/.test(g), 'ffmpeg 9.0.2 adelay 함정을 피한다');
  assert.ok(/anullsrc=r=48000:cl=stereo,atrim=0:1\.2/.test(g), 'e01은 1.2초 무음 뒤에 붙는다');
  assert.ok(/concat=n=2:v=0:a=1/.test(g));
  assert.ok(!/anullsrc[^;]*atrim=0:0[,\[]/.test(g), '0초 늦춤에는 anullsrc를 쓰지 않는다');
  assert.ok(/apad(?!=)/.test(g) === false, '길이 없는 apad가 없다');
  assert.ok(g.includes('volume=-12dB'));
  assert.ok(g.includes('afade=t=out:st=0.5:d=0.1'));
  assert.ok(p.args.includes('C:\\밖\\출력.mp4'));
  assert.ok(p.args.includes(p.sfxOnly));
  assert.equal(path.basename(p.sfxOnly), 'sfx_only.wav');
  assert.ok(p.args파일용('그래프.txt').includes('-/filter_complex'));
});

test('믹스 그래프: 원래 소리가 없으면 [0:a]를 쓰지 않고, 매칭이 빠진 큐는 알려준다', () => {
  const p = 믹스계획({ 큐: 정상큐(), 파일맵: { e01: 'a.wav' }, 영상: 'v.mp4', 밖: 'o.mp4', 영상길이: 10, 원음있음: false, 파일길이: { 'a.wav': 0.3 } });
  assert.ok(!p.filterGraph.includes('[0:a]'));
  assert.deepEqual(p.빠진것.sort(), ['b01', 'f01']);
  assert.ok(p.filterGraph.includes('atrim=0:0.3'), '실제 파일이 짧으면 그 길이로 자른다');
  assert.throws(() => 믹스계획({ 큐: 정상큐(), 파일맵: {}, 영상: 'v', 밖: 'o', 영상길이: 10 }), /하나도/);
  assert.throws(() => 믹스계획({ 큐: 정상큐(), 파일맵: { e01: 'a' }, 영상: 'v', 밖: 'o', 영상길이: 0 }), /영상 길이/);
});

// ─────────────── 지시문 · 영상 정보

test('ffprobe JSON을 읽고, 실패하면 기본값을 낸다', () => {
  const r = ffprobe정보읽기({ format: { duration: '12.345' }, streams: [{ codec_type: 'video', width: 1080, height: 1920, avg_frame_rate: '30000/1001' }, { codec_type: 'audio' }] });
  assert.equal(r.durationSec, 12.345);
  assert.equal(r.fps, 29.97);
  assert.equal(r.hasAudio, true);
  assert.equal(ffprobe정보읽기(null).읽음, false);
});

test('컷표 seq를 요약하고 지시문에 SYNK 규칙과 필수 키가 들어간다', () => {
  const 줄 = 컷표요약({ seq: [['Q', '0.0', '기', '첫 질문'], ['L', '19.542', '승', '듣는 동안']] });
  assert.equal(줄.length, 2);
  assert.equal(줄[1].시각, 19.542);
  const 글 = 지시문만들기({ 영상이름: 'a.mp4', 정보: { durationSec: 20, width: 1280, height: 720, fps: 24, hasAudio: true, 읽음: true }, 컷줄: 줄 });
  for (const x of ['0.1초', '±0.05초', '사건', '바탕', '연출', '말머리', 'query', 'earshotDesc', 'Openverse', '19.54초']) assert.ok(글.includes(x), x);
});

test('검색: sound_effect 분류로 0건이면 분류 없이 한 번 더 찾는다', async () => {
  const 주소들 = [];
  const fetchImpl = async (url) => {
    주소들.push(url);
    const 분류 = new URL(url).searchParams.get('category');
    return { ok: true, status: 200, json: async () => (분류 ? { result_count: 0, page_count: 0, results: [] } : { result_count: 1, page_count: 1, results: [결과({ id: 'fs1', duration: 1687 })] }) };
  };
  const r = await 검색('door slam', { 개수: 3, fetchImpl });
  assert.equal(r.분류없이, true);
  assert.equal(r.후보[0].durationSec, 1.687);
  assert.equal(주소들.length, 2);
});

// ─────────────── Track C: CC0 전용 · 소리 사전 · Remotion 트랙 · 덕킹 · M&E · 나라 판본

const 사전원본경로 = path.resolve(import.meta.dirname, '..', 'docs', '마케팅', '제작양식', '소리사전_장부.json');
const 해시 = (c) => c.repeat(64);
const 사전항목 = (over) => ({
  id: 'ov1', file: 'transition_whoosh/ov_1_whoosh.wav', title: 'Whoosh', creator: 'kim', license: 'cc0', license_version: '1.0',
  license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', foreign_landing_url: 'https://freesound.org/s/1/',
  licenseProof: 'cc0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)', verifiedAt: '2026-12-07T00:00:00.000Z',
  sha256: 해시('a'), durationSec: 1.2, source: 'freesound', query: 'whoosh', ...over,
});
const 시험사전 = () => {
  const d = JSON.parse(fs.readFileSync(사전원본경로, 'utf8'));
  d.보관폴더기본 = path.join(os.tmpdir(), 'synk-sfx-dict-시험');
  return d;
};

test('--cc0전용: pdm · by를 빼고 CC0 증서인 것만 통과시키며 검색 주소에도 cc0만 싣는다', () => {
  assert.deepEqual(허용라이선스목록({ cc0전용: true }), ['cc0']);
  assert.deepEqual(허용라이선스목록({ cc0전용: true, by허용: true, 라이선스: 'cc0,pdm,by' }), ['cc0']);
  assert.equal(라이선스통과(결과({ license: 'pdm' }), { cc0전용: true }), false);
  assert.equal(라이선스통과(결과({ license: 'by' }), { cc0전용: true, by허용: true }), false);
  assert.equal(라이선스통과(결과({ license: 'cc0' }), { cc0전용: true }), false, 'CC0 전용은 증서 주소가 없으면 막는다');
  assert.equal(라이선스통과(결과({ license: 'cc0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/' }), { cc0전용: true }), true);
  assert.equal(라이선스통과(결과({ license: 'cc0', license_url: 'https://creativecommons.org/publicdomain/mark/1.0/' }), { cc0전용: true }), false, '이름만 cc0이고 증서가 PDM이면 막는다');
  assert.equal(new URL(검색주소('whoosh', { cc0전용: true })).searchParams.get('license'), 'cc0');
  const 증서 = { license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', foreign_landing_url: 'https://freesound.org/s/1/' };
  const { 통과 } = 후보거르기([결과({ id: 'c', ...증서 }), 결과({ id: 'p', license: 'pdm', ...증서 })], { cc0전용: true });
  assert.deepEqual(통과.map((x) => x.id), ['c']);
  assert.equal(통과[0].licenseRaw, 'cc0');
});

test('받기 --cc0전용: 라이선스.json에 verifiedAt · licenseProof · foreign_landing_url · sha256을 남기고 출처 없는 후보는 뺀다', async () => {
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'sfx_받기_'));
  const 내용 = Buffer.from('RIFF-가짜-소리');
  const 검색Impl = async (q, o) => {
    assert.equal(o.cc0전용, true);
    return { 후보: [
      { id: 'k1', title: 'Pop one.wav', creator: 'a', license: 'cc0', licenseRaw: 'cc0', license_version: '1.0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', foreign_landing_url: 'https://freesound.org/s/9/', url: 'https://x/k1.wav', filetype: 'wav', durationSec: 0.4 },
      { id: 'k2', title: 'Pop two', creator: 'b', license: 'cc0', license_version: '1.0', license_url: '', foreign_landing_url: '', url: 'https://x/k2.wav', filetype: 'wav', durationSec: 0.4 },
    ] };
  };
  const fetchImpl = async () => ({ ok: true, status: 200, arrayBuffer: async () => 내용 });
  try {
    const r = await 받기('pop', { 밖, 개수: 2, wav변환: false, cc0전용: true, 검색Impl, fetchImpl, 조용히: true });
    assert.equal(r.받은것.length, 1);
    assert.ok(r.실패.some((x) => x.id === 'k2' && /foreign_landing_url/.test(x.까닭)));
    const 장부 = JSON.parse(fs.readFileSync(path.join(밖, '라이선스.json'), 'utf8'));
    const x = 장부[0];
    assert.match(x.sha256, /^[0-9a-f]{64}$/);
    assert.equal(x.sha256, crypto.createHash('sha256').update(내용).digest('hex'));
    assert.ok(!Number.isNaN(Date.parse(x.verifiedAt)));
    assert.equal(x.licenseProof, 'cc0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)');
    assert.equal(x.foreign_landing_url, 'https://freesound.org/s/9/');
    assert.equal(라이선스증빙({ license: 'cc0' }), 'cc0');
  } finally {
    fs.rmSync(밖, { recursive: true, force: true });
  }
});

test('소리사전_장부.json: 9개 표준 갈래와 규칙을 갖추고 검증을 통과한다', () => {
  const d = 사전읽기(사전원본경로);
  const r = 사전검증(d);
  assert.equal(r.통과, true, r.오류.join('\n'));
  assert.equal(d.판, 1);
  assert.equal(d.보관폴더기본, 'D:\\data\\synk-sfx-dict');
  assert.match(d.규칙, /CC0 전용/);
  assert.deepEqual(d.갈래목록.map((g) => g.id), ['before_after_reveal', 'transition_whoosh', 'text_pop', 'ui_click', 'success_chime', 'fail_buzz', 'impact_hit', 'riser_build', 'room_tone']);
  for (const g of d.갈래목록) {
    assert.ok(/^[a-z]+( [a-z]+)?$/.test(g.defaultQuery), `${g.id} defaultQuery는 영어 1~2단어`);
    assert.ok(g.defaultEarshotDesc.length > 10, g.id);
    assert.equal(typeof g.추천게인dB, 'number');
    assert.ok(Array.isArray(g.항목));
    for (const x of g.항목) assert.deepEqual(항목문제(x), [], `${g.id} ${x.id}`);
  }
});

test('사전검증: pdm · 출처 없음 · sha256 꼴 · 절대 파일 경로 · 개인 경로를 막는다', () => {
  const d = 시험사전();
  d.보관폴더기본 = 'D:\\data\\synk-sfx-dict';
  d.갈래목록[1].항목 = [사전항목()];
  assert.equal(사전검증(d).통과, true, 사전검증(d).오류.join('\n'));
  const 나쁜 = [
    [{ license: 'pdm' }, /cc0가 아닙니다/],
    [{ foreign_landing_url: '' }, /foreign_landing_url/],
    [{ sha256: 'abc' }, /sha256/],
    [{ verifiedAt: '' }, /verifiedAt/],
    [{ file: 'D:\\data\\synk-sfx-dict\\a.wav' }, /상대 경로/],
    [{ title: 'C:\\Users\\someone\\Desktop\\a.wav' }, /개인 경로/],
    [{ license_url: 'https://creativecommons.org/licenses/by/4.0/' }, /CC0 증서/],
  ];
  for (const [바꿈, 기대] of 나쁜) {
    const e = 시험사전();
    e.보관폴더기본 = 'D:\\data\\synk-sfx-dict';
    e.갈래목록[1].항목 = [사전항목(바꿈)];
    const r = 사전검증(e);
    assert.equal(r.통과, false, JSON.stringify(바꿈));
    assert.ok(r.오류.some((x) => 기대.test(x)), `${JSON.stringify(바꿈)} → ${r.오류.join(' / ')}`);
  }
  assert.ok(개인경로찾기({ a: '/home/someone/x.wav' }).length === 1);
  assert.ok(개인경로찾기({ a: 'D:\\data\\synk-sfx-dict' }).length === 0);
});

test('갈래고르기: category가 먼저, 없으면 영문 · 한글 키워드와 층으로 고르고, 못 고르면 null', () => {
  const d = 시험사전();
  assert.equal(갈래고르기(d, { category: 'impact_hit', query: 'whoosh' }).갈래.id, 'impact_hit');
  assert.equal(갈래고르기(d, { query: 'whoosh transition' }).갈래.id, 'transition_whoosh');
  assert.equal(갈래고르기(d, { sceneEvent: '앱 설치 버튼을 누른다', query: 'tap' }).갈래.id, 'ui_click');
  assert.equal(갈래고르기(d, { query: 'office room tone', layer: '바탕' }).갈래.id, 'room_tone');
  assert.equal(갈래고르기(d, { sceneEvent: '정답 표시', query: 'ding' }).갈래.id, 'success_chime');
  assert.equal(갈래고르기(d, { query: 'cow moo' }).갈래, null);
  assert.equal(갈래고르기(d, { query: 'popcorn' }).갈래?.id === 'text_pop', false, 'pop은 낱말 경계로만 맞춘다');
});

test('큐매칭: 사전 항목을 돌려 쓰고 매칭결과 꼴이라 매칭맵 · 믹스에 바로 들어간다', () => {
  const d = 시험사전();
  for (const g of d.갈래목록) g.항목 = []; // 실제 장부 내용과 떼어 놓는다
  d.갈래목록[1].항목 = [사전항목(), 사전항목({ id: 'ov2', file: 'transition_whoosh/ov_2.wav', sha256: 해시('b') })];
  const 큐 = { durationSec: 10, events: [
    { id: 'f01', atSec: 1, durSec: 0.5, query: 'whoosh', category: 'transition_whoosh' },
    { id: 'f02', atSec: 3, durSec: 0.5, query: 'whoosh' },
    { id: 'e01', atSec: 4, durSec: 0.5, query: 'cow moo' },
    { id: 'e02', atSec: 5, durSec: 0.2, query: 'button click' },
  ] };
  const r = 큐매칭(큐, d);
  const 줄 = Object.fromEntries(r.matches.map((m) => [m.id, m]));
  assert.equal(줄.f01.file, 'transition_whoosh/ov_1_whoosh.wav');
  assert.equal(줄.f02.file, 'transition_whoosh/ov_2.wav', '같은 갈래는 다음 항목으로 돌린다');
  assert.equal(줄.e01.file, null);
  assert.match(줄.e02.까닭, /검증된 CC0 항목이 없음/);
  assert.equal(줄.f01.license, 'cc0');
  assert.equal(매칭맵(r).get('f01'), path.resolve(d.보관폴더기본, 'transition_whoosh/ov_1_whoosh.wav'));
});

test('사전채우기: --cc0전용으로 받고 EarShot 순서로 줄 세워 검증된 항목만 장부에 더한다', async () => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'sfx_사전_'));
  const 장부 = path.join(폴더, '장부.json');
  const d = 시험사전();
  d.보관폴더기본 = 'D:\\data\\synk-sfx-dict';
  fs.writeFileSync(장부, JSON.stringify(d));
  const 받은 = (id, over = {}) => ({ id, file: `ov_${id}.wav`, title: id, creator: 'c', license: 'cc0', license_version: '1.0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', foreign_landing_url: `https://freesound.org/s/${id}/`, licenseProof: 'cc0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)', verifiedAt: '2026-12-07T01:00:00.000Z', sha256: 해시(id.at(-1)), durationSec: 0.5, query: 'pop', ...over });
  const 옛id = new Set(d.갈래목록.find((x) => x.id === 'text_pop').항목.map((x) => x.id));
  const 받기Impl = async (q, o) => {
    assert.equal(o.cc0전용, true, '사전 채우기는 늘 CC0 전용');
    assert.equal(q, 'pop');
    assert.equal(o.밖, path.join(path.join(폴더, '보관'), 'text_pop'));
    return { 받은것: [받은('1'), 받은('2'), 받은('3', { foreign_landing_url: '' }), 받은('4', { license: 'pdm' })], 실패: [] };
  };
  const earshot실행 = (설명, 파일들) => {
    assert.match(설명, /pop/);
    return [...파일들].reverse().map((p, i) => ({ 순위: i + 1, name: path.basename(p), path: p }));
  };
  try {
    const r = await 사전채우기({ 사전경로: 장부, 보관폴더: path.join(폴더, '보관'), 갈래들: 'text_pop', 개수: 3, 받기Impl, earshot실행, 조용히: true });
    const g = 사전읽기(장부).갈래목록.find((x) => x.id === 'text_pop');
    // 장부의 옛 항목은 시험 보관 폴더에 WAV가 없어 「있는」 것으로 세지 않는다 → 3개가 모자라 새로 받는다
    const 새것 = g.항목.filter((x) => !옛id.has(x.id));
    assert.deepEqual(새것.map((x) => x.id), ['2', '1'], 'EarShot 순서 · 출처 없음과 pdm은 빠짐');
    assert.equal(새것[0].file, 'text_pop/ov_2.wav', '보관 폴더 기준 상대 경로');
    assert.equal(r.보고[0].더함, 2);
    assert.ok(r.보고[0].거름.some((x) => x.id === '3'));
    assert.equal(사전검증(사전읽기(장부)).통과, true);
    assert.equal(JSON.stringify(사전읽기(장부)).includes(폴더), false, '보관 폴더 절대 경로를 장부에 남기지 않는다');
  } finally {
    fs.rmSync(폴더, { recursive: true, force: true });
  }
});

test('리모션트랙만들기: 프레임 고정 · dB→선형 · 실제 길이로 자름 · 페이드 맞춤 · 절대 경로 없음', () => {
  const 큐 = { durationSec: 10, events: [
    { id: 'e01', atSec: 1.2, durSec: 0.6, layer: '사건', gainDb: -6, fadeInSec: 0, fadeOutSec: 0.1, shotId: 's2' },
    { id: 'b01', atSec: 0, durSec: 8, layer: '바탕', gainDb: -20, fadeInSec: 0.5, fadeOutSec: 0.8 },
    { id: 'f01', atSec: 9.9, durSec: 1, layer: '연출', gainDb: 0, fadeInSec: 0.5, fadeOutSec: 0.5 },
    { id: 'x01', atSec: 2, durSec: 1, layer: '연출', gainDb: 0, fadeInSec: 0, fadeOutSec: 0 },
  ] };
  const 매칭 = { 폴더: 'D:\\data\\synk-sfx-dict', matches: [
    { id: 'e01', file: 'ui_click/ov_1.wav', durationSec: 0.3 },
    { id: 'b01', file: 'room_tone/ov_2.wav', 파일절대경로: 'D:\\data\\synk-sfx-dict\\room_tone\\ov_2.wav' },
    { id: 'f01', file: 'text_pop/ov_1.wav' },
  ] };
  const t = 리모션트랙만들기(큐, 매칭, { fps: 30 });
  assert.equal(t.fps, 30);
  assert.equal(t.durationInFrames, 300);
  const e = Object.fromEntries(t.events.map((x) => [x.id, x]));
  assert.equal(e.e01.fromFrame, 36);
  assert.equal(e.e01.durationFrames, 9, '파일이 0.3초라 9프레임');
  assert.equal(e.e01.volume, 0.5012);
  assert.equal(e.e01.shotId, 's2');
  assert.equal(e.b01.volume, 0.1);
  assert.equal(e.b01.fadeInFrames, 15);
  assert.equal(e.b01.fadeOutFrames, 24);
  assert.equal(e.f01.fromFrame, 297);
  assert.equal(e.f01.durationFrames, 3, '영상 끝에서 자른다');
  assert.ok(e.f01.fadeInFrames + e.f01.fadeOutFrames <= 3);
  assert.equal(e.x01, undefined);
  assert.deepEqual(t.빠진것, ['x01']);
  assert.notEqual(e.e01.src, e.f01.src, '이름이 같은 다른 원본은 이름을 가른다');
  assert.ok(t.events.every((x) => x.src.startsWith('sfx/') && !/[A-Za-z]:\\/.test(x.src)));
  assert.equal(JSON.stringify(t).includes('D:\\\\'), false, 'JSON에 절대 경로가 없다');
  assert.deepEqual(t.events.map((x) => x.id), ['b01', 'e01', 'f01']);
  const 계획 = 리모션복사계획(큐, 매칭, { remotion폴더: path.join('편', 'remotion') });
  assert.equal(계획.length, 3);
  assert.ok(계획.every((c) => c.대상.startsWith(path.join('편', 'remotion', 'public', 'sfx'))));
  assert.equal(dB선형(0), 1);
});

test('지시문: 소리악보와 사전 갈래를 주면 박자 문법 절과 CC0 사전 절이 붙고, 안 주면 없다', () => {
  const 정보 = { durationSec: 20, width: 1080, height: 1920, fps: 30, hasAudio: true, 읽음: true };
  const 오마주 = { 컷: [0, 1.5, 3.2], 소리악보: { 분당밀도: 18, 무음구간: [[4.1, 4.9], { 시작: 10, 끝: 11.5 }], 첫3초: [{ 시각: 0.2, 갈래: '팝' }, 1.5], 박자: [0.5, 1, 1.5] } };
  const 글 = 지시문만들기({ 영상이름: 'a.mp4', 정보, 컷줄: [], 소리악보: 오마주, 사전갈래: 시험사전() });
  for (const x of ['참고 원본 소리 악보(박자 문법만 참고, 원본 음원 복사 금지)', '분당 약 18개', '4.1~4.9초', '10~11.5초', '0.2초 팝', '원본 컷 시각(3개)', '원본 박자 시각', 'SYNK 검증 CC0 소리 사전 우선 갈래', 'transition_whoosh', '"category"', 'shotRelSec']) assert.ok(글.includes(x), x);
  const 맨 = 지시문만들기({ 영상이름: 'a.mp4', 정보, 컷줄: [] });
  assert.ok(!맨.includes('소리 악보') && !맨.includes('소리 사전'));
  assert.deepEqual(소리악보요약(null), []);
  assert.ok(소리악보요약({ 효과음: { 분당밀도: 7 } })[0].includes('분당 약 7개'));
  assert.equal(사전갈래요약(시험사전()).length, 9);
});

test('믹스 덕킹: 원래 소리를 asplit해 sidechaincompress 열쇠로 쓰고, sfx_only는 누르지 않는다', () => {
  const 파일맵 = new Map([['e01', 'a.wav'], ['b01', 'b.wav'], ['f01', 'c.wav']]);
  const 보통 = 믹스계획({ 큐: 정상큐(), 파일맵, 영상: 'v.mp4', 밖: 'o.mp4', 영상길이: 10 });
  assert.ok(!보통.filterGraph.includes('sidechaincompress'), '기본은 덕킹 없음');
  assert.equal(보통.덕킹, null);
  const p = 믹스계획({ 큐: 정상큐(), 파일맵, 영상: 'v.mp4', 밖: 'o.mp4', 영상길이: 10, 덕킹: true, 덕킹dB: 8 });
  const g = p.filterGraph;
  assert.ok(/\[0:a\][^;]*asplit=2\[va\]\[vsc\]/.test(g));
  assert.ok(/\[sfxm\]\[vsc\]sidechaincompress=[^;]*mix=0\.6019[^;]*\[sfxd\]/.test(g));
  assert.ok(/\[va\]\[sfxd\]amix=inputs=2:normalize=0/.test(g));
  assert.ok(g.includes('asplit=2[sfxw][sfxm]'), 'sfx_only.wav용 갈래는 덕킹 전에 나뉜다');
  assert.equal(p.args[0], '-nostdin');
  assert.ok(/apad(?!=)/.test(g) === false);
  assert.deepEqual(p.덕킹, { dB: 8, mix: 0.6019 });
  assert.equal(덕킹mix(7), 0.5533);
  assert.ok(덕킹필터(6).includes('mix=0.4988'));
  const 무음 = 믹스계획({ 큐: 정상큐(), 파일맵, 영상: 'v.mp4', 밖: 'o.mp4', 영상길이: 10, 원음있음: false, 덕킹: true });
  assert.ok(!무음.filterGraph.includes('sidechaincompress') && 무음.덕킹 === null, '원래 소리가 없으면 덕킹하지 않는다');
});

test('M&E 스템: 영상 없이 효과음(+BGM)만 48kHz 스테레오 WAV로 뽑는다', () => {
  const 파일맵 = new Map([['e01', 'a.wav'], ['b01', 'b.wav']]);
  const p = me스템인자만들기({ 큐: 정상큐(), 파일맵, 영상길이: 10, me스템경로: 'ME.wav' });
  assert.equal(p.args[0], '-nostdin');
  assert.ok(!p.args.includes('v.mp4'));
  assert.deepEqual(p.args.filter((x, i) => p.args[i - 1] === '-i'), ['a.wav', 'b.wav']);
  assert.ok(p.filterGraph.startsWith('[0:a]'), '입력 번호는 0부터(영상 없음)');
  assert.ok(p.filterGraph.includes('[me]'));
  for (const x of ['-ar', '48000', '-ac', '2', 'pcm_s16le', 'ME.wav', '-t', '10']) assert.ok(p.args.includes(x), x);
  assert.deepEqual(p.빠진것, ['f01']);
  const b = me스템인자만들기({ 큐: 정상큐(), 파일맵, 영상길이: 10, me스템경로: 'ME.wav', bgm: 'bgm.wav', bgmGainDb: -18 });
  assert.ok(/\[2:a\][^;]*volume=-18dB[^;]*\[bgm\]/.test(b.filterGraph));
  assert.ok(b.filterGraph.includes('[sfxbus][bgm]amix=inputs=2:normalize=0'));
  assert.equal(b.args.at(-1), 'ME.wav');
  assert.ok(b.args파일용('g.txt').includes('-/filter_complex'));
  assert.throws(() => me스템인자만들기({ 큐: 정상큐(), 파일맵, 영상길이: 10 }), /경로/);
});

test('판본큐맞추기: 샷 상대 초 · 비율로 옮기고 샷 끝 · 영상 끝에서 자르며 빠진 샷은 뺀다', () => {
  const 원본 = { durationSec: 10, shots: [{ shotId: 's1', startSec: 0, durSec: 4 }, { shotId: 's2', startSec: 4, durSec: 3 }, { shotId: 's3', startSec: 7, durSec: 3 }], events: [
    { id: 'e01', atSec: 4.5, durSec: 0.6, layer: '사건', shotId: 's2', shotRelSec: 0.5, gainDb: -12, fadeInSec: 0, fadeOutSec: 0.1 },
    { id: 'f01', atSec: 6, durSec: 1, layer: '연출', shotId: 's2', shotRelRatio: 0.5, gainDb: -16, fadeInSec: 0.4, fadeOutSec: 0.6 },
    { id: 'e02', atSec: 7.5, durSec: 2, layer: '사건', gainDb: -12, fadeInSec: 0, fadeOutSec: 0 },
    { id: 'e03', atSec: 1, durSec: 0.3, layer: '사건', shotId: 's1', shotRelSec: 3.9, gainDb: -12, fadeInSec: 0, fadeOutSec: 0 },
    { id: 'b01', atSec: 0, durSec: 10, layer: '바탕', shotId: 's1', shotRelSec: 0, gainDb: -30, fadeInSec: 0.5, fadeOutSec: 0.5 },
    { id: 'x01', atSec: 2, durSec: 0.5, layer: '사건', shotId: 's9', shotRelSec: 0, gainDb: -12, fadeInSec: 0, fadeOutSec: 0 },
  ] };
  // 몽골어 판본: s1이 2초로 줄고 s2는 5초로 늘고 s3는 1.5초
  const 판본 = [{ shotId: 's1', startSec: 0, durSec: 2 }, { shotId: 's2', startSec: 2, durSec: 5 }, { shotId: 's3', startSec: 7, durSec: 1.5 }];
  const r = 판본큐맞추기(원본, 판본);
  const e = Object.fromEntries(r.events.map((x) => [x.id, x]));
  assert.equal(r.durationSec, 8.5);
  assert.equal(e.e01.atSec, 2.5, 's2 시작 2초 + 0.5초');
  assert.equal(e.f01.atSec, 4.5, 's2 비율 0.5 → 2 + 2.5');
  assert.equal(e.e02.atSec, 7.5, '샷 정보가 없으면 원본 샷표로 s3 상대 0.5초를 찾는다');
  assert.equal(e.e02.shotId, 's3');
  assert.equal(e.e02.durSec, 1, 's3 끝(8.5초)을 넘지 않게 자른다');
  assert.equal(e.e03.atSec, 1.95, 's1이 2초로 줄어 샷 끝 바로 앞에 놓는다');
  assert.equal(e.e03.durSec, 0.05);
  assert.equal(e.b01.durSec, 8.5, '바탕 층은 영상 끝까지만 본다');
  assert.equal(e.x01, undefined);
  assert.deepEqual(r.판본맞춤.빠진것.map((x) => x.id), ['x01']);
  assert.equal(r.판본맞춤.옮김, 5);
  assert.deepEqual(r.shots.map((s) => s.shotId), ['s1', 's2', 's3']);
  const 검 = 큐검증({ ...r, events: r.events.map((x) => ({ sceneEvent: '시험', query: 'q', earshotDesc: 'd', ...x })) }, { 영상길이: r.durationSec });
  assert.equal(검.통과, true, 검.오류.join('\n'));
  const 페이드 = 판본큐맞추기({ events: [{ id: 'f9', atSec: 0, durSec: 1, layer: '연출', shotId: 'a', shotRelSec: 0, fadeInSec: 0.4, fadeOutSec: 0.6 }] }, [{ shotId: 'a', startSec: 0, durSec: 0.5 }]);
  assert.equal(페이드.events[0].durSec, 0.5);
  assert.ok(페이드.events[0].fadeInSec + 페이드.events[0].fadeOutSec <= 0.5 + 1e-9, '페이드도 줄인다');
  assert.throws(() => 판본큐맞추기(원본, []), /샷표/);
  assert.equal(샷목록읽기({ shots: [{ id: 'z', 시작: 1, endSec: 3 }] })[0].durSec, 2);
});

// ─────────────── 12-07 교차 검수(GPT 6.2 + Claude) 회귀

const 사전CLI = path.resolve(import.meta.dirname, '..', 'tools', 'sfx_사전.mjs');
const 네온CLI = path.resolve(import.meta.dirname, '..', 'tools', 'sfx_네온설계.mjs');
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const 임시 = (t, 이름) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 이름)); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('교차 검수 P1: license_url이 비면 --cc0전용과 항목문제 모두 막고, licenseProof에도 증서 주소가 있어야 한다', () => {
  assert.equal(라이선스통과(결과({ license: 'cc0', license_url: '' }), { cc0전용: true }), false);
  assert.equal(라이선스통과(결과({ license: 'cc0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/' }), { cc0전용: true }), true);
  assert.match(항목문제(사전항목({ license_url: '' })).join(' '), /license_url\(CC0 증서 주소\)이 없습니다/);
  assert.match(항목문제(사전항목({ licenseProof: 'cc0 1.0' })).join(' '), /licenseProof에 CC0 증서 주소/);
  assert.deepEqual(항목문제(사전항목()), []);
  // 실제 장부 18개는 모두 증서 주소와 증빙을 갖췄다
  const d = 사전읽기(사전원본경로);
  const 모두 = d.갈래목록.flatMap((g) => g.항목);
  assert.equal(모두.length, 18);
  for (const x of 모두) {
    assert.equal(x.license_url, 'https://creativecommons.org/publicdomain/zero/1.0/', x.id);
    assert.deepEqual(항목문제(x), [], x.id);
  }
});

test('교차 검수 P2: --cc0전용 후보거르기는 증서 · 출처가 빈 후보를 내려받기 전에 뺀다', () => {
  const 증서 = 'https://creativecommons.org/publicdomain/zero/1.0/';
  const { 통과, 제외 } = 후보거르기([
    결과({ id: 'ok', license_url: 증서, foreign_landing_url: 'https://freesound.org/s/1/' }),
    결과({ id: 'no-land', license_url: 증서, foreign_landing_url: '' }),
    결과({ id: 'no-url', license_url: '', foreign_landing_url: 'https://freesound.org/s/2/' }),
  ], { cc0전용: true });
  assert.deepEqual(통과.map((x) => x.id), ['ok']);
  assert.deepEqual(제외.map((x) => x.id).sort(), ['no-land', 'no-url']);
});

test('교차 검수 P2: 받기에서 거절한 후보는 이번에 받은 원본을 지워 찌꺼기를 남기지 않는다', async (t) => {
  const 밖 = 임시(t, 'sfx_찌꺼기_');
  const 검색Impl = async () => ({ 후보: [
    { id: 'z1', title: 'No land', license: 'cc0', license_version: '1.0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', foreign_landing_url: '', url: 'https://x/z1.wav', filetype: 'wav', durationSec: 0.4 },
    { id: 'z2', title: 'Broken', license: 'cc0', license_version: '1.0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', foreign_landing_url: 'https://freesound.org/s/2/', url: 'https://x/z2.wav', filetype: 'wav', durationSec: 0.4 },
  ] });
  // z2는 받은 바이트가 비어 거절된다
  const fetchImpl = async (url) => ({ ok: true, status: 200, arrayBuffer: async () => (String(url).includes('z2') ? Buffer.alloc(0) : Buffer.from('RIFF-가짜')) });
  const r = await 받기('pop', { 밖, 개수: 2, wav변환: false, cc0전용: true, 검색Impl, fetchImpl, 조용히: true });
  assert.equal(r.받은것.length, 0);
  assert.equal(r.실패.length, 2);
  assert.deepEqual(fs.readdirSync(밖).filter((f) => f.endsWith('.wav')), [], '거절한 원본이 남지 않는다');
  // 이미 있던 원본은 지우지 않는다
  const 있던 = path.join(밖, 'ov_z1_No_land.wav');
  fs.writeFileSync(있던, '예전에 받은 파일');
  await 받기('pop', { 밖, 개수: 1, wav변환: false, cc0전용: true, 검색Impl: async () => ({ 후보: [(await 검색Impl()).후보[0]] }), fetchImpl, 조용히: true });
  assert.equal(fs.existsSync(있던), true);
});

test('교차 검수 P1: Windows가 아니면 드라이브 기본 경로를 작업 트리 상대 경로로 풀지 않고 멈춘다', () => {
  const 옛 = process.env.SYNK_SFX_DICT;
  delete process.env.SYNK_SFX_DICT;
  try {
    const d = { 보관폴더기본: 'D:\\data\\synk-sfx-dict' };
    assert.throws(() => 보관폴더정하기(d, undefined, { platform: 'linux' }), /SYNK_SFX_DICT 환경 변수나 --보관폴더/);
    assert.throws(() => 보관폴더정하기({}, undefined, { platform: 'darwin' }), /SYNK_SFX_DICT/);
    assert.equal(보관폴더정하기(d, undefined, { platform: 'win32' }), 'D:\\data\\synk-sfx-dict');
    assert.equal(보관폴더정하기(d, '/srv/sfx', { platform: 'linux' }), path.resolve('/srv/sfx'));
    process.env.SYNK_SFX_DICT = '/srv/sfx-env'; // 비-Windows 흉내에서는 POSIX 절대 경로만 받는다(R2: Windows 드라이브 경로는 출처와 상관없이 거부)
    assert.equal(보관폴더정하기(d, undefined, { platform: 'linux' }), path.resolve('/srv/sfx-env'));
  } finally { if (옛 === undefined) delete process.env.SYNK_SFX_DICT; else process.env.SYNK_SFX_DICT = 옛; }
});

test('교차 검수 P1: 파일확인이면 보관 폴더에 WAV가 있고 sha256이 맞는 항목만 쓴다(큐매칭 · 찾기 CLI)', (t) => {
  const 폴더 = 임시(t, 'sfx_파일확인_');
  const 내용 = Buffer.from('RIFF-진짜-휙');
  fs.mkdirSync(path.join(폴더, 'transition_whoosh'), { recursive: true });
  fs.writeFileSync(path.join(폴더, 'transition_whoosh', 'ov_1_whoosh.wav'), 내용);
  const 맞는 = 사전항목({ sha256: sha(내용) });
  const 없는 = 사전항목({ id: 'ov2', file: 'transition_whoosh/ov_2.wav', sha256: 해시('b') });
  const g = { 항목: [맞는, 없는] };
  assert.deepEqual(쓸수있는항목(g).map((x) => x.id), ['ov1', 'ov2'], '파일확인 없이는 장부만 본다');
  assert.deepEqual(쓸수있는항목(g, { 보관폴더: 폴더, 파일확인: true }).map((x) => x.id), ['ov1']);
  assert.match(항목파일확인(없는, 폴더).까닭, /파일이 없습니다/);
  fs.writeFileSync(path.join(폴더, 'transition_whoosh', 'ov_2.wav'), '다른 바이트');
  assert.match(항목파일확인(없는, 폴더).까닭, /sha256이 장부와 다릅니다/);

  const d = 시험사전();
  for (const x of d.갈래목록) x.항목 = [];
  d.갈래목록[1].항목 = [없는];
  const 큐 = { durationSec: 5, events: [{ id: 'f01', atSec: 1, durSec: 0.5, query: 'whoosh', category: 'transition_whoosh' }] };
  const r = 큐매칭(큐, d, { 보관폴더: 폴더, 파일확인: true });
  assert.equal(r.matches[0].file, null);
  assert.match(r.matches[0].까닭, /보관 폴더에서 확인되지 않음 — sha256이 장부와 다릅니다/);

  // CLI 찾기: 기본으로 파일을 확인해 없으면 종료 코드 1, --파일확인안함이면 장부만 보고 0
  const 장부 = path.join(폴더, '장부.json');
  fs.writeFileSync(장부, JSON.stringify(d));
  const 큐파일 = path.join(폴더, 'sfx_큐.json');
  fs.writeFileSync(큐파일, JSON.stringify(큐));
  const 밖 = path.join(폴더, '편', '매칭.json');
  const 실패 = spawnSync(process.execPath, [사전CLI, '찾기', '--큐', 큐파일, '--사전', 장부, '--보관폴더', 폴더, '--밖', 밖], { encoding: 'utf8' });
  assert.equal(실패.status, 1, 실패.stdout + 실패.stderr);
  assert.equal(JSON.parse(fs.readFileSync(밖, 'utf8')).matches[0].file, null);
  const 끔 = spawnSync(process.execPath, [사전CLI, '찾기', '--큐', 큐파일, '--사전', 장부, '--보관폴더', 폴더, '--파일확인안함'], { encoding: 'utf8' });
  assert.equal(끔.status, 0, 끔.stdout + 끔.stderr);
});

test('교차 검수 P1: 찾기 --밖은 개인 경로(파일절대경로 · 폴더)를 공개 편 폴더에 남기지 않는다', () => {
  const r = { 폴더: 'C:\\Users\\someone\\sfx', 출처: '소리사전', matches: [
    { id: 'a', file: 'ui_click/a.wav', 파일절대경로: 'C:\\Users\\someone\\sfx\\ui_click\\a.wav' },
    { id: 'b', file: 'ui_click/b.wav', 파일절대경로: 'D:\\data\\synk-sfx-dict\\ui_click\\b.wav' },
  ] };
  const 공개 = 매칭공개본(r);
  assert.deepEqual(개인경로찾기(공개), []);
  assert.equal(공개.폴더, null);
  assert.equal('파일절대경로' in 공개.matches[0], false);
  assert.equal(공개.matches[1].파일절대경로, 'D:\\data\\synk-sfx-dict\\ui_click\\b.wav', '개인 경로가 아니면 그대로');
  assert.equal(매칭공개본({ ...r, 폴더: 'D:\\data\\synk-sfx-dict' }).폴더, 'D:\\data\\synk-sfx-dict');
});

test('교차 검수 P1: 리모션변환은 CC BY · 미검증 · 원본이 바뀐 효과음이 하나라도 있으면 아무것도 쓰거나 복사하지 않는다', (t) => {
  const 폴더 = 임시(t, 'sfx_리모션변환_');
  const 내용 = Buffer.from('RIFF-클릭');
  fs.mkdirSync(path.join(폴더, '보관', 'ui_click'), { recursive: true });
  fs.writeFileSync(path.join(폴더, '보관', 'ui_click', 'a.wav'), 내용);
  const 좋은줄 = { id: 'e01', file: 'ui_click/a.wav', license: 'cc0', license_url: 'https://creativecommons.org/publicdomain/zero/1.0/', foreign_landing_url: 'https://freesound.org/s/1/', sha256: sha(내용), durationSec: 0.3 };
  const 큐 = { durationSec: 5, events: [{ id: 'e01', atSec: 1, durSec: 0.3, layer: '사건', gainDb: -6 }] };
  const 매칭 = (줄) => ({ 폴더: path.join(폴더, '보관'), matches: [줄] });
  assert.deepEqual(리모션변환검증(큐, 매칭(좋은줄)), []);
  assert.match(리모션변환검증(큐, 매칭({ ...좋은줄, license: 'by', license_url: 'https://creativecommons.org/licenses/by/4.0/' })).join(' '), /cc0가 아님/);
  assert.match(리모션변환검증(큐, 매칭({ ...좋은줄, license_url: '' })).join(' '), /CC0 증서/);
  assert.match(리모션변환검증(큐, 매칭({ ...좋은줄, foreign_landing_url: '' })).join(' '), /원 출처/);
  assert.match(리모션변환검증(큐, 매칭({ ...좋은줄, sha256: undefined })).join(' '), /sha256이 64자리/);
  assert.match(리모션변환검증(큐, 매칭({ ...좋은줄, sha256: 해시('c') })).join(' '), /원본 sha256이 매칭과 다릅니다/);
  assert.match(리모션변환검증(큐, 매칭({ ...좋은줄, file: 'ui_click/없음.wav' })).join(' '), /원본 파일이 없습니다/);

  // CLI: 원본이 바뀌면 sfx_트랙.json도 public/sfx도 만들지 않고 종료 코드 1
  const 큐파일 = path.join(폴더, 'sfx_큐.json');
  const 매칭파일 = path.join(폴더, '매칭.json');
  const remotion = path.join(폴더, 'remotion');
  fs.writeFileSync(큐파일, JSON.stringify(큐));
  fs.writeFileSync(매칭파일, JSON.stringify(매칭({ ...좋은줄, sha256: 해시('c') })));
  const 나쁨 = spawnSync(process.execPath, [사전CLI, '리모션변환', '--큐', 큐파일, '--매칭', 매칭파일, '--remotion', remotion, '--실행'], { encoding: 'utf8' });
  assert.equal(나쁨.status, 1, 나쁨.stdout + 나쁨.stderr);
  assert.equal(fs.existsSync(path.join(remotion, 'src', 'sfx_트랙.json')), false);
  assert.equal(fs.existsSync(path.join(remotion, 'public')), false);
  fs.writeFileSync(매칭파일, JSON.stringify(매칭(좋은줄)));
  const 좋음 = spawnSync(process.execPath, [사전CLI, '리모션변환', '--큐', 큐파일, '--매칭', 매칭파일, '--remotion', remotion, '--실행'], { encoding: 'utf8' });
  assert.equal(좋음.status, 0, 좋음.stdout + 좋음.stderr);
  assert.equal(fs.existsSync(path.join(remotion, 'public', 'sfx', 'a.wav')), true);
});

test('교차 검수 P1: 트랙에 초 단위(atSec · durSec · 페이드)를 남기고 SfxTrack은 컴포지션 fps로 다시 잡는다', () => {
  const 큐 = { durationSec: 10, events: [{ id: 'e01', atSec: 1.2345, durSec: 0.6, layer: '사건', gainDb: -6, fadeInSec: 0.1, fadeOutSec: 0.2 }] };
  const t30 = 리모션트랙만들기(큐, { matches: [{ id: 'e01', file: 'ui_click/a.wav' }] }, { fps: 30 });
  const e = t30.events[0];
  assert.equal(e.fromFrame, 37);
  assert.equal(e.atSec, 1.235, '소수 셋째 자리');
  assert.equal(e.durSec, 0.6);
  assert.equal(e.fadeInSec, 0.1);
  assert.equal(e.fadeOutSec, 0.2);
  // 60fps 컴포지션에 30fps 트랙을 얹으면 atSec에서 다시 잡아 74프레임(1.235초)이 된다
  assert.equal(Math.round(e.atSec * 60), 74);
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'tools', '편틀', 'src', 'lib', 'SfxTrack.tsx'), 'utf8');
  assert.match(src, /const \{ durationInFrames, fps \} = useVideoConfig\(\);/);
  assert.match(src, /Math\.round\(cue\.atSec \* fps\)/);
  assert.match(src, /Math\.round\(\(frames \* fps\) \/ sourceFps\)/);
  assert.match(src, /sourceFps\?: number/);
  assert.match(src, /atSec\?: number;/);
  assert.match(src, /Math\.max\(1, Math\.round\(\(DUCK_RAMP \* fps\) \/ 30\)\)/);
});

test('교차 검수 P2: 바탕 층은 샷 id가 없으면 첫 샷에 묶지 않고 판본 영상 길이에만 맞춘다', () => {
  const 원본 = { durationSec: 10, shots: [{ shotId: 's1', startSec: 0, durSec: 4 }, { shotId: 's2', startSec: 4, durSec: 6 }], events: [
    { id: 'b01', atSec: 0, durSec: 10, layer: '바탕', gainDb: -30, fadeInSec: 0.5, fadeOutSec: 0.5 },
    { id: 'b02', atSec: 9, durSec: 1, layer: '바탕', gainDb: -30 },
  ] };
  const r = 판본큐맞추기(원본, [{ shotId: 's1', startSec: 0, durSec: 2 }, { shotId: 's2', startSec: 2, durSec: 5 }]);
  const b01 = r.events.find((x) => x.id === 'b01');
  assert.equal(b01.atSec, 0);
  assert.equal(b01.durSec, 7, '영상 끝(7초)까지 — s1(2초)에 묶여 잘리지 않는다');
  assert.equal(b01.shotId, undefined);
  assert.ok(r.판본맞춤.그대로.includes('b01'));
  assert.deepEqual(r.판본맞춤.빠진것.map((x) => x.id), ['b02'], '판본 길이 밖의 바탕은 뺀다');
});

test('교차 검수 P2: 짧은 샷의 효과음은 샷 끝을 넘겨 다음 샷까지 늘지 않는다', () => {
  const r = 판본큐맞추기({ events: [{ id: 'e01', atSec: 0, durSec: 1, layer: '사건', shotId: 'a', shotRelSec: 0 }] }, [{ shotId: 'a', startSec: 0, durSec: 0.03 }, { shotId: 'b', startSec: 0.03, durSec: 2 }]);
  assert.equal(r.events[0].durSec, 0.03);
  assert.ok(r.events[0].atSec + r.events[0].durSec <= 0.03 + 1e-9);
});

test('교차 검수 P2: 소리악보요약은 미디어지문.json 캐시와 지문 v1 칸을 모두 읽는다', () => {
  const 지문 = (길이) => ({ 판: 1, 파일: { 길이초: 길이 }, 시각: { 컷: [0, 1.5, 3], 박자: [0.5, 1] }, 음향: { 무음구간: [{ 시작: 4, 끝: 4.6, 길이: 0.6 }] },
    효과음: { 분당밀도: 11, 사건: [{ 시작초: 0.2, 끝초: 0.4 }, { 시작초: 1.4 }], 첫3초소리사건있음: true } });
  const 캐시 = { 판: 1, 항목: { ['a'.repeat(64)]: { 시각: '2026-12-06T00:00:00Z', 지문: 지문(10) }, ['b'.repeat(64)]: { 시각: '2026-12-07T00:00:00Z', 지문: 지문(21) } } };
  const 줄 = 소리악보요약(캐시).join('\n');
  for (const x of ['분당 약 11개', '원본 길이: 21초', '4~4.6초', '원본 컷 시각(3개)', '원본 박자 시각(2개)', '원본 소리 사건 시각(2개): 0.2, 1.4초', '첫 3초 소리 사건: 있음']) assert.ok(줄.includes(x), `${x}\n${줄}`);
  assert.ok(!줄.includes('원본 길이: 10초'), '가장 최근 항목만');
  assert.deepEqual(소리악보요약({ 판: 1, 항목: {} }), []);
});

test('교차 검수 P1 · P2: 판본맞추기가 검증에 걸리면 --밖을 덮지 않고, 믹스 임시 필터 파일은 finally에서 지운다', (t) => {
  const 폴더 = 임시(t, 'sfx_판본_');
  const 큐파일 = path.join(폴더, '큐.json');
  const 샷표 = path.join(폴더, '샷표.json');
  const 밖 = path.join(폴더, '판본큐.json');
  fs.writeFileSync(큐파일, JSON.stringify({ durationSec: 4, events: [{ id: 'e01', atSec: 1, durSec: 0.5, layer: '사건', shotId: 'a', shotRelSec: 0.5, gainDb: -12 }] })); // query · earshotDesc 빠짐
  fs.writeFileSync(샷표, JSON.stringify([{ shotId: 'a', startSec: 0, durSec: 3 }]));
  fs.writeFileSync(밖, '앞서 통과한 판본 큐');
  const r = spawnSync(process.execPath, [네온CLI, '판본맞추기', '--큐', 큐파일, '--샷표', 샷표, '--밖', 밖], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(밖, 'utf8'), '앞서 통과한 판본 큐');
  const src = fs.readFileSync(네온CLI, 'utf8');
  assert.match(src, /finally \{ fs\.rmSync\(그래프파일, \{ force: true \}\); \}/);
  assert.match(src, /finally \{ fs\.rmSync\(me그래프, \{ force: true \}\); \}/);
});

// ─────────────── 12-07 R2 교차 검수(GPT 6.2) 회귀
import { cc0증서주소인가, 원출처주소인가 } from '../tools/sfx_오픈버스.mjs';
import { 리모션반영 } from '../tools/sfx_사전.mjs';

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';

test('R2 P1: CC0 증서 주소는 creativecommons.org의 /publicdomain/zero/만 통과하고, 가짜 호스트 · 가짜 출처는 다운로드 전에 거른다', () => {
  for (const ok of [CC0, 'http://creativecommons.org/publicdomain/zero/1.0/', 'https://www.creativecommons.org/publicdomain/zero/1.0/legalcode']) assert.equal(cc0증서주소인가(ok), true, ok);
  for (const bad of ['https://example.com/publicdomain/zero/1.0/', 'https://creativecommons.org.evil.com/publicdomain/zero/1.0/', 'https://evilcreativecommons.org/publicdomain/zero/1.0/',
    'ftp://creativecommons.org/publicdomain/zero/1.0/', 'https://creativecommons.org/licenses/by/4.0/', 'https://creativecommons.org/x/publicdomain/zero/1.0/', 'publicdomain/zero/1.0/', '', null, undefined]) {
    assert.equal(cc0증서주소인가(bad), false, String(bad));
  }
  assert.equal(원출처주소인가('https://freesound.org/s/1/'), true);
  for (const bad of ['unknown', '', null, 'ftp://freesound.org/s/1/', 'javascript:alert(1)', 'https:///x', 'freesound.org/s/1']) assert.equal(원출처주소인가(bad), false, String(bad));

  assert.equal(라이선스통과(결과({ license: 'cc0', license_url: 'https://example.com/publicdomain/zero/1.0/' }), { cc0전용: true }), false);
  const { 통과, 제외 } = 후보거르기([
    결과({ id: 'ok', license_url: CC0, foreign_landing_url: 'https://freesound.org/s/1/' }),
    결과({ id: 'fake-host', license_url: 'https://example.com/publicdomain/zero/1.0/', foreign_landing_url: 'https://freesound.org/s/2/' }),
    결과({ id: 'unknown-land', license_url: CC0, foreign_landing_url: 'unknown' }),
  ], { cc0전용: true });
  assert.deepEqual(통과.map((x) => x.id), ['ok']);
  assert.deepEqual(제외.map((x) => x.id).sort(), ['fake-host', 'unknown-land']);

  assert.match(항목문제(사전항목({ license_url: 'https://example.com/publicdomain/zero/1.0/' })).join(' '), /CC0 증서가 아닙니다/);
  assert.match(항목문제(사전항목({ licenseProof: 'cc0 1.0 (https://example.com/publicdomain/zero/1.0/)' })).join(' '), /licenseProof/);
  assert.match(항목문제(사전항목({ foreign_landing_url: 'unknown' })).join(' '), /foreign_landing_url/);
  const 큐 = { durationSec: 5, events: [{ id: 'e01', atSec: 1, durSec: 0.3 }] };
  const 줄 = { id: 'e01', file: 'a.wav', license: 'cc0', license_url: 'https://example.com/publicdomain/zero/1.0/', foreign_landing_url: 'unknown', sha256: 해시('a') };
  const 오류 = 리모션변환검증(큐, { 폴더: os.tmpdir(), matches: [줄] }).join(' ');
  assert.match(오류, /CC0 증서/);
  assert.match(오류, /원 출처/);
});

test('R2 P1 · P2: 다운로드 전에 가짜 출처 후보를 걸러 받기가 원본을 디스크에 남기지 않는다', async (t) => {
  const 밖 = 임시(t, 'sfx_가짜출처_');
  let 받음 = 0;
  const 검색Impl = async (q, o) => 검색(q, { ...o, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ result_count: 1, page_count: 1, results: [
    결과({ id: 'u1', url: 'https://x/u1.wav', license_url: CC0, foreign_landing_url: 'unknown' }),
  ] }) }) });
  const fetchImpl = async () => { 받음 += 1; return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('RIFF') }; };
  const r = await 받기('pop', { 밖, 개수: 1, wav변환: false, cc0전용: true, 검색Impl, fetchImpl, 조용히: true });
  assert.equal(r.받은것.length, 0);
  assert.equal(받음, 0, '가짜 출처 후보는 내려받지 않는다');
  assert.deepEqual(fs.readdirSync(밖).filter((f) => f !== '_원본'), []);
});

test('R2 P1: 일괄 --cc0전용 매칭결과.json은 라이선스.json의 CC0 증빙을 실어 리모션변환 검증을 통과한다', async (t) => {
  const 밖 = 임시(t, 'sfx_일괄증빙_');
  const 큐파일 = path.join(밖, '큐.json');
  fs.writeFileSync(큐파일, JSON.stringify({ durationSec: 5, events: [{ id: 'e01', atSec: 1, durSec: 0.3, query: 'click', earshotDesc: 'click' }] }));
  const 내용 = Buffer.from('RIFF-일괄-클릭');
  const 받기Impl = async (q, o) => {
    assert.equal(o.cc0전용, true);
    fs.mkdirSync(o.밖, { recursive: true });
    fs.writeFileSync(path.join(o.밖, 'ov_1.wav'), 내용);
    const 장부 = { id: '1', file: 'ov_1.wav', license: 'cc0', license_version: '1.0', license_url: CC0, foreign_landing_url: 'https://freesound.org/s/1/',
      licenseProof: `cc0 1.0 (${CC0})`, verifiedAt: '2026-12-07T00:00:00.000Z', sha256: sha(내용), durationSec: 0.3 };
    fs.writeFileSync(path.join(o.밖, '라이선스.json'), JSON.stringify([장부]));
    // 받은것은 일부 칸만 돌려줘도 라이선스.json에서 증빙을 채운다
    return { 받은것: [{ id: '1', file: 'ov_1.wav', license: 'cc0', durationSec: 0.3 }], 실패: [] };
  };
  const 원래 = console.log;
  console.log = () => {};
  try {
    await 일괄(큐파일, { 밖, cc0전용: true, 받기Impl });
  } finally { console.log = 원래; }
  const 저장 = JSON.parse(fs.readFileSync(path.join(밖, '매칭결과.json'), 'utf8'));
  const m = 저장.matches[0];
  assert.equal(m.license_url, CC0);
  assert.equal(m.foreign_landing_url, 'https://freesound.org/s/1/');
  assert.match(m.licenseProof, /publicdomain\/zero/);
  assert.equal(m.verifiedAt, '2026-12-07T00:00:00.000Z');
  assert.equal(m.sha256, sha(내용));
  assert.deepEqual(리모션변환검증({ events: [{ id: 'e01', atSec: 1, durSec: 0.3 }] }, 저장), []);
});

test('R2 P1: 받기는 WAV를 임시 파일에 만들고 검증을 통과한 뒤에만 바꿔 끼운다 — 탈락하면 기존 WAV · 원본을 지우지 않는다', async (t) => {
  const 밖 = 임시(t, 'sfx_원자교체_');
  const 후보 = (over = {}) => ({ id: 'w1', title: 'Whoosh', license: 'cc0', licenseRaw: 'cc0', license_version: '1.0', license_url: CC0, foreign_landing_url: 'https://freesound.org/s/1/', url: 'https://x/w1.wav', filetype: 'wav', durationSec: 0.4, ...over });
  const 최종 = path.join(밖, 'ov_w1_Whoosh.wav');
  const 원본 = path.join(밖, '_원본', 'ov_w1_Whoosh.wav');
  fs.mkdirSync(path.dirname(원본), { recursive: true });
  fs.writeFileSync(최종, '예전에 검증된 WAV');
  fs.writeFileSync(원본, '예전 원본');
  let 길이 = 99;
  const 변환대상 = [];
  const 공통 = {
    밖, 개수: 1, cc0전용: true, 조용히: true, ffmpeg있나Impl: () => true,
    변환Impl: (src, dst) => { 변환대상.push(dst); fs.writeFileSync(dst, `새 WAV ← ${fs.readFileSync(src, 'utf8')}`); return { status: 0 }; },
    길이Impl: () => 길이,
    fetchImpl: async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from('새 원본') }),
  };
  // 1. 재수집 후보가 길이에서 탈락 → 기존 WAV · 원본 그대로, 임시 파일 없음
  const r1 = await 받기('whoosh', { ...공통, 검색Impl: async () => ({ 후보: [후보()] }) });
  assert.equal(r1.받은것.length, 0);
  assert.ok(변환대상[0].endsWith(`.tmp-${process.pid}`), '변환은 임시 파일로');
  assert.notEqual(변환대상[0], 최종);
  assert.equal(fs.readFileSync(최종, 'utf8'), '예전에 검증된 WAV');
  assert.equal(fs.readFileSync(원본, 'utf8'), '예전 원본');
  assert.deepEqual(fs.readdirSync(밖).filter((f) => f.includes('.tmp-')), []);
  // 2. CC0 증서가 가짜인 후보(검색을 우회해 들어와도) → 기존 WAV 그대로
  길이 = 0.4;
  const r2 = await 받기('whoosh', { ...공통, 검색Impl: async () => ({ 후보: [후보({ license_url: 'https://example.com/publicdomain/zero/1.0/' })] }) });
  assert.equal(r2.받은것.length, 0);
  assert.match(r2.실패[0].까닭, /증서 주소/);
  assert.equal(fs.readFileSync(최종, 'utf8'), '예전에 검증된 WAV');
  assert.equal(fs.existsSync(원본), true);
  // 3. 원본이 없던 새 후보가 탈락하면 이번에 받은 원본만 지운다
  fs.rmSync(원본);
  길이 = 99;
  await 받기('whoosh', { ...공통, 검색Impl: async () => ({ 후보: [후보()] }) });
  assert.equal(fs.existsSync(원본), false);
  assert.equal(fs.readFileSync(최종, 'utf8'), '예전에 검증된 WAV');
  // 4. 통과하면 그때 바꿔 끼우고 sha256은 새 WAV의 것
  길이 = 0.4;
  const r4 = await 받기('whoosh', { ...공통, 검색Impl: async () => ({ 후보: [후보()] }) });
  assert.equal(r4.받은것.length, 1);
  assert.equal(fs.readFileSync(최종, 'utf8'), '새 WAV ← 새 원본');
  assert.equal(r4.받은것[0].sha256, sha(fs.readFileSync(최종)));
  assert.deepEqual(fs.readdirSync(밖).filter((f) => f.includes('.tmp-')), []);
  assert.deepEqual(WAV변환명령('a.mp3', 'b.wav.tmp-1').slice(-3), ['-f', 'wav', 'b.wav.tmp-1'], '확장자가 없어도 WAV로 쓴다');
});

test('R2 P1: 비-Windows에서는 어느 출처의 Windows 드라이브 경로든 보관 폴더로 받지 않는다', () => {
  const 옛 = process.env.SYNK_SFX_DICT;
  try {
    delete process.env.SYNK_SFX_DICT;
    assert.throws(() => 보관폴더정하기({}, 'D:\\data\\sfx', { platform: 'linux' }), /--보관폴더/);
    assert.throws(() => 보관폴더정하기({}, 'c:/data/sfx', { platform: 'darwin' }), /Windows 드라이브 경로/);
    assert.throws(() => 보관폴더정하기({ 보관폴더기본: 'E:\\sfx' }, undefined, { platform: 'linux' }), /장부의 보관폴더기본/);
    assert.throws(() => 보관폴더정하기({}, undefined, { platform: 'linux' }), /기본 보관 폴더/);
    process.env.SYNK_SFX_DICT = 'D:\\data\\synk-sfx-dict';
    assert.throws(() => 보관폴더정하기({}, undefined, { platform: 'linux' }), /SYNK_SFX_DICT 환경 변수\)/);
    assert.equal(보관폴더정하기({}, undefined, { platform: 'win32' }), path.resolve('D:\\data\\synk-sfx-dict'));
    assert.equal(보관폴더정하기({}, '/srv/sfx', { platform: 'linux' }), path.resolve('/srv/sfx'));
  } finally { if (옛 === undefined) delete process.env.SYNK_SFX_DICT; else process.env.SYNK_SFX_DICT = 옛; }
});

test('R2 P1: 사전채우기는 같은 sha256의 증빙 결함 항목을 검증 통과 항목으로 갈아 끼우고, 갈래마다 최종 검증 수를 보고한다', async (t) => {
  const 폴더 = 임시(t, 'sfx_증빙보강_');
  const 보관 = path.join(폴더, '보관');
  const 장부 = path.join(폴더, '장부.json');
  const 내용 = Buffer.from('RIFF-팝-보강');
  const d = 시험사전();
  d.보관폴더기본 = 'D:\\data\\synk-sfx-dict';
  const g = d.갈래목록.find((x) => x.id === 'text_pop');
  g.항목 = [사전항목({ id: 'p1', file: 'text_pop/ov_p1.wav', sha256: sha(내용), license_url: '', licenseProof: '' })];
  fs.writeFileSync(장부, JSON.stringify(d));
  const 받기Impl = async (q, o) => {
    fs.mkdirSync(o.밖, { recursive: true });
    fs.writeFileSync(path.join(o.밖, 'ov_p1.wav'), 내용);
    return { 받은것: [{ id: 'p1', file: 'ov_p1.wav', title: 'p1', creator: 'c', license: 'cc0', license_version: '1.0', license_url: CC0, foreign_landing_url: 'https://freesound.org/s/p1/',
      licenseProof: `cc0 1.0 (${CC0})`, verifiedAt: '2026-12-07T02:00:00.000Z', sha256: sha(내용), durationSec: 0.3, query: 'pop' }], 실패: [] };
  };
  const r = await 사전채우기({ 사전경로: 장부, 보관폴더: 보관, 갈래들: 'text_pop', 개수: 1, 받기Impl, 조용히: true });
  const 새 = 사전읽기(장부).갈래목록.find((x) => x.id === 'text_pop').항목;
  assert.equal(새.length, 1, '새 줄을 더하지 않고 옛 항목을 갈아 끼운다');
  assert.equal(새[0].license_url, CC0);
  assert.match(새[0].licenseProof, /publicdomain\/zero/);
  assert.deepEqual(항목문제(새[0]), []);
  assert.equal(r.보고[0].갱신, 1);
  assert.equal(r.보고[0].최종, 1);
  assert.equal(r.보고[0].부족, false);

  // 받은 것이 없으면 부족으로 보고한다
  const 빈 = await 사전채우기({ 사전경로: 장부, 보관폴더: 보관, 갈래들: 'ui_click', 개수: 2, 받기Impl: async () => ({ 받은것: [], 실패: [] }), 조용히: true, 저장: false });
  assert.equal(빈.보고[0].부족, true);
  assert.equal(빈.보고[0].최종 < 2, true);
  const 던짐 = await 사전채우기({ 사전경로: 장부, 보관폴더: 보관, 갈래들: 'ui_click', 개수: 1, 받기Impl: async () => { throw new Error('망 끊김'); }, 조용히: true, 저장: false });
  assert.equal(던짐.보고[0].오류, true);
});

test('R2 P1: 채우기 CLI는 요청 갈래가 실패하거나 모자라면 종료 코드 1, 다 차면 0', (t) => {
  const 폴더 = 임시(t, 'sfx_채우기CLI_');
  const 장부 = path.join(폴더, '장부.json');
  const d = 시험사전();
  d.보관폴더기본 = 'D:\\data\\synk-sfx-dict';
  fs.writeFileSync(장부, JSON.stringify(d));
  const 없는 = spawnSync(process.execPath, [사전CLI, '채우기', '--사전', 장부, '--보관폴더', path.join(폴더, '보관'), '--갈래', 'no_such_category'], { encoding: 'utf8' });
  assert.equal(없는.status, 1, 없는.stdout + 없는.stderr);
  assert.match(없는.stderr, /no_such_category/);
  const 찼음 = spawnSync(process.execPath, [사전CLI, '채우기', '--사전', 장부, '--보관폴더', path.join(폴더, '보관'), '--갈래', 'text_pop', '--개수', '0'], { encoding: 'utf8' });
  assert.equal(찼음.status, 0, 찼음.stdout + 찼음.stderr);
});

test('R2 P2: 공개 파일 이름은 겹침이 풀릴 때까지 _2 · _3을 붙여 서로 다른 원본이 같은 public 파일을 쓰지 않는다', () => {
  const 큐 = { durationSec: 10, events: ['e1', 'e2', 'e3', 'e4'].map((id, i) => ({ id, atSec: i + 1, durSec: 0.3 })) };
  const 매칭 = { 폴더: path.join(os.tmpdir(), '보관'), matches: [
    { id: 'e1', file: 'x/a.wav' }, { id: 'e2', file: 'y/a.wav' }, { id: 'e3', file: 'z/a_2.wav' }, { id: 'e4', file: 'x/a.wav' },
  ] };
  const 트랙 = 리모션트랙만들기(큐, 매칭);
  const src = Object.fromEntries(트랙.events.map((e) => [e.id, e.src]));
  assert.equal(src.e1, 'sfx/a.wav');
  assert.equal(src.e2, 'sfx/a_2.wav');
  assert.equal(src.e3, 'sfx/a_2_2.wav');
  assert.equal(src.e4, 'sfx/a.wav', '같은 원본은 같은 이름');
  const 계획 = 리모션복사계획(큐, 매칭, { remotion폴더: path.join(os.tmpdir(), 'r') });
  assert.equal(new Set(계획.map((c) => c.대상.toLowerCase())).size, 계획.length);
  assert.equal(계획.length, 3);
});

test('R2 P1: 리모션반영은 WAV를 모두 복사한 뒤에만 sfx_트랙.json을 원자 교체하고, 복사가 실패하면 기존 트랙을 덮지 않는다', (t) => {
  const 폴더 = 임시(t, 'sfx_리모션반영_');
  const 원 = path.join(폴더, '보관');
  fs.mkdirSync(원, { recursive: true });
  fs.writeFileSync(path.join(원, 'a.wav'), 'A');
  fs.writeFileSync(path.join(원, 'b.wav'), 'B');
  const remotion = path.join(폴더, 'remotion');
  const 밖 = path.join(remotion, 'src', 'sfx_트랙.json');
  fs.mkdirSync(path.dirname(밖), { recursive: true });
  fs.writeFileSync(밖, '기존 트랙');
  const 계획 = ['a.wav', 'b.wav'].map((f) => ({ 원본: path.join(원, f), 대상: path.join(remotion, 'public', 'sfx', f), src: `sfx/${f}`, sha256: sha(fs.readFileSync(path.join(원, f))) }));
  const 트랙 = { fps: 30, events: [] };
  let n = 0;
  const 실패 = 리모션반영(트랙, 계획, 밖, { copyImpl: (a, b) => { n += 1; if (n === 2) throw new Error('디스크 가득'); fs.copyFileSync(a, b); } });
  assert.equal(실패.통과, false);
  assert.match(실패.까닭, /디스크 가득/);
  assert.equal(fs.readFileSync(밖, 'utf8'), '기존 트랙');
  assert.deepEqual(fs.readdirSync(path.join(remotion, 'public', 'sfx')), [], '이번에 쓴 임시 파일 · 대상이 남지 않는다');
  assert.deepEqual(fs.readdirSync(path.dirname(밖)), ['sfx_트랙.json']);
  // 바꿔 끼우는 도중 실패해도 기존 트랙은 그대로, 새로 생긴 대상은 치운다
  let m = 0;
  const 중간 = 리모션반영(트랙, 계획, 밖, { renameImpl: (a, b) => { m += 1; if (m === 2) throw new Error('잠김'); fs.renameSync(a, b); } });
  assert.equal(중간.통과, false);
  assert.equal(fs.readFileSync(밖, 'utf8'), '기존 트랙');
  assert.deepEqual(fs.readdirSync(path.join(remotion, 'public', 'sfx')), []);
  // 원본이 없으면 아무것도 바꾸지 않는다
  const 없음 = 리모션반영(트랙, [...계획, { 원본: path.join(원, '없음.wav'), 대상: path.join(remotion, 'public', 'sfx', '없음.wav'), src: 'sfx/없음.wav' }], 밖);
  assert.equal(없음.통과, false);
  assert.equal(fs.readFileSync(밖, 'utf8'), '기존 트랙');
  // 성공하면 WAV 둘과 트랙이 모두 들어가고 임시 파일이 남지 않는다
  const 좋음 = 리모션반영(트랙, 계획, 밖);
  assert.equal(좋음.통과, true);
  assert.deepEqual(fs.readdirSync(path.join(remotion, 'public', 'sfx')).sort(), ['a.wav', 'b.wav']);
  assert.deepEqual(JSON.parse(fs.readFileSync(밖, 'utf8')), 트랙);
  assert.deepEqual(fs.readdirSync(path.dirname(밖)), ['sfx_트랙.json']);
});

test('R2 P1 · P2: durSec은 클램프한 원래 초 길이로 남기고, SfxTrack은 sourceFps 기본 30 · 문서는 sourceFps={track.fps}', () => {
  const 큐 = { durationSec: 3, events: [{ id: 'e01', atSec: 1, durSec: 0.517, gainDb: 0 }, { id: 'e02', atSec: 2.8, durSec: 1, gainDb: 0 }] };
  const 매칭 = { matches: [{ id: 'e01', file: 'a.wav', durationSec: 2 }, { id: 'e02', file: 'b.wav', durationSec: 0.9 }] };
  const t30 = 리모션트랙만들기(큐, 매칭, { fps: 30 });
  const e = Object.fromEntries(t30.events.map((x) => [x.id, x]));
  assert.equal(e.e01.durationFrames, 16);
  assert.equal(e.e01.durSec, 0.517, '16/30 = 0.533이 아니라 원래 초');
  assert.equal(Math.round(e.e01.durSec * 60), 31, '60fps에서 31프레임(0.517초) — 30fps 반올림 오차(32프레임)가 번지지 않는다');
  assert.equal(e.e02.durSec, 0.2, '영상 끝(3초)으로 클램프한 초');
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'tools', '편틀', 'src', 'lib', 'SfxTrack.tsx'), 'utf8');
  assert.match(src, /export const DEFAULT_SOURCE_FPS = 30;/);
  assert.match(src, /sourceFps = DEFAULT_SOURCE_FPS \}\) =>/);
  assert.match(src, /<SfxTrack cues=\{track\.events\} sourceFps=\{track\.fps\} \/>/);
  const 도움 = spawnSync(process.execPath, [사전CLI, '도움말'], { encoding: 'utf8' });
  assert.match(도움.stdout, /<SfxTrack cues=\{track\.events\} sourceFps=\{track\.fps\} \/>/);
  // 기본 30에서 옛 프레임 전용 트랙(30fps, 60프레임 = 2초)은 60fps에서 120프레임 = 정확히 2초
  assert.equal(Math.round((60 * 60) / 30), 120);
});

test('R2 P2: 판본맞추기 길이는 내림해 1/24초 샷 끝을 넘지 않는다', () => {
  const r = 판본큐맞추기({ events: [{ id: 'e01', atSec: 0, durSec: 1, layer: '사건', shotId: 'a', shotRelSec: 0 }] },
    [{ shotId: 'a', startSec: 0, durSec: 1 / 24 }, { shotId: 'b', startSec: 1 / 24, durSec: 2 }]);
  assert.equal(r.events[0].durSec, 0.041);
  assert.ok(r.events[0].atSec + r.events[0].durSec <= 1 / 24 + 1e-12);
  // 남은 자리가 0.001초도 안 되면 뺀다
  const 좁음 = 판본큐맞추기({ events: [{ id: 'e02', atSec: 0, durSec: 1, layer: '사건', shotId: 'a', shotRelSec: 0 }] },
    [{ shotId: 'a', startSec: 0, durSec: 0.0005 }, { shotId: 'b', startSec: 0.0005, durSec: 2 }]);
  assert.equal(좁음.events.length, 0);
  assert.equal(좁음.판본맞춤.빠진것[0].id, 'e02');
});

test('R2 P2: shotId가 붙은 바탕 큐는 그 샷이 판본에 없어도 버리지 않고 영상 길이 안에서 유지한다', () => {
  const 원본 = { durationSec: 10, shots: [{ shotId: 's1', startSec: 0, durSec: 4 }, { shotId: 's9', startSec: 4, durSec: 6 }], events: [
    { id: 'b09', atSec: 1, durSec: 20, layer: '바탕', shotId: 's9', shotRelSec: 0, gainDb: -30, fadeInSec: 0.5, fadeOutSec: 0.5 },
    { id: 'e09', atSec: 5, durSec: 0.5, layer: '사건', shotId: 's9', shotRelSec: 1, gainDb: -12 },
    { id: 'b10', atSec: 8, durSec: 1, layer: '바탕', shotId: 's9' },
  ] };
  const r = 판본큐맞추기(원본, [{ shotId: 's1', startSec: 0, durSec: 3 }, { shotId: 's2', startSec: 3, durSec: 4 }]);
  const b = r.events.find((x) => x.id === 'b09');
  assert.ok(b, '바탕은 남는다');
  assert.equal(b.atSec, 1);
  assert.equal(b.durSec, 6, '판본 영상 길이(7초) 안으로');
  assert.equal(b.shotId, undefined);
  assert.equal(r.events.some((x) => x.id === 'e09'), false, '사건 층은 예전처럼 뺀다');
  assert.ok(r.판본맞춤.빠진것.some((x) => x.id === 'b10'), '영상 길이 밖 바탕은 뺀다');
});

// ─────────────── 12-07 3차 다듬기 회귀
test('3차 P1: CC0 증서 주소는 /publicdomain/zero/<판 번호>/ 공식 경로만 통과한다', () => {
  for (const ok of ['https://creativecommons.org/publicdomain/zero/1.0/', 'https://creativecommons.org/publicdomain/zero/1.0', 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
    'https://creativecommons.org/publicdomain/zero/1.0/deed.zh-hans', 'https://www.creativecommons.org/publicdomain/zero/1.0/legalcode', 'https://creativecommons.org/publicdomain/zero/1.0/?ref=x']) {
    assert.equal(cc0증서주소인가(ok), true, ok);
  }
  for (const bad of ['https://creativecommons.org/publicdomain/zero/not-a-deed/', 'https://creativecommons.org/publicdomain/zero/', 'https://creativecommons.org/publicdomain/zero/1/',
    'https://creativecommons.org/publicdomain/zero/1.0/extra/', 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko/x', 'https://creativecommons.org/publicdomain/zero/1.0x/']) {
    assert.equal(cc0증서주소인가(bad), false, bad);
  }
});

test('3차 P1: Linux/macOS에서는 UNC · 드라이브만 · 역슬래시 경로를 어느 출처에서 왔든 막는다', () => {
  const 옛 = process.env.SYNK_SFX_DICT;
  try {
    delete process.env.SYNK_SFX_DICT;
    for (const bad of ['\\\\server\\share\\sfx', 'C:sfx', 'data\\sfx', '/srv/sfx\\dict']) {
      assert.throws(() => 보관폴더정하기({}, bad, { platform: 'linux' }), /Windows (드라이브 )?경로/, bad);
      assert.throws(() => 보관폴더정하기({ 보관폴더기본: bad }, undefined, { platform: 'darwin' }), /장부의 보관폴더기본/, bad);
    }
    process.env.SYNK_SFX_DICT = '\\\\nas\\sfx';
    assert.throws(() => 보관폴더정하기({}, undefined, { platform: 'linux' }), /UNC/);
    assert.equal(보관폴더정하기({}, undefined, { platform: 'win32' }), path.resolve('\\\\nas\\sfx'), 'Windows에서는 UNC를 그대로 쓴다');
    delete process.env.SYNK_SFX_DICT;
    assert.equal(보관폴더정하기({}, '/srv/sfx', { platform: 'linux' }), path.resolve('/srv/sfx'));
  } finally { if (옛 === undefined) delete process.env.SYNK_SFX_DICT; else process.env.SYNK_SFX_DICT = 옛; }
});

test('3차 P1: 리모션반영은 복사한 임시 파일의 sha256을 매칭과 대조하고, 트랙 쓰기가 실패하면 덮어쓴 기존 WAV를 되살린다', (t) => {
  const 폴더 = 임시(t, 'sfx_리모션롤백_');
  const 원 = path.join(폴더, '보관');
  fs.mkdirSync(원, { recursive: true });
  fs.writeFileSync(path.join(원, 'a.wav'), 'A');
  fs.writeFileSync(path.join(원, 'b.wav'), 'B');
  const remotion = path.join(폴더, 'remotion');
  const 공개 = path.join(remotion, 'public', 'sfx');
  const 밖 = path.join(remotion, 'src', 'sfx_트랙.json');
  fs.mkdirSync(공개, { recursive: true });
  fs.mkdirSync(path.dirname(밖), { recursive: true });
  fs.writeFileSync(밖, '기존 트랙');
  fs.writeFileSync(path.join(공개, 'a.wav'), '옛 A');
  const 계획 = ['a.wav', 'b.wav'].map((f) => ({ 원본: path.join(원, f), 대상: path.join(공개, f), src: `sfx/${f}`, sha256: sha(fs.readFileSync(path.join(원, f))) }));
  const 트랙 = { fps: 30, events: [] };

  // 검증 뒤 원본이 바뀌어(TOCTOU) 복사본이 매칭 sha256과 다르면 아무것도 바꾸지 않는다
  const 바뀜 = 리모션반영(트랙, 계획, 밖, { copyImpl: (a, b) => fs.writeFileSync(b, path.basename(a) === 'b.wav' ? '바뀐 B' : fs.readFileSync(a)) });
  assert.equal(바뀜.통과, false);
  assert.match(바뀜.까닭, /sha256/);
  assert.equal(fs.readFileSync(path.join(공개, 'a.wav'), 'utf8'), '옛 A');
  assert.deepEqual(fs.readdirSync(공개), ['a.wav']);
  assert.equal(fs.readFileSync(밖, 'utf8'), '기존 트랙');

  // sha256이 없는 계획은 대조할 수 없으니 막는다
  const 없음 = 리모션반영(트랙, 계획.map(({ sha256, ...c }) => c), 밖);
  assert.equal(없음.통과, false);
  assert.match(없음.까닭, /sha256/);

  // 트랙 쓰기가 실패하면 새로 쓴 b.wav는 지우고 덮어쓴 a.wav는 옛 내용으로 되살린다 — 임시 · 백업 파일도 남지 않는다
  const 트랙실패 = 리모션반영(트랙, 계획, 밖, { renameImpl: (a, b) => { if (b === 밖) throw new Error('트랙 잠김'); fs.renameSync(a, b); } });
  assert.equal(트랙실패.통과, false);
  assert.match(트랙실패.까닭, /트랙 잠김/);
  assert.equal(fs.readFileSync(path.join(공개, 'a.wav'), 'utf8'), '옛 A');
  assert.deepEqual(fs.readdirSync(공개), ['a.wav']);
  assert.deepEqual(fs.readdirSync(path.dirname(밖)), ['sfx_트랙.json']);
  assert.equal(fs.readFileSync(밖, 'utf8'), '기존 트랙');

  // 두 번째 WAV를 끼우다 실패해도 앞서 덮은 a.wav를 되살린다
  const 중간 = 리모션반영(트랙, 계획, 밖, { renameImpl: (a, b) => { if (b === path.join(공개, 'b.wav')) throw new Error('b 잠김'); fs.renameSync(a, b); } });
  assert.equal(중간.통과, false);
  assert.equal(fs.readFileSync(path.join(공개, 'a.wav'), 'utf8'), '옛 A');
  assert.deepEqual(fs.readdirSync(공개), ['a.wav']);

  // 성공하면 새 WAV가 들어가고 백업은 지운다
  const 좋음 = 리모션반영(트랙, 계획, 밖);
  assert.equal(좋음.통과, true);
  assert.equal(fs.readFileSync(path.join(공개, 'a.wav'), 'utf8'), 'A');
  assert.deepEqual(fs.readdirSync(공개).sort(), ['a.wav', 'b.wav']);
  assert.deepEqual(JSON.parse(fs.readFileSync(밖, 'utf8')), 트랙);
});

test('3차 P1: 리모션복사계획은 매칭의 sha256을 계획에 싣는다', () => {
  const 큐 = { durationSec: 5, events: [{ id: 'e1', atSec: 1, durSec: 0.3 }] };
  const 계획 = 리모션복사계획(큐, { 폴더: os.tmpdir(), matches: [{ id: 'e1', file: 'a.wav', sha256: 해시('B') }] }, { remotion폴더: path.join(os.tmpdir(), 'r') });
  assert.equal(계획[0].sha256, 해시('b'));
});

test('3차 P1: 받기(wav변환 끔)는 원본을 임시 파일에 받고 검증을 통과한 뒤에만 바꿔 끼우며, 다른 프로세스의 임시 파일은 지우지 않는다', async (t) => {
  const 밖 = 임시(t, 'sfx_원본원자_');
  const 후보 = { id: 'r1', title: 'Pop', license: 'cc0', licenseRaw: 'cc0', license_version: '1.0', license_url: CC0, foreign_landing_url: 'https://freesound.org/s/1/', url: 'https://x/r1.wav', filetype: 'wav', durationSec: 0.4 };
  const 원본 = path.join(밖, 'ov_r1_Pop.wav');
  const 남의임시 = `${원본}.tmp-999999`;
  fs.writeFileSync(남의임시, '다른 프로세스가 받는 중');
  let 길이 = 99;
  const 잰곳 = [];
  const 공통 = {
    밖, 개수: 1, wav변환: false, cc0전용: true, 조용히: true, 검색Impl: async () => ({ 후보: [후보] }),
    길이Impl: (f) => { 잰곳.push({ f, 원본있음: fs.existsSync(원본) }); return 길이; },
    fetchImpl: async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from('새 원본') }),
  };
  const r1 = await 받기('pop', 공통);
  assert.equal(r1.받은것.length, 0);
  assert.equal(잰곳[0].f, `${원본}.tmp-${process.pid}`, '길이는 임시 원본에서 잰다');
  assert.equal(잰곳[0].원본있음, false, '검증 전에는 원본 자리에 쓰지 않는다');
  assert.equal(fs.existsSync(원본), false, '탈락한 원본은 최종 자리에 남지 않는다');
  assert.equal(fs.existsSync(`${원본}.tmp-${process.pid}`), false);
  assert.equal(fs.readFileSync(남의임시, 'utf8'), '다른 프로세스가 받는 중', '다른 프로세스의 임시 파일은 건드리지 않는다');
  길이 = 0.4;
  const r2 = await 받기('pop', 공통);
  assert.equal(r2.받은것.length, 1);
  assert.equal(fs.readFileSync(원본, 'utf8'), '새 원본');
  assert.equal(r2.받은것[0].sha256, sha(Buffer.from('새 원본')));
  assert.equal(fs.existsSync(`${원본}.tmp-${process.pid}`), false);
  assert.equal(fs.existsSync(남의임시), true);
});

test('3차 P1: 사전채우기는 모자란 수를 새 항목으로 채운 뒤에도 같은 sha256의 기존 결함 항목 증빙을 갈아 끼운다', async (t) => {
  const 폴더 = 임시(t, 'sfx_결함우선_');
  const 보관 = path.join(폴더, '보관');
  const 장부 = path.join(폴더, '장부.json');
  const 옛내용 = Buffer.from('RIFF-팝-옛');
  const 새내용 = Buffer.from('RIFF-팝-새');
  const d = 시험사전();
  d.보관폴더기본 = 'D:\\data\\synk-sfx-dict';
  const g = d.갈래목록.find((x) => x.id === 'text_pop');
  g.항목 = [사전항목({ id: 'p1', file: 'text_pop/ov_p1.wav', sha256: sha(옛내용), license_url: '', licenseProof: '' })];
  fs.writeFileSync(장부, JSON.stringify(d));
  const 줄 = (id, 내용) => ({ id, file: `ov_${id}.wav`, title: id, creator: 'c', license: 'cc0', license_version: '1.0', license_url: CC0, foreign_landing_url: `https://freesound.org/s/${id}/`,
    licenseProof: `cc0 1.0 (${CC0})`, verifiedAt: '2026-12-07T02:00:00.000Z', sha256: sha(내용), durationSec: 0.3, query: 'pop' });
  const 받기Impl = async (q, o) => {
    fs.mkdirSync(o.밖, { recursive: true });
    fs.writeFileSync(path.join(o.밖, 'ov_p2.wav'), 새내용);
    fs.writeFileSync(path.join(o.밖, 'ov_p1.wav'), 옛내용);
    // 새 항목이 먼저 와서 모자란 1개를 채운다 — 예전에는 여기서 멈춰 p1 결함이 그대로 남았다
    return { 받은것: [줄('p2', 새내용), 줄('p1', 옛내용)], 실패: [] };
  };
  const r = await 사전채우기({ 사전경로: 장부, 보관폴더: 보관, 갈래들: 'text_pop', 개수: 1, 받기Impl, 조용히: true });
  const 새 = 사전읽기(장부).갈래목록.find((x) => x.id === 'text_pop').항목;
  const p1 = 새.find((x) => x.sha256 === sha(옛내용));
  assert.ok(p1);
  assert.deepEqual(항목문제(p1), [], '기존 결함 항목의 증빙이 갱신됐다');
  assert.equal(p1.license_url, CC0);
  assert.equal(r.보고[0].갱신, 1);
  assert.equal(새.length, 2);
});

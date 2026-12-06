// SFX 파이프라인(Openverse 수집 · 네온 큐 검증 · ffmpeg 믹스) 단위 시험 — 네트워크 없이 모의 데이터로만 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  라이선스정규화, 금지라이선스인가, 허용라이선스목록, 라이선스통과, 길이초, 후보거르기, 검색주소, 검색,
  받아오기, earshot결과읽기, 큐항목들, 라이선스장부합치기, 일괄, WAV변환명령,
} from '../tools/sfx_오픈버스.mjs';
import { 큐검증, 믹스계획, ffprobe정보읽기, 컷표요약, 지시문만들기, 매칭맵 } from '../tools/sfx_네온설계.mjs';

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

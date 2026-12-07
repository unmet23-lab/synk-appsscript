// 트랙 B — 라디오 밀도 제어(--예비보강끔)와 중단 복구 실증(아스트라 P1 후보 검증).
// 가짜 index.mjs · sns-발행.js로 단계 순서와 업로드 횟수를 센다. 「유튜브」 업로드 장부는 실행을 넘어 이어져 중복 발행을 잡는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as AUTO from '../tools/라디오제작/자동실행.mjs';

const DATE = '2026-12-05';
const touch = (file, body = '{}') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); return file; };
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function setup(t, name) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `라디오밀도-${name}-`));
  const episodeDir = path.join(base, 'ep');
  t.after(() => {
    fs.rmSync(base, { recursive: true, force: true });
    fs.rmSync(AUTO.stageRootOf(DATE, episodeDir), { recursive: true, force: true }); // 저장소 밖 회차라 .tmp/라디오발행에 스테이징한다
  });
  const cardsRoot = path.join(base, 'cards');
  touch(path.join(cardsRoot, DATE, '서버_content-radio-muse-1600.json'));
  const stateDir = path.join(base, 'state');
  return { base, episodeDir, stateDir,
    common: { date: DATE, cardsRoot, episodeDir, stateDir, log: () => {}, skipTelegram: true, renderThumbImpl: async (o) => { touch(o.outPath, 'jpg'); } } };
}

/** 실행을 넘어 이어지는 「유튜브」: 항목 id별 실제 업로드 횟수. */
const newYoutube = () => ({ uploads: new Map(), count(id) { return this.uploads.get(id) || 0; } });

/**
 * 가짜 index.mjs · sns-발행.js. totalSec: 4부 합본 길이(35분 미만이면 needs_reserve), shorts: 렌더가 쇼츠 세 편을 남기는가,
 * crash(op): 그 호출에서 프로세스가 죽은 것처럼 던진다(op = { script, args, phase: 'before'|'after' }).
 */
function fakeRunner({ youtube, totalSec = 2520, shorts = false, videoId = 'MAINvid0001', crash = () => false, minMinAware = false } = {}) {
  const calls = [];
  const die = (op) => { if (crash(op)) throw new Error(`중단 흉내(${op.phase}): ${op.args.slice(0, 2).join(' ')}`); };
  const runNode = (script, args) => {
    calls.push([script, ...args]);
    die({ script, args, phase: 'before' });
    const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
    if (script.endsWith('sns-발행.js')) {
      const [op, plan] = args;
      const only = args.includes('--항목') ? args[args.indexOf('--항목') + 1].split(',') : null;
      if (op === '--준비') {
        const root = args[args.indexOf('--묶음') + 1], out = args[args.indexOf('--출력') + 1];
        const items = fs.readdirSync(root).filter((n) => /^\d{2}-synkbrief-youtube/.test(n)).sort()
          .map((id) => ({ id, errors: fs.existsSync(path.join(root, id, 'video.mp4')) ? [] : ['video.mp4 없음'] }));
        touch(out, JSON.stringify({ items }));
        return { status: items.some((x) => x.errors.length) ? 2 : 0, stdout: '', stderr: '' };
      }
      if (op === '--발행') {
        const file = plan.replace(/\.json$/, '.결과.json');
        const result = fs.existsSync(file) ? readJson(file) : { schema: 'synk-sns-publish-result/v1', items: {} };
        for (const id of only || ['01-synkbrief-youtube']) {
          youtube.uploads.set(id, youtube.count(id) + 1);
          const vid = id === '01-synkbrief-youtube' ? videoId : `SHORT${id.slice(-3)}vid`;
          result.items[id] = { state: 'private', id: vid, url: `https://www.youtube.com/watch?v=${vid}` };
          touch(file, JSON.stringify(result));
        }
        die({ script, args, phase: 'after' }); // 올리고 결과를 스테이징에 쓴 직후, 회차로 되돌려 적기 전에 죽는다
      }
      return ok();
    }
    const [cmd] = args;
    const ep = cmd === '브리프' ? args[args.indexOf('--회차') + 1] : args[1];
    const stateFile = path.join(ep, 'episode_state.json');
    if (cmd === '브리프') {
      const reserve = args.includes('--예비');
      const corners = [1, 2, 3, 4, ...(reserve ? [5] : [])].map((index) => ({ index, motion: `안건 ${index}`, cardTitle: `소식 ${index}`, reserve: index === 5 }));
      touch(path.join(ep, 'brief.json'), JSON.stringify({ corners, held: [] }));
      if (!fs.existsSync(stateFile)) touch(stateFile, JSON.stringify({ corners: corners.filter((c) => !c.reserve).map((c) => ({ index: c.index, state: 'normalized' })) }));
      return ok('보류 코너 없음');
    }
    if (cmd === '합본') {
      const state = readJson(stateFile);
      if (args.includes('--예비추가')) {
        state.corners.push({ index: 5, state: 'pending', reserve: true });
        touch(stateFile, JSON.stringify(state));
        return { status: 2, stdout: '예비 5부를 더했습니다.', stderr: '' };
      }
      const sec = totalSec + (state.corners.length >= 5 ? 600 : 0);
      // minMinAware: 새 index.mjs처럼 --최소분을 따른다(아니면 --최소분을 모르는 구형 러너처럼 늘 35분).
      const minMin = minMinAware && args.includes('--최소분') ? Number(args[args.indexOf('--최소분') + 1]) : 35;
      if (sec < minMin * 60) {
        touch(path.join(ep, 'assembly_verdict.json'), JSON.stringify({ status: state.corners.length < 5 ? 'needs_reserve' : 'held_duration', totalSec: sec }));
        return { status: 2, stdout: `${(sec / 60).toFixed(1)}분 — 35분 미만(needs_reserve).`, stderr: '' };
      }
      touch(path.join(ep, 'assembly_verdict.json'), JSON.stringify({ status: 'ok', totalSec: sec }));
      touch(path.join(ep, 'chapters.json'), JSON.stringify({ totalSec: sec, corners: [] }));
      return ok('합본 끝');
    }
    if (cmd === '발행정보') touch(path.join(ep, '발행정보.json'), JSON.stringify({ title: '안건 1 | SYNK 브리핑 AI 토론 라디오', shorts: shorts ? [{ id: 'hl_1' }] : [] }));
    if (cmd === '렌더') {
      touch(path.join(ep, 'render', 'episode_16x9.meta.json'), JSON.stringify({ introOffsetSec: 6.75 }));
      if (shorts && !args.includes('--쇼츠제외')) {
        touch(path.join(ep, 'shorts', 'shorts.json'), JSON.stringify([1, 2, 3].map((n) => ({ id: `hl_${n}` }))));
        for (const n of [1, 2, 3]) touch(path.join(ep, 'shorts', `hl_${n}.mp4`), 'mp4');
      }
    }
    if (cmd === '패키지') {
      touch(path.join(ep, '발행', '01-synkbrief-youtube', '원고.json'), JSON.stringify({ id: '01-synkbrief-youtube' }));
      touch(path.join(ep, '발행', '01-synkbrief-youtube', 'video.mp4'), 'main');
      if (shorts) {
        const vid = args.includes('--본편영상ID') ? args[args.indexOf('--본편영상ID') + 1] : null;
        const packaged = [];
        for (const n of [1, 2, 3]) {
          const id = `0${n + 1}-synkbrief-youtube-hl${n}`;
          touch(path.join(ep, '발행', id, '원고.json'), JSON.stringify({ id, caption: vid ? `https://www.youtube.com/watch?v=${vid}&t=${n * 100}s` : '채널 본편' }));
          touch(path.join(ep, '발행', id, 'video.mp4'), 'short');
          packaged.push(id);
        }
        touch(path.join(ep, '발행', 'shorts_packaged.json'), JSON.stringify({ schema: 'synkbrief-shorts-packaged/v1', mainVideoId: vid, packaged, skipped: [] }));
      }
    }
    return ok(`${cmd} 끝`);
  };
  return { calls, runNode };
}
const seq = (calls) => calls.map((c) => (c[0].endsWith('index.mjs') ? [c[1], ...c.slice(2).filter((a) => a.startsWith('--'))].join(' ')
  : `발행 ${c[1]}${c.includes('--항목') ? ` ${c[c.indexOf('--항목') + 1]}` : ''}`));
/** 죽은 프로세스가 남긴 잠금(강제 종료 흉내) — 다음 실행이 pid를 보고 치워야 한다. */
function staleLock(stateDir) {
  const dead = spawnSync(process.execPath, ['-e', '0']).pid;
  touch(path.join(stateDir, 'radio-auto.lock'), `radio-auto-${dead} ${new Date().toISOString()} pid=${dead} deadbeef0000`);
}

// ── --예비보강끔 ─────────────────────────────────────────────
test('--예비보강끔: 인자는 켰을 때만 noReservePad를 싣는다(기본 객체 모양 그대로)', () => {
  assert.deepEqual(AUTO.parseAutoArgs(['--예비보강끔']), { noReservePad: true });
  assert.deepEqual(AUTO.parseAutoArgs(['--날짜', '2026-12-07', '--다시']), { date: '2026-12-07', force: true });
  assert.equal('noReservePad' in AUTO.parseAutoArgs([]), false);
  assert.equal(AUTO.DENSITY_MIN_SEC, 28 * 60);
});

test('--예비보강끔: 31분 needs_reserve 회차는 예비 5부 없이 4부 밀도 그대로 끝까지 올린다', async (t) => {
  const s = setup(t, '31분');
  const youtube = newYoutube();
  const fake = fakeRunner({ youtube, totalSec: 31 * 60 });
  const { code, report } = await AUTO.runAutoEpisode({ ...s.common, ...AUTO.parseAutoArgs(['--예비보강끔']), runNode: fake.runNode });
  assert.equal(code, 0, JSON.stringify(report));
  assert.equal(report.status, 'uploaded');
  assert.equal(report.reserveSkippedForDensity, true);
  assert.equal(report.reserveAdded, undefined);
  assert.deepEqual(seq(fake.calls), [
    '브리프 --회차 --수집일', '노트북', '합본 --최소분',
    '자막 --자동번역', '발행정보 --자동번역', '자료받기', '큐시트 --승인자료만', '매니페스트 --승인자료만', '렌더', '패키지 --썸네일',
    '발행 --준비', '발행 --승인', '발행 --발행',
  ]);
  assert.equal(fake.calls.some((c) => c.includes('--예비') || c.includes('--예비추가')), false, '예비 5부를 억지로 붙이지 않는다');
  assert.equal(youtube.count('01-synkbrief-youtube'), 1);
  assert.equal(readJson(path.join(s.episodeDir, 'auto_result.json')).reserveSkippedForDensity, true);
});

test('--예비보강끔: 25분 회차는 예비 보강 없이 여전히 held_duration(종료 2)으로 막힌다', async (t) => {
  const s = setup(t, '25분');
  const fake = fakeRunner({ youtube: newYoutube(), totalSec: 25 * 60 });
  const { code, report } = await AUTO.runAutoEpisode({ ...s.common, noReservePad: true, runNode: fake.runNode });
  assert.deepEqual([code, report.status, report.step], [2, 'held_duration', '합본']);
  assert.match(report.reason, /25\.0분\(needs_reserve\)/);
  assert.equal(report.reserveSkippedForDensity, undefined);
  assert.deepEqual(seq(fake.calls), ['브리프 --회차 --수집일', '노트북', '합본 --최소분']);
  // GE6: 보고와 사유는 실제 적용한 기준(28~60분)을 적고, 35~60분이라고 하지 않는다
  assert.equal(report.durationMinMin, 28);
  assert.match(report.reason, /기준 28~60분/);
  const text = AUTO.formatTelegramSummary(report);
  assert.match(text, /분량 기준\(28~60분\)/);
  assert.doesNotMatch(text, /35/);
  assert.equal(readJson(path.join(s.episodeDir, 'auto_result.json')).durationMinMin, 28);
});

test('GE6: --예비보강끔 없이 분량 보류면 텔레그램은 기본 35~60분 기준을 적는다(기준 값이 없던 옛 보고도 35)', async (t) => {
  const s = setup(t, '기본보류');
  // 예비 5부를 붙여도(+10분) 35분에 못 미치는 20분 회차
  const fake = fakeRunner({ youtube: newYoutube(), totalSec: 20 * 60 });
  const { code, report } = await AUTO.runAutoEpisode({ ...s.common, runNode: fake.runNode });
  assert.deepEqual([code, report.status, report.durationMinMin], [2, 'held_duration', 35]);
  assert.match(report.reason, /기준 35~60분/);
  assert.match(AUTO.formatTelegramSummary(report), /분량 기준\(35~60분\)/);
  assert.match(AUTO.formatTelegramSummary({ status: 'held_duration', date: DATE }), /분량 기준\(35~60분\)/);
});

test('--예비보강끔이 없으면 31분 회차는 예전처럼 예비 5부를 한 번 보강한다(기본 동작 불변)', async (t) => {
  const s = setup(t, '기본');
  const fake = fakeRunner({ youtube: newYoutube(), totalSec: 31 * 60 });
  const { code, report } = await AUTO.runAutoEpisode({ ...s.common, skipUpload: true, runNode: fake.runNode });
  assert.deepEqual([code, report.status, report.reserveAdded, report.reserveSkippedForDensity], [0, 'packaged', true, undefined]);
  assert.deepEqual(seq(fake.calls).slice(0, 7), ['브리프 --회차 --수집일', '노트북', '합본', '브리프 --회차 --수집일 --예비', '합본 --예비추가', '노트북', '합본']);
  const firstAssemble = fake.calls.find((c) => c[1] === '합본');
  assert.deepEqual(firstAssemble.slice(1), ['합본', s.episodeDir], '꺼졌을 때 합본 인자는 예전 그대로');
});

test('--예비보강끔: 합본 단계에 정확히 --최소분 28을 넘기고 --예비추가는 넘기지 않는다', async (t) => {
  assert.equal(AUTO.DENSITY_MIN_MIN, 28);
  assert.deepEqual(AUTO.assembleArgs('ep', true), ['합본', 'ep', '--최소분', '28']);
  assert.deepEqual(AUTO.assembleArgs('ep', false), ['합본', 'ep']);
  assert.deepEqual(AUTO.assembleArgs('ep'), ['합본', 'ep']);
  const s = setup(t, '인자');
  const fake = fakeRunner({ youtube: newYoutube(), totalSec: 31 * 60, minMinAware: true });
  const { code, report } = await AUTO.runAutoEpisode({ ...s.common, skipUpload: true, ...AUTO.parseAutoArgs(['--예비보강끔']), runNode: fake.runNode });
  const assembles = fake.calls.filter((c) => c[1] === '합본');
  assert.deepEqual(assembles.map((c) => c.slice(1)), [['합본', s.episodeDir, '--최소분', '28']]);
  assert.equal(fake.calls.some((c) => c.includes('--예비추가') || c.includes('--예비')), false);
  // 새 index.mjs(--최소분 28을 따름)는 31분에서 바로 exit 0 — 안전 처리(reserveSkippedForDensity) 없이 통과한다.
  assert.deepEqual([code, report.status, report.reserveSkippedForDensity, report.reserveAdded], [0, 'packaged', undefined, undefined]);
  assert.equal(readJson(path.join(s.episodeDir, 'assembly_verdict.json')).status, 'ok');
  assert.ok(fs.existsSync(path.join(s.episodeDir, 'chapters.json')));
});

test('--예비보강끔: --최소분을 따르는 러너도 24분이면 예비 보강 없이 held_duration(종료 2)', async (t) => {
  const s = setup(t, '24분');
  const fake = fakeRunner({ youtube: newYoutube(), totalSec: 24 * 60, minMinAware: true });
  const { code, report } = await AUTO.runAutoEpisode({ ...s.common, noReservePad: true, runNode: fake.runNode });
  assert.deepEqual([code, report.status, report.step, report.reserveSkippedForDensity], [2, 'held_duration', '합본', undefined]);
  assert.match(report.reason, /24\.0분\(needs_reserve\)/);
  assert.deepEqual(seq(fake.calls), ['브리프 --회차 --수집일', '노트북', '합본 --최소분']);
});

// ── 실제 index.mjs 합본 --최소분 ─────────────────────────────
const RADIO = await import('../tools/라디오제작/index.mjs');
const { wavHeader } = await import('../tools/라디오제작/lib/공용.mjs');
/** 48kHz 스테레오 16-bit 무음 WAV(데이터는 0으로 채운 희소 파일). */
function silentWav(file, sec) {
  const bytes = Math.round(sec * 48000) * 4;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, wavHeader(bytes));
  fs.truncateSync(file, 44 + bytes);
}
/** 4부 회차를 정규화까지 마친 상태로 만든다. 징글 3번(각 1.8초)을 빼고 전체가 totalMin분이 되게 나눈다. */
function realEpisode(t, name, totalMin) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `라디오밀도-실합본-${name}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const per = (totalMin * 60 - 3 * 1.8) / 4;
  const corners = [1, 2, 3, 4].map((index) => {
    const wavPath = path.join('corners', `corner_${index}.wav`);
    silentWav(path.join(dir, wavPath), per);
    return { index, title: `${index}부`, state: 'normalized', wavPath };
  });
  touch(path.join(dir, 'episode_state.json'), JSON.stringify({ corners }));
  return dir;
}
const runAssemble = async (argv) => { const logs = []; const code = await RADIO.commands.합본(RADIO.parseArgs(argv), { log: (x) => logs.push(String(x)) }); return { code, logs }; };

test('index.mjs: --최소분은 값 받는 깃발이고, 1 이상 60 미만의 유한한 수만 받는다', async () => {
  assert.deepEqual(RADIO.parseArgs(['ep', '--최소분', '28']), { _: ['ep'], '--최소분': '28' });
  assert.throws(() => RADIO.parseArgs(['ep', '--최소분']), /--최소분 뒤에 값이 필요/);
  assert.equal(RADIO.parseMinMinutes(undefined), 35);
  assert.equal(RADIO.parseMinMinutes('28'), 28);
  assert.equal(RADIO.parseMinMinutes('1'), 1);
  assert.equal(RADIO.parseMinMinutes('59.5'), 59.5);
  for (const bad of ['0', '0.5', '60', '75', '-5', 'abc', 'Infinity', 'NaN', ' ']) {
    assert.throws(() => RADIO.parseMinMinutes(bad), /--최소분은 1 이상 60 미만/, bad);
    await assert.rejects(runAssemble(['없는-회차', '--최소분', bad]), /--최소분은 1 이상 60 미만/, bad);
  }
});

test('index.mjs 합본 --최소분 28: 실제 31분 4부 회차가 exit 0으로 episode_full.wav와 chapters.json을 만든다(기본 35분은 needs_reserve)', async (t) => {
  const dir = realEpisode(t, '31분', 31);
  // 기본(--최소분 없음): 예전처럼 35분 미만 needs_reserve, 소리를 만들지 않는다.
  const before = await runAssemble([dir]);
  assert.equal(before.code, 2);
  assert.match(before.logs.join('\n'), /31\.0분 — 35분 미만\(needs_reserve\)/);
  assert.equal(readJson(path.join(dir, 'assembly_verdict.json')).status, 'needs_reserve');
  assert.equal(fs.existsSync(path.join(dir, 'episode_full.wav')), false);
  assert.equal(fs.existsSync(path.join(dir, 'chapters.json')), false);
  // --최소분 28: 바로 통과.
  const r = await runAssemble([dir, '--최소분', '28']);
  assert.equal(r.code, 0, r.logs.join('\n'));
  assert.match(r.logs.join('\n'), /합본 31\.00분/);
  assert.ok(fs.statSync(path.join(dir, 'episode_full.wav')).size > 31 * 60 * 48000 * 4 * 0.99);
  const ch = readJson(path.join(dir, 'chapters.json'));
  assert.equal(ch.verdict.status, 'ok');
  assert.ok(Math.abs(ch.verdict.totalSec - 31 * 60) < 1, String(ch.verdict.totalSec));
  assert.deepEqual(ch.corners.map((c) => c.index), [1, 2, 3, 4]);
  assert.equal(readJson(path.join(dir, 'assembly_verdict.json')).status, 'ok');
});

test('index.mjs 합본 --최소분 28: 실제 24분 회차는 소리 · 챕터를 만들지 않고 exit 2로 멈춘다', async (t) => {
  const dir = realEpisode(t, '24분', 24);
  const r = await runAssemble([dir, '--최소분', '28']);
  assert.equal(r.code, 2);
  assert.match(r.logs.join('\n'), /24\.0분 — 28분 미만\(needs_reserve\)/);
  assert.equal(fs.existsSync(path.join(dir, 'episode_full.wav')), false);
  assert.equal(fs.existsSync(path.join(dir, 'chapters.json')), false);
  assert.deepEqual([readJson(path.join(dir, 'assembly_verdict.json')).status, Math.round(readJson(path.join(dir, 'assembly_verdict.json')).totalSec / 60)], ['needs_reserve', 24]);
});

// ── 합본 --최소분 봉인 → 패키지 점검 ─────────────────────────
const { createHash } = await import('node:crypto');
const sha256Of = (buf) => createHash('sha256').update(buf).digest('hex');
/** 합본을 마친 회차에 패키지 점검이 분량 검사까지 닿도록 큐시트 · 사실 판정 · 한/영 자막 · 발행정보를 지금 소리 지문으로 채운다. */
function seedPackageInputs(dir) {
  const { episodeWavSha256: wavSha, corners: made } = readJson(path.join(dir, 'chapters.json'));
  // 코너 상태에 합본에 쓴 소리 지문을 적어 둔다(합본 뒤 코너가 바뀌지 않았다는 뜻).
  const stateFile = path.join(dir, 'episode_state.json');
  const state = readJson(stateFile);
  fs.writeFileSync(stateFile, JSON.stringify({ ...state, corners: state.corners.map((c) => ({ ...c, wavSha256: made.find((m) => m.index === c.index).wavSha256 })) }));
  touch(path.join(dir, 'cue_sheet.json'), JSON.stringify({ cues: [], publishBlockedReason: null, episodeWavSha256: wavSha }));
  touch(path.join(dir, 'fact_mismatch.json'), JSON.stringify({ hasFactMismatch: false, episodeWavSha256: wavSha }));
  const ko = '1\n00:00:00,000 --> 00:00:02,000\n안녕하세요\n', en = '1\n00:00:00,000 --> 00:00:02,000\nHello\n';
  touch(path.join(dir, 'subtitles-ko.srt'), ko);
  touch(path.join(dir, 'subtitles-ko.meta.json'), JSON.stringify({ episodeWavSha256: wavSha, koSrtSha256: sha256Of(ko) }));
  touch(path.join(dir, 'subtitles-en.srt'), en);
  touch(path.join(dir, 'subtitles-en.meta.json'), JSON.stringify({ episodeWavSha256: wavSha, enSrtSha256: sha256Of(en), koSrtSha256: sha256Of(ko), translationSource: 'manual' }));
  touch(path.join(dir, 'youtube_chapters.txt'), '00:00 인트로\n');
  touch(path.join(dir, '발행정보.json'), JSON.stringify({ en: { title: 'Episode', chapters: '00:00 Intro' } }));
}

test('합본 --최소분 28: 31분 회차는 chapters.json에 verdict.minSec 1680을 봉인하고 패키지 점검을 분량 오류 없이 통과한다', async (t) => {
  const dir = realEpisode(t, '31분봉인', 31);
  const r = await runAssemble([dir, '--최소분', '28']);
  assert.equal(r.code, 0, r.logs.join('\n'));
  const ch = readJson(path.join(dir, 'chapters.json'));
  assert.equal(ch.verdict.status, 'ok');
  assert.equal(ch.verdict.minSec, 1680);
  const av = readJson(path.join(dir, 'assembly_verdict.json'));
  assert.deepEqual([av.status, av.minSec, av.episodeWavSha256], ['ok', 1680, ch.episodeWavSha256], 'assembly_verdict.json이 같은 하한 · 같은 소리를 봉인한다');
  seedPackageInputs(dir);
  assert.doesNotThrow(() => RADIO.preflightPackage(dir));
});

test('GD1 패키지 점검: chapters.json만 minSec를 바꾸거나 assembly_verdict.json과 어긋나면 기본 35분으로 막는다', async (t) => {
  const dir = realEpisode(t, '31분대조', 31);
  const r = await runAssemble([dir, '--최소분', '28']);
  assert.equal(r.code, 0, r.logs.join('\n'));
  seedPackageInputs(dir);
  const chaptersFile = path.join(dir, 'chapters.json'), verdictFile = path.join(dir, 'assembly_verdict.json');
  const sealedCh = readJson(chaptersFile), sealedAv = readJson(verdictFile);
  const write = (file, obj) => fs.writeFileSync(file, `${JSON.stringify(obj, null, 2)}\n`);
  const restore = () => { write(chaptersFile, sealedCh); write(verdictFile, sealedAv); };
  const blocked = /전체 길이 31\.0분이 35~60분 밖입니다/;
  // 봉인 그대로면 통과
  assert.doesNotThrow(() => RADIO.preflightPackage(dir));
  // ① chapters.json만 minSec 60으로 변조 → assembly_verdict.json(1680)과 달라 35분 기준
  write(chaptersFile, { ...sealedCh, verdict: { ...sealedCh.verdict, minSec: 60 } });
  assert.throws(() => RADIO.preflightPackage(dir), blocked);
  // ② assembly_verdict.json에서 minSec를 지우면(chapters만 1680) 확인되지 않은 하한이라 35분 기준
  restore();
  const { minSec: _drop, ...noMin } = sealedAv;
  write(verdictFile, noMin);
  assert.throws(() => RADIO.preflightPackage(dir), blocked);
  // ③ assembly_verdict.json이 없으면 chapters.json의 하한만으로는 인정하지 않는다
  restore();
  fs.rmSync(verdictFile);
  assert.throws(() => RADIO.preflightPackage(dir), blocked);
  // ④ assembly_verdict.json의 소리 지문이 다르면 판정 자체를 받지 않는다
  restore();
  write(verdictFile, { ...sealedAv, episodeWavSha256: '0'.repeat(64) });
  assert.throws(() => RADIO.preflightPackage(dir), /assembly_verdict\.json이 지금 합본의 통과 판정이 아닙니다/);
  // ⑤ 두 파일이 같은 하한(60초)을 함께 봉인했으면 인정한다(범위 60초 이상 · 상한 미만)
  write(chaptersFile, { ...sealedCh, verdict: { ...sealedCh.verdict, minSec: 60 } });
  write(verdictFile, { ...sealedAv, minSec: 60 });
  assert.doesNotThrow(() => RADIO.preflightPackage(dir));
  // ⑥ 되돌리면 다시 통과
  restore();
  assert.doesNotThrow(() => RADIO.preflightPackage(dir));
});

test('패키지 점검: verdict.minSec가 없거나 비정상인 31분 chapters.json은 여전히 35분 기준으로 막힌다(변조 방어)', async (t) => {
  const dir = realEpisode(t, '31분변조', 31);
  const r = await runAssemble([dir, '--최소분', '28']);
  assert.equal(r.code, 0, r.logs.join('\n'));
  seedPackageInputs(dir);
  const chaptersFile = path.join(dir, 'chapters.json');
  const sealed = readJson(chaptersFile);
  const withMin = (minSec) => {
    const verdict = { ...sealed.verdict };
    if (minSec === undefined) delete verdict.minSec; else verdict.minSec = minSec;
    fs.writeFileSync(chaptersFile, `${JSON.stringify({ ...sealed, verdict }, null, 2)}\n`);
  };
  for (const bad of [undefined, 0, 59, -1680, 3600, 9999, '1680', null, true]) {
    withMin(bad);
    assert.throws(() => RADIO.preflightPackage(dir), /전체 길이 31\.0분이 35~60분 밖입니다/, String(bad));
  }
  // 봉인을 되돌리면 다시 통과한다(같은 회차 · 같은 소리).
  withMin(1680);
  assert.doesNotThrow(() => RADIO.preflightPackage(dir));
});

// ── 중단 복구 실증 ───────────────────────────────────────────
test('중단 복구 ①: 렌더 완료 직후(업로드 전) 죽으면, 다시 돌릴 때 브리프를 다시 쓰지 않고 본편을 한 번만 비공개로 올린다', async (t) => {
  const s = setup(t, '복구1');
  const youtube = newYoutube();
  // 1회차: 렌더 · 썸네일 · 패키지까지 마치고 첫 업로드 단계(발행 준비)에 들어가는 순간 죽는다
  const first = fakeRunner({ youtube, crash: (op) => op.phase === 'before' && op.args[0] === '--준비' });
  const r1 = await AUTO.runAutoEpisode({ ...s.common, runNode: first.runNode });
  assert.deepEqual([r1.code, r1.report.status, r1.report.step], [1, 'failed', '패키지'], '보고의 단계는 마지막으로 끝낸 단계');
  assert.equal(seq(first.calls).at(-1), '발행 --준비', '발행 준비에 들어가는 순간 죽었다');
  assert.ok(seq(first.calls).includes('렌더'));
  assert.equal(youtube.count('01-synkbrief-youtube'), 0, '아직 아무것도 올라가지 않았다');
  const briefBefore = fs.readFileSync(path.join(s.episodeDir, 'brief.json'), 'utf8');
  const briefMtime = fs.statSync(path.join(s.episodeDir, 'brief.json')).mtimeMs;
  staleLock(s.stateDir); // 강제 종료가 남긴 잠금
  // 2회차: 같은 명령을 다시
  const second = fakeRunner({ youtube });
  const r2 = await AUTO.runAutoEpisode({ ...s.common, runNode: second.runNode });
  assert.deepEqual([r2.code, r2.report.status, r2.report.video?.videoId], [0, 'uploaded', 'MAINvid0001']);
  assert.equal(second.calls.some((c) => c[1] === '브리프'), false, '이미 통과한 브리프는 다시 쓰지 않는다');
  assert.equal(fs.readFileSync(path.join(s.episodeDir, 'brief.json'), 'utf8'), briefBefore);
  assert.equal(fs.statSync(path.join(s.episodeDir, 'brief.json')).mtimeMs, briefMtime);
  assert.equal(seq(second.calls)[0], '노트북', '브리프 다음 단계부터 잇는다');
  assert.deepEqual(seq(second.calls).filter((x) => x.startsWith('발행 --발행')), ['발행 --발행']);
  assert.equal(youtube.count('01-synkbrief-youtube'), 1, '본편은 정확히 한 번');
  // 3회차: 이제는 이미 올림 — 아무것도 부르지 않는다
  const third = fakeRunner({ youtube });
  const r3 = await AUTO.runAutoEpisode({ ...s.common, runNode: third.runNode });
  assert.deepEqual([r3.report.status, third.calls.length, youtube.count('01-synkbrief-youtube')], ['already_uploaded', 0, 1]);
});

test('중단 복구 ②: 본편을 올린 뒤 쇼츠를 올리던 중 죽으면, 다시 돌릴 때 본편은 절대 다시 올리지 않고 남은 쇼츠만 잇는다', async (t) => {
  const s = setup(t, '복구2');
  const youtube = newYoutube();
  // 1회차: 본편 · 첫 쇼츠를 올리고, 둘째 쇼츠를 올린 직후(결과는 스테이징에만 쓰고 회차로 되돌려 적기 전) 죽는다
  const first = fakeRunner({ youtube, shorts: true,
    crash: (op) => op.phase === 'after' && op.args[0] === '--발행' && op.args.includes('03-synkbrief-youtube-hl2') });
  const r1 = await AUTO.runAutoEpisode({ ...s.common, runNode: first.runNode });
  assert.deepEqual([r1.code, r1.report.status], [1, 'failed']);
  assert.deepEqual([youtube.count('01-synkbrief-youtube'), youtube.count('02-synkbrief-youtube-hl1'), youtube.count('03-synkbrief-youtube-hl2'), youtube.count('04-synkbrief-youtube-hl3')], [1, 1, 1, 0]);
  const onEpisode = readJson(path.join(s.episodeDir, '발행', 'publish-plan.결과.json')).items;
  assert.equal(onEpisode['03-synkbrief-youtube-hl2'], undefined, '둘째 쇼츠 기록은 아직 스테이징에만 있다');
  staleLock(s.stateDir);
  // 2회차: 본편은 이미 올라가 있으니 제작 단계 없이, 스테이징 기록을 되살려 셋째 쇼츠만 올린다
  const second = fakeRunner({ youtube, shorts: true });
  const r2 = await AUTO.runAutoEpisode({ ...s.common, runNode: second.runNode });
  assert.deepEqual([r2.code, r2.report.status, r2.report.video.videoId], [0, 'shorts_resumed', 'MAINvid0001']);
  assert.equal(second.calls.some((c) => c[1] === '브리프' || c[1] === '렌더'), false, '제작 단계를 다시 돌지 않는다');
  assert.equal(second.calls.some((c) => c.includes('--발행') && (!c.includes('--항목') || c.includes('01-synkbrief-youtube'))), false, '본편 01-synkbrief-youtube를 다시 발행하지 않는다');
  assert.deepEqual(seq(second.calls).filter((x) => x.startsWith('발행 --발행')), ['발행 --발행 04-synkbrief-youtube-hl3']);
  assert.deepEqual([youtube.count('01-synkbrief-youtube'), youtube.count('02-synkbrief-youtube-hl1'), youtube.count('03-synkbrief-youtube-hl2'), youtube.count('04-synkbrief-youtube-hl3')], [1, 1, 1, 1],
    '모든 영상이 정확히 한 번씩');
  assert.deepEqual(r2.report.shorts.map((x) => x.id), ['02-synkbrief-youtube-hl1', '03-synkbrief-youtube-hl2', '04-synkbrief-youtube-hl3']);
  assert.deepEqual(AUTO.pendingShortPackages(s.episodeDir), []);
  // 3회차: 다 올렸으면 아무것도 부르지 않는다
  const third = fakeRunner({ youtube, shorts: true });
  const r3 = await AUTO.runAutoEpisode({ ...s.common, runNode: third.runNode });
  assert.deepEqual([r3.report.status, third.calls.length], ['already_uploaded', 0]);
});

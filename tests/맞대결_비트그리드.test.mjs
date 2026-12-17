// Phase 3 — 쌍대 비교 블라인드 토너먼트(맞대결심사) · 오디오 선행 비트 그리드 · 스틸 애니매틱(비트그리드) · 80:20 탐색 슬롯(성과지문연결)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import * as 맞대결 from '../tools/맞대결심사.mjs';
import * as 비트 from '../tools/비트그리드.mjs';

const require = createRequire(import.meta.url);
const 연결 = require('../tools/lib/성과지문연결.js');

function scratch(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

// ── 맞대결심사 ──────────────────────────────────────────────
function 세후보(t) {
  const dir = scratch(t, '맞대결');
  const media = path.join(dir, '원본');
  fs.mkdirSync(media);
  const file = (n, body) => { const f = path.join(media, n); fs.writeFileSync(f, body); return f; };
  const candidates = [
    { id: 'cand-a', label: '후보 A 역광 오프닝', file: file('cand-a_역광.mp4', 'A') },
    { id: 'cand-b', label: '후보 B 클로즈업', file: file('cand-b_클로즈업.mp4', 'B') },
    { id: 'ref-top', label: '최상급 레퍼런스', file: file('ref-top_reference.mp4', 'R'), isReference: true },
  ];
  return { dir, out: path.join(dir, '토너먼트'), candidates };
}
const 별칭 = { 'cand-a': '역광안', 'cand-b': '클로즈안', 'ref-top': '기준작' };
const 보호 = (id) => { const m = 별칭[id] || id; return { weakestMoment: `${m} 0:04 둘째 컷 정적`, preserveStrength: `${m} 0:00 첫 프레임 역광`, singleNextUpgrade: `${m} 0:06 타격음을 컷 경계에 맞추기` }; };

test('맞대결: 3후보 블라인드 대진 — 레퍼런스 포함 3판, 안 A/B 익명, 정답열쇠는 심사자용 밖, 숫자 등급표 없음, 시드 결정론', (t) => {
  const { out, candidates } = 세후보(t);
  const r = 맞대결.createTournament({ candidates, seed: 'phase3', outDir: out });
  assert.equal(r.matches.length, 3, '후보 셋이면 맞대결 3판(레퍼런스끼리는 없음)');
  assert.ok(fs.existsSync(path.join(out, 맞대결.KEY_FILE)));
  const judgeFiles = walk(r.judgeDir);
  assert.equal(judgeFiles.some((f) => path.basename(f) === 맞대결.KEY_FILE), false, '정답열쇠는 심사자용 폴더에 없다');
  // 심사자에게 주는 것 어디에도 후보 id · 이름 · 원본 파일 이름 · 레퍼런스 여부가 없다
  for (const f of judgeFiles) {
    const name = path.relative(r.judgeDir, f);
    for (const c of candidates) {
      assert.equal(name.includes(c.id), false, name);
      if (/\.(md|json)$/.test(f)) {
        const body = fs.readFileSync(f, 'utf8');
        for (const leak of [c.id, c.label, path.basename(c.file)]) assert.equal(body.includes(leak), false, `${name}에 ${leak}`);
        assert.doesNotMatch(body, /isReference|레퍼런스입니다|\b1\s*[~-]\s*10\b|10점|score/i, `${name}에 등급표 흔적`);
      }
    }
  }
  const bracket = JSON.parse(fs.readFileSync(path.join(r.judgeDir, '대진.json'), 'utf8'));
  assert.equal(bracket.forcedChoice, true);
  assert.deepEqual(Object.keys(bracket.axes), ['scrollStop', 'opticalRealism', 'impactRecall']);
  for (const m of bracket.matches) {
    assert.deepEqual([m.A.symbol, m.B.symbol], ['A', 'B']);
    assert.match(m.A.media, /^매체\/m\d{2}_안A\.mp4$/);
    assert.ok(fs.existsSync(path.join(r.judgeDir, m.B.media)), '익명 매체 사본이 있다');
  }
  const prompt = fs.readFileSync(path.join(r.judgeDir, '프롬프트', 'm01.md'), 'utf8');
  assert.match(prompt, /둘 중 하나만 고르세요/);
  for (const k of ['scrollStop', 'opticalRealism', 'impactRecall', 'weakestMoment', 'preserveStrength', 'singleNextUpgrade']) assert.match(prompt, new RegExp(k));
  // 같은 시드면 같은 대진(A/B 자리까지), 다른 시드는 섞임이 달라질 수 있다
  const again = 맞대결.createTournament({ candidates, seed: 'phase3', outDir: path.join(out, '..', '다시') });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, '..', '다시', 맞대결.KEY_FILE), 'utf8')).matches, JSON.parse(fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8')).matches);
  assert.equal(again.seed, 'phase3');
  assert.throws(() => 맞대결.createTournament({ candidates: candidates.slice(0, 1), outDir: out }), /2개 이상/);
  assert.throws(() => 맞대결.createTournament({ candidates: [candidates[0], { ...candidates[1], id: 'cand-a' }], outDir: out }), /겹칩니다/);
});

test('맞대결: 투표 누적 → Elo 순위 · 승률 · 레퍼런스 대비 승패 · 보호 3줄 · 유호님 일치율', (t) => {
  const { out, candidates } = 세후보(t);
  맞대결.createTournament({ candidates, seed: 'phase3-votes', outDir: out });
  const key = JSON.parse(fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8'));
  // 시험만 열쇠를 읽어 「원하는 후보」의 기호를 찾는다(심사자는 이 열쇠를 보지 못한다)
  const symOf = (matchId, id) => { const m = key.matches.find((x) => x.matchId === matchId); return m.A === id ? 'A' : 'B'; };
  const matchOf = (x, y) => key.matches.find((m) => [m.A, m.B].sort().join() === [x, y].sort().join()).matchId;
  const allAxes = (s) => ({ scrollStop: s, opticalRealism: s, impactRecall: s });
  const vote = (judge, x, y, winnerId, axes = null) => {
    const mid = matchOf(x, y);
    const s = symOf(mid, winnerId);
    return 맞대결.recordVote({ outDir: out, matchId: mid, judge, winnerSymbol: `안 ${s}`, axisWinners: axes ? axes(mid) : allAxes(s), ...보호(winnerId) });
  };
  // 유호님: A > 레퍼런스 > B, A > B
  vote('유호님', 'cand-a', 'ref-top', 'cand-a');
  vote('유호님', 'cand-b', 'ref-top', 'ref-top');
  vote('유호님', 'cand-a', 'cand-b', 'cand-a');
  // AI 심사자 1: 셋 다 유호님과 같다
  vote('페이블', 'cand-a', 'ref-top', 'cand-a');
  vote('페이블', 'cand-b', 'ref-top', 'ref-top');
  vote('페이블', 'cand-a', 'cand-b', 'cand-a', (mid) => ({ scrollStop: symOf(mid, 'cand-a'), opticalRealism: symOf(mid, 'cand-b'), impactRecall: symOf(mid, 'cand-a') }));
  // AI 심사자 2: 처음엔 틀리게 냈다가 고쳐 낸다(마지막 표만), 한 판은 유호님과 다르다
  vote('카본', 'cand-a', 'ref-top', 'ref-top');
  vote('카본', 'cand-a', 'ref-top', 'cand-a');
  vote('카본', 'cand-b', 'ref-top', 'cand-b');
  vote('카본', 'cand-a', 'cand-b', 'cand-a');
  // 투표 기록은 기호만(익명 해제 없이)
  const raw = fs.readFileSync(path.join(out, 맞대결.VOTES_FILE), 'utf8');
  for (const c of candidates) assert.equal(raw.includes(c.id), false, '투표 기록에 후보 id가 없다');
  // 숫자 등급 · 빠진 보호 칸 · 모르는 축은 거절
  const mid = key.matches[0].matchId;
  const ok = { outDir: out, matchId: mid, judge: '아스트라', winnerSymbol: 'A', axisWinners: allAxes('A'), ...보호('x') };
  assert.throws(() => 맞대결.recordVote({ ...ok, score: 8 }), /숫자 등급/);
  assert.throws(() => 맞대결.recordVote({ ...ok, 점수: 9 }), /숫자 등급/);
  assert.throws(() => 맞대결.recordVote({ ...ok, axisWinners: { ...allAxes('A'), scrollStop: 7 } }), /숫자/);
  assert.throws(() => 맞대결.recordVote({ ...ok, weakestMoment: '' }), /weakestMoment/);
  assert.throws(() => 맞대결.recordVote({ ...ok, singleNextUpgrade: undefined }), /singleNextUpgrade/);
  assert.throws(() => 맞대결.recordVote({ ...ok, winnerSymbol: 'C' }), /안 A/);
  assert.throws(() => 맞대결.recordVote({ ...ok, axisWinners: { scrollStop: 'A', opticalRealism: 'A' } }), /impactRecall/);
  assert.throws(() => 맞대결.recordVote({ ...ok, axisWinners: { ...allAxes('A'), colorGrade: 'A' } }), /세 축 밖/);
  assert.throws(() => 맞대결.recordVote({ ...ok, matchId: 'm99' }), /모르는 매치/);

  const r = 맞대결.rankTournament(out);
  assert.equal(r.forcedChoice, true);
  assert.equal(r.votes, 9, '카본의 고친 표는 한 번만 센다');
  assert.deepEqual(r.ranking.map((x) => x.id), ['cand-a', 'ref-top', 'cand-b']);
  const [a, ref, b] = r.ranking;
  assert.equal(r.champion, 'cand-a');
  assert.deepEqual([a.wins, a.losses, a.winRate], [6, 0, 1]);
  assert.ok(a.elo > 1500 && b.elo < 1500 && a.elo > ref.elo && ref.elo > b.elo);
  assert.deepEqual(a.vsReference, { wins: 3, losses: 0, beatsReference: true });
  assert.deepEqual(b.vsReference, { wins: 1, losses: 2, beatsReference: false });
  assert.equal(ref.vsReference, undefined, '레퍼런스는 자기 자신과 비교하지 않는다');
  assert.deepEqual(r.referenceCeiling, { references: ['ref-top'], beaten: ['cand-a'] });
  assert.equal(a.axisWins.opticalRealism, 5, '페이블은 cand-a vs cand-b 판에서 광학 축만 cand-b에 줬다');
  assert.equal(b.axisWins.opticalRealism, 2);
  for (const x of r.ranking) assert.equal(Object.keys(x).some((k) => /score|점수/i.test(k)), false, '순위에 숫자 등급표 칸이 없다');
  // 보호 3줄: 챔피언의 약점 · 보존 · 다음 수정
  assert.deepEqual(r.guardSummary, { candidate: 'cand-a', ...보호('cand-a') });
  assert.equal(a.guardNotes.weakestMoment.length, 6);
  // 유호님 일치율: 페이블 3/3, 카본 2/3(축별 일치율도)
  assert.deepEqual(Object.keys(r.ownerAgreement), ['카본', '페이블']);
  assert.deepEqual([r.ownerAgreement.페이블.agree, r.ownerAgreement.페이블.overlap, r.ownerAgreement.페이블.rate], [3, 3, 1]);
  assert.deepEqual([r.ownerAgreement.카본.agree, r.ownerAgreement.카본.overlap, r.ownerAgreement.카본.rate], [2, 3, 0.667]);
  assert.equal(r.ownerAgreement.페이블.axisAgreement.opticalRealism, 0.667);
  assert.ok(fs.existsSync(path.join(out, '집계.json')));
  // CLI: 집계 --json
  const logs = [];
  assert.equal(맞대결.main(['집계', '--밖', out, '--json'], { log: (x) => logs.push(x) }), 0);
  assert.equal(JSON.parse(logs[0]).champion, 'cand-a');
});

test('맞대결 CLI: 준비 · 투표 · 집계가 이어지고 유호님 표가 없으면 일치율은 null', (t) => {
  const { dir, out, candidates } = 세후보(t);
  const 후보 = path.join(dir, '후보.json');
  fs.writeFileSync(후보, JSON.stringify({ candidates: candidates.map((c) => ({ ...c, file: path.relative(dir, c.file) })) }));
  const logs = [];
  const log = (x) => logs.push(x);
  assert.equal(맞대결.main(['준비', '--후보', 후보, '--밖', out, '--시드', 'cli', '--json'], { log }), 0);
  const prepared = JSON.parse(logs.pop());
  assert.equal(prepared.matches.length, 3);
  assert.equal(맞대결.main(['투표', '--밖', out, '--매치', 'm01', '--심사자', '아스트라', '--승자', 'B', '--축', 'scrollStop=B,opticalRealism=A,impactRecall=B',
    '--약점', '0:03 컷', '--보존', '0:00 첫 프레임', '--다음', '0:05 타격음'], { log }), 0);
  assert.equal(맞대결.main(['집계', '--밖', out, '--json'], { log }), 0);
  const r = JSON.parse(logs.pop());
  assert.equal(r.votes, 1);
  assert.equal(r.ownerAgreement, null);
  assert.throws(() => 맞대결.main(['집계'], { log }), /--밖/);
});

test('GE2 맞대결: 표가 있는 폴더에 다시 준비하면 --덮어쓰기 없이는 막고, 덮어쓰면 지난 대진의 표가 새 대진에 섞이지 않는다', (t) => {
  const { dir, out, candidates } = 세후보(t);
  const first = 맞대결.createTournament({ candidates, seed: '첫대진', outDir: out });
  assert.match(first.bracketId, /^[0-9a-f]{16}$/);
  const key1 = JSON.parse(fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8'));
  assert.equal(key1.bracketId, first.bracketId, '정답열쇠에 대진 지문');
  assert.equal(JSON.parse(fs.readFileSync(path.join(first.judgeDir, '대진.json'), 'utf8')).bracketId, first.bracketId, '심사자용 대진에도 같은 지문');
  const allAxes = (s) => ({ scrollStop: s, opticalRealism: s, impactRecall: s });
  const v1 = 맞대결.recordVote({ outDir: out, matchId: 'm01', judge: '페이블', winnerSymbol: 'A', axisWinners: allAxes('A'), ...보호('x') });
  assert.equal(v1.bracketId, first.bracketId, '투표마다 지금 대진 지문을 남긴다');
  // 열쇠만 있어도, 표까지 있어도 --덮어쓰기 없이는 다시 준비하지 않는다(지난 열쇠 · 표 그대로)
  assert.throws(() => 맞대결.createTournament({ candidates, seed: '둘째대진', outDir: out }), /투표 기록이 있는 폴더.*--덮어쓰기/);
  const keyOnly = path.join(dir, '열쇠만');
  맞대결.createTournament({ candidates, seed: 'k', outDir: keyOnly });
  assert.throws(() => 맞대결.createTournament({ candidates, seed: 'k2', outDir: keyOnly }), /정답열쇠가 있는 폴더/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8')).bracketId, first.bracketId);
  // CLI도 같다: --덮어쓰기 없으면 오류, 있으면 새 대진
  const 후보 = path.join(dir, '후보.json');
  fs.writeFileSync(후보, JSON.stringify(candidates));
  const logs = [];
  assert.throws(() => 맞대결.main(['준비', '--후보', 후보, '--밖', out, '--시드', '둘째대진'], { log: (x) => logs.push(x) }), /--덮어쓰기/);
  assert.equal(맞대결.main(['준비', '--후보', 후보, '--밖', out, '--시드', '둘째대진', '--덮어쓰기', '--json'], { log: (x) => logs.push(x) }), 0);
  const second = JSON.parse(logs.pop());
  assert.notEqual(second.bracketId, first.bracketId);
  // 지난 표는 지우지 않고 따로 보관하고, 새 대진의 투표.jsonl은 비어 있다
  const archived = fs.readdirSync(out).filter((n) => n.startsWith('투표_이전_'));
  assert.equal(archived.length, 1);
  assert.ok(archived[0].includes(first.bracketId));
  assert.equal(fs.existsSync(path.join(out, 맞대결.VOTES_FILE)), false);
  let r = 맞대결.rankTournament(out);
  assert.deepEqual([r.votes, r.bracketId], [0, second.bracketId], '지난 대진의 m01 표가 새 대진의 m01에 붙지 않는다');
  // 지난 대진 줄이 투표.jsonl에 다시 섞여 들어와도(손으로 붙여 넣음) 집계는 지금 대진 표만 센다
  fs.appendFileSync(path.join(out, 맞대결.VOTES_FILE), `${JSON.stringify(v1)}\n${JSON.stringify({ ...v1, bracketId: undefined })}\n`);
  r = 맞대결.rankTournament(out);
  assert.equal(r.votes, 0);
  // 지난 대진 지문을 달고 낸 표는 받지 않는다
  assert.throws(() => 맞대결.recordVote({ outDir: out, matchId: 'm01', judge: '페이블', winnerSymbol: 'A', axisWinners: allAxes('A'), bracketId: first.bracketId, ...보호('x') }), /다른 대진/);
  맞대결.recordVote({ outDir: out, matchId: 'm01', judge: '페이블', winnerSymbol: 'B', axisWinners: allAxes('B'), bracketId: second.bracketId, ...보호('x') });
  r = 맞대결.rankTournament(out);
  assert.equal(r.votes, 1);
});

test('GE7 맞대결: 「유호님」으로 냈다가 「유호」로 고쳐 내면 같은 심사자의 마지막 1표만 센다', (t) => {
  const { out, candidates } = 세후보(t);
  맞대결.createTournament({ candidates, seed: '정정', outDir: out });
  assert.equal(맞대결.normalizeJudge('유호님'), '유호');
  assert.equal(맞대결.normalizeJudge(' 유호 '), '유호');
  assert.equal(맞대결.normalizeJudge('유호 님'), '유호');
  assert.equal(맞대결.normalizeJudge('페이블'), '페이블');
  const allAxes = (s) => ({ scrollStop: s, opticalRealism: s, impactRecall: s });
  const vote = (judge, s) => 맞대결.recordVote({ outDir: out, matchId: 'm01', judge, winnerSymbol: s, axisWinners: allAxes(s), ...보호('x') });
  vote('유호님', 'A');
  vote('유호', 'B'); // 정정
  vote('페이블', 'B');
  const lines = fs.readFileSync(path.join(out, 맞대결.VOTES_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((v) => v.judge), ['유호', '유호', '페이블'], '기록에는 정규화한 이름을 남긴다');
  const r = 맞대결.rankTournament(out);
  assert.equal(r.votes, 2, '유호님 · 유호는 한 사람 — 마지막 표 하나와 페이블 표 하나');
  assert.deepEqual(r.judges, ['유호', '페이블']);
  assert.deepEqual(Object.keys(r.ownerAgreement), ['페이블']);
  assert.deepEqual([r.ownerAgreement.페이블.agree, r.ownerAgreement.페이블.overlap], [1, 1], '유호님의 정정된 표(B)와 페이블(B)이 일치');
  const key = JSON.parse(fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8'));
  const winnerId = key.matches[0].B;
  assert.equal(r.ranking.find((x) => x.id === winnerId).wins, 2);
});

// ── 비트그리드 ──────────────────────────────────────────────
/** 0.5초 간격 펄스(120 BPM), 넷째마다 강박. 16-bit 모노 WAV. */
function 펄스wav(file, { sec = 8, sr = 44100, period = 0.5 } = {}) {
  const n = sr * sec;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let seed = 7;
  const noise = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 - 0.5; };
  for (let i = 0; i < n; i += 1) {
    const t = i / sr, k = Math.floor(t / period), ph = t - k * period;
    let v = noise() * 0.002;
    if (ph < 0.06) v += (k % 4 === 0 ? 0.9 : 0.35) * Math.sin(2 * Math.PI * 880 * ph) * Math.exp(-ph * 40);
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2);
  }
  fs.writeFileSync(file, b);
  return file;
}

test('비트그리드: 120 BPM 합성 펄스에서 BPM · 비트 · 강타점을 정확히 뽑고 beat_grid.json(v1)을 쓴다', (t) => {
  const dir = scratch(t, '비트');
  const wav = 펄스wav(path.join(dir, 'pulse.wav'));
  const outJson = path.join(dir, 'beat_grid.json');
  const g = 비트.extractBeatGrid(wav, { outJson });
  assert.equal(g.schema, 'synk-beat-grid/v1');
  assert.ok(Math.abs(g.bpm - 120) <= 1, `bpm ${g.bpm}`);
  assert.ok(Math.abs(g.durationSec - 8) < 0.05);
  assert.ok(g.beats.length >= 15 && g.beats.length <= 16, `비트 ${g.beats.length}개`);
  g.beats.forEach((b, i) => assert.ok(Math.abs(b - i * 0.5) <= 0.03, `비트 ${i}: ${b}`));
  assert.deepEqual(g.strongHits.map((x) => Math.round(x)), [0, 2, 4, 6], '넷째마다 오는 강박이 강타점');
  assert.deepEqual(JSON.parse(fs.readFileSync(outJson, 'utf8')).beats, g.beats);
  // CLI 분석 --json
  const logs = [];
  assert.equal(비트.main(['분석', wav, '--밖', path.join(dir, 'cli_grid.json'), '--json'], { log: (x) => logs.push(x) }), 0);
  assert.ok(Math.abs(JSON.parse(logs[0]).bpm - 120) <= 1);
});

test('비트그리드: snapCutsToBeats는 컷 경계를 가장 가까운 비트로 맞추고 상한 밖은 그대로 둔다', () => {
  const beats = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
  const s = 비트.snapCutsToBeats([{ id: 'c1', durationSec: 1.9 }, { id: 'c2', durationSec: 0.72 }, { id: 'c3', durationSec: 0.38 }], beats);
  assert.deepEqual(s.rows.map((r) => [r.id, r.fromSec, r.toSec, r.snapped]), [['c1', 1.9, 2, true], ['c2', 2.62, 2.5, true], ['c3', 3, 3, true]]);
  assert.equal(s.rows[0].shiftSec, 0.1);
  const far = 비트.snapCutsToBeats([4.4, 6.2], beats, { maxShiftSec: 0.25 });
  assert.deepEqual(far.rows.map((r) => [r.fromSec, r.toSec, r.snapped]), [[4.4, 4.4, false], [6.2, 6.2, false]]);
  assert.match(far.rows[0].reason, /상한/);
  assert.equal(비트.snapCutsToBeats({ cuts: [{ startSec: 0, endSec: 1.1 }] }, beats).rows[0].toSec, 1);
});

test('GE10 비트그리드: 0.9초 · 1.1초 경계가 같은 1.0초 비트로 몰려 0초 컷이 되지 않는다', () => {
  const beats = [0, 0.5, 1, 1.5, 2];
  const s = 비트.snapCutsToBeats([0.9, 1.1], beats);
  assert.deepEqual(s.rows.map((r) => [r.fromSec, r.toSec, r.snapped]), [[0.9, 1, true], [1.1, 1.1, false]]);
  assert.match(s.rows[1].reason, /겹쳐/);
  assert.equal(s.snappedCount, 1);
  const to = s.rows.map((r) => r.toSec);
  for (let i = 1; i < to.length; i += 1) assert.ok(to[i] > to[i - 1] + 0.05, `경계가 엄격히 증가: ${to}`);
  // 길이 꼴(0.9초 + 0.2초)도 같다
  assert.deepEqual(비트.snapCutsToBeats([{ id: 'a', durationSec: 0.9 }, { id: 'b', durationSec: 0.2 }], beats).rows.map((r) => r.toSec), [1, 1.1]);
  // 앞 경계가 뒤 경계를 넘어 맞춰지지도 않는다(0.8 → 1.0이면 0.9보다 뒤라 순서가 뒤집힌다)
  const cross = 비트.snapCutsToBeats([0.8, 0.9], [0.5, 1.0]);
  assert.deepEqual(cross.rows.map((r) => r.toSec), [0.8, 1]);
  // 첫 경계가 0초 비트로 당겨져 첫 컷이 0초가 되지 않는다
  assert.deepEqual(비트.snapCutsToBeats([0.1, 1.9], beats).rows.map((r) => r.toSec), [0.1, 2]);
});

test('GE9 비트그리드: SYNK seq 배열 컷표([컷id, 시작초, …])는 다음 줄 시작을 끝으로, 마지막 줄은 오디오 길이를 끝으로 본다', () => {
  // 실제 docs/마케팅/PATH_면접관PULSE_20261205/관문_컷표.json 꼴(시작초가 문자열, 끝이 없음, 맨 위 end는 다른 뜻의 숫자)
  const 컷표 = { 틀: 2, end: 44, seq: [['Q', '0.0', '기', '첫 질문'], ['숨꼬리1', '10.083', '승', '꼬리'], ['계획꼬리1', '12.333', '결', '꼬리'], ['L', '19.542', '승', '듣기']] };
  const b = 비트.cutBoundaries(컷표, { totalSec: 29.6 });
  assert.deepEqual(b.map((x) => [x.id, x.sec]), [['Q', 10.083], ['숨꼬리1', 12.333], ['계획꼬리1', 19.542], ['L', 29.6]]);
  // totalSec이 없으면 마지막 줄 끝을 모르니 마지막 경계는 빼고, 앞 경계는 그대로 뽑는다
  assert.deepEqual(비트.cutBoundaries(컷표).map((x) => x.sec), [10.083, 12.333, 19.542]);
  // 객체 줄도 시작만 있으면 다음 줄 시작이 끝
  assert.deepEqual(비트.cutBoundaries([{ id: 'a', startSec: 0 }, { id: 'b', startSec: 2.4 }], { totalSec: 5 }).map((x) => x.sec), [2.4, 5]);
  const beats = Array.from({ length: 60 }, (_, i) => i * 0.5);
  const s = 비트.snapCutsToBeats(컷표, beats, { totalSec: 29.6 });
  assert.equal(s.total, 4);
  assert.deepEqual(s.rows.map((r) => [r.id, r.fromSec, r.toSec]), [['Q', 10.083, 10], ['숨꼬리1', 12.333, 12.5], ['계획꼬리1', 19.542, 19.5], ['L', 29.6, 29.5]]);
});

test('GE11 비트그리드: 비트가 1개 이하로 남아도 bpm이 NaN이 아니다(격자 간격 대신, 그마저 없으면 null)', () => {
  assert.deepEqual(비트.bpmFromBeats([1.0], 0.5), { bpm: 120, periodSec: 0.5 });
  assert.deepEqual(비트.bpmFromBeats([], 0.5), { bpm: 120, periodSec: 0.5 });
  assert.deepEqual(비트.bpmFromBeats([1.0], null), { bpm: null, periodSec: null });
  assert.deepEqual(비트.bpmFromBeats([1.0], NaN), { bpm: null, periodSec: null });
  assert.deepEqual(비트.bpmFromBeats([0, 0.5, 1, 1.5], 0.5), { bpm: 120, periodSec: 0.5 });
  assert.deepEqual(비트.bpmFromBeats([0, 0.5, 1.0, 1.5, 2.0], 0.52), { bpm: 120, periodSec: 0.5 }, '짝수 간격 수의 중앙값');
  assert.deepEqual(비트.bpmFromBeats([0, 1], 0.5), { bpm: 120, periodSec: 0.5 }, '간격이 격자와 10% 넘게 어긋나면 격자');
  // 실제 분석에서도: 짧은 소리 한 번(무음 + 타격 1회)이면 bpm은 유한한 수이거나 null, NaN은 없다
  const sr = 16000, pcm = new Int16Array(sr * 3);
  for (let i = 0; i < 800; i += 1) pcm[sr + i] = Math.round(20000 * Math.sin(i / 3) * Math.exp(-i / 200));
  const g = 비트.analyzePcm(pcm);
  assert.ok(g.bpm === null || Number.isFinite(g.bpm), `bpm ${g.bpm}`);
  assert.ok(g.periodSec === null || Number.isFinite(g.periodSec), `periodSec ${g.periodSec}`);
  assert.doesNotMatch(JSON.stringify(g), /NaN/);
});

test('GE3 비트그리드 CLI: --밖이 --컷표와 같은 파일이면 원본 컷표를 덮어쓰지 않고 종료 2로 막는다', (t) => {
  const dir = scratch(t, '비트덮어쓰기');
  const wav = 펄스wav(path.join(dir, 'pulse.wav'), { sec: 3 });
  const 컷표 = path.join(dir, '컷표.json');
  const body = JSON.stringify({ seq: [['A', '0.0'], ['B', '1.4']] });
  fs.writeFileSync(컷표, body);
  const errors = [], logs = [];
  const io = { log: (x) => logs.push(x), error: (x) => errors.push(x) };
  // 같은 경로를 다른 꼴(상대 · ./ · 대소문자 다른 Windows 경로)로 줘도 같은 파일로 본다
  const variants = [컷표, path.join(dir, '.', '컷표.json'), path.relative(process.cwd(), 컷표)];
  if (process.platform === 'win32') variants.push(컷표.toUpperCase());
  for (const v of variants) {
    assert.equal(비트.main(['분석', wav, '--밖', v, '--컷표', 컷표], io), 2, v);
    assert.equal(fs.readFileSync(컷표, 'utf8'), body, '원본 컷표 그대로');
  }
  // 컷맞춤 표가 컷표 이름과 겹쳐도 막는다(--밖 x.json → x.컷맞춤.json)
  const 맞춤 = path.join(dir, 'grid.컷맞춤.json');
  fs.writeFileSync(맞춤, body);
  assert.equal(비트.main(['분석', wav, '--밖', path.join(dir, 'grid.json'), '--컷표', 맞춤], io), 2);
  assert.equal(fs.readFileSync(맞춤, 'utf8'), body);
  assert.equal(fs.existsSync(path.join(dir, 'grid.json')), false, '막히면 비트 그리드도 쓰지 않는다');
  assert.ok(errors.every((e) => /--컷표/.test(e)), errors.join('\n'));
  assert.equal(logs.length, 0);
  // 다른 파일이면 그대로 분석하고, seq 컷표 마지막 줄은 오디오 길이로 끝난다
  assert.equal(비트.main(['분석', wav, '--밖', path.join(dir, 'beat_grid.json'), '--컷표', 컷표, '--json'], io), 0);
  const out = JSON.parse(logs.pop());
  assert.equal(out.snap.total, 2);
  assert.ok(Math.abs(out.snap.rows[1].fromSec - 3) < 0.05, JSON.stringify(out.snap.rows[1]));
  assert.equal(fs.readFileSync(컷표, 'utf8'), body);
});

test('비트그리드: 2컷 이미지 + 가이드 오디오로 BT.709 태그 · 오디오 스트림이 든 스틸 애니매틱 MP4를 굽는다', (t) => {
  const dir = scratch(t, '애니매틱');
  const wav = 펄스wav(path.join(dir, 'guide.wav'), { sec: 7 });
  const img = (name, color, size) => { const f = path.join(dir, name); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}`, '-frames:v', '1', f]); return f; };
  const plan = path.join(dir, '애니매틱.json');
  img('c1.png', 'red', '540x960'); img('c2.png', 'blue', '800x600');
  fs.writeFileSync(plan, JSON.stringify({ audio: 'guide.wav', width: 540, height: 960, fps: 24, cuts: [{ image: 'c1.png', durationSec: 3 }, { image: 'c2.png', durationSec: 3.5 }] }));
  const out = path.join(dir, 'animatic.mp4');
  const logs = [];
  assert.equal(비트.main(['애니매틱', '--계획', plan, '--밖', out, '--json'], { log: (x) => logs.push(x) }), 0);
  const r = JSON.parse(logs[0]);
  assert.deepEqual([r.durationSec, r.width, r.height, r.cuts, r.withAudio, r.color], [6.5, 540, 960, 2, true, 'bt709']);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,color_space,color_primaries,color_transfer,color_range:format=duration', '-of', 'json', out], { encoding: 'utf8' }));
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  assert.ok(a, '오디오 스트림이 있다');
  assert.equal(a.codec_name, 'aac');
  assert.deepEqual([v.codec_name, v.width, v.height, v.pix_fmt], ['h264', 540, 960, 'yuv420p']);
  assert.deepEqual([v.color_space, v.color_primaries, v.color_transfer, v.color_range], ['bt709', 'bt709', 'bt709', 'tv']);
  assert.ok(Math.abs(Number(probe.format.duration) - 6.5) < 0.15, `길이 ${probe.format.duration}`);
  // 오디오 없이도 무음 트랙으로 굽고, 빠진 그림은 거절
  const silent = 비트.buildStillAnimatic({ cuts: [{ image: path.join(dir, 'c1.png'), durationSec: 6 }], outMp4: path.join(dir, 'silent.mp4'), width: 360, height: 640 });
  assert.equal(silent.withAudio, false);
  assert.ok(fs.statSync(silent.outMp4).size > 0);
  assert.throws(() => 비트.buildStillAnimatic({ cuts: [{ image: path.join(dir, '없음.png'), durationSec: 2 }], outMp4: path.join(dir, 'x.mp4') }), /시작 그림이 없습니다/);
  assert.throws(() => 비트.buildStillAnimatic({ cuts: [{ image: path.join(dir, 'c1.png'), durationSec: 0 }], outMp4: path.join(dir, 'x.mp4') }), /durationSec/);
});

// ── 80:20 탐색 슬롯(성과지문연결) ───────────────────────────
test('성과지문연결: 준비.json "탐색": true 편은 탐색 슬롯, 나머지는 오마주 — 탐색비교 요약(기존 필드 불변)', (t) => {
  const root = scratch(t, '탐색슬롯');
  const 편 = (folder, prep) => { if (prep) { fs.mkdirSync(path.join(root, folder, '게시'), { recursive: true }); fs.writeFileSync(path.join(root, folder, '게시', '준비.json'), JSON.stringify(prep)); } };
  const rows = [];
  // 오마주 8편(유지율 10~45), 탐색 2편은 "탐색": true · 1편은 "형식갈래": "탐색"(유지율 50~70 — 탐색이 위)
  for (let i = 0; i < 8; i += 1) { 편(`hom_${i}`, i % 2 ? { 판: [] } : null); rows.push({ folder: `hom_${i}`, r3: 10 + i * 5 }); }
  편('exp_0', { 탐색: true }); rows.push({ folder: 'exp_0', r3: 50 });
  편('exp_1', { 탐색: true }); rows.push({ folder: 'exp_1', r3: 60 });
  편('exp_2', { 형식갈래: '탐색' }); rows.push({ folder: 'exp_2', r3: 70 });
  const ledger = rows.map((x, i) => ({ kind: '판정', post: `p${i}`, point: '72h', brand: 'synkbrief', format: 'instagram-reels', folder: x.folder,
    publishedAt: '2026-12-10T00:00:00Z', metrics: { earlyRetention3sPct: x.r3, views: 1000, saves: 5, shares: 5 } }));
  assert.equal(연결.편슬롯(path.join(root, 'exp_0')), '탐색');
  assert.equal(연결.편슬롯(path.join(root, 'exp_2')), '탐색');
  assert.equal(연결.편슬롯(path.join(root, 'hom_1')), '오마주');
  assert.equal(연결.편슬롯(path.join(root, '없는편')), '오마주');
  const r = 연결.분석하기(ledger, { 편뿌리: root });
  assert.equal(연결.분석하기, 연결.지문성과비교);
  assert.deepEqual(Object.keys(r), ['판', '기준', '개편전제외', '묶음', '마크다운', '탐색비교'], '기존 필드 뒤에 탐색비교만 더한다');
  const x = r.탐색비교;
  assert.deepEqual([x.오마주수, x.탐색수, x.탐색비율], [8, 3, 0.27]);
  assert.ok(x.탐색중앙성과 > x.오마주중앙성과, JSON.stringify(x));
  assert.equal(x.탐색중앙성과, 0.77, '주 백분위 0.9 · 보조(모두 같음) 0.5 → (0.9×2+0.5)/3');
  assert.equal(x.오마주중앙성과, 0.4);
  assert.equal(x.상태, '탐색 우세');
  // 기존 묶음 결과는 지문이 없으니 순위 표본 0 그대로
  assert.equal(r.묶음[0].지문있음, 0);
  // 탐색 편이 하나뿐이면 보류, 하나도 없으면 「탐색 없음」
  const one = 연결.분석하기(ledger.filter((l) => !['exp_1', 'exp_2'].includes(l.folder)), { 편뿌리: root }).탐색비교;
  assert.deepEqual([one.탐색수, one.상태], [1, '가설보류(표본 부족)']);
  const none = 연결.분석하기(ledger, { 편뿌리: null }).탐색비교;
  assert.deepEqual([none.탐색수, none.오마주수, none.탐색비율, none.탐색중앙성과, none.상태], [0, 11, 0, null, '탐색 없음']);
  // 장부 줄에 slot이 직접 적혀 있으면 그것을 쓴다
  const direct = 연결.분석하기(ledger.map((l) => ({ ...l, slot: l.folder.startsWith('exp') ? '탐색' : '오마주' })), { 편뿌리: null }).탐색비교;
  assert.equal(direct.탐색수, 3);
});

test('GA13 성과지문연결: 편 폴더 「ep01」 · 「./ep01」 · 「ep01/」 · 역슬래시 꼴은 언제나 같은 1편으로 센다', () => {
  assert.equal(연결.편키정규화('./ep01'), 'ep01');
  assert.equal(연결.편키정규화('ep01/'), 'ep01');
  assert.equal(연결.편키정규화('././ep01'), 'ep01');
  assert.equal(연결.편키정규화(String.raw`docs\마케팅\ep01`), 'docs/마케팅/ep01');
  assert.equal(연결.편키정규화(String.raw`.\ep01`), 'ep01');
  assert.equal(연결.편키정규화('docs/마케팅//x/../ep01'), 'docs/마케팅/ep01');
  assert.equal(연결.편키정규화(''), null);
  assert.equal(연결.편키정규화(undefined), null);
  // 탐색비교of: 같은 편을 다른 꼴로 적은 두 줄은 한 편(점수 평균)
  const 줄 = [
    { 편: 'ep01', 슬롯: '탐색', 점수: 0.8 }, { 편: './ep01', 슬롯: '탐색', 점수: 0.6 }, { 편: 'ep02', 슬롯: '탐색', 점수: 0.7 }, { 편: 'ep03/', 슬롯: '탐색', 점수: 0.7 },
    { 편: 'h1', 슬롯: '오마주', 점수: 0.2 }, { 편: './h1', 슬롯: '오마주', 점수: 0.2 }, { 편: 'h2', 슬롯: '오마주', 점수: 0.3 }, { 편: 'h3', 슬롯: '오마주', 점수: 0.4 },
  ];
  const x = 연결.탐색비교of(줄);
  assert.deepEqual([x.탐색수, x.오마주수], [3, 3], '「./ep01」 · 「./h1」은 따로 세지 않는다');
  assert.equal(x.탐색중앙성과, 0.7);
  // 장부 줄 folder가 ep01 · ./ep01로 섞여도 슬롯 비교는 한 편
  const ledger = ['ep01', './ep01', 'ep02', 'ep03', 'h1', 'h2', 'h3'].map((folder, i) => ({ kind: '판정', post: `p${i}`, point: '72h', brand: 'synkbrief', format: 'instagram-reels', folder,
    slot: folder.includes('ep') ? '탐색' : '오마주', publishedAt: '2026-12-10T00:00:00Z', metrics: { earlyRetention3sPct: 10 + i * 5, views: 1000, saves: 5, shares: 5 } }));
  const r = 연결.분석하기(ledger, { 편뿌리: null }).탐색비교;
  assert.deepEqual([r.탐색수, r.오마주수], [3, 3]);
});

test('GA14 성과지문연결: 중앙 성과 0.45 대 0.40은 정확히 5%p 차이라 「비슷함」이 아니라 「탐색 우세」', () => {
  assert.notEqual(0.45 - 0.40, 0.05, '소수 뺄셈 오차가 실제로 있다(0.04999…)');
  const 줄 = (슬롯, 점수, n) => Array.from({ length: n }, (_, i) => ({ 편: `${슬롯}_${i}`, 슬롯, 점수 }));
  const up = 연결.탐색비교of([...줄('탐색', 0.45, 3), ...줄('오마주', 0.40, 3)]);
  assert.deepEqual([up.탐색중앙성과, up.오마주중앙성과, up.상태], [0.45, 0.4, '탐색 우세']);
  const down = 연결.탐색비교of([...줄('탐색', 0.40, 3), ...줄('오마주', 0.45, 3)]);
  assert.equal(down.상태, '오마주 우세');
  const near = 연결.탐색비교of([...줄('탐색', 0.44, 3), ...줄('오마주', 0.40, 3)]);
  assert.equal(near.상태, '비슷함', '4%p는 비슷함');
});


const autoVote = { winnerSymbol: 'A', axisWinners: { scrollStop: 'B', opticalRealism: 'A', impactRecall: 'A' }, ...보호('익명') };
test('간편 준비 CLI는 반복 후보를 받고 열쇠와 집계에만 후보별 해시를 싣는다', async t => {
  const { candidates, dir, out } = 세후보(t);
  const [a, b, ref] = candidates.map(c => c.file);
  const extra = path.join(dir, '다른 영상.mp4');
  fs.writeFileSync(extra, 'other');
  const json = execFileSync(process.execPath, ['tools/맞대결심사.mjs', '준비', '--우리', a, '--비교', b, '--비교', extra, '--레퍼런스', ref, '--밖', out, '--json'], { encoding: 'utf8', windowsHide: true });
  assert.equal(JSON.parse(json).matches.length, 6);
  const keyText = fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8');
  assert.doesNotMatch(json + keyText, /[A-Z]:[\\/]+Users|\/home\//i);
  const key = JSON.parse(keyText);
  assert.deepEqual(key.candidates.map(c => c.isReference), [false, false, false, true]);
  for (const c of key.candidates) {
    assert.equal(c.sha256, createHash('sha256').update(fs.readFileSync(path.resolve(out, c.file))).digest('hex'));
    for (const file of walk(path.join(out, 맞대결.JUDGE_DIR)).filter(f => /\.(md|json)$/.test(f))) {
      const body = fs.readFileSync(file, 'utf8');
      assert.ok(!body.includes(c.sha256) && !body.includes(path.basename(c.file)));
    }
  }
  const ranking = 맞대결.rankTournament(out).ranking;
  for (const c of key.candidates) assert.equal(ranking.find(x => x.id === c.id).sha256, c.sha256);
  const missing = 맞대결.createTournament({ candidates: [{ id: 'one' }, { id: 'two', file: path.join(dir, '없음.mp4') }], outDir: path.join(dir, '없음') });
  assert.deepEqual(JSON.parse(fs.readFileSync(missing.keyFile)).candidates.map(c => c.sha256), [null, null]);
  const media = path.join(out, 맞대결.JUDGE_DIR, JSON.parse(json).matches[0].A.media);
  fs.writeFileSync(media, 'changed');
  await 맞대결.judgeTournament({ outDir: out, matchIds: ['m01'], judgeImpl: () => autoVote });
  assert.throws(() => 맞대결.rankTournament(out), /준비 당시 후보/);
});

test('같은 드라이브에서 상위로 나가는 개인 경로는 준비 JSON과 열쇠 모두에서 가린다', t => {
  const dir = scratch(t, '대진경로');
  const file = (root, name) => {
    const f = path.join(dir, root, name, '영상.mp4');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, name);
    return f;
  };
  const ours = file('Users', 'privateAlice'), ref = file('home', 'privateBob');
  const out = path.join(dir, '외부', 'Users', 'privateJudge', '대진');
  const cwd = path.join(dir, '작업');
  fs.mkdirSync(cwd);
  const json = execFileSync(process.execPath, [path.resolve('tools/맞대결심사.mjs'), '준비',
    '--우리', ours, '--레퍼런스', ref, '--밖', out, '--json'], { cwd, encoding: 'utf8', windowsHide: true });
  const key = fs.readFileSync(path.join(out, 맞대결.KEY_FILE), 'utf8');
  assert.equal(JSON.parse(json).matches.length, 1);
  assert.equal(JSON.parse(key).candidates.length, 2);
  assert.doesNotMatch(json + key, /(?:Users|home)[\\/]+|privateAlice|privateBob|privateJudge/i);
});

test('편의 최상급 파일 중 MP4만 골라 준비하고 지정한 심사자와 수준으로 바로 집계한다', async t => {
  const { dir, candidates } = 세후보(t);
  const args = ['준비', '--우리', candidates[0].file, '--편', dir, '--json'];
  assert.throws(() => 맞대결.main(args), /비교 영상/);
  const mov = path.join(dir, '참고.mov');
  fs.writeFileSync(mov, 'mov');
  fs.writeFileSync(path.join(dir, '컷표.json'), JSON.stringify({ 최상급: [
    { 파일: '참고.mov' },
    { 파일: '없음.mp4' }, { 파일: '컷표.json' }, { 파일: path.relative(dir, candidates[2].file) }, { 주소: 'https://example.org' },
  ] }));
  for (const option of ['--비교', '--레퍼런스']) {
    assert.throws(() => 맞대결.main([...args, option, mov, '--바로심사']), /MP4/);
  }
  let result;
  const code = await 맞대결.main([...args, '--바로심사', '--심사자', 'carbon', '--수준', 'xhigh'], {
    judgeImpl: ({ judge, effort }) => {
      assert.equal(judge, 'gemini-4-carbon');
      assert.equal(effort, 'xhigh');
      return autoVote;
    }, log: text => { result = JSON.parse(text); },
  });
  assert.equal(code, 0);
  const [round] = fs.readdirSync(path.join(dir, '검수'));
  assert.match(round, /^맞대결_\d{8}-\d{4}$/);
  assert.equal(result.ranking.votes, 1);
  assert.equal(result.ranking.ranking.filter(c => c.isReference).length, 1);
  assert.deepEqual(result.ranking, JSON.parse(fs.readFileSync(path.join(dir, '검수', round, '집계.json'))));
});

test('심사는 열쇠 없이도 익명 사본만 보고 두 모델의 표를 기록한다. 집계만 열쇠를 쓴다', async t => {
  const { out, candidates } = 세후보(t);
  const { keyFile, bracketId } = 맞대결.createTournament({ outDir: out, candidates, seed: 'blind' });
  const key = fs.readFileSync(keyFile);
  fs.unlinkSync(keyFile);
  const calls = [];
  const runner = ({ cwd, judge, prompt, matchId, schema, 영상들, 최소시청수 }) => {
    calls.push({ cwd, judge, matchId });
    assert.deepEqual(fs.readdirSync(cwd).sort(), ['schema.json', '안A.mp4', '안B.mp4'].sort());
    assert.deepEqual(영상들.map(v => v.이름), ['안A.mp4', '안B.mp4']);
    assert.equal(최소시청수, 2);
    assert.equal(schema.properties.axisWinners.additionalProperties, false);
    assert.doesNotMatch(prompt, /cand-|ref-top|정답열쇠|매체\/|_안A/);
    assert.match(prompt, judge === 'gpt-6.3-astra' ? /video_understanding/ : /read_file/);
    return JSON.stringify(autoVote);
  };
  const r = await 맞대결.judgeTournament({ outDir: out, judgeImpl: runner });
  assert.equal(r.votes.length, 6);
  assert.ok(r.votes.every(v => v.bracketId === bracketId));
  assert.ok(calls.every(c => !fs.existsSync(c.cwd)));
  fs.writeFileSync(keyFile, key);
  assert.equal(맞대결.rankTournament(out).votes, 6);
  for (const judge of ['carbon', 'astra', '교차']) {
    let result;
    calls.length = 0;
    assert.equal(await 맞대결.main(['심사', '--밖', out, '--심사자', judge, '--매치', 'm01,m02', '--수준', 'xhigh', '--json'], {
      judgeImpl: runner, log: text => { result = JSON.parse(text); },
    }), 0);
    assert.equal(calls.length, judge === '교차' ? 4 : 2);
    assert.equal(result.ranking.votes, 6);
    assert.ok(result.ranking.ranking.every(x => x.games === 4));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, '집계.json'))), result.ranking);
  }
});

test('교차 심사는 두 실행기의 실제 임시방을 거치고 한 편의 소리를 빠뜨리면 양쪽 표를 모두 보류한다', async t => {
  const { out, candidates, dir } = 세후보(t);
  const { judgeDir } = 맞대결.createTournament({ outDir: out, candidates });
  const settings = path.join(dir, 'agy-settings.json');
  fs.writeFileSync(settings, '{}');
  const old = process.env.SYNK_AGY_SETTINGS;
  process.env.SYNK_AGY_SETTINGS = settings;
  t.after(() => {
    if (old === undefined) delete process.env.SYNK_AGY_SETTINGS;
    else process.env.SYNK_AGY_SETTINGS = old;
  });
  const { watch } = require('./fixtures/astra-codex.cjs');
  const rooms = [];
  function checkRoom(cwd, prompt) {
    rooms.push(cwd);
    assert.deepEqual(fs.readdirSync(cwd).sort(), ['schema.json', '안A.mp4', '안B.mp4'].sort());
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cwd, 'schema.json'))), 맞대결.PAIRWISE_VOTE_SCHEMA);
    for (const name of ['안A.mp4', '안B.mp4']) {
      assert.deepEqual(fs.readFileSync(path.join(cwd, name)), fs.readFileSync(path.join(judgeDir, '매체', 'm01_' + name)));
    }
    assert.doesNotMatch(prompt, /cand-|ref-top|정답열쇠|매체\/|_안A/);
  }
  const answer = JSON.stringify(autoVote);
  let modalities = ['frames'];
  const opts = {
    outDir: out, matchIds: ['m01'], effort: 'xhigh',
    astraRunner({ cwd, args, input }) {
      checkRoom(cwd, input);
      assert.match(input, /video_understanding/);
      assert.ok(args.includes('model_reasoning_effort="xhigh"'));
      assert.equal(args[args.indexOf('--output-schema') + 1], path.join(cwd, 'schema.json'));
      return { events: [...watch('안A.mp4'), ...watch('안B.mp4', modalities)], 답: answer };
    },
    carbonRunner({ cwd, args, input }) {
      checkRoom(cwd, JSON.parse(input).message.content);
      assert.match(input, /read_file/);
      assert.ok(args.includes('--sandbox'));
      assert.equal(args[args.indexOf('--json-schema') + 1], path.join(cwd, 'schema.json'));
      const model = args[args.indexOf('--model') + 1];
      assert.equal(model, 'gemini-4-carbon-high');
      return { init: { model }, result: { status: 'SUCCESS', response: '  ```json\n' + answer + '\n```  ' } };
    },
  };
  await assert.rejects(맞대결.judgeTournament(opts), /미시청/);
  assert.ok(!fs.existsSync(path.join(out, 맞대결.VOTES_FILE)));
  modalities = ['frames', 'audio'];
  const r = await 맞대결.judgeTournament(opts);
  assert.equal(r.votes.length, 2);
  assert.equal(new Set(rooms).size, 4);
  assert.ok(rooms.every(cwd => !fs.existsSync(cwd)));
});

test('심사 답 전체가 코드펜스 하나이면 받고 설명이나 두 번째 답이 섞이면 거부한다', async t => {
  const { out, candidates } = 세후보(t);
  맞대결.createTournament({ outDir: out, candidates });
  const run = raw => 맞대결.judgeTournament({ outDir: out, judge: 'carbon', matchIds: ['m01'], judgeImpl: () => raw });
  const fenced = '```\n' + JSON.stringify(autoVote) + '\n```';
  for (const raw of ['설명\n' + fenced, fenced + '\n설명', fenced + '\n' + fenced]) {
    await assert.rejects(run(raw), SyntaxError);
  }
  assert.equal((await run(fenced)).votes.length, 1);
});

test('자동 심사는 범위 밖 매치, 무주입, 한쪽 무효 표, 단 한 편만 시청한 아스트라를 거부한다', async t => {
  const { out, candidates, dir } = 세후보(t);
  맞대결.createTournament({ outDir: out, candidates });
  const opts = { outDir: out, matchIds: ['m01'] };
  await assert.rejects(맞대결.judgeTournament(opts), /주입/);
  await assert.rejects(맞대결.judgeTournament({ ...opts, judgeImpl: () => autoVote, matchIds: ['m99'] }), /모르는 매치/);
  await assert.rejects(맞대결.judgeTournament({ ...opts,
    judgeImpl: ({ judge }) => judge === 'gemini-4-carbon' ? autoVote : { ...autoVote, extra: true },
  }), /세 축/);
  const fake = path.join(dir, 'fake.json');
  const { watch } = require('./fixtures/astra-codex.cjs');
  const old = process.env.SYNK_ASTRA_VIDEO_FAKE;
  t.after(() => { if (old) process.env.SYNK_ASTRA_VIDEO_FAKE = old; else delete process.env.SYNK_ASTRA_VIDEO_FAKE; });
  process.env.SYNK_ASTRA_VIDEO_FAKE = fake;
  fs.writeFileSync(fake, JSON.stringify({ events: watch('안A.mp4'), 답: JSON.stringify(autoVote) }));
  await assert.rejects(맞대결.judgeTournament({ ...opts, judge: 'astra' }), /미시청/);
  assert.ok(!fs.existsSync(path.join(out, '투표.jsonl')));
  fs.writeFileSync(fake, JSON.stringify({ events: [...watch('안A.mp4'), ...watch('안B.mp4')], 답: JSON.stringify(autoVote) }));
  assert.equal((await 맞대결.judgeTournament({ ...opts, judge: 'astra' })).votes.length, 1);
});

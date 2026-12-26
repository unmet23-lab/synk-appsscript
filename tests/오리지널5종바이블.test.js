'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const 자산 = require('../tools/lib/마스코트자산');

const 루트 = path.join(__dirname, '..');
const 시트경로 = path.join(루트, 자산.오리지널시트);
const 바이블경로 = path.join(루트, 자산.오리지널바이블);
const 가이드경로 = path.join(루트, 'docs/캐릭터/오리지널5종_화보_20261208/가이드.md');
const 후처리도구 = path.join(루트, 'tools/캐릭터음성후처리.py');

const 필수대사상황 = [
  '첫인사',
  '칭찬과 감동',
  '실수와 사고 수습',
  '브랜드 제품 리뷰',
  '숏폼 밈 한 줄',
  '밤 11시 스튜디오',
];

// 기존 PULSE 아이돌 16명 + 학습 가이드 2명(까몽 모르 · 마린 우니) — 오리지널 5종과 절대 겹치면 안 된다.
const 기존점유보이스 = new Set([
  'tc_61377f7ca4d286537b5aba6c', 'tc_6763bef751dc3fb17792acaf', 'tc_692799c46508f6b9468c54c7', 'tc_641c10c956c8ba415e6a1101',
  'tc_646f0dac2465b38f37787f64', 'tc_68413e12459cfdf27b481183', 'tc_65bb3a1976b69213594357fc', 'tc_63b6650cd4db9f9f9bc4ad84',
  'tc_6a6194d59eea84806aea652c', 'tc_6a3350f8e5a50a4abe948fa8', 'tc_668f4f533ea5c6ce5e43fd48', 'tc_68d4b115f0486108a7eefb37',
  'tc_67bfd35fda120cfcc76b9cb9', 'tc_6747f7d2398a837cb27616a1', 'tc_5eb55cf1f0b0a700071f89c7', 'tc_686dc43ebd6351e06ee64d74',
  'tc_619d7eb59233f1f0771197ed', 'tc_69c1f8e4f8842d80fbe7fa4f',
]);

const 확정보이스표 = {
  mongle: { provider: 'typecast', voiceId: 'tc_666a9871abcf27a5169850d0', dspProfile: 'typecast_clean' },
  solio: { provider: 'elevenlabs', voiceId: 'u5BeZ8kpkTCXq1fZ27K0', dspProfile: 'glass_jarvis' },
  noya: { provider: 'elevenlabs', voiceId: 'gnWujHp24oqX3I03lRbU', dspProfile: 'noya_velvet' },
  yuzu: { provider: 'typecast', voiceId: 'tc_65c47f4f7e237f1cb0a80380', dspProfile: 'typecast_clean' },
  bito: { provider: 'typecast', voiceId: 'tc_660645fb8db3e2c06ff7070b', dspProfile: 'helmet_visor' },
  moru: { provider: 'elevenlabs', voiceId: 't2zWZYsCOBrT1IoVhmQP', dspProfile: 'moru_plain' },
};

function 텍스트모으기(node, acc = []) {
  if (typeof node === 'string') acc.push(node);
  else if (Array.isArray(node)) node.forEach((x) => 텍스트모으기(x, acc));
  else if (node && typeof node === 'object') Object.values(node).forEach((x) => 텍스트모으기(x, acc));
  return acc;
}

function wav측정(파일경로) {
  const buf = fs.readFileSync(파일경로);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.subarray(off, off + 4).toString('ascii');
    const sz = buf.readUInt32LE(off + 4);
    if (id === 'data') {
      const n = Math.floor(Math.min(sz, buf.length - (off + 8)) / 2);
      let peak = 0;
      let clips = 0;
      let sumSq = 0;
      for (let i = 0; i < n; i++) {
        const s = buf.readInt16LE(off + 8 + i * 2);
        const a = Math.abs(s);
        if (a > peak) peak = a;
        if (a >= 32766) clips++;
        const f = s / 32768;
        sumSq += f * f;
      }
      return {
        samples: n,
        peakDb: peak > 0 ? +(20 * Math.log10(peak / 32768)).toFixed(2) : -99,
        rms: n > 0 ? Math.sqrt(sumSq / n) : 0,
        clips,
      };
    }
    off += 8 + sz + (sz % 2);
  }
  throw new Error(`WAV data 청크가 없다: ${파일경로}`);
}

test('오리지널 6종 캐릭터시트 정본 JSON과 상세 바이블 MD가 존재하고 6종 규격·자산 경로가 완전하다', () => {
  const 시트 = JSON.parse(fs.readFileSync(시트경로, 'utf8'));
  const 바이블 = fs.readFileSync(바이블경로, 'utf8');
  const 가이드 = fs.readFileSync(가이드경로, 'utf8');

  assert.equal(시트.schemaVersion, '1.2');
  assert.equal(시트.dspTool, 'tools/캐릭터음성후처리.py');
  assert.deepEqual(시트.characters.map((c) => c.id), ['mongle', 'solio', 'noya', 'yuzu', 'bito', 'moru']);
  assert.deepEqual(시트.worldview.fiveLineRule.map((r) => r.id), 시트.characters.map((c) => c.id));
  assert.equal(시트.relationships.length, 15);
  assert.equal(시트.storyEngine.beats.length, 5);
  assert.equal(시트.storyEngine.episodes.length, 7);
  const 박자요약 = 시트.storyEngine.beats.map((b) => b.step.replace(/^\d+박\s+/, '')).join(' → ');
  assert.ok(시트.storyEngine.name.includes(박자요약), `storyEngine.name이 하위 beats(${박자요약})와 불일치: ${시트.storyEngine.name}`);

  // 6종 전체 C(6,2)=15쌍 관계도가 빠짐없이 중복 없이 채워지고 호칭 규칙과 2인 화자 샘플 대사를 갖춰야 한다
  const 이름표 = Object.fromEntries(시트.characters.map((c) => [c.id, c.name]));
  const 캐릭터집합 = new Set(Object.keys(이름표));
  const 쌍중복검사 = new Set();
  const 관계도솔리오발화 = [];
  const 관계도모루발화 = [];
  const 관계도대사집합 = new Set();
  for (const rel of 시트.relationships) {
    assert.ok(Array.isArray(rel.ids) && rel.ids.length === 2, `관계도 ids 누락: ${rel.pair}`);
    assert.ok(캐릭터집합.has(rel.ids[0]) && 캐릭터집합.has(rel.ids[1]), `알 수 없는 캐릭터 ID: ${rel.ids}`);
    assert.notEqual(rel.ids[0], rel.ids[1], `자기 자신 관계 금지: ${rel.pair}`);
    const 기대쌍이름 = `${이름표[rel.ids[0]]} + ${이름표[rel.ids[1]]}`;
    assert.equal(rel.pair, 기대쌍이름, `관계도 pair가 ids와 불일치: ${rel.pair} !== ${기대쌍이름}`);
    assert.ok(typeof rel.tag === 'string' && rel.tag.trim().length >= 4, `관계도 tag 누락: ${rel.pair}`);
    assert.ok(typeof rel.dynamic === 'string' && rel.dynamic.trim().length >= 20, `관계도 dynamic 누락: ${rel.pair}`);
    const key = [...rel.ids].sort().join('+');
    assert.ok(!쌍중복검사.has(key), `관계도 중복 쌍 발견: ${key}`);
    쌍중복검사.add(key);
    assert.ok(typeof rel.addressing === 'string' && rel.addressing.length >= 10, `호칭 규칙 누락: ${rel.pair}`);
    const 두줄 = String(rel.sample || '').split(' / ').map((s) => s.trim()).filter(Boolean);
    assert.equal(두줄.length, 2, `2줄 샘플 대사 형식 오류: ${rel.pair}`);
    const 기대화자 = new Set([이름표[rel.ids[0]], 이름표[rel.ids[1]]]);
    const 실제화자 = new Set();
    for (const 줄 of 두줄) {
      const m = /^([^:]+):\s*(.+)$/.exec(줄);
      assert.ok(m, `샘플 대사 화자 접두사 오류(${rel.pair}): ${줄}`);
      assert.ok(기대화자.has(m[1]), `관계도 화자가 쌍 구성원과 불일치(${rel.pair}): ${m[1]}`);
      실제화자.add(m[1]);
      관계도대사집합.add(m[2].trim());
      if (m[1] === '솔리오') 관계도솔리오발화.push(m[2].trim());
      if (m[1] === '모루') 관계도모루발화.push(m[2].trim());
    }
    assert.equal(실제화자.size, 2, `관계도 샘플에 두 캐릭터가 모두 말해야 한다: ${rel.pair}`);
  }
  assert.equal(쌍중복검사.size, 15);

  // 에피소드 번호 연속성(EP.01~EP.07) 및 효과음 ID 실존 교차 검증
  const 등록효과음 = new Set(시트.characters.flatMap((c) => c.soundDesign.sfx.map((s) => s.id)));
  assert.equal(등록효과음.size, 15);
  const 에피소드솔리오발화 = [];
  for (let i = 0; i < 시트.storyEngine.episodes.length; i++) {
    const ep = 시트.storyEngine.episodes[i];
    const 기대번호 = `EP.${String(i + 1).padStart(2, '0')}`;
    assert.equal(ep.no, 기대번호, `에피소드 번호 순서 오류: ${ep.no} !== ${기대번호}`);
    assert.ok(typeof ep.title === 'string' && ep.title.trim().length >= 4, `${ep.no} 제목 누락`);
    assert.ok(typeof ep.format === 'string' && ep.format.trim().length >= 4, `${ep.no} 포맷 누락`);
    assert.ok(Array.isArray(ep.beats) && ep.beats.length >= 3, `${ep.no} beats 누락`);
    for (const b of ep.beats) {
      const sfxMatch = /\(([a-z0-9_]+(?:\s*\+\s*[a-z0-9_]+)*)\)/.exec(b);
      if (sfxMatch) {
        for (const sfxId of sfxMatch[1].split('+').map((x) => x.trim())) {
          assert.ok(등록효과음.has(sfxId), `${ep.no}에 미등록 SFX ID 사용: ${sfxId}`);
        }
      }
      if (/\[[^\]]*,\s*솔리오\]/.test(b)) {
        const q = /'([^']+)'/.exec(b);
        if (q) 에피소드솔리오발화.push(q[1].trim());
      }
    }
  }

  function 솔리오문법검사(문구, 출처) {
    assert.ok(문구.endsWith('.'), `솔리오 대사는 마침표로 끝나야 한다(${출처}): ${문구}`);
    assert.ok(!/[!?]/.test(문구), `솔리오 대사에 느낌표·물음표 금지(${출처}): ${문구}`);
    const 문장수 = 문구.replace(/\d+\.\d+/g, 'N').split(/[.!?]+/).map((x) => x.trim()).filter(Boolean).length;
    assert.ok(문장수 <= 2, `솔리오 대사가 2문장 규칙 초과(${출처}, ${문장수}문장): ${문구}`);
  }

  // 모루는 '저'로만 말하고, 머뭇거림(…)은 한 대사에 한 번만 쓰며, 늘 해요체로 맺는다(바이블 IP06 문장 규칙)
  function 모루문법검사(문구, 출처) {
    assert.ok((문구.match(/…/g) || []).length <= 1, `모루 대사의 말줄임표는 한 번까지(${출처}): ${문구}`);
    assert.ok(!/(?<![가-힣])(?:나|내|난|너|네가)(?![가-힣])/.test(문구), `모루는 자기를 '저'로 부른다(${출처}): ${문구}`);
    assert.match(문구, /요[.!?]$/, `모루 대사는 해요체로 끝난다(${출처})`);
  }

  const 금지표현검사표 = {
    mongle: ['안 돼', '싫어', '틀렸어'],
    solio: ['대충', '아무거나', '글쎄요', 'ㅋㅋ'],
    noya: ['우와!', '최고야!!', '대박!!', '시끄러워'],
    yuzu: ['빨리!', '당장', '밤새우자'],
    bito: ['어차피 안 돼', '나중에 볼래', '귀찮아'],
    moru: ['싫어요', '귀찮아요', '빨리'],
  };

  const 보이스중복검사 = new Set();
  for (const c of 시트.characters) {
    const 기대 = 확정보이스표[c.id];
    assert.ok(기대, `알 수 없는 캐릭터 ${c.id}`);
    assert.equal(c.layers.contradictions.length, 3);
    assert.equal(c.speech.grammarRules.length, 4);
    // 모루(2026-12-27)는 비언어 효과음을 아직 만들지 않았다. 만들면 이 줄과 바이블의 「아직 없다」를 함께 고친다.
    assert.equal(c.soundDesign.sfx.length, c.id === 'moru' ? 0 : 3);
    if (c.id === 'moru') 모루문법검사(c.oneLiner, 'moru.oneLiner');
    assert.ok(c.speech.dialogueBank && typeof c.speech.dialogueBank === 'object', `${c.id} 상황별 대사 은행 누락`);
    assert.deepEqual(Object.keys(c.speech.dialogueBank), 필수대사상황, `${c.id} 대사 은행 키 목록 불일치`);
    assert.ok(!c.speech.interjections.includes(',,'), `${c.id} interjections 이중 쉼표 금지: ${c.speech.interjections}`);
    assert.ok(!c.speech.interjections.trim().endsWith(','), `${c.id} interjections 끝 매달린 쉼표 금지: ${c.speech.interjections}`);
    if (c.id === 'solio') 솔리오문법검사(c.oneLiner, 'solio.oneLiner');
    for (const 금지 of 금지표현검사표[c.id]) {
      assert.ok(!c.oneLiner.includes(금지), `${c.id} oneLiner 금지어('${금지}') 검출: ${c.oneLiner}`);
    }
    if (c.id === 'bito') assert.ok(!c.oneLiner.startsWith('오!'), `비토 oneLiner 옛 감탄사 '오!' 잔존: ${c.oneLiner}`);
    for (const 상황 of 필수대사상황) {
      const 대사 = c.speech.dialogueBank[상황];
      assert.ok(typeof 대사 === 'string' && 대사.trim().length >= 8, `${c.id} 대사 은행 '${상황}' 누락`);
      assert.ok(!관계도대사집합.has(대사.trim()), `${c.id} '${상황}' 대사가 관계도 샘플과 100% 중복됨: ${대사}`);
      if (c.id === 'solio') 솔리오문법검사(대사, `solio.dialogueBank.${상황}`);
      if (c.id === 'moru') 모루문법검사(대사, `moru.dialogueBank.${상황}`);
      if (c.id === 'bito') assert.ok(!대사.includes('오!'), `비토 '${상황}' 대사에 옛 감탄사 '오!' 잔존: ${대사}`);
      for (const 금지 of 금지표현검사표[c.id]) {
        assert.ok(!대사.includes(금지), `${c.id} '${상황}' 대사 금지어('${금지}') 검출: ${대사}`);
      }
      assert.ok(바이블.includes(대사), `캐릭터바이블_상세.md에 ${c.id} '${상황}' 대사 미반영`);
    }
    assert.ok(바이블.includes(c.oneLiner), `캐릭터바이블_상세.md에 ${c.id} oneLiner 미반영`);

    // assets 경로가 마스코트자산.js 정본 창구 및 실제 디스크 파일과 일치해야 한다
    assert.equal(c.assets.hero, 자산.오리지널경로(c.id, '화보'));
    assert.equal(c.assets.cutout, 자산.오리지널경로(c.id, '누끼'));
    assert.ok(fs.statSync(path.join(루트, c.assets.hero)).size > 0, `${c.id} 화보 파일 누락`);
    assert.ok(fs.statSync(path.join(루트, c.assets.cutout)).size > 0, `${c.id} 누끼 파일 누락`);
    const 시트종류목록 = ['화보', '턴어라운드', '표정시트'];
    assert.equal(c.assets.sheets.length, 시트종류목록.length);
    for (let i = 0; i < 시트종류목록.length; i++) {
      assert.equal(c.assets.sheets[i].path, 자산.오리지널경로(c.id, 시트종류목록[i]));
      assert.ok(fs.statSync(path.join(루트, c.assets.sheets[i].path)).size > 0, `${c.id} 시트 누락: ${c.assets.sheets[i].path}`);
    }
    // 6표정 정본 사전(expressionCanon) 6종 x 6종 = 36종 완전성·경로 유일성·방어 복사 검증
    assert.ok(Array.isArray(c.expressionCanon) && c.expressionCanon.length === 6, `${c.id} 6표정 정본 누락`);
    const 컷키집합 = new Set();
    const 컷경로집합 = new Set();
    for (const expr of c.expressionCanon) {
      assert.ok(expr.key && !컷키집합.has(expr.key), `${c.id} 표정 키 중복 또는 누락: ${expr.key}`);
      컷키집합.add(expr.key);
      assert.ok(expr.emotion && expr.eye && expr.body && expr.usage, `${c.id} 표정 설명 누락: ${expr.key}`);
      const 기대경로 = `docs/캐릭터/오리지널5종_화보_20261208/기준시트/표정컷/${c.id}_${expr.key}.webp`;
      assert.equal(expr.path, 기대경로, `${c.id} 개별 표정 컷 경로 규격 불일치: ${expr.path}`);
      assert.ok(!컷경로집합.has(expr.path), `${c.id} 개별 표정 컷 경로 중복: ${expr.path}`);
      컷경로집합.add(expr.path);
      const 컷파일 = path.join(루트, expr.path);
      assert.ok(fs.statSync(컷파일).size > 3000, `${c.id} 개별 표정 컷 누락: ${expr.path}`);
      assert.ok(바이블.includes(expr.emotion), `캐릭터바이블_상세.md에 ${c.id} 표정 '${expr.emotion}' 미반영`);
    }
    const 조회컷 = 자산.오리지널표정컷(c.id);
    assert.equal(조회컷.length, 6, `${c.id} 마스코트자산.오리지널표정컷 개수 불일치`);
    assert.equal(new Set(조회컷.map((x) => x.path)).size, 6, `${c.id} 마스코트자산.오리지널표정컷 경로 중복`);
    조회컷[0].path = 'tampered.webp';
    assert.equal(자산.오리지널표정컷(c.id)[0].path, c.expressionCanon[0].path, `${c.id} 오리지널표정컷 방어 복사 실패`);

    const v = c.soundDesign.voice;
    assert.equal(v.status, 'locked');
    assert.equal(v.provider, 기대.provider);
    assert.equal(v.voiceId, 기대.voiceId);
    assert.equal(v.dspProfile, 기대.dspProfile);
    assert.ok(!기존점유보이스.has(v.voiceId), `${c.id} 보이스가 기존 아이돌/가이드와 중복됨: ${v.voiceId}`);
    assert.ok(!보이스중복검사.has(v.voiceId), `오리지널 6종 안에서 보이스 ID 중복: ${v.voiceId}`);
    보이스중복검사.add(v.voiceId);

    if (v.provider === 'typecast') {
      assert.equal(v.params.requestLufs, -26, `${c.id} Typecast 요청 음량은 -26 LUFS 고정이어야 한다`);
      if (c.id === 'mongle' || c.id === 'yuzu') {
        assert.equal(v.params.emotionPreset, 'normal', `${c.id} 감정은 normal 고정이어야 한다`);
        assert.equal(v.params.emotionIntensity, 1.0, `${c.id} 감정 세기는 1.0 고정이어야 한다`);
      }
    } else if (v.provider === 'elevenlabs') {
      assert.ok(v.noticePeriodDays >= 365, `${c.id} ElevenLabs 공유 공지 기간이 365일 미만이다`);
      if (c.id === 'noya') assert.equal(v.params.speed, 1.06, '노야 speed는 1.06 고정이어야 한다');
    }

    assert.ok(바이블.includes(v.voiceId), `캐릭터바이블_상세.md에 ${c.id} 보이스 ID(${v.voiceId})가 없다`);

    const 기준음원 = path.join(루트, v.referenceAudio);
    assert.ok(fs.statSync(기준음원).size > 10000, `${c.id} 기준 음원 누락 또는 너무 작음: ${v.referenceAudio}`);
    for (const s of c.soundDesign.sfx) {
      const sfx파일 = path.join(루트, s.path);
      assert.ok(fs.statSync(sfx파일).size > 2000, `${c.id} 효과음 누락: ${s.path}`);
    }
  }

  // 솔리오 관계도·에피소드 대사 문법 검사 + 바이블·가이드 MD 동기화 검증
  for (const 발화 of 관계도솔리오발화) 솔리오문법검사(발화, 'relationships.sample');
  for (const 발화 of 에피소드솔리오발화) 솔리오문법검사(발화, 'storyEngine.episodes');
  assert.ok(바이블.includes(시트.storyEngine.name), '캐릭터바이블_상세.md에 storyEngine.name 미반영');
  for (const rel of 시트.relationships) {
    assert.ok(바이블.includes(`${rel.pair} (${rel.tag})`), `캐릭터바이블_상세.md에 관계도 '${rel.pair}' 미반영`);
  }
  for (const ep of 시트.storyEngine.episodes) {
    assert.ok(바이블.includes(`${ep.no}. ${ep.title}`), `캐릭터바이블_상세.md에 에피소드 '${ep.no}' 미반영`);
  }
  for (const 구문구 of ['시큰둥하지만 정이 깊은 도도한 관찰자', '쉽고 다정한 존댓말', '낮고 부드러운 느린 문장']) {
    assert.ok(!가이드.includes(구문구), `가이드.md에 개편 전 구버전 문구 잔존: ${구문구}`);
  }
  for (const 발화 of 관계도모루발화) 모루문법검사(발화, 'relationships.sample');
  assert.ok(가이드.includes('15쌍 전체 관계도') && 가이드.includes('상황별 대사 은행 36선'), '가이드.md에 v1.1 개편 요약 누락');

  // 문서와 JSON 전체(최상위 메타·worldview·characters·relationships·storyEngine)에 가운뎃점·줄표가 없어야 한다
  assert.ok(!바이블.includes('·'), '캐릭터바이블_상세.md에 가운뎃점(·)이 남아 있다');
  assert.ok(!바이블.includes('—'), '캐릭터바이블_상세.md에 줄표(—)가 남아 있다');
  assert.ok(!가이드.includes('·'), '가이드.md에 가운뎃점(·)이 남아 있다');
  assert.ok(!가이드.includes('—'), '가이드.md에 줄표(—)가 남아 있다');
  for (const str of 텍스트모으기(시트)) {
    assert.ok(!str.includes('·'), `캐릭터시트_정본.json에 가운뎃점(·)이 남아 있다: ${str.slice(0, 60)}`);
    assert.ok(!str.includes('—'), `캐릭터시트_정본.json에 줄표(—)가 남아 있다: ${str.slice(0, 60)}`);
  }
});

test('마스코트자산 오리지널목소리정보 창구가 6종을 안전하게 반환하고 원본을 보호한다', () => {
  assert.equal(자산.오리지널바이블, 'docs/캐릭터/오리지널5종_화보_20261208/캐릭터바이블_상세.md');
  assert.equal(자산.오리지널시트, 'docs/캐릭터/오리지널5종_화보_20261208/캐릭터시트_정본.json');
  assert.equal(자산.오리지널사운드폴더, 'docs/캐릭터/오리지널5종_화보_20261208/사운드');

  const 솔리오 = 자산.오리지널목소리정보('솔리오');
  const 솔리오영문 = 자산.오리지널목소리정보(' SOLIO ');
  assert.deepEqual(솔리오, 솔리오영문);
  assert.equal(솔리오.voice.voiceId, 'u5BeZ8kpkTCXq1fZ27K0');
  assert.equal(솔리오.voice.dspProfile, 'glass_jarvis');

  솔리오.voice.voiceId = 'tampered';
  솔리오.sfx.length = 0;
  const 다시 = 자산.오리지널목소리정보('solio');
  assert.equal(다시.voice.voiceId, 'u5BeZ8kpkTCXq1fZ27K0');
  assert.equal(다시.sfx.length, 3);

  assert.throws(() => 자산.오리지널목소리정보('카피바라'), /정본에 없다/);
});

function 합성WAV만들기(파일경로, { 길이초 = 0.45, 진폭 = 0.35, 클리핑 = false } = {}) {
  const sr = 48000;
  const n = Math.floor(sr * 길이초);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.sin(Math.PI * Math.min(1, t / 길이초));
    let val = (Math.sin(2 * Math.PI * 220 * t) * 0.7 + Math.sin(2 * Math.PI * 2200 * t) * 0.3) * 진폭 * env;
    if (클리핑 && i >= 1000 && i < 1012) val = 1.0;
    const s = Math.max(-32768, Math.min(32767, Math.round(val * 32767)));
    buf.writeInt16LE(s, 44 + i * 2);
  }
  fs.writeFileSync(파일경로, buf);
}

function 합성스테레오한쪽클립WAV(파일경로) {
  const sr = 48000;
  const n = Math.floor(sr * 0.35);
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const left = (i >= 1000 && i < 1015) ? 32767 : Math.round(Math.sin(2 * Math.PI * 220 * i / sr) * 6000);
    buf.writeInt16LE(left, 44 + i * 4);
    buf.writeInt16LE(0, 44 + i * 4 + 2);
  }
  fs.writeFileSync(파일경로, buf);
}

test('캐릭터음성후처리.py가 6종 출력 파형, 리미터 무클리핑, 원음 보호, 스테레오 클립 탐지, NaN 차단을 실제 검증한다', (t) => {
  const py = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const chkPy = spawnSync(py, ['-c', 'import numpy'], { encoding: 'utf8' });
  const chkFf = spawnSync(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-version'], { encoding: 'utf8' });
  if (chkPy.status !== 0 || chkFf.status !== 0) {
    t.skip('python+numpy 또는 ffmpeg 없는 환경에서는 DSP 실행 시험을 건너뛴다');
    return;
  }

  const listOut = JSON.parse(execFileSync(py, [후처리도구, '--목록'], { encoding: 'utf8' }));
  assert.deepEqual(Object.keys(listOut), ['mongle', 'solio', 'noya', 'yuzu', 'bito', 'moru']);
  assert.equal(listOut.solio.name, '솔리오', 'UTF-8 한글 출력이 깨지지 않아야 한다');
  assert.equal(listOut.bito.name, '비토');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-orig5-dsp-'));
  try {
    const cleanIn = path.join(tmp, 'clean.wav');
    const loudIn = path.join(tmp, 'loud.wav');
    const clipIn = path.join(tmp, 'clipped.wav');
    const stereoClipIn = path.join(tmp, 'stereo_clip.wav');
    합성WAV만들기(cleanIn, { 길이초: 0.45, 진폭: 0.25, 클리핑: false });
    합성WAV만들기(loudIn, { 길이초: 0.45, 진폭: 0.75, 클리핑: false });
    합성WAV만들기(clipIn, { 길이초: 0.45, 진폭: 0.25, 클리핑: true });
    합성스테레오한쪽클립WAV(stereoClipIn);

    // 1. 솔리오 글래스 자비스: 기동음 포함(약 0.15초 추가) vs 기동음 생략 파형 실제 대조
    const sol1 = path.join(tmp, 'solio_ping.wav');
    const sol2 = path.join(tmp, 'solio_noping.wav');
    const rSol1 = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', '솔리오', '--입력', cleanIn, '--출력', sol1], { encoding: 'utf8' }));
    const rSol2 = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', 'solio', '--입력', cleanIn, '--출력', sol2, '--기동음없음'], { encoding: 'utf8' }));
    const wSol1 = wav측정(sol1);
    const wSol2 = wav측정(sol2);
    assert.equal(rSol1.dsp, 'glass_jarvis');
    assert.equal(rSol1.ping, true);
    assert.equal(rSol2.ping, false);
    assert.ok(wSol1.samples - wSol2.samples >= 6000, '기동음 포함 출력이 0.125초 이상 길어야 한다');
    assert.equal(wSol1.clips, 0);
    assert.ok(wSol1.rms > 0.01 && wSol2.rms > 0.01);

    // 2. 비토 헬멧 바이저: 정상 출력 + 클리핑 원음 경고 확인
    const bitoWav = path.join(tmp, 'bito.wav');
    const bitoClipMp3 = path.join(tmp, 'bito_clip.mp3');
    const rBito = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', '비토', '--입력', cleanIn, '--출력', bitoWav], { encoding: 'utf8' }));
    const wBito = wav측정(bitoWav);
    assert.equal(rBito.dsp, 'helmet_visor');
    assert.equal(rBito.warning, null);
    assert.equal(wBito.clips, 0);
    assert.ok(wBito.rms > 0.01);

    const rBitoClip = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', 'bito', '--입력', clipIn, '--출력', bitoClipMp3], { encoding: 'utf8' }));
    assert.ok(rBitoClip.rawClippedSamples >= 10);
    assert.match(rBitoClip.warning || '', /target_lufs=-26/);

    // 3. 몽글 + 유주: 큰 입력에 +9dB 증폭해도 리미터(-1 dBFS)가 0클립·-0.8 dBFS 이하로 눌러야 한다
    const mongWav = path.join(tmp, 'mongle.wav');
    const rMong = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', '몽글', '--입력', loudIn, '--출력', mongWav], { encoding: 'utf8' }));
    const wMong = wav측정(mongWav);
    assert.equal(rMong.dsp, 'typecast_clean');
    assert.ok(wMong.samples > 1000 && wMong.rms > 0.05, '몽글 출력 파형이 비어 있지 않아야 한다');
    assert.equal(wMong.clips, 0, '몽글 리미터 출력에 클리핑 표본이 없어야 한다');
    assert.ok(wMong.peakDb <= -0.8, `몽글 리미터 상한(-1 dBFS 부근) 초과: ${wMong.peakDb} dBFS`);

    // 스테레오 한 채널 클리핑도 모노 변환 전에 정확히 포착해야 한다
    const mongStereoOut = path.join(tmp, 'mongle_stereo_clip.mp3');
    const rMongStereo = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', '몽글', '--입력', stereoClipIn, '--출력', mongStereoOut], { encoding: 'utf8' }));
    assert.ok(rMongStereo.rawClippedSamples >= 12, '스테레오 한쪽 채널 클리핑을 놓치지 않아야 한다');
    assert.match(rMongStereo.warning || '', /target_lufs=-26/);

    // 원음 덮어쓰기 보호: --덮어쓰기 없이는 거부, 명시 시 안전 원자 교체
    const yuzuInPlace = path.join(tmp, 'yuzu_inplace.wav');
    fs.copyFileSync(loudIn, yuzuInPlace);
    const blockedOverwrite = spawnSync(py, [후처리도구, '--캐릭터', '유주', '--입력', yuzuInPlace, '--출력', yuzuInPlace], { encoding: 'utf8' });
    assert.notEqual(blockedOverwrite.status, 0, '--덮어쓰기 없는 동일 경로 덮어쓰기는 막혀야 한다');
    assert.match(blockedOverwrite.stderr, /덮어쓰기/);

    const rYuzu = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', '유주', '--입력', yuzuInPlace, '--출력', yuzuInPlace, '--덮어쓰기'], { encoding: 'utf8' }));
    const wYuzu = wav측정(yuzuInPlace);
    assert.equal(rYuzu.character, 'yuzu');
    assert.ok(wYuzu.samples > 1000 && wYuzu.rms > 0.05, '유주 출력 파형이 비어 있지 않아야 한다');
    assert.equal(wYuzu.clips, 0);
    assert.ok(wYuzu.peakDb <= -0.8, `유주 리미터 상한 초과: ${wYuzu.peakDb} dBFS`);

    // -60 dBFS 극저음량 원음을 --덮어쓰기 했을 때 빈 WAV로 원음을 덮지 않고 차단·보존해야 한다
    const quietIn = path.join(tmp, 'quiet60.wav');
    합성WAV만들기(quietIn, { 길이초: 0.35, 진폭: 0.0009, 클리핑: false });
    const beforeQuietBytes = fs.readFileSync(quietIn);
    const quietFail = spawnSync(py, [후처리도구, '--캐릭터', '유주', '--입력', quietIn, '--출력', quietIn, '--덮어쓰기'], { encoding: 'utf8' });
    assert.notEqual(quietFail.status, 0, '빈 출력이 되는 경우 덮어쓰기가 실패해야 한다');
    assert.deepEqual(fs.readFileSync(quietIn), beforeQuietBytes, '실패 시 원본 파일이 그대로 보존되어야 한다');

    // 4. 노야 가속 허용 vs 감속 및 NaN 차단
    const noyaOut = path.join(tmp, 'noya_fast.wav');
    const rNoya = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', '노야', '--입력', cleanIn, '--출력', noyaOut, '--배속', '1.10'], { encoding: 'utf8' }));
    const wNoya = wav측정(noyaOut);
    assert.equal(rNoya.dsp, 'noya_velvet');
    assert.equal(wNoya.clips, 0);
    assert.ok(wNoya.samples > 1000 && wNoya.rms > 0.01, '노야 출력이 비어 있지 않아야 한다');
    assert.ok(wNoya.samples < wav측정(cleanIn).samples, '가속 1.10x 적용 시 샘플 길이가 짧아져야 한다');

    const badSlow = spawnSync(py, [후처리도구, '--캐릭터', '노야', '--입력', cleanIn, '--출력', noyaOut, '--배속', '0.85'], { encoding: 'utf8' });
    assert.notEqual(badSlow.status, 0, '노야 감속(atempo<1)은 차단되어야 한다');
    assert.match(badSlow.stderr, /감속/);

    const badNan = spawnSync(py, [후처리도구, '--캐릭터', '노야', '--입력', cleanIn, '--출력', noyaOut, '--배속', 'nan'], { encoding: 'utf8' });
    assert.notEqual(badNan.status, 0, '--배속 nan은 차단되어야 한다');

    const badGainNan = spawnSync(py, [후처리도구, '--캐릭터', '몽글', '--입력', cleanIn, '--출력', mongWav, '--증폭', 'nan'], { encoding: 'utf8' });
    assert.notEqual(badGainNan.status, 0, '--증폭 nan은 차단되어야 한다');

    // 5. 모루: 크기만 맞춘다. 한 줄 안의 큰 말과 속삭임의 비율이 그대로고, 앞뒤 정적만 빠지고, 짧은 말도 터지지 않는다
    const 구간세기 = (파일, 시작, 끝) => {
      const pcm = 파일.subarray(44 + Math.round(시작 * 48000) * 2, 44 + Math.round(끝 * 48000) * 2);
      let 합 = 0;
      for (let i = 0; i < pcm.length; i += 2) 합 += (pcm.readInt16LE(i) / 32768) ** 2;
      return Math.sqrt(합 / (pcm.length / 2));
    };
    const 모루원음만들기 = (파일, 마디들) => {
      const 표본 = 마디들.flatMap(([초, 세기]) => Array.from({ length: Math.round(초 * 48000) }, (_, i) => Math.round(Math.sin(2 * Math.PI * 180 * i / 48000) * 세기 * 32767)));
      const buf = Buffer.alloc(44 + 표본.length * 2);
      합성WAV만들기(파일, { 길이초: 표본.length / 48000 });
      fs.readFileSync(파일).copy(buf, 0, 0, 44);
      표본.forEach((v, i) => buf.writeInt16LE(v, 44 + i * 2));
      fs.writeFileSync(파일, buf);
    };
    const 모루돌리기 = (이름, 마디들) => {
      const 원음 = path.join(tmp, `${이름}_in.wav`), 결과 = path.join(tmp, `${이름}_out.wav`);
      모루원음만들기(원음, 마디들);
      const 보고 = JSON.parse(execFileSync(py, [후처리도구, '--캐릭터', '모루', '--입력', 원음, '--출력', 결과], { encoding: 'utf8' }));
      const 파일 = fs.readFileSync(결과), 자리 = 파일.indexOf('data') + 8;
      return { 보고, 파일: Buffer.concat([Buffer.alloc(44), 파일.subarray(자리)]), 잰값: wav측정(결과) };
    };
    const 긴말 = 모루돌리기('moru', [[0.8, 0], [1.5, 0.08], [1.5, 0.02], [0.8, 0]]);
    assert.equal(긴말.보고.dsp, 'moru_plain');
    assert.equal(긴말.잰값.clips, 0);
    assert.ok(Math.abs(긴말.잰값.samples / 48000 - 3.2) < 0.06, `앞 0.05초와 뒤 0.15초만 남기고 정적을 깎는다: ${긴말.잰값.samples / 48000}초`);
    const 큰말 = 구간세기(긴말.파일, 0.3, 1.3), 속삭임 = 구간세기(긴말.파일, 1.8, 2.8);
    assert.ok(Math.abs(큰말 / 속삭임 - 4) < 0.05, `큰 말과 속삭임의 비율(4배)이 그대로여야 한다: ${큰말 / 속삭임}`);
    assert.ok(큰말 > 0.08 * 1.2, '작은 원음은 키운다');
    const 짧은말 = 모루돌리기('moru_short', [[0.25, 0.08]]), 보통말 = 모루돌리기('moru_mid', [[2, 0.08]]);
    const 짧은크기 = 구간세기(짧은말.파일, 0.05, 0.2), 보통크기 = 구간세기(보통말.파일, 0.5, 1.5);
    assert.ok(Math.abs(20 * Math.log10(짧은크기 / 보통크기)) < 1.5, `0.4초가 안 되는 말도 같은 크기로 맞춘다: ${짧은크기} vs ${보통크기}`);
    assert.equal(짧은말.잰값.clips, 0);
    const 모루작은원음 = path.join(tmp, 'moru_quiet.wav');
    fs.writeFileSync(모루작은원음, beforeQuietBytes);
    const 모루거절 = spawnSync(py, [후처리도구, '--캐릭터', '모루', '--입력', 모루작은원음, '--출력', 모루작은원음, '--덮어쓰기'], { encoding: 'utf8' });
    assert.notEqual(모루거절.status, 0, '너무 작은 원음은 잡음을 키우지 않고 멈춘다');
    assert.ok(fs.readFileSync(모루작은원음).equals(beforeQuietBytes), '멈출 때 원음이 그대로 남는다');

    const badChar = spawnSync(py, [후처리도구, '--캐릭터', '카피바라', '--입력', cleanIn, '--출력', noyaOut], { encoding: 'utf8' });
    assert.notEqual(badChar.status, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

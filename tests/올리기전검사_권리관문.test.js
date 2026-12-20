'use strict';
// ㉚ 패러디 5층 권리 · ㉛ 인물 권리 원장 — 올리기 전 검사 연동(tools/lib/권리관문연동.js) 시험.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const 권리 = require('../tools/lib/권리관문연동.js');
const 검사 = require('../tools/올리기전검사.js');

const NOW = new Date('2026-12-10T12:00:00+09:00');
const FIX = '고칠 것';
const LOOK = '확인할 것';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), '권리관문-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
let 번호 = 0;
// run() 통합 시험: 영상 · 네트워크 · 글자 인식 없이 권리 관문만 본다
const RUN = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipVisualDiversity: true, skipResourcePdf: true, skipMusicAuto: true };
const 내일모레 = new Date(Date.now() + 9 * 3600e3 + 2 * 86400e3).toISOString().slice(0, 10);
const 블로그계정 = Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', '마케팅', 'sns-계정.json'), 'utf8')).accounts).find(([, a]) => a.platform === 'naver-blog')[0];

/** 임시 편 폴더를 만든다. files: { 상대경로: 문자열 · Buffer · 객체(JSON) } */
function 편(name, prep, files = {}, { base = TMP, repo = ROOT } = {}) {
  const dir = path.join(base, `${String(++번호).padStart(2, '0')}`, name);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep, null, 2));
  for (const [rel, body] of Object.entries(files)) {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  }
  return { dir, name, repo, prep };
}

// run() 통합 시험의 격리 저장소. 편이 TMP 바로 아래 있으면 게시묶음.repoOf가 실제 작업본(ROOT)으로 돌아가고,
// 무대반복(지난 편 되풀이)이 그 작업본과 공용 작업본의 docs/마케팅/LAB_* 편 전부와 표지 그림까지 읽는다
// (CI 희소 체크아웃 위반). TMP 안에 tools · docs/마케팅만 갖춘 가짜 저장소를 세우고, 인물 권리 관문이 읽는
// JSON 셋과 계정표만 옮긴다. 편은 docs/마케팅/<번호>/<이름>에 두어 시험끼리도 지난 편으로 섞이지 않게 한다.
const 묶음 = require('../tools/lib/게시묶음.js');
const RUN_REPO = path.join(TMP, 'run-repo');
{
  const castRel = path.join('docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930');
  fs.mkdirSync(path.join(RUN_REPO, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(RUN_REPO, castRel), { recursive: true });
  for (const f of ['ip-rights-ledger.json', 'catalog.json', 'roster-v2.json']) fs.copyFileSync(path.join(ROOT, castRel, f), path.join(RUN_REPO, castRel, f));
  fs.copyFileSync(path.join(ROOT, 'docs', '마케팅', 'sns-계정.json'), path.join(RUN_REPO, 'docs', '마케팅', 'sns-계정.json'));
}
const 격리 = { base: path.join(RUN_REPO, 'docs', '마케팅'), repo: RUN_REPO };
/** run()에 넘길 편 — 격리 저장소 안에 만든다 */
const 격리편 = (name, prep, files = {}) => 편(name, prep, files, 격리);

function goodMeta(over = {}) {
  return {
    title: '편의점 신메뉴 리뷰 패러디',
    description: '우리 가게 캐릭터가 신메뉴를 맛보는 짧은 영상이에요.',
    hashtags: ['#신메뉴', '#편의점'],
    captions: '오늘은 새로 나온 도시락을 먹어 볼게요',
    media: { audioSource: 'original_inhouse', videoSource: 'original_ai_generated', thirdPartyAudioSec: 0, thirdPartyVideoSec: 0, containsOriginalTrack: false, containsThirdPartyClip: false },
    similarityAudit: { melodyMaxScore: 0.12, sceneMaxScore: 0.2, passed: true, checkedAt: '2026-12-01', reviewer: '콘텐츠 검수 담당' },
    platforms: ['youtube', 'tiktok', 'meta'],
    aiDisclosure: { youtubeAlteredContent: true, tiktokAiGenerated: true, metaAiInfo: true, disclosureLabelVisible: true, c2paAttached: true },
    ...over,
  };
}
const SRT = (line) => `1\n00:00:00,000 --> 00:00:01,000\n${line}\n`;
const codes = (fs_) => fs_.map((f) => `${f.level}:${f.code}`);
const P = (bundle, opts = {}) => 권리.parodyRightsFindings(bundle, { now: NOW, ...opts });
const A = (bundle, opts = {}) => 권리.artistRightsFindings(bundle, { now: NOW, ...opts });

// ── 1. 일반 편 무영향 ────────────────────────────────────────────

test('일반 편(패러디 아님 · PULSE 출연 아님)은 ㉚ · ㉛ 모두 빈 배열', async () => {
  for (const [name, prep] of [
    ['LAB_물개_20261210', { 브랜드: 'LAB', 형식: '이야기' }],
    ['synkbrief_메일비서_20261210', { 브랜드: 'synkbrief' }],
    ['yuhobuilds_도구_20261210', { 브랜드: 'yuhobuilds', 패러디: false, 포맷: '튜토리얼' }],
  ]) {
    const b = 편(name, prep);
    assert.deepEqual(await P(b), [], name);
    assert.deepEqual(await A(b), [], name);
    assert.deepEqual(await 권리.패러디권리안전(b, { now: NOW }), [], name);
    assert.deepEqual(await 권리.인물권리안전(b, { now: NOW }), [], name);
  }
});

// ── 2. ㉚ 패러디 5층 권리 ────────────────────────────────────────

test('㉚ 활성 조건: 파일 · 패러디: true · 패러디권리 · 형식/포맷(대소문자 · 공백 무시)', () => {
  assert.equal(권리.패러디편인가(편('a', {}, { '게시/패러디권리.json': goodMeta() })), true);
  assert.equal(권리.패러디편인가(편('a', { 패러디: true })), true);
  assert.equal(권리.패러디편인가(편('a', { 패러디권리: '권리/메타.json' })), true);
  assert.equal(권리.패러디편인가(편('a', { 패러디권리: goodMeta() })), true);
  assert.equal(권리.패러디편인가(편('a', { 형식: ' Parody ' })), true);
  assert.equal(권리.패러디편인가(편('a', { 포맷: '패러디' })), true);
  assert.equal(권리.패러디편인가(편('a', { 형식: '패러디풍 이야기' })), false);
  assert.equal(권리.패러디편인가(편('a', { 패러디: 'yes' })), false);
});

test('㉚ 정상 패러디 메타(파일 · 인라인 · 경로 · 자막 포함)는 0건', async () => {
  assert.deepEqual(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta() })), []);
  assert.deepEqual(await P(편('p', { 패러디권리: goodMeta() })), []);
  assert.deepEqual(await P(편('p', { 패러디권리: '권리/메타.json' }, { '권리/메타.json': goodMeta() })), []);
  const srt = '1\n00:00:00,000 --> 00:00:01,000\n오늘은 도시락이에요\n';
  assert.deepEqual(await P(편('p', { 형식: 'parody' }, { '게시/패러디권리.json': goodMeta(), '게시/자막.srt': srt })), []);
  // UTF-8 BOM 메타도 읽는다
  assert.deepEqual(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': '\uFEFF' + JSON.stringify(goodMeta()) })), []);
});

test('㉚ 1~5층 위반은 고칠 것 parody-rights-<층>', async () => {
  const cases = [
    [1, goodMeta({ media: { ...goodMeta().media, audioSource: 'third_party' } })],
    [2, goodMeta({ title: '오징어 게임 패러디' })],
    [3, goodMeta({ description: 'Midjourney로 만든 영상' })],
    [4, goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, melodyMaxScore: 0.9 } })],
    [5, goodMeta({ aiDisclosure: { ...goodMeta().aiDisclosure, tiktokAiGenerated: false } })],
  ];
  for (const [no, meta] of cases) {
    const r = await P(편('p', { 패러디: true }, { '게시/패러디권리.json': meta }));
    assert.ok(r.length >= 1, `${no}층`);
    assert.ok(r.every((f) => f.level === FIX && f.where === '패러디 권리'), `${no}층 ${JSON.stringify(r)}`);
    assert.ok(r.some((f) => f.code === `parody-rights-${no}`), `${no}층 ${codes(r)}`);
    assert.match(r.find((f) => f.code === `parody-rights-${no}`).message, /^\[[^\]]+\] \S+: /);
  }
});

test('㉚ 자막 속 작품명 · 추가 차단어(배열 · 경로)도 잡는다', async () => {
  const srt = '1\n00:00:00,000 --> 00:00:01,000\n오징어 게임 한 판\n';
  const r = await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta(), '게시/a.srt': srt }));
  assert.ok(r.some((f) => f.code === 'parody-rights-2'), codes(r));
  const r2 = await P(편('p', { 패러디: true, 패러디추가차단: ['도시락'] }, { '게시/패러디권리.json': goodMeta() }));
  assert.ok(r2.some((f) => f.code === 'parody-rights-2'), codes(r2));
  const r3 = await P(편('p', { 패러디: true, 패러디추가차단: '권리/차단.json' }, { '게시/패러디권리.json': goodMeta(), '권리/차단.json': { terms: ['신메뉴'] } }));
  assert.ok(r3.some((f) => f.code === 'parody-rights-2'), codes(r3));
});

test('㉚ TikTok C2PA 미부착은 확인할 것 parody-rights-warn', async () => {
  const r = await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta({ aiDisclosure: { ...goodMeta().aiDisclosure, c2paAttached: false } }) }));
  assert.deepEqual(codes(r), [`${LOOK}:parody-rights-warn`]);
  assert.match(r[0].message, /C2PA/);
});

test('㉚ 메타 누락 · 손상 · 객체 아님 · 경로 탈출 · 빈 자막 · 깨진 자막은 고칠 것 parody-rights-invalid', async () => {
  const inval = [`${FIX}:parody-rights-invalid`];
  assert.deepEqual(codes(await P(편('p', { 패러디: true }))), inval, '메타 없음');
  assert.deepEqual(codes(await P(편('p', { 형식: '패러디' }, { '게시/패러디권리.json': '{ 깨짐' }))), inval, 'JSON 깨짐');
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': Buffer.from([0x7b, 0xc0, 0xaf, 0x7d]) }))), inval, 'UTF-8 아님');
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': [goodMeta()] }))), inval, '배열');
  // GA11: 바깥에 멀쩡한 파일을 실제로 두어, 「파일 없음」이 아니라 경계 검사가 막는 것을 본다
  fs.writeFileSync(path.join(TMP, '밖.json'), JSON.stringify(goodMeta()));
  fs.writeFileSync(path.join(TMP, '밖.srt'), SRT('도시락이에요'));
  fs.writeFileSync(path.join(TMP, '밖차단.json'), JSON.stringify(['도시락']));
  const 탈출 = async (prep, files, why) => {
    const b = 편('p', prep, files);
    for (const v of [prep.패러디권리, prep.패러디자막, prep.패러디추가차단]) if (typeof v === 'string') assert.ok(fs.existsSync(path.resolve(b.dir, v)), `${why}: 바깥 파일이 실제로 있다`);
    const r = await P(b);
    assert.deepEqual(codes(r), inval, why);
    assert.match(r[0].message, /편 폴더 밖|상대 경로여야/, why);
  };
  await 탈출({ 패러디권리: '../../밖.json' }, {}, '메타 .. 탈출');
  await 탈출({ 패러디권리: path.join(TMP, '밖.json') }, {}, '메타 절대 경로');
  await 탈출({ 패러디: true, 패러디자막: '../../밖.srt' }, { '게시/패러디권리.json': goodMeta() }, '자막 .. 탈출');
  await 탈출({ 패러디: true, 패러디자막: path.join(TMP, '밖.srt') }, { '게시/패러디권리.json': goodMeta() }, '자막 절대 경로');
  await 탈출({ 패러디: true, 패러디추가차단: '../../밖차단.json' }, { '게시/패러디권리.json': goodMeta() }, '추가 차단 .. 탈출');
  assert.deepEqual(codes(await P(편('p', { 패러디권리: '권리/없음.json' }))), inval, '지정 경로 없음');
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta(), '게시/빈.srt': '' }))), inval, '0바이트 자막');
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta(), '게시/빈.srt': '1\n00:00:00,000 --> 00:00:01,000\n\u200B\n' }))), inval, '보이지 않는 글자만');
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta(), '게시/깨짐.vtt': Buffer.from([0xff, 0xfe, 0x41]) }))), inval, '홀수 UTF-16');
  assert.deepEqual(codes(await P(편('p', { 패러디: true, 패러디추가차단: '...' }, { '게시/패러디권리.json': goodMeta() }))), inval, '추가 차단 경로 없음');
  const bad = path.join(TMP, '거둔말-깨짐.json');
  fs.writeFileSync(bad, '{"말": null}');
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta() }), { geodunPath: bad })), inval, '거둔말 꼴 틀림');
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta() }), { geodunPath: path.join(TMP, '없는거둔말.json') })), inval, '거둔말 없음');
});

test('㉚ --패러디권리건너뛰기 · SYNK_패러디권리=끔 · 건너뜀목록', async () => {
  const b = 편('p', { 패러디: true });
  assert.equal((await 권리.패러디권리안전(b, { now: NOW })).length, 1);
  assert.deepEqual(await 권리.패러디권리안전(b, { skipParodyRights: true }), []);
  assert.ok(검사.건너뜀목록({ skipParodyRights: true }).includes('패러디 권리'));
  assert.ok(!검사.건너뜀목록({}).includes('패러디 권리'));
  const old = process.env.SYNK_패러디권리;
  process.env.SYNK_패러디권리 = '끔';
  try {
    assert.equal(권리.패러디권리끔({}), true);
    assert.deepEqual(await 권리.패러디권리안전(b, {}), []);
    assert.ok(검사.건너뜀목록({}).includes('패러디 권리'));
  } finally {
    if (old === undefined) delete process.env.SYNK_패러디권리; else process.env.SYNK_패러디권리 = old;
  }
});

test('㉚ 관문이 던지면 패러디권리안전이 개인 경로를 가리고 고칠 것 parody-rights-failed', async () => {
  const b = 편('p', { 패러디: true });
  const boom = async () => { throw new Error('C:\\Users\\someone\\secret\\x.json 읽다 멈춤\n둘째 줄'); };
  const r = await 권리.패러디권리안전(b, {}, boom);
  assert.deepEqual(codes(r), [`${FIX}:parody-rights-failed`]);
  assert.match(r[0].message, /<개인경로>/);
  assert.doesNotMatch(r[0].message, /someone|둘째 줄/);
  const r2 = await 권리.패러디권리안전(b, {}, async () => { throw new Error('/home/someone/x'); });
  assert.doesNotMatch(r2[0].message, /someone/);
});

// ── 3. ㉛ 인물 권리 원장 ─────────────────────────────────────────

test('㉛ 활성 조건: 출연 칸 · 인물권리 객체 · 브랜드 PULSE · PULSE_/ORIG5_ 폴더', () => {
  assert.equal(권리.인물편인가(편('LAB_x', { 출연모델: 'F12' })), true);
  assert.equal(권리.인물편인가(편('LAB_x', { 출연멤버: ['카린'] })), true);
  assert.equal(권리.인물편인가(편('LAB_x', { 인물권리: { 출연: 'M03' } })), true);
  assert.equal(권리.인물편인가(편('LAB_x', { 인물권리: {} })), true);
  assert.equal(권리.인물편인가(편('x', { 브랜드: 'PULSE' })), true);
  assert.equal(권리.인물편인가(편('PULSE_화보_20261210', {})), true);
  assert.equal(권리.인물편인가(편('ORIG5_몽글_20261210', {})), true);
  assert.equal(권리.인물편인가(편('LAB_x', { 출연멤버: [], 출연모델: null })), false);
  // 칸 전체가 빈 글 · 공백이면 안 적은 것이다
  assert.equal(권리.인물편인가(편('LAB_x', { 출연모델: '  ', 출연멤버: '' })), false);
  // 꼴이 틀린 값은 조용히 버리지 않고 관문을 켠다
  for (const prep of [{ 출연모델: ',,' }, { 출연모델: 7 }, { 출연멤버: [{ id: 'F09' }] }, { 인물권리: 'OPALIN' }, { 인물권리: ['F09'] }, { 인물권리: 3 }]) {
    assert.equal(권리.인물편인가(편('LAB_x', prep)), true, JSON.stringify(prep));
  }
});

test('㉛ 현역 RIVET · F12 · 카린 · M03 정상 판정(비실존 현역은 미실측 유사도 · 목소리 이용권 확인할 것, 기반 모델은 대조 완료, M03은 0건)', async () => {
  const rivet = await A(편('PULSE_리벳_20261210', { 출연멤버: 'RIVET' }));
  assert.ok(rivet.length === 4 && rivet.every((f) => f.level === LOOK && f.code === 'artist-rights-pending'), codes(rivet));
  for (const f of rivet) {
    assert.match(f.message, /PENDING_SIMILARITY_AUDIT/);
    // 2026-12-10 대조: 합성 실사의 목소리 이용권은 편별 음성 엔진 검증 관문 전까지 pending_verification이다
    assert.match(f.message, /PENDING_VOICE_LICENSE/);
    assert.doesNotMatch(f.message, /PENDING_BASE_MODEL_LICENSE/);
  }
  assert.deepEqual(new Set(rivet.map((f) => f.message.split(' ')[0])), new Set(['F12', 'F13', 'F14', 'F08']));
  for (const token of ['F15', '보니', 'BONNIE', 'BONI', 'boni', 'SOYI', 'soyi']) {
    const solo = await A(편('PULSE_퇴역', { 출연멤버: token }));
    assert.ok(solo.some(f => f.code === 'artist-rights-retired'), token);
  }
  for (const [token,id] of [['REA','F13'],['TAEHYUK','M11']]) {
    const result = await A(편('PULSE_로마자', { 출연멤버: token }));
    assert.ok(result.some(f => f.code === 'artist-rights-pending' && f.message.startsWith(id)), token);
  }
  // 한글 그룹 이름(리벳)도 같다
  assert.equal((await A(편('LAB_x', { 출연멤버: '리벳' }))).length, 4);
  for (const t of ['F12', 'f12', '카린', 'KARIN', 'karin']) {
    const r = await A(편('LAB_x', { 출연모델: t }));
    assert.deepEqual(codes(r), [`${LOOK}:artist-rights-pending`], t);
    assert.match(r[0].message, /^F12 카린: .*PENDING_SIMILARITY_AUDIT/);
  }
  // 같은 인물을 id · 이름으로 두 번 적어도 한 줄
  assert.equal((await A(편('LAB_x', { 출연모델: ['F12', '카린'], 인물권리: { 출연: 'karin' } }))).length, 1);
  assert.deepEqual(await A(편('PULSE_유호_20261210', { 출연모델: 'M03' })), []);
  assert.deepEqual(await A(편('PULSE_유호_20261210', { 출연모델: '유호' })), []);
});

test('㉛ 목소리 이용권 미대조(pending_verification) 원장이면 PENDING_VOICE_LICENSE를 확인할 것으로 띄우고, verified면 띄우지 않는다(임시 원장)', async () => {
  const ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930', 'ip-rights-ledger.json'), 'utf8'));
  const l = structuredClone(ledger);
  for (const e of l.entries) {
    if (['F12', 'F13'].includes(e.id)) assert.equal(e.voiceRights.licenseStatus, 'pending_verification', e.id);
    if (['F14', 'F08'].includes(e.id)) Object.assign(e.voiceRights, { licenseStatus: 'verified', licenseRef: '시험용 유료 플랜 약관, 2026-12-10 대조' });
  }
  const f = path.join(TMP, '목소리미대조원장.json');
  fs.writeFileSync(f, JSON.stringify(l));
  const rivet = await A(편('PULSE_리벳_20261210', { 출연멤버: 'RIVET' }), { ledgerPath: f });
  assert.ok(rivet.length === 4 && rivet.every((x) => x.level === LOOK && x.code === 'artist-rights-pending'), codes(rivet));
  const byId = Object.fromEntries(rivet.map((x) => [x.message.split(' ')[0], x.message]));
  for (const id of ['F12', 'F13']) assert.match(byId[id], /PENDING_VOICE_LICENSE/, id);
  for (const id of ['F14', 'F08']) assert.doesNotMatch(byId[id], /PENDING_VOICE_LICENSE/, id);
  // 엄격 모드에서는 고칠 것으로 막는다
  const strict = await A(편('PULSE_x', { 출연모델: 'F12' }), { ledgerPath: f, strictArtistRights: true });
  assert.ok(strict.some((x) => x.level === FIX && /PENDING_VOICE_LICENSE/.test(x.message)), codes(strict));
});

test('㉛ 퇴역 모델(F09 세린 · OPALIN 그룹)은 고칠 것 artist-rights-retired', async () => {
  for (const t of ['F09', '세린']) {
    const r = await A(편('PULSE_x', { 출연모델: t }));
    assert.deepEqual(codes(r), [`${FIX}:artist-rights-retired`], t);
    assert.match(r[0].message, /F09 세린/);
  }
  const g = await A(편('LAB_오팔린실사_20261210', { 출연멤버: 'OPALIN' }));
  assert.equal(g.length, 3);
  assert.ok(g.every((f) => f.level === FIX && f.code === 'artist-rights-retired'));
  assert.equal((await A(편('LAB_x', { 출연멤버: '오팔린' }))).length, 3);
});

test('㉛ 원장에 없는 출연은 고칠 것 artist-rights-unknown', async () => {
  const r = await A(편('PULSE_x', { 출연모델: ['F99', '카린'] }));
  assert.deepEqual(codes(r).sort(), [`${FIX}:artist-rights-unknown`, `${LOOK}:artist-rights-pending`].sort());
  assert.match(r.find((f) => f.code === 'artist-rights-unknown').message, /F99/);
  // 쉼표 · 가운뎃점으로 나눈 글도 토큰별로 본다
  const r2 = await A(편('PULSE_x', { 출연모델: '카린, 없는사람 · M03' }));
  assert.equal(r2.filter((f) => f.code === 'artist-rights-unknown').length, 1);
});

test('㉛ 엄격 모드(인물권리.엄격 · strictArtistRights)는 미실측을 고칠 것으로 막고, 다른 항목의 미실측은 원장 오류로 세지 않는다', async () => {
  const r = await A(편('PULSE_x', { 출연모델: 'F12', 인물권리: { 엄격: true } }));
  assert.deepEqual(codes(r), [`${FIX}:artist-rights-pending`]);
  assert.match(r[0].message, /엄격/);
  const r2 = await A(편('PULSE_x', { 출연모델: 'F12' }), { strictArtistRights: true });
  assert.deepEqual(codes(r2), [`${FIX}:artist-rights-pending`]);
  assert.deepEqual(await A(편('PULSE_x', { 출연모델: 'M03', 인물권리: { 엄격: true } })), []);
});

test('㉛ 상용 불가 · 유사도 blocked · 원장 오류 · 원장 못 읽음은 고칠 것', async () => {
  const CAST = path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930');
  const ledger = JSON.parse(fs.readFileSync(path.join(CAST, 'ip-rights-ledger.json'), 'utf8'));
  const write = (name, obj) => { const f = path.join(TMP, name); fs.writeFileSync(f, JSON.stringify(obj)); return f; };
  const blocked = structuredClone(ledger);
  const k = blocked.entries.find((e) => e.id === 'F12');
  k.faceSimilarityAudit = { status: 'blocked', maxRealPersonScore: 0.8, threshold: 0.35, checkedAt: '2026-12-01', method: '시험' };
  k.voiceRights.commercialAllowed = false;
  const r = await A(편('PULSE_x', { 출연모델: 'F12' }), { ledgerPath: write('blocked.json', blocked) });
  assert.ok(r.some((f) => f.level === FIX && f.code === 'artist-rights-blocked' && /얼굴 유사도 차단/.test(f.message) && /목소리 상용 불가/.test(f.message)), codes(r));
  assert.ok(r.some((f) => f.level === FIX && f.code === 'artist-rights-ledger-error'), '원장 검증 오류도 함께');
  const miss = await A(편('PULSE_x', { 출연모델: 'F12' }), { ledgerPath: path.join(TMP, '없는원장.json') });
  assert.deepEqual(codes(miss), [`${FIX}:artist-rights-ledger-error`]);
  const broken = path.join(TMP, '깨진원장.json');
  fs.writeFileSync(broken, '{ x');
  assert.deepEqual(codes(await A(편('PULSE_x', { 출연모델: 'F12' }), { ledgerPath: broken })), [`${FIX}:artist-rights-ledger-error`]);
  const unsynced = structuredClone(ledger);
  unsynced.entries = unsynced.entries.filter((e) => e.id !== 'F13');
  const r3 = await A(편('PULSE_x', { 출연모델: 'M03' }), { ledgerPath: write('unsynced.json', unsynced) });
  assert.ok(r3.length >= 1 && r3.every((f) => f.level === FIX && f.code === 'artist-rights-ledger-error'), codes(r3));
});

test('㉛ PULSE_ 편에 출연 목록이 없으면 확인할 것 artist-rights-cast-missing 한 줄', async () => {
  const r = await A(편('PULSE_화보_20261210', { 브랜드: 'PULSE' }));
  assert.deepEqual(codes(r), [`${LOOK}:artist-rights-cast-missing`]);
  assert.match(r[0].message, /출연모델이 준비\.json에 적혀 있지 않다/);
  assert.deepEqual(codes(await A(편('ORIG5_몽글_20261210', {}))), [`${LOOK}:artist-rights-cast-missing`]);
});

test('㉛ --인물권리건너뛰기 · SYNK_인물권리=끔 · 건너뜀목록', async () => {
  const b = 편('PULSE_x', { 출연모델: 'F09' });
  assert.equal((await 권리.인물권리안전(b, { now: NOW })).length, 1);
  assert.deepEqual(await 권리.인물권리안전(b, { skipArtistRights: true }), []);
  assert.ok(검사.건너뜀목록({ skipArtistRights: true }).includes('인물 권리'));
  assert.ok(!검사.건너뜀목록({}).includes('인물 권리'));
  const old = process.env.SYNK_인물권리;
  process.env.SYNK_인물권리 = '끔';
  try {
    assert.equal(권리.인물권리끔({}), true);
    assert.deepEqual(await 권리.인물권리안전(b, {}), []);
    assert.ok(검사.건너뜀목록({}).includes('인물 권리'));
  } finally {
    if (old === undefined) delete process.env.SYNK_인물권리; else process.env.SYNK_인물권리 = old;
  }
});

test('㉛ 관문이 던지면 인물권리안전이 개인 경로를 가리고 고칠 것 artist-rights-failed', async () => {
  const b = 편('PULSE_x', { 출연모델: 'F12' });
  const r = await 권리.인물권리안전(b, {}, () => { throw new Error('D:/Users/someone/ledger.json 멈춤'); });
  assert.deepEqual(codes(r), [`${FIX}:artist-rights-failed`]);
  assert.match(r[0].message, /<개인경로>/);
  assert.doesNotMatch(r[0].message, /someone/);
});

// ── 4. 올리기전검사.run() 통합 ───────────────────────────────────

test('올리기전검사.run()이 ㉚ · ㉛ 위반을 record.고칠것에 반영하고, 끄면 건너뜀에 남긴다', async () => {
  const runOpts = { noSave: true, skipLinks: true, skipOcr: true, skipAudioAudit: true, skipSoundRhythm: true, skipVisualDiversity: true, skipResourcePdf: true, skipMusicAuto: true };
  const b = 격리편('PULSE_패러디_20261210', { 브랜드: 'PULSE', 슬롯: '2026-12-14', 원본없음: '시험 편', 출연모델: ['F09', 'F99'], 판: [] },
    { '게시/패러디권리.json': goodMeta({ title: '오징어 게임 패러디' }) });
  assert.equal(묶음.repoOf(b.dir), RUN_REPO);
  const { record, findings } = await 검사.run(b.dir, runOpts);
  const 고칠것 = record.고칠것.join('\n');
  assert.match(고칠것, /패러디 권리/);
  assert.match(고칠것, /인물 권리 원장/);
  for (const c of ['parody-rights-2', 'artist-rights-retired', 'artist-rights-unknown']) {
    assert.ok(findings.some((f) => f.level === FIX && f.code === c), `${c}: ${codes(findings.filter((f) => /rights/.test(f.code)))}`);
  }
  assert.equal(record.결과, FIX);
  const off = await 검사.run(b.dir, { ...runOpts, skipParodyRights: true, skipArtistRights: true });
  assert.ok(!off.findings.some((f) => /^(parody|artist)-rights/.test(f.code)));
  assert.deepEqual(off.record.건너뜀.filter((x) => /권리/.test(x)), ['패러디 권리', '인물 권리']);
  // 일반 편은 권리 항목이 하나도 없다
  const plain = 격리편('LAB_일반_20261210', { 브랜드: 'LAB', 슬롯: '2026-12-14', 원본없음: '시험 편', 판: [] });
  const p = await 검사.run(plain.dir, runOpts);
  assert.ok(!p.findings.some((f) => /^(parody|artist)-rights/.test(f.code)));
});

test('parseArgs가 두 끄기 플래그를 읽는다', () => {
  assert.equal(typeof 검사.parodyRightsFindings, 'function');
  assert.equal(typeof 검사.artistRightsFindings, 'function');
  assert.equal(typeof 검사.패러디권리안전, 'function');
  assert.equal(typeof 검사.인물권리안전, 'function');
  assert.equal(typeof 검사.패러디권리끔, 'function');
  assert.equal(typeof 검사.인물권리끔, 'function');
  const on = 검사.parseArgs(['편', '--패러디권리건너뛰기', '--인물권리건너뛰기']);
  assert.deepEqual(on.dirs, ['편']);
  assert.equal(on.opts.skipParodyRights, true);
  assert.equal(on.opts.skipArtistRights, true);
  assert.equal(on.opts.skipOcr, false);
  const one = 검사.parseArgs(['--인물권리건너뛰기', '편']).opts;
  assert.deepEqual([one.skipParodyRights, one.skipArtistRights], [false, true]);
  const off = 검사.parseArgs(['편']).opts;
  assert.deepEqual([off.skipParodyRights, off.skipArtistRights], [false, false]);
});

// ── 5. 교차 검수 r2(GA1~GA13 · A1~A6) 회귀 ───────────────────────

const invalP = [`${FIX}:parody-rights-invalid`];
const 판편 = (원고, prep = {}, where) => 편('p', { 패러디: true, 판: [{ 계정: 'lab-instagram', 원고: '게시/릴스/원고.json' }], ...prep },
  { '게시/패러디권리.json': goodMeta(), '게시/릴스/원고.json': 원고 }, where);
/** 링크를 만든다. 권한이 없는 컴퓨터(EPERM)면 시험을 건너뛰고 false. */
function 링크(t, target, at, type) {
  try { fs.symlinkSync(target, at, type); return true; } catch (e) {
    if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(e.code)) throw e;
    t.skip(`이 컴퓨터에는 링크를 만들 권한이 없다(${e.code})`);
    return false;
  }
}

test('r2 GA1: 메타가 깨끗해도 판별 게시글(제목 · 본문 · 첫 댓글 · 고정 댓글)의 작품명 · 도구명을 막는다', async () => {
  const ok = { title: '편의점 신메뉴', caption: '도시락을 먹어 봤어요', firstComment: '뭐가 맛있었나요?', pinnedComment: '메뉴는 본문에 있어요' };
  assert.deepEqual(await P(판편(ok)), []);
  for (const key of Object.keys(ok)) {
    for (const [글, code] of [['오징어 게임 패러디', 'parody-rights-2'], ['Seedance로 만들었어요', 'parody-rights-3'], ['도시\u0000락', 'parody-rights-2'], ['오.징.어 게\u200B임', 'parody-rights-2']]) {
      const r = await P(판편({ ...ok, [key]: 글 }));
      assert.ok(r.length && r.every((f) => f.level === FIX && f.code === code), `${key} ${code}: ${codes(r)}`);
      assert.ok(r.every((f) => f.message.includes(`판(lab-instagram):${key}:`)), r[0].message);
    }
  }
  // 추가 차단어도 게시글에 건다
  assert.ok((await P(판편(ok, { 패러디추가차단: ['신메뉴'] }))).some((f) => f.message.includes('판(lab-instagram):title')));
  // run()이 넘기는 plates를 그대로 쓴다
  const b = 편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta() });
  const r = await P(b, { plates: [{ index: 0, account: null, texts: { title: 'BTS 커버' } }, { index: 1, texts: {} }] });
  assert.deepEqual(codes(r), [`${FIX}:parody-rights-2`]);
  assert.match(r[0].message, /판\(판 1\):title/);
  // 판을 못 읽거나 글이 문자열이 아니면 통과시키지 않는다
  assert.deepEqual(codes(await P(b, { plates: [{ index: 0, texts: { title: { a: 1 } } }] })), invalP);
  assert.deepEqual(codes(await P(판편('{ 깨짐'))), invalP);
  assert.deepEqual(codes(await P(편('p', { 패러디: true, 판: '글' }, { '게시/패러디권리.json': goodMeta() }))), invalP);
  // 패러디 편이 아니면 게시글도 보지 않는다
  assert.deepEqual(await P(편('LAB_x', {}), { plates: [{ index: 0, texts: { title: '오징어 게임' } }] }), []);
});

test('r2 GA1: run()이 판별 게시글을 패러디 관문에 넘긴다', async () => {
  const { findings } = await 검사.run(판편({ title: '오징어 게임 패러디', caption: '본문' }, { 브랜드: 'LAB', 슬롯: '2026-12-14' }, 격리).dir, RUN);
  assert.ok(findings.some((f) => f.code === 'parody-rights-2' && f.message.includes('판(lab-instagram):title')));
});

test('r2 GA2 · A2: 기본 메타 · 게시 폴더가 편 밖이나 깨진 자리를 가리키는 링크면 막는다', async (t) => {
  const out = path.join(TMP, '바깥게시');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, '패러디권리.json'), JSON.stringify(goodMeta()));
  // 게시 폴더째 링크(Windows는 권한이 필요 없는 junction)
  const b = 편('p', { 패러디: true });
  fs.rmSync(path.join(b.dir, '게시'), { recursive: true });
  if (!링크(t, out, path.join(b.dir, '게시'), 'junction')) return;
  for (const prep of [{ 패러디: true }, { 패러디권리: true }, {}]) {
    const r = await P({ ...b, prep });
    assert.deepEqual(codes(r), invalP, JSON.stringify(prep));
    assert.match(r[0].message, /링크로 편 폴더 밖/);
  }
  // 메타는 인라인이라도 자막을 찾는 게시 폴더가 밖이면 막는다
  const inline = await P({ ...b, prep: { 패러디권리: goodMeta() } });
  assert.deepEqual(codes(inline), invalP);
  assert.match(inline[0].message, /게시 폴더/);
  // 메타 파일 링크
  const f = 편('p', { 패러디: true });
  if (!링크(t, path.join(out, '패러디권리.json'), path.join(f.dir, '게시', '패러디권리.json'), 'file')) return;
  assert.match((await P(f))[0].message, /링크로 편 폴더 밖/);
  // 깨진 메타 링크는 「패러디 편 아님」으로 새지 않는다
  const g = 편('p', {});
  fs.symlinkSync(path.join(g.dir, '없음.json'), path.join(g.dir, '게시', '패러디권리.json'), 'file');
  assert.deepEqual(codes(await P(g)), invalP);
});

test('r2 GA3 · A2: 게시 폴더의 자막 링크 — 편 안은 검사하고, 편 밖 · 깨진 링크 · 읽기 오류는 막는다', async (t) => {
  const 새편 = (files = {}) => 편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta(), ...files });
  const a = 새편({ '자료/본편.srt': SRT('오징어 게임 한 판') });
  if (!링크(t, path.join(a.dir, '자료', '본편.srt'), path.join(a.dir, '게시', '자막.srt'), 'file')) return;
  assert.ok((await P(a)).some((f) => f.code === 'parody-rights-2'), '편 안 링크는 내용까지 본다');
  fs.writeFileSync(path.join(a.dir, '자료', '본편.srt'), SRT('도시락이에요'));
  assert.deepEqual(await P(a), []);
  const out = path.join(TMP, '링크밖.srt');
  fs.writeFileSync(out, SRT('도시락이에요'));
  const b = 새편();
  fs.symlinkSync(out, path.join(b.dir, '게시', '자막.srt'), 'file');
  const rb = await P(b);
  assert.deepEqual(codes(rb), invalP);
  assert.match(rb[0].message, /링크로 편 폴더 밖/);
  const c = 새편();
  fs.symlinkSync(path.join(c.dir, '없음.srt'), path.join(c.dir, '게시', '자막.vtt'), 'file');
  assert.deepEqual(codes(await P(c)), invalP);
  // 게시 폴더를 읽지 못하면(권한 오류) 자막 없음으로 넘기지 않는다
  const d = 새편();
  const real = fs.readdirSync;
  fs.readdirSync = () => { throw Object.assign(new Error('막힘'), { code: 'EACCES' }); };
  let rd;
  try { rd = await P(d); } finally { fs.readdirSync = real; }
  assert.deepEqual(codes(rd), invalP);
  assert.match(rd[0].message, /EACCES/);
});

test('r2 GA4 · A1: 출연 칸의 비문자열 · 배열 속 빈 글 · 객체 아닌 인물권리는 고칠 것 artist-rights-invalid-cast', async () => {
  const bad = `${FIX}:artist-rights-invalid-cast`;
  for (const prep of [
    { 출연모델: ['M03', { id: 'F09' }] }, { 출연모델: [{ id: 'F09' }] }, { 출연모델: 9 }, { 출연모델: false }, { 출연모델: ' , ' },
    { 출연멤버: ['M03', null] }, { 출연멤버: ['M03', '  '] }, { 출연멤버: { id: 'F09' } }, { 인물권리: { 출연: [3] } },
    { 인물권리: 'OPALIN' }, { 인물권리: ['F09'] }, { 인물권리: 1 },
  ]) {
    const r = await A(편('LAB_x', prep));
    assert.deepEqual(codes(r), [bad], JSON.stringify(prep));
  }
  // 멀쩡한 토큰은 그대로 판정한다
  const r = await A(편('LAB_x', { 출연모델: ['F09', 3] }));
  assert.deepEqual(codes(r).sort(), [bad, `${FIX}:artist-rights-retired`].sort());
});

test('r2 GA4 · A1: 엄격 모드에서 출연 목록이 비면 고칠 것, 일반 모드는 확인할 것', async () => {
  assert.deepEqual(codes(await A(편('PULSE_x', { 인물권리: { 엄격: true } }))), [`${FIX}:artist-rights-cast-missing`]);
  assert.deepEqual(codes(await A(편('PULSE_x', { 출연모델: [] }), { strictArtistRights: true })), [`${FIX}:artist-rights-cast-missing`]);
  assert.deepEqual(codes(await A(편('PULSE_x', { 출연모델: [] }))), [`${LOOK}:artist-rights-cast-missing`]);
});

test('r2 GA5: 고객사 마스코트 편은 통과, SYNK 엔터 편 혼입은 고칠 것, 원장 인물이 섞이면 그 인물은 본다', async () => {
  const boundary = `${FIX}:artist-rights-ownership-boundary`;
  for (const prep of [{ 고객자산: true }, { 고객자산: true, 출연모델: '빵집곰' }, { 인물권리: { 소유: 'CLIENT_ASSET' } }, { 인물권리: { 소유: 'CLIENT_ASSET', 출연: ['빵집곰'] } }]) {
    const r = await A(편('가게숏폼_빵집_20261210', prep));
    // 「인물권리」를 적고 출연을 비우면 고객사 편도 적다 만 것이다(r4)
    const 빈권리 = prep.인물권리 && !prep.인물권리.출연;
    assert.deepEqual(codes(r), 빈권리 ? [`${FIX}:artist-rights-cast-missing`] : [], JSON.stringify(prep));
    if (빈권리) assert.match(r[0].message, /고객 마스코트/);
    for (const [name, brand] of [['PULSE_x', {}], ['ORIG5_x', {}], ['일반_x', { 브랜드: 'PULSE' }]]) {
      assert.ok(codes(await A(편(name, { ...brand, ...prep }))).includes(boundary), `${name} ${JSON.stringify(prep)}`);
    }
  }
  // 적지 않으면 미등록으로 막고, true/false가 아닌 값은 꼴 오류까지 함께 낸다
  assert.deepEqual(codes(await A(편('가게숏폼_x', { 고객자산: undefined, 출연모델: '빵집곰' }))), [`${FIX}:artist-rights-unknown`]);
  for (const 고객자산 of ['true', 1]) assert.deepEqual(codes(await A(편('가게숏폼_x', { 고객자산, 출연모델: '빵집곰' }))).sort(), [`${FIX}:artist-rights-invalid-cast`, `${FIX}:artist-rights-unknown`]);
  assert.deepEqual(codes(await A(편('가게숏폼_x', { 고객자산: true, 출연모델: ['빵집곰', 'F09'] }))), [`${FIX}:artist-rights-retired`]);
});

test('r2 GA7: 공백 · 따옴표가 든 개인 경로도 오류 글에 남지 않는다', async () => {
  const 숨길것 = /Test|User|고객A|Brien|홍길동|[A-Za-z]:[\\/]/;
  for (const p of ['C:\\Users\\Test User\\고객A\\메타.json', 'C:/Users/Test User/고객A/메타.json', '/home/Test User/고객A/메타.json', '\\\\Test\\User\\고객A\\메타.json', '../../고객A/메타.json']) {
    for (const prep of [{ 패러디권리: p }, { 패러디권리: goodMeta(), 패러디자막: p }, { 패러디권리: goodMeta(), 패러디추가차단: p }]) {
      const r = await P(편('p', prep));
      assert.deepEqual(codes(r), invalP, p);
      assert.doesNotMatch(r[0].message, 숨길것);
      assert.doesNotMatch(r[0].message, /메타\.json/, '거부한 경로는 파일 이름도 남기지 않는다');
    }
  }
  // 마지막 칸이 사용자 이름인 폴더 경로
  assert.doesNotMatch((await P(편('p', { 패러디권리: 'C:\\Users\\홍길동' })))[0].message, 숨길것);
  for (const m of ["ENOENT: open 'C:\\Users\\Test User\\고객A\\메타.json'", "open 'D:\\작업\\고객A\\메타.json'", "open 'C:\\Users\\O'Brien\\고객A\\x.json'", 'open /Users/Test User/고객A/x.json', 'open /mnt/c/Users/Test User/고객A/x.json']) {
    const s = 권리.관문오류요약(new Error(m));
    assert.doesNotMatch(s, 숨길것, s);
    assert.match(s, /open '?.*<개인경로>/);
  }
  assert.equal(권리.관문오류요약(new Error('https://fal.ai/terms 대조 실패')), 'https://fal.ai/terms 대조 실패', '웹 주소는 드라이브 경로가 아니다');
});

// ── 실원장 · 유사도 감사 근거 공개 안전 검사 도구(r2 GA6 · GA8 · A3 · Wave 4E r2 GA1~GA8) ──
// 공개 저장소이므로 금지 이름 목록을 평문으로 두지 않는다. 구조 규칙(경로 · 이메일 · 결제액)과
// 영문 토큰 허용 사전만으로 본다.
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
// GA8: 일반 문자열 · 키 안의 절대 경로(드라이브 · UNC · 유닉스 루트 아래 개인 · 시스템 폴더)
const ABS_PATH_RE = /(?<![A-Za-z])[A-Za-z]:[\\/]|(?:^|[^A-Za-z0-9_.-])(?:\/(?:Users|home|mnt|var|tmp|etc|Volumes|opt|private|root)\/|\\\\[A-Za-z0-9_.-]+\\)/;
// GA1 · GA7: 이메일 주소 · 통화 결제액은 어떤 칸에도 두지 않는다
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const MONEY_RE = /\$\d+(?:\.\d+)?|₩\s?[\d,]+/;
// Fable 조건 1: 엔진 계정 칸은 열린 정규식이 아니라 닫힌 집합만 받는다(한글 가상 인명 · 계정명을 끼워 넣지 못한다).
const ALLOWED_ACCOUNTS = new Set([
  '내부 유료 구독 계정(비공개 운영 장부 대조)',
  '내부 선불 API 계정(비공개 운영 장부 대조)',
  '내부 유료 API 구독 계정(비공개 운영 장부 대조)',
  '내부 구독 계정(비공개 운영 장부 대조)',
]);
const ANON_ID_RE = /^ref-(?:kpop-face|zeroth-spk|zeroth-utt|aux-voice-spk|aux-voice-utt|char-row)-[0-9a-f]{8}$/;

// Fable 조건 1 · 4: 활동 18종 원장 감사 note의 닫힌 정형 틀. 자유 서술(가상 인명 · 계정 · 낯선 낱말)이 끼어들 자리가 없다.
const AUDIT_EVIDENCE = '(근거: docs/마케팅/PULSE_AI모델_캐스팅_20260930/similarity-audit-20261210.json)';
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EV_RE = reEsc(AUDIT_EVIDENCE);
const SCORE = '(0\\.\\d{1,4})';
const SRC = '(centroid|utterance)';
const FACE_NOTE_RE = new RegExp(`^2026-12-10 YuNet\\(MIT\\)\\+AuraFace\\(Apache-2\\.0\\) 실측 ${SCORE}\\(익명 (ref-kpop-face-[0-9a-f]{8})\\) · (상한 0\\.35 이하 · 정책 승인 전 pending 유지|교차 기저선 0\\.365 · 상한 0\\.35 초과 pending 유지) ${EV_RE}$`, 'u');
const CHAR_NOTE_RE = new RegExp(`^2026-12-10 YuNet\\(MIT\\) 사람얼굴 0건\\(최대 ${SCORE}\\) · DINOv2\\(Apache-2\\.0\\) 1차 참고 ${SCORE}\\(익명 (ref-char-row-[0-9a-f]{8}) · 공개 이미지 833행 비상업 참고군\\) · pending 유지 ${EV_RE}$`, 'u');
const VOICE_ANON = '(ref-(?:zeroth-spk|zeroth-utt|aux-voice-spk|aux-voice-utt)-[0-9a-f]{8})';
const FIXED_VOICE_NOTE_RE = new RegExp(`^2026-12-10 WeSpeaker\\(CC-BY-4\\.0\\) 보수적 최고점 ${SCORE}\\(${SRC} · 익명 ${VOICE_ANON} · 대표 ${SCORE} · 개별 ${SCORE}\\) · (상한 0\\.35 이하 · CC-BY-4\\.0 승인 전 pending 유지|동일 화자 최소 0\\.5898 미만 · 상한 0\\.35 초과 pending 유지) ${EV_RE}$`, 'u');
const PER_SCENE_VOICE_NOTE_RE = new RegExp(`^장면별 연기 보이스 출시 편별 --음성자산 대조 대상 · 2026-12-10 WeSpeaker\\(CC-BY-4\\.0\\) 참고 실측 elevenlabs_casting ${SCORE}\\(${SRC} · 익명 ${VOICE_ANON}\\) · legacy_voice1 ${SCORE}\\(${SRC} · 익명 ${VOICE_ANON}\\) · pending 유지 ${EV_RE}$`, 'u');

/** 감사 행에서 정형 note를 그대로 만든다(원장 note와 글자 단위로 같아야 한다). */
const expectedFaceNote = (r) => (r.passesCodeThreshold035 === true
  ? `2026-12-10 YuNet(MIT)+AuraFace(Apache-2.0) 실측 ${r.maxRealPersonScore}(익명 ${r.topMatchAnonId}) · 상한 0.35 이하 · 정책 승인 전 pending 유지 ${AUDIT_EVIDENCE}`
  : `2026-12-10 YuNet(MIT)+AuraFace(Apache-2.0) 실측 ${r.maxRealPersonScore}(익명 ${r.topMatchAnonId}) · 교차 기저선 0.365 · 상한 0.35 초과 pending 유지 ${AUDIT_EVIDENCE}`);
const expectedCharNote = (r) => `2026-12-10 YuNet(MIT) 사람얼굴 0건(최대 ${r.maxDetectorScore}) · DINOv2(Apache-2.0) 1차 참고 ${r.dinov2MaxScore}(익명 ${r.topMatchAnonRowRef} · 공개 이미지 833행 비상업 참고군) · pending 유지 ${AUDIT_EVIDENCE}`;
const expectedFixedVoiceNote = (r) => {
  const head = `2026-12-10 WeSpeaker(CC-BY-4.0) 보수적 최고점 ${r.conservativeMaxScore}(${r.conservativeMaxSource} · 익명 ${r.conservativeMaxAnonId} · 대표 ${r.overallMaxCentroidScore} · 개별 ${r.overallMaxUtteranceScore})`;
  return r.passes035Conservative === true
    ? `${head} · 상한 0.35 이하 · CC-BY-4.0 승인 전 pending 유지 ${AUDIT_EVIDENCE}`
    : `${head} · 동일 화자 최소 0.5898 미만 · 상한 0.35 초과 pending 유지 ${AUDIT_EVIDENCE}`;
};
const expectedPerSceneVoiceNote = (el, lg) => `장면별 연기 보이스 출시 편별 --음성자산 대조 대상 · 2026-12-10 WeSpeaker(CC-BY-4.0) 참고 실측 elevenlabs_casting ${el.conservativeMaxScore}(${el.conservativeMaxSource} · 익명 ${el.conservativeMaxAnonId}) · legacy_voice1 ${lg.conservativeMaxScore}(${lg.conservativeMaxSource} · 익명 ${lg.conservativeMaxAnonId}) · pending 유지 ${AUDIT_EVIDENCE}`;

/** Fable 조건 2: NFKC 정규형이고 한글(가-힣) · ASCII 인쇄 문자 · 가운뎃점만 쓴다(전각 영문 · 악센트 · 키릴 닮은꼴 · 제어문자 거부). */
function assertAllowedCharset(s, where) {
  assert.equal(typeof s, 'string', `${where}: 문자열`);
  assert.equal(s, s.normalize('NFKC'), `${where}: NFKC 정규형 아님`);
  assert.match(s, /^[ -~가-힣·]+$/u, `${where}: 한글 · ASCII · 가운뎃점 밖 문자`);
}

// Fable 조건 2: 16자리 16진 해시는 이 경로의 값 칸에서만 받는다(일반 서술 칸의 16진 조각은 허용 사전으로 걸러진다).
const HEX_HASH_PATH_RE = /(?:\.sha256_16|\.modelSha256_16\.(?:yunetDetector|auraFaceGlintr100))$/;

/** Fable 조건 2: 키와 값을 JSON 경로와 함께 모은다. 키는 { isKey: true }로 표시한다. */
function collectEntries(v, jsonPath, out) {
  if (typeof v === 'string') out.push({ path: jsonPath, value: v, isKey: false });
  else if (Array.isArray(v)) v.forEach((x, i) => collectEntries(x, `${jsonPath}[${i}]`, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.push({ path: `${jsonPath}.${k}`, value: k, isKey: true });
      collectEntries(x, `${jsonPath}.${k}`, out);
    }
  }
  return out;
}

/** GA8: 감사서의 relPath는 저장소 기준 상대경로만 받는다. */
function assertSafeRelPath(p, where) {
  assert.equal(typeof p, 'string', `${where}: relPath 문자열`);
  assert.ok(p.length > 0, `${where}: relPath 비어 있음`);
  assert.ok(!path.posix.isAbsolute(p), `${where}: posix 절대 경로`);
  assert.ok(!path.win32.isAbsolute(p), `${where}: win32 절대 경로`);
  assert.ok(!/^[A-Za-z]:|\\|(?:^|\/)\.\.(?:\/|$)|^(?:https?|file):/i.test(p), `${where}: 드라이브 · 역슬래시 · 상위 폴더 · URL`);
}

/** GA3: 객체의 키와 값을 모두 모은다. */
function collectStrings(v, out) {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.push(k);
      collectStrings(x, out);
    }
  }
  return out;
}

/** GA1 · GA3 · GA8: 모은 문자열에 제어문자 · 절대 경로 · 이메일 · 결제액이 없어야 한다. */
function assertNoLeak(strings, where) {
  for (const s of strings) {
    const at = `${where}: ${s.slice(0, 60)}`;
    assert.doesNotMatch(s, /[\u0000-\u001f]/, at);
    assert.doesNotMatch(s, ABS_PATH_RE, at);
    assert.doesNotMatch(s, EMAIL_RE, where);
    assert.doesNotMatch(s, MONEY_RE, at);
  }
}

// GA2: 현행 원장 · 감사서에 정당하게 있는 영문 토큰만 받는다(소문자). 스키마 키, 자사 모델 · 그룹 · 캐릭터 이름,
// 허용 기술 · 라이선스 · 데이터셋 낱말뿐이며 제3자 실명 · 내부 계정 · 타사 캐릭터 · 제외 모델은 넣지 않는다.
const ALLOWED_LATIN_TOKENS = new Set([
  // 스키마 키 · 열거 값
  'absence', 'account', 'active', 'ad_model', 'allowclearedinthisaudit', 'anonref', 'anonrowref', 'anonymizationrule', 'assetownership', 'assetref',
  'auditedat', 'auxanonymizedspeakers', 'auxanonymizedutterances', 'auxiliaryanonymized', 'backupref', 'basemodellicense',
  'calibration', 'calibrationnote', 'category', 'character_canon', 'character_voice', 'charactervisualscreening', 'checkedat',
  'cleared', 'clearedcounts', 'client_asset', 'commercialallowed', 'commercialallowedbyterms', 'consentproof', 'consenttype',
  'conservativemaxanonid', 'conservativemaxscore', 'conservativemaxsource', 'conservativescoringrule', 'corpus', 'coveredmodels',
  'crossmodelmaxpair', 'crossmodelmean', 'crossowncharactersmax', 'crossowncharactersmean', 'detectedcount',
  'diffspeakermaxcosine', 'diffspeakermeancosine', 'dinov2maxscore', 'durationsec', 'elevenlabs_casting', 'engine', 'engines',
  'entries', 'ephemeral', 'evidence', 'excluded_from_commercial_release', 'expiresat', 'facesimilarityaudit', 'false', 'group',
  'humanfacedetectedat055', 'id', 'imagerowcount', 'learning_mascot', 'ledgerdecisionreason', 'ledgerstatusapplied',
  'ledgerstatusdecision', 'legacy_voice1', 'licenseconservatism', 'licensed_provider_or_original', 'licenseref', 'licensestatus',
  'licensetype', 'livesubscriptioncheck', 'lorarights', 'lorarights.basemodellicense', 'lorarights.required', 'mascotcanon',
  'mascotmodule', 'materialslicenseurl', 'maxdetectorscore', 'maxrealpersonscore', 'method', 'mode', 'modellicense',
  'modelpageurl', 'modelsha256_16', 'nameen', 'nameko', 'not_applicable', 'note', 'null', 'original_character',
  'original_character_design', 'origintype', 'overallmaxcentroidscore', 'overallmaxutterancescore', 'own_voice', 'pair',
  'passes035conservative', 'passescodethreshold035', 'pending', 'pending_verification', 'per_scene_acting', 'plan_credits',
  'policysummary', 'policythreshold', 'pricingurl', 'primarycommercialsafe', 'proof', 'real_person_consented_photos',
  'real_person_self_consent', 'real_person_with_consent', 'realpersonconsent', 'referencesource', 'relpath', 'required',
  'results', 'retired', 'retiredreason', 'samecharacterdifferentpose', 'samemodelherovsfullbodymean',
  'samemodelherovsfullbodymin', 'samemodelperid', 'samespeakermeancosine', 'samespeakermincosine', 'scannedtotal',
  'schemaversion', 'scope', 'score', 'scoringrule', 'self_consented', 'sha256_16', 'solo_model', 'source', 'sourcerefs',
  'sources', 'status', 'subject', 'subjectid', 'synk_ip', 'synthetic_inhouse_only', 'synthetic_virtual', 'termsurl',
  'threshold', 'title', 'top5', 'topcentroidanonid', 'topmatchanonid', 'topmatchanonrowref', 'toputteranceanonid',
  'totaldistinctspeakers', 'totalrealutterances', 'trainingsource', 'typecast_moru_canon', 'typecast_woony_canon', 'updated',
  'variant', 'verified', 'verifiedstaticfilehashes', 'virtual_idol', 'voicerights', 'voicerights.licensestatus',
  'voicerightspendingverificationactive', 'voicerightsselfconsented', 'voicerightsverified', 'voicesimilarityaudit',
  'voiceenginelicenseverification', 'zerothccby4maxcentroidscore', 'zerothccby4maxutterancescore', 'zerothccby4speakers',
  'zerothccby4utterances', 'charactersheet', 'catalog', 'catalog.json', 'roster', 'roster-v2.json',
  'similarity-audit-20261210.json', 'kkamong_base_vs_smile', 'marine_base_vs_smile', 'mongle_base_vs_smile',
  // 자사 모델 · 그룹 · 캐릭터 · 브랜드 이름(영문 표기)
  'synk', 'pulse', 'rivet', 'noctin', 'opalin', 'swell', 'karin', 'lea', 'rui', 'bonnie', 'taehyeok', 'kyle', 'jayden', 'doha',
  'yunseul', 'noah', 'siwoo', 'serin', 'mia', 'soi', 'jaeyun', 'yuchan', 'yuho', 'mongle', 'solio', 'noya', 'yuzu', 'bito', 'moru',
  'kkamong', 'marine',
  // 허용 기술 · 엔진 · 라이선스 · 데이터셋 낱말
  'agreement', 'anonymized', 'apache-2.0', 'apache_2_0', 'api', 'attribution', 'auraface', 'auraface-v1', 'aurafaceglintr100', 'capcut', 'cc-by',
  'cc-by-4.0', 'centroid', 'check', 'cls', 'cmvn', 'commercial', 'cosine', 'creator', 'd', 'detector', 'diffusers', 'dim', 'dinov2',
  'dinov2-base', 'dreamina', 'elevenlabs', 'embedder', 'face', 'face_detection_yunet_2023mar.onnx', 'facebook', 'faces', 'fal',
  'fal.ai', 'fbank', 'get', 'gitpull', 'glintr100', 'happywan', 'human-face', 'ip', 'json', 'k', 'k-pop', 'kaldi', 'kpop_faces',
  'kresnik', 'l2-normalized', 'license', 'lite', 'lora', 'materials', 'max', 'mit', 'mp3', 'onnx-community', 'opencv', 'openslr',
  'paid', 'plan', 'pokemon-gpt4-captions', 'prime', 'real', 'screening', 'seedance', 'sha-256', 'similarity', 'slice',
  'typecast', 'user', 'utterance', 'v4', 'voice', 'vs', 'wespeaker', 'wespeaker-resnet34-lm', 'wespeaker-voxceleb-resnet34-lm',
  'yunet', 'yunetdetector', 'z-image-turbo', 'zeroth_korean', 'zimage_turbo_training_adapter', 'zoo',
]);

/**
 * GA2: 허용 구조 조각(웹 주소 · 상대경로 · 익명 ID · API 경로 · 모델 ID)을 지운 뒤 남은 영문 토큰이 모두 허용 사전에 있어야 한다.
 * Fable 조건 2: 16자리 16진 해시는 여기서 지우지 않는다(HEX_HASH_PATH_RE 칸만 따로 받는다).
 */
function assertAllowedLatinTokens(text, where, verifiedRelPaths = []) {
  let s = text;
  for (const rel of [...verifiedRelPaths].sort((a, b) => b.length - a.length)) s = s.split(rel).join(' ');
  s = s.replace(/https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:\/[^\s()"'`<>,]*)?/g, ' ');
  s = s.replace(/(?:docs|typecast-cache|tools|experiences)\/[^\s()"'`<>,;]+/g, (m) => {
    assertSafeRelPath(m, `${where} 상대경로`);
    return ' ';
  });
  s = s.replace(/\bref-(?:kpop-face|zeroth-spk|zeroth-utt|aux-voice-spk|aux-voice-utt|char-row)-[0-9a-f]{8}\b/g, ' ');
  s = s.split('/v1/users/me/subscription').join(' ');
  s = s.replace(/\b(?:F(?:0[89]|1[0-5])|M(?:0[3-9]|1[0-4]))\b/g, ' ');
  s = s.replace(/\b(?:CHAR|MASCOT)-[A-Z]+\b/g, ' ');
  for (const m of s.matchAll(/[A-Za-z][A-Za-z0-9_.-]*/g)) {
    assert.ok(ALLOWED_LATIN_TOKENS.has(m[0].toLowerCase()), `${where}: 허용 사전에 없는 영문 토큰 「${m[0]}」`);
  }
}

test('Wave 4E r2 GA1 · GA2 · GA3 · GA8: 공개 안전 검사 도구가 키 속 경로 · /Volumes · 낯선 영문 이름 · 계정 꼴을 실제로 막는다', () => {
  // GA3: 객체 키의 로컬 경로도 모아서 막는다
  const keyLeak = collectStrings({ 'D:/studio/private/voice.mp3': 'ok' }, []);
  assert.ok(keyLeak.includes('D:/studio/private/voice.mp3'));
  assert.throws(() => assertNoLeak(keyLeak, '키'), assert.AssertionError);
  assert.throws(() => assertNoLeak(collectStrings({ a: { '/home/x/y.wav': 1 } }, []), '중첩 키'), assert.AssertionError);
  // GA8: /Volumes 아래 경로는 두 검사 모두 거부한다
  const vol = '/Volumes/editor/private/voice.wav';
  assert.match(vol, ABS_PATH_RE);
  assert.throws(() => assertSafeRelPath(vol, 'vol'), assert.AssertionError);
  for (const bad of ['C:\\x', 'D:/x', ' /Users/a/b', '"/home/a', ' /tmp/x', '\\\\srv\\share', ' /opt/a/b', '(/root/x', ' /private/var/x']) assert.match(bad, ABS_PATH_RE, bad);
  for (const bad of ['', '/abs/x.wav', 'C:/x.wav', 'C:x.wav', 'a\\b.wav', '../x.wav', 'docs/../../x', 'docs/..', 'https://x.io/a.wav', 'file:///x.wav']) {
    assert.throws(() => assertSafeRelPath(bad, bad), assert.AssertionError, bad);
  }
  for (const ok of ['docs/캐릭터/a.mp3', 'typecast-cache/tc_x/y.wav', 'F12_karin_hero_1.png', '..x/편.json']) assertSafeRelPath(ok, ok);
  // 웹 주소 · API 경로는 경로 규칙에 걸리지 않는다
  for (const ok of ['https://elevenlabs.io/terms-of-use', 'GET /v1/users/me/subscription -> plan']) assert.doesNotMatch(ok, ABS_PATH_RE, ok);
  // GA1 · GA7: 이메일 · 결제액 · 계정 꼴
  assert.throws(() => assertNoLeak(['담당 someone@example.com'], '이메일'), assert.AssertionError);
  for (const m of ['월 $22', '$4.99 결제', '₩ 29,000', '₩9900']) assert.throws(() => assertNoLeak([m], m), assert.AssertionError, m);
  assert.doesNotThrow(() => assertNoLeak(['월 200,000크레딧 실측', 'https://fal.ai/legal/terms-of-service'], '정상'));
  for (const ok of ['내부 유료 구독 계정(비공개 운영 장부 대조)', '내부 선불 API 계정(비공개 운영 장부 대조)', '내부 유료 API 구독 계정(비공개 운영 장부 대조)', '내부 구독 계정(비공개 운영 장부 대조)']) assert.ok(ALLOWED_ACCOUNTS.has(ok), ok);
  for (const bad of ['acct99demo', '내부 계정 acct99demo(비공개 운영 장부 대조)', '내부 유료 구독 계정', 'someone@example.com', '내부 김철수 계정(비공개 운영 장부 대조)', '내부 유료 구독 계정(비공개 운영 장부 대조) ']) assert.equal(ALLOWED_ACCOUNTS.has(bad), false, bad);
  // GA2: 자유 서술란 끝에 가상 인명 · 가상 계정을 붙이면 실패한다
  const note = '2026-12-10 WeSpeaker-ResNet34-LM(CC-BY-4.0) 보수적 최고점 0.2442(utterance · 익명 ref-aux-voice-utt-1b41f8b7, 근거: docs/마케팅/a.json) MASCOT-MARINE F12';
  assert.doesNotThrow(() => assertAllowedLatinTokens(note, '정상 note'));
  assert.throws(() => assertAllowedLatinTokens(`${note} SamplePerson`, '가상 인명'), assert.AssertionError);
  assert.throws(() => assertAllowedLatinTokens(`${note} acct99demo`, '가상 계정'), assert.AssertionError);
  assert.throws(() => assertAllowedLatinTokens(`${note} 참고 docs/../x.json`, '상위 경로'), assert.AssertionError);
  // 허용 구조 조각이 아닌 낯선 16진 조각도 남는다
  assert.throws(() => assertAllowedLatinTokens('해시 5a5b5c5d', '짧은 해시'), assert.AssertionError);

  // Fable 조건 3: 정형 note 끝에 한글 가상 인명을 붙이면 닫힌 틀이 깨진다
  const ev = AUDIT_EVIDENCE;
  const faceOk = `2026-12-10 YuNet(MIT)+AuraFace(Apache-2.0) 실측 0.3151(익명 ref-kpop-face-0123abcd) · 상한 0.35 이하 · 정책 승인 전 pending 유지 ${ev}`;
  const faceHigh = `2026-12-10 YuNet(MIT)+AuraFace(Apache-2.0) 실측 0.5646(익명 ref-kpop-face-0123abcd) · 교차 기저선 0.365 · 상한 0.35 초과 pending 유지 ${ev}`;
  const charOk = `2026-12-10 YuNet(MIT) 사람얼굴 0건(최대 0.0783) · DINOv2(Apache-2.0) 1차 참고 0.4347(익명 ref-char-row-0123abcd · 공개 이미지 833행 비상업 참고군) · pending 유지 ${ev}`;
  const fixedOk = `2026-12-10 WeSpeaker(CC-BY-4.0) 보수적 최고점 0.2442(utterance · 익명 ref-aux-voice-utt-0123abcd · 대표 0.22 · 개별 0.2442) · 상한 0.35 이하 · CC-BY-4.0 승인 전 pending 유지 ${ev}`;
  const perSceneOk = `장면별 연기 보이스 출시 편별 --음성자산 대조 대상 · 2026-12-10 WeSpeaker(CC-BY-4.0) 참고 실측 elevenlabs_casting 0.2817(utterance · 익명 ref-zeroth-utt-0123abcd) · legacy_voice1 0.3451(centroid · 익명 ref-zeroth-spk-0123abcd) · pending 유지 ${ev}`;
  for (const [s, re] of [[faceOk, FACE_NOTE_RE], [faceHigh, FACE_NOTE_RE], [charOk, CHAR_NOTE_RE], [fixedOk, FIXED_VOICE_NOTE_RE], [perSceneOk, PER_SCENE_VOICE_NOTE_RE]]) {
    assert.match(s, re, s);
    assert.doesNotMatch(`${s} 김철수`, re, '꼬리 가상 인명');
    assert.doesNotMatch(s.replace('pending 유지', '김철수 pending 유지'), re, '가운데 가상 인명');
  }
  assert.doesNotMatch(`${faceOk} 김철수`, FACE_NOTE_RE);
  assert.doesNotMatch(`${fixedOk} 김철수`, FIXED_VOICE_NOTE_RE);
  // 정형 틀은 위험 문구(cleared · 승인)를 끼워 넣지 못한다
  assert.doesNotMatch(faceOk.replace('pending 유지', 'cleared'), FACE_NOTE_RE);
  assert.equal(ALLOWED_ACCOUNTS.has('내부 김철수 계정(비공개 운영 장부 대조)'), false);

  // Fable 조건 2 · 3: 허용 문자 집합 — 전각 영문 · 악센트 · 키릴 닮은꼴 · 제어문자 · 비NFKC는 거부
  for (const ok of [faceOk, charOk, fixedOk, perSceneOk, '내부 선불 API 계정(비공개 운영 장부 대조)', 'https://fal.ai/legal/terms-of-service']) assert.doesNotThrow(() => assertAllowedCharset(ok, ok));
  for (const bad of ['Ｓample', 'café', 'аbc', 'a\u0007b', 'a​b', 'é', 'ㄱ', '「나도 넣자」', '', 'a\tb']) {
    assert.throws(() => assertAllowedCharset(bad, JSON.stringify(bad)), assert.AssertionError, JSON.stringify(bad));
  }
  // Fable 조건 2 · 3: 일반 서술 칸의 16자리 16진 조각은 더 이상 지워 주지 않는다
  assert.throws(() => assertAllowedLatinTokens('deadbeef01234567', '일반 칸 16진'), assert.AssertionError);
  assert.throws(() => assertAllowedLatinTokens(`${note} deadbeef01234567`, '일반 칸 16진 꼬리'), assert.AssertionError);
  // 해시 칸 경로 규칙: 전용 칸만 맞고, 비슷한 이름 · 키 자체는 아니다
  const entries = collectEntries({ a: [{ sha256_16: 'deadbeef01234567' }], faceSimilarityAudit: { modelSha256_16: { yunetDetector: '0123456789abcdef', other: 'x' } }, note: 'deadbeef01234567' }, '$', []);
  const hashPaths = entries.filter((x) => !x.isKey && HEX_HASH_PATH_RE.test(x.path)).map((x) => x.path);
  assert.deepEqual(hashPaths, ['$.a[0].sha256_16', '$.faceSimilarityAudit.modelSha256_16.yunetDetector']);
  assert.ok(entries.some((x) => x.isKey && x.value === 'sha256_16' && x.path === '$.a[0].sha256_16'));
  assert.ok(entries.some((x) => !x.isKey && x.path === '$.note' && x.value === 'deadbeef01234567'));
});

test('r2 GA6 · GA8 · A3 · r4 GA3~GA10 · A2 · Wave 4E r2 GA1~GA8: 실원장과 유사도 감사 근거에 제어문자 · 로컬 경로 · 내부 식별자 누출이 없고, 이용권 · 감사 상태 · 익명 ID · 정적 파일 해시가 근거와 1:1로 맞는다', () => {
  const castDir = path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930');
  const ledger = JSON.parse(fs.readFileSync(path.join(castDir, 'ip-rights-ledger.json'), 'utf8'));
  const audit = JSON.parse(fs.readFileSync(path.join(castDir, 'similarity-audit-20261210.json'), 'utf8'));
  // Fable 조건 4: v5 감사(schemaVersion 1.4)는 이번 실측에서 승격을 허용하지 않는다
  assert.equal(audit.schemaVersion, '1.4');
  assert.equal(audit.policySummary.allowClearedInThisAudit, false);
  const byId = new Map(ledger.entries.map((e) => [e.id, e]));

  // Fable 조건 5: 얼굴 모델 가중치 해시(검출기 · 임베더가 서로 다른 파일)와 양성 대조(같은 모델 정면 대 전신)가 실측 척도를 받친다
  const msha = audit.faceSimilarityAudit.modelSha256_16;
  assert.deepEqual(Object.keys(msha).sort(), ['auraFaceGlintr100', 'yunetDetector']);
  assert.match(msha.yunetDetector, /^[0-9a-f]{16}$/);
  assert.match(msha.auraFaceGlintr100, /^[0-9a-f]{16}$/);
  assert.notEqual(msha.yunetDetector, msha.auraFaceGlintr100);
  assert.equal(typeof audit.faceSimilarityAudit.calibration.sameModelHeroVsFullbodyMean, 'number');
  assert.ok(audit.faceSimilarityAudit.calibration.sameModelHeroVsFullbodyMean >= 0.55, '양성 대조 평균');

  // Fable 조건 4 · 6: 승격 가능 여부를 감사 정책 · 라이선스에서 다시 계산한다(감사서 판정을 그대로 믿지 않는다)
  const canPromoteFace = audit.policySummary.allowClearedInThisAudit === true && /MIT/.test(audit.faceSimilarityAudit.modelLicense) && /Apache-2\.0/.test(audit.faceSimilarityAudit.modelLicense);
  const canPromoteChar = false; // 조형 비교군은 비상업 참고군이라 어떤 점수로도 승격하지 않는다
  const canPromoteVoice = audit.policySummary.allowClearedInThisAudit === true && /Apache-2\.0|MIT/.test(audit.voiceSimilarityAudit.modelLicense) && !/CC-BY/.test(audit.voiceSimilarityAudit.modelLicense);
  assert.equal(canPromoteFace, false);
  assert.equal(canPromoteVoice, false);

  // GA8: 감사서의 모든 relPath는 엄격한 상대경로다
  const verifiedRelPaths = new Set();
  const relOk = (p, at) => {
    assertSafeRelPath(p, at);
    verifiedRelPaths.add(p);
  };
  for (const r of audit.faceSimilarityAudit.results) relOk(r.relPath, `얼굴 ${r.id}`);
  for (const r of audit.characterVisualScreening.results) relOk(r.relPath, `조형 ${r.id}`);
  for (const r of audit.voiceSimilarityAudit.results) relOk(r.relPath, `목소리 ${r.id} ${r.variant}`);

  // GA1 · GA7: 엔진 계정 칸은 정해진 비공개 표기만 받는다
  const engines = audit.voiceEngineLicenseVerification.engines;
  for (const eng of engines) assert.ok(ALLOWED_ACCOUNTS.has(eng.account), `${eng.engine}: 닫힌 계정 표기 밖`);

  // GA5: 정적 파일 해시 — 원장 · 엔진 범위 · 감사 행 · 실제 파일과 1:1
  let staticCount = 0;
  for (const eng of engines) {
    for (const [modelId, info] of Object.entries(eng.verifiedStaticFileHashes || {})) {
      const at = `${eng.engine} ${modelId}`;
      staticCount++;
      assert.ok(byId.has(modelId), `${at}: 원장에 없음`);
      assert.ok(eng.coveredModels.includes(modelId), `${at}: coveredModels 밖`);
      relOk(info.relPath, at);
      assert.match(info.sha256_16, /^[0-9a-f]{16}$/, at);
      const rows = audit.voiceSimilarityAudit.results.filter((r) => r.id === modelId);
      assert.equal(rows.length, 1, `${at}: 감사 행`);
      assert.equal(rows[0].relPath, info.relPath, `${at}: relPath`);
      assert.equal(rows[0].sha256_16, info.sha256_16, `${at}: sha256_16`);
      // Fable 조건 6: 작업본에 파일이 없으면(희소 체크아웃 · 미디어 제외 사본) HEAD의 바이트로 대조하고, 둘 다 못 읽으면 실패한다(조용히 건너뛰지 않는다)
      const abs = path.join(ROOT, info.relPath);
      let bytes;
      if (fs.existsSync(abs)) bytes = fs.readFileSync(abs);
      else {
        try {
          bytes = execFileSync('git', ['show', `HEAD:${info.relPath}`], { cwd: ROOT, maxBuffer: 10 * 1024 * 1024 });
        } catch (err) {
          assert.fail(`${at}: 작업본 · HEAD 어디서도 정적 파일을 읽지 못함(${err.message.split('\n')[0]})`);
        }
      }
      assert.ok(Buffer.isBuffer(bytes) && bytes.length > 0, `${at}: 정적 파일 바이트 없음`);
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16), info.sha256_16, `${at}: 실제 파일 해시`);
    }
  }
  assert.equal(staticCount, 2);

  // GA1 · GA2 · GA3 · GA8 · Fable 조건 2: 키와 값 모두 — 허용 문자 집합 · 누출 구조 0건, 영문 토큰은 허용 사전만,
  // 16자리 16진 해시는 전용 해시 칸 값에서만 받는다
  let hashCells = 0;
  for (const [name, doc] of [['원장', ledger], ['감사', audit]]) {
    const entries = collectEntries(doc, '$', []);
    assertNoLeak(entries.map((x) => x.value), name);
    for (const { path: p, value: s, isKey } of entries) {
      const at = `${name} ${p}${isKey ? ' (키)' : ''}: ${s.slice(0, 60)}`;
      assertAllowedCharset(s, at);
      if (!isKey && HEX_HASH_PATH_RE.test(p)) {
        assert.match(s, /^[0-9a-f]{16}$/, at);
        hashCells++;
        continue;
      }
      assertAllowedLatinTokens(s, at, verifiedRelPaths);
    }
  }
  // 얼굴 11 · 조형 7 · 목소리 29 · 정적 파일 2 · 모델 가중치 2
  assert.equal(hashCells, 11 + 7 + 29 + 2 + 2);

  // GA6: 음성 임베딩 가중치 라이선스는 CC-BY-4.0(Apache-2.0 아님), MASCOT-MARINE은 정책 승인 전 pending
  for (const [at, v] of [['감사 modelLicense', audit.voiceSimilarityAudit.modelLicense], ['감사 method', audit.voiceSimilarityAudit.method]]) {
    assert.match(v, /CC-BY-4\.0/, at);
    assert.doesNotMatch(v, /Apache-2\.0/, at);
  }
  const marine = byId.get('MASCOT-MARINE').voiceSimilarityAudit;
  const marineRow = audit.voiceSimilarityAudit.results.find((r) => r.id === 'MASCOT-MARINE');
  assert.equal(marine.status, 'pending');
  assert.equal(marine.maxRealPersonScore, null);
  for (const k of ['CC-BY-4.0', String(marineRow.conservativeMaxScore), marineRow.conservativeMaxAnonId]) assert.ok(marine.note.includes(k), `MASCOT-MARINE note ${k}`);

  // GA4: 감사 근거의 익명 ID는 모두 정해진 꼴의 해시 ID다
  const anon = (v, at) => assert.match(v, ANON_ID_RE, at);
  for (const r of audit.faceSimilarityAudit.results) {
    anon(r.topMatchAnonId, `얼굴 ${r.id}`);
    for (const t of r.top5) anon(t.anonRef, `얼굴 top5 ${r.id}`);
  }
  for (const r of audit.characterVisualScreening.results) {
    anon(r.topMatchAnonRowRef, `조형 ${r.id}`);
    for (const t of r.top5) anon(t.anonRowRef, `조형 top5 ${r.id}`);
  }
  for (const r of audit.voiceSimilarityAudit.results) {
    for (const k of ['topCentroidAnonId', 'topUtteranceAnonId', 'conservativeMaxAnonId']) anon(r[k], `목소리 ${r.id} ${r.variant} ${k}`);
  }

  // GA3 · GA6: 외부 음성 이용권은 감사서 엔진 판정에서 동적으로 계산한다
  const expectedVerified = new Set();
  for (const eng of engines) {
    if (eng.ledgerStatusApplied !== 'verified') continue;
    assert.equal(eng.commercialAllowedByTerms, true, eng.engine);
    for (const id of eng.coveredModels) expectedVerified.add(id);
  }
  assert.deepEqual([...expectedVerified], []);
  let pendingCount = 0;
  for (const e of ledger.entries) {
    const want = e.id === 'M03' ? 'self_consented' : expectedVerified.has(e.id) ? 'verified' : 'pending_verification';
    assert.equal(e.voiceRights.licenseStatus, want, e.id);
    if (want === 'verified') {
      assert.match(e.voiceRights.licenseRef, /2026-12-10 대조/, e.id);
      assert.match(e.voiceRights.licenseRef, /similarity-audit-20261210\.json/, e.id);
    }
    if (want === 'pending_verification') {
      assert.equal(e.voiceRights.licenseRef, null, e.id);
      pendingCount++;
    }
  }
  assert.equal(pendingCount, 24);
  // Fable 조건 6: 목소리 이용권 불변식 — 활동 18종 + 퇴역 6명 전원 pending_verification · licenseRef null, M03만 self_consented
  for (const e of ledger.entries) {
    if (e.id === 'M03') {
      assert.equal(e.voiceRights.licenseStatus, 'self_consented');
      continue;
    }
    assert.equal(e.voiceRights.licenseStatus, 'pending_verification', e.id);
    assert.equal(e.voiceRights.licenseRef, null, e.id);
  }
  assert.equal(ledger.entries.filter((e) => e.id !== 'M03' && e.status === 'active').length, 18);
  assert.equal(ledger.entries.filter((e) => e.status === 'retired').length, 6);
  for (const id of ['CHAR-SOLIO', 'CHAR-NOYA']) assert.equal(byId.get(id).voiceRights.licenseStatus, 'pending_verification', id);
  assert.equal(ledger.entries.filter((e) => e.status === 'retired' && e.voiceRights.licenseStatus === 'pending_verification').length, 6);

  const T = 0.35;
  const active = ledger.entries.filter((e) => e.status === 'active');
  const sorted = (xs) => [...xs].sort();
  const noDup = (ids, at) => assert.equal(new Set(ids).size, ids.length, `${at} 중복`);
  const isChar = (e) => e.category === 'original_character' || e.category === 'learning_mascot';

  // GA7 · A2: 실사 얼굴 — 감사 당시 11명을 모두 검증한다. 지금은 F15만 퇴역했다.
  assert.equal(byId.get('F15').status, 'retired');
  // 감사(12-10) 뒤에 온 캐릭터는 감사 표에 없다. 재기 전이므로 얼굴 · 목소리 모두 pending이고 점수 칸이 비어 있어야 한다.
  const afterAudit = new Set(['CHAR-MORU']);
  for (const id of afterAudit) {
    const e = byId.get(id);
    for (const a of [e.faceSimilarityAudit, e.voiceSimilarityAudit]) {
      assert.deepEqual([a.status, a.maxRealPersonScore, a.checkedAt, a.method], ['pending', null, null, null], id);
    }
    for (const rows of [audit.characterVisualScreening.results, audit.voiceSimilarityAudit.results]) assert.ok(!rows.some((r) => r.id === id), `${id}를 쟀으면 afterAudit에서 뺀다`);
  }
  // 감사 뒤에 겉모습을 바꾼 캐릭터: note 앞에 「옛 모습을 잰 값」이라는 정해진 머리말이 꼭 있고, 그 뒤는 감사 값 그대로다.
  const redesigned = new Set(['CHAR-BITO', 'CHAR-YUZU']);
  const REDESIGN_HEAD = '2026-12-20 겉모습을 바꿨다(docs/캐릭터/여섯친구_20261219/README.md). 새 모습은 아직 다시 재지 않아 pending이고, 아래는 옛 모습을 잰 값이다. ';
  const auditedCharNote = (id, note) => {
    assert.equal(note.startsWith(REDESIGN_HEAD), redesigned.has(id), `${id} 겉모습 머리말`);
    return redesigned.has(id) ? note.slice(REDESIGN_HEAD.length) : note;
  };
  const atAudit = [...active.filter((e) => !afterAudit.has(e.id)), byId.get('F15')];
  assert.equal(active.filter(e => e.originType === 'synthetic_virtual').length, 10);
  const faceIds = audit.faceSimilarityAudit.results.map((r) => r.id);
  noDup(faceIds, '얼굴');
  assert.deepEqual(sorted(faceIds), sorted(atAudit.filter((e) => e.originType === 'synthetic_virtual').map((e) => e.id)));
  assert.equal(faceIds.length, 11);
  for (const r of audit.faceSimilarityAudit.results) {
    const fa = byId.get(r.id).faceSimilarityAudit;
    assert.ok(r.top5.length > 0, `얼굴 ${r.id}`);
    assert.equal(r.top5[0].score, r.maxRealPersonScore, `얼굴 ${r.id}`);
    assert.equal(r.top5[0].anonRef, r.topMatchAnonId, `얼굴 ${r.id}`);
    for (const t of r.top5) assert.ok(t.score <= r.maxRealPersonScore, `얼굴 ${r.id}`);
    assert.equal(r.passesCodeThreshold035, r.maxRealPersonScore <= T, `얼굴 ${r.id} 상한 판정`);
    // 판정 재계산 · 감사 판정 · 원장 상태 3자 일치
    const expectedDecision = (canPromoteFace && r.maxRealPersonScore <= T && r.top5.every((t) => t.score <= T)) ? 'cleared' : 'pending';
    assert.equal(r.ledgerStatusDecision, expectedDecision, `얼굴 ${r.id} 감사 판정`);
    assert.equal(fa.status, expectedDecision, `얼굴 ${r.id} 원장`);
    assert.deepEqual(fa, { status: 'pending', maxRealPersonScore: null, threshold: T, checkedAt: null, method: null, note: fa.note }, `얼굴 ${r.id} 칸`);
    // 닫힌 정형 틀 + 감사 값과 글자 단위 일치
    const m = fa.note.match(FACE_NOTE_RE);
    assert.ok(m, `얼굴 ${r.id} note 정형 틀: ${fa.note}`);
    assert.equal(fa.note, expectedFaceNote(r), `얼굴 ${r.id} note`);
    assert.equal(Number(m[1]), r.maxRealPersonScore, `얼굴 ${r.id} 점수`);
    assert.equal(m[2], r.topMatchAnonId, `얼굴 ${r.id} 익명 ID`);
  }
  assert.deepEqual(audit.faceSimilarityAudit.results.filter((r) => r.ledgerStatusDecision === 'cleared').map((r) => r.id), []);
  // 상한 이하지만 승격하지 않은 얼굴은 M13 하나
  assert.deepEqual(audit.faceSimilarityAudit.results.filter((r) => r.passesCodeThreshold035).map((r) => r.id), ['M13']);

  // GA4 · GA7 · A2: 캐릭터 · 마스코트 조형 — 감사 당시 활동 7종과 1:1, 비상업 참고 스크리닝이라 판정 · 원장 모두 pending
  const charIds = audit.characterVisualScreening.results.map((r) => r.id);
  noDup(charIds, '조형');
  assert.deepEqual(sorted(charIds), sorted(atAudit.filter(isChar).map((e) => e.id)));
  assert.equal(charIds.length, 7);
  for (const r of audit.characterVisualScreening.results) {
    const fa = byId.get(r.id).faceSimilarityAudit;
    assert.ok(r.top5.length > 0, `조형 ${r.id}`);
    assert.equal(r.top5[0].score, r.dinov2MaxScore, `조형 ${r.id}`);
    assert.equal(r.top5[0].anonRowRef, r.topMatchAnonRowRef, `조형 ${r.id}`);
    for (const t of r.top5) assert.ok(t.score <= r.dinov2MaxScore, `조형 ${r.id}`);
    assert.equal(r.humanFaceDetectedAt055, false, `조형 ${r.id} 사람 얼굴`);
    const expectedDecision = (canPromoteChar && r.dinov2MaxScore <= T) ? 'cleared' : 'pending';
    assert.equal(r.ledgerStatusDecision, expectedDecision, `조형 ${r.id} 판정`);
    assert.equal(fa.status, expectedDecision, `조형 ${r.id}`);
    assert.equal(fa.maxRealPersonScore, null, `조형 ${r.id}`);
    const charNote = auditedCharNote(r.id, fa.note);
    const m = charNote.match(CHAR_NOTE_RE);
    assert.ok(m, `조형 ${r.id} note 정형 틀: ${fa.note}`);
    assert.equal(charNote, expectedCharNote(r), `조형 ${r.id} note`);
    assert.equal(Number(m[1]), r.maxDetectorScore, `조형 ${r.id} 검출 최대`);
    assert.equal(Number(m[2]), r.dinov2MaxScore, `조형 ${r.id} 점수`);
    assert.equal(m[3], r.topMatchAnonRowRef, `조형 ${r.id} 익명 행`);
  }

  // GA9 · GA10: 목소리 29건 전수 — 보수적 최고점 · 출처 · 익명 ID가 규칙대로 계산되어 있다
  const voiceResults = audit.voiceSimilarityAudit.results;
  assert.equal(voiceResults.length, 29);
  for (const r of voiceResults) {
    const at = `목소리 ${r.id} ${r.variant}`;
    const expectedMax = Math.max(r.overallMaxCentroidScore, r.overallMaxUtteranceScore);
    assert.equal(r.conservativeMaxScore, expectedMax, at);
    const expectedSrc = r.overallMaxCentroidScore >= r.overallMaxUtteranceScore ? 'centroid' : 'utterance';
    assert.equal(r.conservativeMaxSource, expectedSrc, at);
    assert.equal(r.conservativeMaxAnonId, expectedSrc === 'centroid' ? r.topCentroidAnonId : r.topUtteranceAnonId, at);
    assert.equal(r.passes035Conservative, r.conservativeMaxScore <= T, at);
  }
  // GA4 · GA6: 고정 보이스 7종 — 감사 당시 고정 보이스와 1:1, CC-BY-4.0 정책 승인 전이라 판정 · 원장 모두 pending
  const fixed = voiceResults.filter((r) => /^(CHAR|MASCOT)-/.test(r.id));
  const fixedIds = fixed.map((r) => r.id);
  noDup(fixedIds, '고정 보이스');
  assert.deepEqual(sorted(fixedIds), sorted(atAudit.filter((e) => e.voiceRights.mode === 'character_voice').map((e) => e.id)));
  assert.equal(fixedIds.length, 7);
  for (const r of fixed) {
    const va = byId.get(r.id).voiceSimilarityAudit;
    const expectedDecision = (canPromoteVoice && r.conservativeMaxScore <= T) ? 'cleared' : 'pending';
    assert.equal(r.ledgerStatusDecision, expectedDecision, `목소리 ${r.id} 판정`);
    assert.equal(va.status, expectedDecision, `목소리 ${r.id}`);
    assert.equal(va.maxRealPersonScore, null, `목소리 ${r.id}`);
    const m = va.note.match(FIXED_VOICE_NOTE_RE);
    assert.ok(m, `목소리 ${r.id} note 정형 틀: ${va.note}`);
    assert.equal(va.note, expectedFixedVoiceNote(r), `목소리 ${r.id} note`);
    assert.equal(Number(m[1]), r.conservativeMaxScore, `목소리 ${r.id} 점수`);
    assert.equal(m[2], r.conservativeMaxSource, `목소리 ${r.id} 출처`);
    assert.equal(m[3], r.conservativeMaxAnonId, `목소리 ${r.id} 익명 ID`);
  }
  // 보수적 최고점은 상한 이하지만 CC-BY-4.0 가중치라 pending인 보이스는 MASCOT-MARINE 하나
  assert.deepEqual(fixed.filter((r) => r.passes035Conservative).map((r) => r.id), ['MASCOT-MARINE']);
  // 화자 대표 점수만 보면 통과지만 개별 발화 최고점이 상한을 넘는 보이스는 pending
  for (const id of ['CHAR-YUZU', 'MASCOT-KKAMONG']) {
    const r = fixed.find((x) => x.id === id);
    assert.ok(r.overallMaxCentroidScore <= T && r.overallMaxUtteranceScore > T, id);
    assert.equal(byId.get(id).voiceSimilarityAudit.status, 'pending', id);
  }
  // GA4: 장면별 연기 보이스 실사 11명 × 2변종 = 22건, 출시 편별 --음성자산 대조 전이라 판정 · 원장 모두 pending
  const perScene = atAudit.filter((e) => e.voiceRights.mode === 'per_scene_acting');
  assert.equal(perScene.length, 11);
  const perSceneResults = voiceResults.filter((r) => !/^(CHAR|MASCOT)-/.test(r.id));
  assert.equal(perSceneResults.length, 22);
  assert.equal(new Set(perSceneResults.map((r) => `${r.id}|${r.variant}`)).size, 22);
  assert.deepEqual(sorted(new Set(perSceneResults.map((r) => r.id))), sorted(perScene.map((e) => e.id)));
  for (const r of perSceneResults) {
    const va = byId.get(r.id).voiceSimilarityAudit;
    // 장면별 연기 보이스는 출시 편별 --음성자산 대조 전이라 캐스팅 참고 음원 점수로는 승격하지 않는다
    const expectedDecision = 'pending';
    assert.equal(r.ledgerStatusDecision, expectedDecision, `${r.id} ${r.variant} 판정`);
    assert.equal(va.status, expectedDecision, `${r.id} ${r.variant}`);
  }
  for (const e of perScene) {
    const rs = perSceneResults.filter((r) => r.id === e.id);
    assert.deepEqual(sorted(rs.map((r) => r.variant)), ['elevenlabs_casting', 'legacy_voice1'], e.id);
    const va = e.voiceSimilarityAudit;
    assert.equal(va.maxRealPersonScore, null, e.id);
    const el = rs.find((r) => r.variant === 'elevenlabs_casting');
    const lg = rs.find((r) => r.variant === 'legacy_voice1');
    const m = va.note.match(PER_SCENE_VOICE_NOTE_RE);
    assert.ok(m, `${e.id} note 정형 틀: ${va.note}`);
    assert.equal(va.note, expectedPerSceneVoiceNote(el, lg), `${e.id} note`);
    assert.deepEqual([Number(m[1]), m[2], m[3], Number(m[4]), m[5], m[6]], [el.conservativeMaxScore, el.conservativeMaxSource, el.conservativeMaxAnonId, lg.conservativeMaxScore, lg.conservativeMaxSource, lg.conservativeMaxAnonId], e.id);
  }
  // 감사 당시 정형 틀이 적용된 항목은 M03을 뺀 18종 전부다(얼굴 11 + 조형 7, 고정 보이스 7 + 장면별 11)
  assert.equal(atAudit.filter((e) => e.id !== 'M03').length, 18);
  for (const e of atAudit.filter((x) => x.id !== 'M03')) {
    assert.ok(FACE_NOTE_RE.test(e.faceSimilarityAudit.note) || CHAR_NOTE_RE.test(auditedCharNote(e.id, e.faceSimilarityAudit.note)), `${e.id} 얼굴 note`);
    assert.ok(FIXED_VOICE_NOTE_RE.test(e.voiceSimilarityAudit.note) || PER_SCENE_VOICE_NOTE_RE.test(e.voiceSimilarityAudit.note), `${e.id} 목소리 note`);
  }

  // GA4 · Fable 조건 4: policySummary.clearedCounts가 감사 배열 · 원장 집계와 같다(승격 0건)
  const want = { faceSimilarityAudit: 0, voiceSimilarityAudit: 0, voiceRightsVerified: 0, voiceRightsSelfConsented: 1, voiceRightsPendingVerificationActive: 18 };
  assert.deepEqual(audit.policySummary.clearedCounts, want);
  const fromLedger = {
    faceSimilarityAudit: ledger.entries.filter((e) => e.faceSimilarityAudit.status === 'cleared').length,
    voiceSimilarityAudit: ledger.entries.filter((e) => e.voiceSimilarityAudit.status === 'cleared').length,
    voiceRightsVerified: ledger.entries.filter((e) => e.voiceRights.licenseStatus === 'verified').length,
    voiceRightsSelfConsented: ledger.entries.filter((e) => e.voiceRights.licenseStatus === 'self_consented').length,
    voiceRightsPendingVerificationActive: active.filter((e) => e.voiceRights.licenseStatus === 'pending_verification').length,
  };
  assert.deepEqual(fromLedger, { ...want, voiceRightsPendingVerificationActive: 17 + afterAudit.size });
  const fromAudit = {
    faceSimilarityAudit: audit.faceSimilarityAudit.results.filter((r) => r.ledgerStatusDecision === 'cleared').length + audit.characterVisualScreening.results.filter((r) => r.ledgerStatusDecision === 'cleared').length,
    voiceSimilarityAudit: voiceResults.filter((r) => r.ledgerStatusDecision === 'cleared').length,
    voiceRightsVerified: expectedVerified.size,
  };
  assert.deepEqual(fromAudit, { faceSimilarityAudit: want.faceSimilarityAudit, voiceSimilarityAudit: want.voiceSimilarityAudit, voiceRightsVerified: want.voiceRightsVerified });
});

test('Wave 4E Fable 확인 3: 실측이 0.35 이하인데 pending으로 둔 M13 얼굴 · MASCOT-MARINE 목소리도 엄격 모드에서는 고칠 것으로 막는다', async () => {
  const ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930', 'ip-rights-ledger.json'), 'utf8'));
  const byId = new Map(ledger.entries.map((e) => [e.id, e]));
  assert.equal(byId.get('M13').faceSimilarityAudit.status, 'pending');
  assert.equal(byId.get('MASCOT-MARINE').voiceSimilarityAudit.status, 'pending');
  const m13 = await A(편('PULSE_x', { 출연모델: 'M13' }), { strictArtistRights: true });
  assert.deepEqual(codes(m13), [`${FIX}:artist-rights-pending`]);
  assert.match(m13[0].message, /^M13 /);
  assert.match(m13[0].message, /PENDING_SIMILARITY_AUDIT/);
  const marine = await A(편('ORIG5_x', { 출연모델: '마린' }), { strictArtistRights: true });
  assert.deepEqual(codes(marine), [`${FIX}:artist-rights-pending`]);
  assert.match(marine[0].message, /^MASCOT-MARINE /);
  assert.match(marine[0].message, /PENDING_SIMILARITY_AUDIT/);
  // 일반 모드에서는 확인할 것(경고)으로만 띄운다
  assert.deepEqual(codes(await A(편('PULSE_x', { 출연모델: 'M13' }))), [`${LOOK}:artist-rights-pending`]);
  assert.deepEqual(codes(await A(편('ORIG5_x', { 출연모델: '마린' }))), [`${LOOK}:artist-rights-pending`]);
});

test('r2 GA9 · A4: 점 두 개로 시작하는 편 안 파일은 받는다', async () => {
  assert.deepEqual(await P(편('p', { 패러디권리: '..초안.json' }, { '..초안.json': goodMeta() })), []);
  assert.deepEqual(await P(편('p', { 패러디권리: '..초안/메타.json' }, { '..초안/메타.json': goodMeta() })), []);
});

test('r2 GA10: UTF-8 BOM은 하나만 받고 둘이면 막는다', async () => {
  const json = JSON.stringify(goodMeta());
  assert.deepEqual(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': '\uFEFF' + json })), []);
  assert.deepEqual(codes(await P(편('p', { 패러디: true }, { '게시/패러디권리.json': '\uFEFF\uFEFF' + json }))), invalP);
});

test('r2 A5: LoRA를 쓰지 않는(required: false) 인물은 LoRA 상용 칸으로 막지 않는다', async () => {
  const ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930', 'ip-rights-ledger.json'), 'utf8'));
  const run = async (required) => {
    const l = structuredClone(ledger);
    Object.assign(l.entries.find((e) => e.id === 'CHAR-MONGLE').loraRights, { required, commercialAllowed: false });
    const f = path.join(TMP, `lora-${required}.json`);
    fs.writeFileSync(f, JSON.stringify(l));
    return (await A(편('ORIG5_x', { 출연모델: '몽글' }), { ledgerPath: f })).filter((x) => x.code === 'artist-rights-blocked');
  };
  assert.deepEqual(await run(false), []);
  assert.match((await run(true))[0].message, /LoRA 상용 불가/);
});

test('r2 A6: prep 없이 { dir }만 넘겨도 판정한다', async () => {
  const { dir } = 편('p', {}, { '게시/패러디권리.json': goodMeta(), '게시/a.srt': SRT('도시락이에요') });
  assert.deepEqual(await P({ dir }), []);
  fs.writeFileSync(path.join(dir, '게시', 'a.srt'), SRT('오징어 게임'));
  assert.ok((await P({ dir })).some((f) => f.code === 'parody-rights-2'));
  assert.deepEqual(await P({ dir: 편('p', {}).dir }), []);
});

test('r2 GA12: 다른 고칠 것이 없는 편은 권리 관문만으로 「고칠 것」이 되고, 끄면 0건이다', async () => {
  const b = 격리편('PULSE_패러디_20261210', {
    브랜드: 'PULSE', 슬롯: 내일모레, 기획: '시험', 원본없음: '시험 편', 출연모델: ['F09', 'F99'],
    판: [{ 계정: 블로그계정, 시각: `${내일모레}T19:00:00+09:00`, 파일: '게시/글.md' }],
  }, { '게시/패러디권리.json': goodMeta({ title: '오징어 게임 패러디' }), '게시/글.md': '**제목**\n\n편의점 도시락을 먹어 봤어요\n\n**본문**\n\n도시락이 맛있었어요.\n' });
  const off = await 검사.run(b.dir, { ...RUN, skipParodyRights: true, skipArtistRights: true });
  assert.deepEqual(off.record.고칠것, []);
  assert.notEqual(off.record.결과, FIX);
  const on = await 검사.run(b.dir, RUN);
  assert.equal(on.record.결과, FIX);
  const fixes = on.findings.filter((f) => f.level === FIX);
  assert.deepEqual([...new Set(fixes.map((f) => f.code))].sort(), ['artist-rights-retired', 'artist-rights-unknown', 'parody-rights-2']);
  assert.equal(on.record.고칠것.length, fixes.length);
});

// ── 6. 교차 검수 r3(A1 · GA1~GA7) 회귀 ───────────────────────────

const invalC = `${FIX}:artist-rights-invalid-cast`;
const 원장파일 = (name, 고치기) => {
  const l = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', '마케팅', 'PULSE_AI모델_캐스팅_20260930', 'ip-rights-ledger.json'), 'utf8'));
  고치기(l);
  const f = path.join(TMP, name);
  fs.writeFileSync(f, JSON.stringify(l));
  return f;
};

test('r3 GA1: 고객 자산 편도 원장 · 로스터 무결성을 먼저 본다', async () => {
  const 빈원장 = 원장파일('r3-빈원장.json', (l) => { l.entries = []; });
  const 빠진원장 = 원장파일('r3-빠진원장.json', (l) => { l.entries = l.entries.filter((e) => e.id !== 'F09'); });
  const 깨진원장 = path.join(TMP, 'r3-깨진원장.json');
  fs.writeFileSync(깨진원장, '{ x');
  for (const prep of [{ 고객자산: true, 출연모델: ['빵집곰', 'F09'] }, { 고객자산: true, 출연모델: '빵집곰' }, { 고객자산: true }]) {
    for (const ledgerPath of [빈원장, 빠진원장, 깨진원장]) {
      const r = await A(편('CLIENT_빵집_20261210', prep), { ledgerPath });
      assert.ok(r.length && r.every((f) => f.level === FIX && f.code === 'artist-rights-ledger-error'), `${JSON.stringify(prep)} ${path.basename(ledgerPath)} ${codes(r)}`);
    }
    assert.ok(codes(await A(편('CLIENT_빵집_20261210', prep), { rosterPath: 깨진원장 })).includes(`${FIX}:artist-rights-ledger-error`));
  }
});

test('r3 GA2 · GA5: 칸 전체가 비면 미기재, 배열 속 빈 글 · 비문자열은 자리와 함께 막는다', async () => {
  for (const prep of [{ 출연모델: ' ', 출연멤버: [] }, { 출연모델: '' }, { 출연모델: [], 출연멤버: '\t' }]) {
    assert.deepEqual(await A(편('LAB_x', prep)), [], JSON.stringify(prep));
  }
  for (const [값, 종류] of [['', /비어 있다/], [' ', /비어 있다/], [',,', /비어 있다/], [[], /배열/], [['F09'], /배열/], [{ id: 'F09' }, /객체/], [null, /null/], [3, /number/]]) {
    for (const [prep, 자리] of [[{ 출연모델: ['M03', 값] }, '「출연모델[1]」'], [{ 출연멤버: ['M03', 값] }, '「출연멤버[1]」'], [{ 인물권리: { 출연: ['M03', 값] } }, '「인물권리.출연[1]」']]) {
      const r = await A(편('LAB_x', prep));
      assert.deepEqual(codes(r), [invalC], JSON.stringify(prep));
      assert.ok(r[0].message.startsWith(자리), r[0].message);
      assert.match(r[0].message, 종류);
    }
  }
  for (const 값 of [123, {}, true, ',,']) {
    const r = await A(편('LAB_x', { 출연모델: 값 }));
    assert.deepEqual(codes(r), [invalC], JSON.stringify(값));
    assert.match(r[0].message, /^「출연모델」/);
  }
});

test('r3 A1 · GA3: 인물권리의 모르는 칸 · 틀린 값 · 빈 출연을 막는다', async () => {
  const 오타 = await A(편('LAB_x', { 출연모델: 'M03', 인물권리: { 출연모델: 'F09', 엄격: true } }));
  assert.deepEqual(codes(오타), [invalC]);
  assert.match(오타[0].message, /「인물권리」에 알 수 없는 칸이 있다\(출연모델\)/);
  for (const 권리칸 of [{ 엄격: 'yes' }, { 엄격: null }, { 고객자산: 'true' }, { 고객자산: 1 }, { 소유: 'client_asset' }, { 소유: null }]) {
    assert.deepEqual(codes(await A(편('LAB_x', { 인물권리: 권리칸 }))), [invalC], JSON.stringify(권리칸));
    assert.deepEqual(codes(await A(편('LAB_x', { 출연모델: 'M03', 인물권리: 권리칸 }))), [invalC], JSON.stringify(권리칸));
  }
  // 객체를 적고도 출연이 비면 엄격이 아니어도 고칠 것
  for (const prep of [{ 인물권리: {} }, { 인물권리: { 엄격: false } }, { 인물권리: { 출연: [] } }, { 인물권리: { 소유: 'SYNK_IP' }, 출연모델: ' ' }]) {
    for (const name of ['LAB_x', 'PULSE_x', 'CLIENT_x']) assert.deepEqual(codes(await A(편(name, prep))), [`${FIX}:artist-rights-cast-missing`], `${name} ${JSON.stringify(prep)}`);
  }
  assert.deepEqual(await A(편('LAB_x', { 출연모델: 'M03', 인물권리: { 엄격: false, 소유: 'SYNK_IP', 고객자산: false } })), []);
});

test('r3 GA4: 실제 게시 판의 플랫폼이 메타 platforms에 빠지면 5층으로 막고 그 플랫폼의 AI 표시도 본다', async () => {
  const meta = (ai = {}) => goodMeta({ platforms: ['youtube'], aiDisclosure: { youtubeAlteredContent: true, disclosureLabelVisible: true, c2paAttached: true, ...ai } });
  const run = (m, ...platforms) => P(편('p', { 패러디: true }, { '게시/패러디권리.json': m }), { plates: platforms.map((platform, index) => ({ index, platform, texts: {} })) });
  const fix5 = `${FIX}:parody-rights-5`;
  assert.deepEqual(await run(meta(), 'youtube', 'naver-blog', null), []);
  const r = await run(meta({ c2paAttached: false }), 'youtube', 'tiktok');
  assert.deepEqual(codes(r), [fix5, fix5, `${LOOK}:parody-rights-warn`]);
  assert.equal(r[0].message, '[AI표시] platforms: 실제 게시 판(tiktok)이 패러디 권리 메타 platforms에 빠져 있다');
  assert.match(r[1].message, /tiktokAiGenerated/);
  assert.match(r[2].message, /C2PA/);
  // 표시를 다 갖췄어도 platforms에 빠진 사실은 막는다. 인스타 · 페이스북은 meta 하나다
  const m = await run(meta({ metaAiInfo: true }), 'instagram', 'facebook');
  assert.deepEqual(codes(m), [fix5]);
  assert.match(m[0].message, /\(meta\)/);
  // 메타 5층과 같은 말은 한 번만 낸다
  const 겹침 = await run(meta({ disclosureLabelVisible: false, tiktokAiGenerated: true }), 'tiktok');
  assert.equal(겹침.filter((f) => /disclosureLabelVisible/.test(f.message)).length, 1);
  // 준비.json 판에서 읽은 플랫폼으로도 잡는다
  const 실제 = await P(편('p', { 패러디: true, 판: [{ 계정: 'lab-kh-tiktok' }] }, { '게시/패러디권리.json': meta() }));
  assert.ok(실제.some((f) => f.code === 'parody-rights-5' && /실제 게시 판\(tiktok\)/.test(f.message)), codes(실제));
});

test('r3 GA4: 판의 해시태그(배열 · 문자열)와 블로그 원고도 2층 · 3층 · 널 문자로 본다', async () => {
  const b = 편('p', { 패러디: true }, { '게시/패러디권리.json': goodMeta() });
  const tag = (hashtags) => P(b, { plates: [{ index: 0, account: 'a', platform: 'youtube', texts: { hashtags } }] });
  assert.deepEqual(await tag(['#신메뉴', '편의점']), []);
  for (const [값, 자리, code] of [[['#신메뉴', '#오징어게임'], 'hashtags[1]', 2], [['btscover'], 'hashtags[0]', 2], ['#신메뉴 #오징어게임', 'hashtags', 2], [['#Seedance'], 'hashtags[0]', 3], [['도시\u0000락'], 'hashtags[0]', 2]]) {
    const r = await tag(값);
    assert.deepEqual([...new Set(codes(r))], [`${FIX}:parody-rights-${code}`], JSON.stringify(값));
    assert.ok(r.every((f) => f.message.includes(`판(a):${자리}:`)), r[0].message);
  }
  for (const 값 of [[3], [null], { a: 1 }]) assert.deepEqual(codes(await tag(값)), invalP, JSON.stringify(값));
  // 블로그 원고 — 제목 앞 메모는 올라가지 않는 글이라 보지 않는다
  const 글 = (body) => P(편('p', { 패러디: true, 판: [{ 계정: 블로그계정, 파일: '게시/글.md' }] }, { '게시/패러디권리.json': goodMeta(), ...(body === undefined ? {} : { '게시/글.md': body }) }));
  const 원고 = (본문, 앞 = '') => `${앞}**제목**\n\n편의점 신메뉴\n\n**본문**\n\n${본문}\n`;
  assert.deepEqual(await 글(원고('도시락이 맛있었어요.', '> 그림은 Seedance로 만들었다\n\n')), []);
  for (const [본문, code] of [['오징어 게임을 따라 했어요', 2], ['Seedance로 만들었어요', 3], ['도시\u0000락', 2]]) {
    const r = await 글(원고(본문));
    assert.deepEqual([...new Set(codes(r))], [`${FIX}:parody-rights-${code}`], 본문);
    assert.ok(r.every((f) => f.message.includes(`판(${블로그계정}):article:`)), r[0].message);
  }
  assert.ok(codes(await 글('**태그**\n\n#오징어게임\n\n' + 원고('도시락'))).includes(`${FIX}:parody-rights-2`), '제목보다 앞에 둔 태그 칸');
  assert.deepEqual(codes(await 글()), invalP, '원고 없음');
  assert.deepEqual(codes(await 글(Buffer.from([0xc0, 0xaf]))), invalP, 'UTF-8 아님');
  const 밖 = path.join(TMP, '고객A_블로그.md');
  fs.writeFileSync(밖, 원고('도시락'));
  const r = await P(b, { plates: [{ index: 0, blog: true, platform: 'naver-blog', article: 밖, texts: {} }] });
  assert.deepEqual(codes(r), invalP);
  assert.match(r[0].message, /편 폴더 밖/);
  assert.doesNotMatch(r[0].message, /고객A/);
});

test('r3 GA6: 고객 자산은 SYNK 자체 채널에서 막고 고객사 캠페인 편에서만 통과한다', async () => {
  const boundary = `${FIX}:artist-rights-ownership-boundary`;
  const unknown = `${FIX}:artist-rights-unknown`;
  for (const [name, 브랜드] of [['x', 'LAB'], ['x', 'PULSE'], ['x', 'synkbrief'], ['x', 'yuhobuilds'], ['LAB_x'], ['PULSE_x'], ['ORIG5_x'], ['synkbrief_x'], ['yuhobuilds_x'], ['LAB_x', '고객사']]) {
    for (const 선언 of [{ 고객자산: true }, { 인물권리: { 소유: 'CLIENT_ASSET' } }, { 인물권리: { 고객자산: true } }]) {
      assert.ok(codes(await A(편(name, { 브랜드, ...선언 }))).includes(boundary), `${name} ${브랜드} ${JSON.stringify(선언)}`);
      assert.deepEqual(codes(await A(편(name, { 브랜드, ...선언, 출연멤버: '빵집곰' }))), [boundary, unknown]);
    }
    assert.deepEqual(codes(await A(편(name, { 브랜드, 출연멤버: '빵집곰' }))), [unknown]);
  }
  for (const 선언 of [{ 고객자산: true }, { 인물권리: { 소유: 'CLIENT_ASSET' } }, { 인물권리: { 고객자산: true } }]) {
    assert.deepEqual(await A(편('CLIENT_빵집_20261210', { 브랜드: '고객사', ...선언, 출연모델: '빵집곰' })), [], JSON.stringify(선언));
    assert.deepEqual(codes(await A(편('CLIENT_빵집_20261210', { 브랜드: '고객사', ...선언, 출연모델: ['빵집곰', 'F09'] }))), [`${FIX}:artist-rights-retired`]);
  }
});

test('r3 GA7: 거부한 경로는 파일 이름 조각도 오류 글 · 검사 기록에 남지 않는다', async () => {
  const 숨길것 = /Test|User|고객A|계약/;
  for (const p of ['C:\\Users\\Test User\\고객A\\고객A_계약.json', 'C:고객A_계약.json', '/home/Test User/고객A_계약.json', '../../고객A/고객A_계약.json']) {
    for (const prep of [{ 패러디권리: p }, { 패러디권리: goodMeta(), 패러디자막: p }, { 패러디권리: goodMeta(), 패러디추가차단: p }]) {
      const r = await P(편('p', prep));
      assert.deepEqual(codes(r), invalP, p);
      assert.doesNotMatch(r[0].message, 숨길것);
      assert.match(r[0].message, /경로는 편 폴더 기준 상대 경로여야 한다$|경로가 편 폴더 밖을 가리킨다$/);
    }
  }
  const { record } = await 검사.run(격리편('LAB_x', { 브랜드: 'LAB', 슬롯: 내일모레, 원본없음: '시험 편', 판: [], 패러디권리: 'C:\\Users\\Test User\\고객A\\고객A_계약.json' }).dir, RUN);
  assert.match(record.고칠것.join('\n'), /패러디권리 메타 경로는/);
  assert.doesNotMatch(JSON.stringify(record), 숨길것);
});

// ── 7. 설계 검토 r4(소유권 단일 판정 · 채널 판별) 회귀 ───────────

const missC = `${FIX}:artist-rights-cast-missing`;
const unknownC = `${FIX}:artist-rights-unknown`;
const boundC = `${FIX}:artist-rights-ownership-boundary`;
const retiredC = `${FIX}:artist-rights-retired`;

test('r4 GA1 · GA3 · GA4: 고객사 편도 「인물권리」를 적고 출연을 비우면 고칠 것, 안 적었으면 통과', async () => {
  const r = await A(편('CLIENT_빵집', { 고객자산: true, 인물권리: {} }));
  assert.deepEqual(codes(r), [missC]);
  assert.match(r[0].message, /고객사 편에서 「인물권리」를 적었으므로 .*고객 마스코트/);
  const s = await A(편('CLIENT_빵집', { 고객자산: true }), { strictArtistRights: true });
  assert.deepEqual(codes(s), [missC]);
  assert.match(s[0].message, /엄격 모드라 .*고객 마스코트/);
  for (const prep of [{ 고객자산: true }, { 고객자산: true, 인물권리: null }, { 고객자산: false }]) assert.deepEqual(await A(편('CLIENT_빵집', prep)), [], JSON.stringify(prep));
});

test('r4 GA2: 소유권 세 칸이 어긋나거나 꼴이 틀리면 invalid-cast를 내고 SYNK 기준으로 본다', async () => {
  for (const prep of [
    { 인물권리: { 소유: 'SYNK_IP', 고객자산: true } }, { 인물권리: { 소유: 'CLIENT_ASSET', 고객자산: false } },
    { 고객자산: false, 인물권리: { 소유: 'CLIENT_ASSET' } }, { 고객자산: true, 인물권리: { 고객자산: false } }, { 고객자산: true, 인물권리: { 소유: 'SYNK_IP' } },
  ]) {
    const r = await A(편('CLIENT_빵집', { 출연모델: '빵집곰', ...prep }));
    assert.deepEqual(codes(r).sort(), [invalC, unknownC], JSON.stringify(prep));
    assert.match(r.find((f) => codes([f])[0] === invalC).message, /서로 어긋난다/);
  }
  for (const 고객자산 of ['true', 'yes', '', null, 0, 1, {}, []]) {
    const r = await A(편('CLIENT_빵집', { 고객자산 }));
    assert.deepEqual(codes(r), [invalC], JSON.stringify(고객자산));
    assert.match(r[0].message, /^「고객자산」은 true나 false여야 한다\(/);
    for (const name of ['CLIENT_빵집', 'PULSE_x']) assert.deepEqual(codes(await A(편(name, { 고객자산, 출연모델: 'M03' }))), [invalC], name);
  }
  // 멀쩡한 고객 선언이 함께 있어도 꼴 오류가 있으면 고객사 편으로 쳐 주지 않는다
  assert.deepEqual(codes(await A(편('CLIENT_빵집', { 고객자산: 'yes', 출연모델: '빵집곰', 인물권리: { 소유: 'CLIENT_ASSET' } }))).sort(), [invalC, unknownC]);
  // 선언이 어긋나도 SYNK 채널 경계 위반을 함께 낸다
  assert.deepEqual(codes(await A(편('PULSE_x', { 고객자산: true, 출연모델: 'M03', 인물권리: { 소유: 'SYNK_IP' } }))), [invalC, boundC]);
  assert.deepEqual(권리.소유권판정({ 고객자산: true, 인물권리: { 소유: 'CLIENT_ASSET', 고객자산: true } }), { client: true, synk: false, errors: [] });
  assert.deepEqual(권리.소유권판정({ 인물권리: null }), { client: false, synk: false, errors: [] });
});

test('r4: 자체 채널은 브랜드 · 폴더 · 게시 판 계정을 대소문자 없이 본다', async () => {
  const 고객 = { 고객자산: true, 출연모델: '빵집곰' };
  for (const 브랜드 of ['pulse', 'Pulse', ' PULSE ', 'lab', 'LAB', 'SynkBrief', 'yuhokorean', 'SHIFT', 'synk', 'Solio']) assert.deepEqual(codes(await A(편('일반_x', { ...고객, 브랜드 }))), [boundC, unknownC], 브랜드);
  for (const name of ['pulse_x', 'orig5_x', 'lab_x', 'SYNKBRIEF_x', 'yuhokorean_x', 'shift_x', 'synk_x', 'Solio_x']) assert.deepEqual(codes(await A(편(name, 고객))), [boundC, unknownC], name);
  for (const 계정 of ['lab-kh-tiktok', 'LAB-kh-tiktok', ' pulse-youtube ', 'orig5-x', 'yuho-linkedin-primary', 'synklab-substack', 'politics-youtube', 'solio-tistory', 'shift-kakao']) {
    assert.deepEqual(codes(await A(편('가게_x', { ...고객, 판: [{ 계정 }] }))), [boundC, unknownC], 계정);
    assert.deepEqual(codes(await A(편('가게_x', 고객), { plates: [{ account: 계정 }] })), [boundC, unknownC], 계정);
  }
  assert.deepEqual(await A(편('가게_x', { ...고객, 판: [{ 계정: 'bakery-instagram' }] })), []);
  // 계정표에 있는 계정은 이름 앞머리가 달라도 SYNK 채널이다(물려받은 이름은 계정이 아니다)
  const b = 편('가게_x', { ...고객, 판: [{ 계정: 'new-channel' }] });
  assert.deepEqual(codes(await A({ ...b, accounts: { 'new-channel': {} } })), [boundC, unknownC]);
  assert.deepEqual(await A({ ...편('가게_x', { ...고객, 판: [{ 계정: 'constructor' }] }), accounts: {} }), []);
  // 판 꼴이 틀려도 던지지 않는다
  for (const 판 of [null, '글', 3, {}, [null, 3, 'lab-x', [], {}, { 계정: 3 }, { 계정: null }]]) assert.deepEqual(await A(편('가게_x', { ...고객, 판 }), { plates: 판 }), [], JSON.stringify(판));
  for (const 브랜드 of [null, 3, {}, ['PULSE']]) assert.deepEqual(await A(편('가게_x', { ...고객, 브랜드 })), []);
  // PULSE · ORIG5 계정에 올리는 편은 출연을 안 적어도 관문이 켜지고, LAB · yuhobuilds 계정은 켜지 않는다
  assert.deepEqual(codes(await A(편('x', { 판: [{ 계정: 'pulse-youtube' }] }))), [`${LOOK}:artist-rights-cast-missing`]);
  assert.deepEqual(codes(await A(편('x', { 브랜드: 'pulse' }))), [`${LOOK}:artist-rights-cast-missing`]);
  for (const 계정 of ['lab-ca-youtube', 'yuhobuilds-x']) assert.deepEqual(await A(편('x', { 판: [{ 계정 }] })), [], 계정);
});

test('r4: 고객자산 5 × 인물권리 17 × 출연 5 × 채널 2 × 엄격 2 = 1,700개 조합이 8규칙과 모두 일치한다', async () => {
  // 선언마다 [값, 고객 신호, SYNK 신호, 꼴 오류 수]를 손으로 적는다 — 구현의 판정 함수를 기대값에 쓰지 않는다
  const 고객자산들 = [[undefined, 0, 0, 0], [true, 1, 0, 0], [false, 0, 1, 0], ['yes', 0, 0, 1], [null, 0, 0, 1]];
  const 권리들 = [
    [undefined, 0, 0, 0], [null, 0, 0, 0], [{}, 0, 0, 0],
    [{ 고객자산: true }, 1, 0, 0], [{ 고객자산: false }, 0, 1, 0], [{ 고객자산: 'yes' }, 0, 0, 1],
    [{ 소유: 'CLIENT_ASSET' }, 1, 0, 0], [{ 소유: 'SYNK_IP' }, 0, 1, 0], [{ 소유: 'OTHER' }, 0, 0, 1],
    [{ 소유: 'CLIENT_ASSET', 고객자산: true }, 1, 0, 0], [{ 소유: 'CLIENT_ASSET', 고객자산: false }, 1, 1, 0], [{ 소유: 'CLIENT_ASSET', 고객자산: 'yes' }, 1, 0, 1],
    [{ 소유: 'SYNK_IP', 고객자산: true }, 1, 1, 0], [{ 소유: 'SYNK_IP', 고객자산: false }, 0, 1, 0], [{ 소유: 'SYNK_IP', 고객자산: 'yes' }, 0, 1, 1],
    [{ 소유: 'OTHER', 고객자산: true }, 1, 0, 1], [{ 소유: 'OTHER', 고객자산: 'yes' }, 0, 0, 2],
  ];
  const 출연들 = [[undefined, 0, 0, 0], ['빵집곰', 1, 1, 0], ['M03', 1, 0, 0], ['F09', 1, 0, 1], [['빵집곰', 'F09'], 2, 1, 1]]; // [값, 토큰 수, 미등록, 퇴역]
  // 세 정본 파일을 조합마다 다시 읽지 않게 시험 동안 한 번 읽은 내용을 다시 쓴다
  const real = fs.readFileSync;
  const 읽음 = new Map();
  fs.readFileSync = (f, ...a) => {
    if (a.length || !/(?:ip-rights-ledger|catalog|roster-v2)\.json$/.test(String(f))) return real(f, ...a);
    if (!읽음.has(f)) 읽음.set(f, real(f));
    return 읽음.get(f);
  };
  let n = 0;
  try {
    for (const [고객자산, c1, s1, e1] of 고객자산들) for (const [인물권리, c2, s2, e2] of 권리들) for (const [출연모델, 토큰, 미등록, 퇴역] of 출연들) {
      for (const 자체 of [false, true]) for (const 엄격 of [false, true]) {
        const prep = { 고객자산, 인물권리, 출연모델 };
        const r = await A({ dir: path.join(TMP, 자체 ? 'PULSE_조합' : 'CLIENT_조합'), repo: ROOT, prep }, { strictArtistRights: 엄격 });
        const client = c1 || c2;
        const 오류 = e1 + e2 + (client && (s1 || s2) ? 1 : 0);
        const 객체 = Boolean(인물권리);
        const want = [];
        if (토큰 || 객체 || client || 오류 || 자체) {
          const 고객편 = client && !오류 && !자체;
          for (let i = 0; i < 오류; i++) want.push(invalC);
          if (client && 자체) want.push(boundC);
          if (!토큰 && !오류) {
            if (엄격 || 객체) want.push(missC);
            else if (!고객편) want.push(`${LOOK}:artist-rights-cast-missing`);
          }
          if (미등록 && !고객편) want.push(unknownC);
          if (퇴역) want.push(retiredC);
        }
        assert.deepEqual(codes(r).sort(), want.sort(), `${JSON.stringify(prep)} 자체=${자체} 엄격=${엄격}`);
        n += 1;
      }
    }
  } finally { fs.readFileSync = real; }
  assert.equal(n, 1700);
});

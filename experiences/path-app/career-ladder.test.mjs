import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAREER_TRACKS, TRACK_IDS, RECORD_KEYS, RECORD_FIELDS, DEFAULT_RECORD_KEYS, LADDER_NOTICE, kiipFromTopik, diagnoseCareerLadder, buildCareerOnePager, hideContacts, normalizeLadder } from './career-ladder.mjs';
import { renderLadder, renderLadderEntry } from './career-ladder-ui.mjs';
import { createLadderController } from './career-ladder-app.mjs';

const pick = (input, trackId) => diagnoseCareerLadder({ ...input, trackId }).selected;
const keys = (list) => list.map((r) => r.key);

test('TOPIK과 KIIP 연계표', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => kiipFromTopik(n).stage), [2, 3, 4, 5, 5, 5]);
  assert.equal(kiipFromTopik(0).needsAssessment, true); assert.equal(kiipFromTopik('3').stage, 4);
  for (const bad of [7, -1, 2.5, 'x', null, undefined]) assert.equal(kiipFromTopik(bad).stage, null);
});
test('다섯 길의 숫자는 근거 문서와 같다', () => {
  assert.deepEqual(TRACK_IDS, ['care-e72', 'mfg-e74', 'region-f2r', 'tech-e71', 'grad-d10']);
  const n = Object.fromEntries(CAREER_TRACKS.map((t) => [t.id, [t.shortage?.value ?? null, t.wage?.manwon ?? null]]));
  assert.deepEqual(n, { 'care-e72': [222200, 2589], 'mfg-e74': [253400, 2600], 'region-f2r': [null, null], 'tech-e71': [70200, 3112], 'grad-d10': [null, null] });
});
test('한국어 문턱: 돌봄 3급, 숙련 2급부터 점수, 지역 3급, D-10 4급', () => {
  for (const id of ['care-e72', 'region-f2r']) {
    assert.ok(keys(pick({ topik: 2 }, id).gaps).includes('korean')); assert.ok(keys(pick({ topik: 3 }, id).met).includes('korean')); assert.ok(keys(pick({ kiip: 3 }, id).met).includes('korean'));
  }
  const pts = (topik) => pick({ topik }, 'mfg-e74').met.find((r) => r.key === 'korean')?.ko;
  assert.deepEqual([1, 2, 3, 4, 6].map(pts), [undefined, '한국어 50점 (최소 50점)', '한국어 80점 (최소 50점)', '한국어 120점 (최소 50점)', '한국어 120점 (최소 50점)']);
  assert.ok(keys(pick({ topik: 3 }, 'grad-d10').gaps).includes('korean')); assert.ok(keys(pick({ topik: 4 }, 'grad-d10').met).includes('korean'));
  assert.ok(!keys(pick({ topik: 1 }, 'tech-e71').gaps).includes('korean'), 'E-7-1 한국어는 권장이라 남은 칸에 넣지 않는다');
});
test('체류와 학위: 모르면 확인할 칸, 국내 학위가 아니면 남은 칸', () => {
  const d = (x) => pick({ stage: 'd2', topik: 4, ...x }, 'care-e72');
  assert.equal(d({ degree: 'associate' }).gaps.find((r) => r.key === 'degree').status, 'check');
  assert.equal(d({ degree: 'bachelor', degreePlace: 'abroad' }).gaps.find((r) => r.key === 'degree').status, 'need');
  assert.deepEqual(keys(d({ degree: 'associate', degreePlace: 'kr' }).met), ['stage', 'korean', 'degree']);
  assert.ok(keys(pick({ stage: 'f' }, 'care-e72').gaps).includes('stage'), 'F 계열은 E-7-2 전환 대상 칸이 아니다');
  assert.match(pick({ stage: 'e9' }, 'region-f2r').gaps.find((r) => r.key === 'stage').ko, /^E-9·E-10은 바로 신청할 수 없고 .*H-2는 지자체 공고/);
  assert.ok(pick({ stage: 'd2', topik: 6, degree: 'master', degreePlace: 'kr' }, 'grad-d10').gaps.length > 0, '3년은 본인이 확인한다');
});
test('틀린 값은 고쳐 읽고, 어떤 조합도 던지거나 빈 다음 걸음을 내지 않는다', () => {
  assert.deepEqual(normalizeLadder({ stage: '<x>', topik: 9, kiip: '7', degree: 1, trackId: 'x' }), { stage: null, topik: null, kiip: null, degree: null, degreePlace: null, trackId: 'care-e72' });
  diagnoseCareerLadder(null);
  for (const stage of [null, 'abroad', 'd4', 'd2', 'd10', 'e9', 'e7', 'f', 'other']) for (const topik of [null, 0, 2, 4]) for (const degree of [null, 'high', 'associate', 'bachelor', 'master']) for (const degreePlace of [null, 'kr', 'abroad']) {
    for (const t of diagnoseCareerLadder({ stage, topik, degree, degreePlace }).tracks) { assert.ok(t.next.ko && t.next.en && (t.next.url || t.next.page)); assert.equal(t.metCount + t.gaps.length, t.totalCount); }
  }
});
test('내 기록: 고른 항목만, 정해진 칸만, 연락처와 번호는 가린다', () => {
  const r = { name: '마린', nationality: '몽골', stage: 'd2', topik: 4, targetTrack: 'care-e72', date: '2026-12-04', phone: '010-1234-5678', email: 'a@b.co', practiceNote: '연락 010-1234-5678 a@b.co 여권 M12345678 등록 900101-5123456' }; // 공개허용: 가림 기능 시험용 가짜 번호
  const p = buildCareerOnePager(r, ['topik', 'phone', 'email', 'practiceNote'], 'ko');
  assert.deepEqual(p.rows.map((x) => x.key), ['topik', 'practiceNote']);
  assert.doesNotMatch(p.plainText, /마린|몽골|1234|a@b|900101/);
  assert.match(buildCareerOnePager(r, RECORD_KEYS, 'en').plainText, /Level 4/);
  assert.deepEqual(buildCareerOnePager(r, [], 'ko').rows, []);
  assert.deepEqual(buildCareerOnePager({}, RECORD_KEYS, 'ko').rows, []);
  assert.equal(hideContacts('2025-03-01 취득, 2024-2026 근무, +82 10 1234 5678'), '2025-03-01 취득, 2024-2026 근무, [가림]');
  assert.doesNotMatch(hideContacts('０１０１２３４５６７８'), /\d{4}/);
  assert.ok(!DEFAULT_RECORD_KEYS.includes('name') && !DEFAULT_RECORD_KEYS.includes('nationality'));
  assert.ok(!RECORD_FIELDS.some((f) => /phone|mail|passport/i.test(f.key)));
});
test('가리기: 연도가 든 전화번호와 여권번호는 가리고 홀로 선 날짜는 남긴다', () => {
  for (const s of ['010-2024-2025', '010 2024-2025', '+82 10-2024-2025', '010–2024–2025', 'M123A4567', 'M12345678', 'AB1234567', '010-2024-12-04', '2024-2026-1234', '900101-5123456']) assert.equal(hideContacts(s), '[가림]', s); // 공개허용: 가림 기능 시험용 가짜 번호
  for (const s of ['2024-2026 재학', '2026-12-04', '2026-12-04 2급 취득', 'TOPIK 4 2025-03-01', '2024.03-2026.02 근무', '2024 - 2026']) assert.equal(hideContacts(s), s);
  assert.equal(hideContacts('2024-2026 010-2024-2025'), '2024-2026 [가림]'); // 공개허용: 가림 기능 시험용 가짜 번호
  assert.equal(hideContacts('010-2024-2025 2024-2026'), '[가림] 2024-2026'); // 공개허용: 가림 기능 시험용 가짜 번호
});
test('가리기: 여러 나라 여권번호는 가리고 비자와 시험 코드는 남긴다', () => {
  for (const s of ['24AB01234', 'M12345678', 'AB123456', 'A123456789', 'M123A4567', 'AB12C3456', '1A2345678', '24ab01234']) assert.equal(hideContacts(`여권 ${s}번`), '여권 [가림]번', s);
  assert.equal(hideContacts('passportM123A4567'), 'passport[가림]');
  for (const s of ['E-7-2', 'D-2', 'D-10', 'F-2-R', 'TOPIK 4', 'TOPIK4', 'KIIP 4', 'E-7-4R와 D-4-3, E7, D10']) assert.equal(hideContacts(s), s);
});
test('가리기: 끝이 연도 같은 전화는 다 가리고 학점 · 기간 · 연도는 남긴다', () => {
  for (const s of ['010 5678 2012', '+82 10 1234 2015', '0082 10 1234 2015', '010 1234 5678 2012', '+82 10 2024-2026']) assert.equal(hideContacts(s), '[가림]', s); // 공개허용: 가림 기능 시험용 가짜 번호
  for (const s of ['학점 3.85/4.50 2025년 졸업', '2026.03~06', '(2025.05) (2026.01)', 'TOPIK 4급 2025.11 취득', '2026.03~06 인턴', '2026.03 ~ 2026.06 근무']) assert.equal(hideContacts(s), s);
  assert.equal(hideContacts('학점 3.85/4.50 010-1234-5678'), '학점 3.85/4.50 [가림]');
  assert.equal(hideContacts('2026.03~06 010 5678 2012'), '2026.03~06 [가림]'); // 공개허용: 가림 기능 시험용 가짜 번호
});
test('D-10은 KIIP 4단계로도 한국어 칸이 차고 TOPIK 4급을 또 묻지 않는다', () => {
  for (const kiip of [4, 5]) for (const topik of [null, 0, 2, 3]) {
    const s = pick({ kiip, topik }, 'grad-d10'), k = s.met.find((r) => r.key === 'korean');
    assert.match(k.ko, /KIIP 4단계 이수\(중간평가 합격\) 또는 사전평가 5단계 배정/); assert.match(k.en, /interim test passed/);
    assert.doesNotMatch(s.gaps.map((r) => r.ko).join(), /TOPIK/);
  }
  assert.ok(keys(pick({ kiip: 3 }, 'grad-d10').gaps).includes('korean'));
  assert.match(pick({}, 'grad-d10').track.facts[0].ko, /KIIP 4단계 이수\(중간평가 합격\), 사전평가 5단계 배정/);
});
test('권장 항목은 칸 수를 바꾸지 않고, E-7-4 체류는 비수도권 특례를 알린다', () => {
  const totals = { 'care-e72': 5, 'mfg-e74': 6, 'region-f2r': 5, 'tech-e71': 3, 'grad-d10': 4 };
  for (const topik of [null, 0, 2, 3, 4, 6]) for (const kiip of [null, 0, 4]) for (const degree of [null, 'high', 'bachelor']) for (const t of diagnoseCareerLadder({ topik, kiip, degree, stage: 'd2' }).tracks) assert.equal(t.totalCount, totals[t.id], t.id);
  const tech = pick({ topik: 4, stage: 'd2' }, 'tech-e71');
  assert.deepEqual([tech.metCount, tech.bonus.find((r) => r.key === 'korean').filled], [1, true]);
  assert.equal(pick({}, 'mfg-e74').gaps.find((r) => r.key === 'tenure').ko, '최근 10년 중 4년 이상 체류(비수도권 3년 이상 + 광역지자체 추천 포함), 지금 회사 1년 이상');
});
test('고르기 전에는 칸 수를 내지 않고, 하나라도 고르면 낸다', () => {
  const show = (x, lang = 'ko', more = {}) => renderLadder({ lang, input: normalizeLadder(x), keys: ['stage', 'degree'], record: { ...x, date: '2026-12-04' }, ...more });
  for (const trackId of TRACK_IDS) {
    const html = show({ trackId });
    assert.doesNotMatch(html, /sx-big|\d \/ \d칸|확인할 칸<|채울 칸|id="cl-next"/); assert.match(html, /위에서 현재 상태와 한국어 급수를 고르면 다섯 길의 남은 칸을 바로 계산해요\.</);
  }
  for (const x of [{ stage: 'd2' }, { topik: 0 }, { kiip: 0 }, { degree: 'high' }]) assert.match(show(x), /class="sx-big"/);
  assert.equal(show({ stage: 'd2' }).match(/위에서 고르면 표시돼요/g).length, 1, '학력만 비어 있다');
  assert.equal(show({}).match(/위에서 고르면 표시돼요/g).length, 2);
});
test('이름과 글: 학력 단추, KIIP 이수, 입구와 작성일', () => {
  const html = renderLadder({ lang: 'ko', input: normalizeLadder({}), keys: [], record: { date: '2026-12-04' } }), en = renderLadder({ lang: 'en', input: normalizeLadder({}), keys: [], record: { date: '2026-12-04' } });
  for (const h of [html, en]) {
    assert.doesNotMatch(h, /id="cl-degree-\w+"[^>]*aria-label/);
    // 보이는 글자가 접근 이름에 들어 있다(WCAG 2.5.3).
    for (const [, name, text] of h.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>([^<]+)</g)) assert.ok(name.includes(text), `${name} / ${text}`);
  }
  assert.match(html, /사회통합프로그램\(KIIP\) 이수 단계</); assert.match(html, /KIIP 이수로 세지 않아요/); assert.match(html, /KIIP 이수 점수와 별개예요/);
  assert.match(en, />TOPIK level \(within 2 yrs\)</); assert.match(en, />KIIP completed level</);
  assert.match(html, /작성일 2026-12-04/); assert.doesNotMatch(html + en, /PATH-2026|진단|which visas fit/);
  assert.match(renderLadderEntry({ lang: 'ko' }), /일자리까지 남은 칸 · 내 기록 한 장/);
});
test('계정을 확인하는 중에는 임시 자료 초기화가 계정 값을 지우지 않는다', () => {
  let id = 'a';
  const ctl = createLadderController({ root: { querySelector: () => null }, session: { status: () => ({ accountId: id }) }, signedOut: () => false, render() {}, go() {}, say() {}, lang: () => 'ko', today: () => '2026-12-04', copy: async () => {}, print() {} });
  ctl.actions.ladderSet({ id: 'x', dataset: { key: 'topik', value: '4' } });
  id = null; ctl.clearGuest(); id = 'a';
  assert.match(ctl.page(), /id="cl-topik-4"[^>]*aria-pressed="true"/);
});
test('모르는 요건은 단정하지 않고 확인할 칸으로 둔다', () => {
  const st = (input, id, key) => [...pick(input, id).met, ...pick(input, id).gaps].find((r) => r.key === key);
  for (const id of ['care-e72', 'region-f2r', 'mfg-e74', 'grad-d10']) assert.equal(st({ topik: 0, kiip: 0 }, id, 'korean').status, 'check', id);
  assert.match(st({ topik: 0, kiip: 0 }, 'care-e72', 'korean').ko, /사전평가 4단계 배정/);
  assert.equal(st({ topik: 1 }, 'mfg-e74', 'korean').status, 'check');
  assert.match(CAREER_TRACKS[1].facts.map((f) => f.ko).join(), /한국어 요건은 바뀔 수 있어요\. 신청하기 전에 하이코리아에서 최신 기준을 확인하세요\./);
  // E-7-4 한국어 유예처럼 끝나는 날이 있는 안내는 화면에 적지 않는다. 적어 두면 그날 뒤로 지난 말이 된다.
  for (const x of [{}, { topik: 0, kiip: 0 }, { topik: 1 }, { topik: 3 }]) {
    const r = st(x, 'mfg-e74', 'korean');
    assert.doesNotMatch(JSON.stringify([CAREER_TRACKS[1].facts, r]), /유예|2026년 12월|grace period|December 2026/);
    if (r.status === 'check') { assert.match(r.ko, /\(신청 전에 하이코리아에서 최신 요건을 보세요\)$/); assert.match(r.en, /\(see the latest rules on HiKorea before you apply\)$/); }
  }
  const kr = st({ degree: 'bachelor', degreePlace: 'kr' }, 'region-f2r', 'degree');
  assert.equal(kr.status, 'check'); assert.match(kr.ko, /2년 이상 체류/);
  for (const degree of ['high', 'associate']) assert.equal(st({ degree, degreePlace: 'abroad' }, 'tech-e71', 'degree').status, 'check');
  assert.match(st({ degree: 'high' }, 'tech-e71', 'degree').ko, /경력 5년 이상/);
  assert.equal(st({ degree: 'bachelor', degreePlace: 'abroad' }, 'grad-d10', 'degree').status, 'check');
  assert.match(st({}, 'grad-d10', 'within3').ko, /졸업 3년 이내/);
});
test('주인: 손님 값은 로그인한 계정이 잇고, 확인 실패에는 가리고, 다른 계정과 로그아웃에는 비운다', () => {
  let id = null, out = false;
  const ctl = createLadderController({ root: { querySelector: () => null }, session: { status: () => ({ accountId: id }) }, signedOut: () => out, render() {}, go() {}, say() {}, lang: () => 'ko', today: () => '2026-12-04', copy: async () => {}, print() {} });
  const set = () => ctl.actions.ladderSet({ id: 'x', dataset: { key: 'topik', value: '4' } });
  const on = () => /id="cl-topik-4"[^>]*aria-pressed="true"/.test(ctl.page());
  set(); id = 'a'; ctl.sync(); assert.ok(on(), '이어받는다');
  ctl.clearGuest(); assert.ok(on(), '계정 값은 남긴다');
  id = null; ctl.sync(); assert.match(ctl.page(), /계정을 확인하는 중/); assert.ok(!on());
  id = 'a'; ctl.sync(); assert.ok(on(), '같은 계정이면 다시 보인다');
  id = 'b'; ctl.sync(); assert.ok(!on());
  set(); id = null; out = true; assert.equal(ctl.sync(), true); assert.ok(!on());
  set(); ctl.clearGuest(); assert.ok(!on(), '손님 값은 비운다');
});
test('화면: 두 말, 인라인 스타일 없음, 이스케이프, 보장 문구 없음', () => {
  for (const lang of ['ko', 'en']) for (const trackId of TRACK_IDS) {
    const input = { stage: 'd2', topik: 3, kiip: 3, degree: 'associate', degreePlace: 'kr', trackId };
    const html = renderLadder({ lang, input, keys: [...RECORD_KEYS], note: 'copyFail', record: { ...input, targetTrack: trackId, name: '"><img src=x>', practiceNote: '</textarea><script>', date: '2026-12-04' } }) + renderLadderEntry({ lang });
    assert.doesNotMatch(html, /\sstyle=|undefined|NaN|\[object|<script|<img/);
    assert.ok(html.includes(LADDER_NOTICE[lang])); assert.doesNotMatch(html, /보장|승인됩니다|합격 가능|guarantee|Claude|ChatGPT|GPT|Gemini/i);
    if (lang === 'en') assert.doesNotMatch(html, /[가-힣]/);
  }
});
test('가리기: 가운뎃점 전화번호는 가리고 한국어 날짜는 남긴다', () => {
  for (const d of ['·', '•', '・', '･', ' · ']) assert.equal(hideContacts(`연락 ${['010', '1234', '5678'].join(d)} 로`), '연락 [가림] 로', d);
  for (const s of ['010·2024·2025', '82·10·2024·2025', '010-1234·5678', '010. 1234. 5678']) assert.equal(hideContacts(s), '[가림]', s);
  for (const s of ['2025. 12. 04. 교육 수료', '2025. 12. 4.(목) 수료', '2025. 12. 04. ~ 2026. 01. 05. 교육', '2025. 12. ~ 2026. 03. 인턴', '2025. 12. 04. 2026. 01. 05.', 'TOPIK 4 2025. 12. 04.', 'TOPIK 4 · 2025.11.03', '2023·2024·2025년', '2025.11 · 2026.03', '2024-2026 · 3.85/4.50']) assert.equal(hideContacts(s), s, s);
  assert.equal(hideContacts('2025. 12. 04. 010·1234·5678'), '2025. 12. 04. [가림]');
  assert.equal(hideContacts('010-1234-5678 2025. 12. 04.'), '[가림] 2025. 12. 04.');
  assert.equal(hideContacts('여권 M12345678 M12345679'), '여권 [가림] [가림]');
});
test('정규식 뒤보기를 쓰지 않는다(옛 iOS Safari)', () => {
  for (const f of ['career-ladder.mjs', 'career-ladder-ui.mjs', 'career-ladder-app.mjs', 'settle-90d.mjs', 'settle-90d-ui.mjs']) assert.ok(!readFileSync(new URL(f, import.meta.url), 'utf8').includes('(?' + '<'), f);
});
test('D-10: 국외 학위와 모르는 학위는 면제 급수를, 유학(D-2)은 졸업 요건을 확인할 칸으로 둔다', () => {
  const row = (x, key) => { const s = pick(x, 'grad-d10'); return [...s.met, ...s.gaps].find((r) => r.key === key); };
  for (const x of [{ topik: 3 }, { topik: 3, degree: 'bachelor', degreePlace: 'abroad' }, { topik: 4, degree: 'bachelor', degreePlace: 'abroad' }, { topik: 2, stage: 'd2', degree: 'bachelor' }]) {
    const r = row(x, 'korean');
    assert.deepEqual([r.status, r.ko], ['check', '국내 대학 졸업자 점수제 면제: TOPIK 4급 또는 KIIP 4단계(국외 학위는 일반 점수표 확인)']);
    assert.equal(r.en, 'Points exemption (Korean uni graduates): TOPIK 4 or KIIP 4 (foreign degrees follow the general points table)');
  }
  assert.equal(row({ topik: 3, degree: 'associate', degreePlace: 'kr' }, 'korean').status, 'need');
  assert.deepEqual(['d10', 'd2', 'f'].map((stage) => row({ stage }, 'stage').status), ['met', 'check', 'need']);
  assert.deepEqual([row({ stage: 'd2' }, 'stage').ko, row({ stage: 'd2' }, 'stage').en], ['유학(D-2) 상태 — 졸업 예정·졸업 요건 확인', 'D-2 student — confirm graduation eligibility']);
});
test('F-2-R은 H-2를 E-9처럼 단정하지 않고, 남은 급수는 급과 단계를 함께 적는다', () => {
  const r = pick({ stage: 'e9' }, 'region-f2r').gaps.find((x) => x.key === 'stage');
  assert.equal(r.status, 'check'); assert.match(r.en, /For H-2, check local government eligibility notices\./);
  assert.equal(pick({ topik: 2 }, 'care-e72').gaps.find((x) => x.key === 'korean').ko, 'TOPIK 3급 또는 KIIP 3단계 (지금보다 1급·단계 더 필요)');
});
test('희망 분야는 직접 고를 때만 나오고 비자 길 탭과 이어지지 않으며, 돌아가기는 연 탭을 따른다', () => {
  let copied = '', from = 'explore';
  const ctl = createLadderController({ root: { querySelector: () => null }, session: { status: () => ({ accountId: null }) }, signedOut: () => false, render() {}, go() {}, say() {}, lang: () => 'ko', today: () => '2026-12-04', copy: async (x) => { copied = x; }, print() {}, from: () => from });
  const paper = () => ctl.page().match(/<article[^]*?<\/article>/)[0];
  const tab = (value) => ctl.actions.ladderSet({ id: 'x', dataset: { key: 'trackId', value } });
  assert.doesNotMatch(paper(), /희망 분야/); tab('mfg-e74'); assert.doesNotMatch(paper(), /희망 분야/);
  assert.match(ctl.page(), /<option value="">선택 안 함<\/option>/);
  ctl.actions.ladderCopy(); assert.doesNotMatch(copied, /희망 분야/);
  const choose = (value) => ctl.change({ value, dataset: { action: 'ladderTarget' } });
  choose('tech-e71'); tab('care-e72'); assert.match(paper(), /희망 분야<\/dt><dd>IT · 공학 전문인력 \(E-7-1\)/);
  choose(''); assert.doesNotMatch(paper(), /희망 분야/); choose('<x>'); assert.doesNotMatch(paper(), /희망 분야/);
  for (const [p, name] of [['today', '오늘'], ['explore', '찾기'], ['prepare', '준비'], ['x', '오늘']]) { from = p; assert.match(ctl.page(), new RegExp(`id="cl-back" data-action="nav" data-page="${p === 'x' ? 'today' : p}">.*?</svg>${name}<`)); }
});

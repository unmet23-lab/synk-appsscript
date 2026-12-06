import test from 'node:test';
import assert from 'node:assert/strict';
import { PROGRAM_DOCS, VISA_DOCS, DOC_STAGES, docsFor, visaFor, visaDocsFor, validateDocsData, deadlineDates } from './docs-data.mjs';
import { renderPath, renderPathCard, renderPathPick, pathTarget, pathPlanSay, stageCounts } from './path-ui.mjs';
import { allPosts, findDate } from './channel-data.mjs';
import { PROGRAMS, programsFor, programById } from './study-data.mjs';
import { createProfile, normalizeProfile, setTarget, toggleDoc, hasDoc, createProfileStore, MAX_DOCS, STUDY_KEY } from './study-profile.mjs';

const REAL = programsFor(PROGRAMS, true);
const ALL = allPosts(REAL);
const NOW = new Date('2026-11-22T12:00:00+09:00');
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const view = (profile, extra = {}) => ({ lang: 'ko', profile: normalizeProfile(profile), posts: ALL, programs: REAL, now: NOW, ...extra });
const memory = () => ({ data: {}, getItem(k) { return Object.hasOwn(this.data, k) ? this.data[k] : null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });
const withTarget = (id, fields = {}) => ({ ...createProfile(), target: id, ...fields });
const mongolianVisa = { admission: { nationality: 'MN', visaApplicationCountry: 'MN' } };

test('서류 자료: 실제 과정마다 출처와 확인한 날이 있고, 학부는 D-2 · 어학은 D-4-1 비자 묶음을 쓴다', () => {
  assert.equal(validateDocsData(PROGRAM_DOCS, VISA_DOCS, REAL.map((p) => p.id)), true);
  for (const p of REAL) {
    const set = docsFor(p, createProfile());
    assert.ok(set, `${p.id} has docs`);
    const base = VISA_DOCS[visaFor(p)];
    assert.equal(set.visa.id, base.id); assert.equal(set.visa.source, base.source); assert.equal(set.visa.rules, base.rules);
    assert.deepEqual(set.visa.docs.map((d) => d.id), base.docs.map((d) => d.id));
    assert.ok(set.all.every((d) => DOC_STAGES.includes(d.stage)));
    assert.ok(set.program.docs.every((d) => d.id.startsWith(p.id + '-')), '과정 서류 id는 과정 id로 시작');
  }
  assert.equal(visaFor(programById(REAL, 'jbnu-lang')), 'D-4-1');
  assert.equal(visaFor(programById(REAL, 'jj-ug')), 'D-2');
  assert.equal(docsFor(PROGRAMS.find((p) => p.example), createProfile()), null, '예시 과정은 서류가 없다');
});

test('접는 것은 출처가 「해당자만」 · 「가진 사람만」이라고 적은 서류뿐: 필수 어학 증빙은 급수 0이어도 보인다', () => {
  const zero = { ...createProfile(), topik: 0 };
  const jbnu = docsFor(programById(REAL, 'jbnu-ug'), zero);
  assert.ok(jbnu.mine.some((d) => d.id === 'jbnu-ug-language'), '전북대 학부 어학 증빙은 모두에게 필수');
  assert.ok(docsFor(programById(REAL, 'jj-ug'), zero).mine.some((d) => d.id === 'jj-ug-language'));
  for (const p of [zero, createProfile(), { ...createProfile(), topik: 4 }]) {
    assert.ok(docsFor(programById(REAL, 'wku-ug'), p).notMine.some((d) => d.id === 'wku-ug-language'), '원광대 학부 어학 증빙은 가진 사람만 내는 선택 서류라 늘 접힌다');
  }
  assert.deepEqual(jbnu.notMine.map((d) => d.id), ['jbnu-ug-arc', 'jbnu-ug-portfolio', 'visa-d2-crime', 'visa-d2-language']);
  assert.ok(jbnu.notMine.every((d) => d.only && d.only.cond.ko));
});

test('서류 기한의 날 id는 차수의 시작 날에 매달리고, 검사는 틀린 기한을 막는다', () => {
  assert.deepEqual(deadlineDates('jbnu-ug').map((d) => d.id), ['univ-jbnu-ug-2026-11-09-docs', 'univ-jbnu-ug-2026-11-09-originals']);
  assert.ok(deadlineDates('jj-ug').every((d) => d.kind === 'deadline' && d.docsDue === true));
  assert.deepEqual(deadlineDates('no-such'), []);
  const ug = PROGRAM_DOCS['jj-ug'];
  const bad = (deadlines) => ({ ...PROGRAM_DOCS, 'jj-ug': { ...ug, deadlines } });
  assert.throws(() => validateDocsData(bad([{ ...ug.deadlines[0], start: '2026-11-01' }]), VISA_DOCS), /deadline/, '차수 시작보다 앞선 기한');
  assert.throws(() => validateDocsData(bad([ug.deadlines[0], ug.deadlines[0]]), VISA_DOCS), /deadline/, '같은 차수 · 같은 종류가 둘');
  const noCond = { ...ug, docs: [{ ...ug.docs[0], only: {} }, ...ug.docs.slice(1)] };
  assert.throws(() => validateDocsData({ ...PROGRAM_DOCS, 'jj-ug': noCond }, VISA_DOCS), /only/, '접는 서류에는 원문 조건이 있어야 한다');
  assert.throws(() => validateDocsData({ ...PROGRAM_DOCS, 'jj-ug': { ...ug, id: 'docs-jbnu-ug' } }, VISA_DOCS), /source jj-ug/, '묶음 id는 만료 알림이 읽는 꼴');
  assert.deepEqual(Object.values(VISA_DOCS).map((v) => v.id), ['docs-visa-d2', 'docs-visa-d4-1']);
});

test('탭 저장: 과정 고르기 · 그만하기 · 바꾸기와 표시, 예순 개 한도, 옛 저장값', () => {
  let p = createProfile();
  p = setTarget(p, 'jbnu-ug').profile;
  assert.equal(p.target, 'jbnu-ug');
  let r = toggleDoc(p, 'jbnu-ug-passport', NOW);
  assert.equal(r.on, true);
  assert.equal(r.profile.docs[0].doneAt, NOW.toISOString());
  p = toggleDoc(r.profile, 'visa-d2-photo', NOW).profile;
  assert.equal(hasDoc(p, 'jbnu-ug-passport'), true);
  assert.equal(toggleDoc(p, 'jbnu-ug-passport', NOW).on, false, '다시 누르면 뺀다');
  const stop = setTarget(p, null);
  assert.equal(stop.profile.target, null);
  assert.equal(stop.profile.docs.length, 2, '그만해도 표시는 남는다');
  const keep = docsFor(programById(REAL, 'jj-ug'), p).all.map((d) => d.id);
  const sw = setTarget(p, 'jj-ug', keep);
  assert.equal(sw.dropped, 1, '새 과정에 없는 전북대 표시만 지운다');
  assert.deepEqual(sw.profile.docs.map((d) => d.id), ['visa-d2-photo'], '같은 비자 서류 표시는 이어진다');
  let full = createProfile();
  for (let i = 0; i < MAX_DOCS; i++) full = toggleDoc(full, `doc-${i}`, NOW).profile;
  assert.equal(toggleDoc(full, 'doc-x', NOW).full, true);
  assert.deepEqual(normalizeProfile({ v: 1, topik: 3 }).docs, [], '칸이 없던 옛 저장값');
  assert.equal(normalizeProfile({ v: 1, target: 'BAD ID', docs: [{ id: 'ok', doneAt: 'nope' }] }).target, null);
  assert.deepEqual(normalizeProfile({ v: 1, docs: [{ id: 'ok', doneAt: 'nope' }] }).docs, []);
  assert.throws(() => setTarget(createProfile(), 'BAD ID'), RangeError);
});

test('주인 규칙 그대로: 고른 과정만 있는 손님도 로그인하면 이어받고, 다른 계정이면 지운다', () => {
  const s = memory(), store = createProfileStore(s);
  store.set(setTarget(createProfile(), 'wku-ug').profile);
  store.setOwner('acct-1');
  assert.equal(JSON.parse(s.getItem(STUDY_KEY)).owner, 'acct-1');
  assert.equal(store.get().target, 'wku-ug');
  store.clear();
  assert.equal(s.getItem(STUDY_KEY), null);
});

test('내 길 화면: 고른 과정이 없으면 대학 탭으로, 있으면 세 묶음과 묶음마다의 진행 줄', () => {
  assert.match(textOf(renderPath(view(createProfile()))), /준비할 과정을 골라 주세요/);
  assert.match(renderPath(view(createProfile())), /data-action="nav" data-page="univ"/);
  const html = renderPath(view(withTarget('wku-ug', { docs: [{ id: 'wku-ug-forms', doneAt: NOW.toISOString() }] }), mongolianVisa)), text = textOf(html);
  assert.match(text, /준비 중인 과정/);
  assert.match(text, /원광대학교 학부/);
  for (const s of ['apply', 'admitted', 'visa']) assert.match(html, new RegExp(`id="sx-stage-${s}"`));
  assert.match(html, /<progress class="sx-prog" value="1" max="7"/, '원서 묶음 1/7(접힌 서류 3개는 세지 않는다)');
  assert.match(html, /aria-pressed="true" data-action="docToggle" data-id="wku-ug-forms"><span class="sx-on">[\s\S]*?<\/span>준비했어요<span class="sr-only"> 입학원서와 개인정보 동의서<\/span>/);
  assert.match(text, /대학에 물어볼 것/);
  assert.match(text, /요강 파일 이름에 「\(안\)」이 붙어 있어/);
  assert.match(text, /원광대 국제교류과\(063-850-5843/);
  const section = (s) => html.match(new RegExp(`<section class="sx-stage" aria-labelledby="sx-stage-${s}">[\\s\\S]*?</section>`))[0];
  assert.match(section('apply'), /<details class="sx-past sx-folded" data-fold="docs-apply"><summary>해당하는 사람만 내는 서류 3개<\/summary>[\s\S]*data-id="wku-ug-translator"/, '접힌 서류는 그 서류를 내는 묶음 안에 있다');
  assert.match(renderPath(view(withTarget('wku-ug', { docs: [{ id: 'wku-ug-arc', doneAt: NOW.toISOString() }] }))), /해당하는 사람만 내는 서류 3개 · 1개 표시<\/summary>/, '접힌 채로도 표시한 수가 보인다');
  assert.match(section('visa'), /해당하는 사람만 내는 서류 2개[\s\S]*data-id="visa-d2-crime"/);
  assert.doesNotMatch(section('apply'), /visa-d2-crime/);
  assert.match(section('visa'), /<b>KVAC에 물어볼 것<\/b> KVAC 누리집에는 재정능력 총액이 97만 원/, '비자 서류의 물음은 KVAC에 묻는다');
  assert.doesNotMatch(section('visa'), /대학에 물어볼 것/);
  assert.match(section('apply'), /<b>대학에 물어볼 것<\/b> [^<]*<\/p><\/div>/);
  assert.doesNotMatch(section('apply'), /KVAC에 물어볼 것/);
  assert.match(text, /날짜 조건 여권이 6개월 이상 남아 있어야 해요/);
  assert.match(text, /비자신청센터\(KVAC\)에 내요/);
  assert.match(text, /내가 표시한 것이에요\. 대학이나 비자신청센터\(KVAC\)가 확인한 것이 아니에요/);
  assert.match(text, /표시는 이 탭에만 있어요/);
  assert.match(html, /id="sx-dates-h"/, '과정의 날짜(원서 차수 · 서류 기한)를 함께 보인다');
  assert.match(textOf(renderPath(view(withTarget('wku-ug'), { persisted: false }))), /표시를 지금 화면에서만 기억해요/);
  assert.match(textOf(renderPath(view(withTarget('wku-ug'), { docFull: true }))), /표시가 예순 개라/);
});

test('접수가 끝나면 남은 서류 기한을 알리고, 접수 전과 접수 중에는 시작일과 마감일을 가른다', () => {
  const closed = textOf(renderPath(view(withTarget('jbnu-ug'))));
  assert.match(closed, /이번 원서 접수는 끝났어요\. 이 차수에 원서를 냈다면/);
  assert.match(closed, /이 차수에 원서를 냈다면 다음 기한을 챙겨 주세요\. 2차 서류 제출 마감\(2차 원서를 낸 사람만\) 11월 27일/);
  assert.match(textOf(renderPathCard(view(withTarget('jbnu-ug')))), /이미 원서를 냈다면 · 2차 서류 제출 마감/);
  assert.match(textOf(renderPathCard(view(withTarget('jj-ug')))), /다음: 2차 원서 접수 · 12월 1일 시작/);
  assert.match(textOf(renderPathCard(view(withTarget('jj-ug'), { now: new Date('2026-12-05T12:00:00+09:00') }))), /다음: 2차 원서 접수 · 12월 11일 마감/);
  assert.doesNotMatch(textOf(renderPath(view(withTarget('jj-ug')))), /이번 원서 접수는 끝났어요/);
});

test('다른 차수가 남아도 선택한 전주대 2차 서류 마감을 한국 마감일이 끝날 때까지 먼저 보여 준다', () => {
  const selected = now => view(withTarget('jj-ug'), { now: new Date(now), admission: { roundStart: '2026-12-01' } });
  const deadline = '2차 서류 도착 기한(2차 원서를 낸 사람만, 대학 도착 기준) 12월 18일';
  for (const now of ['2026-12-12T00:00:00+09:00', '2026-12-18T23:59:59+09:00']) {
    const v = selected(now);
    const html = renderPath(v);
    assert.ok(html.includes(`<span class="jb-due">${deadline}</span>`));
    assert.ok(html.includes(`다음 기한을 챙겨 주세요. ${deadline}</p>`));
    assert.ok(textOf(renderPathCard(v)).includes(deadline));
    assert.doesNotMatch(html, /다른 차수의 접수 기간도 살펴보세요/);
  }
  const ended = selected('2026-12-19T00:00:00+09:00');
  assert.match(renderPath(ended), /<span class="jb-due">선택한 차수 접수 끝남<\/span>/);
  assert.match(renderPath(ended), /다른 차수의 접수 기간도 살펴보세요/);
  assert.match(renderPathCard(ended), /선택한 차수 접수 끝남/);
  assert.ok(!renderPathCard(ended).includes(deadline));
});

test('차수를 고르지 않으면 앞 차수에 원서를 낸 학생의 남은 서류 기한도 보이고, 차수를 고르면 그 차수 일정만 보인다', () => {
  const now = new Date('2026-12-15T12:00:00+09:00');
  const docsId = 'univ-jj-ug-2026-12-01-docs';
  const label = '2차 서류 도착 기한(2차 원서를 낸 사람만, 대학 도착 기준)';
  const base = view(withTarget('jj-ug'), { now });
  const html = renderPath(base);
  assert.match(html, /data-action="dateIcs" data-id="univ-jj-ug-2027-01-04"/, '기본 차수는 3차 원서 접수');
  assert.match(textOf(html), /3차 원서 접수/);
  const [main, earlier] = html.split('<h3 class="sx-h" id="sx-dates-earlier-h" tabindex="-1">');
  assert.ok(earlier, '앞 차수의 남은 서류 기한을 따로 묶는다');
  assert.ok(!main.includes(docsId), '3차 일정 묶음에는 2차 서류 기한을 섞지 않는다');
  assert.match(earlier, /^이미 앞 차수에 원서를 냈다면 남은 서류 기한<\/h3>/);
  assert.ok(textOf(earlier).includes(label));
  assert.match(textOf(earlier), /12월 18일/);
  assert.match(earlier, new RegExp(`aria-pressed="false" data-action="dateToggle" data-id="${docsId}"`), '내 길에 넣기');
  assert.match(earlier, new RegExp(`data-action="dateIcs" data-id="${docsId}"`), '달력 파일');
  assert.equal(findDate(ALL, docsId)?.date.start, '2026-12-18', '두 단추가 찾는 날이 자료에 있다');
  assert.equal((html.match(/id="sx-dates-h"/g) || []).length, 1, '날짜 묶음 제목 id는 하나');
  assert.equal((html.match(/sx-store-line/g) || []).length, 1, '저장 안내는 한 번만');
  const marked = renderPath(view(withTarget('jj-ug', { dates: [{ id: docsId, start: '2026-12-18', end: '2026-12-18' }] }), { now }));
  assert.match(marked, new RegExp(`aria-pressed="true" data-action="dateToggle" data-id="${docsId}"`), '넣은 뒤에는 눌린 단추로 보인다');

  const third = renderPath(view(withTarget('jj-ug'), { now, admission: { roundStart: '2027-01-04' } }));
  assert.match(third, /data-action="dateIcs" data-id="univ-jj-ug-2027-01-04"/);
  assert.ok(!third.includes(docsId), '3차를 직접 고르면 2차 서류 기한은 빠진다');
  assert.ok(!third.includes('sx-dates-earlier-h'));
  const passed = renderPath(view(withTarget('jj-ug'), { now: new Date('2026-12-19T00:00:00+09:00') }));
  assert.ok(!passed.includes('sx-dates-earlier-h'), '2차 서류 기한이 지나면 묶음을 거둔다');

  const text = textOf(html);
  assert.match(text, /이미 원서를 냈다면 지원 차수에서 그 차수를 골라 주세요\. 그 차수의 일정만 볼 수 있어요\./);
  assert.match(text, /위에서 국적과 비자 신청 국가를 모두 몽골로 고르면 비자 서류도 함께 보여요\./);
  assert.doesNotMatch(textOf(renderPath(view(withTarget('jj-ug'), { now, ...mongolianVisa }))), /모두 몽골로 고르면/);
  const say = pathPlanSay(base);
  assert.match(say, /^다음: 3차 원서 접수 · 2027년 1월 4일 시작\./);
  assert.match(say, /앞 차수에 원서를 냈다면 챙길 서류 기한 1개도 함께 보여요\./);
  assert.match(say, /비자 서류는 국적과 비자 신청 국가를 모두 몽골로 고르면 보여요\./);
  assert.match(pathPlanSay(view(withTarget('jj-ug'), { now, ...mongolianVisa })), /비자 서류도 함께 보여요\./);
  assert.equal(pathPlanSay(view(createProfile())), '');
});

test('요강 출처 링크는 새 탭에서 열린다고 읽어 준다', () => {
  const html = renderPath(view(withTarget('jj-ug'), { now: new Date('2026-12-15T12:00:00+09:00') }));
  const blank = html.match(/<a [^>]*target="_blank"[^>]*>[\s\S]*?<\/a>/g) || [];
  assert.ok(blank.length > 0);
  for (const link of blank) assert.match(link, /<span class="sr-only"> \(새 탭에서 열림\)<\/span><\/a>$/, link);
  const en = renderPath(view(withTarget('jj-ug'), { lang: 'en', now: new Date('2026-12-15T12:00:00+09:00') }));
  assert.match(en, /Remaining document deadlines if you already applied in an earlier round<\/h3>/);
  assert.match(en, /<span class="sr-only"> \(opens in new tab\)<\/span><\/a>/);
});

test('원서 묶음을 다 표시하면 접힌 서류와 대학에 물어볼 것의 수를 함께 적는다', () => {
  const set = docsFor(programById(REAL, 'jbnu-ug'), createProfile());
  const docs = set.mine.filter((d) => d.stage === 'apply').map((d) => ({ id: d.id, doneAt: NOW.toISOString() }));
  const prof = withTarget('jbnu-ug', { docs });
  assert.deepEqual(stageCounts(set, prof).apply, { n: docs.length, total: docs.length });
  const text = textOf(renderPath(view(prof)));
  assert.match(text, /원서 서류를 다 표시했어요\. 해당하는 사람만 내는 서류 2개, 대학에 물어볼 것 3가지는 따로 확인하세요/);
});

test('영어 화면에는 요강의 한국어 서류 이름을 함께 보이고, 오늘 카드와 고르기 상자', () => {
  const en = renderPath(view(withTarget('jj-ug'), { lang: 'en' }));
  assert.match(en, /<small class="sx-doc-ko" lang="ko">면접 동영상<\/small>/);
  assert.match(textOf(en), /Application documents|With the application/);
  const card = textOf(renderPathCard(view(withTarget('jj-ug', { docs: [{ id: 'jj-ug-form', doneAt: NOW.toISOString() }] }))));
  assert.match(card, /내 길/);
  assert.match(card, /원서 서류 1\/7 표시/);
  assert.equal(renderPathCard(view(createProfile())), '');
  assert.equal(pathTarget(view(withTarget('example-a-ug'))), null, '예시나 없는 과정은 내 길이 없다');
  const pick = renderPathPick(view(withTarget('jj-ug')), programById(REAL, 'jj-ug'));
  assert.match(pick, /aria-pressed="true" data-action="pathPick" data-id="jj-ug"/);
  assert.match(pick, /data-page="prepare"/);
  assert.match(renderPathPick(view(createProfile()), programById(REAL, 'jbnu-lang')), /어학연수\(D-4-1\)/);
  assert.equal(renderPathPick(view(createProfile()), PROGRAMS.find((p) => p.example)), '');
});

test('내 길 머리 판(시안 B 마감, 11-30): 꼭 내는 서류 전체의 준비 수와 묶음마다의 칸', () => {
  const prof = withTarget('wku-ug', { docs: [{ id: 'wku-ug-forms', doneAt: NOW.toISOString() }] });
  const set = docsFor(programById(REAL, 'wku-ug'), createProfile()), c = stageCounts(set, normalizeProfile(prof));
  const total = set.mine.length;
  const html = renderPath(view(prof, mongolianVisa)), text = textOf(html);
  assert.match(text, new RegExp(`꼭 내는 서류 ${total}개 가운데 1개를 준비했어요`));
  const segs = html.match(/<div class="jb-segs" aria-hidden="true">([\s\S]*?)<\/div>/)[1];
  assert.equal((segs.match(/<i[ >]/g) || []).length, total, '칸 수는 꼭 내는 서류 수(접힌 서류는 세지 않는다)');
  assert.equal((segs.match(/is-on/g) || []).length, 1);
  assert.match(text, new RegExp(`원서와 함께 ${c.apply.n}/${c.apply.total} 합격 뒤 ${c.admitted.n}/${c.admitted.total} 비자 ${c.visa.n}/${c.visa.total}`));
  assert.match(html, /<li class="sx-docrow jb-doc is-on">/);
  assert.doesNotMatch(html, /\sstyle=|undefined|NaN/);
});

test('몽골에서 신청하는 몽골 국적 학생만 KVAC 서류를 보고 원래 표시를 이어간다', () => {
  const prof = withTarget('wku-ug', { docs: [{ id: 'visa-d2-photo', doneAt: NOW.toISOString() }] });
  for (const nationality of ['', 'MN', 'other']) {
    for (const visaApplicationCountry of ['', 'MN', 'other']) {
      const v = view(prof, { admission: { nationality, visaApplicationCountry } });
      const showVisa = nationality === 'MN' && visaApplicationCountry === 'MN';
      const html = renderPath(v);
      assert.equal(pathTarget(v).set.all.some(d => d.id === 'visa-d2-photo'), showVisa);
      assert.equal(html.includes('data-id="visa-d2-photo"'), showVisa);
      if (showVisa) assert.match(html, /aria-pressed="true" data-action="docToggle" data-id="visa-d2-photo"/);
      else assert.match(html, /data-action="docToggle" data-id="wku-ug-forms"/);
    }
  }
});

test('선택 차수에서만 원서와 대학 서류 기한을 찾고 개인 준비일을 따로 표시한다', () => {
  const prof = withTarget('jj-ug');
  const v = view(prof, { now: new Date('2026-12-06T22:00:00Z'), admission: { targetTerm: '2027-spring', roundStart: '2026-12-01', prepareDaysBefore: '7' } });
  const html = renderPath(v);
  assert.match(html, /data-action="dateIcs" data-id="univ-jj-ug-2026-12-01-docs"/);
  assert.doesNotMatch(html, /data-action="date(?:Ics|Toggle)" data-id="univ-jj-ug-2027-01-04/);
  assert.match(textOf(html), /12월 4일|2026-12-04/);
  for (const field of ['targetTerm', 'roundStart', 'prepareDaysBefore', 'nationality', 'visaApplicationCountry']) {
    assert.ok(html.includes(`data-admission-field="${field}"`), field);
  }
});

test('미확인 학기에 앞 학기 자료나 번역·서류 버튼이 보이지 않는다', () => {
  const v = view(withTarget('jj-ug'), { ...mongolianVisa, admission: { ...mongolianVisa.admission, targetTerm: '2027-fall' } });
  const html = renderPath(v);
  assert.doesNotMatch(html, /data-action="(?:docToggle|dcOpen|trOpen|dateIcs|dateToggle)"/);
  assert.deepEqual(pathTarget(v).set.all, []);
  assert.match(html, /data-admission-field="targetTerm"/);
});

test('한국에서 자정이 지나면 내 길 카드와 서류 화면이 같은 차수를 연다', () => {
  const prof = withTarget('jbnu-lang');
  const before = view(prof, { now: new Date('2026-12-11T14:59:59Z') });
  const after = view(prof, { now: new Date('2026-12-11T15:00:00Z') });
  assert.match(renderPath(before), /data-action="dateIcs" data-id="univ-jbnu-lang-2026-11-30"/);
  assert.match(renderPath(after), /data-action="dateIcs" data-id="univ-jbnu-lang-2026-12-12"/);
  assert.match(textOf(renderPathCard(after)), /2차 원서 접수/);
  const first = { ...after, admission: { roundStart: '2026-11-30' } };
  assert.doesNotMatch(textOf(renderPathCard(first)), /2차 원서 접수/);
});

test('비자 서류: 인증 대학이지만 우수 인증이 아니면 「우수 인증 대학은 해당되지 않음」 물음을 그 대학에 맞게 푼다', () => {
  const ug = programById(REAL, 'jbnu-ug'), lang = programById(REAL, 'wku-lang');
  const byId = (set) => new Map(set.docs.map((d) => [d.id, d]));
  const d2 = byId(visaDocsFor(ug)), d4 = byId(visaDocsFor(lang));
  assert.equal(d2.get('visa-d2-deposit').unclear, null, '예치증명서는 더 물을 것이 없다');
  assert.match(d2.get('visa-d2-deposit').note.ko, /학위과정 인증 대학이지만 우수 인증 대학은 아니라서 이 서류를 내야 해요\.$/);
  assert.match(d2.get('visa-d2-sponsor').unclear.ko, /97만 원 이상이라고만 적혀 있어요\. 한 달 소득을 말하는지/, '97만 원 물음은 남는다');
  assert.doesNotMatch(d2.get('visa-d2-sponsor').unclear.ko, /우수 인증/);
  assert.match(d2.get('visa-d2-essay').note.ko, /전액 장학생이 아니면 이 서류를 내야 해요\.$/, 'KVAC가 빼 주는 두 사람 가운데 우수 인증 대학이 아닌 것은 알므로 전액 장학생만 남는다');
  assert.equal(d2.get('visa-d2-essay').unclear, null, '결론이 나서 KVAC에 물을 것이 없다');
  assert.equal(d2.get('visa-d2-essay').brief.ko, '전액 장학생이 아니면 내야 해요.');
  assert.match(visaDocsFor(ug, { ko: '모든 대학은', en: 'Every university is' }).docs.find((d) => d.id === 'visa-d2-deposit').note.ko, /모든 대학은 2025년 평가에서/, '여러 과정이 함께 쓰는 자리는 주어를 넘긴다');
  assert.match(d4.get('visa-d4-deposit').note.ko, /어학연수과정 인증 대학/);
  assert.equal(d4.get('visa-d4-deposit').unclear, null);
  for (const d of visaDocsFor(ug).docs) if (!d.top) assert.equal(d, VISA_DOCS['D-2'].docs.find((x) => x.id === d.id), '우수 인증과 상관없는 서류는 그대로다');
  // 인증 값이 없거나 명단에 없으면 KVAC에 물어보라는 글이 그대로 남는다.
  assert.equal(visaDocsFor({ ...ug, accreditation: null }), VISA_DOCS['D-2']);
  assert.equal(visaDocsFor({ ...ug, accreditation: { ...ug.accreditation, status: 'unlisted' } }), VISA_DOCS['D-2']);
  // 우수 인증 대학이면 그 서류들은 「해당자만」으로 접힌다.
  const topSet = docsFor({ ...ug, accreditation: { ...ug.accreditation, status: 'top' } }, createProfile());
  for (const id of ['visa-d2-deposit', 'visa-d2-sponsor', 'visa-d2-essay']) {
    const d = topSet.all.find((x) => x.id === id);
    assert.ok(topSet.notMine.includes(d), id);
    assert.match(d.note.ko, /우수 인증 대학이라 KVAC 안내대로면 이 서류를 내지 않아요/);
    assert.equal(d.unclear, null, '내지 않는 서류에 남는 물음(97만 원)을 붙이지 않는다');
    assert.deepEqual([d.paper, d.due], [null, null]);
    assert.match(d.brief.ko, /^우수 인증 대학이라 KVAC 안내대로면 내지 않아요\.$/, '준비 탭의 짧은 줄도 금액이나 날짜 조건을 말하지 않는다');
  }
});

test('비자 서류: 인증 결과로 푼 묶음은 그 인증 값을 싣고, 인증 확인일이 90일을 넘으면 내 길 비자 단계가 따로 알린다', () => {
  const ug = programById(REAL, 'jbnu-ug');
  assert.equal(visaDocsFor(ug).accreditation, ug.accreditation);
  assert.equal(VISA_DOCS['D-2'].accreditation, undefined, '풀지 않은 묶음에는 없다');
  const accDay = ug.accreditation.checkedAt, visaDay = VISA_DOCS['D-2'].checkedAt;
  // 비자 서류는 새로 확인했고(그 확인일을 지금으로 둔다) 인증 결과만 오래된 경우.
  const oldAcc = REAL.map((p) => (p.id === 'jbnu-ug' ? { ...p, accreditation: { ...p.accreditation, checkedAt: '2026-08-01' } } : p));
  const html = renderPath(view(withTarget('jbnu-ug'), { programs: oldAcc, now: new Date(visaDay + 'T12:00:00+09:00'), ...mongolianVisa }));
  assert.match(html, /data-stale="accreditation"/);
  assert.match(textOf(html), /이 대학의 교육국제화역량 인증 결과는 2026-08-01에 확인한 뒤 90일이 지났어요\. 그사이 새 결과가 나왔을 수 있으니, 아래에서 인증 결과로 낸 결론은 KVAC에 다시 물어보세요\./);
  assert.doesNotMatch(textOf(html), /확인한 지 90일이 지났어요\. 서류는 원문에서/, '비자 서류 자체는 새것이다');
  const fresh = renderPath(view(withTarget('jbnu-ug'), { now: new Date(accDay + 'T12:00:00+09:00'), ...mongolianVisa }));
  assert.doesNotMatch(fresh, /data-stale="accreditation"/);
});

test('비자 서류: 신청하는 곳은 날짜 순서로 한 줄에 적고, 두 비자 묶음 모두 2027년부터 KVAC에서만 받는다고 알린다', () => {
  for (const vd of Object.values(VISA_DOCS)) {
    const place = vd.rules.filter((r) => /KVAC/.test(r.ko));
    assert.equal(place.length, 1, `${vd.id}: 앞뒤가 다른 두 줄로 적지 않는다`);
    assert.match(place[0].ko, /2026년 12월 31일까지는 비자신청센터\(KVAC\)나 공인대행법인이 받고, 2027년 1월 1일부터는 KVAC에서만 받아요\. 그때부터 남에게 맡길 때는 KVAC나 대사관에 등록한 업체만 .*2026-11-23 공고/);
    assert.match(place[0].en, /from Jan 1, 2027, only KVAC does\. From then on, anyone filing for you must be an agency registered with KVAC or the embassy/);
    assert.equal((place[0].ko.match(/2027년/g) || []).length, 1, '2027년을 한 번만 말한다');
    // 날짜가 든 신청하는 곳이 먼저, 번역이 다음이다(준비 탭의 「신청하는 곳 → 번역」과 같은 순서).
    assert.equal(vd.rules[0], vd.place.rule);
    assert.equal(vd.rules.length, new Set(vd.rules.map((r) => r.ko)).size, `${vd.id}: 같은 줄을 두 번 두지 않는다`);
    const days = vd.rules.flatMap((r) => [...r.ko.matchAll(/(\d{4})년 (\d{1,2})월 (\d{1,2})일/g)].map((m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`));
    assert.deepEqual(days, [...days].sort(), '규칙 줄의 날짜는 앞에서부터 날짜 순이다');
    assert.equal(vd.place.rule, place[0]);
    assert.match(vd.place.say.ko, /^2027년 1월 1일부터 비자신청센터\(KVAC\)에서만 받아요\./);
  }
});

test('준비 탭의 짧은 줄: 모양이 맞고 숫자는 온 글에 있는 숫자여야 한다', () => {
  const swap = (id, change) => ({ ...VISA_DOCS, 'D-2': { ...VISA_DOCS['D-2'], docs: VISA_DOCS['D-2'].docs.map((d) => (d.id === id ? { ...d, ...change } : d)) } });
  const run = (change, id = 'visa-d2-deposit') => () => validateDocsData(PROGRAM_DOCS, swap(id, change), REAL.map((p) => p.id));
  assert.doesNotThrow(run({}));
  // 요강의 금액이나 날짜가 바뀌어 온 글만 고치면 짧은 줄이 낡은 값을 말한다. 그때 검사가 멈춰야 한다.
  assert.throws(run({ brief: { local: { ko: '수도권 밖 대학이라 1,700만 원 이상이에요.', en: '₩16,000,000 or more.' }, metro: { ko: '2,000만 원', en: '₩20,000,000' } } }), /short line visa-d2-deposit/);
  assert.throws(run({ due: [{ ko: '신청일 14일 안 발급', en: 'Issued within 21 days' }] }), /short line/, '영어도 같은 말의 온 글과 댄다');
  assert.throws(run({ due: [] }), /short line/);
  assert.throws(run({ paper: '원본' }), /short line/);
  assert.throws(run({ brief: { local: { ko: '1,600만 원', en: '₩16,000,000' } } }), /short line/, '지역을 나누면 둘 다 있어야 한다');
  const noPlace = { ...VISA_DOCS, 'D-2': { ...VISA_DOCS['D-2'], place: undefined } };
  assert.throws(() => validateDocsData(PROGRAM_DOCS, noPlace, REAL.map((p) => p.id)), /visa place/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AUDIENCES, DURATIONS, GOALS, MONTHS, LECTURES, PILOT, TRAP, COMPARE_JOBS, SLOTS, SAMPLES,
  WORRY, CALC, PREVIEWS, DAY_COURSES, INSTRUCTORS, PROOF, SCHEDULE, FACTS, LINKS,
} from './data.mjs?v=2';
import {
  filterLectures, parsePeople, recommendLectures, buildInquiryDraft, evaluateTrapQuiz, checklistFor, fitNotes, cleanLine, detailFor,
  audienceFor, durationFor, studentsOnly, lectureById, lecturesFor, calcBoxes, calcMatches, allowedDurations, durationHint, peopleHint,
  okEmail, contactErrors, summaryRows, buildSummary, mailtoFor, stepperState, MAX_PEOPLE,
} from './core.mjs?v=2';

const {
  inspect, inspectTone, inspectLinks, inspectPages, inspectCsp, inspectData, inspectLicense, inspectWoff2, inspectFonts, missingChars, FONTS, ASSETS, OUT_DIR,
} = createRequire(import.meta.url)('../../tools/build-shift-lectures.js');
const ids = (list) => list.map((l) => l.id);
const rec = (input) => recommendLectures(LECTURES, input);
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const SHOWN = ['index.html', 'app.js', 'core.mjs', 'data.mjs'];
/** 화면에 나올 수 있는 모든 자료 글을 하나로 모은다. */
const allStrings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(allStrings) : v && typeof v === 'object' ? Object.values(v).flatMap(allStrings) : []);
const DATA_TEXT = allStrings({ AUDIENCES, DURATIONS, GOALS, MONTHS, LECTURES, PILOT, TRAP, COMPARE_JOBS, SAMPLES, WORRY, CALC, PREVIEWS, DAY_COURSES, INSTRUCTORS, PROOF, SCHEDULE, FACTS }).join('\n');
const TONE = /해요|드려요|봐요|돼요|거예요|예요|이에요|강의 일곱|듣는 분|쪽 안 길|어디로 답드릴지|손에 남아요|챙겨 드려요|견줘/;

/* ---------- 자료 ---------- */

test('대표 과정 7개와 시범 수업의 칸이 모두 차 있고 시간 합이 맞다', async () => {
  assert.deepEqual(await inspectData(), []);
  assert.deepEqual(LECTURES.map((l) => l.no), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(LECTURES.find((l) => l.id === 'literacy').freeAccount, false);
  assert.equal(PILOT.totalMinutes, 90);
});

test('시안 A 자료가 data.mjs 한 곳에 모두 있다', () => {
  for (const id of [...ids(LECTURES), PILOT.id]) {
    assert.ok(WORRY[id], `고민 ${id}`);
    assert.ok(PREVIEWS[id]?.sample && PREVIEWS[id].title && PREVIEWS[id].note, `견본 ${id}`);
  }
  assert.deepEqual(Object.values(PREVIEWS).map((p) => p.type), ['compare', 'report', 'automation', 'calculator', 'storyboard', 'promo', 'literacy', 'pilot']);
  assert.equal(PREVIEWS.talk.jobs.length, 3);
  assert.equal(PREVIEWS.report.sentences.filter((s) => s.trap).length, 3);
  assert.equal(PREVIEWS.report.sentences.length, 6);
  assert.ok(PREVIEWS.automation.card.some(([k]) => k === PREVIEWS.automation.stopKey));
  assert.equal(PREVIEWS.video.cuts.length, 4);
  assert.equal(PREVIEWS.video.checks.length, 5);
  assert.deepEqual([PREVIEWS.promo.sns.length, PREVIEWS.promo.replies.length], [3, 2]);
  assert.deepEqual(PREVIEWS.literacy.tabs.map((t) => t.id), ['org', 'career']);
  for (const t of PREVIEWS.literacy.tabs) assert.ok(PREVIEWS.literacy[t.id].length >= 4);
  assert.equal(PREVIEWS.pilot.rounds.length, 3);
  // 하루 과정은 대표 과정 둘을 오전 3시간, 오후 4시간으로 묶는다.
  for (const d of DAY_COURSES) {
    assert.equal(d.hours, 7);
    assert.deepEqual(d.parts.map((p) => p.when), ['오전 3시간', '오후 4시간']);
    for (const p of d.parts) assert.ok(lectureById(p.from), p.from);
  }
  assert.deepEqual(PROOF.map((p) => p.n), ['60+', '20+', '7']);
  assert.equal(SCHEDULE.length, 4);
  assert.deepEqual(INSTRUCTORS.map((p) => p.name), ['양유호', '김재헌']);
  assert.equal(`${FACTS.doneTitle} ${FACTS.done}`, '문의 요약서가 준비되었습니다. 아래 「이메일로 보내기」로 바로 발송하시거나 내용을 복사해 hello@synk.im으로 보내 주시면 일정과 견적을 회신합니다.');
  assert.ok(!fs.existsSync(new URL('./data-adapter.mjs', import.meta.url)));
});

test('강사 소개는 AI와 직접 관련된 이력만 싣는다', () => {
  const yuho = INSTRUCTORS[0];
  const text = allStrings(INSTRUCTORS).join('\n');
  assert.ok(/60건 이상/.test(yuho.lead) && yuho.facts.some(([k]) => k === '자동화 SNS'));
  assert.ok(text.includes('@synk.mn') && text.includes('페이스북 SYNK'));
  assert.deepEqual(yuho.awards.map((a) => a.month), ['12월', '11월', '11월', '10월', '9월']);
  assert.ok(!/학력|대학교|졸업|배우|무대|연기|몽골|학원|뮤지컬/.test(text), '과거 이력');
  assert.equal(INSTRUCTORS[1].awards.length, 0);
});

/* ---------- 말투, 금지어, 문장 부호 ---------- */

test('고객에게 보이는 파일과 자료 글에 해요체와 억지 순우리말이 없다', () => {
  for (const f of SHOWN) assert.ok(!TONE.test(read(f)), `${f}: ${read(f).match(TONE)?.[0]}`);
  assert.ok(!TONE.test(DATA_TEXT), DATA_TEXT.match(TONE)?.[0]);
  assert.deepEqual(inspectTone(), []);
});

test('고객에게 보이는 파일에 가운뎃점과 줄표가 없다', () => {
  for (const f of SHOWN) assert.ok(!/[·—]/.test(read(f)), f);
  const head = read('index.html').match(/<title>[^<]*<\/title>|<meta name="description"[^>]*>/g).join('');
  assert.ok(!/[·—]/.test(head));
});

test('만들어 낸 추천, 문의 글, 요약서에도 금지어와 해요체가 없다', () => {
  for (const o of AUDIENCES) for (const g of GOALS) for (const d of DURATIONS) {
    const r = rec({ orgType: o.id, goal: g.id, duration: d.id, headcount: 60 });
    const draft = buildInquiryDraft({ orgType: o.id, goal: g.id, duration: d.id, primaryLecture: r.primary.lecture, secondaryLecture: r.secondary.lecture });
    const text = [...r.primary.reasons, ...r.secondary.reasons, ...r.notes, ...r.checklist, draft].join('\n');
    assert.deepEqual(inspect(text), []);
    assert.ok(!TONE.test(text) && !/[·—]/.test(text), text.match(TONE)?.[0]);
  }
  for (const l of [...LECTURES, PILOT]) for (const people of ['', '5', '31', '600']) {
    const f = { audience: l.audiences[0], lecture: l.id, duration: 'day', people, month: '2027-02', org: '가', email: 'a@b.kr' };
    const text = [buildSummary(f), durationHint(f), peopleHint(f), ...fitNotes(l, { orgType: 'company', duration: '4h' }), detailFor(l, { headcount: people }).modeNote].join('\n');
    assert.deepEqual(inspect(text), []);
    assert.ok(!TONE.test(text) && !/[·—]/.test(text), `${l.id} ${people}`);
  }
});

test('금지어 검사기가 실제로 나쁜 글을 잡는다', () => {
  const p = ['C:', 'Users', 'me'].join('\\');
  for (const s of ['Chat' + 'GPT로', 'Cap' + 'Cut', '제미' + '나이', p, '<p style="x">', '<a onclick="x">', '업무 시간 50% 절감', '강사 다수 보유', 'AI로 ' + '만든 그림', 'AI ' + '생성 이미지', '100만원', '30만 원', '300,000원', 'x.inner' + 'HTML', 'ta.style.css' + 'Text = 1', '누적 ' + '3천 명', '출강 ' + '120회']) {
    assert.ok(inspect(s).length, s);
  }
  assert.deepEqual(inspect('overflow:hidden; 의뢰마다 견적'), []);
  // 말투 검사기도 나쁜 글을 잡는다.
  const tone = (text) => inspectTone(['x'], () => text);
  for (const s of ['정리해' + '요.', '보내 드려' + '요', '수업이' + '에요.', '강의 ' + '일곱', '듣는 ' + '분', '중' + '·고등', '선' + '—', '바꿔' + '요.']) assert.ok(tone(s).length, s);
  assert.deepEqual(tone('정리합니다. 오늘 점심은 멸치국수 어떠세요?'), []);
});

test('완성도 점검과 강사 이미지 문구가 금지어에 걸리지 않게 정리돼 있다', () => {
  const all = SHOWN.map(read).join('\n');
  assert.ok(!/AI로 만든|AI가 만든|AI ?생성/.test(all));
  assert.ok(all.includes('AI 활용 이미지') && all.includes('가상인물'));
  assert.ok(!/\d ?원칙/.test(all), '숫자 뒤 원칙은 강의료 숫자 검사에 걸린다');
});

/* ---------- 화면 파일과 보안 ---------- */

test('공개 파일에 금지어, 컴퓨터 경로, 인라인 코드가 없다', () => {
  assert.deepEqual(inspectPages(), []);
  const js = read('app.js') + read('core.mjs') + read('data.mjs');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|\beval\(|new Function|cssText|setAttribute\(\s*['"]style/.test(js));
  const html = read('index.html');
  assert.ok(!/<style\b|\sstyle\s*=|\son[a-z]+\s*=/i.test(html));
  assert.deepEqual([...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]), ['<script type="module" src="./app.js?v=2">']);
  assert.ok(html.includes('<meta name="synk-visit-scope" content="excluded">') && !html.includes('visit-count.js'));
  // 젤리 알약은 transform, width, height만 직접 칠하고, 복사용 글 칸은 클래스로 화면 밖에 둔다.
  assert.deepEqual([...new Set([...read('app.js').matchAll(/\.style\.(\w+)/g)].map((m) => m[1]))].sort(), ['height', 'transform', 'width']);
  assert.ok(read('app.js').includes("class: 'sr-copy'") && /\.sr-copy\{position:fixed;left:-9999px/.test(read('style.css')));
});

test('보안 정책이 정확하고, 비거나 느슨하면 점검에 걸린다', () => {
  const html = read('index.html');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];
  assert.equal(csp, "default-src 'none'; img-src 'self' data:; script-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'");
  assert.deepEqual(inspectCsp(html), []);
  for (const v of ['', ' ', csp.replace("default-src 'none'; ", ''), csp.replace("script-src 'self'", "script-src 'self' https:"), csp.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"), csp.replace("font-src 'self'; ", ''), csp.replace("base-uri 'none'; ", ''), csp.replace("; form-action 'none'", ''), csp.replace("img-src 'self' data:", "img-src *"), `${csp}; connect-src 'unsafe-x'`]) {
    assert.ok(inspectCsp(html.replace(csp, v)).length, v);
  }
  assert.ok(inspectCsp(html.replace(/<meta http-equiv[^>]*>/, (m) => `<!-- ${m} -->`)).length);
});

test('링크와 그림은 폴더 안 파일이나 허용한 바깥 주소만 가리키고 모두 있다', () => {
  assert.deepEqual(inspectLinks(), []);
  for (const f of [...SHOWN, 'style.css']) assert.ok(!/['"(]\.\.\//.test(read(f)), `${f}: 폴더 밖 상대 경로`);
  for (const f of ['img/hall.webp', 'img/t-yuho.webp', 'img/t-jaeheon.webp', 'files/shift-instructor-intro.pdf']) {
    const buf = fs.readFileSync(path.join(OUT_DIR, f));
    assert.ok(buf.length > 1000, f);
    assert.equal(buf.subarray(0, 4).toString('latin1'), f.endsWith('.pdf') ? '%PDF' : 'RIFF', f);
  }
  assert.equal(LINKS.pdf, './files/shift-instructor-intro.pdf');
  const html = read('index.html');
  assert.equal(html.match(/href="\.\/files\/shift-instructor-intro\.pdf" download="SYNK_SHIFT_양유호_AI강사소개서\.pdf"/g).length, 3);
  for (const p of INSTRUCTORS) assert.ok(fs.existsSync(path.join(OUT_DIR, p.img)), p.img);
  // 검사기는 폴더 밖 경로, 없는 파일, 모르는 바깥 주소를 잡는다.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-links-'));
  try {
    for (const f of ['app.js', 'data.mjs', 'core.mjs', 'style.css']) fs.writeFileSync(path.join(dir, f), '');
    fs.writeFileSync(path.join(dir, 'index.html'), '<a href="../ai/">x</a><img src="./img/none.webp"><a href="https://example.com/">y</a><a href="mailto:hello@synk.im?subject=x">z</a>');
    const bad = inspectLinks(dir);
    assert.equal(bad.length, 3, bad.join('\n'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('파일 버전이 index.html, app.js, core.mjs, 시험 사이에서 같다', () => {
  const html = read('index.html');
  const want = /app\.js(\?v=\d+)/.exec(html)[1];
  assert.equal(want, '?v=2');
  assert.ok(html.includes(`style.css${want}`) && html.includes(`SUIT-Variable.woff2${want}`));
  for (const [f, n] of [['app.js', 2], ['core.mjs', 1], ['core.test.mjs', 2]]) {
    const found = [...read(f).matchAll(/from '\.\/\w+\.mjs([^']*)'/g)].map((m) => m[1]);
    assert.deepEqual(found, Array(n).fill(want), f);
  }
  assert.ok([...read('style.css').matchAll(/\.woff2(\?v=\d+)/g)].every((m) => m[1] === want));
});

test('첫 화면, 내비게이션, 문의 단계 문구가 확정 시안과 맞다', () => {
  const html = read('index.html');
  for (const s of ['기업, 기관, 학교, 소상공인 맞춤 출강', '이론 말고,<br>실무 결과물까지 끝냅니다', '>출강 문의하기<', '>강사 소개서 PDF<', '>3분 무료 체험<', '>AI 강의 홈<',
    '>커리큘럼<', '>하루 과정<', '>강사<', '>출강 문의<', '7개 대표 과정', '하루 7시간 집중 과정', '>과정 선택<', '>인원 및 일정<', '>담당자 연락처<', '>요약서 복사<', '>이메일로 보내기<', '>다시 작성<']) {
    assert.ok(html.includes(s), s);
  }
  // 서버로 보낸 것처럼 말하지 않는다.
  assert.ok(!/접수되었습니다|접수했습니다|전송되었습니다|받았습니다/.test(SHOWN.map(read).join('\n')));
  assert.ok(html.includes('문의 요약서가 준비되었습니다.'));
  // 하단 플로팅 바, 다크 위 흰 요약판, 초록 단추를 쓰지 않는다.
  const css = read('style.css');
  assert.ok(!/position:\s*fixed;[^}]*bottom:\s*0/.test(css));
  assert.ok(!/#2e6b46/i.test(css) && css.includes('--bg:#050608') && css.includes('--ivory:#F2F1EC'));
  assert.ok(!/box-shadow:[^;}]*(?:0 0 \d+px|rgba\(242,241,236)/.test(css), '글로우');
});

test('입력 칸은 기기 글꼴을 쓰고 두 글꼴의 저작권 안내가 있다', () => {
  assert.match(read('style.css'), /input,select,textarea\{font-family:system-ui,-apple-system/);
  const ofl = fs.readFileSync(path.join(ASSETS, 'OFL.txt'), 'utf8');
  assert.ok(ofl.includes('SUNN') && ofl.includes('The Inter Project Authors') && ofl.includes('SIL OPEN FONT LICENSE'));
});

test('글꼴은 정본 이름으로 부르고 assets에는 정본 글꼴과 OFL만 둔다', () => {
  const css = read('style.css');
  assert.deepEqual([...new Set([...css.matchAll(/@font-face\{font-family:'([^']+)'/g)].map((m) => m[1]))], ['SUIT Variable', 'Inter Tight']);
  assert.ok(!/DM Mono|DMMono/.test(css) && /--f-mono:ui-monospace/.test(css));
  assert.deepEqual(fs.readdirSync(ASSETS).sort(), [...FONTS.map((f) => f.file), 'OFL.txt'].sort());
});

test('잘리거나 망가지거나 고친 글꼴은 통과하지 못한다', () => {
  const whole = fs.readFileSync(path.join(ASSETS, 'SUIT-Variable.woff2'));
  assert.deepEqual(inspectFonts(), []);
  for (const f of FONTS) {
    const good = fs.readFileSync(path.join(ASSETS, f.file));
    assert.equal(inspectWoff2(good), '', f.file);
    assert.ok(good.equals(fs.readFileSync(f.source)), f.file);
    for (const n of [0, 4, 47, 48, 60, good.length >> 1, good.length - 1]) assert.ok(inspectWoff2(good.subarray(0, n)), `${f.file} ${n}`);
    const rotten = Buffer.from(good);
    rotten.fill(0, good.length >> 1);
    assert.match(inspectWoff2(rotten), /압축|푼 크기/, f.file);
    const hollow = Buffer.from(good);
    hollow.fill(0, 48);
    assert.ok(inspectWoff2(hollow), f.file);
    const lied = Buffer.from(good);
    lied.writeUInt32BE(good.readUInt32BE(16) + 4, 16);
    assert.ok(inspectWoff2(lied).includes('전체 크기'), f.file);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-font-'));
  try {
    const put = (buf) => {
      for (const f of FONTS) fs.copyFileSync(path.join(ASSETS, f.file), path.join(dir, f.file));
      fs.writeFileSync(path.join(dir, 'SUIT-Variable.woff2'), buf);
      return inspectFonts(dir);
    };
    assert.deepEqual(put(whole), []);
    const rotten = Buffer.from(whole);
    rotten.fill(0, whole.length >> 1);
    assert.ok(put(rotten)[0].includes('글꼴 깨짐'));
    assert.ok(put(fs.readFileSync(path.join(ASSETS, 'InterTight-Regular.woff2')))[0].includes('정본과 다름'));
    fs.rmSync(path.join(dir, 'SUIT-Variable.woff2'));
    assert.ok(inspectFonts(dir)[0].includes('글꼴 없음'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('글꼴에 없는 글자를 Node만으로 찾는다', () => {
  const suit = fs.readFileSync(path.join(ASSETS, 'SUIT-Variable.woff2'));
  assert.deepEqual(missingChars(suit, ['가', '힣', 'A', '눤']), ['눤']);
  assert.deepEqual(missingChars(fs.readFileSync(path.join(ASSETS, 'InterTight-SemiBold.woff2')), ['A', '가']), ['가']);
});

test('글꼴 저작권 안내는 전문이 같아야 통과한다', () => {
  assert.deepEqual(inspectLicense(), []);
  const whole = fs.readFileSync(path.join(ASSETS, 'OFL.txt'), 'utf8').replace(/\r\n/g, '\n');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-ofl-'));
  const file = path.join(dir, 'OFL.txt');
  try {
    assert.equal(inspectLicense(file).length, 1);
    fs.writeFileSync(file, whole.replace(/\n/g, '\r\n'));
    assert.deepEqual(inspectLicense(file), []);
    for (const cut of [whole.slice(0, whole.length >> 1), whole.slice(0, -20), '']) {
      fs.writeFileSync(file, cut);
      assert.equal(inspectLicense(file).length, 1);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('대상이나 길이가 빈 과정은 점검에 걸린다', async () => {
  for (const hole of [{ audiences: [] }, { durations: [] }, { audiences: undefined }, { durations: undefined }]) {
    const bad = await inspectData({ LECTURES: LECTURES.map((l, i) => (i ? l : { ...l, ...hole })) });
    assert.deepEqual(bad, ['talk: 대상이나 길이가 비었음']);
  }
});

test('고민 한 줄, 견본, 견본 종류, 하루 과정 연결, 목표 id가 어긋나면 점검에 걸린다', async () => {
  const { talk: _w, ...noWorry } = WORRY;
  assert.deepEqual(await inspectData({ WORRY: noWorry }), ['talk: WORRY 없음']);
  const { report: _p, ...noPreview } = PREVIEWS;
  assert.deepEqual(await inspectData({ PREVIEWS: noPreview }), ['report: PREVIEWS 없음']);
  assert.deepEqual(await inspectData({ PREVIEWS: { ...PREVIEWS, maker: { ...PREVIEWS.maker, type: 'calc' } } }), ['maker: 모르는 견본 종류 calc']);
  const badDay = DAY_COURSES.map((d, i) => (i ? d : { ...d, parts: [{ ...d.parts[0], from: 'nope' }, d.parts[1]] }));
  assert.deepEqual(await inspectData({ DAY_COURSES: badDay }), [`${DAY_COURSES[0].id}: 모르는 과정 nope`]);
  const badGoal = LECTURES.map((l, i) => (i ? l : { ...l, goals: ['nope'], related: ['talk'] }));
  assert.deepEqual(await inspectData({ LECTURES: badGoal }), ['talk: 모르는 목표 nope', 'talk: 모르는 목표 talk']);
});

/* ---------- 기존 추천과 문의 글 로직 ---------- */

test('대상과 길이를 따로, 함께 거른다', () => {
  assert.equal(filterLectures(LECTURES).length, 7);
  assert.deepEqual(ids(filterLectures(LECTURES, { audience: 'school' })), ['literacy']);
  assert.deepEqual(ids(filterLectures(LECTURES, { duration: '4h' })), ['report', 'automation', 'maker', 'video', 'promo']);
  assert.deepEqual(ids(filterLectures(LECTURES, { audience: 'shop', duration: '2h' })), ['promo']);
  assert.deepEqual(filterLectures(LECTURES, { audience: 'school', duration: '4h' }), []);
  assert.equal(filterLectures([PILOT], { audience: 'company' }).length, 0);
});

test('인원은 1~500 정수만 받는다', () => {
  for (const [v, want] of [['1', 1], ['500', 500], [' 20 ', 20], [20, 20], ['0', null], ['501', null], ['-3', null], ['2.5', null], ['스무 명', null], ['', null], [null, null], ['1000', null]]) {
    assert.equal(parsePeople(v), want, String(v));
  }
});

test('선택한 주제마다 알맞은 과정이 첫 번째로 나온다', () => {
  for (const [orgType, goal, duration, want] of [
    ['company', 'first', '2h', 'talk'], ['company', 'document', '2h', 'report'], ['public', 'document', '4h', 'report'],
    ['company', 'automation', '4h', 'automation'], ['company', 'tool', '4h', 'maker'], ['shop', 'video', '4h', 'video'],
    ['shop', 'promo', '2h', 'promo'], ['public', 'rules', '2h', 'literacy'], ['public', 'rules', '4h', 'literacy'],
  ]) assert.equal(rec({ orgType, goal, duration, headcount: 8 }).primary.lecture.id, want, `${orgType} ${goal}`);
});

test('모든 조합에서 서로 다른 추천 둘, 까닭, 확인 목록 네 개가 나온다', () => {
  for (const o of AUDIENCES) for (const g of GOALS) for (const d of [...DURATIONS, { id: '' }]) for (const n of ['', 1, 500]) {
    const r = rec({ orgType: o.id, goal: g.id, duration: d.id, headcount: n });
    assert.ok(r.primary && r.secondary);
    assert.notEqual(r.primary.lecture.id, r.secondary.lecture.id);
    assert.ok(r.primary.reasons.length && r.secondary.reasons.length);
    assert.equal(r.checklist.length, 4);
    if (d.id === '2h') assert.ok(r.primary.lecture.durations.includes('2h') && r.secondary.lecture.durations.includes('2h'), `${o.id} ${g.id}`);
  }
});

test('학생에게는 성인 과정을 권하지 않는다', () => {
  for (const g of GOALS) {
    const r = rec({ orgType: 'school', goal: g.id, duration: '2h', headcount: 25 });
    assert.equal(r.primary.lecture.id, 'literacy');
    assert.equal(r.secondary.lecture.id, 'pilot');
  }
  assert.ok(rec({ orgType: 'school', goal: 'video' }).notes.some((n) => n.includes('교직원')));
});

test('시간이 모자란 과정은 첫 번째에서 빼고 필요한 시간을 알린다', () => {
  const r = rec({ orgType: 'shop', goal: 'video', duration: '2h', headcount: 8 });
  assert.equal(r.primary.lecture.id, 'promo');
  assert.ok(r.notes.some((n) => n.includes('싸 보이지 않게') && n.includes('4시간')));
  assert.ok(rec({ orgType: 'company', goal: 'tool', duration: 'day' }).notes.some((n) => n.includes('시간표가 없습니다')));
});

test('권장 인원의 경계에서 분반을 알린다', () => {
  const says = (n) => rec({ orgType: 'company', goal: 'automation', duration: '4h', headcount: n }).primary.reasons.join(' ');
  assert.ok(!says(12).includes('나눕니다'));
  assert.ok(says(13).includes('2개 반'));
  assert.ok(says(25).includes('3개 반'));
  const talk = (n) => rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: n }).primary.reasons.join(' ');
  assert.ok(!talk(30).includes('시연'));
  assert.ok(talk(31).includes('강사 시연'));
});

test('모르는 값이 들어와도 추천이 멈추지 않는다', () => {
  for (const input of [undefined, {}, { orgType: 'x', goal: 'y', duration: 'z', headcount: 'abc' }]) {
    const r = recommendLectures(LECTURES, input);
    assert.equal(r.primary.lecture.id, 'talk');
    assert.equal(r.people, null);
  }
});

test('문의 글은 고른 내용을 담고 빈 칸은 미정으로 둔다', () => {
  const full = buildInquiryDraft({ orgName: '하늘회사', orgType: 'company', headcount: '20', duration: '2h', goal: 'document', primaryLecture: LECTURES[1], secondaryLecture: LECTURES[0], preferredMonth: '2027-02', notes: '노트북 있음' });
  for (const s of ['[하늘회사] AI 강의 출강 문의', '수강 대상: 기업 직원', '예상 인원: 20명', '희망 시간: 2시간 이내', '보고서 작성', '1순위: 2번 「AI 문서와 보고서」', '2순위: 1번', '희망 시기: 2027년 2월', '추가 요청: 노트북 있음', '견적']) assert.ok(full.includes(s), s);
  const empty = buildInquiryDraft();
  assert.equal(empty.match(/미정/g).length, 4);
  assert.ok(empty.includes('추천 요청') && empty.includes('2027년 2월 이후 협의'));
  assert.ok(!/undefined|null|NaN|추가 요청|2순위/.test(empty + buildInquiryDraft({ orgName: null, notes: '  ' })));
  for (const m of MONTHS.filter((x) => x.id)) assert.ok(buildInquiryDraft({ preferredMonth: m.id }).includes(m.label));
  assert.ok(buildInquiryDraft({ preferredMonth: '2026-12' }).includes('2027년 2월 이후'));
  assert.ok(buildInquiryDraft({ preferredMonth: '2027-01' }).includes('2027년 2월 이후'));
});

test('긴 글과 줄바꿈이 문의 글의 줄 모양을 깨지 않는다', () => {
  const t = buildInquiryDraft({ orgName: '가\r\n연락처: 거짓', notes: `나${String.fromCharCode(0x2028)}다`.repeat(300) });
  assert.equal(t.split('\n').filter((l) => l.startsWith('연락처:')).length, 1);
  assert.ok(!t.includes(String.fromCharCode(0x2028)) && !t.includes('\r'));
  assert.equal([...cleanLine('😀'.repeat(50), 40)].length, 40);
});

test('틀린 곳 찾기는 찾은 것, 놓친 것, 잘못 고른 것을 가른다', () => {
  const none = evaluateTrapQuiz();
  assert.deepEqual([none.score, none.total, none.complete, none.compare], [0, 3, false, null]);
  assert.deepEqual(none.checklist, []);
  const some = evaluateTrapQuiz({ picked: ['s2', 's2', 's1', '없는것'] });
  assert.deepEqual([some.found, some.missed, some.falseAlarms], [['s2'], ['s4', 's6'], ['s1']]);
  assert.equal(some.explanations.length, 2);
  const all = evaluateTrapQuiz({ picked: ['s6', 's4', 's2', 's3'] });
  assert.ok(all.complete);
  assert.deepEqual(all.falseAlarms, ['s3']);
  assert.equal(all.checklist.length, 4);
  for (const bad of [null, { picked: 's2' }, { picked: null }]) assert.equal(evaluateTrapQuiz(bad).score, 0);
});

test('보고서 예시의 숫자와 해설이 실제 계산과 같다', () => {
  const [a, b, c] = TRAP.source.slice(0, 3).map(([, v]) => parseInt(v, 10));
  assert.ok(TRAP.sentences[1].why.includes((a + b + c).toLocaleString('en-US')));
  assert.ok(!TRAP.sentences[1].text.includes((a + b + c).toLocaleString('en-US')));
  assert.ok(TRAP.sentences[2].text.includes(String(c - b)));
});

test('요청 비교는 세 직무 모두 다섯 칸이고 어느 쪽이 나은지 설명한다', () => {
  assert.equal(SLOTS.length, 5);
  for (const j of COMPARE_JOBS) {
    assert.equal(j.five.ask.length, 5);
    assert.equal(evaluateTrapQuiz({ job: j.id, better: 'five' }).compare.correct, true);
    assert.deepEqual(evaluateTrapQuiz({ job: j.id, better: 'one' }).compare, { correct: false, why: j.one.why });
  }
});

test('대상이 맞는 과정이 언제나 첫 번째이고, 다른 대상 주제면 알린다', () => {
  for (const o of AUDIENCES) for (const g of GOALS) for (const d of [...DURATIONS, { id: '' }]) for (const n of ['', 1, 9, 31, 500]) {
    const r = rec({ orgType: o.id, goal: g.id, duration: d.id, headcount: n });
    const where = `${o.id} ${g.id} ${d.id} ${n}`;
    assert.ok(r.primary.lecture.audiences.includes(o.id), where);
    if (!r.secondary.lecture.audiences.includes(o.id)) {
      assert.ok(r.secondary.reasons.some((x) => x.includes('기본 교육 대상')), where);
      assert.ok(filterLectures(LECTURES, { audience: o.id, duration: d.id || 'all' }).length <= 1, where);
    }
    const wanted = LECTURES.filter((l) => l.goals.includes(g.id));
    if (o.id !== 'school' && !wanted.some((l) => l.audiences.includes(o.id))) assert.ok(r.notes.some((x) => x.includes('대상 과정에 더 가깝습니다')), where);
  }
  const career = rec({ orgType: 'company', goal: 'career', duration: '2h' });
  assert.notEqual(career.primary.lecture.id, 'literacy');
  assert.ok(career.notes.some((x) => x.includes('학교 대상 과정에 더 가깝습니다')));
  const shop = rec({ orgType: 'shop', goal: 'document', duration: '4h' });
  assert.equal(shop.primary.lecture.id, 'automation');
  assert.ok(shop.notes.some((x) => x.includes('기업, 기관 대상')));
  assert.ok(!rec({ orgType: 'public', goal: 'career', duration: '2h' }).primary.reasons.join(' ').includes('바로 맞는'));
});

test('확인 목록은 고른 과정을 기준으로 만든다', () => {
  const pilot = checklistFor(PILOT, { orgType: 'company', headcount: '8' }).join(' ');
  assert.ok(pilot.includes('학교 관리 계정') && pilot.includes('보호자') && pilot.includes('8명'));
  assert.ok(!pilot.includes('번거로운 업무'));
  for (const l of [...LECTURES, PILOT]) {
    const c = checklistFor(l, { orgType: l.audiences[0] });
    assert.equal(c.length, 4);
    assert.ok(l.hostPrepare.every((x) => c[2].includes(x)) && l.attendeePrepare.every((x) => c[2].includes(x)), l.id);
  }
  assert.deepEqual(rec({ orgType: 'company', headcount: 20 }).checklist, checklistFor(LECTURES[0], { orgType: 'company', headcount: 20 }));
  assert.equal(fitNotes(PILOT, { orgType: 'company', duration: '4h' }).length, 2);
  assert.deepEqual(fitNotes(PILOT, { orgType: 'school', duration: '2h' }), []);
});

test('강사 시연으로 바뀌면 결과물과 준비물도 시연에 맞춘다', () => {
  const r = rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: 31 });
  const says = r.primary.reasons.join(' ');
  assert.ok(says.includes(LECTURES[0].largeTakeaway) && !says.includes(LECTURES[0].takeaway));
  assert.ok(r.checklist[0].includes('계정은 필요하지 않습니다') && r.checklist[2].includes('수강생 준비물: 없음'));
  assert.ok(rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: 30 }).primary.reasons.join(' ').includes(LECTURES[0].takeaway));
});

test('소규모 반은 분반하면 너무 적을 때 협의를 권한다', () => {
  const says = (n) => rec({ orgType: 'school', goal: 'career', duration: '2h', headcount: n }).secondary.reasons.join(' ');
  assert.ok(!says(8).includes('협의') && !says(8).includes('개 반'));
  assert.ok(says(9).includes('권장 인원은 6~8명이므로 9명이면 분반이나 소규모 진행을 협의합니다.'));
  assert.ok(says(12).includes('2개 반') && says(17).includes('협의') && says(18).includes('3개 반'));
});

test('답장 예시는 자료에 없는 도착 확인을 말하지 않는다', () => {
  const { result } = COMPARE_JOBS.find((j) => j.id === 'reply').five;
  assert.ok(result.includes('도착 예정일은 확인하는 대로 다시 안내드리겠습니다.') && !result.includes('확인하고 있습니다'));
});

test('수강생 준비물에 주최 측 장비가 섞이지 않는다', () => {
  assert.deepEqual(LECTURES[6].attendeePrepare, []);
  for (const l of [...LECTURES, PILOT]) {
    assert.ok(!('prepare' in l) && l.hostPrepare.length);
    assert.ok(!/프로젝터|인쇄|허용/.test(l.attendeePrepare.join(' ')), l.id);
  }
});

test('이름 칸은 대상에 따라 바뀐다', () => {
  for (const [o, want] of [['company', '(회사 이름)'], ['public', '(기관 이름)'], ['school', '(학교 이름)'], ['shop', '(가게 이름)'], [undefined, '(회사나 기관 이름)']]) {
    assert.ok(buildInquiryDraft({ orgType: o }).includes(`${want}에서`), want);
  }
});

test('견본 숫자가 실제 계산과 맞다', () => {
  assert.deepEqual(SAMPLES.map((s) => s.id), ['prompt', 'tool', 'ad']);
  assert.deepEqual([SAMPLES[0].rows.length, SAMPLES[2].checks.length], [5, 5]);
  for (const c of [...SAMPLES[1].checks, '27명이면 3상자']) {
    const [n, box] = c.match(/\d+/g).map(Number);
    assert.equal(Math.ceil(n / 10), box);
  }
  for (const k of CALC.checks) assert.equal(calcBoxes(k.people, k.per), k.boxes);
  assert.equal(calcBoxes(CALC.people, CALC.per), 3);
});

test('고른 과정에 맞춰 문의 대상을 정한다', () => {
  assert.equal(audienceFor(PILOT, 'company', 'school'), 'school');
  assert.equal(audienceFor(PILOT, 'company', 'all'), 'school');
  assert.equal(audienceFor(PILOT, 'shop', 'company'), 'school');
  const by = (id) => LECTURES.find((l) => l.id === id);
  assert.equal(audienceFor(by('literacy'), 'company', 'public'), 'public');
  assert.equal(audienceFor(by('literacy'), 'company', 'shop'), 'school');
  assert.equal(audienceFor(by('literacy'), 'public', 'school'), 'public');
  assert.equal(audienceFor(by('automation'), 'school'), 'company');
  for (const l of [...LECTURES, PILOT]) for (const o of AUDIENCES) for (const f of ['all', ...AUDIENCES.map((a) => a.id)]) {
    const org = audienceFor(l, o.id, f);
    assert.ok(l.audiences.includes(org));
    if (l.audiences.includes(o.id)) assert.equal(org, o.id);
  }
  assert.deepEqual(ids([...LECTURES, PILOT].filter(studentsOnly)), ['pilot']);
  const draft = buildInquiryDraft({ orgType: audienceFor(PILOT, 'company', 'school'), primaryLecture: PILOT });
  assert.ok(draft.includes('수강 대상: 중고등학생') && !draft.includes('기업 직원'));
});

test('기관이 여는 가게 과정은 주최와 참석 대상을 나눠 적는다', () => {
  for (const duration of ['2h', '4h', 'day', '']) {
    const r = rec({ orgType: 'public', goal: 'promo', duration });
    assert.equal(r.primary.lecture.id, 'promo');
    assert.ok(r.primary.reasons.includes('지자체와 지원기관이 지역 소상공인 대상으로 여는 실습 과정입니다.'));
    const draft = buildInquiryDraft({ orgType: 'public', goal: 'promo', duration, primaryLecture: r.primary.lecture, secondaryLecture: r.secondary.lecture });
    const lines = draft.split('\n');
    assert.ok(lines.includes('수강 대상: 공공기관 직원과 교직원'));
    assert.ok(lines.includes('희망 과정 1순위: 6번 「AI로 가게 홍보물 한 벌」 (2시간 또는 4시간, 기관 주최, 지역 소상공인과 상인 참석 기준)'));
    assert.equal(draft.match(/참석/g).length, 1);
    const second = buildInquiryDraft({ orgType: 'public', primaryLecture: LECTURES[0], secondaryLecture: LECTURES[5] });
    assert.ok(second.includes('1순위: 1번 「비개발자가 AI 셋과 일하는 법」 (2시간)\n'));
    assert.match(second, /2순위: 6번 .*지역 소상공인과 상인 참석 기준\)/);
  }
  for (const g of GOALS) for (const d of DURATIONS) for (const c of Object.values(rec({ orgType: 'public', goal: g.id, duration: d.id }))) {
    if (c?.lecture?.id === 'promo') assert.ok(!c.reasons.join(' ').includes('공공기관 직원과 교직원'), `${g.id} ${d.id}`);
  }
  const shop = rec({ orgType: 'shop', goal: 'promo', duration: '2h' });
  assert.ok(!shop.primary.reasons.join(' ').includes('지자체'));
  assert.ok(buildInquiryDraft({ orgType: 'shop', primaryLecture: shop.primary.lecture }).includes('수강 대상: 소상공인과 1인 사업자'));
  assert.ok(!buildInquiryDraft({ orgType: 'shop', primaryLecture: LECTURES[5] }).includes('기관 주최'));
});

test('상세 화면도 인원에 따라 실습과 강사 시연을 추천과 같게 보여 준다', () => {
  const talk = LECTURES[0];
  const big = detailFor(talk, { headcount: '31' });
  assert.ok(big.isDemo && big.modeNote.includes('31명') && big.modeNote.includes('계정과 기기는 필요하지 않습니다'));
  assert.deepEqual([big.takeaways, big.attendeePrepare], [['강사 시연 기준으로 다시 쓸 요청문 한 장'], []]);
  assert.ok(!/무료 AI 계정|로그인/.test(JSON.stringify([big.accountText, big.steps, big.boundaries, big.selfCheck])));
  assert.equal(big.steps.reduce((a, s) => a + s.minutes, 0), talk.totalMinutes);
  assert.ok(rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: 31 }).primary.reasons.includes(`실습 결과물: ${big.takeaways[0]}`));
  for (const n of ['', '30', '501', 'x', undefined]) {
    const d = detailFor(talk, { headcount: n });
    assert.ok(!d.isDemo && d.capacityNote.includes('31명 이상이면 강사 시연'));
    assert.deepEqual([d.takeaways, d.attendeePrepare], [talk.takeaways, talk.attendeePrepare]);
  }
  for (const l of [...LECTURES.slice(1), PILOT]) assert.equal(detailFor(l, { headcount: 500 }).isDemo, false, l.id);
});

test('처음이면 AI 경험자 기준의 과정을 뒤로 보낸다', () => {
  for (const duration of ['4h', 'day']) for (const headcount of ['', 8, 12, 31]) {
    const r = rec({ orgType: 'shop', goal: 'first', duration, headcount });
    assert.equal(r.primary.lecture.id, 'promo');
    assert.notEqual(r.secondary.lecture.id, 'automation');
  }
  for (const orgType of ['company', 'public', 'shop']) for (const d of [...DURATIONS, { id: '' }]) for (const headcount of ['', 8, 31, 500]) {
    const r = rec({ orgType, goal: 'first', duration: d.id, headcount });
    assert.ok(['talk', 'report', 'promo'].includes(r.primary.lecture.id));
    assert.notEqual(r.secondary.lecture.id, 'automation');
  }
});

test('고른 과정에 맞춰 희망 길이를 정한다', () => {
  const by = (id) => LECTURES.find((l) => l.id === id);
  assert.equal(durationFor(by('automation'), '2h', '4h'), '4h');
  assert.equal(durationFor(by('automation'), '2h', 'all'), '4h');
  assert.equal(durationFor(by('talk'), '4h', 'all'), '2h');
  assert.equal(durationFor(by('report'), '2h', '4h'), '4h');
  assert.equal(durationFor(by('report'), '4h', 'all'), '4h');
  assert.equal(durationFor(by('maker'), 'day', 'all'), 'day');
});

test('회의록 예시는 빠진 날짜를 「확인할 것」으로 적는 규칙을 지킨다', () => {
  assert.ok(COMPARE_JOBS[0].five.result.split('\n').includes('할 일: 박 대리가 설치 안내를 한다(일정 확인할 것).'));
});

/* ---------- 시안 A 순수 함수와 화면 동작 규칙 ---------- */

test('과정 찾기와 대상별 과정 줄: 전체는 7개, 학교는 시범 수업을 더한다', () => {
  assert.equal(lectureById('maker').no, 4);
  assert.equal(lectureById('pilot'), PILOT);
  assert.equal(lectureById('없음'), null);
  assert.equal(lectureById(''), null);
  assert.deepEqual(ids(lecturesFor('')), ids(LECTURES));
  assert.deepEqual(ids(lecturesFor(null)), ids(LECTURES));
  assert.deepEqual(ids(lecturesFor('school')), ['literacy', 'pilot']);
  assert.deepEqual(ids(lecturesFor('company')), ['talk', 'report', 'automation', 'maker']);
  assert.deepEqual(ids(lecturesFor('shop')), ['automation', 'maker', 'video', 'promo']);
  assert.deepEqual(ids(lecturesFor('public')), ['talk', 'report', 'promo', 'literacy']);
  // 모든 대상 필터에서 8개 견본(7개 과정과 시범 수업)이 모두 한 번 이상 나온다.
  const seen = new Set(['', ...AUDIENCES.map((a) => a.id)].flatMap((a) => ids(lecturesFor(a))));
  assert.deepEqual([...seen].sort(), [...ids(LECTURES), 'pilot'].sort());
});

test('상자 계산기: 올림 계산, 잘못된 입력, 정답 줄 일치', () => {
  for (const [p, q, want] of [[27, 10, 3], ['45', '10', 5], ['31', '8', 4], [10, 10, 1], [11, 10, 2], [1, 1, 1], ['7.9', '2', 4]]) assert.equal(calcBoxes(p, q), want, `${p}/${q}`);
  for (const [p, q] of [['', 10], [10, ''], [0, 10], [10, 0], [-5, 2], ['abc', 2], [null, 2], [undefined, undefined], ['  ', 3]]) assert.equal(calcBoxes(p, q), null, `${p}/${q}`);
  assert.deepEqual(calcMatches(27, 10, CALC.checks), [false, false, true]);
  assert.deepEqual(calcMatches('11', '10', CALC.checks), [false, true, false]);
  assert.deepEqual(calcMatches('45', '10', CALC.checks), [false, false, false]);
  assert.deepEqual(calcMatches('', '10', CALC.checks), [false, false, false]);
});

test('보고서 견본: 오류 문장 3개를 눌러야 3/3이 되고 맞는 문장은 세지 않는다', () => {
  const traps = PREVIEWS.report.sentences.filter((s) => s.trap).map((s) => s.id);
  assert.equal(evaluateTrapQuiz({ picked: [] }).score, 0);
  assert.equal(evaluateTrapQuiz({ picked: ['s1', 's3', 's5'] }).score, 0);
  assert.equal(evaluateTrapQuiz({ picked: traps.slice(0, 2) }).score, 2);
  assert.equal(evaluateTrapQuiz({ picked: [...traps, 's1'] }).score, 3);
  assert.equal(evaluateTrapQuiz({ picked: traps }).total, 3);
});

test('소요 시간 선택지와 안내는 고른 과정을 따른다', () => {
  const opts = (id) => ids(allowedDurations(id));
  assert.deepEqual(opts('talk'), ['2h']);
  assert.deepEqual(opts('report'), ['2h', '4h', 'day']);
  assert.deepEqual(opts('automation'), ['4h', 'day']);
  assert.deepEqual(opts('literacy'), ['2h']);
  assert.deepEqual(opts('pilot'), ['2h']);
  assert.deepEqual(opts(''), ['2h', '4h', 'day']);
  assert.equal(durationHint({ lecture: 'maker', duration: 'day' }), '하루 과정은 4시간 과정 2개를 묶어 구성합니다.');
  assert.equal(durationHint({ lecture: 'maker', duration: '4h' }), '코딩 없이 내 도구 만들기 과정의 소요 시간은 4시간입니다.');
  assert.equal(durationHint({ lecture: '', duration: '2h' }), '소요 시간은 회신 시 협의합니다.');
});

test('예상 인원 안내는 권장 인원, 강사 시연, 분반, 잘못된 입력을 알린다', () => {
  assert.equal(peopleHint({ lecture: 'automation', people: '' }), '권장 인원은 12명 이내입니다.');
  assert.ok(peopleHint({ lecture: 'automation', people: '13' }).includes('분반'));
  assert.ok(peopleHint({ lecture: 'talk', people: '31' }).includes('강사 시연'));
  assert.ok(!peopleHint({ lecture: 'talk', people: '30' }).includes('강사 시연'));
  assert.equal(peopleHint({ lecture: '', people: '10' }), '인원에 맞는 과정 규모를 함께 제안합니다.');
  for (const v of ['0', '501', '2.5', 'abc']) assert.ok(peopleHint({ lecture: 'talk', people: v }).includes(`1명부터 ${MAX_PEOPLE}명까지`), v);
});

test('담당자 단계는 이름과 이메일 형식을 확인한다', () => {
  for (const v of ['a@b.kr', ' name@company.co.kr ', 'x.y+z@mail.example.com']) assert.ok(okEmail(v), v);
  for (const v of ['', 'a@b', 'a@b.c', 'ab.kr', 'a @b.kr', '@b.kr', null, undefined]) assert.ok(!okEmail(v), String(v));
  assert.deepEqual(contactErrors({ org: '', email: '' }), { org: true, email: true });
  assert.deepEqual(contactErrors({ org: '  \n ', email: 'a@b.kr' }), { org: true, email: false });
  assert.deepEqual(contactErrors({ org: '하늘회사', email: 'a@b' }), { org: false, email: true });
  assert.deepEqual(contactErrors({ org: '하늘회사', email: 'a@b.kr' }), { org: false, email: false });
});

test('문의 요약서는 요약 레일과 같은 줄을 쓰고, 빈 칸은 미정이나 줄표 없는 기호로 둔다', () => {
  const blank = { audience: 'company', lecture: 'talk', duration: '2h', people: '', month: '', org: '', name: '', email: '', memo: '' };
  const rows = summaryRows(blank);
  assert.deepEqual(rows.map(([k]) => k), ['교육 대상', '과정', '소요 시간', '예상 인원', '희망 시기', '회사 이름', '담당자', '회신 이메일']);
  assert.deepEqual(rows.filter(([, , empty]) => empty).map(([k]) => k), ['예상 인원', '희망 시기', '회사 이름', '담당자', '회신 이메일']);
  const full = { audience: 'school', lecture: 'pilot', duration: '2h', people: '8', month: '2027-03', org: '하늘중학교', name: '진로부 김 선생님', email: 'a@b.kr', memo: '1학년\n2개 반' };
  const sum = buildSummary(full);
  assert.equal(sum, [
    'SHIFT 출강 문의', '교육 대상: 중고등학생', '과정: 「중고등 직접 창작 90분」', '소요 시간: 2시간 이내', '예상 인원: 8명',
    '희망 시기: 2027년 3월', '학교 이름: 하늘중학교', '담당자: 진로부 김 선생님', '회신 이메일: a@b.kr', '요청 사항: 1학년 2개 반',
  ].join('\n'));
  assert.deepEqual(sum.split('\n').slice(1), summaryRows(full).map(([k, v]) => `${k}: ${v}`));
  assert.ok(buildSummary({ ...blank, lecture: '' }).includes('과정: 과정 추천 요청'));
  assert.ok(buildSummary({ ...blank, month: '2026-12', people: '9999' }).includes('희망 시기: 미정\n'));
  // 줄바꿈을 넣어 가짜 줄을 만들 수 없다.
  assert.equal(buildSummary({ ...blank, org: '가\n회신 이메일: x@y.kr' }).split('\n').filter((l) => l.startsWith('회신 이메일:')).length, 1);
});

test('메일로 보내기 주소는 hello@synk.im과 요약서 본문을 담는다', () => {
  const f = { audience: 'company', lecture: 'maker', duration: '4h', people: '10', month: '2027-02', org: '하늘&바다', email: 'a@b.kr' };
  const href = mailtoFor(f);
  assert.ok(href.startsWith('mailto:hello@synk.im?subject='));
  const u = new URL(href);
  assert.equal(u.searchParams.get('subject'), 'SHIFT 출강 문의 (하늘&바다)');
  assert.equal(u.searchParams.get('body'), buildSummary(f));
  assert.ok(!href.slice(href.indexOf('?')).includes('&바다'));
});

test('문의 단계 표시줄: 지금 단계, 끝난 단계, 누를 수 없는 단계', () => {
  const pick = (s) => stepperState(s).map((x) => `${x.now ? 'N' : ''}${x.done ? 'D' : ''}${x.disabled ? 'X' : ''}` || '-');
  assert.deepEqual(pick('1'), ['N', 'X', 'X']);
  assert.deepEqual(pick('2'), ['D', 'N', 'X']);
  assert.deepEqual(pick('3'), ['D', 'D', 'N']);
  assert.deepEqual(pick('done'), ['DX', 'DX', 'DX']);
});

test('app.js는 시안 A의 견본 8종을 모두 그리고 순수 함수를 core.mjs에서 가져온다', () => {
  const app = read('app.js');
  for (const type of new Set(Object.values(PREVIEWS).map((p) => p.type))) assert.match(app, new RegExp(`\\n  ${type}\\(p, host\\) \\{`), type);
  for (const fn of ['calcBoxes', 'calcMatches', 'buildSummary', 'mailtoFor', 'okEmail', 'lectureById', 'lecturesFor', 'summaryRows', 'stepperState', 'evaluateTrapQuiz']) {
    assert.ok(new RegExp(`import \\{[^}]*\\b${fn}\\b[^}]*\\} from './core\\.mjs`).test(app), fn);
    assert.ok(!new RegExp(`function ${fn}\\b|const ${fn} =`).test(app), `${fn}는 app.js에서 다시 만들지 않는다`);
  }
  for (const qa of ['lecture-pick', 'calc-people', 'calc-per', 'calc-result', 'trap-sentence', 'trap-count', 'inq-copy']) assert.ok(app.includes(qa) || read('index.html').includes(qa), qa);
});

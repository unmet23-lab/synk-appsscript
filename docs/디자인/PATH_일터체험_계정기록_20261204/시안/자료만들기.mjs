// 시안이 쓰는 자료(data.js)를 저장소의 실제 원천에서 만든다: 일터 목록(jobs/index.json), 장면표(jobs/<id>/job.json),
// 기록 한 장(engine/record.mjs의 buildRecord · recordLines). 지어낸 것은 학생이 적는 칸(이름, 까닭, 힘들 점, 사다리)과
// 체험 진행 값(어느 단추를 눌렀나, 몇 분 걸렸나), 날짜와 코드뿐이다.
//   node docs/디자인/PATH_일터체험_계정기록_20261204/시안/자료만들기.mjs
// 날짜는 화면끼리 맞춘다: 요양보호사 기록은 12-01 체험 · 12-01 남김 · 12-01에 확인 주소를 30일로 켬(12-31까지),
// 호텔 기록은 12-03 체험 · 12-04 남김 · 확인 주소 꺼짐. 오늘은 12-04다(켜기 판에서 30일을 고르면 2027-01-03까지).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const W = path.join(ROOT, 'experiences/path-vr/workday');
const { buildRecord, recordLines, keptRecord } = await import(pathToFileURL(path.join(W, 'engine/record.mjs')).href);
const read = (p) => JSON.parse(fs.readFileSync(path.join(W, p), 'utf8'));
const index = read('jobs/index.json');
const OPEN = new Set(['care-home', 'hotel-front', 'duty-free']); // synk.im에 공개된 세 일터(공개 묶음 --jobs). 나머지는 「곧 열려요」.
const min = (m) => m * 60000;

const jobs = index.jobs.map((job) => {
  const out = { id: job.id, title: job.title, role: job.role, name: job.title.replace(/의 하루$/, ''), summary: job.summary, poster: job.poster, posterAlt: job.posterAlt, open: OPEN.has(job.id) };
  if (out.open) {
    const full = read(`jobs/${job.id}/job.json`);
    Object.assign(out, { minutes: job.minutes, sceneCount: job.scenes, reviewNote: full.reviewNote });
    out.scenes = full.scenes.map((scene) => {
      const first = scene.steps.find((step) => step.type === 'line');
      const place = full.places[first?.place || scene.place] || {};
      return { title: scene.title, minutes: scene.minutes, photo: `${job.id}/${place.photo || place.image || ''}` };
    });
    const first = full.scenes[0].steps.find((step) => step.type === 'line');
    const who = full.cast[first.who] || {};
    out.firstLine = { who: `${who.role || ''} ${who.name || ''}`.trim(), text: String(first.text || '').split(/(?<=[.?!])\s+/).slice(0, 2).join(' ') };
  }
  return out;
});

const care = read('jobs/care-home/job.json');
const A = buildRecord(care, {
  scenes: { arrival: { done: true, finishes: 1, activeMs: min(3.4) }, handover: { done: true, finishes: 1, activeMs: min(2.6) }, morning: { done: true, finishes: 2, activeMs: min(4.1) }, afternoon: { done: true, finishes: 1, activeMs: min(3.5) }, evening: { done: true, finishes: 1, activeMs: min(2.2) } },
  forks: { handover: 'ask', wake: 'later', meal: 'wait', home: 'listen', report: 'included' },
  forkScene: { handover: 'handover', wake: 'morning', meal: 'morning', home: 'afternoon', report: 'evening' },
  says: { intro: { scene: 'arrival', produced: 'voice' }, handover: { scene: 'handover', produced: 'voice' }, wake: { scene: 'morning', produced: 'voice', helped: true }, meal: { scene: 'morning', produced: 'text' }, home: { scene: 'afternoon', produced: 'voice' }, check: { scene: 'afternoon', produced: 'example', helped: true }, report: { scene: 'evening', produced: 'voice' } },
  works: {}, counts: { replays: 3, hints: 1, examples: 1 },
}, { name: '응우옌 티 마이', reasons: { wake: '어르신이 피곤해 보였어요', report: '넘어질 뻔한 것도 알려야 해요' }, hard: '밤 근무와 몸을 돕는 일이 처음이라 걱정돼요', decision: 'more', ladder: { topik: '3급, 2026년 10월', training: '요양보호사 교육 수료, 자격시험 준비 중', visa: 'D-2' }, view: 'screen', date: new Date('2026-12-01T15:20:00+09:00'), serial: 'PW-20261201-H4NW8C' });

const hotel = read('jobs/hotel-front/job.json');
const sceneOf = {}; const says = {}; const works = {};
for (const scene of hotel.scenes) for (const step of scene.steps) {
  sceneOf[step.id] = scene.id;
  if (['say', 'report', 'relay'].includes(step.type)) says[step.id] = { scene: scene.id, produced: step.type === 'relay' && step.direction === 'out' ? 'own-voice' : 'voice', helped: false };
  if (step.type === 'work') works[step.id] = { scene: scene.id };
}
says.bill.produced = 'text'; says['late-key'].produced = 'example'; says['late-key'].helped = true;
const forks = { handover: 'confirm', early: 'solve', privacy: 'protect', abuse: 'handoff', 'shift-report': 'included' };
const B = buildRecord(hotel, {
  scenes: Object.fromEntries(hotel.scenes.map((scene, i) => [scene.id, { done: true, finishes: 1, activeMs: min([3.2, 5.6, 4.4, 4.1, 4.3][i]) }])),
  forks, forkScene: Object.fromEntries(Object.keys(forks).map((id) => [id, sceneOf[id]])), says, works, counts: { replays: 2, hints: 2, examples: 1 },
}, { name: '응우옌 티 마이', reasons: { privacy: '손님 정보는 함부로 말하면 안 돼요' }, hard: '화난 손님 전화를 한국어로 끝까지 듣는 것', decision: 'unsure', ladder: { topik: '3급, 2026년 10월', language: '베트남어, 영어', visa: 'D-2' }, view: 'screen', date: new Date('2026-12-03T20:05:00+09:00'), serial: 'PW-20261203-R2D9TF' });

// 고용주 쪽과 켜기 판은 SYNK 일터 표에서 나온 고정 문장과 본인이 적은 값(이름, 까닭, 힘들 점, 사다리 값)을 눈으로 가른다.
// 그래서 recordLines의 줄을 기록 값으로 다시 나눠 둔다. 나눈 것을 다시 이으면 recordLines의 줄과 글자 하나까지 같아야 한다(아래 대조).
const META = ['이름', '체험한 날', '계정에 남긴 날', '본 방식', '답한 방식'];
function rich(lines, record) {
  const meta = lines.meta.map((line) => {
    const label = META.find((name) => line.startsWith(`${name} `));
    if (!label) throw new Error(`모르는 머리 칸: ${line}`);
    return { label, value: line.slice(label.length + 1), self: label === '이름' };
  });
  const sections = lines.sections.map((section) => {
    const title = section.title.replace(/^\d+\. /, '');
    let rows;
    if (title === '일터에서 고른 것' && record.choices.length) rows = record.choices.map((choice) => ({ kind: 'choice', scene: choice.scene, text: choice.text, how: choice.how || '', reason: choice.reason || '' }));
    else if (title === '체험 뒤 본인의 답') rows = [record.reflection.decision ? { kind: 'pair', label: '오늘 해 보니', value: record.reflection.decision, self: false } : null, record.reflection.hard ? { kind: 'pair', label: '이 일에서 힘들 것 같은 점', value: record.reflection.hard, self: true } : null].filter(Boolean);
    else if (title.startsWith('준비 사다리')) rows = record.ladder.map((item) => ({ kind: 'pair', label: item.label, value: item.value, self: true }));
    else rows = section.rows.map((text) => ({ kind: 'text', text }));
    const back = rows.map((row) => (row.kind === 'text' ? row.text : row.kind === 'pair' ? `${row.label}: ${row.value}` : `${row.scene}: ${row.text}${row.how ? ` · ${row.how}` : ''}${row.reason ? ` — 까닭: ${row.reason}` : ''}`));
    if (JSON.stringify(back) !== JSON.stringify(section.rows)) throw new Error(`나눈 줄이 기록과 다르다: ${section.title}`);
    return { title: section.title, rows };
  });
  return { heading: lines.heading, edition: lines.edition, meta, sections, notice: lines.notice, serial: lines.serial };
}
const kept = (record, keptAt) => { const lines = recordLines(keptRecord(record), { keptAt }); return { lines, rich: rich(lines, keptRecord(record)) }; };

const keptA = kept(A, '2026-12-01T16:02:00+09:00');
const keptB = kept(B, '2026-12-04T10:12:00+09:00');
const records = {
  A: { job: 'care-home', record: A, lines: recordLines(A), rich: rich(recordLines(A), A), kept: keptA, triedAt: '2026-12-01', keptAt: '2026-12-01', share: { on: true, code: 'K7M2QX9PTR4H', since: '2026-12-01', days: 30, until: '2026-12-31' }, reviewNote: care.reviewNote, sceneCount: care.scenes.length },
  B: { job: 'hotel-front', record: B, lines: recordLines(B), rich: rich(recordLines(B), B), kept: keptB, triedAt: '2026-12-03', keptAt: '2026-12-04', share: { on: false, pickDays: 30, wouldUntil: { 7: '2026-12-11', 30: '2027-01-03', 90: '2027-03-04' } }, reviewNote: hotel.reviewNote, sceneCount: hotel.scenes.length },
};
const data = { today: '2026-12-04', interview: '/path/interview/film/rehearsal.html', jobs, records };
fs.writeFileSync(path.join(HERE, 'data.js'), `/* 자료만들기.mjs가 만든 파일 — 손으로 고치지 않는다. */\nwindow.WD = ${JSON.stringify(data, null, 1)};\n`);
console.log('data.js', jobs.length, 'jobs;', Object.keys(records).join(','), 'records');

'use strict';
// 실사 학습 환류(tools/실사학습환류.js — 12-07 유호님 「시행착오를 학습해서 … PULSE 광고제작에 유의미한 퀄리티 증가가 자동으로」).
// 임시 폴더의 가짜 편 · 성과 장부만 읽고 쓴다(docs/마케팅은 건드리지 않는다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 환류 = require('../tools/실사학습환류.js');

function 판(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'real-learn-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 폴더 = path.join(뿌리, '마케팅');
  const 쓰기 = (상대, 값) => {
    const p = path.join(폴더, 상대);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof 값 === 'string' ? 값 : JSON.stringify(값, null, 1));
  };
  const 사례 = path.join(뿌리, '사례.md');
  fs.writeFileSync(사례, '## 사례\n\n### S01 · 09-30 · 한강 PULSE 실사 연기 5초\n\n### S02 · 10-01 · 펠트 몽글 이야기\n\n### S64 · 11-24 · 공모 뮤직비디오(제출 전) 첫 40초 앵글\n');
  const 흠 = path.join(뿌리, '흠갈래.json');
  fs.writeFileSync(흠, JSON.stringify({ 묶음: { G04: '사람이 굳음', G13: '길이 · 템포' }, 줄: [{ 번호: 26, 묶음: 'G04', 잴수: '기계' }, { 번호: 32, 묶음: 'G13' }, { 번호: 7, 묶음: 'G13' }] }));
  const 성과 = path.join(뿌리, '게시성과.jsonl');
  fs.writeFileSync(성과, '');
  return { 뿌리, 폴더, 쓰기, 사례, 흠, 성과, 모으기: () => 환류.모으기({ 폴더, 성과파일: 성과, 사례파일: 사례, 흠파일: 흠 }) };
}

const 지문 = (o) => ({ 파일: { 길이초: o.길이 ?? 20 }, 시각: { 컷간격중앙초: o.컷 ?? 2, 첫0_1초차이: o.첫 ?? 0.2 }, 음향: { 무음비율: o.무음 ?? 0.1 }, 효과음: { 첫3초소리사건있음: o.소리 ?? true, 분당밀도: 10 } });

test('실사 편만 고른다 — 이름(LAB_오팔린 · PULSE_) · 준비.json 형식/실사 · 입모양검사 · 납품 매니페스트, 펠트 이야기 편은 뺀다', (t) => {
  const p = 판(t);
  p.쓰기('LAB_오팔린한단어억양_20261208/기획.md', '#');
  p.쓰기('PULSE_광고_20261201/메모.md', '#');
  p.쓰기('LAB_실사편_20261209/게시/준비.json', { 형식: '오팔린실사' });
  p.쓰기('LAB_다른실사_20261209/게시/준비.json', { 실사: true });
  p.쓰기('LAB_입모양만_20261209/게시/입모양검사.json', { 걸림: 0, 확인: 0, 컷: [] });
  p.쓰기('광고편_20261209/마감/out/납품_매니페스트.json', { readyForReview: true });
  p.쓰기('LAB_더먹어_mn_20261122/게시/준비.json', { 형식: '이야기' });
  assert.deepEqual(환류.편목록(p.폴더), ['LAB_다른실사_20261209', 'LAB_실사편_20261209', 'LAB_오팔린한단어억양_20261208', 'LAB_입모양만_20261209', 'PULSE_광고_20261201', '광고편_20261209']);
});

test('시행착오를 편 수로 세고(같은 편 되풀이는 한 번), 예방 규칙 · 최근 편을 달며 흠장부 실사 핵심 흠을 뒤에 붙인다', (t) => {
  const p = 판(t);
  for (const [이름, 날] of [['LAB_오팔린귀테스트_20261208', 1], ['LAB_오팔린현지어인사_20261210', 2]]) {
    p.쓰기(`${이름}/게시/입모양검사.json`, { 걸림: 1, 확인: 1, 컷: [{ 판정: '걸림', 밀림: 0.3, 자리: 0.05, 최고: 0.4, 까닭: ['입을 거의 움직이지 않는다'] }, { 판정: '확인', 밀림: 0.05, 무음입: [1.2] }] });
    p.쓰기(`${이름}/게시/검사이력.jsonl`, [1, 2, 3].map(() => JSON.stringify({ 눈: '올리기전검사', 걸림: [{ 규칙: 'homage-박자', 등급: '확인' }, { 규칙: '통과한것', 등급: '기록' }] })).join('\n') + '\n');
    p.쓰기(`${이름}/게시/미디어지문.json`, { 항목: { [`${'a'.repeat(날)}${'0'.repeat(63)}`]: { 지문: 지문({ 길이: 30, 소리: false }) } } });
  }
  const r = p.모으기();
  const 열쇠 = r.시행착오상위.map((x) => x.열쇠);
  assert.deepEqual(열쇠.slice(0, 7).sort(), ['검사:올리기전검사:homage-박자', '길이-26초초과', '첫3초-무음', '입모양-걸림', '입모양-굳음', '입모양-무음입', '입모양-밀림'].sort());
  const 걸림 = r.시행착오상위.find((x) => x.열쇠 === '입모양-걸림');
  assert.equal(걸림.횟수, 2);
  assert.equal(걸림.최근편, 'LAB_오팔린현지어인사_20261210');
  assert.match(걸림.예방규칙, /입모양/);
  assert.equal(r.시행착오상위.find((x) => x.열쇠 === '검사:올리기전검사:homage-박자').횟수, 2, '같은 편의 되풀이 검사는 한 번');
  assert.ok(!열쇠.includes('검사:올리기전검사:통과한것'), '고칠 것 · 확인이 아닌 기록 등급은 세지 않는다');
  assert.deepEqual(열쇠.filter((k) => k.startsWith('흠장부')), [], '관측 0편인 흠장부 고정 항목은 시행착오상위에 들지 않는다(GA7)');
  assert.ok(r.시행착오상위.every((x) => x.횟수 >= 1));
  assert.deepEqual(r.실사핵심흠.map((x) => x.번호), [26, 32], '실사 핵심 흠은 따로');
  assert.ok(r.PULSE적용규칙.length <= 6 && r.PULSE적용규칙.length >= 3);
  assert.equal(r.포맷별성적.귀테스트.편수, 1);
  assert.equal(r.포맷별성적.현지어인사.편수, 1);
  assert.equal(r.관문본보기후보.filter((x) => x.판정 === '나쁨').length, 2, '입모양 걸림 편은 나쁨 후보');
  assert.match(r.관문본보기후보[0].지문해시, /^[0-9a-f]{12}$/);
});

test('성과 — 72시간 실사 편이 30편 밑이면 가설단계, 30편 넘으면 유의미 · 상위 25% 좋음 후보', (t) => {
  const p = 판(t);
  const 줄 = [];
  for (let i = 0; i < 32; i += 1) {
    const 이름 = `PULSE_편${String(i).padStart(2, '0')}_20261201`;
    p.쓰기(`${이름}/메모.md`, '#');
    p.쓰기(`${이름}/게시/미디어지문.json`, { 항목: { [`${String(i).padStart(2, '0')}${'c'.repeat(62)}`]: { 지문: 지문({}) } } });
    줄.push({ kind: '판정', post: `ig:${i}`, point: '72h', folder: 이름, metrics: { views: (i + 1) * 100, saves: i, shares: 1, comments: 2 } });
    줄.push({ kind: '판정', post: `ig:${i}`, point: '24h', folder: 이름, metrics: { views: 1 } });
  }
  fs.writeFileSync(p.성과, 줄.slice(0, 20 * 2).map((x) => JSON.stringify(x)).join('\n') + '\n');
  let r = p.모으기();
  assert.equal(r.표본상태, '가설단계');
  assert.equal(r.성과지문요약.표본수, 20);
  assert.match(r.성과지문요약.권고, /가설단계/);
  assert.ok(r.PULSE적용규칙.some((x) => /가설단계/.test(x)));
  fs.writeFileSync(p.성과, 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  r = p.모으기();
  assert.equal(r.표본상태, '유의미');
  assert.equal(r.성과지문요약.표본수, 32);
  assert.equal(r.성과지문요약.상위25중앙, 2850);
  assert.equal(r.성과지문요약.하위25중앙, 450);
  assert.equal(r.관문본보기후보.filter((x) => x.판정 === '좋음').length, 8);
});

test('어도비 마감 통계 — 경고 0건율 · 캐시 가드 통과율 · 평균 렌더 크기', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/마감/납품_매니페스트.json', { ae: { warningsCount: 0 }, cacheGuard: { status: 'ok' }, readyForReview: true, files: { deliveryMp4: { bytes: 20e6 } } });
  p.쓰기('PULSE_나_20261202/납품_매니페스트.json', { ae: { warningsCount: 2 }, cacheGuard: { status: 'warn' }, readyForReview: false, files: { deliveryMp4: { bytes: 30e6 } } });
  const r = p.모으기();
  assert.deepEqual(r.어도비마감통계, { 마감편수: 2, AE경고0건율: 0.5, 경고미측정편수: 0, 캐시가드통과율: 0.5, 캐시가드미측정편수: 0, 검토준비미측정편수: 0, 평균렌더크기MB: 25 });
  assert.ok(r.시행착오상위.some((x) => x.열쇠 === 'AE-경고' && x.횟수 === 1));
  assert.ok(r.관문본보기후보.some((x) => x.편 === 'PULSE_나_20261202' && /검토 준비 안 됨/.test(x.사유)));
});

test('공개 저장소 안전 — 절대경로 · 비밀값 · 메일 꼴을 지우고, 공모전 사례 제목은 감춘다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_샘_20261201/게시/최종확인_이력.jsonl', JSON.stringify({ 결과: '다시', 갈래: ['D:\\SYNK\\비밀 C:/Users/me/x', 'sk-abcdefghijklmnopqrstuvwx', 'a@b.com'] }) + '\n');
  const r = p.모으기();
  const 글 = JSON.stringify(r);
  assert.doesNotMatch(글, /[A-Za-z]:[\\/]|sk-abcdef|a@b\.com|\/home\//);
  assert.deepEqual(r.만족사례.map((x) => x.사례), ['S01', 'S64']);
  assert.equal(r.만족사례[1].제목, '공모전 사례(제목 비공개)');
  assert.ok(r.관문본보기후보.some((x) => x.편 === 'PULSE_샘_20261201' && /다시/.test(x.사유)));
});

test('수집은 원자적으로 쓰고 내용이 같으면 갱신시각을 두며, 요약 · 본보기후보 명령이 돈다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양검사.json', { 걸림: 1, 컷: [{ 판정: '걸림', 밀림: 0.2 }] });
  const 출력 = path.join(p.뿌리, '제작양식', 'PULSE_실사학습.json');
  const 첫 = 환류.쓰기(p.모으기(), 출력, new Date('2026-12-07T00:00:00Z'), { 뿌리: p.뿌리 });
  assert.equal(첫.갱신시각, '2026-12-07T00:00:00.000Z');
  const 둘 = 환류.쓰기(p.모으기(), 출력, new Date('2026-12-08T00:00:00Z'), { 뿌리: p.뿌리 });
  assert.equal(둘.갱신시각, '2026-12-07T00:00:00.000Z', '내용이 같으면 앞 시각');
  assert.deepEqual(fs.readdirSync(path.dirname(출력)).filter((x) => !x.endsWith('.lock.sqlite')), ['PULSE_실사학습.json'], '임시 파일이 남지 않는다(OS 잠금 파일만 곁에 남는다)');
  const 쓴판 = JSON.parse(fs.readFileSync(출력, 'utf8'));
  for (const k of ['판', '갱신시각', '스캔편수', '표본상태', '시행착오상위', '성과지문요약', '포맷별성적', '어도비마감통계', '관문본보기후보', 'PULSE적용규칙']) assert.ok(k in 쓴판, k);
  const 출 = [];
  assert.equal(환류.main(['요약', '--파일', 출력], { 뿌리: p.뿌리, 출력줄: (x) => 출.push(x) }), 0);
  assert.match(출.join('\n'), /시행착오 상위[\s\S]*입모양-걸림/);
  출.length = 0;
  assert.equal(환류.main(['본보기후보', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--json'], { 뿌리: p.뿌리, 출력줄: (x) => 출.push(x) }), 0);
  assert.equal(JSON.parse(출.join(''))[0].판정, '나쁨');
  assert.equal(환류.main(['모름'], { 뿌리: p.뿌리, 오류줄: () => {} }), 2);
  assert.equal(환류.main(['요약', '--파일', path.join(p.뿌리, '없음.json')], { 뿌리: p.뿌리, 오류줄: () => {} }), 1);
  assert.equal(환류.요약줄(null), null);
});

test('정본 파일(docs/마케팅/제작양식/PULSE_실사학습.json)이 있으면 스키마가 맞고 옛 표기 · 절대경로가 없다', () => {
  const 파일 = path.join(__dirname, '..', 'docs', '마케팅', '제작양식', 'PULSE_실사학습.json');
  if (!fs.existsSync(파일)) return;
  const 글 = fs.readFileSync(파일, 'utf8');
  const 판 = JSON.parse(글);
  assert.equal(판.판, 1);
  assert.ok(['가설단계', '유의미'].includes(판.표본상태));
  assert.ok(Array.isArray(판.PULSE적용규칙) && 판.PULSE적용규칙.length <= 6);
  assert.doesNotMatch(글, /OPALINE|OFALIN|[A-Za-z]:\\\\|\/home\/|\/Users\//);
});

// ── 12-07 교차 검수(GPT · 카본) 회귀 ──

test('GA3 · GB10 — 입모양 기록은 게시/입모양.json · 게시/입모양검사.json · <편>/*_입모양 · <편>/게시/(<판>/)*_입모양 모두 읽고, 영상 경로는 파일 이름만', (t) => {
  const p = 판(t);
  const 자리들 = ['게시/입모양.json', '게시/입모양검사.json', 'video_입모양/입모양.json', '게시/video_입모양/입모양.json', '게시/01-instagram/video_입모양/입모양.json'];
  자리들.forEach((자리, i) => p.쓰기(`LAB_실사${i}_20261208/${자리}`, { 영상: 'C:\\Users\\someone\\SYNK\\video.mp4', 걸림: 1, 확인: 0, 컷: [{ 판정: '걸림', 밀림: 0.3 }] }));
  const r = p.모으기();
  assert.equal(r.스캔편수, 5, '입모양 기록만 있어도 실사 편');
  assert.equal(r.시행착오상위.find((x) => x.열쇠 === '입모양-걸림').횟수, 5);
  const 편 = 환류.편읽기(p.폴더, 'LAB_실사4_20261208');
  assert.deepEqual(편.입모양파일, ['게시/01-instagram/video_입모양/입모양.json']);
  assert.doesNotMatch(JSON.stringify(r), /someone|Users/);
});

test('GB5 · GA10 — 검사이력 「걸림」 등급도 세고, 최종확인 실제 규격(미흡 · 등록 갈래)을 세며 자유 메모의 경로 · 메일 · 전화는 어디에도 남지 않는다', (t) => {
  const p = 판(t);
  const 최종 = require('../tools/lib/최종확인.js');
  assert.ok(최종.KINDS.includes('사람굳음') && 최종.KINDS.includes('소리'));
  const 이름 = 'PULSE_미흡_20261205';
  p.쓰기(`${이름}/게시/검사이력.jsonl`, JSON.stringify({ 눈: '올리기전검사', 걸림: [{ 규칙: 'lab-real-lipsync', 등급: '걸림' }, { 규칙: 'x-기록', 등급: '기록' }] }) + '\n');
  const 메모 = '컷 3 굳음 — C:\\Users\\sample\\Desktop\\a.mp4 · /home/sample/x.mp4 · sample@example.com · 010-1234-5678 · +82 10-1234-5678';
  p.쓰기(`${이름}/게시/최종확인_이력.jsonl`, JSON.stringify({ 도구: 'tools/최종확인.js', 결과: '미흡', 시각: '2026-12-05T00:00:00Z', 갈래: ['사람굳음', '26'], 메모 }) + '\n');
  p.쓰기(`${이름}/게시/최종확인.json`, { 도구: 'tools/최종확인.js', 결과: '미흡', 시각: '2026-12-05T01:00:00Z', 갈래: ['소리'], 메모, 파일: [] });
  const r = p.모으기();
  const 열쇠 = r.시행착오상위.map((x) => x.열쇠);
  assert.ok(열쇠.includes('검사:올리기전검사:lab-real-lipsync'), '걸림 등급');
  assert.ok(!열쇠.includes('검사:올리기전검사:x-기록'));
  assert.ok(['최종확인:사람굳음', '최종확인:26', '최종확인:소리'].every((k) => 열쇠.includes(k)), 열쇠.join(','));
  assert.ok(r.관문본보기후보.some((x) => x.편 === 이름 && x.판정 === '나쁨' && /미흡/.test(x.사유)));
  // 12-07 v2 확인 검수 CB6 — 사람 이름 마디(sample) · /home/ · 파일 이름(x.mp4)까지 남지 않는다
  assert.doesNotMatch(JSON.stringify(r), /yuho|example\.com|1234-5678|Desktop|sample|\/home\/|x\.mp4|a\.mp4/);
  assert.equal(환류.지움('연락 010-1234-5678 · +82 10-1234-5678 · 날짜 20261207 · 해시 0101234567ab'), '연락 <전화> · <전화> · 날짜 20261207 · 해시 0101234567ab');
});

test('GB4 — 공모전 사례는 머리글이 아니라 본문에만 출품 · 수상 · 대회가 있어도 제목을 감추고, 실제 장부의 S78도 감춘다', (t) => {
  const p = 판(t);
  fs.mkdirSync(p.폴더, { recursive: true });
  // 지어낸 제목만 쓴다 — 실제 사례 제목 · 말씀은 시험 원문에 적지 않는다(12-07 GB1)
  fs.writeFileSync(p.사례, '## 사례\n\n### S77 · 12-03 · OPALIN 실사 광고 30초\n\n- **말씀:** 「좋아」\n\n### S78 · 12-04 · 가상브랜드 30초 홍보 CF\n\n- **메모:** OPALIN 출품용 판\n\n### S79 · 12-05 · PULSE 실사 대회 준비\n\n## 확인할 것\n\n1. 출품 메모\n');
  assert.deepEqual(p.모으기().만족사례.map((x) => [x.사례, x.제목]), [['S77', 'OPALIN 실사 광고 30초'], ['S78', '공모전 사례(제목 비공개)'], ['S79', '공모전 사례(제목 비공개)']]);
  const 실제 = path.join(__dirname, '..', 'docs', '마케팅', '제작양식', '만족사례_장부.md');
  if (fs.existsSync(실제)) {
    const 사례 = 환류.사례읽기(실제);
    const s78 = 사례.find((x) => x.사례 === 'S78');
    assert.ok(s78, '실제 장부에서 S78을 번호로 찾는다');
    assert.equal(s78.제목, '공모전 사례(제목 비공개)');
    // 원제목은 장부에서 읽어 견주기만 한다(시험 원문에 적지 않는다)
    const 원제목 = (/^### S78 · [^·]+ · (.+)$/m.exec(fs.readFileSync(실제, 'utf8')) || [])[1];
    if (원제목) assert.ok(!JSON.stringify(사례).includes(원제목.trim()));
  }
});

test('12-10에 지운 옛 스톡모델 사례(S21 · S25)는 장부에 남아 있어도 다시 넣지 않는다 — 서버자동화 받기가 다시 만들 때 12-10 결정을 지킨다(12-12)', (t) => {
  const p = 판(t);
  fs.mkdirSync(p.폴더, { recursive: true });
  fs.writeFileSync(p.사례, '## 사례\n\n### S20 · 10-16 · PULSE 실사 첫 컷\n\n### S21 · 10-17 · PULSE 실사 학습 장면\n\n### S25 · 10-19 · PULSE 실사 색보정\n\n### S31 · 10-23 · OPALIN 실사 광고\n');
  assert.deepEqual(환류.사례읽기(p.사례).map((x) => x.사례), ['S20', 'S31']);
  const 실제 = path.join(__dirname, '..', 'docs', '마케팅', '제작양식', '만족사례_장부.md');
  if (fs.existsSync(실제)) assert.deepEqual(환류.사례읽기(실제).filter((x) => ['S21', 'S25'].includes(x.사례)), []);
});

test('GB8 · GB9 · B2 — 지문 없는 성과 편은 지문표본 · 좋음 후보에 안 들고, 지문해시는 확정 영상, 결함 편은 좋음에서 빠지며 좋음 12 · 나쁨 8로 나눈다', (t) => {
  const p = 판(t);
  const 줄 = [];
  for (let i = 0; i < 40; i += 1) {
    const 이름 = `PULSE_편${String(i).padStart(2, '0')}_20261201`;
    p.쓰기(`${이름}/메모.md`, '#');
    // 짝수 편만 지문 — 옛 초안(aaa…, 늦게 잼)과 확정 영상(fff…, 최종확인 봉인)
    if (i % 2 === 0) {
      const 확정 = `${String(i).padStart(2, '0')}${'f'.repeat(62)}`;
      p.쓰기(`${이름}/게시/미디어지문.json`, { 항목: { [`00${'a'.repeat(62)}`]: { 시각: '2026-12-09T00:00:00Z', 지문: 지문({}) }, [확정]: { 시각: '2026-12-01T00:00:00Z', 지문: 지문({}) } } });
      p.쓰기(`${이름}/게시/최종확인.json`, { 결과: '통과', 파일: [{ 경로: 'x/video.mp4', sha256: 확정 }] });
    }
    줄.push({ kind: '판정', post: `ig:${i}`, point: '72h', folder: 이름, metrics: { views: (i + 1) * 100 } });
  }
  // 조회 1·2위(39 · 38) 가운데 38은 입모양 걸림 — 그 기록이 확정 해시에 이어지지 않아 최종 입모양은 미측정: 좋음도 나쁨도 아니다(12-07 v3 GE6)
  p.쓰기('PULSE_편38_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  for (let i = 0; i < 10; i += 1) p.쓰기(`PULSE_나쁨${i}_20261202/게시/입모양.json`, { 걸림: 1, 컷: [] });
  fs.writeFileSync(p.성과, 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  const r = p.모으기();
  assert.deepEqual([r.성과지문요약.성과표본수, r.성과지문요약.지문표본수, r.성과지문요약.표본수, r.표본상태], [40, 20, 20, '가설단계']);
  const 좋음 = r.관문본보기후보.filter((x) => x.판정 === '좋음');
  const 나쁨 = r.관문본보기후보.filter((x) => x.판정 === '나쁨');
  assert.ok(좋음.every((x) => Number(x.편.match(/편(\d+)/)[1]) % 2 === 0), '지문 없는 홀수 편은 좋음 후보가 아니다');
  assert.ok(!좋음.some((x) => x.편 === 'PULSE_편38_20261201'), '초안 걸림이 있는 미측정 편은 좋음에서 뺀다');
  assert.ok(!나쁨.some((x) => x.편 === 'PULSE_편38_20261201'), '확정본에 이어지지 않은 초안 걸림은 나쁨 사유가 아니다');
  assert.ok(좋음.every((x) => x.지문해시 === `${x.편.match(/편(\d+)/)[1]}${'f'.repeat(10)}`), '지문해시는 최종확인 확정 영상');
  assert.equal(좋음.length, 4);
  assert.equal(나쁨.length, 10, '나쁨 몫은 8이지만 좋음이 4뿐이라 남는 자리를 나쁨이 채운다');
  assert.deepEqual(환류.본보기나눔(Array(15).fill('g'), Array(15).fill('b')).join(''), 'g'.repeat(12) + 'b'.repeat(8));
  assert.deepEqual(환류.본보기나눔(Array(15).fill('g'), Array(3).fill('b')).join(''), 'g'.repeat(15) + 'b'.repeat(3));
  assert.deepEqual(환류.본보기나눔(Array(2).fill('g'), Array(30).fill('b')).join(''), 'g'.repeat(2) + 'b'.repeat(18));
  // 성과 장부 fileHash가 있으면 그 영상
  const 편 = 환류.편읽기(p.폴더, 'PULSE_편00_20261201', { 우선해시: [`00${'a'.repeat(62)}`] });
  assert.equal(편.지문해시, `00${'a'.repeat(10)}`);
});

test('B3 · B5 — 주소(https://)는 지우지 않고 닫는 문장 부호를 남기며, BOM이 붙은 JSON도 읽는다', (t) => {
  assert.equal(환류.지움('보기 https://example.org/a 와 http://x.io'), '보기 https://example.org/a 와 http://x.io');
  assert.equal(환류.지움('「D:\\SYNK\\a.mp4」, [C:/x/y]; {/home/u/z}'), '「<경로>」, [<경로>]; {<경로>}');
  const p = 판(t);
  p.쓰기('PULSE_봄_20261201/게시/최종확인.json', '\uFEFF' + JSON.stringify({ 결과: '미흡', 갈래: ['소리'] }));
  p.쓰기('PULSE_봄_20261201/게시/입모양.json', '\uFEFF' + JSON.stringify({ 걸림: 2, 컷: [] }));
  const r = p.모으기();
  assert.ok(r.시행착오상위.some((x) => x.열쇠 === '최종확인:소리'));
  assert.ok(r.시행착오상위.some((x) => x.열쇠 === '입모양-걸림'));
});

test('GB3 · GB7 · B4 — 출력이 입력 파일과 같으면 쓰지 않고 멈추고, 수집 폴더가 없으면 덮어쓰지 않으며, 하위 명령에 맞지 않는 선택은 멈춘다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 원본 = '{"kind":"판정"}\n';
  fs.writeFileSync(p.성과, 원본);
  const 오류 = [];
  const 돌림 = (args) => 환류.main(args, { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: (x) => 오류.push(x) });
  for (const 같은 of [p.성과, p.사례, p.흠, path.join(p.폴더, 'PULSE_가_20261201', '게시', '입모양.json')]) {
    const 앞 = fs.readFileSync(같은, 'utf8');
    assert.equal(돌림(['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 같은]), 1, 같은);
    assert.equal(fs.readFileSync(같은, 'utf8'), 앞, '원본 그대로');
    assert.match(오류.pop(), /덮어쓰지 않는다/);
  }
  // 상대 경로 · 심볼릭 링크로 가리켜도 같은 파일
  const 링크 = path.join(p.뿌리, '링크.jsonl');
  try { fs.symlinkSync(p.성과, 링크); } catch { /* 링크를 못 만드는 환경 */ }
  if (fs.existsSync(링크)) { assert.equal(돌림(['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 링크]), 1); assert.equal(fs.readFileSync(p.성과, 'utf8'), 원본); }
  assert.ok(환류.같은경로(p.성과, path.join(p.뿌리, '.', path.basename(p.성과))));
  // GB7 — 없는 폴더
  const 출력 = path.join(p.뿌리, '학습.json');
  fs.writeFileSync(출력, JSON.stringify({ 판: 1, 스키마: 환류.스키마, 기존: true }));
  assert.equal(돌림(['수집', '--폴더', path.join(p.뿌리, '없는폴더'), '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 출력]), 1);
  assert.match(오류.pop(), /수집 폴더를 읽지 못했다/);
  assert.equal(fs.readFileSync(출력, 'utf8'), JSON.stringify({ 판: 1, 스키마: 환류.스키마, 기존: true }), '기존 학습 파일을 빈 결과로 덮어쓰지 않는다');
  assert.throws(() => 환류.모으기({ 폴더: path.join(p.뿌리, '없는폴더'), 성과파일: p.성과, 사례파일: p.사례, 흠파일: p.흠 }), /수집 폴더/);
  // 정상 수집은 된다
  assert.equal(돌림(['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 출력]), 0, 오류.join('\n'));
  // B4
  assert.equal(돌림(['수집', '--파일', 출력]), 2);
  assert.match(오류.pop(), /수집에는 --파일를 쓰지 않는다/);
  assert.equal(돌림(['요약', '--출력', 출력]), 2);
  assert.equal(돌림(['요약', '--폴더', p.폴더]), 2);
  assert.equal(돌림(['본보기후보', '--출력', 출력]), 2);
  assert.equal(돌림(['수집', '--모름']), 2);
  assert.equal(돌림(['요약', '--파일', 출력, '--json']), 0);
});

test('GB6 — 기본 뿌리는 공용 작업본(영상기준.js와 같은 자리)이다', () => {
  const { 공용작업본 } = require('../tools/lib/공용작업본.js');
  assert.equal(환류.뿌리, 공용작업본(path.resolve(__dirname, '..')));
});

// ── 12-07 2차 교차 검수(GC2~GC17 · CC5 · CC6 · CC10) 회귀 ──

test('GC2 — 편의 후보 기록 자리는 없거나 깨져도 --출력으로 못 덮고, 기존 출력은 학습 결과물 · 빈 파일일 때만 덮는다', (t) => {
  const p = 판(t);
  const 편 = path.join(p.폴더, 'PULSE_가_20261201');
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  p.쓰기('PULSE_가_20261201/게시/미디어지문.json', '{ 깨짐');
  const 오류 = [];
  const 돌림 = (출력) => 환류.main(['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 출력], { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: (x) => 오류.push(x) });
  // 아직 없는 기록 자리(최종확인.json · 검사이력.jsonl · 납품_매니페스트.json · 준비.json)와 깨진 미디어지문.json
  for (const 자리 of ['게시/최종확인.json', '게시/검사이력.jsonl', '납품_매니페스트.json', '게시/준비.json', '게시/미디어지문.json', '게시/최종확인_이력.jsonl']) {
    const f = path.join(편, 자리);
    const 앞 = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
    assert.equal(돌림(f), 1, 자리);
    assert.match(오류.pop(), /덮어쓰지 않는다/);
    assert.equal(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null, 앞, `${자리} 그대로`);
  }
  // 학습 결과물이 아닌 기존 파일은 덮지 않는다
  const 남 = path.join(p.뿌리, '남의.json');
  fs.writeFileSync(남, '{"설정":true}');
  assert.equal(돌림(남), 1);
  assert.match(오류.pop(), /학습 결과물/);
  assert.equal(fs.readFileSync(남, 'utf8'), '{"설정":true}');
  const 글 = path.join(p.뿌리, '메모.txt');
  fs.writeFileSync(글, '메모');
  assert.equal(돌림(글), 1);
  assert.equal(fs.readFileSync(글, 'utf8'), '메모');
  // 빈 파일 · 학습 결과물은 덮는다
  const 빈 = path.join(p.뿌리, '빈.json');
  fs.writeFileSync(빈, '');
  assert.equal(돌림(빈), 0, 오류.join('\n'));
  assert.equal(JSON.parse(fs.readFileSync(빈, 'utf8')).스키마, 'synk-pulse-real-learning/v1');
  assert.equal(돌림(빈), 0, '학습 결과물은 다시 덮는다');
  assert.throws(() => 환류.쓰기(p.모으기(), 남, new Date(), { 뿌리: p.뿌리 }), /학습 결과물/);
});

test('GC3 — 기본 입력을 바꾸고 --출력을 빼면 공용 PULSE_실사학습.json을 덮지 않고 멈춘다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 오류 = [];
  // 12-07 v2 확인 검수 GB4 · CB7 — 진짜 공용 작업본이 아니라 주입한 임시 뿌리의 기본 출력 자리를 본다(시험이 공용 파일을 건드리지 않게)
  const 공용 = path.join(p.뿌리, 환류.기본.출력);
  fs.mkdirSync(path.dirname(공용), { recursive: true });
  fs.writeFileSync(공용, JSON.stringify({ 판: 1, 스키마: 환류.스키마, 기존: true }));
  const 앞 = fs.readFileSync(공용, 'utf8');
  for (const args of [['--폴더', p.폴더], ['--성과', p.성과], ['--만족사례', p.사례], ['--흠갈래', p.흠]]) {
    assert.equal(환류.main(['수집', ...args], { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: (x) => 오류.push(x) }), 2, args[0]);
    assert.equal(오류.pop(), '기본 입력을 바꿀 때는 --출력 <경로>를 함께 지정한다');
  }
  assert.equal(fs.readFileSync(공용, 'utf8'), 앞, '공용 학습 파일은 그대로');
  assert.ok(!fs.existsSync(path.join(p.뿌리, '.tmp')), '멈춘 수집은 git 밖 상태도 남기지 않는다');
});

test('GC4 · CC10 — 공모전 · 비공개 편은 모든 출력에서 같은 익명 이름(공모전편-<sha256 앞 6자리>)으로만 적는다', (t) => {
  const p = 판(t);
  const 이름들 = ['PULSE_화성공모전_20261022', 'PULSE_비밀광고_20261101', 'PULSE_출품광고_20261102'];
  p.쓰기(`${이름들[0]}/게시/입모양.json`, { 걸림: 1, 컷: [] });
  p.쓰기(`${이름들[1]}/게시/준비.json`, { 형식: '오팔린실사', 비공개: true });
  p.쓰기(`${이름들[1]}/게시/입모양.json`, { 걸림: 1, 컷: [] });
  p.쓰기(`${이름들[2]}/게시/준비.json`, { 공모전: '어느 대회' });
  p.쓰기(`${이름들[2]}/게시/최종확인.json`, { 결과: '다시', 갈래: ['소리'] });
  const r = p.모으기();
  const 글 = JSON.stringify(r);
  for (const 이름 of 이름들) assert.ok(!글.includes(이름), 이름);
  assert.ok(!/화성|비밀광고|출품광고/.test(글));
  const 익명 = 이름들.map((x) => 환류.익명이름(x));
  assert.ok(익명.every((x) => /^공모전편-[0-9a-f]{6}$/.test(x)));
  assert.equal(익명[0], `공모전편-${require('node:crypto').createHash('sha256').update(이름들[0]).digest('hex').slice(0, 6)}`);
  const 걸림 = r.시행착오상위.find((x) => x.열쇠 === '입모양-걸림');
  assert.ok(익명.slice(0, 2).includes(걸림.최근편), 걸림.최근편);
  const 후보편 = r.관문본보기후보.map((x) => x.편).sort();
  assert.deepEqual(후보편, [...익명].sort(), '본보기 후보도 같은 익명 이름');
  assert.equal(환류.편읽기(p.폴더, 이름들[1]).공개, 익명[1], '한 번 만든 이름을 그대로 쓴다');
});

test('GC5 · CC6 — 빈칸 든 윈도 경로 · 깃 배시 · 상대 Users 경로 · 밑줄로 붙은 메일을 지운다', () => {
  const 지움 = 환류.지움;
  assert.equal(지움('C:/Work Area/Users/EXAMPLE/private/clip.mp4 다음'), '<경로> 다음');
  assert.equal(지움('보기 C:\\Users\\Hong Gildong\\x.mp4 · 끝'), '보기 <경로> · 끝');
  assert.equal(지움('C:\\Users\\Hong Gildong\\docs'), '<경로>');
  assert.equal(지움('/c/Users/hong/Desktop/a.mp4'), '<경로>');
  assert.equal(지움('../../Users/hong/clip.mp4'), '<경로>');
  assert.equal(지움('파일 PULSE_artist@example.com_20261207'), '파일 <메일>_20261207');
  const 모두 = 지움(['C:/Work Area/Users/EXAMPLE/private/clip.mp4', 'C:\\Users\\Hong Gildong\\x.mp4', '/c/Users/hong/a', '../../Users/hong/b', 'x_artist@example.com_1', 'home/hong/z'].join(' | '));
  assert.doesNotMatch(모두, /EXAMPLE|Hong|Gildong|hong|artist|example\.com|Users|Work Area/);
  assert.equal(지움('보기 https://example.org/a 와 tools/입모양검사.py'), '보기 https://example.org/a 와 tools/입모양검사.py');
});

test('CC5 — 성과 장부 · 만족 사례 · 흠갈래가 없거나 못 읽으면 빈 목록이 아니라 오류로 멈춘다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 없음 = path.join(p.뿌리, '없음');
  const 입력 = { 폴더: p.폴더, 성과파일: p.성과, 사례파일: p.사례, 흠파일: p.흠 };
  assert.throws(() => 환류.모으기({ ...입력, 성과파일: 없음 }), /성과 장부을\(를\) 읽지 못했다/);
  assert.throws(() => 환류.모으기({ ...입력, 사례파일: 없음 }), /만족 사례 장부을\(를\) 읽지 못했다/);
  assert.throws(() => 환류.모으기({ ...입력, 흠파일: 없음 }), /흠갈래을\(를\) 읽지 못했다/);
  assert.throws(() => 환류.모으기({ ...입력, 성과파일: p.폴더 }), /성과 장부/);
  fs.writeFileSync(p.흠, '{ 깨짐');
  assert.throws(() => 환류.모으기(입력), /흠갈래/);
  const 출력 = path.join(p.뿌리, '학습.json');
  assert.equal(환류.main(['수집', '--폴더', p.폴더, '--성과', 없음, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 출력], { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: () => {} }), 1);
  assert.ok(!fs.existsSync(출력));
});

test('GA7 · GA8 · GA9 · GC16 — 26초 초과는 LAB 몽골어 오팔린 학습 편만 세고, PULSE 광고 · 공모전 30초 납품본은 세지 않는다', (t) => {
  const p = 판(t);
  const 긴 = { 항목: { ['d'.repeat(64)]: { 지문: 지문({ 길이: 30 }) } } };
  p.쓰기('PULSE_광고_20261201/게시/미디어지문.json', 긴);
  p.쓰기('LAB_실사광고_20261201/게시/준비.json', { 실사: true });
  p.쓰기('LAB_실사광고_20261201/게시/미디어지문.json', 긴);
  let r = p.모으기();
  assert.ok(!r.시행착오상위.some((x) => x.열쇠 === '길이-26초초과'));
  assert.ok(r.시행착오상위.every((x) => x.횟수 >= 1));
  assert.ok(r.PULSE적용규칙.every((x) => !/26초/.test(x) || /LAB 몽골어 오팔린/.test(x)), r.PULSE적용규칙.join('\n'));
  p.쓰기('LAB_오팔린귀테스트_mn_20261208/게시/미디어지문.json', 긴);
  r = p.모으기();
  const 길이 = r.시행착오상위.find((x) => x.열쇠 === '길이-26초초과');
  assert.equal(길이.횟수, 1);
  assert.equal(길이.최근편, 'LAB_오팔린귀테스트_mn_20261208');
  assert.match(길이.예방규칙, /LAB 몽골어 오팔린/);
  assert.ok(환류.오팔린학습편인가('LAB_x_20261201', { 형식: '오팔린실사' }));
  assert.ok(!환류.오팔린학습편인가('PULSE_오팔린광고_20261201'));
});

test('GC9 — 72시간 줄에 fileHash가 있으면 그 해시의 유효한 지문만 지문표본으로 센다', (t) => {
  const p = 판(t);
  const 해시 = (c) => c.repeat(64);
  const 줄 = [];
  // 가: fileHash가 지문과 맞음 → 셈 / 나: fileHash가 다른 영상 → 안 셈 / 다: 맞지만 측정값이 없음 → 안 셈 / 라: fileHash 없음 + 지문 → 셈
  const 편들 = { PULSE_가_20261201: ['a', 'a', true], PULSE_나_20261201: ['b', 'c', true], PULSE_다_20261201: ['d', 'd', false], PULSE_라_20261201: [null, 'e', true] };
  for (const [이름, [줄해시, 지문해시, 유효]] of Object.entries(편들)) {
    p.쓰기(`${이름}/게시/미디어지문.json`, { 항목: { [해시(지문해시)]: { 지문: 유효 ? 지문({}) : {} } } });
    줄.push({ kind: '판정', post: 이름, point: '72h', folder: 이름, metrics: { views: 100 }, ...(줄해시 ? { fileHash: 해시(줄해시) } : {}) });
  }
  fs.writeFileSync(p.성과, 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  const r = p.모으기();
  assert.equal(r.성과지문요약.성과표본수, 4);
  assert.equal(r.성과지문요약.지문표본수, 2, '가 · 라만');
});

test('GC10 — 초안 입모양 걸림은 시행착오에 남지만, 최종 확인 통과 + 확정 영상 걸림 0이면 나쁨 본보기가 아니다', (t) => {
  const p = 판(t);
  const 이름 = 'PULSE_입고침_20261203';
  p.쓰기(`${이름}/게시/draft_입모양/입모양.json`, { 영상: 'draft.mp4', 걸림: 2, 컷: [{ 판정: '걸림', 밀림: 0.3 }] });
  p.쓰기(`${이름}/게시/final_입모양/입모양.json`, { 영상: '../final.mp4', 걸림: 0, 컷: [] });
  p.쓰기(`${이름}/게시/최종확인.json`, { 결과: '통과', 파일: [{ 경로: '게시/final.mp4', sha256: 'f'.repeat(64) }] });
  let r = p.모으기();
  assert.ok(r.시행착오상위.some((x) => x.열쇠 === '입모양-걸림' && x.횟수 === 1), '초안 걸림은 시행착오로 센다');
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 이름), '나쁨 본보기가 아니다');
  // 확정 영상 기록에 걸림이 있으면 나쁨
  p.쓰기(`${이름}/게시/final_입모양/입모양.json`, { 영상: 'final.mp4', 걸림: 1, 컷: [] });
  r = p.모으기();
  assert.ok(r.관문본보기후보.some((x) => x.편 === 이름 && /입모양 걸림 1/.test(x.사유)));
});

test('GC11 — 납품 매니페스트는 확정 납품 해시 → 가장 늦은 generatedAt으로 고르고, 가릴 수 없으면 본보기 판정을 보류한다', (t) => {
  const p = 판(t);
  const 확정 = 'a'.repeat(64);
  // 가: 옛 판(늦은 시각이지만 다른 납품) · 확정 판(검토 준비됨)
  p.쓰기('PULSE_가_20261201/게시/최종확인.json', { 결과: '통과', 파일: [{ 경로: '게시/final.mp4', sha256: 확정 }] });
  p.쓰기('PULSE_가_20261201/마감/a/납품_매니페스트.json', { generatedAt: '2026-12-01T00:00:00Z', ae: { warningsCount: 0 }, cacheGuard: { status: 'ok' }, readyForReview: true, files: { deliveryMp4: { sha256: 확정, bytes: 10e6 } } });
  p.쓰기('PULSE_가_20261201/마감/b/납품_매니페스트.json', { generatedAt: '2026-12-05T00:00:00Z', ae: { warningsCount: 3 }, cacheGuard: { status: 'warn' }, readyForReview: false, files: { deliveryMp4: { sha256: 'b'.repeat(64), bytes: 10e6 } } });
  // 나: 해시 없음 — 가장 늦은 generatedAt
  p.쓰기('PULSE_나_20261201/마감/a/납품_매니페스트.json', { generatedAt: '2026-12-01T00:00:00Z', ae: { warningsCount: 3 }, readyForReview: false });
  p.쓰기('PULSE_나_20261201/마감/b/납품_매니페스트.json', { generatedAt: '2026-12-06T00:00:00Z', ae: { warningsCount: 0 }, cacheGuard: { status: 'ok' }, readyForReview: true });
  // 다: 시각이 같고 내용이 다름 → 보류
  const 같은때 = new Date('2026-12-02T00:00:00Z');
  p.쓰기('PULSE_다_20261201/마감/a/납품_매니페스트.json', { ae: { warningsCount: 3 }, readyForReview: false });
  p.쓰기('PULSE_다_20261201/마감/b/납품_매니페스트.json', { ae: { warningsCount: 0 }, readyForReview: true });
  for (const x of ['a', 'b']) fs.utimesSync(path.join(p.폴더, 'PULSE_다_20261201', '마감', x, '납품_매니페스트.json'), 같은때, 같은때);
  p.쓰기('PULSE_다_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const r = p.모으기();
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_가_20261201'), '확정 납품 매니페스트(검토 준비됨)를 본다');
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_나_20261201'), '가장 늦은 매니페스트를 본다');
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_다_20261201'), '가릴 수 없으면 본보기 판정 보류(입모양 걸림이 있어도)');
  assert.equal(r.어도비마감통계.마감편수, 2);
  assert.equal(r.어도비마감통계.AE경고0건율, 1);
  assert.ok(!r.시행착오상위.some((x) => x.열쇠 === 'AE-경고'));
});

test('GC12 — 경고 수(ae.warningsCount · ae.warnings)가 없는 매니페스트는 AE경고0건율에서 빼고 경고미측정편수로 센다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/납품_매니페스트.json', { ae: { warningsCount: 0 }, cacheGuard: { status: 'ok' }, readyForReview: true });
  p.쓰기('PULSE_나_20261201/납품_매니페스트.json', { ae: { warnings: ['x'] }, cacheGuard: { status: 'ok' }, readyForReview: true });
  p.쓰기('PULSE_다_20261201/납품_매니페스트.json', { ae: {}, cacheGuard: { status: 'ok' }, readyForReview: true });
  p.쓰기('PULSE_라_20261201/납품_매니페스트.json', { cacheGuard: { status: 'ok' }, readyForReview: true });
  const r = p.모으기();
  assert.equal(r.어도비마감통계.마감편수, 4);
  assert.equal(r.어도비마감통계.경고미측정편수, 2);
  assert.equal(r.어도비마감통계.AE경고0건율, 0.5);
});

test('GC14 · GC15 — 상위 · 하위 25% 묶음 지문을 남기고 요약줄에 보이며, 조회가 동률이면 성과 본보기 후보를 내지 않는다', (t) => {
  const p = 판(t);
  const 줄 = [];
  for (let i = 0; i < 8; i += 1) {
    const 이름 = `PULSE_편${i}_20261201`;
    p.쓰기(`${이름}/게시/미디어지문.json`, { 항목: { [`${i}${'c'.repeat(63)}`]: { 지문: 지문({ 컷: i < 4 ? 1.5 : 3, 무음: i < 4 ? 0.1 : 0.3, 소리: i < 4 }) } } });
    줄.push({ kind: '판정', post: `p${i}`, point: '72h', folder: 이름, metrics: { views: (8 - i) * 100 } });
  }
  fs.writeFileSync(p.성과, 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  let r = p.모으기();
  const s = r.성과지문요약;
  assert.equal(s.성과표본수, 8);
  assert.equal(s.지문표본수, 8);
  assert.deepEqual(s.상위25지문, { 유효표본수: 2, 컷간격중앙초: 1.5, 첫3초소리비율: 1, 무음비율: 0.1 });
  assert.deepEqual(s.하위25지문, { 유효표본수: 2, 컷간격중앙초: 3, 첫3초소리비율: 0, 무음비율: 0.3 });
  assert.equal(r.관문본보기후보.filter((x) => x.판정 === '좋음').length, 2);
  const 요 = 환류.요약줄(r);
  assert.equal(요.성과표본수, 8);
  assert.match(요.지문글, /상위25% 유효 2편 · 컷 간격 중앙 1.5초 · 첫 3초 소리 1 · 무음 0.1 \/ 하위25% 유효 2편/);
  assert.match(환류.요약글(r), /상위25% 유효 2편/);
  // 모두 0회 — 동률
  fs.writeFileSync(p.성과, 줄.map((x) => JSON.stringify({ ...x, metrics: { views: 0 } })).join('\n') + '\n');
  r = p.모으기();
  assert.equal(r.성과지문요약.동률, true);
  assert.equal(r.관문본보기후보.filter((x) => x.판정 === '좋음').length, 0);
  // 상위 최소 = 하위 최대(가운데가 모두 같음)
  assert.deepEqual(환류.성과요약(new Map([['a', { 조회: 5 }], ['b', { 조회: 5 }], ['c', { 조회: 5 }], ['d', { 조회: 5 }]])).상위이름, []);
  assert.deepEqual(환류.성과요약(new Map([['a', { 조회: 9 }], ['b', { 조회: 5 }], ['c', { 조회: 5 }], ['d', { 조회: 1 }]])).상위이름, ['a']);
});

test('GC17 — 요약할 수 없는 JSON({})은 null · 종료 0이 아니라 오류 · 종료 1', (t) => {
  const p = 판(t);
  const 파일 = path.join(p.뿌리, '빈판.json');
  fs.writeFileSync(파일, '{}');
  const 출 = []; const 오류 = [];
  for (const 더 of [[], ['--json']]) {
    assert.equal(환류.main(['요약', '--파일', 파일, ...더], { 뿌리: p.뿌리, 출력줄: (x) => 출.push(x), 오류줄: (x) => 오류.push(x) }), 1);
  }
  assert.deepEqual(출, []);
  assert.equal(오류.length, 2);
  assert.match(오류[0], /요약할 내용이 없다/);
});

test('쓰기 — 내용이 같으면 파일을 다시 쓰지 않고 바뀜 false, 다르면 true(게시성과.js 자동 갱신이 이것으로 올릴지 정한다)', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 출력 = path.join(p.뿌리, '학습.json');
  assert.equal(환류.쓰기(p.모으기(), 출력, new Date('2026-12-07T00:00:00Z'), { 뿌리: p.뿌리 }).바뀜, true);
  const 앞시각 = fs.statSync(출력).mtimeMs;
  const 둘 = 환류.쓰기(p.모으기(), 출력, new Date('2026-12-08T00:00:00Z'), { 뿌리: p.뿌리 });
  assert.equal(둘.바뀜, false);
  assert.ok(!Object.keys(둘).includes('바뀜'), '파일 본문에는 들지 않는다');
  assert.equal(fs.statSync(출력).mtimeMs, 앞시각);
  p.쓰기('PULSE_나_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  assert.equal(환류.쓰기(p.모으기(), 출력, new Date(), { 뿌리: p.뿌리 }).바뀜, true);
});

// ── 12-07 v2 확인 검수(GD3~GD15 · GA8 · CB5~CB7 · CD1 · CD3 · GB4) 회귀 ──
const 학습상태 = require('../tools/lib/실사학습상태.js');
const { OS잠금 } = require('../tools/lib/OS잠금.js');
const sha = (x) => require('node:crypto').createHash('sha256').update(x).digest('hex');

test('GD3 — 편 뿌리 준비.json · 게시/준비.json 둘 다 비공개 표시를 읽고, 깨진 준비.json이 있으면 그 편을 익명으로 적는다', (t) => {
  const p = 판(t);
  const 이름들 = ['PULSE_뿌리비공개_20261201', 'PULSE_뿌리공모_20261202', 'PULSE_깨진준비_20261203', 'PULSE_깨진뿌리_20261204'];
  p.쓰기(`${이름들[0]}/준비.json`, { 비공개: true });
  p.쓰기(`${이름들[1]}/준비.json`, { 공모전: true });
  p.쓰기(`${이름들[1]}/게시/준비.json`, { 형식: '오팔린실사' });
  p.쓰기(`${이름들[2]}/게시/준비.json`, '{ 깨짐');
  p.쓰기(`${이름들[3]}/준비.json`, '[1, 2]');
  for (const 이름 of 이름들) p.쓰기(`${이름}/게시/입모양.json`, { 걸림: 1, 컷: [] });
  p.쓰기('PULSE_공개_20261205/준비.json', { 형식: '오팔린실사' });
  p.쓰기('PULSE_공개_20261205/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 글 = JSON.stringify(p.모으기());
  for (const 이름 of 이름들) {
    assert.ok(!글.includes(이름), 이름);
    assert.ok(글.includes(환류.익명이름(이름)), `${이름} → 익명`);
  }
  assert.ok(글.includes('PULSE_공개_20261205'), '비공개 표시가 없는 편은 이름 그대로');
  assert.deepEqual(환류.준비읽기(path.join(p.폴더, 이름들[2])).깨짐, true);
  assert.deepEqual(환류.준비읽기(path.join(p.폴더, 'PULSE_공개_20261205')).깨짐, false);
});

test('GD4 — 밑줄 라벨 안 전화번호 · sk- 토큰, 빈칸 든 POSIX · macOS 사람 경로를 통째로 지운다', () => {
  const 지움 = 환류.지움;
  assert.equal(지움('PULSE_010-0000-0000_20261207'), 'PULSE_<전화>_20261207');
  assert.equal(지움('PULSE_sk-abcdefghijklmnopqrstuvwxyz0123 끝'), 'PULSE_<비밀값> 끝');
  assert.equal(지움('/Users/Example Person/project/clip.mp4 다음'), '<경로> 다음');
  assert.equal(지움('보기 /home/Example Person/work/take 2/x.mp4'), '보기 <경로>');
  const 모두 = 지움(['PULSE_010-0000-0000_20261207', 'PULSE_sk-abcdefghijklmnopqrstuvwxyz0123', '/Users/Example Person/project/clip.mp4', '/home/Example Person/a b/c.mov'].join(' · '));
  assert.doesNotMatch(모두, /0000|sk-|abcdefghij|Example|Person|project|clip|Users|home|c\.mov/);
  assert.equal(지움('날짜 20261207 · 해시 0101234567ab · tools/입모양검사.py'), '날짜 20261207 · 해시 0101234567ab · tools/입모양검사.py');
});

test('GD5 — 꼭 있어야 하는 성과 장부에 못 읽는 줄이 있으면 줄 번호로 멈추고 기존 공개 학습 파일을 덮지 않는다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  fs.writeFileSync(p.성과, `${JSON.stringify({ kind: '판정', point: '72h', folder: 'PULSE_가_20261201', metrics: { views: 1 } })}\n{ 깨진 줄\n`);
  assert.throws(() => p.모으기(), /성과 장부 2번째 줄/);
  const 출력 = path.join(p.뿌리, '학습.json');
  const 앞 = JSON.stringify({ 판: 1, 스키마: 환류.스키마, 기존: true });
  fs.writeFileSync(출력, 앞);
  const 오류 = [];
  assert.equal(환류.main(['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 출력], { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: (x) => 오류.push(x) }), 1);
  assert.match(오류.pop(), /2번째 줄/);
  assert.equal(fs.readFileSync(출력, 'utf8'), 앞);
  // 빈 줄만 있는 장부는 그대로 빈 성과
  fs.writeFileSync(p.성과, '\n\n');
  assert.equal(p.모으기().성과지문요약.성과표본수, 0);
});

test('GD6 — 수집 · 쓰기는 출력마다 OS 잠금을 쥐고, 다른 쪽이 쥐고 있으면 쓰지 않고 멈춘다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 출력 = path.join(p.뿌리, '학습.json');
  const 남잠금 = OS잠금(`${출력}.lock.sqlite`, { 기다림ms: 0 });
  assert.ok(!남잠금.busy);
  try {
    assert.throws(() => 환류.쓰기(p.모으기(), 출력, new Date(), { 뿌리: p.뿌리, 기다림ms: 20 }), /다른 수집이 쓰는 중/);
    assert.ok(!fs.existsSync(출력));
  } finally { 남잠금.풀기(); }
  // 수집 시작부터 교체까지 잠금을 쥔다 — 그 사이(지금())에 다른 쪽은 못 잡는다
  let 그사이 = null;
  const 지금 = () => { const 다른 = OS잠금(`${출력}.lock.sqlite`, { 기다림ms: 0 }); 그사이 = Boolean(다른.busy); if (!다른.busy) 다른.풀기(); return new Date('2026-12-07T00:00:00Z'); };
  assert.equal(환류.main(['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 출력], { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: () => {}, 지금 }), 0);
  assert.equal(그사이, true, '수집 중에는 잠겨 있다');
  const 뒤 = OS잠금(`${출력}.lock.sqlite`, { 기다림ms: 0 });
  assert.ok(!뒤.busy, '끝나면 풀린다');
  뒤.풀기();
});

test('GA8 · CB5 · CD1 · GD14 — 내용이 같으면 바이트 · 갱신시각을 두고, 수집마다 마지막수집시각 · 쓴 바이트 SHA-256을 git 밖 상태에 남긴다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 출력 = path.join(p.뿌리, 'docs', '학습.json');
  const 첫 = 환류.쓰기(p.모으기(), 출력, new Date('2026-12-07T00:00:00Z'), { 뿌리: p.뿌리 });
  assert.equal(첫.바뀜, true);
  const 바이트 = fs.readFileSync(출력);
  assert.equal(학습상태.마지막쓰기읽기(p.뿌리, 출력).sha256, sha(바이트));
  const 첫수집 = 학습상태.마지막수집읽기(p.뿌리, 출력);
  assert.ok(첫수집);
  assert.ok(학습상태.도구가쓴그대로인가(p.뿌리, 출력));
  assert.ok(fs.existsSync(path.join(p.뿌리, '.tmp', '실사학습_마지막수집.json')));
  // 같은 내용을 다른 꼴(한 줄 · CRLF 없음)로 둔 파일도 바이트를 건드리지 않는다
  const 한줄 = JSON.stringify(JSON.parse(바이트.toString('utf8')));
  fs.writeFileSync(출력, 한줄);
  const 둘 = 환류.쓰기(p.모으기(), 출력, new Date('2026-12-09T00:00:00Z'), { 뿌리: p.뿌리 });
  assert.equal(둘.바뀜, false);
  assert.equal(둘.갱신시각, '2026-12-07T00:00:00.000Z');
  assert.equal(fs.readFileSync(출력, 'utf8'), 한줄, '바이트 그대로');
  // 쓰지 않은 회차는 디스크를 다시 읽어 사람이 고친 바이트를 도구 몫으로 적지 않는다 — 마지막으로 쓴 글의 해시 그대로(12-07 v3 GC7 · GD1)
  assert.equal(학습상태.마지막쓰기읽기(p.뿌리, 출력).sha256, sha(바이트), '도구가 쓴 글의 해시 그대로');
  assert.equal(학습상태.도구가쓴그대로인가(p.뿌리, 출력), false, '사람이 다시 꼴을 바꾼 파일은 도구 몫이 아니다');
  assert.ok(Date.parse(학습상태.마지막수집읽기(p.뿌리, 출력)) >= Date.parse(첫수집));
  // 4번째 인자 없이 부르는 게시성과.js 꼴도 그대로 돈다(판.바뀜)
  assert.equal(typeof 환류.쓰기.length, 'number');
});

test('GD7 — 해시 없는 72시간 성과의 대체 지문은 유효지문(측정 1개 이상)에 든 항목만, 빈 지문은 지문표본으로 세지 않는다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_빈_20261201/게시/미디어지문.json', { 항목: { ['e'.repeat(64)]: { 지문: {} } } });
  p.쓰기('PULSE_참_20261201/게시/미디어지문.json', { 항목: { ['f'.repeat(64)]: { 지문: 지문({}) } } });
  fs.writeFileSync(p.성과, ['PULSE_빈_20261201', 'PULSE_참_20261201'].map((이름) => JSON.stringify({ kind: '판정', post: 이름, point: '72h', folder: 이름, metrics: { views: 10 } })).join('\n') + '\n');
  const r = p.모으기();
  assert.equal(r.성과지문요약.성과표본수, 2);
  assert.equal(r.성과지문요약.지문표본수, 1, '빈 지문 편은 빠진다');
  assert.equal(환류.편읽기(p.폴더, 'PULSE_빈_20261201').지문해시, null);
});

test('GD8 — 72시간 조회와 지문을 영상 해시로 먼저 잇고, 상위 · 하위 묶음 지문과 좋음 후보 지문해시가 같은 잇기 결과를 쓴다', (t) => {
  const p = 판(t);
  const 줄 = [];
  const 편 = (i) => `PULSE_편${i}_20261201`;
  for (let i = 0; i < 4; i += 1) {
    const 맞음 = `${i}${'a'.repeat(63)}`;
    const 항목 = { [맞음]: { 시각: '2026-12-01T00:00:00Z', 지문: 지문({ 컷: i === 0 ? 1.5 : 3 }) } };
    // 편0에는 더 늦게 잰 다른 영상 지문(컷 9초)도 있다 — 72시간 줄 해시와 맞는 것만 써야 한다
    if (i === 0) 항목[`9${'b'.repeat(63)}`] = { 시각: '2026-12-09T00:00:00Z', 지문: 지문({ 컷: 9 }) };
    p.쓰기(`${편(i)}/게시/미디어지문.json`, { 항목 });
    줄.push({ kind: '판정', post: `p${i}`, point: '72h', folder: 편(i), metrics: { views: (4 - i) * 100 }, fileHash: 맞음 });
  }
  // 편0의 다른 영상(지문 없음) 72시간 줄 — 조회가 커도 잇기 결과에 더하지 않는다
  줄.push({ kind: '판정', post: 'p0b', point: '72h', folder: 편(0), metrics: { views: 5000 }, fileHash: 'c'.repeat(64) });
  fs.writeFileSync(p.성과, 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  const r = p.모으기();
  assert.equal(r.성과지문요약.지문표본수, 4);
  assert.equal(r.성과지문요약.상위25중앙, 400, '이어진 영상의 조회만');
  assert.equal(r.성과지문요약.상위25지문.컷간격중앙초, 1.5, '묶음 지문은 72시간 해시의 지문');
  const 좋음 = r.관문본보기후보.filter((x) => x.판정 === '좋음');
  assert.deepEqual(좋음.map((x) => [x.편, x.지문해시]), [[편(0), `0${'a'.repeat(11)}`]]);
  assert.match(좋음[0].사유, /400회/);
});

test('GD9 — 확정 납품 해시가 있으면 해시가 분명히 다른 매니페스트는 시각으로 고르지 않고, 해시 없는 것만 시각 대체, 남는 게 없으면 보류', (t) => {
  const p = 판(t);
  const 확정 = 'a'.repeat(64);
  const 확인 = { 결과: '통과', 파일: [{ 경로: '게시/final.mp4', sha256: 확정 }] };
  // 가: 다른 해시(늦음 · 준비 안 됨) + 해시 없음(이름 · 준비됨) → 해시 없는 것
  p.쓰기('PULSE_가_20261201/게시/최종확인.json', 확인);
  p.쓰기('PULSE_가_20261201/마감/a/납품_매니페스트.json', { generatedAt: '2026-12-01T00:00:00Z', cacheGuard: { status: 'ok' }, readyForReview: true });
  p.쓰기('PULSE_가_20261201/마감/b/납품_매니페스트.json', { generatedAt: '2026-12-05T00:00:00Z', cacheGuard: { status: 'warn' }, readyForReview: false, files: { deliveryMp4: { sha256: 'b'.repeat(64) } } });
  // 나: 다른 해시 매니페스트뿐 → 보류(입모양 걸림이 있어도 본보기 판정 없음)
  p.쓰기('PULSE_나_20261201/게시/최종확인.json', 확인);
  p.쓰기('PULSE_나_20261201/납품_매니페스트.json', { cacheGuard: { status: 'warn' }, readyForReview: false, files: { deliveryMp4: { sha256: 'b'.repeat(64) } } });
  p.쓰기('PULSE_나_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const r = p.모으기();
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_가_20261201'));
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_나_20261201'));
  assert.equal(r.어도비마감통계.마감편수, 1);
  assert.equal(r.어도비마감통계.캐시가드통과율, 1);
  // 확정 해시가 없으면 해시가 있어도 시각으로 고른다
  const 파일 = path.join(p.폴더, 'PULSE_나_20261201', '납품_매니페스트.json');
  assert.equal(환류.매니페스트고르기([파일], [확정]).보류, true);
  assert.equal(환류.매니페스트고르기([파일], []).파일, 파일);
});

test('GD10 — 입모양 기록의 영상sha256을 확정 해시와 견주고, 해시 없는 옛 기록이 같은 이름으로 여럿이면 최종 판정을 보류한다', (t) => {
  const p = 판(t);
  const 확정 = 'f'.repeat(64);
  const 확인 = { 결과: '통과', 파일: [{ 경로: '게시/final.mp4', sha256: 확정 }] };
  // 가: 이름은 final.mp4지만 해시가 다른 기록(걸림 1)뿐 → 확정본 기록이 아니다 → 최종 입모양 미측정(초안 걸림을 나쁨 사유로 끌어오지 않는다, 12-07 v3 GE6 · GC5)
  p.쓰기('PULSE_가_20261201/게시/최종확인.json', 확인);
  p.쓰기('PULSE_가_20261201/게시/final_입모양/입모양.json', { 영상: 'final.mp4', 영상sha256: 'e'.repeat(64), 걸림: 1, 컷: [] });
  // 나: 해시가 맞는 기록(걸림 0) + 초안(걸림 2) → 나쁨 아님
  p.쓰기('PULSE_나_20261201/게시/최종확인.json', 확인);
  p.쓰기('PULSE_나_20261201/게시/final_입모양/입모양.json', { 영상: 'renamed.mp4', 영상sha256: 확정, 걸림: 0, 컷: [] });
  p.쓰기('PULSE_나_20261201/게시/draft_입모양/입모양.json', { 영상: 'draft.mp4', 걸림: 2, 컷: [] });
  // 다: 해시 없는 옛 기록 둘이 같은 이름(final.mp4) — 걸림 0 · 1 → 보류(나쁨 · 좋음 모두 아님)
  p.쓰기('PULSE_다_20261201/게시/최종확인.json', 확인);
  p.쓰기('PULSE_다_20261201/게시/a_입모양/입모양.json', { 영상: 'final.mp4', 걸림: 0, 컷: [] });
  p.쓰기('PULSE_다_20261201/게시/b_입모양/입모양.json', { 영상: 'final.mp4', 걸림: 1, 컷: [] });
  const r = p.모으기();
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_가_20261201'), '확정 해시에 이어진 기록이 없으면 나쁨 · 좋음 모두 아니다');
  assert.equal(환류.편읽기(p.폴더, 'PULSE_가_20261201').최종입모양, null, '최종 입모양 미측정');
  assert.ok(r.시행착오상위.some((x) => x.열쇠 === '입모양-걸림'), '초안 걸림은 시행착오상위에만 센다');
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_나_20261201'));
  assert.ok(!r.관문본보기후보.some((x) => x.편 === 'PULSE_다_20261201'));
  assert.equal(환류.편읽기(p.폴더, 'PULSE_다_20261201').입모양보류, true);
});

test('GD11 — 컷에 원인코드가 있으면 그대로 세고, 옛 기록은 |밀림| ≥ 0.12 · (최고 - 자리) ≥ 0.20일 때만 밀림', () => {
  const 셈 = (컷) => 환류.입원인셈([{ 값: { 컷 } }]);
  assert.equal(셈([{ 판정: '걸림', 밀림: 0.01, 원인코드: ['밀림'] }]).밀림, 1, '코드가 있으면 값과 상관없이');
  assert.equal(셈([{ 판정: '걸림', 밀림: 0.5, 자리: 0, 최고: 0.6, 원인코드: [] }]).밀림, 0, '빈 코드는 원인 없음');
  assert.equal(셈([{ 판정: '걸림', 밀림: 0.3, 자리: 0.3, 최고: 0.4 }]).밀림, 0, '옛 기록 — 최고와의 차가 작으면 아님');
  assert.equal(셈([{ 판정: '확인', 밀림: -0.3, 자리: 0.1, 최고: 0.3 }]).밀림, 1);
  assert.equal(셈([{ 판정: '통과', 밀림: 0.12, 자리: 0.1, 최고: 0.35 }]).밀림, 1, '옛 기록 규칙은 두 값만 본다');
  const x = 셈([{ 판정: '걸림', 원인코드: ['멈춤'] }, { 판정: '걸림', 원인코드: ['굳음', '무음입'] }, { 판정: '확인', 까닭: ['입이 1.2초 굳어 있다'] }]);
  assert.deepEqual([x.굳음, x.무음입, x.검사컷수, x.걸림컷수], [3, 1, 3, 2]);
});

test('CD3 — cacheGuard · readyForReview 칸이 없는 매니페스트는 미측정이라 사건 · 나쁨 판정 · 비율 분모에서 뺀다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/납품_매니페스트.json', { ae: { warningsCount: 0 } });
  p.쓰기('PULSE_나_20261201/납품_매니페스트.json', { ae: { warningsCount: 0 }, cacheGuard: { status: 'ok' }, readyForReview: true });
  p.쓰기('PULSE_다_20261201/납품_매니페스트.json', { ae: { warningsCount: 0 }, cacheGuard: { status: 'warn' }, readyForReview: false });
  const r = p.모으기();
  const 열쇠 = r.시행착오상위.map((x) => x.열쇠);
  assert.equal(r.시행착오상위.find((x) => x.열쇠 === 'AE-캐시가드').횟수, 1);
  assert.equal(r.시행착오상위.find((x) => x.열쇠 === 'AE-검토준비안됨').횟수, 1);
  assert.ok(열쇠.includes('AE-캐시가드'));
  assert.deepEqual(r.관문본보기후보.map((x) => x.편), ['PULSE_다_20261201'], '미측정 편은 나쁨이 아니다');
  assert.equal(r.어도비마감통계.캐시가드통과율, 0.5, '분모는 잰 두 편');
  assert.equal(r.어도비마감통계.캐시가드미측정편수, 1);
  assert.equal(r.어도비마감통계.검토준비미측정편수, 1);
});

test('GD13 — 26초 상한은 몽골 대상 LAB 오팔린 학습 편만(_en_ 등 다른 언어 · 공모전 · 광고 제외)', (t) => {
  assert.ok(환류.오팔린학습편인가('LAB_오팔린귀테스트_mn_20261208'));
  assert.ok(환류.오팔린학습편인가('LAB_오팔린귀테스트_20261208'));
  assert.ok(!환류.오팔린학습편인가('LAB_오팔린귀테스트_en_20261208'));
  assert.ok(!환류.오팔린학습편인가('LAB_오팔린귀테스트_ko_20261208'));
  assert.ok(!환류.오팔린학습편인가('LAB_오팔린귀테스트_20261208', { 공모전: true }));
  assert.ok(!환류.오팔린학습편인가('LAB_오팔린광고_20261208'));
  assert.ok(!환류.오팔린학습편인가('LAB_오팔린_CF_20261208'));
  assert.ok(!환류.오팔린학습편인가('LAB_오팔린귀테스트_20261208', { 광고: true }));
  assert.ok(!환류.오팔린학습편인가('LAB_오팔린귀테스트_20261208', { 언어: 'en' }));
  const p = 판(t);
  const 긴 = { 항목: { ['d'.repeat(64)]: { 지문: 지문({ 길이: 30 }) } } };
  p.쓰기('LAB_오팔린귀테스트_en_20261208/게시/미디어지문.json', 긴);
  p.쓰기('LAB_오팔린현지어인사_20261208/게시/준비.json', { 공모전: true });
  p.쓰기('LAB_오팔린현지어인사_20261208/게시/미디어지문.json', 긴);
  assert.ok(!p.모으기().시행착오상위.some((x) => x.열쇠 === '길이-26초초과'));
});

test('GD15 — 입모양 열쇠는 횟수와 함께 컷통계(검사컷수 · 걸림컷수 · 재검사해소편수)를 남기고 요약줄 기획 참고 블록에 넘긴다', (t) => {
  const p = 판(t);
  const 확정 = 'f'.repeat(64);
  p.쓰기('PULSE_가_20261201/게시/최종확인.json', { 결과: '통과', 파일: [{ 경로: '게시/final.mp4', sha256: 확정 }] });
  p.쓰기('PULSE_가_20261201/게시/draft_입모양/입모양.json', { 영상: 'draft.mp4', 걸림: 1, 확인: 0, 컷: [{ 판정: '걸림', 원인코드: ['밀림'] }, { 판정: '통과', 원인코드: [] }] });
  p.쓰기('PULSE_가_20261201/게시/final_입모양/입모양.json', { 영상: 'final.mp4', 영상sha256: 확정, 걸림: 0, 확인: 0, 컷: [{ 판정: '통과', 원인코드: [] }] });
  p.쓰기('PULSE_나_20261201/게시/입모양.json', { 걸림: 1, 컷: [{ 판정: '걸림', 원인코드: ['밀림', '굳음'] }] });
  const r = p.모으기();
  assert.deepEqual(r.컷통계, { 검사컷수: 4, 걸림컷수: 2, 재검사해소편수: 1 });
  const 밀림 = r.시행착오상위.find((x) => x.열쇠 === '입모양-밀림');
  assert.equal(밀림.횟수, 2);
  assert.deepEqual(밀림.컷통계, { 검사컷수: 4, 걸림컷수: 2, 재검사해소편수: 1 });
  assert.deepEqual(r.시행착오상위.find((x) => x.열쇠 === '입모양-굳음').컷통계, { 검사컷수: 1, 걸림컷수: 1, 재검사해소편수: 0 });
  const 요 = 환류.요약줄(r);
  assert.deepEqual(요.컷통계, r.컷통계);
  assert.ok(요.착오.some((x) => x.컷통계));
  assert.match(환류.요약글(r), /입모양 컷 통계 {2}검사 4컷 · 걸림 2컷 · 재검사로 풀린 편 1편/);
});

test('GB4 · CB7 — main(argv, { 뿌리 })는 주입한 임시 뿌리의 기본 입력 · 출력 · 상태만 쓰고 공용 작업본을 건드리지 않는다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'real-learn-root-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 쓰기 = (상대, 글) => { const f = path.join(뿌리, 상대); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 글); };
  쓰기(`${환류.기본.폴더}/PULSE_가_20261201/게시/입모양.json`, JSON.stringify({ 걸림: 1, 컷: [] }));
  쓰기(환류.기본.성과, '');
  쓰기(환류.기본.만족사례, '## 사례\n');
  쓰기(환류.기본.흠갈래, JSON.stringify({ 줄: [] }));
  const 공용 = path.join(환류.뿌리, 환류.기본.출력);
  const 공용상태 = path.join(환류.뿌리, 학습상태.수집파일);
  const 앞 = [공용, 공용상태].map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null));
  const 출 = [];
  assert.equal(환류.main(['수집'], { 뿌리, 출력줄: (x) => 출.push(x), 오류줄: (x) => 출.push(x) }), 0, 출.join('\n'));
  const 출력 = path.join(뿌리, 환류.기본.출력);
  assert.equal(JSON.parse(fs.readFileSync(출력, 'utf8')).스키마, 환류.스키마);
  assert.ok(학습상태.마지막수집읽기(뿌리, 출력));
  assert.equal(학습상태.마지막쓰기읽기(뿌리, 출력).sha256, sha(fs.readFileSync(출력)));
  assert.match(출.join('\n'), new RegExp(`→ ${환류.기본.출력}`));
  assert.deepEqual([공용, 공용상태].map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)), 앞, '공용 작업본은 그대로');
});

// ── 12-07 v3 확인 검수 GD5 · GC7 · GE1~GE8 ──
test('GD5 — 상태 파일 고치기는 OS 잠금 안에서 읽고 고치고 바꿔, 여러 프로세스가 다른 출력을 동시에 적어도 서로의 키를 지우지 않는다', async (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'real-learn-state-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const { spawn } = require('node:child_process');
  const 모듈 = path.resolve(__dirname, '..', 'tools', 'lib', '실사학습상태.js');
  const 일 = (i) => new Promise((풀림, 막힘) => {
    const 글 = `const s = require(${JSON.stringify(모듈)}); for (let k = 0; k < 15; k += 1) s.마지막수집기록(${JSON.stringify(뿌리)}, 'out/출력${i}.json');`;
    const c = spawn(process.execPath, ['-e', 글], { stdio: ['ignore', 'ignore', 'pipe'] });
    let 오류 = '';
    c.stderr.on('data', (d) => { 오류 += d; });
    c.on('close', (code) => (code === 0 ? 풀림() : 막힘(new Error(오류))));
  });
  await Promise.all([0, 1, 2, 3, 4, 5].map(일));
  for (let i = 0; i < 6; i += 1) assert.ok(학습상태.마지막수집읽기(뿌리, `out/출력${i}.json`), `출력${i} 키가 남는다`);
  const 표 = JSON.parse(fs.readFileSync(path.join(뿌리, 학습상태.수집파일), 'utf8'));
  assert.deepEqual(Object.keys(표), [...Object.keys(표)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), '코드포인트 정렬');
});

test('GC7 · GD1 — 실제로 쓴 회차만 쓴 글의 SHA-256을 적고, 쓰지 않은 회차는 마지막수집시각만 고친다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 출력 = path.join(p.뿌리, 'docs', '학습.json');
  환류.쓰기(p.모으기(), 출력, new Date('2026-12-07T00:00:00Z'), { 뿌리: p.뿌리 });
  const 첫쓰기 = 학습상태.마지막쓰기읽기(p.뿌리, 출력);
  assert.equal(첫쓰기.sha256, sha(fs.readFileSync(출력)));
  // 쓰지 않는 회차(내용 같음) — 쓰기 기록은 그대로, 수집 시각만 앞으로
  const 둘 = 환류.쓰기(p.모으기(), 출력, new Date('2026-12-08T00:00:00Z'), { 뿌리: p.뿌리 });
  assert.equal(둘.바뀜, false);
  assert.deepEqual(학습상태.마지막쓰기읽기(p.뿌리, 출력), 첫쓰기);
});

test('GE1 · GD3 — 새 수집의 자료있는편수 · 스캔편수가 줄거나 앞 판의 공개 편이 빠지면 CLI 수집은 앞 파일 · 수집 시각을 두고 멈추고, --덮어쓰기 · 새 출력은 쓴다', (t) => {
  const p = 판(t);
  p.쓰기('PULSE_가_20261201/게시/입모양.json', { 걸림: 1, 컷: [] });
  p.쓰기('PULSE_나_20261202/게시/입모양.json', { 걸림: 1, 컷: [] });
  const 출력 = path.join(p.뿌리, 'docs', '학습.json');
  const 인 = ['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 출력];
  const 오류 = [];
  const 돌림 = (더 = []) => 환류.main([...인, ...더], { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: (x) => 오류.push(x), 지금: () => new Date('2026-12-07T00:00:00Z') });
  assert.equal(돌림(), 0, '처음 만들기는 그대로 쓴다');
  const 바이트 = fs.readFileSync(출력);
  const 수집시각 = JSON.parse(fs.readFileSync(path.join(p.뿌리, 학습상태.수집파일), 'utf8'));
  // 한 편의 기록이 이 자리에서 빠짐(불완전 수집)
  fs.rmSync(path.join(p.폴더, 'PULSE_나_20261202'), { recursive: true, force: true });
  assert.equal(돌림(), 1);
  assert.match(오류.join('\n'), /불완전.*자료있는편수 2 → 1.*--덮어쓰기/);
  assert.deepEqual(fs.readFileSync(출력), 바이트, '앞 파일 그대로');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p.뿌리, 학습상태.수집파일), 'utf8')), 수집시각, '수집 시각 그대로');
  // 편 수는 같은데 앞 판의 공개 편(최근편)이 사라짐 — 이름만 바뀐 다른 편
  p.쓰기('PULSE_다_20261203/메모.md', '#');
  const 줄 = 환류.줄어듦검사(환류.모으기({ 폴더: p.폴더, 성과파일: p.성과, 사례파일: p.사례, 흠파일: p.흠 }), 출력);
  assert.ok(줄 && 줄.까닭.some((x) => /앞 판의 편 1개가 이번 수집에 없다\(PULSE_나_20261202\)/.test(x)), JSON.stringify(줄));
  // 새 출력(파일 없음)은 처음 만들기라 쓴다
  const 새출력 = path.join(p.뿌리, 'docs', '새학습.json');
  assert.equal(환류.main(['수집', '--폴더', p.폴더, '--성과', p.성과, '--만족사례', p.사례, '--흠갈래', p.흠, '--출력', 새출력], { 뿌리: p.뿌리, 출력줄: () => {}, 오류줄: () => {} }), 0);
  assert.ok(fs.existsSync(새출력));
  // 명시 --덮어쓰기는 쓴다
  assert.equal(돌림(['--덮어쓰기']), 0);
  assert.notDeepEqual(fs.readFileSync(출력), 바이트);
  assert.throws(() => 환류.인자(['요약', '--덮어쓰기']), /요약에는 --덮어쓰기를 쓰지 않는다/);
});

test('GE2 — 편을 읽으며 정한 비공개 편 이름이 만족 사례 제목에 있으면 익명 이름으로 바꾼다', (t) => {
  const p = 판(t);
  const 비밀 = 'PULSE_시험비공개편_20261201';
  p.쓰기(`${비밀}/게시/준비.json`, { 비공개: true });
  p.쓰기(`${비밀}/게시/입모양.json`, { 걸림: 0, 컷: [] });
  fs.writeFileSync(p.사례, `## 사례\n\n### S90 · 12-01 · ${비밀} 실사 앵글 좋음\n`);
  const r = p.모으기();
  const 사례 = r.만족사례.find((x) => x.사례 === 'S90');
  assert.equal(사례.제목, `${환류.익명이름(비밀)} 실사 앵글 좋음`);
  assert.ok(!JSON.stringify(r).includes('시험비공개편'));
  assert.equal(환류.사례읽기(p.사례)[0].제목, `${비밀} 실사 앵글 좋음`, '넘긴 이름이 없으면 그대로');
});

test('GE3 · GE4 — 절대경로 시작부터 빈칸 든 마지막 파일 이름의 확장자까지 한 번에 지우고, GitHub 세분 토큰도 지운다', () => {
  assert.equal(환류.지움('PULSE C:/clips/고객 홍길동.mp4'), 'PULSE <경로>');
  assert.equal(환류.지움('원본 /Users/example/clips/고객 홍길동.mov 확인'), '원본 <경로> 확인');
  assert.equal(환류.지움('기록 /home/example/out/첫 판 결과.json, 끝'), '기록 <경로>, 끝');
  assert.equal(환류.지움('C:\\work\\샘플 사람\\소리 1.wav'), '<경로>');
  const 가짜토큰 = `github_pat_${'FAKE0'.repeat(4)}_${'x'.repeat(30)}`;
  assert.equal(환류.지움(`토큰 ${가짜토큰} 끝`), '토큰 <비밀값> 끝');
  assert.equal(환류.지움(`PULSE_${가짜토큰}`), 'PULSE_<비밀값>');
});

test('GE5 · GE11 — 명시 해시 편은 같은 해시 줄에 유효 지문과 숫자 조회가 둘 다 있을 때만 지문표본에 잇고, 포맷별성적은 플랫폼을 더한 편 전체 조회로', (t) => {
  const p = 판(t);
  const 해시 = (c) => c.repeat(64);
  // 가: 해시 줄에 조회 없음(저장만) + 해시 없는 다른 플랫폼 조회 — 지문 A에 편 전체 조회를 억지로 붙이지 않는다
  p.쓰기('PULSE_가_20261201/게시/미디어지문.json', { 항목: { [해시('a')]: { 지문: 지문({}) } } });
  // 나: 두 플랫폼(다른 해시) 100 + 200 — 지문은 첫 해시만
  p.쓰기('PULSE_나_20261201/게시/준비.json', { 포맷: '오팔린실사', 오팔린포맷: '현지어인사' });
  p.쓰기('PULSE_나_20261201/게시/미디어지문.json', { 항목: { [해시('b')]: { 지문: 지문({}) } } });
  const 줄 = [
    { kind: '판정', post: 'ig:가', point: '72h', folder: 'PULSE_가_20261201', metrics: { saves: 3 }, fileHash: 해시('a') },
    { kind: '판정', post: 'yt:가', point: '72h', folder: 'PULSE_가_20261201', metrics: { views: 900 } },
    { kind: '판정', post: 'ig:나', point: '72h', folder: 'PULSE_나_20261201', metrics: { views: 100 }, fileHash: 해시('b') },
    { kind: '판정', post: 'yt:나', point: '72h', folder: 'PULSE_나_20261201', metrics: { views: 200 }, fileHash: 해시('c') },
  ];
  fs.writeFileSync(p.성과, 줄.map((x) => JSON.stringify(x)).join('\n') + '\n');
  const r = p.모으기();
  assert.equal(r.성과지문요약.성과표본수, 2);
  assert.equal(r.성과지문요약.지문표본수, 1, '조회 없는 해시 지문은 잇지 않는다(가는 성과 표본에만)');
  assert.equal(r.포맷별성적.현지어인사.편수, 1);
  assert.equal(r.포맷별성적.현지어인사.조회72h중앙, 300, '두 플랫폼 합');
});

test('GE7 · GE8 — 포맷은 오팔린포맷 → 포맷 차례로 등록된 세부 포맷에 맞는 값, 실사 편 판정은 적힌 부정이 이름보다 먼저(영상기준.js와 같게)', (t) => {
  assert.equal(환류.포맷of('PULSE_x_20261201', { 포맷: '오팔린실사', 오팔린포맷: '현지어인사' }), '현지어인사');
  assert.equal(환류.포맷of('PULSE_x_20261201', { 포맷: '귀테스트', 오팔린포맷: '없는포맷' }), '귀테스트');
  assert.equal(환류.포맷of('LAB_오팔린귀테스트_20261201', { 포맷: '오팔린실사' }), '귀테스트', '맞는 값이 없으면 이름에서');
  const p = 판(t);
  p.쓰기('PULSE_이야기편_20261201/준비.json', { 형식: '이야기' });
  p.쓰기('PULSE_그래픽편_20261201/게시/준비.json', { 포맷: '그래픽' });
  p.쓰기('PULSE_손글씨편_20261201/게시/준비.json', { 돌림: { 형식: '손글씨이름' } });
  p.쓰기('PULSE_실사아님_20261201/게시/준비.json', { 실사: false });
  p.쓰기('PULSE_코믹_20261201/컷표.json', { 컨셉: '코믹' });
  p.쓰기('PULSE_실사_20261201/메모.md', '#');
  assert.deepEqual(환류.편목록(p.폴더), ['PULSE_실사_20261201']);
  const 영상기준 = require('../tools/영상기준.js');
  for (const 이름 of ['PULSE_이야기편_20261201', 'PULSE_그래픽편_20261201', 'PULSE_손글씨편_20261201', 'PULSE_실사아님_20261201', 'PULSE_코믹_20261201', 'PULSE_실사_20261201']) {
    assert.equal(환류.실사편인가(이름, path.join(p.폴더, 이름)), 영상기준.실사편인가(path.join(p.폴더, 이름)), 이름);
  }
});

test('원커맨드 마감 — 매니페스트의 publishedVideo · deliveryMp4 · master 해시를 모두 확정 해시와 견주고 publishedVideo 맞음을 가장 먼저 고른다', (t) => {
  const p = 판(t);
  const 확정 = 'c'.repeat(64);
  const 확인 = { 결과: '통과', 파일: [{ 경로: '게시/01-ig-fb-mn/video.mp4', sha256: 확정 }] };
  // 가: 음량 마감 게시본(publishedVideo)만 확정 해시와 맞음 — 납품 MP4 해시는 다르다(음량 마감 전 판) → 마감 편으로 센다
  p.쓰기('LAB_오팔린가_mn_20261201/게시/최종확인.json', 확인);
  p.쓰기('LAB_오팔린가_mn_20261201/vfx_마감/납품_매니페스트.json', { generatedAt: '2026-12-01T00:00:00Z', ae: { warningsCount: 0 }, cacheGuard: { status: 'ok' }, readyForReview: true,
    files: { master: { sha256: 'd'.repeat(64) }, deliveryMp4: { sha256: 'b'.repeat(64), bytes: 2e6 }, publishedVideo: { file: 'video.mp4', sha256: 확정, bytes: 3e6 } } });
  // 나: publishedVideo 칸이 없던 옛 매니페스트 — 납품 MP4 해시가 확정과 같으면 그대로 맞음(하위 호환)
  p.쓰기('LAB_오팔린나_mn_20261202/게시/최종확인.json', 확인);
  p.쓰기('LAB_오팔린나_mn_20261202/vfx_마감/납품_매니페스트.json', { ae: { warningsCount: 0 }, cacheGuard: { status: 'ok' }, readyForReview: true, files: { deliveryMp4: { sha256: 확정, bytes: 1e6 } } });
  // 다: 세 해시 모두 다름 → 보류(세지 않음)
  p.쓰기('LAB_오팔린다_mn_20261203/게시/최종확인.json', 확인);
  p.쓰기('LAB_오팔린다_mn_20261203/vfx_마감/납품_매니페스트.json', { cacheGuard: { status: 'ok' }, readyForReview: true, files: { master: { sha256: 'e'.repeat(64) }, deliveryMp4: { sha256: 'b'.repeat(64) }, publishedVideo: { sha256: 'f'.repeat(64) } } });
  const r = p.모으기();
  assert.equal(r.어도비마감통계.마감편수, 2);
  assert.equal(r.어도비마감통계.AE경고0건율, 1);

  // 차례: 같은 편에 publishedVideo가 맞는 매니페스트(이른 시각)와 deliveryMp4가 맞는 매니페스트(늦은 시각)가 있으면 publishedVideo 쪽
  const 폴더 = path.join(p.폴더, 'LAB_차례_20261204');
  const 쓰기 = (이름, 값) => { const f = path.join(폴더, 이름); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(값)); return f; };
  const 게시맞음 = 쓰기('a/납품_매니페스트.json', { generatedAt: '2026-12-04T01:00:00Z', files: { deliveryMp4: { sha256: 'b'.repeat(64) }, publishedVideo: { sha256: 확정 } } });
  const 납품맞음 = 쓰기('b/납품_매니페스트.json', { generatedAt: '2026-12-04T09:00:00Z', files: { deliveryMp4: { sha256: 확정 } } });
  const 마스터맞음 = 쓰기('c/납품_매니페스트.json', { generatedAt: '2026-12-04T10:00:00Z', files: { master: { sha256: 확정 } } });
  assert.equal(환류.매니페스트고르기([납품맞음, 게시맞음, 마스터맞음], [확정]).파일, 게시맞음);
  assert.equal(환류.매니페스트고르기([마스터맞음, 납품맞음], [확정]).파일, 납품맞음);
  assert.equal(환류.매니페스트고르기([마스터맞음], [확정]).파일, 마스터맞음);
  // 앞 12자리 줄임 해시도 맞음으로 본다
  assert.equal(환류.매니페스트고르기([게시맞음], [확정.slice(0, 12)]).파일, 게시맞음);
  // 해시를 하나라도 적은 매니페스트가 모두 다르면 보류(시각으로 고르지 않음)
  assert.equal(환류.매니페스트고르기([게시맞음], ['9'.repeat(64)]).보류, true);
});

test('원커맨드 마감 — 저장소의 오팔린 인사 편 납품 매니페스트는 publishedVideo가 최종확인 해시와 맞아 마감 편으로 잡힌다', () => {
  const 편 = path.join(__dirname, '..', 'docs', '마케팅', 'LAB_오팔린인사_mn_20261207');
  const 매 = path.join(편, 'vfx_마감', '납품_매니페스트.json');
  const 값 = JSON.parse(fs.readFileSync(매, 'utf8'));
  const 확인 = JSON.parse(fs.readFileSync(path.join(편, '게시', '최종확인.json'), 'utf8'));
  const 확정 = 확인.파일.map((x) => x.sha256);
  assert.equal(값.files.publishedVideo.file, 'video.mp4');
  // 파일 이름과 해시를 짝지어 본다 — 최종확인의 video.mp4 항목 해시가 publishedVideo 해시와 같아야 한다(GB11)
  const 짝 = 확인.파일.filter((x) => String(x.경로 || '').split(/[\\/]/).pop() === 값.files.publishedVideo.file);
  assert.equal(짝.length, 1, '최종확인에 video.mp4 항목이 하나 있다');
  assert.equal(짝[0].sha256, 값.files.publishedVideo.sha256, 'publishedVideo는 최종확인을 통과한 게시 영상(video.mp4)과 같다');
  assert.equal(환류.매니페스트고르기([매], 확정).파일, 매);
});

test('Fable 설계 검토 #5 · GB11 — 편틀 · 은행 폴더(LAB_오팔린틀 · LAB_손글씨이름틀 · …은행)는 이름 · 매니페스트가 있어도 실사 편으로 세지 않는다', (t) => {
  const p = 판(t);
  p.쓰기('LAB_오팔린인사_mn_20261207/게시/준비.json', { 형식: '오팔린실사' });
  p.쓰기('LAB_오팔린틀/틀/새편.mjs', '//');
  p.쓰기('LAB_오팔린틀/게시/준비.json', { 형식: '오팔린실사', 실사: true });
  p.쓰기('LAB_손글씨이름틀/틀/remotion/package.json', '{}');
  p.쓰기('PULSE_소품은행/납품_매니페스트.json', { readyForReview: true });
  assert.deepEqual(환류.편목록(p.폴더), ['LAB_오팔린인사_mn_20261207']);
  assert.equal(환류.실사편인가('LAB_오팔린틀', path.join(p.폴더, 'LAB_오팔린틀')), false);
  const r = p.모으기();
  assert.ok(!JSON.stringify(r).includes('LAB_오팔린틀'), '수집 결과 어디에도 편틀 폴더가 없다');
});

test('12-09 교차 검수 A3·CA2·GA6·r2(GA3·CA3·CA4) — 경계 없는 2음절 및 비실사 형식 차단, 돌림.형식·중간 고유명사·null 방어', () => {
  assert.equal(환류.오팔린학습편인가('LAB_택시우산_20261210', { 형식: '이야기' }), false);
  assert.equal(환류.오팔린학습편인가('LAB_피아노아저씨_20261210', {}), false);
  assert.equal(환류.오팔린학습편인가('LAB_리벳인사_mn_20261209', { 형식: '이야기' }), false);
  assert.equal(환류.오팔린학습편인가('LAB_실사긴편_mn_20261211', { 돌림: { 형식: 'PULSE실사' } }), true);
  assert.equal(환류.오팔린학습편인가('LAB_리벳인사_mn_20261209', null), true);
  assert.equal(환류.오팔린학습편인가('LAB_인사_NOCTIN_mn_20261210', {}), true);
  assert.equal(환류.오팔린학습편인가('LAB_첫인사_오팔린_mn_20261205', {}), true);
  assert.equal(환류.오팔린학습편인가('LAB_PULSE실사_인사_mn_20261210', {}), true);
});

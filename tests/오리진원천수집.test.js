'use strict';
// 오리진 원천 수집(tools/수집/오리진원천수집.js) — 진짜 모델은 부르지 않는다. 가짜 실행기와 임시 폴더만 쓴다. 주소와 사례는 지어낸 값이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 수 = require('../tools/수집/오리진원천수집.js');
const { 공용작업본 } = require('../tools/lib/공용작업본.js');

const 뿌리 = path.resolve(__dirname, '..');
const 지금 = Date.parse('2026-12-02T03:00:00Z'); // 서울 2026-12-02 12:00
const 날짜 = '2026-12-02';

const 틀문서 = `# 수집 지시문 틀

\`\`\`
너는 조사원이다. 웹을 실제로 검색해서 사실만 모아 온다.

주제: <부서 본질을 한 줄로>
배경: <고객과 가장 큰 적>

모을 것(모두 출처 URL 필수):
1. <본질의 「모을 인정 지표」 가운데 칭찬과 불만 — 서비스 이름을 열 개쯤 적는다>
2. <숫자가 공개된 장치와 그 숫자, 발표한 곳>
3. <수상 · 순위로 인정받은 제품과 수상 이유>

출력 형식: JSON Lines만 출력한다.
{"제목":"","출처":"URL","대상":"","칭찬":"","불만":"","지표":"","시험":""}
\`\`\`

부르는 법은 바퀴에 있다.
`;

const 본질문서 = `# 네 부서의 본질

## LAB

**본질은 학생의 만족감을 극대화하는 것이다.**

- 가장 큰 적: 지루해서 그만두는 것.
- 모을 인정 지표: 언어 학습 앱 리뷰의 칭찬(「진짜 늘었다」, 「재밌다」)과 불만, TOPIK 합격 후기, 오래 붙어 있는 학습 서비스의 장치.

## PULSE

**본질은 사람의 마음을 움직여서 실제 행동까지 이어지게 하는 것이다.**

- 손님 둘: 광고를 맡기는 사장님과 보는 사람들.
- 가장 큰 적: 예쁘기만 하고 안 팔리는 콘텐츠.
- 모을 인정 지표: 에피 어워드 효과 사례, 칸 라이언즈 수상작, 「광고 보고 샀다」 구매 후기, 마케팅 대행 리뷰의 칭찬과 불만, 잘되는 AI 인플루언서 · 버추얼 캐릭터의 댓글 반응.
`;

const 요청문서 = `# 수집 요청

## LAB

- [x] 이미 답이 온 줄
- [ ] 하루 서너 문제 퀴즈의 유지율 숫자
- [ ] 자막 없이 들리는 순간을 말한 후기
- [ ] 셋째 줄은 묻지 않는다

## PULSE

## PATH
- [ ] 다른 부서 줄
`;

const 줄 = (o) => JSON.stringify({ 제목: '사례', 대상: '사장님', 칭찬: '좋다', 불만: '', 지표: '숫자 확인 못 함', 시험: '일주일 시험', ...o });

/** 임시 저장소 꼴 — docs/오리진/…만 가짜로 둔다. */
function 가짜문서({ 요청 = 요청문서, 수집함 = {} } = {}) {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-test-'));
  const 문서뿌리 = path.join(집, 'repo');
  const 저장뿌리 = path.join(집, 'out');
  fs.mkdirSync(path.join(문서뿌리, 'docs', '오리진', '수집함'), { recursive: true });
  fs.writeFileSync(path.join(문서뿌리, 'docs', '오리진', '수집_지시문.md'), 틀문서);
  fs.writeFileSync(path.join(문서뿌리, 'docs', '오리진', '본질.md'), 본질문서);
  if (요청 != null) fs.writeFileSync(path.join(문서뿌리, 'docs', '오리진', '수집함', '요청.md'), 요청);
  for (const [부서, 줄들] of Object.entries(수집함)) fs.writeFileSync(path.join(문서뿌리, 'docs', '오리진', '수집함', `${부서}.jsonl`), 줄들.join('\n') + '\n');
  return { 집, 문서뿌리, 저장뿌리, 치우기: () => fs.rmSync(집, { recursive: true, force: true }) };
}

/** 폴더 안 파일과 내용 — 돌리기 전후 비교용. */
function 찍어두기(폴더) {
  const 표 = {};
  const 걷기 = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) 걷기(p); else 표[path.relative(폴더, p)] = fs.readFileSync(p, 'utf8');
    }
  };
  if (fs.existsSync(폴더)) 걷기(폴더);
  return 표;
}

async function 돌려보기(argv, { 문서뿌리, 저장뿌리, SOL, 카본 }) {
  const 찍힌 = [];
  const 코드 = await 수.main(argv, { 문서뿌리, 저장뿌리, 지금, 찍기: (s) => 찍힌.push(s), 부르기: { SOL, 카본 } });
  const 끝줄 = JSON.parse(찍힌[찍힌.length - 1]);
  return { 코드, 끝줄, 찍힌 };
}

const 셈부르기 = (답들) => {
  const f = async () => { const r = 답들[Math.min(f.수, 답들.length - 1)]; f.수 += 1; return typeof r === 'function' ? r() : r; };
  f.수 = 0;
  return f;
};

test('인자: 부서 하나와 --마른 · --다시 · --시간분만 받는다', () => {
  assert.deepEqual(수.인자(['pulse']), { 부서: 'PULSE', 마른: false, 다시: false, 시간분: 40 });
  assert.equal(수.인자(['LAB', '--마른', '--다시', '--시간분', '30']).시간분, 30);
  assert.throws(() => 수.인자([]), /부서/);
  assert.throws(() => 수.인자(['PR']), /부서/);
  assert.throws(() => 수.인자(['LAB', 'SHIFT']), /모르는 인자/);
  assert.throws(() => 수.인자(['LAB', '--시간분', '0']), /시간분/);
});

test('요청문: 틀의 꺾쇠를 채우고 지표 · 초점 · 다시 내지 말 출처를 출력 형식 앞에 넣는다', () => {
  const 판 = 가짜문서({
    수집함: { PULSE: [줄({ 날짜: '2026-11-20', 부서: 'PULSE', 출처: 'https://www.example.com/case/1' })] },
  });
  try {
    fs.mkdirSync(path.join(판.저장뿌리, '2026-11-30'), { recursive: true });
    fs.writeFileSync(path.join(판.저장뿌리, '2026-11-30', 'PULSE_줄.jsonl'), `${줄({ 출처: 'https://news.example.org/post/7' })}\n`);
    fs.mkdirSync(path.join(판.저장뿌리, 날짜), { recursive: true }); // 오늘 폴더는 이미 모은 것으로 치지 않는다
    fs.writeFileSync(path.join(판.저장뿌리, 날짜, 'PULSE_줄.jsonl'), `${줄({ 출처: 'https://today.example.net/a' })}\n`);
    const r = 수.요청준비({ 부서: 'PULSE', 날짜, 문서뿌리: 판.문서뿌리, 저장뿌리: 판.저장뿌리 });
    const 글 = r.요청문;
    assert.match(글, /^주제: 본질은 사람의 마음을 움직여서/m);
    assert.match(글, /^배경: 손님 둘: .*가장 큰 적: 예쁘기만/m);
    assert.match(글, /에피 어워드 효과 사례 \/ 칸 라이언즈 수상작 \/ 「광고 보고 샀다」 구매 후기 \/ 마케팅 대행 리뷰의 칭찬과 불만/);
    assert.match(글, /^2\. 숫자가 공개된 장치와 그 숫자, 발표한 곳$/m);
    assert.doesNotMatch(글, /<[^>\n]+>/, '꺾쇠 자리가 남지 않는다');
    // PULSE 요청 절은 비었으니 지표 갈래를 날짜로 돌린다
    assert.equal(r.어디서, '지표 돌림');
    assert.equal(r.초점.length, 1);
    assert.ok(수.갈래나누기(수.절풀기(수.부서절(본질문서, 'PULSE')).지표).includes(r.초점[0]));
    assert.match(글, new RegExp(`오늘의 초점[^\\n]*\\n- ${r.초점[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.match(글, /이 출처는 다시 내지 말 것\(이미 모은 주소 2개/);
    assert.match(글, /^- https:\/\/news\.example\.org\/post\/7$/m);
    assert.match(글, /^- https:\/\/www\.example\.com\/case\/1$/m);
    assert.ok(글.indexOf('https://news.example.org/post/7') < 글.indexOf('https://www.example.com/case/1'), '최근 것부터');
    assert.doesNotMatch(글, /today\.example\.net/);
    assert.ok(글.indexOf('이 출처는 다시') < 글.indexOf('출력 형식'), '출력 형식이 맨 끝에 남는다');
  } finally { 판.치우기(); }
});

test('요청문: 다시 내지 말 출처는 최근 200개까지만 싣지만 거르기는 전부로 한다', () => {
  const 많이 = Array.from({ length: 230 }, (_, i) => 줄({ 날짜: '2026-11-01', 출처: `https://example.com/p/${i}` }));
  const 판 = 가짜문서({ 수집함: { LAB: 많이 } });
  try {
    const r = 수.요청준비({ 부서: 'LAB', 날짜, 문서뿌리: 판.문서뿌리, 저장뿌리: 판.저장뿌리 });
    assert.equal(r.모은.최근.length, 200);
    assert.equal(r.모은.열쇠들.size, 230);
    assert.ok(r.모은.최근.includes('https://example.com/p/229'), '파일 뒤쪽(최근)부터 싣는다');
    assert.ok(!r.모은.최근.includes('https://example.com/p/0'));
  } finally { 판.치우기(); }
});

test('초점: 요청.md의 그 부서 절에서 안 한 줄 둘만 쓴다. 파일 · 절 · 줄이 없으면 지표를 돌린다', () => {
  assert.deepEqual(수.요청초점(요청문서, 'LAB'), ['하루 서너 문제 퀴즈의 유지율 숫자', '자막 없이 들리는 순간을 말한 후기']);
  assert.deepEqual(수.요청초점(요청문서, 'PULSE'), []);
  assert.deepEqual(수.요청초점(요청문서, 'PATH'), ['다른 부서 줄']);
  assert.deepEqual(수.요청초점('', 'LAB'), []);
  const 갈래 = ['가', '나', '다'];
  const 하루 = 수.오늘초점({ 요청글: '', 부서: 'LAB', 갈래, 날짜: '2026-12-02' });
  const 이튿날 = 수.오늘초점({ 요청글: '', 부서: 'LAB', 갈래, 날짜: '2026-12-03' });
  assert.equal(하루.어디서, '지표 돌림');
  assert.notEqual(하루.초점[0], 이튿날.초점[0], '날짜가 바뀌면 다른 갈래');
  assert.deepEqual(수.오늘초점({ 요청글: 요청문서, 부서: 'LAB', 갈래, 날짜 }).초점.length, 2);
  // 실제 요청문이 LAB 줄을 받는지(파일은 읽기만 한다)
  const 판 = 가짜문서({ 요청: null });
  try {
    const r = 수.요청준비({ 부서: 'LAB', 날짜, 문서뿌리: 판.문서뿌리, 저장뿌리: 판.저장뿌리 });
    assert.equal(r.어디서, '지표 돌림', '요청.md가 없으면 건너뛴다');
  } finally { 판.치우기(); }
});

test('실제 본질과 지시문 틀로 네 부서 모두 요청문을 지을 수 있다(읽기만)', () => {
  for (const 부서 of 수.부서들) {
    const r = 수.요청준비({ 부서, 날짜, 문서뿌리: 뿌리, 저장뿌리: path.join(os.tmpdir(), 'synk-origin-없는폴더') });
    assert.match(r.요청문, /^주제: \S/m, 부서);
    assert.match(r.요청문, /「모을 인정 지표」 갈래마다/, 부서);
    assert.match(r.요청문, /오늘의 초점/, 부서);
    assert.match(r.요청문, /^출력 형식/m, 부서);
    assert.ok(r.초점.length >= 1, 부서);
  }
});

test('줄 건지기: 글 · 코드 울타리 · 여러 줄 객체 · 끝 쉼표가 섞인 답에서 객체만 건지고 깨진 줄은 그 줄만 버린다', () => {
  const 답 = [
    '아래는 찾은 결과입니다.',
    '```json',
    줄({ 제목: '하나', 출처: 'https://a.example.com/1' }) + ',',
    '- ' + 줄({ 제목: '둘', 출처: 'https://a.example.com/2' }),
    '{"제목":"깨짐" "출처":"https://a.example.com/x"}',
    '{',
    '  "제목": "셋",',
    '  "출처": "https://a.example.com/3",',
    '  "칭찬": "중괄호 } 가 든 글"',
    '}',
    '```',
    '설명: 넷째는 {한 줄 안 JSON 아님} 입니다.',
    줄({ 제목: '넷', 출처: 'https://a.example.com/4' }),
  ].join('\n');
  const 객 = 수.객체들(답);
  assert.deepEqual(객.map((o) => o.제목), ['하나', '둘', '셋', '넷']);
  assert.equal(객[2].칭찬, '중괄호 } 가 든 글');
  // 배열 한 덩어리와 { items: [...] } 꼴도
  assert.equal(수.객체들(`\`\`\`json\n[${줄({ 출처: 'https://b.example.com/1' })}, ${줄({ 출처: 'https://b.example.com/2' })}]\n\`\`\``).length, 2);
  assert.equal(수.객체들(JSON.stringify({ items: [{ 출처: 'https://c.example.com/1' }] })).length, 1);
  assert.deepEqual(수.객체들('JSON이 하나도 없는 글'), []);
});

test('카본 답: 제미나이구독호출.js의 JSON 한 덩어리에서 text 칸을 풀어 줄을 건진다', () => {
  const 원문 = JSON.stringify({ text: `${줄({ 제목: '카1', 출처: 'https://d.example.com/1' })}\n${줄({ 제목: '카2', 출처: 'https://d.example.com/2' })}`, modelVersion: 'gemini-4-carbon-high', route: 'google-ai-subscription' });
  const 본문 = 수.본문꺼내기(원문);
  assert.deepEqual(수.객체들(본문).map((o) => o.제목), ['카1', '카2']);
  assert.equal(수.본문꺼내기(JSON.stringify({ text: '' })), '');
  assert.equal(수.본문꺼내기('그냥 글'), '그냥 글');
  const 한줄 = 줄({ 출처: 'https://d.example.com/9' });
  assert.equal(수.본문꺼내기(한줄), 한줄, '출처 칸이 있는 객체는 풀지 않는다');
});

test('줄 맞추기와 거르기: 출처 없는 줄 · 이미 모은 출처 · 회차 안 겹친 주소를 빼고 센다', () => {
  const 맞 = (o) => 수.줄맞추기(o, { 날짜, 부서: 'PULSE', 수집: 'gpt-6.2-sol max' });
  const a = 맞({ title: 'English 키', source: 'see [here](https://e.example.com/post/1).', 지표: ['3%', '5%'] });
  assert.deepEqual(Object.keys(a), ['날짜', '부서', '수집', '제목', '출처', '대상', '칭찬', '불만', '지표', '시험']);
  assert.equal(a.출처, 'https://e.example.com/post/1');
  assert.equal(a.제목, 'English 키');
  assert.equal(a.지표, '3%, 5%');
  const 후보 = [
    a,
    맞({ 제목: '주소 아님', 출처: 'Reddit r/marketing' }),
    맞({ 제목: '출처 없음' }),
    맞({ 제목: '같은 글 다른 꼴', 출처: 'http://e.example.com/post/1/?utm_source=x' }),
    맞({ 제목: '이미 모음', 출처: 'https://www.old.example.com/a/' }),
    맞({ 제목: '새것', 출처: 'https://f.example.com/b' }),
  ];
  const { 남은, 뺌 } = 수.거르기(후보, new Set([수.주소열쇠('https://old.example.com/a')]));
  assert.deepEqual(남은.map((x) => x.제목), ['English 키', '새것']);
  assert.deepEqual(뺌, { 출처없음: 2, 이미모음: 1, 겹침: 1 });
  assert.equal(수.주소열쇠('https://www.reddit.com/r/Korean/comments/1abc/some_title/'), 수.주소열쇠('https://old.reddit.com/r/korean/comments/1abc'));
  assert.equal(수.주소열쇠('https://youtu.be/XYZ'), 수.주소열쇠('https://www.youtube.com/watch?v=XYZ&si=1'));
});

test('게시물 단위 잣대: 장터 첫 쪽 · 회사 리뷰 모음 · 채널 · 첫 쪽은 아니고 글 하나는 맞다', () => {
  for (const u of ['https://www.reddit.com/r/Korean/comments/1l6izom/x/', 'https://blog.example.com/how-it-works/', 'https://www.youtube.com/watch?v=a1', 'https://www.tiktok.com/@a/video/123', 'https://www.trustpilot.com/reviews/66aa', 'https://www.effie-europe.com/2026/10/08/nothing-cracks/']) assert.ok(수.게시물단위(u), u);
  for (const u of ['https://play.google.com/store/apps/details?id=com.x', 'https://apps.apple.com/gb/app/x/id1', 'https://www.trustpilot.com/review/busuu.com', 'https://www.reddit.com/r/Korean/', 'https://www.youtube.com/@talk', 'https://www.tiktok.com/tag/learnkorean', 'https://www.topik.go.kr/']) assert.ok(!수.게시물단위(u), u);
});

test('돌리기: 두 답을 합쳐 줄 파일을 쓰고, 끝줄 JSON에 부서 · SOL · 카본 · 뺀 수 · 막힘 · 초를 싣는다(종료 0)', async () => {
  const 판 = 가짜문서({ 수집함: { LAB: [줄({ 날짜: '2026-12-01', 출처: 'https://g.example.com/old' })] } });
  try {
    const 전 = 찍어두기(판.문서뿌리);
    const 받은요청 = [];
    const SOL = async (요청문) => { 받은요청.push(요청문); return { 상태: '받음', 답: `${줄({ 제목: 'S1', 출처: 'https://g.example.com/s1' })}\n${줄({ 제목: 'S2', 출처: 'https://g.example.com/old' })}`, 로그: 'sol 로그' }; };
    const 카본 = async (요청문) => { 받은요청.push(요청문); return { 상태: '받음', 답: JSON.stringify({ text: `${줄({ 제목: 'C1', 출처: 'https://g.example.com/c1' })}\n${줄({ 제목: 'C2', 출처: 'https://g.example.com/s1/' })}\n${줄({ 제목: 'C3', 출처: '모름' })}` }) }; };
    const { 코드, 끝줄 } = await 돌려보기(['LAB'], { ...판, SOL, 카본 });
    assert.equal(코드, 0);
    assert.equal(받은요청.length, 2);
    assert.equal(받은요청[0], 받은요청[1], '같은 요청문');
    assert.match(받은요청[0], /하루 서너 문제 퀴즈의 유지율 숫자/);
    assert.equal(끝줄.결과, '받음');
    assert.equal(끝줄.부서, 'LAB');
    assert.equal(끝줄.줄, 2);
    assert.equal(끝줄.SOL, 1);
    assert.equal(끝줄.카본, 1);
    assert.equal(끝줄.뺌, 3);
    assert.deepEqual(끝줄.뺀까닭, { 출처없음: 1, 이미모음: 1, 겹침: 1 });
    assert.deepEqual(끝줄.막힌담당, []);
    assert.equal(typeof 끝줄.초, 'number');
    assert.match(끝줄.한줄, /^LAB 줄 2\(SOL 1 · 카본 1\) · 뺌 3 · 게시물 주소 \d+% · 막힘 없음 · \d+초$/);
    const 폴더 = path.join(판.저장뿌리, 날짜);
    const 줄들 = fs.readFileSync(path.join(폴더, 'LAB_줄.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(줄들.map((x) => [x.제목, x.수집]), [['S1', 수.수집이름('SOL')], ['C1', 수.수집이름('카본')]]);
    assert.deepEqual(줄들.map((x) => [x.날짜, x.부서]), [[날짜, 'LAB'], [날짜, 'LAB']]);
    assert.deepEqual(fs.readdirSync(폴더).sort(), ['LAB_carbon.json', 'LAB_carbon.log', 'LAB_sol.log', 'LAB_sol.txt', 'LAB_요청문.txt', 'LAB_줄.jsonl'].sort());
    assert.deepEqual(찍어두기(판.문서뿌리), 전, '저장소 쪽(수집함 · 요청.md · 본질 · 틀)은 그대로');
  } finally { 판.치우기(); }
});

test('한쪽 막힘: 남은 쪽 답으로 끝내고(종료 0) 막힌 담당을 적는다. 둘 다 막히면 종료 3, 로그인이 섞이면 막힘은 로그인', async () => {
  const 판 = 가짜문서();
  try {
    const 좋은답 = { 상태: '받음', 답: JSON.stringify({ text: 줄({ 출처: 'https://h.example.com/1' }) }) };
    const 한쪽 = await 돌려보기(['PULSE'], { ...판, SOL: async () => ({ 상태: '한도', 까닭: 'usage limit' }), 카본: async () => 좋은답 });
    assert.equal(한쪽.코드, 0);
    assert.equal(한쪽.끝줄.결과, '받음');
    assert.deepEqual(한쪽.끝줄.막힌담당, [{ 담당: 'SOL', 상태: '한도', 까닭: 'usage limit' }]);
    assert.equal(한쪽.끝줄.막힘, undefined, '받은 회차에는 막힘 칸을 두지 않는다(돌리기 알림은 못 부름에서만)');

    const 둘다 = await 돌려보기(['PULSE', '--다시'], { ...판, SOL: async () => ({ 상태: '한도' }), 카본: async () => ({ 상태: '한도' }) });
    assert.equal(둘다.코드, 3);
    assert.equal(둘다.끝줄.결과, '못 부름');
    assert.equal(둘다.끝줄.막힘, '한도');
    assert.ok(둘다.끝줄.까닭);

    const 로그인 = await 돌려보기(['PULSE', '--다시'], { ...판, SOL: async () => ({ 상태: '한도' }), 카본: async () => ({ 상태: '로그인', 까닭: 'auth timed out' }) });
    assert.equal(로그인.코드, 3);
    assert.equal(로그인.끝줄.막힘, '로그인');
  } finally { 판.치우기(); }
});

test('카본 빈 답은 한 번만 다시 부른다. 두 번 비면 SOL 답으로 끝낸다', async () => {
  const 판 = 가짜문서();
  try {
    const 카본 = 셈부르기([{ 상태: '받음', 답: JSON.stringify({ text: '' }) }, { 상태: '받음', 답: JSON.stringify({ text: 줄({ 출처: 'https://i.example.com/c' }) }) }]);
    const SOL = 셈부르기([{ 상태: '받음', 답: 줄({ 출처: 'https://i.example.com/s' }) }]);
    const r1 = await 돌려보기(['LAB'], { ...판, SOL, 카본 });
    assert.equal(카본.수, 2);
    assert.equal(SOL.수, 1, 'SOL은 다시 부르지 않는다');
    assert.equal(r1.끝줄.카본, 1);
    assert.equal(r1.끝줄.담당.카본.부름, 2);

    const 빈카본 = 셈부르기([{ 상태: '빈 답', 까닭: 'agy가 빈 답을 냈다' }]);
    const r2 = await 돌려보기(['LAB', '--다시'], { ...판, SOL: async () => ({ 상태: '받음', 답: 줄({ 출처: 'https://i.example.com/s2' }) }), 카본: 빈카본 });
    assert.equal(빈카본.수, 2, '한 번만 더');
    assert.equal(r2.코드, 0);
    assert.deepEqual(r2.끝줄.막힌담당.map((x) => [x.담당, x.상태]), [['카본', '빈 답']]);
  } finally { 판.치우기(); }
});

test('같은 날 같은 부서는 건너뛰고 --다시면 다시 받는다(앞 회차 파일은 옮겨 둔다)', async () => {
  const 판 = 가짜문서();
  try {
    const SOL = 셈부르기([{ 상태: '받음', 답: 줄({ 출처: 'https://j.example.com/1' }) }, { 상태: '받음', 답: 줄({ 출처: 'https://j.example.com/2' }) }]);
    const 카본 = async () => ({ 상태: '한도' });
    await 돌려보기(['PULSE'], { ...판, SOL, 카본 });
    const 둘째 = await 돌려보기(['PULSE'], { ...판, SOL, 카본 });
    assert.equal(SOL.수, 1, '둘째는 부르지 않는다');
    assert.equal(둘째.코드, 0);
    assert.equal(둘째.끝줄.건너뜀, true);
    assert.equal(둘째.끝줄.줄, 1);
    const 셋째 = await 돌려보기(['PULSE', '--다시'], { ...판, SOL, 카본 });
    assert.equal(SOL.수, 2);
    assert.equal(셋째.끝줄.줄, 1);
    const 폴더 = path.join(판.저장뿌리, 날짜);
    assert.ok(셋째.끝줄.앞회차 && fs.existsSync(path.join(셋째.끝줄.앞회차, 'PULSE_줄.jsonl')), '앞 회차 줄은 이전 폴더에');
    assert.match(fs.readFileSync(path.join(폴더, 'PULSE_줄.jsonl'), 'utf8'), /j\.example\.com\/2/);
    // 다른 부서 파일은 옮기지 않는다
    fs.writeFileSync(path.join(폴더, 'LAB_줄.jsonl'), `${줄({ 출처: 'https://j.example.com/lab' })}\n`);
    await 돌려보기(['PULSE', '--다시'], { ...판, SOL, 카본 });
    assert.ok(fs.existsSync(path.join(폴더, 'LAB_줄.jsonl')));
  } finally { 판.치우기(); }
});

test('끝줄 JSON과 종료 코드는 돌리기.js 계약을 따른다: 꼴 아님은 1 + 결과 「꼴 아님」, 시간 넘김 · 실패는 1 + 「실패」', async () => {
  const 판 = 가짜문서();
  try {
    const 꼴 = await 돌려보기(['LAB'], { ...판, SOL: async () => ({ 상태: '받음', 답: '줄 꼴이 아닌 긴 글' }), 카본: async () => ({ 상태: '한도' }) });
    assert.equal(꼴.코드, 1);
    assert.equal(꼴.끝줄.결과, '꼴 아님');
    assert.equal(fs.readFileSync(path.join(판.저장뿌리, 날짜, 'LAB_줄.jsonl'), 'utf8'), '', '빈 줄 파일은 건너뛰기를 막지 않는다');

    const 실패 = await 돌려보기(['LAB'], { ...판, SOL: async () => ({ 상태: '시간 넘김', 까닭: '시간 넘김' }), 카본: async () => { throw new Error('터짐'); } });
    assert.equal(실패.코드, 1);
    assert.equal(실패.끝줄.결과, '실패');
    assert.match(실패.끝줄.까닭, /SOL 시간 넘김/);
    assert.match(실패.끝줄.까닭, /카본 실패\(터짐\)/);
    for (const k of ['부서', '줄', 'SOL', '카본', '뺌', '막힌담당', '초', '한줄']) assert.ok(k in 실패.끝줄, k);
  } finally { 판.치우기(); }
});

test('판정: 막힌 부름의 까닭을 한도 · 로그인 · 설치 · 빈 답 · 시간 넘김 · 실패로 가른다', () => {
  assert.equal(수.판정({ code: 0 }, '답', 'SOL').상태, '받음');
  const 막힌SOL = 수.판정({ code: 3, err: '[codex계정] 쓸 수 있는 굽기 계정이 없다.\n  a la***@x.com — 12-08 12:47에 풀림\n  b q1***@y.com — 12-06 11:14에 풀림' }, '', 'SOL');
  assert.deepEqual(막힌SOL, { 상태: '한도', 까닭: 'Codex 굽기 계정이 모두 한도(가장 빠른 풀림 12-06 11:14)' }, '까닭에 메일을 옮기지 않는다');
  assert.equal(수.판정({ code: 3, err: '[codex계정] 쓸 수 있는 굽기 계정이 없다.\n  a — 로그인 필요' }, '', 'SOL').상태, '로그인');
  assert.equal(수.판정({ code: 2, err: '확인 불가: 제미나이 구독 호출 실패 — agy가 빈 답을 냈다' }, '', '카본').상태, '빈 답');
  assert.equal(수.판정({ code: 2, err: '확인 불가: 제미나이 구독 호출 실패 — agy 실행 실패: spawn agy ENOENT' }, '', '카본').상태, '설치');
  assert.equal(수.판정({ code: 2, err: 'RESOURCE_EXHAUSTED quota' }, '', '카본').상태, '한도');
  assert.equal(수.판정({ code: 2, err: 'auth timed out' }, '', '카본').상태, '로그인');
  assert.equal(수.판정({ code: null, 넘김: true }, '', '카본').상태, '시간 넘김');
  assert.equal(수.판정({ code: 1, err: '알 수 없는 오류' }, '', 'SOL').상태, '실패');
});

test('부르는 인자: 모델 값은 모델.js에서 읽고 SOL은 웹 검색 live · 읽기 전용, 카본은 제미나이구독호출.js', () => {
  const 모델 = require('../tools/수집/모델.js');
  const s = 수.SOL인자('C:/방', 'C:/방/답.txt');
  assert.ok(s[0].endsWith(path.join('tools', 'codex계정.js')));
  assert.deepEqual(s.slice(s.indexOf('-m'), s.indexOf('-m') + 2), ['-m', 모델.SOL.모델]);
  assert.ok(s.includes(`model_reasoning_effort="${모델.SOL.추론}"`) && s.includes('web_search="live"') && s.includes('read-only'));
  const c = 수.카본인자('C:/방/답.json', 120_000);
  assert.ok(c[0].endsWith(path.join('tools', 'lib', '제미나이구독호출.js')));
  assert.equal(`${c[c.indexOf('--model') + 1]}-${c[c.indexOf('--thinking') + 1]}`, 모델.카본.모델);
  assert.equal(수.수집이름('SOL'), `${모델.SOL.모델} ${모델.SOL.추론}`);
});

test('저장소 안에 아무것도 쓰지 않는다: 기본 저장 자리는 공용 작업본의 git 무시 .tmp, --마른은 아무것도 쓰지 않는다', () => {
  const 기본 = 수.기본저장뿌리();
  if (!process.env.SYNK_COLLECT_DIR) {
    assert.ok(기본.startsWith(path.join(공용작업본(뿌리), '.tmp') + path.sep), 기본);
    // 저장 자리는 공용 작업본 안에 있으므로 그 작업본에서 묻는다(회차 사본에서 물으면 「저장소 밖 경로」로 128이 난다).
    const g = spawnSync('git', ['check-ignore', '-q', path.join(기본, 날짜, 'PULSE_줄.jsonl')], { cwd: 공용작업본(뿌리) });
    if (g.status !== null && g.error == null) assert.equal(g.status, 0, '.tmp/수집/오리진은 git이 무시한다');
  }
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-dry-'));
  try {
    const 문서전 = 찍어두기(path.join(뿌리, 'docs', '오리진', '수집함'));
    const r = spawnSync(process.execPath, [path.join(뿌리, 'tools', '수집', '오리진원천수집.js'), 'LAB', '--마른'], {
      cwd: 뿌리, encoding: 'utf8', env: { ...process.env, SYNK_COLLECT_DIR: 집 }, timeout: 60_000,
    });
    assert.equal(r.status, 0, r.stderr);
    const 끝 = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
    assert.equal(끝.결과, '받음');
    assert.equal(끝.마른, true);
    assert.equal(끝.부서, 'LAB');
    assert.match(r.stdout, /SOL: node tools\/codex계정\.js exec/);
    assert.match(r.stdout, /카본: node tools\/lib\/제미나이구독호출\.js --model/);
    assert.deepEqual(fs.readdirSync(집), [], '--마른은 저장 자리에 아무것도 쓰지 않는다');
    assert.deepEqual(찍어두기(path.join(뿌리, 'docs', '오리진', '수집함')), 문서전);
  } finally { fs.rmSync(집, { recursive: true, force: true }); }
});

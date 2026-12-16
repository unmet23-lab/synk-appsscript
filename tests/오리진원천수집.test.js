'use strict';
// 오리진 원천 수집(tools/수집/오리진원천수집.js) — 진짜 모델은 부르지 않고 바깥 웹도 열지 않는다. 가짜 실행기와 임시 폴더, 127.0.0.1 가짜 서버만 쓴다. 주소와 사례는 지어낸 값이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 수 = require('../tools/수집/오리진원천수집.js');
const { 공용작업본, 원문작업본 } = require('../tools/lib/공용작업본.js');

const 뿌리 = path.resolve(__dirname, '..');
const 지금 = Date.parse('2026-12-02T03:00:00Z'); // 서울 2026-12-02 12:00
const 날짜 = '2026-12-02';

/* 바깥 웹 막음 — 이 컴퓨터가 아닌 곳으로 나가는 소켓을 던지고 적어 둔다. 도구가 그 오류를 「못 엶」으로 삼켜도 끝에서 걸린다. */
const 바깥시도 = [];
const 소켓잇기 = net.Socket.prototype.connect;
net.Socket.prototype.connect = function 막은잇기(...인자들) {
  const 첫 = Array.isArray(인자들[0]) ? 인자들[0][0] : 인자들[0];
  const 곳 = 첫 && typeof 첫 === 'object' ? (첫.path ? '' : 첫.host) : (typeof 인자들[1] === 'string' ? 인자들[1] : '');
  if (곳 && !['127.0.0.1', 'localhost', '::1'].includes(곳)) { 바깥시도.push(곳); throw new Error(`시험이 바깥 웹을 열려 했다: ${곳}`); }
  return 소켓잇기.apply(this, 인자들);
};
test.after(() => {
  net.Socket.prototype.connect = 소켓잇기;
  assert.deepEqual(바깥시도, [], '시험이 바깥 웹을 열지 않는다');
});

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
/** agy -p --output-format json의 끝 줄 꼴 — 카본의 답은 response 칸에 있다. */
const agy답 = (response, 덧 = {}) => JSON.stringify({ status: 'SUCCESS', response, ...덧 });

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

/** 실제 본질.md · 수집_지시문.md를 그대로 복사하고 수집함은 비워 둔 임시 문서 뿌리(실제 docs/오리진/수집함을 읽지 않게). */
function 실제문서뿌리(t) {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-real-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 문서뿌리 = path.join(집, 'repo');
  fs.mkdirSync(path.join(문서뿌리, 'docs', '오리진', '수집함'), { recursive: true });
  for (const f of ['본질.md', '수집_지시문.md']) fs.copyFileSync(path.join(뿌리, 'docs', '오리진', f), path.join(문서뿌리, 'docs', '오리진', f));
  return { 문서뿌리, 저장뿌리: path.join(집, '없는폴더') };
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

const 모두열림 = async () => ({ 확인: '열림' });

/** 주소 열기는 기본이 「모두 열림」인 가짜다. 열기: null을 주면 진짜 주소열기를 쓴다(127.0.0.1 가짜 서버 시험만). */
async function 돌려보기(argv, { 문서뿌리, 저장뿌리, SOL, 카본, 열기 = 모두열림, 기다림 }) {
  const 찍힌 = [];
  const 코드 = await 수.main(argv, { 문서뿌리, 저장뿌리, 지금, 찍기: (s) => 찍힌.push(s), 부르기: { SOL, 카본 }, 열기, 기다림 });
  const 끝줄 = JSON.parse(찍힌[찍힌.length - 1]);
  return { 코드, 끝줄, 찍힌 };
}

const 셈부르기 = (답들) => {
  const f = async () => { const r = 답들[Math.min(f.수, 답들.length - 1)]; f.수 += 1; return typeof r === 'function' ? r() : r; };
  f.수 = 0;
  return f;
};

test('인자: 부서 하나와 --마른 · --다시 · --시간분만 받는다', () => {
  assert.deepEqual(수.인자(['pulse']), { 부서: 'PULSE', 마른: false, 다시: false, 시간분: 55 }, '기본 한도는 12-02 실측 LAB 36분의 1.5배');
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
    fs.writeFileSync(path.join(판.저장뿌리, '2026-11-30', 'PULSE_버림.jsonl'), `${줄({ 출처: 'https://gone.example.org/404', 주소확인: '없음' })}\n`);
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
    assert.ok(글.includes(`\n${수.다시내지말머리}\n- https://`), '머리 글 바로 아래에 이미 모은 주소');
    assert.match(수.다시내지말머리, /이미 모은 글이니 같은 글은 다시 내지 않는다.*글자 그대로 옮기고.*짓거나 고치지 않는다.*확인하지 못한 글은 내지 않는다/);
    assert.doesNotMatch(글, /이 출처는 다시 내지 말 것|같은 주소는 받아도 버린다/, '비슷한 새 주소를 짓게 부추긴 옛 글을 쓰지 않는다');
    assert.match(글, /^- https:\/\/news\.example\.org\/post\/7$/m);
    assert.match(글, /^- https:\/\/www\.example\.com\/case\/1$/m);
    assert.ok(글.indexOf('https://news.example.org/post/7') < 글.indexOf('https://www.example.com/case/1'), '최근 것부터');
    assert.doesNotMatch(글, /today\.example\.net/);
    assert.doesNotMatch(글, /gone\.example\.org/, '버린 주소는 다시 내지 말 목록에 넣지 않는다');
    assert.ok(!r.모은.열쇠들.has(수.주소열쇠('https://gone.example.org/404')));
    assert.ok(글.indexOf(수.다시내지말머리) < 글.indexOf('출력 형식'), '출력 형식이 맨 끝에 남는다');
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

test('실제 본질과 지시문 틀로 기본 여섯 부서 모두 요청문을 지을 수 있다(읽기만)', (t) => {
  const { 문서뿌리, 저장뿌리 } = 실제문서뿌리(t);
  for (const 부서 of 수.부서들) {
    const r = 수.요청준비({ 부서, 날짜, 문서뿌리, 저장뿌리 });
    assert.match(r.요청문, /^주제: \S/m, 부서);
    assert.match(r.요청문, /「모을 인정 지표」 갈래마다/, 부서);
    assert.match(r.요청문, /오늘의 초점/, 부서);
    assert.match(r.요청문, /^출력 형식/m, 부서);
    assert.match(r.요청문, /주소를 글자 그대로 옮긴다\. 주소를 짐작해서 짓거나 고치지 않고, 주소를 확인하지 못한 글은 내지 않는다/, `${부서} — 이미 모은 글이 없어도 틀이 말한다`);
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

test('카본 답: agy JSON 끝 줄의 response 칸을 풀어 줄을 건진다', () => {
  const 원문 = agy답(`${줄({ 제목: '카1', 출처: 'https://d.example.com/1' })}\n${줄({ 제목: '카2', 출처: 'https://d.example.com/2' })}`, { stats: { tool_calls: 12 } });
  const 본문 = 수.본문꺼내기(원문);
  assert.deepEqual(수.객체들(본문).map((o) => o.제목), ['카1', '카2']);
  assert.equal(수.본문꺼내기(agy답('')), '');
  assert.equal(수.본문꺼내기(JSON.stringify({ text: '옛 판 답' })), '옛 판 답', '첫 판(제미나이구독호출.js)이 쓴 carbon.json도 읽힌다');
  assert.equal(수.본문꺼내기('그냥 글'), '그냥 글');
  const 한줄 = 줄({ 출처: 'https://d.example.com/9' });
  assert.equal(수.본문꺼내기(한줄), 한줄, '출처 칸이 있는 객체는 풀지 않는다');
});

test('줄 맞추기와 거르기: 출처 없는 줄 · 이미 모은 출처 · 회차 안 겹친 주소를 빼고 센다', () => {
  const 맞 = (o) => 수.줄맞추기(o, { 날짜, 부서: 'PULSE', 수집: 'gpt-6.3-astra high' });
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

test('돌리기: 두 답을 합쳐 줄 파일을 쓰고, 끝줄 JSON에 부서 · SOL · 카본 · 뺀 수 · 주소확인 · 막힘 · 초를 싣는다(종료 0)', async () => {
  const 판 = 가짜문서({ 수집함: { LAB: [줄({ 날짜: '2026-12-01', 출처: 'https://g.example.com/old' })] } });
  try {
    const 전 = 찍어두기(판.문서뿌리);
    const 받은요청 = [];
    const SOL = async (요청문) => { 받은요청.push(요청문); return { 상태: '받음', 답: `${줄({ 제목: 'S1', 출처: 'https://g.example.com/s1' })}\n${줄({ 제목: 'S2', 출처: 'https://g.example.com/old' })}`, 로그: 'sol 로그' }; };
    const 카본 = async (요청문) => { 받은요청.push(요청문); return { 상태: '받음', 도구: 7, 답: agy답(`${줄({ 제목: 'C1', 출처: 'https://g.example.com/c1' })}\n${줄({ 제목: 'C2', 출처: 'https://g.example.com/s1/' })}\n${줄({ 제목: 'C3', 출처: '모름' })}`) }; };
    const 연주소 = [];
    const { 코드, 끝줄 } = await 돌려보기(['LAB'], { ...판, SOL, 카본, 열기: async (u) => { 연주소.push(u); return { 확인: '열림' }; } });
    assert.equal(코드, 0);
    assert.deepEqual(연주소, ['https://g.example.com/s1', 'https://g.example.com/c1'], '거르고 남은 줄만 연다');
    assert.deepEqual(끝줄.주소확인, { 열림: 2, 없음: 0, 못엶: 0 });
    assert.deepEqual(끝줄.담당.카본.주소확인, { 열림: 1, 없음: 0, 못엶: 0 });
    assert.equal(typeof 끝줄.주소확인초, 'number');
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
    assert.match(끝줄.한줄, /^LAB 줄 2\(SOL 1 · 카본 1\) · 뺌 3 · 주소 열림 2 없음 0 못 엶 0 · 게시물 주소 \d+% · 막힘 없음 · \d+초$/);
    assert.equal(끝줄.게시물비율, 100);
    assert.equal(끝줄.담당.카본.게시물비율, 100, '담당별 게시물 단위 비율(장의 완료 조건은 카본 줄만 센다)');
    assert.equal(끝줄.담당.카본.도구, 7, 'agy가 부른 도구 수');
    const 폴더 = path.join(판.저장뿌리, 날짜);
    const 줄들 = fs.readFileSync(path.join(폴더, 'LAB_줄.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(줄들.map((x) => [x.제목, x.수집]), [['S1', 수.수집이름('SOL')], ['C1', 수.수집이름('카본')]]);
    assert.deepEqual(줄들.map((x) => [x.날짜, x.부서, x.주소확인]), [[날짜, 'LAB', '열림'], [날짜, 'LAB', '열림']]);
    assert.deepEqual(fs.readdirSync(폴더).sort(), ['LAB_carbon.json', 'LAB_carbon.log', 'LAB_sol.log', 'LAB_sol.txt', 'LAB_요청문.txt', 'LAB_줄.jsonl'].sort(), '버림이 없으면 버림 파일도 없다');
    assert.deepEqual(찍어두기(판.문서뿌리), 전, '저장소 쪽(수집함 · 요청.md · 본질 · 틀)은 그대로');
  } finally { 판.치우기(); }
});

test('한쪽 막힘: 남은 쪽 답으로 끝내고(종료 0) 막힌 담당을 적는다. 둘 다 막히면 종료 3, 로그인이 섞이면 막힘은 로그인', async () => {
  const 판 = 가짜문서();
  try {
    const 좋은답 = { 상태: '받음', 답: agy답(줄({ 출처: 'https://h.example.com/1' })) };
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
    const 카본 = 셈부르기([{ 상태: '받음', 답: agy답('') }, { 상태: '받음', 답: agy답(줄({ 출처: 'https://i.example.com/c' })) }]);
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
  assert.equal(수.판정({ code: 1, err: 'spawn agy ENOENT' }, '', '카본').상태, '설치');
  assert.equal(수.판정({ code: 1, err: 'RESOURCE_EXHAUSTED quota' }, '', '카본').상태, '한도');
  assert.equal(수.판정({ code: 1, err: 'authentication failed or timed out' }, '', '카본').상태, '로그인');
  assert.equal(수.판정({ code: null, 넘김: true }, '', '카본').상태, '시간 넘김');
  assert.equal(수.판정({ code: 1, err: '알 수 없는 오류' }, '', 'SOL').상태, '실패');
});

test('카본 판정: agy JSON 끝 줄을 받음 · 빈 답(거절 도구 이름) · 부분 답 · 로그인 · 한도 · 시간 넘김으로 가른다', () => {
  const 답 = `${줄({ 출처: 'https://k.example.com/1' })}\n${줄({ 출처: 'https://k.example.com/2' })}`;
  const 받 = 수.카본판정({ code: 0, out: `진행 글\n${agy답(답)}\n` });
  assert.equal(받.상태, '받음');
  assert.equal(수.본문꺼내기(받.답), 답, '답에는 agy JSON 그대로 — 본문꺼내기가 response를 푼다');
  const 빈 = 수.카본판정({ code: 0, out: agy답('', { denied_actions: [{ action: 'ReadFile' }] }) }, ['ReadFile']);
  assert.equal(빈.상태, '빈 답');
  assert.match(빈.까닭, /ReadFile/);
  assert.equal(수.카본판정({ code: 0, out: agy답('   ') }).상태, '빈 답');
  const 부분 = 수.카본판정({ code: 1, out: JSON.stringify({ status: 'ERROR', response: `print timeout after 30m0s, partial output\n${줄({ 출처: 'https://k.example.com/3' })}` }) });
  assert.deepEqual([부분.상태, 부분.부분], ['받음', true], 'agy print 한도에 끊겨도 건진 줄은 쓴다');
  assert.equal(수.카본판정({ code: 1, out: JSON.stringify({ status: 'ERROR', error: 'authentication failed or timed out' }) }).상태, '로그인');
  assert.equal(수.카본판정({ code: 1, out: JSON.stringify({ status: 'ERROR', error: 'RESOURCE_EXHAUSTED: quota' }) }).상태, '한도');
  assert.equal(수.카본판정({ code: 1, out: JSON.stringify({ status: 'ERROR', error: 'stream was interrupted', duration_ms: 429 }) }).상태, '실패', 'JSON의 숫자 429를 한도로 읽지 않는다');
  assert.equal(수.카본판정({ code: null, 넘김: true, out: '' }).상태, '시간 넘김');
  assert.equal(수.카본판정({ code: 1, out: '', err: 'Usage limit reached' }).상태, '한도');
});

test('카본 글: 앞머리로 파일 도구를 막고, 명령줄 한도를 넘으면 다시 내지 말 출처를 뒤에서부터 덜어 낸다', () => {
  const 판 = 가짜문서();
  try {
    const 주소들 = Array.from({ length: 50 }, (_, i) => `https://l.example.com/${'a'.repeat(60)}/${i}`);
    const 요청문 = 수.요청문짓기({ 틀: 수.틀읽기(틀문서), 풀린: 수.절풀기(수.부서절(본질문서, 'LAB')), 초점: ['초점'], 다시내지말: 주소들 });
    const 그대로 = 수.카본글(요청문);
    assert.ok(그대로.startsWith(수.카본머리) && 그대로.endsWith(요청문));
    assert.match(수.카본머리, /웹 검색과 웹 페이지 읽기 도구만/);
    assert.match(수.카본머리, /ReadFile/);
    const 한도 = 그대로.length - 1500;
    const 준 = 수.카본글(요청문, 한도);
    assert.ok(준.length <= 한도, `${준.length} <= ${한도}`);
    assert.ok(준.includes(주소들[0]) && !준.includes(`${주소들[49]}\n`), '새것(앞)은 남기고 뒤부터 덜어 낸다');
    assert.ok(준.includes(수.다시내지말머리), '머리 글은 남는다');
    assert.match(준, /출력 형식/, '출력 형식은 남는다');
  } finally { 판.치우기(); }
});

test('부르는 인자: 모델 값은 모델.js에서 읽고 SOL은 웹 검색 live · 읽기 전용, 카본은 agy -p(샌드박스 · JSON · 이 부름만의 기록 파일)', () => {
  const 모델 = require('../tools/수집/모델.js');
  const s = 수.SOL인자('C:/방', 'C:/방/답.txt');
  assert.ok(s[0].endsWith(path.join('tools', 'codex계정.js')));
  assert.deepEqual(s.slice(s.indexOf('-m'), s.indexOf('-m') + 2), ['-m', 모델.SOL.모델]);
  assert.ok(s.includes(`model_reasoning_effort="${모델.SOL.추론}"`) && s.includes('web_search="live"') && s.includes('read-only'));
  const c = 수.카본인자('글', 1770, 'C:/방/agy-cli.log');
  assert.deepEqual(c.slice(0, 2), ['-p', '글']);
  assert.equal(c[c.indexOf('--model') + 1], 모델.카본.모델);
  assert.ok(c.includes('--sandbox') && c.includes('--disable-slash-commands'));
  assert.equal(c[c.indexOf('--output-format') + 1], 'json');
  assert.equal(c[c.indexOf('--print-timeout') + 1], '1770s');
  assert.equal(c[c.indexOf('--log-file') + 1], 'C:/방/agy-cli.log');
  assert.ok(!c.some((a) => /제미나이구독호출/.test(a)), '검수용 「도구 없이」 길을 쓰지 않는다');
  assert.equal(수.카본인자('글', 10)[수.카본인자('글', 10).indexOf('--print-timeout') + 1], '60s', 'print 한도는 1분 아래로 내리지 않는다');
  assert.equal(수.수집이름('SOL'), `${모델.SOL.모델} ${모델.SOL.추론}`);
});

/* 가짜 agy 둘.
 * 가짜실행: 프로세스를 띄우지 않고 카본기본의 실행 자리에 끼운다. 프로세스를 일곱 번 띄우던 시험이 PC가 바쁘면 크게 느려져(12-02 부하 흉내에서 5초 → 44초) 갈래 시험은 이것으로 한다.
 * 가짜agy로: SYNK_AGY_BIN에 .js를 주어 진짜로 띄운다. 띄우기 · 인자 · 끄기를 보는 시험 둘만 쓴다. 진짜 모델은 부르지 않는다. */
const 도구기록 = 'I runner.go:961] Monitor agy_tool_safety FINISHED: triggered=false, reason="allowed_tool"\n'.repeat(3);
const 가짜줄 = (u) => JSON.stringify({ 제목: '가짜', 출처: u, 대상: '', 칭찬: '', 불만: '', 지표: '숫자 확인 못 함', 시험: '' });
const 받은답 = agy답([가짜줄('https://m.example.com/r/x/comments/1/'), 가짜줄('https://m.example.com/')].join('\n'));

const 가짜실행 = (모드) => async (파일, 인자들) => {
  const 기록 = 인자들[인자들.indexOf('--log-file') + 1];
  fs.writeFileSync(기록, 도구기록 + (모드 === '거절' ? 'W Print mode: soft-denying tool confirmation "ReadFile" at step 2\n' : ''));
  const 답 = {
    받음: { code: 0, out: 받은답 },
    빈: { code: 0, out: agy답('') },
    거절: { code: 0, out: agy답('', { denied_actions: [{ action: 'ReadFile' }] }) },
    로그인: { code: 1, out: JSON.stringify({ status: 'ERROR', error: 'authentication failed or timed out' }), err: 'Print mode: auth timed out' },
    설치: { code: 127, out: '', err: 'spawn agy ENOENT' },
    시간: { code: 1, out: '', 넘김: true },
  }[모드];
  return { err: '', 초: 0, 넘김: false, ...답 };
};
const 카본가짜 = (모드) => (요청문, o) => 수.카본기본(요청문, { ...o, 실행: 가짜실행(모드) });

const 가짜agy글 = `'use strict';
const fs = require('node:fs');
const a = process.argv.slice(2);
if (process.env.FAKE_AGY_MODE === '잠') setTimeout(() => {}, 8_000); // 끄기가 늦어도 8초면 스스로 끝난다
else {
  fs.writeFileSync(process.env.FAKE_AGY_ARGS, JSON.stringify(a));
  fs.writeFileSync(a[a.indexOf('--log-file') + 1], ${JSON.stringify(도구기록)});
  console.log(${JSON.stringify(받은답)});
}
`;

async function 가짜agy로(모드, 할일) {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fake-agy-'));
  const bin = path.join(집, 'agy.js');
  fs.writeFileSync(bin, 가짜agy글);
  const 앞 = { bin: process.env.SYNK_AGY_BIN, 모드: process.env.FAKE_AGY_MODE, 인자: process.env.FAKE_AGY_ARGS };
  process.env.SYNK_AGY_BIN = bin;
  process.env.FAKE_AGY_MODE = 모드;
  process.env.FAKE_AGY_ARGS = path.join(집, '인자.json');
  try { return await 할일(집); } finally {
    for (const [k, v] of [['SYNK_AGY_BIN', 앞.bin], ['FAKE_AGY_MODE', 앞.모드], ['FAKE_AGY_ARGS', 앞.인자]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    fs.rmSync(집, { recursive: true, force: true });
  }
}

test('카본기본(가짜 agy를 진짜로 띄움): 앞머리 붙인 요청문을 -p로 넘기고 받은 줄과 도구 수를 돌려준다. 끝나지 않으면 끄고 「시간 넘김」', async () => {
  await 가짜agy로('받음', async (집) => {
    const r = await 수.카본기본('요청문 본문', { 시간ms: 5 * 60e3 }); // 부하에서 띄우기가 늦어도 깨지지 않게 넉넉히 준다(기다리는 값이 아니다)
    assert.equal(r.상태, '받음');
    assert.equal(r.도구, 3);
    assert.equal(수.객체들(수.본문꺼내기(r.답)).length, 2);
    const 인자 = JSON.parse(fs.readFileSync(path.join(집, '인자.json'), 'utf8'));
    assert.equal(인자[인자.indexOf('-p') + 1], `${수.카본머리}요청문 본문`);
    assert.ok(인자.includes('--sandbox') && 인자.includes('--log-file'));
  });
  await 가짜agy로('잠', async () => {
    const r = await 수.카본기본('요청문', { 시간ms: 1_000 });
    assert.equal(r.상태, '시간 넘김');
  });
});

test('카본 빈 답 · 시간 넘김 · 로그인 · 설치에도 끝줄 JSON과 종료 코드 약속을 지킨다(프로세스 없는 가짜 agy, SOL은 한도)', async () => {
  const SOL = async () => ({ 상태: '한도', 까닭: 'Codex 굽기 계정이 모두 한도' });
  const 끝줄칸 = ['때', '종류', '부서', '날짜', '결과', '줄', 'SOL', '카본', '뺌', '주소확인', '주소확인초', '게시물단위', '게시물비율', '막힌담당', '담당', '폴더', '초', '한줄'];
  const 판 = 가짜문서();
  const 해보기 = (모드) => 돌려보기(['LAB', '--다시'], { ...판, SOL, 카본: 카본가짜(모드) });
  try {
    // 빈 답 두 번(한 번 다시 부름) → 실패 1
    const 빈 = await 해보기('빈');
    assert.equal(빈.코드, 1);
    assert.equal(빈.끝줄.결과, '실패');
    assert.equal(빈.끝줄.담당.카본.부름, 2, '빈 답은 한 번 더 부른다');
    assert.match(빈.끝줄.까닭, /카본 빈 답/);
    assert.deepEqual(빈.끝줄.주소확인, { 열림: 0, 없음: 0, 못엶: 0 });
    for (const k of 끝줄칸) assert.ok(k in 빈.끝줄, `빈 답 끝줄의 ${k}`);
    // 허용 밖 도구를 골라 비었으면 그 이름이 까닭과 로그에
    const 거절 = await 해보기('거절');
    assert.match(거절.끝줄.까닭, /ReadFile/);
    assert.match(fs.readFileSync(path.join(판.저장뿌리, 날짜, 'LAB_carbon.log'), 'utf8'), /agy 도구 3번 · 거절 ReadFile/);
    // 시간 넘김 → 실패 1
    const 넘김 = await 해보기('시간');
    assert.equal(넘김.코드, 1);
    assert.equal(넘김.끝줄.결과, '실패');
    assert.deepEqual(넘김.끝줄.막힌담당.map((x) => [x.담당, x.상태]), [['SOL', '한도'], ['카본', '시간 넘김']]);
    for (const k of 끝줄칸) assert.ok(k in 넘김.끝줄, `시간 넘김 끝줄의 ${k}`);
    // 로그인이 풀렸으면 못 부름 3(막힘 로그인), agy가 없으면 못 부름 3(막힘 설치)
    const 로그인 = await 해보기('로그인');
    assert.deepEqual([로그인.코드, 로그인.끝줄.결과, 로그인.끝줄.막힘], [3, '못 부름', '로그인']);
    const 없음 = await 해보기('설치');
    assert.deepEqual([없음.코드, 없음.끝줄.결과, 없음.끝줄.막힘], [3, '못 부름', '설치']);
    // 받으면 0, 카본 게시물 비율이 끝줄에
    const 받음 = await 해보기('받음');
    assert.equal(받음.코드, 0);
    assert.equal(받음.끝줄.카본, 2);
    assert.equal(받음.끝줄.담당.카본.게시물비율, 50);
    assert.equal(받음.끝줄.담당.카본.도구, 3);
  } finally { 판.치우기(); }
});

/* ── 주소 열기 — 127.0.0.1 가짜 서버만 연다 ─────────────────── */

/** 글이 든 쪽 — 쪽 제목과 본문 글자 수를 고른다. */
const 글쪽 = (제목 = '사례 하나', 글자 = 300) => `<!doctype html><html><head><title>${제목}</title><style>p{color:red}</style></head><body><p>${'가'.repeat(글자)}</p></body></html>`;
const 쪽들 = {
  '/reddit-like': `<html><head><title>Reddit</title><script>${'var a=1;'.repeat(500)}</script><style>${'.b{c:d}'.repeat(200)}</style></head><body><!-- ${'주석'.repeat(200)} --><div>\n  \n</div></body></html>`,
  '/checking': 글쪽('Checking your browser - reCAPTCHA', 360),
  '/moment': 글쪽('\n  Just a moment...\n', 400),
  '/about-robots': 글쪽('Why robots checking your browser annoy people', 400),
  '/no-title': `<html><body>${'가'.repeat(150)}</body></html>`,
  '/late-title': `${'앞글'.repeat(100)}<title>Attention Required! | Cloudflare</title><p>${'나'.repeat(200)}</p>`,
  '/thin': 글쪽('짧은 쪽', 40),
  '/empty': '',
};

async function 가짜서버로(할일) {
  const 본 = { 요청: [], 끊김: 0 };
  const 서버 = http.createServer((q, a) => {
    본.요청.push({ 방법: q.method, 길: q.url, 머리: q.headers });
    const 답 = (코드, 머리 = {}, 글 = 글쪽()) => { a.writeHead(코드, { 'content-type': 'text/html; charset=utf-8', ...머리 }); a.end(글); };
    const 길 = new URL(q.url, 'http://127.0.0.1').pathname;
    const 코드 = 길.match(/^\/code\/(\d+)/);
    if (코드) return 답(Number(코드[1]));
    if (길 === '/moved') return 답(301, { location: '/post/1' });
    if (길 === '/moved-gone') return 답(302, { location: '/code/404' });
    if (길 === '/to-home') return 답(302, { location: '/' });
    if (길 === '/to-home-query') return 답(302, { location: '/?error=gone' });
    if (길 === '/loop') return 답(302, { location: '/loop' });
    if (쪽들[길] !== undefined) return 답(200, {}, 쪽들[길]);
    if (길 === '/no-type') { a.writeHead(200); a.end(쪽들['/reddit-like']); return undefined; }
    if (길 === '/pdf') { a.writeHead(200, { 'content-type': 'application/pdf' }); a.write('%PDF-1.7'); return undefined; } // 첫 조각만 주고 끝내지 않는다
    if (길 === '/big-script') return 답(200, {}, `<html><head><script>${'x'.repeat(700 * 1024)}`);
    if (길 === '/pieces') { // 머리를 먼저, 제목은 나중 조각에
      a.writeHead(200, { 'content-type': 'text/html' });
      a.write(`<html><head><noscript>${'가'.repeat(200)}</noscript>`);
      setTimeout(() => a.end('<title>Just a moment...</title></head><body></body></html>'), 60);
      return undefined;
    }
    if (길 === '/hang') return undefined; // 답하지 않는다
    if (길 === '/hang-body') { a.writeHead(200, { 'content-type': 'text/html' }); a.flushHeaders(); return undefined; }
    if (길 === '/endless') {
      a.writeHead(200, { 'content-type': 'text/html' });
      const 때 = setInterval(() => a.write('x'.repeat(8192)), 5);
      a.on('close', () => { clearInterval(때); 본.끊김 += 1; });
      return undefined;
    }
    return 답(200);
  });
  await new Promise((r) => { 서버.listen(0, '127.0.0.1', r); });
  try { return await 할일(`http://127.0.0.1:${서버.address().port}`, 본); } finally {
    서버.closeAllConnections();
    await new Promise((r) => { 서버.close(r); });
  }
}

test('바깥 웹 막음: 이 컴퓨터가 아닌 주소를 열면 소켓에서 막히고 적힌다', async () => {
  const r = await 수.주소열기('http://blocked.example.com/post/1', { 시간ms: 5_000 });
  assert.equal(r.확인, '못 엶');
  assert.deepEqual(바깥시도.splice(0), ['blocked.example.com']);
});

test('주소 열기: 200대는 열림, 404 · 410은 없음, 나머지(403 · 429 · 500 · 첫 쪽으로 돌려보냄 · 돌기만 함 · 시간 넘김 · 안 이어짐)는 못 엶과 까닭', async () => {
  await 가짜서버로(async (집, 본) => {
    const 열 = (길, 시간ms = 10_000) => 수.주소열기(집 + 길, { 시간ms });
    assert.deepEqual(await 열('/post/1'), { 확인: '열림' });
    assert.deepEqual(await 열('/code/201'), { 확인: '열림' });
    assert.deepEqual(await 열('/moved'), { 확인: '열림' }, '옮긴 글은 따라가서 연다');
    assert.deepEqual(await 열('/code/404'), { 확인: '없음', 까닭: 'HTTP 404' });
    assert.deepEqual(await 열('/code/410'), { 확인: '없음', 까닭: 'HTTP 410' });
    assert.deepEqual(await 열('/moved-gone'), { 확인: '없음', 까닭: 'HTTP 404' });
    for (const 코드 of [401, 403, 429, 500, 503]) assert.deepEqual(await 열(`/code/${코드}`), { 확인: '못 엶', 까닭: `HTTP ${코드}` });
    for (const 길 of ['/to-home', '/to-home-query']) assert.deepEqual(await 열(길), { 확인: '못 엶', 까닭: '사이트 첫 쪽으로 돌려보냄' }, 길);
    assert.deepEqual(await 열('/'), { 확인: '열림' }, '처음부터 첫 쪽인 주소는 돌려보낸 것이 아니다');
    const 돔 = await 열('/loop');
    assert.equal(돔.확인, '못 엶');
    assert.ok(돔.까닭, '까닭이 있다');
    assert.deepEqual(await 열('/hang', 150), { 확인: '못 엶', 까닭: '시간 넘김' });
    assert.deepEqual(await 열('/hang-body', 300), { 확인: '못 엶', 까닭: '시간 넘김' }, '본문 첫 조각까지 시간 안에 와야 열린 것이다');
    assert.ok(본.요청.every((q) => q.방법 === 'GET'), 'HEAD를 막는 사이트가 많아 GET만 쓴다');
    assert.ok(본.요청.every((q) => /^Mozilla\/5\.0 /.test(q.머리['user-agent']) && !/synk|yuho|origin/i.test(JSON.stringify(q.머리))), '브라우저 꼴이고 우리 이름이 없다');
  });
  // 닫힌 문 — 서버를 내린 뒤의 같은 주소
  const 닫힌 = await 가짜서버로(async (집) => 집);
  const r = await 수.주소열기(`${닫힌}/post/1`, { 시간ms: 10_000 });
  assert.equal(r.확인, '못 엶');
  assert.match(r.까닭, /ECONN/);
  assert.equal((await 수.주소열기('주소가 아님')).확인, '못 엶');
});

test('주소 열기: 200이어도 로봇 확인 쪽이나 글자가 거의 없는 쪽은 「못 엶」이다(「없음」으로 보내지 않는다). HTML이 아닌 것은 첫 조각만 받고 열림', async () => {
  await 가짜서버로(async (집) => {
    const 열 = (길) => 수.주소열기(집 + 길, { 시간ms: 10_000 });
    const 빔 = { 확인: '못 엶', 까닭: '글이 비어 있음' }, 로봇 = { 확인: '못 엶', 까닭: '로봇 확인 쪽' };
    for (const 길 of ['/reddit-like', '/no-type', '/thin', '/empty', '/code/204']) assert.deepEqual(await 열(길), 빔, 길);
    for (const 길 of ['/checking', '/moment', '/pieces', '/late-title']) assert.deepEqual(await 열(길), 로봇, 길);
    for (const 길 of ['/about-robots', '/no-title', '/pdf', '/big-script']) assert.deepEqual(await 열(길), { 확인: '열림' }, 길);
  });
});

test('주소 열기: 끝나지 않는 본문은 앞부분만 받고 끊는다', async () => {
  await 가짜서버로(async (집, 본) => {
    assert.deepEqual(await 수.주소열기(`${집}/endless`, { 시간ms: 10_000 }), { 확인: '열림' });
    for (let i = 0; i < 200 && !본.끊김; i += 1) await new Promise((r) => { setTimeout(r, 25); });
    assert.equal(본.끊김, 1, '본문을 끝까지 받지 않는다');
  });
});

test('첫 쪽으로 갔나: 글 주소가 길이 빈 주소로 끝났을 때만 그렇다', () => {
  assert.ok(수.첫쪽으로갔나('https://n.example.com/post/1', 'https://www.n.example.com/'));
  assert.ok(수.첫쪽으로갔나('https://n.example.com/post/1', 'https://n.example.com/?from=post'));
  assert.ok(수.첫쪽으로갔나('https://n.example.com/?p=12', 'https://n.example.com/'));
  assert.ok(!수.첫쪽으로갔나('https://n.example.com/?p=12', 'https://n.example.com/?p=12'));
  assert.ok(!수.첫쪽으로갔나('https://n.example.com/?p=12', 'https://n.example.com/2026/post'));
  assert.ok(!수.첫쪽으로갔나('https://n.example.com/', 'https://n.example.com/'));
  assert.ok(!수.첫쪽으로갔나('https://n.example.com/a', 'https://n.example.com/b'));
});

test('주소들 열기: 한 번에 넷까지, 마감에 닿으면 남은 줄은 「못 엶」, 여는 일이 죽거나 끝나지 않아도 던지지 않는다', async () => {
  let 지금여는 = 0, 가장많이 = 0;
  const 열 = await 수.주소들열기(Array.from({ length: 10 }, (_, i) => ({ 출처: `https://o.example.com/${i}` })), {
    마감: Date.now() + 60_000,
    열기: async (u) => {
      지금여는 += 1; 가장많이 = Math.max(가장많이, 지금여는);
      await new Promise((r) => { setTimeout(r, 5); });
      지금여는 -= 1;
      return u.endsWith('/7') ? { 확인: '없음', 까닭: 'HTTP 404' } : { 확인: '열림' };
    },
  });
  assert.equal(가장많이, 4, '한 번에 넷');
  assert.deepEqual(열.map((x) => x.확인), ['열림', '열림', '열림', '열림', '열림', '열림', '열림', '없음', '열림', '열림'], '줄과 같은 차례');
  const 다섯 = ['가', '나', '다', '라', '마'].map((x) => ({ 출처: `https://o.example.com/${x}` }));
  const 안끝남 = await 수.주소들열기(다섯, { 마감: Date.now() + 300, 열기: () => new Promise(() => {}) });
  assert.ok(안끝남.length === 5 && 안끝남.every((x) => x.확인 === '못 엶' && /시간/.test(x.까닭)), JSON.stringify(안끝남));
  const 하나 = await 수.주소들열기(다섯.slice(0, 1), { 마감: Date.now() + 60_000, 주소ms: 50, 열기: () => new Promise(() => {}) });
  assert.deepEqual(하나, [{ 확인: '못 엶', 까닭: '시간 넘김' }], '주소 하나의 한도');
  const 지난 = await 수.주소들열기(다섯, { 마감: Date.now() - 1, 열기: () => { throw new Error('열면 안 된다'); } });
  assert.ok(지난.every((x) => x.확인 === '못 엶' && /부서 시간 한도/.test(x.까닭)));
  const 죽음 = await 수.주소들열기(다섯, { 마감: Date.now() + 60_000, 열기: (u) => { if (u.endsWith('나')) return Promise.resolve({ 확인: '열림' }); if (u.endsWith('다')) return undefined; throw new Error('터짐'); } });
  assert.deepEqual(죽음.map((x) => [x.확인, x.까닭]), [['못 엶', '터짐'], ['열림', undefined], ['못 엶', '연 결과가 없음'], ['못 엶', '터짐'], ['못 엶', '터짐']]);
  assert.deepEqual(await 수.주소들열기([], { 마감: Date.now() + 1000 }), []);
});

test('없는 글은 줄 파일에서 빼고 버림 파일에 까닭과 함께 둔다. 못 엶은 표시만 하고, 게시물 비율은 없음을 뺀 줄로 센다', async () => {
  const 판 = 가짜문서();
  try {
    await 가짜서버로(async (집) => {
      const SOL = async () => ({ 상태: '받음', 답: [줄({ 제목: 'S열림', 출처: `${집}/post/1` }), 줄({ 제목: 'S없음', 출처: `${집}/code/404` })].join('\n') });
      const 카본 = async () => ({ 상태: '받음', 답: agy답([
        줄({ 제목: 'C열림', 출처: `${집}/post/2` }), 줄({ 제목: 'C막힘', 출처: `${집}/code/403` }), 줄({ 제목: 'C첫쪽', 출처: `${집}/` }),
        줄({ 제목: 'C없음1', 출처: `${집}/code/404/a` }), 줄({ 제목: 'C없음2', 출처: `${집}/code/410` }),
      ].join('\n')) });
      const { 코드, 끝줄 } = await 돌려보기(['LAB'], { ...판, SOL, 카본, 열기: null });
      assert.equal(코드, 0);
      assert.deepEqual(끝줄.주소확인, { 열림: 3, 없음: 3, 못엶: 1 });
      assert.deepEqual(끝줄.담당.SOL.주소확인, { 열림: 1, 없음: 1, 못엶: 0 });
      assert.deepEqual(끝줄.담당.카본.주소확인, { 열림: 2, 없음: 2, 못엶: 1 });
      assert.deepEqual([끝줄.줄, 끝줄.SOL, 끝줄.카본, 끝줄.뺌], [4, 1, 3, 0], '줄 수는 없음을 뺀 값');
      assert.deepEqual([끝줄.게시물단위, 끝줄.게시물비율, 끝줄.담당.카본.게시물비율, 끝줄.담당.SOL.게시물비율], [3, 75, 67, 100], '없음 줄(글 꼴 주소 셋)은 비율에 들지 않는다');
      assert.match(끝줄.한줄, / · 주소 열림 3 없음 3 못 엶 1 · 게시물 주소 75% · /);
      const 폴더 = path.join(판.저장뿌리, 날짜);
      const 읽 = (f) => fs.readFileSync(path.join(폴더, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      assert.deepEqual(읽('LAB_줄.jsonl').map((x) => [x.제목, x.주소확인, x.주소까닭]), [['S열림', '열림', undefined], ['C열림', '열림', undefined], ['C막힘', '못 엶', 'HTTP 403'], ['C첫쪽', '열림', undefined]]);
      assert.deepEqual(읽('LAB_버림.jsonl').map((x) => [x.제목, x.주소확인, x.주소까닭]), [['S없음', '없음', 'HTTP 404'], ['C없음1', '없음', 'HTTP 404'], ['C없음2', '없음', 'HTTP 410']]);
      assert.deepEqual(Object.keys(읽('LAB_줄.jsonl')[0]), ['날짜', '부서', '수집', '제목', '출처', '대상', '칭찬', '불만', '지표', '시험', '주소확인']);
      // --다시: 버림 파일도 다른 파일처럼 옮기고, 버림이 없는 새 회차에는 낡은 버림이 남지 않는다
      const 다시 = await 돌려보기(['LAB', '--다시'], { ...판, SOL: async () => ({ 상태: '받음', 답: 줄({ 출처: `${집}/post/3` }) }), 카본: async () => ({ 상태: '한도' }), 열기: null });
      assert.ok(fs.existsSync(path.join(다시.끝줄.앞회차, 'LAB_버림.jsonl')), '앞 회차 버림은 이전 폴더에');
      assert.ok(!fs.existsSync(path.join(폴더, 'LAB_버림.jsonl')));
    });
  } finally { 판.치우기(); }
});

test('받은 줄이 모두 없는 글이어도 담당이 답한 회차라 「받음」 0이고 줄은 0이다. 같은 날 다시 돌면 건너뛰지 않고, 낡은 버림은 남지 않는다', async () => {
  const 판 = 가짜문서();
  try {
    const SOL = 셈부르기([{ 상태: '받음', 답: 줄({ 출처: 'https://q.example.com/post/1' }) }, { 상태: '한도' }]);
    const 카본 = async () => ({ 상태: '한도' });
    const 없음 = async () => ({ 확인: '없음', 까닭: 'HTTP 404' });
    const 폴더 = path.join(판.저장뿌리, 날짜);
    const 첫 = await 돌려보기(['PULSE'], { ...판, SOL, 카본, 열기: 없음 });
    assert.deepEqual([첫.코드, 첫.끝줄.결과, 첫.끝줄.줄, 첫.끝줄.게시물비율], [0, '받음', 0, 0]);
    assert.deepEqual(첫.끝줄.주소확인, { 열림: 0, 없음: 1, 못엶: 0 });
    assert.equal(fs.readFileSync(path.join(폴더, 'PULSE_줄.jsonl'), 'utf8'), '');
    assert.match(fs.readFileSync(path.join(폴더, 'PULSE_버림.jsonl'), 'utf8'), /"주소까닭":"HTTP 404"/);
    const 둘 = await 돌려보기(['PULSE'], { ...판, SOL, 카본, 열기: 없음 });
    assert.equal(SOL.수, 2, '건너뛰지 않고 다시 부른다');
    assert.deepEqual([둘.코드, 둘.끝줄.건너뜀], [3, undefined]);
    assert.ok(!fs.existsSync(path.join(폴더, 'PULSE_버림.jsonl')), '다음 회차가 막혀도 앞 회차의 낡은 버림이 남지 않는다');
    assert.ok(fs.existsSync(path.join(둘.끝줄.앞회차, 'PULSE_버림.jsonl')), '지우지 않고 옮긴다');
  } finally { 판.치우기(); }
});

test('시간 한도: 담당 마감은 주소 열기 몫만큼 앞당기고, 주소 열기는 부서 한도 안에서 끝난다. 열기가 죽어도 끝줄과 종료 코드를 지킨다', async () => {
  const 판 = 가짜문서();
  try {
    const 준시간 = [];
    const SOL = async (_, o) => { 준시간.push(o.시간ms); return { 상태: '받음', 답: Array.from({ length: 6 }, (_x, i) => 줄({ 출처: `https://r.example.com/post/${i}` })).join('\n') }; };
    const 카본 = async () => ({ 상태: '한도' });
    await 돌려보기(['LAB', '--다시'], { ...판, SOL, 카본 });
    assert.ok(준시간[0] <= 50 * 60e3 && 준시간[0] > 49 * 60e3, `기본 55분 − 끝 여유 1분 − 주소 몫 4분 = 50분(${준시간[0]})`);
    await 돌려보기(['LAB', '--다시', '--시간분', '10'], { ...판, SOL, 카본 });
    assert.ok(준시간[1] <= 7 * 60e3 && 준시간[1] > 6 * 60e3, `짧은 한도는 5분의 1만 뗀다(${준시간[1]})`);
    // 끝나지 않는 열기 — 부서 한도 안에서 남은 줄을 못 엶으로 적고 끝난다
    const 시작 = Date.now();
    const 안끝남 = await 돌려보기(['LAB', '--다시'], { ...판, SOL, 카본, 열기: () => new Promise(() => {}), 기다림: { 부서ms: 700, 끝여유ms: 100, 최소부름ms: 50 } });
    assert.ok(Date.now() - 시작 < 10_000, '주소 하나의 15초를 기다리지 않는다');
    assert.deepEqual([안끝남.코드, 안끝남.끝줄.결과, 안끝남.끝줄.줄], [0, '받음', 6]);
    assert.deepEqual(안끝남.끝줄.주소확인, { 열림: 0, 없음: 0, 못엶: 6 });
    // 열기가 예외로 죽어도 줄은 남는다
    const 죽음 = await 돌려보기(['LAB', '--다시'], { ...판, SOL, 카본, 열기: () => { throw new Error('터짐'); } });
    assert.deepEqual([죽음.코드, 죽음.끝줄.결과, 죽음.끝줄.줄, 죽음.끝줄.주소확인.못엶], [0, '받음', 6, 6]);
    assert.match(fs.readFileSync(path.join(판.저장뿌리, 날짜, 'LAB_줄.jsonl'), 'utf8'), /"주소확인":"못 엶","주소까닭":"터짐"/);
    // 빈 답을 다시 부르는 잣대도 옵션으로 바꾼다(운영 기본은 3분)
    assert.equal(수.기다림기본.다시부름ms, 180_000);
    const 빈카본 = 셈부르기([{ 상태: '빈 답' }]);
    await 돌려보기(['LAB', '--다시'], { ...판, SOL: async () => ({ 상태: '한도' }), 카본: 빈카본, 기다림: { 다시부름ms: 24 * 3600e3 } });
    assert.equal(빈카본.수, 1, '남은 시간이 잣대보다 적으면 다시 부르지 않는다');
  } finally { 판.치우기(); }
});

test('저장소 안에 아무것도 쓰지 않는다: 기본 저장 자리는 공용 작업본의 git 무시 .tmp, --마른은 아무것도 쓰지 않는다', () => {
  const 기본 = 수.기본저장뿌리();
  if (!process.env.SYNK_COLLECT_DIR) {
    assert.ok(기본.startsWith(path.join(공용작업본(뿌리), '.tmp') + path.sep), 기본);
    // 저장 자리는 공용 작업본 안이다(회차 사본에서 절대 경로로 물으면 「저장소 밖 경로」로 128이 난다). 무시 규칙(.gitignore)은
    // 체크아웃된 원문 작업본에서 상대 경로로 묻는다 — 평소엔 공용 작업본 그대로, --no-checkout 공용 클론(일꾼 서버)에선 이 워크트리.
    const 상대 = path.relative(공용작업본(뿌리), path.join(기본, 날짜, 'PULSE_줄.jsonl'));
    const g = spawnSync('git', ['check-ignore', '-q', 상대], { cwd: 원문작업본(뿌리) });
    if (g.status !== null && g.error == null) assert.equal(g.status, 0, '.tmp/수집/오리진은 git이 무시한다');
  }
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-dry-'));
  // 문서 뿌리는 가짜 저장소로 준다(실제 docs/오리진/수집함을 읽지 않게). --마른이 그 수집함도 고치지 않는지 함께 본다.
  const 가짜 = 가짜문서({ 수집함: { LAB: [JSON.stringify({ 날짜: '2026-11-01', 부서: 'LAB', 제목: '옛', 출처: 'https://lab.example.com/dry/1', 지표: '' })] } });
  const 가짜수집함 = path.join(가짜.문서뿌리, 'docs', '오리진', '수집함');
  try {
    const 문서전 = 찍어두기(가짜수집함);
    assert.ok(Object.keys(문서전).length >= 2, '가짜 수집함에 요청.md와 LAB.jsonl이 있다');
    const r = spawnSync(process.execPath, [path.join(뿌리, 'tools', '수집', '오리진원천수집.js'), 'LAB', '--마른'], {
      cwd: 뿌리, encoding: 'utf8', env: { ...process.env, SYNK_COLLECT_DIR: 집, SYNK_ORIGIN_DOC_ROOT: 가짜.문서뿌리 }, timeout: 60_000,
    });
    assert.equal(r.status, 0, r.stderr);
    const 끝 = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
    assert.equal(끝.결과, '받음');
    assert.equal(끝.마른, true);
    assert.equal(끝.부서, 'LAB');
    assert.match(r.stdout, /SOL: node tools\/codex계정\.js exec/);
    assert.match(r.stdout, /카본: agy -p <앞머리 \+ 요청문> --model \S+ --sandbox/);
    assert.deepEqual(fs.readdirSync(집), [], '--마른은 저장 자리에 아무것도 쓰지 않는다');
    assert.deepEqual(찍어두기(가짜수집함), 문서전);
  } finally { fs.rmSync(집, { recursive: true, force: true }); 가짜.치우기(); }
});

test('[검수 GB3] 시험 문서 뿌리만 주고 임시 저장 자리를 주지 않으면 운영 저장 자리에 쓰지 않고 멈춘다', async () => {
  const 가짜 = 가짜문서({ 수집함: {} });
  try {
    const 환경 = { ...process.env, SYNK_ORIGIN_DOC_ROOT: 가짜.문서뿌리 };
    delete 환경.SYNK_COLLECT_DIR;
    const r = spawnSync(process.execPath, [path.join(뿌리, 'tools', '수집', '오리진원천수집.js'), 'LAB', '--마른'], { cwd: 뿌리, encoding: 'utf8', env: 환경, timeout: 60_000 });
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /운영 기본 자리라 멈췄다/);
    assert.equal(JSON.parse(r.stdout.trim().split(/\r?\n/).pop()).결과, '오류');
    // main을 직접 불러 운영 기본 자리를 저장 자리로 명시해도 거절한다
    const 운영자리 = path.join(공용작업본(뿌리), '.tmp', '수집', '오리진');
    await assert.rejects(수.main(['LAB', '--마른'], { 문서뿌리: 가짜.문서뿌리, 저장뿌리: 운영자리, 찍기: () => {} }), /운영 기본 자리라 멈췄다/);
    // 저장소 뿌리를 문서 뿌리로 쓰는 운영 경로는 그대로 돈다
    await assert.doesNotReject(수.main(['LAB', '--마른'], { 문서뿌리: 뿌리, 저장뿌리: 가짜.저장뿌리, 찍기: () => {} }));
  } finally { 가짜.치우기(); }
});

test('[검수 GA1 · GA6] 외부 문서 뿌리 + 모의 운영 저장 자리(정션 · 겹침 포함)는 --마른 없이도 부르기 전에 거절하고 기존 파일을 보존한다', async () => {
  const 가짜 = 가짜문서({ 수집함: {} });
  try {
    // 실제 운영 자리 대신 임시 폴더 안의 모의 운영 저장 자리를 주입한다(운영 경로는 읽지도 쓰지도 않는다).
    const 모의운영 = path.join(가짜.집, '운영', '.tmp', '수집', '오리진');
    fs.mkdirSync(path.join(모의운영, 날짜), { recursive: true });
    fs.writeFileSync(path.join(모의운영, 날짜, 'LAB_줄.jsonl'), `${줄({ 제목: '운영 원본' })}
`);
    fs.writeFileSync(path.join(모의운영, 날짜, 'SHIFT_줄.jsonl'), `${줄({ 제목: '운영 SHIFT' })}
`);
    const 정션 = path.join(가짜.집, '운영가리킴');
    fs.symlinkSync(모의운영, 정션, 'junction');
    const 정션안 = path.join(가짜.집, '운영위가리킴');
    fs.symlinkSync(path.dirname(모의운영), 정션안, 'junction');
    const 앞 = 찍어두기(모의운영);
    const 부름 = [];
    const 가짜부르기 = (이름) => async () => { 부름.push(이름); return { 상태: '받음', 본문: 줄({ 제목: '시험 줄', 출처: 'https://example.com/a' }) }; };
    const 열기 = async () => { 부름.push('열기'); return { 확인: '열림' }; };
    for (const [이름, 저장뿌리] of [
      ['운영 자리 그대로', 모의운영],
      ['운영 자리를 가리키는 정션', 정션],
      ['운영 자리 위를 가리키는 정션 아래', path.join(정션안, '오리진')],
      ['운영 자리 안', path.join(모의운영, '하위')],
      ['운영 자리를 품은 위 폴더', path.dirname(모의운영)],
      ['정션 대소문자 바꿈', process.platform === 'win32' ? 정션.toUpperCase() : 정션],
    ]) {
      for (const argv of [['LAB'], ['LAB', '--다시'], ['SHIFT', '--다시']]) {
        await assert.rejects(
          수.main(argv, { 문서뿌리: 가짜.문서뿌리, 저장뿌리, 운영저장뿌리: 모의운영, 지금, 찍기: () => {}, 부르기: { SOL: 가짜부르기('SOL'), 카본: 가짜부르기('카본') }, 열기 }),
          /운영 기본 자리라 멈췄다/, `${이름} ${argv.join(' ')}이 거절되지 않았다`,
        );
      }
    }
    assert.deepEqual(부름, [], '거절 전에 담당이나 주소 열기를 불렀다');
    assert.deepEqual(찍어두기(모의운영), 앞, '모의 운영 자리의 기존 파일이 바뀌었다');
    // 겹치지 않는 임시 저장 자리는 그대로 돈다(가짜 실행기로 실제 수집 경로까지)
    const 코드 = await 수.main(['LAB'], { 문서뿌리: 가짜.문서뿌리, 저장뿌리: 가짜.저장뿌리, 운영저장뿌리: 모의운영, 지금, 찍기: () => {}, 부르기: { SOL: 가짜부르기('SOL'), 카본: 가짜부르기('카본') }, 열기 });
    assert.equal(typeof 코드, 'number');
    assert.ok(fs.existsSync(path.join(가짜.저장뿌리, 날짜, 'LAB_요청문.txt')), '임시 저장 자리에 쓰지 않았다');
    assert.deepEqual(찍어두기(모의운영), 앞);
  } finally { 가짜.치우기(); }
});

test('[검수 GA2] 독립 임시 저장 뿌리 안의 오늘 날짜 폴더만 운영 같은 날 폴더를 가리키는 정션이면 --마른 없이도 부르기 전에 거절하고 기존 회차를 보존한다', async () => {
  const 가짜 = 가짜문서({ 수집함: {} });
  try {
    const 모의운영 = path.join(가짜.집, '운영', '.tmp', '수집', '오리진');
    fs.mkdirSync(path.join(모의운영, 날짜), { recursive: true });
    fs.writeFileSync(path.join(모의운영, 날짜, 'LAB_줄.jsonl'), `${줄({ 제목: '운영 원본' })}\n`);
    fs.writeFileSync(path.join(모의운영, 날짜, 'LAB_버림.jsonl'), `${JSON.stringify({ 까닭: '운영 버림' })}\n`);
    fs.writeFileSync(path.join(모의운영, 날짜, 'SHIFT_줄.jsonl'), `${줄({ 제목: '운영 SHIFT' })}\n`);
    const 임시뿌리 = path.join(가짜.집, '독립저장');
    fs.mkdirSync(임시뿌리, { recursive: true });
    fs.symlinkSync(path.join(모의운영, 날짜), path.join(임시뿌리, 날짜), 'junction');
    const 앞 = 찍어두기(모의운영);
    const 부름 = [];
    const 가짜부르기 = (이름) => async () => { 부름.push(이름); return { 상태: '받음', 본문: 줄({ 제목: '시험 줄', 출처: 'https://example.com/a' }) }; };
    const 열기 = async () => { 부름.push('열기'); return { 확인: '열림' }; };
    for (const 문서뿌리 of [가짜.문서뿌리, 뿌리]) {
      for (const argv of [['LAB'], ['LAB', '--다시'], ['SHIFT', '--다시']]) {
        await assert.rejects(
          수.main(argv, { 문서뿌리, 저장뿌리: 임시뿌리, 운영저장뿌리: 모의운영, 지금, 찍기: () => {}, 부르기: { SOL: 가짜부르기('SOL'), 카본: 가짜부르기('카본') }, 열기 }),
          /날짜 폴더.*운영 저장 자리/, `${argv.join(' ')}(${문서뿌리 === 뿌리 ? '저장소' : '외부'} 문서 뿌리)이 거절되지 않았다`,
        );
      }
    }
    assert.deepEqual(부름, [], '거절 전에 담당이나 주소 열기를 불렀다');
    assert.deepEqual(찍어두기(모의운영), 앞, '모의 운영 회차 파일이 바뀌었다');
  } finally { 가짜.치우기(); }
});

/* ── Wave 1 호환 브리지(2026-12-07): 본질이 6영문 키 절로 바뀐 뒤에도 옛 4키가 그대로 돈다 ── */

const 새본질문서 = `# 2줄기 본질

## SHIFT (SYNK SHIFT — 설계자)

**본질은 손과 맥락의 병목을 없애는 도구를 만드는 것이다.**

- 가장 큰 적: 가짜 자동화.
- 모을 인정 지표: 원클릭 자동화 도구 후기, 숏폼 정책 변화.

## ARTIST (SYNK 엔터테인먼트 — 아티스트)

**본질은 사람들이 우리 인물을 다시 찾게 하는 것이다.**

- 가장 큰 적: 일관성 깨짐.
- 모을 인정 지표: 버추얼 캐릭터의 팬 재방문, 캐릭터 IP 굿즈 사례.

## CONTENTS (SYNK 엔터테인먼트 — 콘텐츠)

**본질은 다음 회차를 다시 찾게 하는 것이다.**

- 가장 큰 적: 저작권 침해.
- 모을 인정 지표: 웹드라마의 다음 회차 유지 장치, 패러디 숏폼(원본 0%, 5중 검토) 사례.

## ACADEMY (SYNK 엔터테인먼트 — 아카데미: 한국어 · AI 교육)

**본질은 학생이 끝까지 해내게 하고 AI 교육은 입문 슬롭을 버리는 것이다.**

- 가장 큰 적: 지루함과 얕은 입문 슬롭.
- 모을 인정 지표: 언어 학습 앱 리뷰, TOPIK 합격 후기, AI 교육 — 7일 안 업무 적용 사례.

## LIFE (SYNK 엔터테인먼트 — 라이프)

**본질은 한국에서 삶이 안전하게 자리 잡았다고 느끼게 하는 것이다.**

- 보안 경계: 여권 · 비자 서류는 T2 전 SHIFT 시험에 넣지 않는다.
- 모을 인정 지표: 유학원 리뷰, 외국인 근로자 장기 근속 사례.

## MARKETING (SYNK 엔터테인먼트 — 마케팅)

**본질은 사람의 마음을 움직여서 실제 행동까지 이어지게 하는 것이다.**

- 경계: 맞춤 캠페인은 마케팅, 셀프 도구는 SHIFT.
- 모을 인정 지표: 에피 어워드 수상작, AI SaaS 고전환 퍼널(리드 마그넷, 이메일 온보딩) 사례, GEO · 프로그래매틱 SEO 사례.

## EXPERIENCE (오프라인 체험)

**본질은 오프라인에서 직접 겪는 것이다.**

- 모을 인정 지표: 미지의 체험은 우주, 심해; 쉼과 회복은 명상, 휴식.
`;

test('Wave 2A: 기본 목록은 부서 정본의 6영문 키이고, 옛 4키도 호환 브리지로 받는다', () => {
  assert.deepEqual([...수.부서들], ['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT'], '기본 목록은 Wave 2A부터 6키');
  assert.deepEqual([...수.부서들], [...require('../tools/lib/부서정의.cjs').부서들], '부서 정본 하나를 본다');
  assert.deepEqual([...수.신부서들], ['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT']);
  assert.deepEqual([...수.옛부서들], ['LAB', 'SHIFT', 'PULSE', 'PATH']);
  for (const 키 of [...수.부서들, ...수.옛부서들]) assert.equal(수.인자([키.toLowerCase()]).부서, 키);
  assert.throws(() => 수.인자(['EDU']), /부서/);
});

test('Wave 1 브리지: 새 본질의 6키 절을 바로 읽는다', () => {
  for (const 키 of 수.신부서들) {
    const r = 수.절풀기(수.부서절(새본질문서, 키));
    assert.match(r.한줄, /^본질은 /, 키);
    assert.ok(r.갈래.length >= 2, 키);
  }
  assert.deepEqual(수.절풀기(수.부서절(새본질문서, 'MARKETING')).갈래, ['에피 어워드 수상작', 'AI SaaS 고전환 퍼널(리드 마그넷, 이메일 온보딩) 사례', 'GEO · 프로그래매틱 SEO 사례']);
});

test('Wave 1 브리지: 옛 4키는 옛 절이 있으면 그대로, 없으면 새 절로 읽는다', () => {
  // 옛 절이 있는 문서(기존 픽스처)는 정확히 맞는 절이 먼저다
  assert.match(수.절풀기(수.부서절(본질문서, 'PULSE')).한줄, /^본질은 사람의 마음을 움직여서/);
  assert.equal(수.부서절(본질문서, 'LAB'), 수.부서절(`${본질문서}\n## ACADEMY\n\n**다른 절.**\n\n- 모을 인정 지표: 가.\n`, 'LAB'));
  // 옛 절이 없는 새 문서
  assert.equal(수.부서절(새본질문서, 'LAB'), 수.부서절(새본질문서, 'ACADEMY'));
  assert.equal(수.부서절(새본질문서, 'PATH'), 수.부서절(새본질문서, 'LIFE'));
  assert.match(수.절풀기(수.부서절(새본질문서, 'SHIFT')).한줄, /손과 맥락의 병목/, 'SHIFT는 옛 키와 새 키가 같다');
  const 펄스 = 수.절풀기(수.부서절(새본질문서, 'PULSE'));
  const 셋 = ['ARTIST', 'CONTENTS', 'MARKETING'].map((k) => 수.절풀기(수.부서절(새본질문서, k)));
  assert.deepEqual(펄스.갈래, 셋.flatMap((x) => x.갈래), 'PULSE는 세 절의 지표를 빠짐없이 차례대로 합친다');
  for (const x of 셋) {
    assert.ok(펄스.한줄.includes(x.한줄.replace(/[.。]$/, '')), x.한줄);
    assert.ok(펄스.배경.includes(x.배경), x.배경);
  }
  assert.throws(() => 수.부서절('# 빈 문서\n', 'PULSE'), /PULSE/);
  assert.throws(() => 수.부서절(새본질문서.replace(/## CONTENTS[\s\S]*?(?=## ACADEMY)/, ''), 'PULSE'), /PULSE/, '셋 가운데 하나라도 없으면 멈춘다');
});

test('Wave 1 브리지: 요청 초점은 새 키 절이 없으면 옛 키 절을, 옛 키 절이 없으면 새 키 절을 읽는다', () => {
  assert.deepEqual(수.요청초점(요청문서, 'ACADEMY'), 수.요청초점(요청문서, 'LAB'));
  assert.deepEqual(수.요청초점(요청문서, 'LIFE'), ['다른 부서 줄']);
  assert.deepEqual(수.요청초점(요청문서, 'MARKETING'), []);
  assert.deepEqual(수.요청초점('## ACADEMY\n- [ ] 새 줄\n', 'LAB'), ['새 줄']);
  assert.deepEqual(수.요청초점('## ACADEMY\n- [ ] 새 줄\n## LAB\n- [ ] 옛 줄\n', 'ACADEMY'), ['새 줄'], '맞는 절이 먼저');
});

test('Wave 1 브리지: 새 본질 문서로 옛 4키와 신 6키 모두 요청문을 짓고, 새 키는 옛 수집함 출처도 다시 내지 않는다', () => {
  const 판 = 가짜문서({ 수집함: { LAB: [줄({ 날짜: '2026-11-20', 부서: 'LAB', 출처: 'https://lab.example.com/old/1' })] } });
  try {
    fs.writeFileSync(path.join(판.문서뿌리, 'docs', '오리진', '본질.md'), 새본질문서);
    for (const 부서 of 수.받는부서들) {
      const r = 수.요청준비({ 부서, 날짜, 문서뿌리: 판.문서뿌리, 저장뿌리: 판.저장뿌리 });
      assert.match(r.요청문, /^주제: 본질은 /m, 부서);
      assert.match(r.요청문, /「모을 인정 지표」 갈래마다/, 부서);
    }
    const 펄스 = 수.요청준비({ 부서: 'PULSE', 날짜, 문서뿌리: 판.문서뿌리, 저장뿌리: 판.저장뿌리 }).요청문;
    assert.match(펄스, /버추얼 캐릭터의 팬 재방문 \/ .*웹드라마의 다음 회차 유지 장치 \/ .*GEO · 프로그래매틱 SEO 사례/);
    const 아카 = 수.요청준비({ 부서: 'ACADEMY', 날짜, 문서뿌리: 판.문서뿌리, 저장뿌리: 판.저장뿌리 });
    assert.ok(아카.모은.최근.includes('https://lab.example.com/old/1'), 'ACADEMY는 이관 전 LAB 수집함도 이미 모은 것으로 본다');
    assert.equal(아카.어디서, '요청', 'ACADEMY 초점은 요청.md의 LAB 절에서');
  } finally { 판.치우기(); }
});

test('Wave 1 브리지: 실제 본질로 수집기가 받는 모든 부서의 요청문을 짓는다(읽기만)', (t) => {
  const { 문서뿌리, 저장뿌리 } = 실제문서뿌리(t);
  for (const 부서 of 수.받는부서들) {
    const r = 수.요청준비({ 부서, 날짜, 문서뿌리, 저장뿌리 });
    assert.match(r.요청문, /^주제: \S/m, 부서);
    assert.ok(r.초점.length >= 1, 부서);
  }
  const 실제 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', '본질.md'), 'utf8');
  const 마케팅 = 수.절풀기(수.부서절(실제, 'MARKETING')).지표;
  for (const 낱말 of ['에피 어워드', '마케팅 대행 리뷰', '고전환 마케팅 자동화 퍼널', 'GEO', '어필리에이트', 'PR']) assert.ok(마케팅.includes(낱말), 낱말);
  assert.ok(수.절풀기(수.부서절(실제, 'PULSE')).지표.includes('프로그래매틱 SEO'), 'PULSE 폴백이 마케팅 지표까지 읽는다');
});

test('EXPERIENCE는 이름을 지정한 원천 수집에서만 받는다', () => {
  const 정의 = require('../tools/lib/부서정의.cjs');
  const 기본 = ['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT'];
  assert.equal(수.인자(['experience']).부서, 'EXPERIENCE');
  assert.deepEqual(수.부서들, 기본);
  assert.deepEqual(정의.부서들, 기본);
  assert.deepEqual(정의.판부서목록, [...기본, 'ALL']);
  assert.equal(정의.옛부서정규화('EXPERIENCE'), null);
  assert.equal(정의.부서정규화('EXPERIENCE'), null);
  assert.deepEqual(require('../tools/lib/오리진스냅샷.cjs').부서들, 기본);
});

test('갈래는 괄호와 낫표 밖의 세미콜론 묶음으로 나누며 기본 6키의 쉼표 결과는 그대로다', () => {
  assert.deepEqual(수.갈래나누기('체험은 VR, AR(야외, 실내); 대여는 「공간; 장비, 예약」, 비용; 기타.'),
    ['체험은 VR, AR(야외, 실내)', '대여는 「공간; 장비, 예약」, 비용', '기타']);
  assert.deepEqual(수.갈래나누기('후기(「쉼, 회복; 재방문」), [대기, 가격], 『칭찬, 불만』, 성과。'),
    ['후기(「쉼, 회복; 재방문」)', '[대기, 가격]', '『칭찬, 불만』', '성과']);
  const 기존 = {
    ARTIST: ['버추얼 캐릭터의 팬 재방문', '캐릭터 IP 굿즈 사례'],
    CONTENTS: ['웹드라마의 다음 회차 유지 장치', '패러디 숏폼(원본 0%, 5중 검토) 사례'],
    ACADEMY: ['언어 학습 앱 리뷰', 'TOPIK 합격 후기', 'AI 교육 — 7일 안 업무 적용 사례'],
    LIFE: ['유학원 리뷰', '외국인 근로자 장기 근속 사례'],
    MARKETING: ['에피 어워드 수상작', 'AI SaaS 고전환 퍼널(리드 마그넷, 이메일 온보딩) 사례', 'GEO · 프로그래매틱 SEO 사례'],
    SHIFT: ['원클릭 자동화 도구 후기', '숏폼 정책 변화'],
  };
  for (const 키 of 수.부서들) assert.deepEqual(수.절풀기(수.부서절(새본질문서, 키)).갈래, 기존[키], 키);
});

test('실제 본질의 기본 6키는 모을 인정 지표에 괄호와 낫표 밖 세미콜론이 없다', () => {
  const 본질 = fs.readFileSync(path.join(뿌리, 'docs', '오리진', '본질.md'), 'utf8');
  for (const 부서 of 수.부서들) {
    const { 지표 } = 수.절풀기(수.부서절(본질, 부서));
    assert.ok(지표, 부서);
    assert.equal(수.바깥나누기(지표, ';').length, 1, 부서);
  }
});

test('실제 EXPERIENCE 절의 각 묶음이 요청문에 남고, 요청 절이 없으면 하루에 한 묶음씩 돈다', (t) => {
  const 자리 = 실제문서뿌리(t);
  const 부서 = 'EXPERIENCE';
  const 본질 = fs.readFileSync(path.join(자리.문서뿌리, 'docs', '오리진', '본질.md'), 'utf8');
  const { 한줄, 갈래 } = 수.절풀기(수.부서절(본질, 부서));
  assert.match(한줄, /오프라인/);
  const 머리 = ['미지의 체험은', '쉼과 회복은', '공감과 소통 훈련은', '현장 운영은', '사업성은', '그 밖에'];
  assert.equal(갈래.length, 머리.length);
  머리.forEach((x, i) => assert.ok(갈래[i].startsWith(x), 갈래[i]));
  assert.match(갈래[2], /체험\(방탈출, 팀 미션\)/);
  fs.writeFileSync(path.join(자리.문서뿌리, 'docs', '오리진', '수집함', '요청.md'), 요청문서);
  const 순서 = 갈래.map((_, i) => {
    const r = 수.요청준비({ ...자리, 부서, 날짜: new Date(지금 + i * 864e5).toISOString().slice(0, 10) });
    assert.equal(r.어디서, '지표 돌림');
    assert.ok(r.요청문.includes(갈래.join(' / ')));
    assert.equal(r.초점.length, 1);
    return r.초점[0];
  });
  assert.deepEqual(new Set(순서), new Set(갈래));
});

test('EXPERIENCE 두 담당은 같은 요청을 받고, 기획이 수집함에 넣은 출처는 다시 모으지 않는다', async (t) => {
  const 자리 = 실제문서뿌리(t);
  const 함 = path.join(자리.문서뿌리, 'docs', '오리진', '수집함');
  fs.writeFileSync(path.join(함, '요청.md'), '## LIFE\n- [ ] 유학\n## EXPERIENCE\n- [x] 끝\n- [ ] 팝업\n- [ ] 기업 연수\n- [ ] 대여');
  const 받은 = [];
  const 담당 = (답) => async (요청문) => { 받은.push(요청문); return { 상태: '받음', 답 }; };
  const 옵션 = { ...자리, SOL: 담당(줄({ 출처: 'https://xr.example.com/post/1' })), 카본: 담당(agy답(줄({ 출처: 'https://xr.example.com/post/2' }))) };
  const { 코드, 끝줄 } = await 돌려보기(['EXPERIENCE'], 옵션);
  assert.equal(코드, 0);
  assert.deepEqual(끝줄.초점, ['팝업', '기업 연수']);
  assert.equal(끝줄.초점출처, '요청');
  const 폴더 = path.join(자리.저장뿌리, 날짜);
  const 요청 = fs.readFileSync(path.join(폴더, 'EXPERIENCE_요청문.txt'), 'utf8');
  assert.deepEqual(받은, [요청, 요청]);
  const 원본 = fs.readFileSync(path.join(폴더, 'EXPERIENCE_줄.jsonl'), 'utf8').trim().split('\n');
  assert.deepEqual(원본.map((l) => JSON.parse(l).부서), ['EXPERIENCE', 'EXPERIENCE']);
  const 파일 = path.join(함, 'EXPERIENCE.jsonl');
  assert.equal(fs.existsSync(파일), false, '원천 수집이 기획의 확인 절차를 건너뛰지 않는다');
  fs.appendFileSync(파일, 원본[0] + '\n');
  const 다시 = await 돌려보기(['EXPERIENCE', '--다시'], 옵션);
  assert.equal(다시.끝줄.뺀까닭.이미모음, 1);
  assert.equal(다시.끝줄.줄, 1);
  assert.equal(fs.readFileSync(파일, 'utf8'), 원본[0] + '\n');
});

test('EXPERIENCE 파일과 LIFE에 섞인 수집 전용 줄은 기존 부서의 요약, 채점, 집계와 출처를 바꾸지 않는다', async (t) => {
  const 연계 = require('../tools/오리진수집연계.js');
  const RSI = require('../tools/lib/오리진RSI.js');
  const { inboxSummary } = await import('../tools/오리진자율공급.mjs');
  const { inboxItems } = await import('../tools/신기술후보공급.mjs');
  const { 문서뿌리, 저장뿌리 } = 실제문서뿌리(t);
  const 수집함 = path.join(문서뿌리, 'docs', '오리진', '수집함');
  const 자리 = { 수집함, 원천: 저장뿌리, 판: path.join(문서뿌리, '판'), 자산: path.join(문서뿌리, '자산') };
  for (const d of Object.values(자리)) fs.mkdirSync(d, { recursive: true });
  const 추가 = (파일, 부서, 번호) => fs.appendFileSync(path.join(수집함, 파일), 줄({
    부서, 날짜, 제목: 'AI 체험 ' + 번호, 근거상태: '확인됨', 사전점수: 80, 출처: 'https://xr.example.com/post/' + 번호,
  }) + '\n');
  const 읽기 = async () => ({
    요약: await 연계.요약(자리), 채점: RSI.후보사전채점(자리),
    집계: inboxSummary(문서뿌리, 지금), 기술: inboxItems(문서뿌리, 지금),
    출처: 수.모은출처({ 문서뿌리, 저장뿌리, 부서: 'LIFE', 날짜 }).최근,
  });
  추가('LIFE.jsonl', 'LIFE', 1);
  const 전 = await 읽기();
  assert.equal(전.요약.전체.구현가능, 1);
  assert.equal(전.채점.전체.구현가능, 1);
  assert.equal(전.집계.departmentsSummary.LIFE.confirmed14d, 1);
  assert.equal(전.기술.length, 1);
  추가('EXPERIENCE.jsonl', 'EXPERIENCE', 2);
  추가('LIFE.jsonl', 'EXPERIENCE', 3);
  추가('EXPERIENCE.jsonl', undefined, 4); // 줄에 부서가 없어도 파일 이름으로 걸러진다.
  const 원본 = 찍어두기(수집함);
  await 연계.동기화({ ...자리, 실행: true, 지금 });
  assert.deepEqual(await 읽기(), 전);
  for (const 파일 of ['LIFE.jsonl', 'EXPERIENCE.jsonl']) assert.equal(fs.readFileSync(path.join(수집함, 파일), 'utf8'), 원본[파일]);
});

test('LIFE 수집함을 다시 쓸 때 기존 EXPERIENCE 원문을 보존하고 새 LIFE 줄만 들인다', async (t) => {
  const 연계 = require('../tools/오리진수집연계.js');
  const { 오리진벤치마크내보내기 } = await import('../tools/수집서버/lib/오리진연계.mjs');
  const { 문서뿌리, 저장뿌리 } = 실제문서뿌리(t);
  const 수집함 = path.join(문서뿌리, 'docs', '오리진', '수집함');
  const 파일 = path.join(수집함, 'LIFE.jsonl');
  const 원문 = Buffer.from(' { "부서" : "EXPERIENCE", "제목" : "체험", "출처" : "https://xr.example.com/post/1" }  \r\n');
  fs.writeFileSync(파일, 원문);

  const 어제시각 = 지금 - 864e5;
  const 어제 = new Date(어제시각).toISOString().slice(0, 10);
  const 폴더 = path.join(저장뿌리, 어제);
  fs.mkdirSync(폴더, { recursive: true });
  const 새줄 = { 날짜: 어제, 부서: 'LIFE', 제목: '유학 상담', 출처: 'https://life.example.com/post/2' };
  const 체험 = (번호) => 줄({ 날짜: 어제, 부서: 'EXPERIENCE', 출처: 'https://xr.example.com/post/' + 번호 });
  fs.writeFileSync(path.join(폴더, 'EXPERIENCE_줄.jsonl'), 체험(3) + '\n');
  fs.writeFileSync(path.join(폴더, 'LIFE_줄.jsonl'), [줄(새줄), 체험(4)].join('\n') + '\n');
  assert.deepEqual(수.모은출처({ 문서뿌리, 저장뿌리, 부서: 'LIFE', 날짜 }).최근, [새줄.출처]);

  // 동기화는 서버 스냅샷을 읽는다. 기존 체험 출처에 기각 결정이 와도 그 줄을 고치면 안 된다.
  const decidedAt = new Date(어제시각).toISOString();
  const 내보낸 = 오리진벤치마크내보내기(저장뿌리, [
    { id: 'benchmark:1', title: '체험', url: JSON.parse(원문).출처, decision: { status: '안 씀', decidedAt } },
    { id: 'benchmark:2', title: 새줄.제목, url: 새줄.출처, lastSeenAt: decidedAt,
      facts: [{ name: '대상 부서', value: 새줄.부서 }], decision: { status: '써 볼 것', decidedAt } },
  ], 어제시각);
  fs.copyFileSync(path.join(저장뿌리, 'exports', 내보낸.relJson), path.join(폴더, path.basename(내보낸.relJson)));
  const r = await 연계.동기화({ 원천: 저장뿌리, 수집함, 실행: true, 지금 });
  assert.deepEqual(r.유입.map(({ 부서, 출처 }) => [부서, 출처]), [['LIFE', 새줄.출처]]);
  const 결과 = fs.readFileSync(파일);
  assert.deepEqual(결과.subarray(0, 원문.length), 원문);
  const 추가 = JSON.parse(결과.subarray(원문.length).toString('utf8'));
  assert.deepEqual([추가.부서, 추가.제목, 추가.출처], [새줄.부서, 새줄.제목, 새줄.출처]);
  assert.deepEqual(fs.readdirSync(수집함).filter((이름) => 이름.endsWith('.jsonl')), ['LIFE.jsonl']);
});

test('매일 동기화는 EXPERIENCE 원천 파일과 SHIFT 원천에 섞인 EXPERIENCE 줄을 적재하지 않는다', async (t) => {
  const 동기 = require('../tools/오리진매일동기화.js');
  const { 문서뿌리, 저장뿌리 } = 실제문서뿌리(t);
  const 폴더 = path.join(저장뿌리, 날짜);
  fs.mkdirSync(폴더, { recursive: true });
  const 체험 = 줄({ 날짜, 부서: 'EXPERIENCE', 출처: 'https://xr.example.com/post/1' });
  const 기본 = 줄({ 날짜, 부서: 'SHIFT', 제목: '편집 도구', 출처: 'https://tools.example.com/post/2' });
  fs.writeFileSync(path.join(폴더, 'EXPERIENCE_줄.jsonl'), 체험 + '\n');
  fs.writeFileSync(path.join(폴더, 'SHIFT_줄.jsonl'), [기본, 체험].join('\n'));
  const r = await 동기.SHIFT단계({ SHIFT원천: 저장뿌리, SHIFT상태: path.join(문서뿌리, '원장') }, 지금);
  assert.equal(r.적재, 1, JSON.stringify(r));
  assert.equal(r.적재요약.신호새로, 1);
});

test('SHIFT 원천에 EXPERIENCE 줄만 있으면 매일 동기화의 적재 수는 0이다', async (t) => {
  const 동기 = require('../tools/오리진매일동기화.js');
  const { 문서뿌리, 저장뿌리 } = 실제문서뿌리(t);
  const 폴더 = path.join(저장뿌리, 날짜);
  fs.mkdirSync(폴더, { recursive: true });
  fs.writeFileSync(path.join(폴더, 'SHIFT_줄.jsonl'), 줄({ 날짜, 부서: 'EXPERIENCE', 출처: 'https://xr.example.com/post/1' }) + '\n');
  const r = await 동기.SHIFT단계({ SHIFT원천: 저장뿌리, SHIFT상태: path.join(문서뿌리, '원장') }, 지금);
  assert.equal(r.상태, '정상', JSON.stringify(r));
  assert.deepEqual(r.적재파일, [날짜]);
  assert.equal(r.적재, 0);
  assert.equal(r.적재요약.신호새로, 0);
});

test('SHIFT 적재와 중복 파일 건너뛰기 모두 기본 6키의 줄 수만 입력으로 센다', async (t) => {
  const { 적재 } = require('../tools/SHIFT적재분류.js');
  const { 문서뿌리 } = 실제문서뿌리(t);
  const 상태폴더 = path.join(문서뿌리, '원장');
  const 기본 = 수.부서들.map((부서) => ({ 부서, 날짜, 제목: 부서, 출처: 'https://tools.example.com/' + 부서 }));
  const 체험 = { 부서: 'EXPERIENCE', 날짜, 제목: '체험', 출처: 'https://xr.example.com/post/1' };
  for (const [줄들, 기대] of [[기본, 기본.length], [[체험], 0]]) {
    const sha256 = require('node:crypto').createHash('sha256').update(줄들.map((x) => JSON.stringify(x)).join('\n')).digest('hex');
    const 파일기록 = { file_key: 날짜 + '/SHIFT_줄.jsonl', sha256 };
    const 첫 = await 적재(줄들, { 상태폴더, 날짜, 파일기록 });
    const 다시 = await 적재(줄들, { 상태폴더, 날짜, 파일기록 });
    assert.equal(첫.요약.입력, 기대);
    assert.equal(다시.건너뜀, true);
    assert.equal(다시.요약.입력, 기대);
  }
});

/* ── 카본 웹 먼저(12-16 유호님 「이것도 전부 옮겨」) ──────────────────────────
 * 카본은 웹 카본(바꿔 끼운 카본웹묻기)이 먼저 받고, 던지거나 줄이 없으면 agy(바꿔 끼운 카본agy)로 넘긴다. 진짜 웹 · agy · 바깥 주소는 부르지 않는다. */
const 웹줄 = [줄({ 출처: 'https://w.example.com/post/1' }), 줄({ 출처: 'https://w.example.com/post/2' })].join('\n');

test('카본웹먼저돌리기: 웹이 받은 JSON Lines는 agy 끝 줄과 같은 꼴로 담고, 던지거나 줄이 없으면 까닭 시도 하나를 남긴 뒤 웹이 쓴 시간만큼 늦춘 마감으로 agy를 예전처럼 돈다(12-16)', async () => {
  const 알림 = [];
  const 알리기 = (s) => 알림.push(s);
  const 마감 = Date.now() + 50 * 60e3;
  const 받은 = [];
  const 첫 = await 수.카본웹먼저돌리기('요청문 전문', { 마감, 알리기, agy: async () => assert.fail('웹이 받으면 agy를 부르지 않는다'),
    웹묻기: async (r) => { 받은.push(r); return { text: 웹줄, 초: 600, selectedModel: 'gemini-4-carbon-web', 방: 'C:/임시/방' }; } });
  assert.equal(첫.length, 1, '웹이 받으면 다시 부르지 않는다');
  assert.deepEqual([첫[0].상태, 첫[0].통로, 첫[0].초], ['받음', '웹', 600]);
  assert.equal(수.본문꺼내기(첫[0].답), 웹줄, 'carbon.json은 agy 끝 줄과 같은 { status, response } 꼴이다');
  assert.equal(수.객체들(첫[0].본문).length, 2);
  const [q] = 받은;
  assert.deepEqual([q.받을꼴, q.역할, q.답분, q.제한ms], ['글', '기본', 20, 35 * 60e3]);
  assert.deepEqual(q.글자료, [{ 이름: '수집의뢰', 글: '요청문 전문' }]);
  assert.ok(q.지시.length < 4000);
  assert.match(q.지시, /Google 검색으로 찾아 실제로 연 글로만/);
  assert.match(q.지시, /짐작한 주소는 쓰지 않는다/);
  // 웹이 던지면 까닭 시도 + agy 담당돌리기(빈 답이면 한 번 더) — agy 마감은 웹이 쓴 시간만큼 늦는다
  const 준 = [];
  const 차례 = 셈부르기([{ 상태: '빈 답' }, { 상태: '받음', 답: agy답(웹줄) }]);
  const 둘 = await 수.카본웹먼저돌리기('요청문 전문', { 마감, 알리기,
    웹묻기: async () => { await new Promise((r) => setTimeout(r, 300)); throw new Error('카본 웹으로 보내지 못했다'); },
    agy: async (요청문, o) => { 준.push({ 요청문, 시간ms: o.시간ms, 때: Date.now() }); return 차례(); } });
  assert.deepEqual(둘.map((s) => s.상태), ['실패', '빈 답', '받음']);
  assert.deepEqual([둘[0].통로, 둘[2].통로], ['웹', undefined]);
  assert.match(둘[0].까닭, /^카본 웹 막힘 — 카본 웹으로 보내지 못했다/);
  assert.equal(준.length, 2, '빈 답이면 agy만 한 번 더(웹은 한 회차에 한 번)');
  assert.deepEqual(준.map((x) => x.요청문), ['요청문 전문', '요청문 전문']);
  const 늦춤 = 준[0].때 + 준[0].시간ms - 마감;
  assert.ok(늦춤 >= 250 && 늦춤 < 5_000, `agy 마감은 웹이 쓴 시간(약 300ms)만큼 늦는다(${늦춤}ms)`);
  // 줄을 하나도 건지지 못한 웹 답도 agy로 넘긴다
  const 셋 = await 수.카본웹먼저돌리기('요청문 전문', { 마감, 알리기, 웹묻기: async () => ({ text: '찾지 못했습니다.' }), agy: async () => ({ 상태: '받음', 답: agy답(웹줄) }) });
  assert.deepEqual(셋.map((s) => s.상태), ['실패', '받음']);
  assert.match(셋[0].까닭, /줄을 하나도 건지지 못했다\(찾지 못했습니다\.\)/);
  assert.equal(알림.filter((s) => s.startsWith('참고: 카본 웹 막힘 — 같은 요청을 agy로 한 번 넘긴다(')).length, 2);
});

test('카본 웹 먼저 main(12-16): 웹이 받은 줄도 예전처럼 거르고 열며 담당에 통로를 남기고, 웹이 던지면 agy가 예전 몫을 받는다. SOL 몫과 agy 인자는 그대로다', async () => {
  const 판 = 가짜문서();
  try {
    const sol시간 = [], agy시간 = [];
    const SOL = async (_, o) => { sol시간.push(o.시간ms); return { 상태: '한도' }; };
    const 돌림 = async (argv, 더) => {
      const 찍힌 = [];
      const 코드 = await 수.main(argv, { 문서뿌리: 판.문서뿌리, 저장뿌리: 판.저장뿌리, 지금, 찍기: (s) => 찍힌.push(s), 부르기: { SOL }, 열기: 모두열림, ...더 });
      return { 코드, 찍힌, 끝줄: JSON.parse(찍힌.at(-1)) };
    };
    const 받은 = [];
    const 첫 = await 돌림(['LAB', '--다시'], { 통로: '웹', 카본웹묻기: async (r) => { 받은.push(r); return { text: 웹줄, 초: 600 }; },
      카본agy: async () => assert.fail('웹이 받으면 agy를 부르지 않는다') });
    assert.deepEqual([첫.코드, 첫.끝줄.결과, 첫.끝줄.줄, 첫.끝줄.카본], [0, '받음', 2, 2]);
    assert.deepEqual([첫.끝줄.담당.카본.상태, 첫.끝줄.담당.카본.통로, 첫.끝줄.담당.카본.부름, 첫.끝줄.담당.카본.주소확인.열림], ['받음', '웹', 1, 2]);
    const 폴더 = path.join(판.저장뿌리, 날짜);
    assert.equal(받은[0].글자료[0].글, fs.readFileSync(path.join(폴더, 'LAB_요청문.txt'), 'utf8'), '웹은 요청문 전문을 글 파일로 받는다');
    assert.equal(JSON.parse(fs.readFileSync(path.join(폴더, 'LAB_carbon.json'), 'utf8')).통로, '웹');
    assert.ok(sol시간[0] <= 50 * 60e3 && sol시간[0] > 49 * 60e3, `SOL 몫은 예전 그대로 50분(${sol시간[0]})`);
    const 둘 = await 돌림(['LAB', '--다시'], { 통로: '웹', 카본웹묻기: async () => { throw new Error('카본 웹으로 보내지 못했다'); },
      카본agy: async (_, o) => { agy시간.push(o.시간ms); return { 상태: '받음', 답: agy답(웹줄) }; } });
    assert.deepEqual([둘.코드, 둘.끝줄.줄, 둘.끝줄.담당.카본.통로, 둘.끝줄.담당.카본.부름], [0, 2, 'agy(웹 막힘)', 2]);
    assert.ok(agy시간[0] <= 50 * 60e3 + 5_000 && agy시간[0] > 49 * 60e3, `웹이 곧바로 막히면 agy는 예전 몫(50분)을 받는다(${agy시간[0]})`);
    assert.ok(sol시간[1] <= 50 * 60e3 && sol시간[1] > 49 * 60e3);
    assert.match(fs.readFileSync(path.join(폴더, 'LAB_carbon.log'), 'utf8'), /=== 카본 부름 1: 실패 — 카본 웹 막힘 — 카본 웹으로 보내지 못했다/);
    // 마른: 웹 먼저 줄을 더 찍고, agy 줄(인자 · 몫)은 예전과 같다
    const 마른웹 = await 돌림(['LAB', '--마른'], { 통로: '웹' });
    const 마른agy = await 돌림(['LAB', '--마른'], { 통로: 'agy' });
    assert.ok(마른웹.찍힌.includes('카본 웹 먼저: Gemini Ultra 웹 카본(글 파일 「수집의뢰」 · 답분 20 · 제한 35분, 최대 73분) — 막히면 아래 agy'), 마른웹.찍힌.join('\n'));
    assert.equal(마른agy.찍힌.some((s) => s.startsWith('카본 웹 먼저')), false);
    const agy줄 = (r) => r.찍힌.find((s) => s.startsWith('카본: agy '));
    assert.equal(agy줄(마른웹), agy줄(마른agy));
    assert.match(agy줄(마른웹), /--print-timeout 2970s/);
  } finally { 판.치우기(); }
});

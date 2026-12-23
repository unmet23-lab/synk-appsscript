'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 웹 = require('../tools/아르곤웹.js');
const { 분배, 동시분배, 작업내용, 공개문안, 결과읽기, 태스크인자 } = require('../tools/오리진업무.js');
const 글 = '재고 10개에서 3개를 팔고 1개를 반품받았다. 남은 재고와 검산 방법을 적어 줘.';
const 주소 = 'https://gemini.google.com/u/2/app/abc0123456789def';
const 사용 = () => true;

function 임시(t, 등록 = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-task-test-'));
  if (등록) fs.writeFileSync(path.join(dir, 'family.json'), JSON.stringify([{ key: 'a', id: 웹.태스크계정값('testa') }]));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  return dir;
}

function 답쓰기(out, id, 본문 = '8개', url = 주소) {
  const 몸 = ['진행 상황', 'START-' + id, 본문, 'END-' + id].join('\n');
  fs.writeFileSync(out, 웹.답파일글('오리진 태스크', '오늘', url, '', 몸));
}

test('가족 설정은 등록된 계정만 순서대로 허용하고 로그인 변경이나 미등록 대화, 중복 설정을 거부한다', async t => {
  const 폴더 = 임시(t);
  const 설정 = path.join(폴더, 'family.json');
  const 등록 = ['a', 'd', 'e'].map(key => ({ key, id: 웹.태스크계정값('test' + key) }));
  fs.writeFileSync(설정, JSON.stringify(등록));
  const 인자 = 태스크인자(폴더);
  assert.equal(인자[1], 'a,d,e');
  const 그룹 = 웹.태스크가족(인자[1].split(','), 인자[3]);
  assert.equal(그룹.맞음('gemini-a', 'testa', ''), true);
  assert.equal(그룹.맞음('gemini-a', 'testd', ''), false);
  assert.equal(그룹.맞음('gemini-a', 'testa', '다른서버'), false);
  assert.equal(그룹.맞음('gemini-z', 'testa', ''), false);
  assert.equal(태스크인자(폴더, { 줄: 'gemini-e', 계정이름: 'teste' })[1], 'e');
  assert.throws(() => 태스크인자(폴더, { 줄: 'gemini-e', 계정이름: '다름' }), /확인 필요/);
  assert.deepEqual(그룹.첫줄(['gemini-e', 'gemini-a', 'gemini-d'], () => false), ['gemini-a']);
  assert.deepEqual(그룹.후보줄(['gemini-e', 'gemini-z', 'gemini-a', 'gemini-d'], x => x === 'gemini-d'), ['gemini-a', 'gemini-e']);
  assert.deepEqual(그룹.후보줄(['gemini-a', 'gemini-d'], () => true), []);
  fs.writeFileSync(설정, JSON.stringify([등록[0], 등록[0]]));
  await assert.rejects(분배({ 글 }, { 폴더, 사용, 실행: () => assert.fail() }), /가족 계정 설정/);
});

test('공개 과제만 받고 전송 전 미리보기, 웹을 못 쓰는 환경에서는 외부 호출이 없다', async t => {
  const 폴더 = 임시(t), 실행 = () => assert.fail('전송하면 안 된다');
  const r = await 분배({ 글, 미리보기: true }, { 폴더, 사용, 실행 });
  assert.equal(r.내용.태스크, true);
  assert.deepEqual(r.내용.files, []);
  assert.ok(r.내용.prompt.endsWith(글));
  assert.equal((await 분배({ 글 }, { 폴더, 사용: () => false, 실행 })).상태, '로컬');
  for (const 위험 of ['.env.local', '~/.ssh/test', 'C:\\자료\\문서', 'api_key=test', '비밀번호', '❄@test.invalid', '브라우저 데이터', 'ＡＰＩ 키', '＠앱', '010-0000-0000', 'http://localhost', '']) {
    assert.throws(() => 공개문안(위험));
  }
  await assert.rejects(분배({ 회수: '../밖' }, { 폴더, 사용, 실행 }), /번호/);
  assert.deepEqual(fs.readdirSync(폴더), []);
});

test('설정이 없을 때 기본 계정에 보내지 않고, 대기 중 명단 변경 시 기존 요청을 막는다', async t => {
  const 폴더 = 임시(t);
  const 설정 = path.join(폴더, 'family.json');
  const r = await 분배({ 글 }, { 폴더, 사용, 실행: () => assert.fail() });
  assert.equal(r.상태, '로컬');
  assert.deepEqual(fs.readdirSync(폴더), []);
  const 등록 = ['a', 'd'].map(key => ({ key, id: 웹.태스크계정값('test' + key) }));
  const 확인 = (목록, 읽기 = false) => 웹.태스크등록확인(fs.promises, 설정, 목록, 읽기);
  const 쓰기 = 목록 => fs.writeFileSync(설정, JSON.stringify(목록));
  assert.equal(await 확인(등록), false);
  쓰기(등록);
  const 인자 = 태스크인자(폴더);
  const 가족 = 웹.태스크가족(인자[1].split(','), 인자[3]);
  assert.equal(await 확인(가족.등록), true);
  const 일 = { ...웹.작업만들기(작업내용(글, 'a'.repeat(24)), 폴더, '업무'), 등록: 가족.등록, 줄: 'gemini-d' };
  const 페이지 = 모드 => JSON.parse(웹.페이지글(일, 4, 모드).split('\n')[0].split(' = ')[1].slice(0, -1));
  assert.deepEqual(페이지('보내기').등록, 등록);
  assert.deepEqual(페이지('읽기').등록, [등록[1]]);
  쓰기([등록[1]]);
  assert.equal(await 확인(등록), false);
  assert.equal(await 확인([등록[0]], true), false);
  assert.equal(await 확인([등록[1]], true), true);
  쓰기([...등록].reverse());
  assert.equal(await 확인(등록), false);
  쓰기([등록[1], 등록[1]]);
  assert.equal(await 확인([등록[1]], true), false);
  fs.writeFileSync(설정, '{');
  assert.equal(await 확인(등록), false);
});

test('실제 한도 문구만 기록하고 보내기 이후와 서버 오류, 다른 웹 작업을 구별한다', t => {
  const 번호 = 'c'.repeat(24);
  const out = path.join(임시(t), 번호, '답.md');
  fs.mkdirSync(path.dirname(out));
  const 일 = { 태스크: true, 할일: '보내기', out };
  const 한도 = { 결과: '멈춤', 까닭: '태스크 사용량 한도 도달' };
  assert.deepEqual(웹.태스크기록(일, 한도), { 태스크: 번호, 꼴: '한도', 전송전: true });
  assert.equal(웹.태스크기록(일, { ...한도, 보냄: true }).전송전, false);
  fs.writeFileSync(웹.표시경로(out), '{}');
  assert.equal(웹.태스크기록(일, 한도).전송전, false);
  assert.deepEqual(웹.태스크기록(일, { 결과: '멈춤', 까닭: '계정 확인 필요' }), { 태스크: 번호 });
  assert.deepEqual(웹.태스크기록(일, { 결과: 'Gemini 오류', 까닭: '오류가 발생했습니다' }), { 태스크: 번호 });
  assert.deepEqual(웹.태스크기록({ ...일, 태스크: false }, 한도), {});
});

test('병렬 업무는 중복과 민감한 항목 한 개도 전체 등록 전에 거부한다', async t => {
  const 폴더 = 임시(t, true);
  let calls = 0;
  for (const 묶음 of [[글], [글, 글.replace(' ', '  ')], [글, '.env'], [글, null], Array(6).fill(글), 글]) {
    await assert.rejects(동시분배(묶음, { 폴더, 사용, 실행: () => { calls++; } }));
  }
  assert.equal(calls, 0);
  assert.deepEqual(fs.readdirSync(폴더), ['family.json']);
});

test('병렬은 각자 한 번씩 전송하고 늦은 답과 미확정 건을 입력 순서대로 돌려준다', async t => {
  const 폴더 = 임시(t, true), 호출 = [];
  let release;
  const 응답 = new Promise(resolve => { release = resolve; });
  const 실행 = async ({ 작업파일, 인자 }) => {
    const id = path.basename(path.dirname(작업파일));
    const i = 호출.push({ id, 인자 });
    if (i === 1) await 응답;
    if (i === 2) throw Error('실행 중단');
    답쓰기(웹.작업읽기(작업파일).out, id, '결과 ' + i);
    return { 꼬리: '' };
  };
  const p = 동시분배([글, '두 번째', '세 번째'], { 폴더, 사용, 실행 });
  assert.equal(호출.length, 3);
  assert.deepEqual(호출.map(x => 웹.parseArgs(x.인자.slice(1)).태스크병렬), ['1/3', '2/3', '3/3']);
  assert.ok(호출.every(x => x.인자[1] === '보내기'));
  assert.equal(new Set(호출.map(x => x.id)).size, 3);
  release();
  const r = await p;
  assert.equal(r.상태, '확인필요');
  assert.deepEqual(r.결과.map(x => x.번호), 호출.map(x => x.id));
  assert.deepEqual(r.결과.map(x => x.답 || x.상태), ['결과 1', '확인필요', '결과 3']);
  assert.equal(호출.length, 3);
});

test('웹 대기열로 한 번 전송하고 답이 사라진 경우 같은 번호로만 회수한다. 완료 답은 양쪽 세션이 다시 읽는다', async t => {
  const 폴더 = 임시(t, true), 호출 = [];
  const 실행 = async ({ 인자, 작업파일 }) => {
    const j = 웹.작업읽기(작업파일);
    assert.deepEqual(웹.작업문제(j), []);
    assert.equal(j.태스크, true);
    assert.deepEqual(j.files, []);
    assert.deepEqual(인자.slice(2), [작업파일, '--역할', '기본', '--줄', 'a', '--태스크대조', 웹.태스크계정값('testa')]);
    호출.push(인자[1]);
    const id = path.basename(path.dirname(작업파일));
    assert.ok(j.prompt.includes('END-' + id));
    if (호출.length === 1) fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 대화: 주소, 표식: 'abcdef01', 줄: 'gemini-a', 계정이름: 'testa' }));
    else 답쓰기(j.out, id);
    return { 꼬리: '' };
  };
  const r = await 분배({ 글 }, { 폴더, 실행, 사용 });
  assert.equal(r.상태, '대기');
  const 기대 = { 상태: '완료', 번호: r.번호, 답: '8개', 대화: 주소 };
  assert.deepEqual(await 분배({ 회수: r.번호 }, { 폴더, 실행, 사용 }), 기대);
  assert.deepEqual(await 분배({ 회수: r.번호 }, { 폴더, 실행, 사용: () => false }), 기대);
  assert.deepEqual(호출, ['보내기', '읽기']);
});

test('전송이 불확실하거나 권한 창, 한도가 있으면 다시 보내거나 API에 맡기지 않는다', async t => {
  const 폴더 = 임시(t, true);
  for (const [꼬리, 상태] of [['권한 창', '확인필요'], ['사용량 한도', '로컬'], ['끊김', '확인필요']]) {
    let n = 0;
    const 실행 = async ({ 작업파일 }) => {
      n++;
      if (꼬리 === '끊김') fs.writeFileSync(웹.표시경로(웹.작업읽기(작업파일).out), '{}');
      return { 꼬리 };
    };
    const r = await 분배({ 글 }, { 폴더, 실행, 사용 });
    assert.equal(r.상태, 상태);
    assert.equal((await 분배({ 회수: r.번호 }, { 폴더, 실행, 사용 })).상태, '확인필요');
    assert.equal(n, 1);
  }
});

test('요청 번호가 다르거나 비었거나 Gemini 밖의 답은 완료로 보지 않는다', async t => {
  const 폴더 = 임시(t, true);
  for (const [번호, 답, URL] of [['다른번호'], [null, ''], [null, '결과', 'https://example.org/']]) {
    const 실행 = async ({ 작업파일 }) => {
      답쓰기(웹.작업읽기(작업파일).out, 번호 || path.basename(path.dirname(작업파일)), 답, URL);
      return {};
    };
    const r = await 분배({ 글 }, { 폴더, 실행, 사용 });
    assert.equal(r.상태, '확인필요');
    assert.equal(r.답, undefined);
  }
});

test('Gemini가 생각 요약에 두 표시를 옮겨 적어도 맨 끝 한 쌍만 답으로 읽고, 표시가 겹치거나 끊기거나 끝 뒤에 글이 있으면 완료로 보지 않는다', t => {
  const out = path.join(임시(t), '답.md'), id = 'b'.repeat(24), S = 'START-' + id, E = 'END-' + id;
  const 읽기 = (...줄) => {
    fs.writeFileSync(out, 웹.답파일글('오리진 태스크', '오늘', 주소, '', 줄.join('\n')));
    return 결과읽기(out, id);
  };
  // 12-18 실제 답 파일의 꼴: 생각 요약 목록에 두 표시가 한 줄씩 있고, 「완료」 뒤에 최종 답이 오며, 끝 표시가 마지막 줄이다
  assert.deepEqual(읽기('요약 첫 단계', S, '계획 한 줄', E, '완료', '', S, '8개', '', '검산: 10-3+1', E, ''),
    { 상태: '완료', 번호: id, 대화: 주소, 답: '8개\n\n검산: 10-3+1' });
  assert.equal(읽기('요약', E, '완료', S, '8개', E).답, '8개');
  for (const 줄 of [
    [S, '계획', E, '완료', S, '8개'], // 최종 답이 끝 표시 전에 끊겼다
    [S, '계획', E, '완료', '', '8개'], // 요약에만 표시가 있고 최종 답에는 표시가 없다
    [S, '8개', E, '평가하기'], // 끝 표시 뒤에 글이 이어졌다
    [S, '8개', S, '9개', E], // 시작 표시가 겹쳐 어디부터가 답인지 모른다
    [S, '8개', E, '덧붙임', E], // 끝 표시가 한 번 더 나왔다
    [S, '계획', E, '완료', E, '8개', E], // 최종 답에 시작 표시가 빠졌다
    [S, '계획', '완료', S, '8개'], // 요약에는 시작 표시만 있고 최종 답이 끊겼다
    [S, '계획', '완료', S], // 요약에는 시작 표시만 있고 최종 답이 시작 표시 바로 뒤에서 끊겼다
  ]) assert.equal(읽기(...줄).상태, '확인필요', 줄.join(' | '));
});

test('원래의 채팅을 유지하고 태스크 요청에서 파일과 동의, 자동 재전송 설정을 거부한다', t => {
  const dir = 임시(t);
  const j = 작업내용(글, 'a'.repeat(24));
  const job = 웹.작업만들기(j, dir, '웹');
  const 화면 = x => JSON.parse(웹.페이지글(x, 2, '보내기').split('\n')[0].split(' = ')[1].slice(0, -1));
  assert.equal(화면(job).태스크, true);
  assert.equal(화면(웹.작업만들기({ prompt: 글, out: '답.md' }, dir, '채팅')).태스크, undefined);
  for (const 옵션 of [{ files: ['사진.png'] }, { 동의허락: '허락' }, { 사라지면: '보통' }, { 태스크: 'true' }]) {
    assert.match(웹.작업문제({ ...job, ...옵션 })[0], /글만/);
  }
});

test('작업 기록 변조로 회수 때 파일이 추가되면 브라우저를 열지 않는다', async t => {
  const 폴더 = 임시(t, true);
  const 실행 = async ({ 작업파일 }) => {
    const j = 웹.작업읽기(작업파일);
    fs.writeFileSync(웹.표시경로(j.out), JSON.stringify({ 대화: 주소, 줄: 'gemini-a', 계정이름: 'testa' }));
    fs.writeFileSync(작업파일, JSON.stringify({ ...j, files: ['다른파일'] }));
    return {};
  };
  const { 번호 } = await 분배({ 글 }, { 폴더, 사용, 실행 });
  await assert.rejects(분배({ 회수: 번호 }, { 폴더, 사용, 실행: () => assert.fail() }), /변경/);
});

function 다섯설정(t) {
  const 폴더 = 임시(t);
  const 등록 = [...'adegh'].map(k => ({ key: k, id: 웹.태스크계정값('test' + k) }));
  const 쓰기 = 목록 => fs.writeFileSync(path.join(폴더, 'family.json'), JSON.stringify(목록));
  쓰기(등록);
  const 호출 = [], 번호들 = [];
  const 설정 = {
    폴더, 사용, 동시출발: true, 알림: (_, id) => 번호들.push(id),
    실행: async ({ 작업파일, 인자 }) => {
      const id = path.basename(path.dirname(작업파일));
      호출.push(웹.parseArgs(인자.slice(1)));
      답쓰기(웹.작업읽기(작업파일).out, id, '계산 완료');
      return { 꼬리: '' };
    },
  };
  return { 설정, 호출, 번호들, 쓰기, 등록, 목록: ['첫째','둘째','셋째','넷째','다섯째'] };
}

test('독립 업무는 공용 차례를 한 번 조회하고 오래 걸리는 업무부터 빈자리에 대응한다', async t => {
  const { 자동배정 } = require('../tools/오리진업무.js');
  const { 설정, 호출, 번호들 } = 다섯설정(t);
  let 조회수 = 0;
  설정.조회 = (_, 키) => {
    assert.equal(키, 'a,d,e,g,h');
    조회수++;
    return { 우선: 'ghead', 부하: '대기중' };
  };
  const r = await 자동배정({ 업무: ['첫째', '둘째', '셋째'], 예상초: [30,90,30] }, 설정);
  assert.equal(조회수, 1);
  assert.deepEqual(호출.map(x=>x.태스크병렬), ['2/3','1/3','3/3']);
  assert.ok(호출.every(x=>x.태스크우선 === 'ghead' && x.태스크부하 === '대기중' &&
    x.줄 === 'a,d,e,g,h' && x.태스크접수 === 호출[0].태스크접수 && !x.동시표));
  assert.deepEqual(r.결과.map(x=>x.번호), 번호들);
  const { 후보정렬, 배정순번 } = require('../tools/lib/오리진배정.js');
  const 후보 = ['a','e','h'].map(키=>({키}));
  assert.deepEqual(후보정렬(후보, 'ghead').map(x=>x.키), ['h','e','a']);
  assert.deepEqual(후보정렬(후보, 'ghe'), 후보);
  assert.deepEqual(배정순번(['한 줄로','상세 분석','요약']), [3,1,2]);
  assert.deepEqual(배정순번(['200자 이내','1200자 이상']), [2,1]);
});

test('자동배정은 동시 출발과 회수, 민감한 입력의 기존 제한을 유지한다', async t => {
  const { 자동배정 } = require('../tools/오리진업무.js');
  const { 설정, 호출, 목록 } = 다섯설정(t);
  설정.조회 = () => null;
  for (const 입력 of [{ 업무: 목록, 예상초: [0] }, { 업무: 목록, 동시출발: 'true' },
    { 업무: 목록, 폴더:'x' }, { 업무: ['첫째','비밀번호 입력'] }]) {
    await assert.rejects(async () => 자동배정(입력, 설정));
  }
  assert.equal(호출.length, 0);
  await 자동배정({ 업무: 목록, 동시출발: true }, 설정);
  assert.ok(호출.length === 5 && 호출.every(x=>x.동시표 && x.태스크묶음 === '동시' && !x.태스크우선));
});

test('독립 다섯 건은 바로 줄을 서고 동시 출발을 지정할 때만 선행 배정 뒤 함께 확인한다', async t => {
  const { 자동배정 } = require('../tools/오리진업무.js');
  const { 설정, 호출, 목록 } = 다섯설정(t);
  let 확인 = 0;
  설정.조회 = () => ({ 우선:'ghead', 부하:'일부사용' });
  설정.출발확인 = async () => { 확인++; return { 상태:'staged', 대기ms:150000 }; };
  const 결과 = await 자동배정({ 업무:목록 }, 설정);
  assert.equal(확인, 0);
  assert.equal(결과.출발, undefined);
  assert.ok(호출.length === 5 && 호출.every(x => x.태스크우선 === 'ghead' && !x.동시표));
  호출.length = 0;
  const 동시 = await 자동배정({ 업무:목록, 동시출발:true }, 설정);
  assert.equal(확인, 1);
  assert.equal(동시.출발.이유, '선행 배정 후 사전 확인');
  assert.equal(new Set(호출.map(x => x.동시표)).size, 1);
  assert.equal(new Set(호출[0].동시표.split(',')).size, 5);
  assert.equal(동시.결과.length, 5);
});

test('지연은 표의 유효 시각과 접수 시각을 분리하고 동시 묶음 밖의 100초 이상 배정도 센다', () => {
  const { 대기지연, 성능집계 } = require('../tools/lib/오리진성능.js');
  const now = 1700000000000;
  const 상태 = '  1. 1699999900_first — 마지막 touch 1초 전\n 2. 1700000005_future\n 3. 1699999901_later\n 4. 0_bad';
  assert.deepEqual(대기지연(상태, now), { 기준초:100, 지연건수:1, 최장초:100 });
  const row = (id, 초, 방식) => ({ k:'a', 시각:now-1,
    x:{ 태스크:id, 할일:'보내기', 결과:'받음', 접수시각:now-3000-초*1000, 접수방식:방식,
      대기시작:now-5000, 배정시각:now-3000, 전송시도:now-2000 } });
  const m = 성능집계([row('1',100,'단건'),row('1',100,'단건'),row('2',99.999,'독립'),row('3',205,'동시')],['a'],now);
  assert.equal(m.지연건수,2);
  assert.equal(m.방식별.단건.지연건수,1);
  assert.equal(m.방식별.독립.지연건수,0);
  assert.equal(m.방식별.동시.최장배정초,205);
});

test('접수부터 계산하고 같은 계정의 중첩, 재시도, 경계와 과거 자료를 분리한다', () => {
  const { 성능집계 } = require('../tools/lib/오리진성능.js');
  const t = 200000000;
  const 행 = (태스크,k,시작,끝,추가={}) => ({ k, 시각:t+끝*1000,
    x: { 태스크, 할일:'보내기', 결과:'받음', 접수시각:t-10000, 대기시작:t-3000, 배정시각:t-1000,
      전송시도:t+시작*1000, 접수방식:'독립', 접수부하:'대기중', ...추가 } });
  const 기록 = [행('a','a',0,12),행('b','a',10,15),행('c','d',12,20),행('d','d',20,22,{접수시각:undefined}),
    행('a','a',1,13),행('e','a',0,60,{결과:'멈춤'}),행('f','d',0,50,{할일:'읽기'})];
  const r = 성능집계(기록,['a','d'],t+90000);
  assert.equal(r.전송표본,4);
  assert.equal(r.혼잡별.대기중.건수,3);
  assert.equal(r.평균등록전초,7);
  assert.equal(r.평균배정초,9);
  assert.equal(r.방식별.독립.상위95배정초,9);
  assert.equal(r.계정별.a.실행초,15);
  assert.equal(r.전체동시초,3);
  assert.equal(성능집계([],['a'],t).평균배정초,null);
});

test('동시출발은 한 번 준비를 확인한 뒤 다섯 표를 서로 다른 순번으로 함께 보낸다', async t => {
  const { 설정, 호출, 번호들, 목록 } = 다섯설정(t);
  let 횟수 = 0;
  설정.출발확인 = async 키 => {
    횟수++;
    assert.equal(키, 'a,d,e,g,h');
    assert.equal(호출.length, 0);
    return { 상태: 'ready', 대기ms: 125000 };
  };
  const p = 동시분배(목록, 설정);
  assert.equal(번호들.length, 5);
  assert.equal(호출.length, 0);
  const r = await p;
  assert.equal(r.상태, '완료');
  const 표들 = 번호들.map(id => 웹.줄이름([{ out: path.join(설정.폴더, id, '답.md') }]));
  assert.equal(new Set(표들).size, 5);
  assert.deepEqual(호출.map(o => o.태스크병렬), 목록.map((_, i) => (i+1) + '/5'));
  assert.ok(호출.every(o => o.동시표 === 표들.join(',')));
  assert.deepEqual(r.결과.map(x => x.번호), 번호들);
  assert.equal(횟수, 1);
  assert.deepEqual(r.출발, { 이유: '다섯 자리 확인', 대기ms: 125000 });
});

test('다섯 건이 대기하는 도중 일반 업무가 별도로 접수되고 먼저 끝난다', async t => {
  const { 설정, 호출, 목록 } = 다섯설정(t);
  let 풀기;
  const 준비 = new Promise(resolve => { 풀기 = resolve; });
  const 묶음 = 동시분배(목록, { ...설정, 출발확인: () => 준비 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(호출.length, 0);
  const 중간 = await 분배({ 글 }, 설정);
  assert.equal(중간.상태, '완료');
  assert.equal(호출.length, 1);
  assert.ok(!호출[0].동시표);
  풀기({ 상태: 'ready', 대기ms: 123000 });
  assert.equal((await 묶음).상태, '완료');
  assert.equal(호출.length, 6);
});

test('대기 중 등록 변경이나 관측 실패는 다섯 건 모두 전송 전에 멈춘다', async t => {
  for (const 실패 of [false, true]) {
    const { 설정, 호출, 목록, 등록, 쓰기 } = 다섯설정(t);
    설정.출발확인 = async () => {
      if (실패) throw Error('상태 확인 실패');
      쓰기(등록.slice().reverse());
      return { 상태: 'ready', 대기ms: 10000 };
    };
    assert.notEqual((await 동시분배(목록, 설정)).상태, '완료');
    assert.equal(호출.length, 0);
  }
});

test('모든 계정이 사용 또는 교대 중이면 다섯 표의 사전 확인을 함께 시작한다', async t => {
  const { 설정, 호출, 목록 } = 다섯설정(t);
  설정.출발확인 = async () => ({ 상태: 'precheck', 대기ms: 159000 });
  const r = await 동시분배(목록, 설정);
  assert.equal(호출.length, 5);
  assert.ok(호출.every(x => x.태스크병렬 && x.동시표.split(',').length === 5));
  assert.deepEqual(r.출발, { 이유: '교대 중 사전 확인', 대기ms: 159000 });
});

test('180초에 일부 계정만 비면 한 번에 등록하고 다섯 번호표를 보존한다', async t => {
  const { 설정, 호출, 목록 } = 다섯설정(t);
  let 조회수 = 0;
  설정.조회 = () => { 조회수++; return { 우선:'ghead', 부하:'대기중' }; };
  let 횟수 = 0;
  설정.출발확인 = async () => { 횟수++; return { 상태: 'handover', 대기ms: 180000 }; };
  const r = await 동시분배(목록, 설정);
  assert.equal(조회수, 1);
  assert.ok(호출.every(x=>!x.태스크우선));
  assert.equal(횟수, 1);
  assert.equal(호출.length, 5);
  assert.equal(new Set(호출.map(x => x.동시표)).size, 1);
  assert.equal(new Set(호출[0].동시표.split(',')).size, 5);
  assert.deepEqual(r.출발, { 이유: '대기 상한 후 교대 확인', 대기ms: 180000 });
});

test('상한에서 새로 확인한 자리와 예상 소요 순서를 한 번만 적용하고 회수 순서를 보존한다', async t => {
  const { 자동배정 } = require('../tools/오리진업무.js');
  const { 설정, 호출, 번호들, 목록 } = 다섯설정(t);
  let 확인 = 0;
  설정.조회 = () => ++확인 === 1 ? { 우선:'adegh', 부하:'대기중' } : { 우선:'ghead', 부하:'일부사용' };
  설정.출발확인 = async () => ({ 상태:'handover', 대기ms:180000 });
  await assert.rejects(async () => 자동배정({ 업무:목록, 동시출발:true, 예상초:[60] }, 설정));
  assert.equal(확인, 0);
  const r = await 자동배정({ 업무:목록, 동시출발:true, 예상초:[50,30,80,50,20] }, 설정);
  assert.equal(확인, 2);
  assert.deepEqual(호출.map(x=>x.태스크병렬), ['2/5','4/5','1/5','3/5','5/5']);
  assert.ok(호출.every(x=>x.태스크우선==='ghead' && x.태스크부하==='대기중' &&
    x.줄==='a,d,e,g,h' && x.동시표===호출[0].동시표));
  assert.deepEqual(r.결과.map(x=>x.번호), 번호들);
});

test('단독 작업과 계정 휴식 때는 일반 배정으로 돌아가 두 번 기다리지 않는다', async t => {
  for (const 상태 of ['timeout', 'unavailable']) {
    const { 설정, 호출, 목록 } = 다섯설정(t);
    설정.출발확인 = async () => ({ 상태, 대기ms: 180000 });
    const r = await 동시분배(목록, 설정);
    assert.equal(호출.length, 5);
    assert.ok(호출.every(x => x.태스크병렬 && !x.동시표));
    assert.equal(r.출발.대기ms, 180000);
  }
});

test('다섯 건의 등록 순서가 바뀌면 한 건도 보내지 않는다', async t => {
  const { 설정, 호출, 목록, 쓰기, 등록 } = 다섯설정(t);
  const p = 동시분배(목록, 설정);
  쓰기(등록.slice().reverse());
  assert.notEqual((await p).상태, '완료');
  assert.equal(호출.length, 0);
  await assert.rejects(동시분배(목록.slice(1), 설정));
});

test('일반 병렬 다섯 건은 묶음 확인을 요청하지 않는다', async t => {
  const { 설정, 호출, 목록 } = 다섯설정(t);
  설정.동시출발 = false;
  const p = 동시분배(목록, 설정);
  assert.equal(호출.length, 5);
  assert.ok(호출.every(o => !o.동시표));
  assert.equal((await p).상태, '완료');
});

test('한 건이라도 접수에 실패하면 동시출발을 시작하지 않는다', async t => {
  const { 설정, 호출, 목록 } = 다섯설정(t);
  let i = 0;
  설정.사용 = () => ++i !== 3;
  const r = await 동시분배(목록, 설정);
  assert.equal(호출.length, 0);
  assert.equal(r.결과.length, 5);
  assert.ok(r.결과.every(x => x.상태 !== '완료'));
});

test('등록 계정을 줄이면 추가 계정을 찾지 않고 일반 배정에 맡긴다', async t => {
  const { 설정, 호출, 목록, 쓰기, 등록 } = 다섯설정(t);
  쓰기(등록.slice(0, 3));
  const r = await 동시분배(목록, 설정);
  assert.ok(호출.every(o => !o.동시표));
  assert.equal(호출.length, 5);
  assert.deepEqual(r.출발, { 이유: '일반 배정', 대기ms: 0 });
});

test('사용 중인 계정은 대기하고 전체 한도나 사람 확인 때만 구독으로 전환한다', t => {
  const { 상태, 전부막힘 } = require('../tools/lib/오리진웹상태.js');
  const 인자 = 태스크인자(임시(t, true), null);
  let 꺼짐 = false, 맞음 = true, 쉼 = null, 까닭 = '';
  const api = {
    꺼진줄: () => 꺼짐, 줄쉼: () => 쉼, 구독끝난줄: () => false,
    태스크가족: () => ({ 맞음: () => 맞음 }),
    줄들읽기: () => [{ 키: 'a', 줄: 'gemini-a', 쥔이: 'busy', 꺼진까닭: 까닭 }],
  };
  assert.equal(상태(인자, api).빈자리, 0);
  assert.equal(전부막힘(인자, api), false);
  쉼 = { 꼴: '권한창', 까지: Date.now() + 1000 };
  assert.equal(전부막힘(인자, api), false);
  쉼.꼴 = '한도';
  assert.equal(전부막힘(인자, api), true);
  꺼짐 = true;
  assert.equal(전부막힘(인자, api), false);
  까닭 = '로봇 확인(sorry)';
  assert.equal(전부막힘(인자, api), true);
  맞음 = false;
  assert.equal(전부막힘(인자, api), false);
});

test('전체 장애에서는 독립 업무를 한 번씩 순서대로 구독에 보내고 회수는 저장 답으로 끝낸다', async t => {
  const 폴더 = 임시(t, true);
  let 동시 = 0, 시도 = 0, 알림 = 0;
  const 설정 = { 폴더, 사용, 막힘: () => true, 알림: () => 알림++, 실행: assert.fail,
    대체: async ({ prompt, 재확인 }) => {
      시도++;
      assert.equal(++동시, 1);
      assert.ok(재확인());
      const 번호 = /START-([a-f0-9]{24})/.exec(prompt)[1];
      await new Promise(resolve => setImmediate(resolve));
      동시--;
      return ['START-' + 번호, '남은 재고는 8개입니다. 처음 10개에서 3개를 빼고 1개를 더합니다.', 'END-' + 번호].join('\n');
    } };
  const r = await 동시분배([글, 글 + ' 재고 수를 두 번 확인해 줘.'], 설정);
  assert.equal(r.상태, '완료');
  assert.equal(알림, 2);
  for (const x of r.결과) {
    assert.equal(x.통로, 'AGY');
    assert.deepEqual(await 분배({ 회수: x.번호 }, { ...설정, 사용: () => false }), x);
  }
  assert.equal(시도, 2);
});

test('웹 전송 직후 장애와 구독 실패 때 다른 통로로 중복 전송하지 않는다', async t => {
  const 폴더 = 임시(t, true);
  let 막힘 = false, 구독수 = 0, 웹수 = 0;
  const 설정 = { 폴더, 사용, 막힘: () => 막힘,
    실행: async () => { 웹수++; 막힘 = true; return { 꼬리: '웹 태스크 결과 미확인' }; },
    대체: async () => { 구독수++; throw Error('실패'); } };
  const 첫 = await 분배({ 글 }, 설정);
  assert.equal(구독수, 0);
  assert.equal((await 분배({ 회수: 첫.번호 }, 설정)).상태, '확인필요');
  const 둘 = await 분배({ 글 }, 설정);
  assert.equal(둘.상태, '로컬');
  assert.equal((await 분배({ 회수: 둘.번호 }, 설정)).상태, '확인필요');
  assert.deepEqual([웹수, 구독수], [1, 1]);
});

test('등록한 구독 계정만 쓰고 변경된 등록과 다른 계정의 응답은 거절한다', async t => {
  const { 구독대체 } = require('../tools/lib/오리진구독대체.js');
  const dir = 임시(t, true);
  const 가상계정 = 이름 => ({ 집: dir, 이름, 메일: 이름 + '@gmail.com' });
  const a = 가상계정('testa');
  let 보냄 = 0, account = 'testa', 가능 = true;
  const 계정 = { 계정들: () => [a, 가상계정('testb'), { ...a, 메일: '' }],
    고르기: ({ 목록 }) => { assert.deepEqual(목록, [a]); return a; } };
  const 구독 = {
    넘기며부르기: ({ 고르기, 부름 }) => 부름({ 계정: 고르기([]) }),
    한번부르기: () => { 보냄++; return { route: 'google-ai-subscription', selectedModel: 'gemini-4-carbon-high', account, finishReason: 'SUCCESS', text: '답' }; },
  };
  const 요청 = () => 구독대체({ dir, prompt: 글, 인자: 태스크인자(dir, null), 재확인: () => 가능 }, { 계정, 구독 });
  assert.equal(await 요청(), '답');
  account = 'testb';
  await assert.rejects(요청, /응답 확인/);
  가능 = false;
  await assert.rejects(요청, /등록 변경/);
  assert.equal(보냄, 2);
});

test('대기 수가 같아도 지연 발생과 해소만 이력에 남기고 알림은 띄우지 않는다', t => {
  const { 점검 } = require('../tools/오리진태스크감시.js');
  const 폴더 = 임시(t);
  for (const 최장초 of [70,100,161,10]) {
    점검({ 폴더, 읽기: () => ({ 가능:1, 대기:1, 계정:[{키:'a',상태:'가능'}],
      공용대기:{ 최장초, 지연건수:Number(최장초>=100) } }), 알리기:assert.fail });
  }
  const 기록 = fs.readFileSync(path.join(폴더, '자동감시', '변화.jsonl'), 'utf8');
  assert.deepEqual(기록.trim().split('\n').map(x=>JSON.parse(x).공용대기.최장초), [70,100,10]);
});

test('자동 감시가 전체 중지와 복구를 한 번씩 알리고 실패한 알림만 다시 보낸다', t => {
  const { 점검 } = require('../tools/오리진태스크감시.js');
  const 폴더 = 임시(t);
  let 가능 = 1, 시도 = 0;
  const 읽기 = () => ({ 가능, 계정: [{ 키: 'a', 상태: 가능 ? '가능' : '사람 확인' }], 대체가능: !가능 });
  const 실행 = () => 점검({ 폴더, 읽기, 알리기: () => ++시도 > 1 });
  실행();
  가능 = 0;
  assert.equal(실행().알림성공, false);
  assert.equal(실행().알림성공, true);
  실행();
  가능 = 1;
  실행();
  실행();
  assert.equal(시도, 2, '복구는 기록만 남기고 화면에 띄우지 않는다');
  assert.equal(fs.readFileSync(path.join(폴더, '자동감시', '변화.jsonl'), 'utf8').trim().split('\n').length, 4);
});

test('자동 감시는 저절로 풀리는 오류와 복구를 기록만 하고, 사람이 할 일이 새로 생긴 계정만 화면에 알린다(12-22)', t => {
  const { 점검 } = require('../tools/오리진태스크감시.js');
  const 폴더 = 임시(t);
  const 알린것 = [];
  const 보기 = (...상태들) => {
    const 계정 = 상태들.map((상태, i) => ({ 키: 'ab'[i], 상태 }));
    return 점검({ 폴더, 읽기: () => ({ 가능: 계정.filter(x => x.상태 === '가능').length, 계정, 대체가능: true }), 알리기: 문장 => { 알린것.push(문장); return true; } });
  };
  보기('가능', '가능');
  for (const 상태 of ['서버오류', '화면다름', '권한창', '빈답', '한도']) { 보기('가능', 상태); 보기(상태, 상태); 보기('가능', '가능'); }
  assert.deepEqual(알린것, []);
  const 줄들 = fs.readFileSync(path.join(폴더, '자동감시', '변화.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x));
  assert.ok(줄들.filter(x => x.문장).length >= 15, '조용한 변화도 문장과 함께 기록에는 남는다');
  보기('가능', '사람 확인');
  assert.equal(알린것.length, 1);
  assert.match(알린것[0], /사람 확인 감지/);
  보기('서버오류', '사람 확인');
  보기('가능', '사람 확인');
  assert.equal(알린것.length, 1, '이미 알린 계정은 다른 계정이 오갈 때 다시 알리지 않는다');
  보기('구독 종료', '사람 확인');
  assert.equal(알린것.length, 2);
});

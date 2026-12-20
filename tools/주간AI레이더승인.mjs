// Windows 작업 스케줄러에서 일요일 21시 제작 성공 후 "node tools/주간AI레이더승인.mjs 올리기 --실행",
// 이후 월요일 07:55까지 5분 간격으로 "node tools/주간AI레이더승인.mjs 반영 --실행"을 실행한다.
// 시작 위치는 제작 도구와 같은 작업본이다. 발행대기.json을 읽는 게시 단계는 별도로 실행한다.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import 레이더 from './주간AI레이더.js';
import 틀 from './lib/주간AI레이더틀.js';

const 채널 = [
  { 매체: '인스타그램', 계정: '@synkbrief', 형식: '캐러셀' },
  { 매체: '네이버 블로그', 계정: 'synkshift' },
  { 매체: '스레드', 계정: '@synkbrief' },
];
const 토큰지문 = token => createHash('sha256').update(token).digest('hex');

function 시안승인(인자) {
  const 글 = execFileSync(process.execPath, [path.join(import.meta.dirname, '시안승인.js'), ...인자, '--json'], {
    env: { ...process.env, SYNK_OPS_APPROVAL_CHANNEL: 'workspace' },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 120000,
  });
  return JSON.parse(글);
}

function 읽기(파일) {
  if (!fs.lstatSync(파일).isFile()) throw new Error('일반 파일만 읽을 수 있습니다.');
  return fs.readFileSync(파일);
}
function json(바이트) {
  try { return JSON.parse(바이트.toString('utf8').replace(/^\uFEFF/, '')); }
  catch { throw new Error('JSON 파일 형식이 올바르지 않습니다.'); }
}
function 저장(파일, 값) {
  const 임시 = 파일 + '.' + process.pid + '.tmp';
  fs.writeFileSync(임시, JSON.stringify(값, null, 2) + '\n', { flag: 'wx' });
  try { fs.renameSync(임시, 파일); } finally { fs.rmSync(임시, { force: true }); }
}

function 발행일(날짜) {
  if (날짜 == null) return 틀.발행월요일();
  const 때 = Date.parse(날짜 + 'T12:00:00+09:00');
  if (!Number.isFinite(때) || 틀.서울날(때) !== 날짜) throw new Error('날짜를 YYYY-MM-DD로 입력하세요.');
  return 틀.발행월요일(때);
}

function 자료읽기(편, 날짜) {
  const 해시 = createHash('sha256');
  function 담기(이름) {
    const 내용 = 읽기(path.join(편, 이름));
    해시.update(JSON.stringify([이름, 내용.length])).update(내용);
    return 내용;
  }
  const 데이터 = json(담기('데이터.json'));
  if (!데이터 || Array.isArray(데이터) || typeof 데이터 !== 'object' || !Object.keys(데이터).length) throw new Error('레이더 데이터가 비어 있습니다.');
  const 폴더일 = path.basename(편).match(/^synkbrief_주간AI레이더_(\d{4})(\d\d)(\d\d)$/)?.slice(1).join('-');
  if (!데이터.publishDate && !폴더일 && !날짜) throw new Error('발행일을 확인할 수 없습니다.');
  const 월요일 = 발행일(데이터.publishDate ?? 폴더일 ?? 날짜);
  if ((데이터.publishDate != null && 데이터.publishDate !== 월요일) || (폴더일 && 폴더일 !== 월요일)) {
    throw new Error('데이터와 편 폴더의 발행 월요일을 확인하세요.');
  }
  const 캡션 = '캡션과전체목록.md';
  if (!담기(캡션).toString('utf8').trim()) throw new Error('캡션이 비어 있습니다.');
  const out = path.join(편, 'out');
  if (!fs.lstatSync(out).isDirectory()) throw new Error('out 폴더를 확인하세요.');
  const png = fs.readdirSync(out).filter(x => /\.png$/i.test(x)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  // SNS키트굽기 --45는 각 장마다 3:4 원본과 4:5 사본을 만든다. 같은 장을 두 번 예약하지 않는다.
  const 시트 = ['sheet.png', '_시트.png'].find(x => png.includes(x));
  const 장들 = png.filter(x => !/^(sheet|_시트)\.png$/i.test(x));
  const 세로 = 장들.filter(x => /_4x5\.png$/i.test(x));
  const 이미지 = (세로.length ? 세로 : 장들).map(x => 'out/' + x);
  const 대표 = 시트 || (png.includes('01.png') ? '01.png' : 장들[0]);
  if (!대표) throw new Error('대표 PNG가 없습니다. 캐러셀 01~08번 8장을 확인하세요.');
  const 미리보기 = 'out/' + 대표;
  for (const 이름 of new Set([미리보기, ...이미지])) {
    const 파일 = 담기(이름);
    if (파일.length > 25 * 1024 ** 2 || 파일.length < 24 || 파일.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
        파일.toString('ascii', 12, 16) !== 'IHDR') throw new Error('PNG 형식 또는 크기를 확인하세요.');
  }
  const 묶음ID = 'weekly-radar-' + 월요일.replaceAll('-', '');
  const 예약시각 = 월요일 + 'T08:00:00+09:00';
  해시.update(JSON.stringify({ 예약시각, 채널, 이미지 }));
  return { 묶음ID, 예약시각, 이미지, 캡션, 지문: 해시.digest('hex'), 미리보기: path.join(편, 미리보기),
    요약: '주간 AI 레이더 ' + 월요일 + ' 오전 8시 발행 예정. 인스타그램 캐러셀 ' + 이미지.length + '장, 네이버 블로그와 스레드.' };
}

function 판정읽기(상태, 요청) {
  if (상태?.묶음 !== 요청.묶음ID || !Array.isArray(상태.항목) || !Array.isArray(상태.피드백)) return null;
  // 상태 명령은 최신 항목부터 돌려준다. 대체된 토큰이나 자유 서술 속 '좋아'는 결정이 아니다.
  const 현재 = 상태.항목[0];
  if (!현재?.token || 토큰지문(현재.token) !== 요청.토큰지문 || !['closed', 'approved', 'rejected'].includes(현재.status)) return null;
  const 피드백 = 상태.피드백.filter(x => x.token === 현재.token && (!x.묶음 || x.묶음 === 요청.묶음ID));
  const 결정들 = 피드백.filter(x => ['승인', '반려'].includes(x.판정));
  const 결정 = 결정들[0];
  const 출처 = 결정?.출처 === '워크스페이스' ? '워크스페이스' : 결정?.출처 === '버튼' ? '텔레그램 버튼' : null;
  if (!출처 || 결정들.length !== 1 || 결정.판정 !== 현재.판정 || 피드백.some(x => x.판정 === '지연응답')) return null;
  if (현재.판정 === '승인' && 현재.status !== 'rejected') {
    // 워크스페이스는 원격 장부 확인 전에도 잠시 approved가 된다.
    if (출처 === '워크스페이스' && 현재.status !== 'closed') return null;
    return { 승인근거: 출처 + ': 좋아', 판정시각: 현재.decidedAt ?? null };
  }
  if (현재.판정 !== '반려' || 현재.status === 'approved') return null;
  // 공개 편 폴더에는 원문 대신 수정 범주와 건수만 남긴다.
  const 의견 = 피드백.map(x => x.지적 || x.글).filter(Boolean);
  const 범주 = ['표지', '이미지', '캡션', '문구', '오탈자', '출처', '날짜', '링크'].filter(x => 의견.some(글 => 글.includes(x)));
  return { 반려근거: 출처 + ': 다시', 피드백요약: (범주.join(', ') || '수정 요청') + ' (의견 ' + 의견.length + '건)' };
}

async function 처리(명령, { 편폴더, 날짜, 실행 = false, 호출 = 시안승인 } = {}) {
  const 지정일 = 발행일(날짜);
  const 편 = path.resolve(편폴더 || 레이더.편폴더(지정일));
  if (!fs.lstatSync(편).isDirectory()) throw new Error('편 폴더를 확인하세요.');
  const 게시 = path.join(편, '게시');
  if (fs.existsSync(게시) && !fs.lstatSync(게시).isDirectory()) throw new Error('게시 폴더를 확인하세요.');
  const 요청파일 = path.join(게시, '승인요청.json');
  const 대기파일 = path.join(게시, '발행대기.json');
  const 반려파일 = path.join(게시, '승인반려.json');
  const 거두기 = () => {
    if (!실행 || !fs.existsSync(대기파일)) return;
    if (!/^weekly-radar-\d{8}(-r\d+)?$/.test(json(읽기(대기파일)).묶음ID)) {
      throw new Error('다른 발행 대기 파일이 있습니다.');
    }
    fs.rmSync(대기파일);
  };
  const 풀기 = 실행 ? 레이더.굽기잠그기(편) : () => {};
  if (!풀기) throw new Error('제작 또는 승인 처리가 진행 중입니다.');
  const 현재자료 = () => {
    try { return 자료읽기(편, 날짜); }
    catch (e) {
      // 새로 올릴 때는 자료를 검증하지 못한 상태로 이전 승인을 유지하지 않는다.
      if (명령 === '올리기' || ((!e.code || e.code === 'ENOENT') && fs.existsSync(요청파일))) 거두기();
      throw e;
    }
  };
  try {
    const 자료 = 현재자료();
    const { 묶음ID, 미리보기, 요약, 지문, 예약시각, 이미지, 캡션 } = 자료;
    if (날짜 && 예약시각.slice(0, 10) !== 지정일) throw new Error('지정한 날짜와 발행 월요일이 다릅니다.');
    const 캐러셀완성 = 이미지.length === 8 && 이미지.every((이름, i) => 이름.match(/^out\/(\d+)/)?.[1] === '0' + (i + 1));
    const 장수오류 = '캐러셀 01~08번 8장 확인 필요';
    if (명령 === '올리기' && !캐러셀완성) {
      거두기();
      throw new Error(장수오류);
    }
    const 기존 = 실행 && fs.existsSync(대기파일) ? json(읽기(대기파일)) : null;
    const 대기유지 = 기존?.지문 === 지문;
    if (기존 && !대기유지) 거두기();
    const 이전 = fs.existsSync(요청파일) ? json(읽기(요청파일)) : null;
    const 보류 = 결과 => ({ 묶음ID: 이전?.묶음ID ?? 묶음ID, 결과 });
    if (!캐러셀완성) return 보류(장수오류);
    if (!이전 && 명령 === '반영') return 보류('승인 요청 없음');
    // 시안승인은 결정된 묶음 ID를 다시 받지 않는다. 수정본은 별도 회차로 보낸다.
    const 회차ID = 회차 => 회차 === 1 ? 묶음ID : 묶음ID + '-r' + 회차;
    const 같음 = 이전?.지문 === 지문 && 이전.발행묶음 === 묶음ID && 이전.묶음ID === 회차ID(이전.회차);
    if (!같음 && 명령 === '반영') return 보류('시안이 바뀌어 재승인 필요');
    let 판정, 조회오류, 반려기록 = false;
    if (같음 && 명령 === '올리기' && 실행) {
      const 반려 = fs.existsSync(반려파일) ? json(읽기(반려파일)) : null;
      반려기록 = 반려?.묶음ID === 이전.묶음ID && 반려.지문 === 지문;
    }
    if (같음 && !반려기록 && (명령 === '반영' || 실행)) {
      try { 판정 = 판정읽기(await 호출(['상태', 이전.묶음ID]), 이전); }
      catch (e) { 조회오류 = e; }
      // 조회하는 사이에 원고가 바뀌었는지 실패한 경우에도 다시 확인한다.
      if (실행 && 현재자료().지문 !== 지문) {
        거두기();
        return 보류('시안이 바뀌어 재승인 필요');
      }
    }
    if (명령 === '올리기') {
      const 이미요청 = 같음 && !반려기록 && !판정?.반려근거;
      const 회차 = 이미요청 ? 이전.회차 : (이전?.회차 ?? 0) + 1;
      const id = 회차ID(회차);
      const 기본 = { 묶음ID: id, 미리보기, 요약 };
      if (!실행) return 기본;
      if (조회오류) throw 조회오류;
      if (이미요청) return { ...기본, 결과: '이미 요청함' };
      if (같음) 거두기();
      fs.mkdirSync(게시, { recursive: true });
      const 응답 = await 호출(['보내기', '--묶음', id, '--편', '주간 AI 레이더 ' + 예약시각.slice(0, 10),
        '--단계', '이미지', '--후보', '레이더=주간 AI 레이더 캐러셀', '--누가', '주간AI레이더', '--고름', '레이더',
        '--설명', 요약, '--파일', 미리보기]);
      if (!응답?.ok || 응답.묶음 !== id || !응답.token || 응답.channel !== 'workspace' || 응답.첨부 !== 'workspace-media') {
        throw new Error('승인함에 실물 카드가 등록됐는지 확인하지 못했습니다.');
      }
      저장(요청파일, { 묶음ID: id, 발행묶음: 묶음ID, 회차, 지문, 토큰지문: 토큰지문(응답.token), 요청시각: new Date().toISOString() });
      fs.rmSync(반려파일, { force: true });
      return { ...기본, 결과: '승인 요청함' };
    }

    const id = 이전.묶음ID;
    if (조회오류 && !대기유지) throw 조회오류;
    if (!판정) {
      if (!대기유지) return 보류('승인 대기');
      return { ...보류('발행 대기'), 경고: 조회오류 ? '승인 상태 조회 실패로 기존 발행 대기를 유지합니다.' : '승인 상태가 확인되지 않아 기존 발행 대기를 유지합니다.' };
    }
    if (판정.반려근거) {
      거두기();
      if (실행) 저장(반려파일, { 묶음ID: id, 지문, ...판정 });
      return { ...보류('반려'), ...판정 };
    }
    const 패키지 = { 묶음ID: id, 지문, 예약시각, 채널, 이미지, 캡션, ...판정 };
    if (실행) {
      const 대기 = fs.existsSync(대기파일) ? json(읽기(대기파일)) : null;
      if (대기 && 대기.묶음ID !== id) throw new Error('다른 발행 대기 파일이 있습니다.');
      fs.rmSync(반려파일, { force: true });
      if (JSON.stringify(대기) !== JSON.stringify(패키지)) 저장(대기파일, 패키지);
    }
    return { 결과: 실행 ? '발행 대기' : '미리보기', ...패키지 };
  } finally { 풀기(); }
}

export const 올리기 = 옵션 => 처리('올리기', 옵션);
export const 반영 = 옵션 => 처리('반영', 옵션);

async function main() {
  const 깃발 = { type: 'boolean' };
  const { positionals: [명령, 편폴더, ...나머지], values: o } = parseArgs({ allowPositionals: true,
    options: { 날짜: { type: 'string' }, 미리보기: 깃발, 실행: 깃발, json: 깃발 } });
  if (!['올리기', '반영'].includes(명령) || 나머지.length || (o.실행 && o.미리보기)) throw new Error('명령과 실행 옵션을 확인하세요.');
  const 결과 = await 처리(명령, { ...o, 편폴더 });
  console.log(o.json ? JSON.stringify(결과, null, 2) : [결과.묶음ID, 결과.미리보기, 결과.요약, 결과.결과, 결과.경고, 결과.피드백요약, 결과.예약시각].filter(Boolean).join('\n'));
}
if (import.meta.main) main().catch(e => {
  console.error(e instanceof SyntaxError || e.code || e.status != null ? '편 파일 또는 시안승인 응답을 확인하세요.' : e.message);
  process.exitCode = 1;
});

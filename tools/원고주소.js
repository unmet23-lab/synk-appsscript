'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { 기본파일, 원고주소적용, 주소선택, 주소설정읽기, 편별주소설정, 편설정재사용가능 } = require('./lib/지금걸주소.js');

const 사용법 = 'node tools/원고주소.js <초안 파일> <새 판 파일> --브랜드 <브랜드> --채널 <플랫폼> --언어 <언어> [--시각 <시간대 포함 ISO 시각>] [--설정 <주소 설정 JSON>]';
const 문안표지 = /^[ \t]*(?:\[(제목|설명란?|캡션|본문|해시태그|태그|고정\s*댓글|첫\s*댓글)\][ \t]*$|(제목|설명란?|캡션|본문|해시태그|태그|고정\s*댓글|첫\s*댓글)[ \t]*[:：][ \t]*)/u;

function 캡션범위(문서, 줄들) {
  const 구간 = [];
  for (const 줄 of 줄들) {
    const 표지 = 문안표지.exec(줄[0]);
    if (표지) 구간.push({ 이름: 표지[1] || 표지[2], 시작: 줄.index, 본문시작: 줄.index + 표지[0].length });
  }
  const 캡션 = 구간.filter(칸 => /^(설명란?|캡션|본문)$/.test(칸.이름));
  if (캡션.length > 1) throw Error('캡션 구간이 여러 개입니다. 판별 초안을 나눠 주세요.');
  if (!캡션.length) return [0, 구간[0]?.시작 ?? 문서.length];
  const 칸 = 캡션[0];
  return [칸.본문시작, 구간[구간.indexOf(칸) + 1]?.시작 ?? 문서.length];
}

// 블로그붙여넣기.js의 parse()가 읽는 본문. 제목, 구분선, 태그, 편집자 메모는 원본에 둔다.
function 블로그범위(줄들) {
  const 구역표지 = /^\*\*(태그|제목|카테고리|본문)\*\*$/;
  const 제목표지 = /^\*\*제목\s*:?\*\*\s*:?\s*/;
  const 코드줄 = new Set();
  const 목록칸 = [];
  let 열린울타리 = '';
  for (const 줄 of 줄들) {
    const 글 = 줄[0].trim();
    if (!글) continue;
    const 원문 = 줄[0].replace(/\t/g, '    ');
    const 들여쓰기 = 원문.length - 원문.trimStart().length;
    while (목록칸.length && 들여쓰기 < 목록칸.at(-1)) {
      목록칸.pop();
      열린울타리 = '';
    }
    let 내용 = 원문.slice(목록칸.at(-1) || 0);
    // 목록 안의 코드 울타리는 목록 내용의 시작 칸을 기준으로 들여쓴다.
    const 항목 = !열린울타리 && /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}(?=\S)/.exec(내용);
    if (항목) {
      목록칸.push((목록칸.at(-1) || 0) + 항목[0].length);
      내용 = 내용.slice(항목[0].length);
    }
    const 울타리 = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(내용);
    if (열린울타리 || 울타리 || 내용.startsWith('    ')) 코드줄.add(줄);
    if (울타리 && !열린울타리 && (울타리[1][0] !== '`' || !울타리[2].includes('`'))) {
      열린울타리 = 울타리[1];
    } else if (울타리 && 열린울타리 && 울타리[1].startsWith(열린울타리) && !울타리[2].trim()) {
      열린울타리 = '';
    } else if ((코드줄.has(줄) || 목록칸.length && !항목) && (구역표지.test(글) || /^-\s*길이:.*태그:/.test(글))) {
      throw Error('코드 예시 안의 구역 표지를 네이버 게시기가 본문 경계로 읽습니다. 예시의 표지를 바꿔 주세요.');
    }
  }
  if (열린울타리) throw Error('닫히지 않은 네이버 원고의 코드 블록을 확인해 주세요.');
  const 본문표지 = 줄들.filter(줄 => 줄[0].trim() === '**본문**');
  const 제목칸 = 줄들.findIndex(줄 => 줄[0].trim() === '**제목**');
  const 제목줄 = 줄들.slice(제목칸 + 1).find(줄 => 줄[0].trim());
  const 한줄제목 = 줄들.find(줄 => 제목표지.test(줄[0].trim()));
  const 제목글 = 제목줄?.[0].trim();
  const 제목있음 = 제목칸 >= 0 ? 제목글 && !코드줄.has(제목줄) && !구역표지.test(제목글) && !/^---+$/.test(제목글)
    : 한줄제목 && !코드줄.has(한줄제목) && 한줄제목[0].trim().replace(제목표지, '').trim().length > 0;
  if (본문표지.length !== 1 || !제목있음) {
    throw Error('네이버 원고의 제목 또는 본문 구간을 찾을 수 없습니다.');
  }
  const 시작 = 본문표지[0].index + 본문표지[0][0].length;
  let 끝 = 시작;
  for (const 줄 of 줄들) {
    if (줄.index < 시작) continue;
    const 글 = 줄[0].trim();
    if (/^\*\*(태그|제목|카테고리)\*\*$/.test(글) || /^-\s*길이:.*태그:/.test(글)) break;
    if (글 && 글 !== '---') 끝 = 줄.index + 줄[0].length;
  }
  return [시작, 끝];
}

function 텍스트판(문서, 형식, 선택, 옵션) {
  const 줄들 = [...문서.matchAll(/^[^\r\n]+/gm)];
  const [시작, 끝] = 형식 === '.md' ? 블로그범위(줄들) : 캡션범위(문서, 줄들);
  const 본문 = 문서.slice(시작, 끝).trimEnd();
  if (!본문.trim()) throw Error('내용이 있는 캡션 또는 블로그 본문이 필요합니다.');
  const { 자동끝줄 } = 원고주소적용(본문, 선택, 옵션);
  if (!자동끝줄) return 문서;
  const 줄끝 = 문서.includes('\r\n') ? '\r\n' : '\n';
  const 삽입 = 시작 + 본문.length;
  return 문서.slice(0, 삽입) + 줄끝 + 줄끝 + 자동끝줄.문단 + 문서.slice(삽입);
}

function 제이슨판(문서, 선택, 옵션) {
  const 원고 = JSON.parse(문서);
  if (typeof 원고?.caption !== 'string' || !원고.caption.trim()) throw Error('원고.json에 caption이 필요합니다.');
  const 대상 = 주소선택(선택);
  const 원고대상 = 주소선택({ 브랜드: 원고.brand ?? 선택.브랜드, 채널: 원고.platform ?? 선택.채널, 언어: 원고.language ?? 선택.언어 });
  if (원고대상?.brand !== 대상.brand || 원고대상.채널 !== 대상.채널 || 원고대상.lang !== 대상.lang) {
    throw Error('원고.json의 브랜드, 채널 또는 언어가 대상 판과 다릅니다. 그 판의 초안을 입력해 주세요.');
  }
  const 판 = 원고주소적용(원고.caption, 선택, { ...옵션, 이전끝줄: 원고.자동끝줄 });
  if (판.본문 === 원고.caption && 판.자동끝줄?.문단 === 원고.자동끝줄?.문단
      && 판.자동끝줄?.원고해시 === 원고.자동끝줄?.원고해시) return 문서;
  원고.caption = 판.본문;
  if (판.자동끝줄) 원고.자동끝줄 = 판.자동끝줄;
  else delete 원고.자동끝줄;
  const 들여쓰기 = 문서.match(/^([ \t]+)"/m)?.[1] || 2;
  const 새문서 = JSON.stringify(원고, null, 들여쓰기) + (문서.endsWith('\n') ? '\n' : '');
  return 문서.includes('\r\n') ? 새문서.replace(/\n/g, '\r\n') : 새문서;
}

function 새판저장(파일, 내용, 설정재사용 = false) {
  // 완전히 쓴 임시 파일을 링크로 공개한다. 동시에 시작한 두 제작자 중 하나만 새 이름을 얻는다.
  const 임시폴더 = fs.mkdtempSync(path.join(path.dirname(파일), '.원고주소-'));
  const 임시파일 = path.join(임시폴더, '새판');
  try {
    fs.writeFileSync(임시파일, 내용);
    fs.linkSync(임시파일, 파일);
  } catch (오류) {
    if (오류.code === 'EEXIST') {
      if (설정재사용 && 편설정재사용가능(주소설정읽기(파일))) return false;
      throw Error('이미 확정한 파일이 있습니다. 기존 파일을 보존했습니다.');
    }
    throw 오류;
  } finally {
    try {
      fs.rmSync(임시폴더, { recursive: true, force: true, maxRetries: 2, retryDelay: 50 });
    } catch (오류) {
      console.warn('임시 폴더 정리를 마치지 못했습니다.', 임시폴더, 오류.code);
    }
  }
  return true;
}

function 예정시각(값) {
  const 일자 = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u.exec(값);
  const 날짜 = new Date(일자?.[1] + 'T00:00:00Z');
  if (!일자 || !Number.isFinite(+날짜) || 날짜.toISOString().slice(0, 10) !== 일자[1]) {
    throw Error('예정 시각에는 실제 존재하는 ISO 날짜와 시간대를 써 주세요.');
  }
  return new Date(값);
}

// 아직 없는 새 파일도 상위 폴더의 실제 위치에서 비교한다.
function 파일자리(파일) {
  let 경로 = path.resolve(파일);
  const 본링크 = new Set();
  while (fs.lstatSync(경로, { throwIfNoEntry: false })?.isSymbolicLink()) {
    if (본링크.has(경로)) throw Error('주소 설정의 심볼릭 링크가 순환합니다.');
    본링크.add(경로);
    경로 = path.resolve(fs.realpathSync(path.dirname(경로)), fs.readlinkSync(경로));
  }
  const 부모 = path.dirname(경로);
  return fs.existsSync(부모) ? path.join(fs.realpathSync(부모), path.basename(경로)) : 경로;
}

function 같은파일(원본, 대상) {
  if (!path.relative(원본, 대상)) return true;
  const stat = 파일 => fs.statSync(파일, { bigint: true, throwIfNoEntry: false });
  const 입력 = stat(원본), 출력 = stat(대상);
  return 입력 && 출력 && 입력.dev === 출력.dev && 입력.ino === 출력.ino;
}

function 실행(argv) {
  const 문자열 = { type: 'string' };
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true,
    options: { 브랜드: 문자열, 채널: 문자열, 언어: 문자열, 시각: 문자열, 설정: 문자열 } });
  const [초안, 새파일] = positionals;
  if (초안 === '설정고정') {
    if (positionals.length !== 2 || path.extname(새파일).toLowerCase() !== '.json'
        || Object.keys(values).some(키 => 키 !== '설정')) throw Error('설정고정 <편별 JSON> [--설정 <원본 JSON>]');
    const 원본 = 파일자리(values.설정 ?? 기본파일);
    const 사본자리 = 파일자리(새파일);
    if (같은파일(원본, 사본자리) || (values.설정 !== undefined && 같은파일(파일자리(기본파일), 사본자리))) {
      throw Error('설정 정본과 다른 파일에 이 편의 주소를 고정해 주세요.');
    }
    const 설정 = 주소설정읽기(원본);
    const 새설정 = 새판저장(새파일, JSON.stringify(편별주소설정(설정), null, 2) + '\n', true);
    console.log(새설정 ? (설정 ? '이 편의 주소 설정을 저장했습니다.' : '사용할 수 있는 설정이 없어 이 편의 주소 목록을 비웠습니다.')
      : '이미 저장한 이 편의 주소 설정을 사용합니다.');
    return;
  }
  const 선택 = { 브랜드: values.브랜드, 채널: values.채널, 언어: values.언어 };
  if (positionals.length !== 2 || !주소선택(선택)) throw Error(사용법);
  const 형식 = path.extname(초안).toLowerCase();
  const 허용형식 = 선택.브랜드 === 'shift_blog' ? ['.md'] : ['.json', '.txt'];
  if (!허용형식.includes(형식) || path.extname(새파일).toLowerCase() !== 형식) throw Error('초안과 새 판에 해당 채널의 같은 파일 형식을 써 주세요.');
  const 옵션 = { 파일: values.설정, 게시시각미정: values.시각 === undefined, 알림: console.warn };
  if (values.시각 !== undefined) 옵션.지금 = 예정시각(values.시각);
  const 원본 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(초안));
  const 문서 = 원본.replace(/^\uFEFF/, '');
  const 결과 = 형식 === '.json' ? 제이슨판(문서, 선택, 옵션) : 텍스트판(문서, 형식, 선택, 옵션);
  새판저장(새파일, 원본.slice(0, 원본.length - 문서.length) + 결과);
  console.log(결과 === 문서 ? '원래 문구 그대로 새 판을 만들었습니다.' : '주소 설정을 반영해 새 판을 만들었습니다.');
}

module.exports = { 실행 };

if (require.main === module) {
  try { 실행(process.argv.slice(2)); }
  catch (오류) { console.error(오류.message); process.exitCode = 1; }
}

#!/usr/bin/env node
// 대기 | 자동준비 [--최대 2] | 준비 P-YYYY-XXXX [--보관폴더 경로] | 조립 편_YYYYMMDD [--가편집건너뜀]
// 준비와 조립은 --실행을 붙일 때만 저장한다. 앱 쓰기는 컷표 도구의 장면 동기화만 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import 의뢰 from './PULSE의뢰.js';
import 컷표도구 from './PULSE컷표.js';

const 읽기 = 파일 => JSON.parse(fs.readFileSync(파일, 'utf8'));
const 상태 = 파일 => fs.lstatSync(파일, { throwIfNoEntry: false });
const 글 = 값 => typeof 값 === 'string' ? 값.trim() : '';
function 차단() {
  throw Object.assign(new Error('손님 자료는 Git 저장소 밖의 독립된 폴더에만 둘 수 있습니다. 경로와 링크를 확인해 주세요.'), { exitCode: 2 });
}

// 없는 폴더도 있는 부모까지 거슬러 올라간다. 보관 폴더 위의 정상적인 드라이브 접점은 허용한다.
function 저장소밖(폴더) {
  for (let 위치 = path.resolve(폴더); ; 위치 = path.dirname(위치)) {
    if (상태(path.join(위치, '.git'))) 차단();
    if (path.dirname(위치) === 위치) break;
  }
}
function 독립폴더(폴더, 내부검사 = false) {
  const 위치 = path.resolve(폴더);
  저장소밖(위치);
  let 부모 = 위치;
  while (!상태(부모)) 부모 = path.dirname(부모);
  if (상태(위치)?.isSymbolicLink()) 차단();
  const 실제 = path.resolve(fs.realpathSync.native(부모), path.relative(부모, 위치));
  저장소밖(실제);
  if (내부검사 && 상태(실제)) {
    const 확인 = 방 => {
      for (const 항목 of fs.readdirSync(방, { withFileTypes: true })) {
        const 파일 = path.join(방, 항목.name);
        if (항목.name.toLowerCase() === '.git' || 항목.isSymbolicLink()) 차단();
        if (항목.isDirectory()) 확인(파일);
        else if (!항목.isFile() || 상태(파일).nlink !== 1) 차단();
      }
    };
    확인(실제);
  }
  return 실제;
}
function 저장(파일, 자료) {
  const 임시 = 파일 + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(임시, JSON.stringify(자료, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(임시, 파일);
  } finally { fs.rmSync(임시, { force: true }); }
}

export function 분류판정(의뢰서) {
  const 답 = 의뢰서.답 ?? 의뢰서.answers ?? 의뢰서;
  const 종류 = 글(답.kind || 답.종류 || 답.category || 답.분류).toLowerCase();
  const 이름 = [답.name, 답.제품, 의뢰서.제목, 답.format].map(글).join(' ');
  const 단서 = [종류, 이름, 답.useNote, 답.쓰는법, 답.facts, 답.근거, 답.oneThing, 답.남길말].join(' ');
  const 전자책 = 답.전자책 === true || /전자\s*(책|도서|출판물)|\be[- ]?book\b|epub\b|pdf\s*(책|도서|교재|북)|디지털\s*(책|도서)/i.test(단서)
    || 종류 === 'book' && /\bpdf\b/i.test(단서);
  let 분류 = 'product';
  if (전자책 || /^(book|책|도서)$/.test(종류) || /종이책|단행본|서적|(?:^|\s)(?:책|도서)(?=\s|$)|\bbook\b/i.test(이름)) 분류 = 'book';
  else if (/course|강의|강좌|온라인\s*수업|인강/i.test(종류 + ' ' + 이름)) 분류 = 'course';
  else if (/digital|디지털\s*(제품|상품|콘텐츠)|템플릿|다운로드용|\bpdf\b/i.test(종류 + ' ' + 이름)) 분류 = 'digital';
  else if (/^(store|place|offline)$|매장|오프라인|공간/.test(종류)) 분류 = 'store';
  else if (/^(app|web|saas)$|앱|웹\s*서비스/.test(종류)) 분류 = 'app';
  else if (!종류 || 종류 === 'other') {
    if (/매장|오프라인|카페|식당/.test(이름)) 분류 = 'store';
    else if (/앱|웹\s*서비스|\b(app|saas)\b/i.test(이름)) 분류 = 'app';
  }
  const 화면합성 = 전자책 || ['course', 'digital', 'app'].includes(분류);
  return { 분류, 전자책, 종이책소품금지: 전자책, 화면합성,
    원칙: 화면합성 ? (전자책 ? '종이책 소품을 쓰지 않는다. 태블릿' : '기기') + ' 화면을 단색으로 두고 실제 파일을 네 모서리에 맞춰 합성한다.' : '' };
}

function 초안들(서류, 분류) {
  const 답 = 서류.답;
  const 제품 = 글(답.name) || '제품', 타겟 = 글(답.audience) || '대상 확인 필요';
  const 전개 = ['첫 장면', '사용 전', '제품 소개', '사용 장면', '변화와 근거', '마무리'];
  const detail = 전개.map((line, i) => ({
    cut: 'C' + (i + 1), dur: [2, 2, 3, 3, 3, 2][i], line, 손님글: '',
    시작그림: '정지/C' + (i + 1) + '.png', ...(분류.화면합성 ? { 단색합성대상: '' } : {}),
  }));
  const 방향 = (콘셉트, 훅, 순서) => ({ 콘셉트, 타겟, 첫2초훅: 훅,
    컷: 순서.map((장면, i) => ({ cut: detail[i].cut, 장면 })) });
  return {
    '방향2안.json': { ...분류,
      A안: 방향(제품 + '을 쓰기 전후의 변화', '보는 사람이 겪는 불편을 바로 보여 준다.', 전개),
      B안: 방향(글(답.oneThing) || 제품 + '의 핵심 기능 시연', '사용 결과를 먼저 보여 준다.',
        ['결과 공개', '제품 소개', '사용 방법', '핵심 기능', '근거 확인', '마무리']) },
    '원고청취점검.json': { 화면없이: true, 점검: [
      '화면을 끄고 처음 듣는 사람에게 한 번만 들려줬나요?', '무엇을 광고하는지 바로 말할 수 있나요?',
      '보는 사람이 얻는 이득을 자기 말로 설명하나요?', '다시 생각해야 하는 표현을 고친 뒤 재청취했나요?',
      '다음에 할 일이 들리나요?', ...(분류.전자책 ? ['종이책 배송으로 오해하지 않고 전자책임을 알 수 있나요?'] : []),
    ].map(질문 => ({ 질문, 통과: false, 메모: '' })) },
    '컷표초안.json': { 틀: 2, 편: { 길이: 15, 분야: '광고' }, ...분류, detail,
      소리: { 원고: detail.map(({ cut }) => [cut, '']) } },
  };
}

async function 작업실(deps, 처리) {
  if (deps.ws) return 처리(deps.ws);
  const { connect } = await import('./작업실예약.js');
  const origin = process.env.SYNK_PULSE_COMPANY_ORIGIN;
  if (origin && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error('시험 서버 주소를 확인하세요.');
  const ws = await connect({ origin });
  try { return await 처리(ws); }
  finally {
    if (!process.env.SYNK_WORKSPACE_SESSION) await ws.post('/api/logout', {}, { signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
}
function 컷표명령(args, 폴더) {
  return execFileSync(process.execPath, [path.join(import.meta.dirname, 'PULSE컷표.js'), ...args], {
    encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SYNK_PULSE_ORDERS: 폴더 },
  }).trim();
}
function 진행중(row) {
  return row.단계 !== 'archived' && !['archived', 'retired'].includes(row.상태);
}
async function 대기목록(deps) {
  const 목록 = deps.목록 ? await deps.목록() : await 작업실(deps, 의뢰.목록);
  const 대상 = 목록.filter(row => 진행중(row) && typeof row.번호 === 'string' && 의뢰.번호꼴.test(row.번호));
  // 확인이 끝난 건부터, 같은 단계에서는 오래 기다린 순서로 본다.
  return 대상.sort((a, b) => Number(b.상태 === 'confirmed') - Number(a.상태 === 'confirmed')
    || String(a.받은때).localeCompare(String(b.받은때)) || a.번호.localeCompare(b.번호));
}
function 편있음(방) {
  return 상태(방) && fs.readdirSync(방, { withFileTypes: true }).some(x => x.isDirectory() && x.name.startsWith('편_'));
}
async function 대기(집, deps) {
  const 대상 = (await 대기목록(deps)).filter(row => !편있음(독립폴더(path.join(집, row.번호))));
  return { 대기: 대상.map(({ 번호, 상태, 받은때 }) => ({ 번호, 상태, 받은때 })) };
}

async function 자동준비(집, { 최대 = '2', 실행 = false }, deps) {
  if (!/^(?:[1-9]|10)$/.test(최대)) throw Error('--최대는 1부터 10까지의 정수로 지정하세요.');
  const targets = [], prepared = [], errors = [];
  let alreadyPreparedSkipped = 0;
  const 번호들 = new Set((await 대기목록(deps)).map(row => row.번호));
  for (const 번호 of 번호들) {
    try {
      const 방 = 독립폴더(path.join(집, 번호));
      const 폴더 = 독립폴더(path.join(방, '1차안_준비'));
      if (편있음(방) || 상태(path.join(폴더, '방향2안.json'))) {
        alreadyPreparedSkipped++;
        continue;
      }
      if (targets.length >= Number(최대)) continue;
      targets.push(번호);
      if (실행) {
        const { status } = await 준비(번호, 집, true, deps);
        prepared.push({ 번호, status });
      }
    } catch (e) {
      // 작업실 응답이나 로컬 경로가 예약 로그에 남지 않게 한다.
      errors.push({ 번호, error: e.exitCode === 2 ? 'unsafe_path' : 'prepare_failed' });
    }
  }
  return { ok: !errors.length, 실행, targets, alreadyPreparedSkipped, ...(실행 && { prepared }), errors };
}

async function 준비(번호, 집, 실행, deps) {
  if (!의뢰.번호꼴.test(번호)) throw Error('의뢰 번호는 P-YYYY-XXXX 형식입니다.');
  const 방 = 독립폴더(path.join(집, 번호), true);
  const 폴더 = path.join(방, '1차안_준비');
  if (!실행) return { 번호, 실행, 폴더, 계획: ['의뢰서와 손님 자료 받기', '방향 두 안, 청취 점검표, 여섯 장 컷표 초안 저장', '방향이 확정되면 편 만들기'] };
  독립폴더(path.join(집, '.잠금'), true);
  // 받기가 실제로 내려받는 프로젝트에서 방향과 자료 번호를 확인한다. 목록을 두 번 읽으면
  // 그 사이에 바뀐 의뢰의 상태로 다른 판의 초안을 만들 수 있다.
  const 요청 = await 작업실(deps, async ws => {
    let request;
    const 읽기전용 = {
      base: ws.base, headers: () => ws.headers(), fetch: (...args) => ws.fetch(...args),
      async get(url) {
        const 응답 = await ws.get(url);
        const project = 응답.project;
        if (project) {
          for (const 자료 of [...(project.studio?.assets || []), ...(project.intake?.files || [])]) {
            if (typeof 자료.id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(자료.id)) 차단();
          }
        }
        if (project?.studio?.request?.number === 번호) {
          request = project.studio.request;
          if (!진행중(의뢰.의뢰줄(project))) throw Error('보관하거나 지운 의뢰입니다.');
          if (request.answers?.package === 'photo') throw Error('사진 상품은 영상 1차안 대상이 아닙니다.');
          독립폴더(방, true);
        }
        return 응답;
      },
    };
    await 의뢰.받기(읽기전용, 번호, { 폴더: 집 });
    return request;
  });
  독립폴더(방, true);
  const 서류 = 읽기(path.join(방, '의뢰서.json'));
  if (!요청 || 서류.번호 !== 번호 || !서류.답 || 서류.핵심지문 !== 의뢰.핵심지문(요청.answers)) throw Error('받는 동안 의뢰가 바뀌었습니다. 다시 확인해 주세요.');
  const 분류 = 분류판정(서류);
  const 초안 = 초안들(서류, 분류);
  const 보존 = [];
  fs.mkdirSync(폴더, { recursive: true });
  for (const [이름, 내용] of Object.entries(초안)) {
    const 파일 = path.join(폴더, 이름);
    if (상태(파일)) 보존.push(이름); // 편을 다시 만들 때 사람이 다듬은 초안을 덮지 않는다.
    else 저장(파일, 내용);
  }
  const 확정 = 요청.status === 'confirmed' && (요청.directionProposal
    ? ['chosen', 'settled'].includes(요청.directionProposal.status) : !!(요청.rounds?.length || 요청.modelProposal));
  const 결과 = { 번호, 실행, 폴더, ...분류, 파일: Object.keys(초안), 보존 };
  if (!확정) return { ...결과, status: 'waiting_direction_choice' };
  const 편 = await (deps.컷표명령 ?? 컷표명령)(['만들기', 번호, '--실행'], 집);
  return { ...결과, status: 'ready', 편 };
}

function 편안(편, 이름) {
  const 위치 = path.resolve(편, 이름);
  const 상대 = path.relative(편, 위치);
  if (!상대 || 상대 === '..' || 상대.startsWith('..' + path.sep) || path.isAbsolute(상대)) 차단();
  return 위치;
}
function 그림검사(편, 이름, 첫) {
  const 후보 = 첫.시작그림 ?? 첫.이미지 ?? 첫.image;
  let 그림 = Array.isArray(후보) ? 후보.map(글).find(Boolean) : 글(후보);
  if (!그림) {
    const 정지 = path.join(편, '정지');
    const 일치 = 상태(정지) ? fs.readdirSync(정지).filter(x => path.parse(x).name === 이름 && /\.(png|jpe?g)$/i.test(x)) : [];
    if (일치.length !== 1) throw Error('정지 그림 한 장을 지정해 주세요.');
    그림 = '정지/' + 일치[0];
  }
  const 파일 = 편안(편, 그림), 정보 = 상태(파일);
  if (!정보?.isFile()) throw Error('그림 파일이 없습니다.');
  if (정보.size <= 0 || 정보.size > 100 * 1024 * 1024) throw Error('그림이 비었거나 100MB를 넘습니다.');
  const 앞 = Buffer.alloc(8), fd = fs.openSync(파일, 'r');
  try { fs.readSync(fd, 앞); } finally { fs.closeSync(fd); }
  const png = 정보.size > 8 && 앞.equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const jpeg = 정보.size > 3 && 앞.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
  if (!(png && /\.png$/i.test(파일) || jpeg && /\.jpe?g$/i.test(파일))) throw Error('그림 내용과 PNG 또는 JPEG 확장자를 확인해 주세요.');
  return path.relative(편, 파일).split(path.sep).join('/');
}

function 소리찾기(편, 표) {
  const 직접 = 글(표.소리?.파일 || 표.소리?.오디오 || 표.오디오 || 표.audio);
  const 후보 = [];
  if (직접) 후보.push(직접);
  else for (const 폴더 of ['', '가편집', '소리', 'audio']) {
    const 방 = path.join(편, 폴더);
    if (상태(방)?.isDirectory()) for (const 이름 of fs.readdirSync(방)) {
      if (/\.(wav|mp3|m4a|aac|flac)$/i.test(이름)) 후보.push(path.join(폴더, 이름));
    }
  }
  if (후보.length > 1) throw Error('소리가 여러 개입니다. 소리.파일에 가편집용 파일 하나를 지정해 주세요.');
  if (!후보.length) return null;
  const 파일 = 편안(편, 후보[0]), 정보 = 상태(파일);
  if (!정보?.isFile() || !정보.size || !/\.(wav|mp3|m4a|aac|flac)$/i.test(파일)) throw Error('소리 파일의 위치, 크기와 확장자를 확인해 주세요.');
  return path.relative(편, 파일);
}

function 가편집계획(컷, 오디오, 비율) {
  const [너비, 높이] = ({ '16:9': [960, 540], '1:1': [720, 720], '4:5': [576, 720] })[비율] || [540, 960];
  const 합 = Math.round(컷.reduce((누적, x) => 누적 + x.dur, 0) * 1000) / 1000;
  if (합 < 14 || 합 > 16) throw Error('여섯 컷의 길이 합계는 14초에서 16초 사이여야 합니다.');
  const 입력 = [], 필터 = [];
  let 누적 = 0, 앞 = 0;
  for (const [i, 장면] of 컷.entries()) {
    누적 += 장면.dur;
    const 끝 = Math.round(누적 * 24);
    입력.push('-loop', '1', '-framerate', '24', '-i', './' + 장면.그림);
    필터.push('[' + i + ':v]trim=end_frame=' + (끝 - 앞) + ',setpts=PTS-STARTPTS,scale=' + 너비 + ':' + 높이
      + ':force_original_aspect_ratio=decrease,pad=' + 너비 + ':' + 높이 + ':(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v' + i + ']');
    앞 = 끝;
  }
  필터.push(컷.map((_, i) => '[v' + i + ']').join('') + 'concat=n=6:v=1:a=0[v]');
  필터.push('[6:a]apad,atrim=duration=' + (앞 / 24) + ',asetpts=PTS-STARTPTS[a]');
  const filter_complex = 필터.join(';');
  const args = 오디오 ? ['-nostdin', '-v', 'error', '-filter_complex_threads', '1', ...입력, '-i', './' + 오디오,
    '-filter_complex', filter_complex, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac',
    '-movflags', '+faststart', '-n', '가편집_15s.mp4'] : null;
  return { 컷, 총초: 합, 오디오, filter_complex, args };
}

async function 조립(경로, 옵션, deps) {
  if (상태(path.dirname(path.resolve(경로)))?.isSymbolicLink()) 차단();
  const 편 = 독립폴더(경로);
  const 방 = path.dirname(편), 집 = path.dirname(방);
  if (!의뢰.번호꼴.test(path.basename(방)) || !/^편_\d{8}$/.test(path.basename(편))) throw Error('의뢰 번호 아래 편_YYYYMMDD 폴더를 지정하세요.');
  독립폴더(방, true);
  독립폴더(path.join(집, '.잠금'), true);
  const 파일 = path.join(편, '컷표.json'), 표 = 읽기(파일);
  const 이전 = JSON.stringify(표);
  if (표.의뢰?.번호 !== path.basename(방)) throw Error('편 폴더와 컷표의 의뢰 번호가 다릅니다.');
  const { 컷들, 탈 } = 컷표도구.옮김표(표);
  const 오류 = 탈.map(x => x.컷 + ' ' + x.글), 경고 = [], 컷 = [], 복사 = [];
  const 원본 = path.join(방, '의뢰서.json');
  const 화면합성 = 분류판정(표.의뢰).화면합성 || (상태(원본) && 분류판정(읽기(원본)).화면합성);
  if (컷들.length !== 6) 오류.push('여섯 장이 필요합니다. 현재 ' + 컷들.length + '장입니다.');
  for (const { 이름, 값, 토막들 } of 컷들) {
    const 첫 = 토막들[0];
    try {
      const 그림 = 그림검사(편, 이름, 첫);
      for (const 토막 of 토막들.slice(1)) {
        if (!토막.시작그림) continue;
        const 뒤 = 그림검사(편, 이름, 토막);
        if (뒤 !== 그림 && !뒤.startsWith('받음/')) throw Error('한 컷에 다른 시작 그림이 섞였습니다.');
      }
      if (!그림.startsWith('정지/')) {
        const 대상 = '정지/' + path.basename(그림);
        if (상태(path.join(편, 대상)) || 복사.some(x => x.대상 === 대상)) throw Error('정지 폴더에 같은 이름의 그림이 있습니다.');
        복사.push({ 그림, 대상 });
        첫.시작그림 = 대상;
      } else if (!첫.시작그림) 첫.시작그림 = 그림;
      컷.push({ cut: 이름, dur: 값.duration, 그림 });
    } catch (e) {
      if (e.exitCode) throw e;
      오류.push(이름 + ' ' + e.message);
    }
  }
  if ((화면합성 || 표.화면합성 || 표.전자책 || 표.분류 === 'digital') &&
      ![표, ...컷들.flatMap(x => x.토막들)].some(x => 글(x?.단색합성대상 || x?.합성대상 || x?.합성?.대상))) {
    경고.push('단색 합성 대상이 없습니다. 실제 표지나 화면을 합성할 컷에 단색합성대상을 지정해 주세요.');
  }
  const 오디오 = 소리찾기(편, 표);
  if (!오디오) 경고.push('가편집용 소리가 없어 동영상 조립을 건너뜁니다.');
  if (오류.length) return { ok: false, 오류, 경고 };
  const 계획 = 가편집계획(컷, 오디오, 표.편?.비율);
  const 실행 = !!옵션.실행;
  const 명령 = ['올리기', 편, '--그림', ...(실행 ? ['--실행'] : [])];
  const 결과 = { 실행, 경고, 계획, 복사, 명령, 가편집: false };
  if (실행) {
    저장(path.join(편, '가편집_계획.json'), 계획);
    if (!옵션.가편집건너뜀 && 계획.args) {
      const 임시 = path.join(편, randomUUID() + '.mp4');
      try {
        execFileSync('ffmpeg', [...계획.args.slice(0, -1), 임시], { cwd: 편, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        fs.renameSync(임시, path.join(편, '가편집_15s.mp4'));
        결과.가편집 = true;
      } finally { fs.rmSync(임시, { force: true }); }
    }
    if (JSON.stringify(읽기(파일)) !== 이전) throw Error('조립 중 컷표가 바뀌어 올리기를 멈춥니다.');
    // 앱 도구가 읽는 정지/와 시작그림을 보충한다. 원래 그림은 그대로 둔다.
    for (const { 그림, 대상 } of 복사) {
      fs.mkdirSync(path.join(편, '정지'), { recursive: true });
      fs.copyFileSync(path.join(편, 그림), path.join(편, 대상), fs.constants.COPYFILE_EXCL);
    }
    if (JSON.stringify(표) !== 이전) 저장(파일, 표);
  }
  if (!실행 && JSON.stringify(표) !== 이전) 경고.push('실행할 때 시작그림을 채운 뒤 앱에서 검사합니다.');
  else 결과.앱 = await (deps.컷표명령 ?? 컷표명령)(명령, 집);
  return 결과;
}

export async function main(argv, deps = {}) {
  const [명령, ...args] = argv;
  if (!['대기', '자동준비', '준비', '조립'].includes(명령)) throw Error('대기, 자동준비, 준비 <번호>, 조립 <편폴더> 중 하나를 지정해 주세요.');
  const 표시 = { type: 'boolean' };
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    json: 표시, ...(명령 === '대기' ? {} : { 미리보기: 표시, 실행: 표시 }),
    ...(명령 === '자동준비' ? { 최대: { type: 'string' } } : {}),
    ...(명령 === '조립' ? { 가편집건너뜀: 표시 } : { 보관폴더: { type: 'string' } }),
  } });
  if (values.실행 && values.미리보기 || positionals.length !== Number(명령 === '준비' || 명령 === '조립')) throw Error('대상과 미리보기 또는 실행 옵션을 확인하세요.');
  if (명령 === '조립') return 조립(positionals[0], values, deps);
  const 집 = 독립폴더(values.보관폴더 ?? process.env.SYNK_PULSE_ORDERS ?? 의뢰.보관);
  if (명령 === '자동준비') return 자동준비(집, values, deps);
  return 명령 === '대기' ? 대기(집, deps) : 준비(positionals[0], 집, !!values.실행, deps);
}
if (import.meta.main) {
  const json = process.argv.includes('--json');
  try {
    const 결과 = await main(process.argv.slice(2));
    if (결과.ok === false) process.exitCode = 1;
    if (!json && 결과.대기) console.table(결과.대기);
    else fs.writeSync(1, JSON.stringify(결과, null, json ? 0 : 2) + '\n');
  } catch (e) {
    process.exitCode = e.exitCode ?? 1;
    if (json) fs.writeSync(1, JSON.stringify({ ok: false, 오류: e.message }) + '\n');
    else console.error(e.message);
  }
}

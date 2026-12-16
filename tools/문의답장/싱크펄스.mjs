// 판매자용 초안 도구. 플랫폼 계정, 원문, 고객 식별자, 승인함과 발송 경로를 받지 않는다.
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const 상품 = JSON.parse(readFileSync(new URL('../../docs/마케팅/크몽_상품글_20261029/ad_video.json', import.meta.url), 'utf8'));
const 종류 = ['크몽', '홈페이지', '숨고', '숨고요청'];
const 구성 = new Map([['15초', 'STANDARD'], ['30초', 'DELUXE'], ['60초', 'PREMIUM'], ['시리즈', 'PREMIUM'], ['미정', null], ['맞춤', null]]);
const 주제 = ['브랜딩', '화장품', '매장', '식품', '교육', '제품', '앱', '행사', '기업', '공익', '아이돌', '애니메이션', '프러포즈', '서비스'];
const 매체 = ['유튜브', 'SNS', '릴스', '쇼츠', '상세페이지', '자사몰', '옥외', '방송'];
const 질문 = ['가격', '기간', '수정', '과정', '준비물', '모델', '포트폴리오', '로고', '시작', '후속'];
const 유의 = ['예산제시', '일정제시', '급행', '자료있음', '직접촬영', '할인', '계약', '전속', '외부연락', '권리', '민원', '환불', '결제', '범위밖'];
const 선택지 = [...주제, ...매체, ...질문, ...유의];
const 사용법 = ['싱크펄스 영상 문의 초안', 'node tools/문의답장/싱크펄스.mjs <경로> <구성> <조건…>',
  종류.join(' | '), [...구성.keys()].join(' | '), 주제, 매체, 질문, 유의,
  '중복 확인은 --조회 <SHA256>, 검토 후 한 번만 --기록 <SHA256>'].join('\n');

// 읽음 표시와 무관하게 이미 검토한 요청, 같은 대화의 새 발화를 구별한다.
// 파일 이름은 브라우저 단계에서 만든 지문, 내용은 없다. 저장 실패는 미검토로 치지 않는다.
export function 검토표시(동작, 키, 폴더 = join(homedir(), '.synk', 'pulse-inbox-v1')) {
  if (!['--조회', '--기록'].includes(동작) || typeof 키 !== 'string' || !/^[a-f0-9]{64}$/.test(키)) throw Error('지문 형식 확인 필요');
  const 파일 = join(폴더, 키);
  if (동작 === '--조회') {
    const 상태 = statSync(파일, { throwIfNoEntry: false });
    if (!상태) return '새 문의';
    if (!상태.isFile() || 상태.size !== 0) throw Error('검토 기록 확인 필요');
    return '검토함';
  }
  mkdirSync(폴더, { recursive: true, mode: 0o700 });
  try {
    writeFileSync(파일, '', { flag: 'wx', mode: 0o600 });
    return '이번에 기록';
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    return 검토표시('--조회', 키, 폴더);
  }
}

export function 분류([경로, 규격, ...조건]) {
  if (!종류.includes(경로) || !구성.has(규격) || !조건.length || 조건.some(c => !선택지.includes(c))) {
    throw Error('문의 원문 대신 정해진 조건만 선택하세요. --help로 목록을 볼 수 있습니다.');
  }
  const 있음 = (...후보) => 후보.some(c => 조건.includes(c));
  const 요청 = 경로 === '숨고요청';
  const 검토 = 있음('외부연락', '권리', '민원', '환불', '결제', '범위밖');
  const 보류 = 요청 || 검토;
  const 별도 = 있음('직접촬영', '옥외', '방송', '전속', '애니메이션', '프러포즈');
  const 확인 = [];
  if (요청) 확인.push('무료로 보이는 목록만 확인합니다. 캐시가 드는 견적은 제안하지 않습니다.');
  if (검토) 확인.push('거래 조건이나 담당 범위를 직접 확인하기 전에는 답장을 만들지 않습니다.');
  if (!요청 && 경로 !== '크몽' && 있음('가격', '기간', '수정')) 확인.push('해당 채널에서 공개한 시작가와 실제 제작 범위를 확인하세요. 크몽의 납기와 수정 조건을 적용하지 않습니다.');
  if (별도) 확인.push('표준 광고 범위와 다른 조건입니다. 촬영 방식과 사용 범위를 먼저 협의하세요.');
  if (있음('급행', '일정제시')) 확인.push('희망일과 실제 작업 가능일을 대조하세요. 급행과 납기를 약속하지 마세요.');
  if (있음('예산제시', '계약', '할인')) 확인.push('계약 조건과 금액은 별도로 확인하세요.');
  const 추천 = 있음('아이돌', '화장품') ? 'RIVET 데뷔 필름' : 있음('애니메이션') ? '다리가 기억하는 것'
    : 있음('공익') || 규격 === '15초' ? '잠깐' : 'NOCTIN 데뷔 필름';
  const p = 상품.packages.find(item => item.tier === 구성.get(규격));
  const 표준 = 경로 === '크몽' && p && !별도 && !보류 && !있음('할인') ? {
    구성: 규격 === '시리즈' ? '같은 모델로 30초 광고 세 편' : 규격 === '30초' ? '30초 본편과 15초, 6초 편집본' : p.title,
    가격: p.price, 기간: p.deliveryDays, 수정: p.revisionCount
  } : null;
  const [단계, 다음] = 요청 ? ['목록 확인', '추가 조치 없음']
    : 검토 ? ['직접 검토', '거래 조건과 담당 범위를 확인하세요.']
    : 별도 ? ['의뢰 범위', '제작 방식과 사용 범위를 확인하세요.']
    : 있음('계약', '시작') ? ['계약 준비', '합의한 제작 범위와 금액, 납품일을 대조하세요.']
    : 있음('가격', '기간', '수정', '예산제시', '일정제시', '할인') ? ['견적 협의', '이미 받은 조건을 빼고 견적에 필요한 정보만 확인하세요.']
    : ['의뢰 범위', '사용할 매체와 원하는 분량을 확인하세요.'];
  return {
    경로, 규격, 조건: [...new Set(조건)], 표준, 추천: 요청 ? null : 추천, 확인, 단계, 다음,
    순서: 요청 ? '목록 확인' : 보류 ? '직접 검토' : 별도 ? '범위 확인' : 있음('계약', '예산제시', '시작', '일정제시', '급행') ? '우선 확인' : '답장 대기',
    보류
  };
}

// 가격·기한·수정은 모델이 계산하지 않고 현재 판매 상품에서 가져온다.
function 안내문({ 표준, 조건 }) {
  if (!표준 || !조건.some(c => ['가격', '기간', '수정'].includes(c))) return '';
  const { 구성, 가격, 기간, 수정 } = 표준;
  if (![가격, 기간, 수정].every(n => Number.isSafeInteger(n) && n > 0)) throw Error('상품 조건 확인 필요');
  return [구성 + ' 기준으로 안내드릴게요.',
    조건.includes('가격') && '기본 제작비는 ' + 가격.toLocaleString('ko-KR') + '원입니다.',
    조건.includes('기간') && '기본 제작 기간은 결제와 필수 자료가 모두 준비된 날부터 주말과 공휴일을 포함해 ' + 기간 + '일입니다.',
    조건.includes('수정') && '영상 제작 후 수정은 ' + 수정 + '회 포함됩니다.'].filter(Boolean).join(' ');
}

const 형식 = { type: 'object', properties: { 시작: { type: 'string' }, 마무리: { type: 'string' } }, required: ['시작', '마무리'] };
const 금지 = /[\d@<>]|https?|www\.|[a-z]+\.[a-z]{2,}|연락처|메일|카톡|카카오|오픈채팅|계좌|전화|캐시|구독|직거래|환불|무료|원부터|만\s*원|주일|영업일|무제한|확정|보장|약속|방문하|가능합니다|[\u200b-\u200f\u202a-\u202e\ufeff]/iu;

export async function 준비(인자, 호출 = opts => require('../lib/제미나이구독호출.js').부르기(opts)) {
  const 건 = 분류(인자);
  if (건.보류) return { ...건, 초안: null };
  const 중간 = 안내문(건);
  const 지시 = [
    '싱크펄스의 한국어 상담 담당자로서 플랫폼 안에서 검토할 짧은 답장 한 통을 쓴다. JSON으로만 답한다.',
    '조건은 ' + [건.경로, 건.규격, ...건.조건].join(', ') + '. 현재 단계는 ' + 건.단계 + '. ' + 건.다음 + ' 계약이 성립됐다고 단정하지 않는다.',
    '시작은 고객의 질문에 바로 답하거나 실제로 보일 장면을 제안한다. 쉬운 한국어로 두 문장 이내, 합계 90자 이내. 후속 문의는 인사를 생략한다.',
    '막연한 홍보 문구와 업계 용어는 피한다. 처음 문의한 분도 이해하도록 쓰고, 아래 제작 정보는 질문에 필요한 것만 쓴다.',
    '고객이 말하지 않은 상품, 업종, 사용 장면, 영상 비율을 전제하지 않는다. 업종을 모르는 브랜딩 문의라면 어떤 브랜드인지와 희망 분량부터 묻는다.',
    '마무리는 아직 모르는 핵심 정보만 최대 두 가지, 60자 이내로 묻는다. 자료있음은 다시 자료를 요청하지 않고 일정제시는 희망일을 다시 묻지 않는다.',
    'AI 영상 제작이며 모든 컷을 이미지로 먼저 확인받는다. 제품과 로고는 원본 자료를 쓴다. 실존 인물 모사는 받지 않는다.',
    '직접촬영은 제공 자료로 AI 제작을 원하는지 먼저 확인한다. 옥외와 방송은 별도 협의한다. 급행은 받지 않는다.',
    '가격이나 기간이 미정이면 길이와 구성부터 확인한다. 숫자, 금액, 기간, 횟수, 할인, 확답, 보장, 외부 연락처, 링크, 서식, 괄호나 빈칸은 쓰지 않는다.',
    중간 ? '시작과 마무리 사이에 이미 다음 안내가 들어간다. 반복하거나 변경하지 않는다. ' + 중간 : '별도의 금액이나 납기를 제시하지 않는다.',
    건.조건.includes('포트폴리오') ? '참고작은 ' + 건.추천 + ' 하나만 언급한다. 첨부나 공개 여부는 단정하지 않는다.' : '작품명은 넣지 않는다.'
  ].join('\n');
  try {
    const 원 = await 호출({ model: 'gemini-4-neon', thinking: 'high', 역할: '기본', timeoutMs: 180000, schema: 형식, prompt: 지시 });
    const 답 = typeof 원?.text === 'string' ? JSON.parse(원.text) : 원;
    const 칸 = [답?.시작, 답?.마무리];
    if (칸.some(v => typeof v !== 'string' || !/[가-힣]/.test(v) || v.length > 210 || 금지.test(v.normalize('NFKC')))) {
      return { ...건, 초안: null, 순서: '초안 재검토', 확인: [...건.확인, '문장 형식이나 금지 표현을 확인하세요.'] };
    }
    return { ...건, 초안: [칸[0].trim(), 중간, 칸[1].trim()].filter(Boolean).join('\n\n') };
  } catch {
    return { ...건, 초안: null, 순서: '초안 재검토', 확인: [...건.확인, '네온의 답을 받지 못했습니다.'] };
  }
}

if (import.meta.main) {
  if (process.argv[2] === '--help') console.log(사용법);
  else if (['--조회', '--기록'].includes(process.argv[2])) {
    try {
      if (process.argv.length !== 4) throw Error();
      console.log(검토표시(process.argv[2], process.argv[3]));
    } catch { console.error('검토 기록을 확인하지 못했습니다.'); process.exitCode = 2; }
  }
  else {
    try {
      const 건 = await 준비(process.argv.slice(2));
      console.log(JSON.stringify(건, null, 2));
      if (!건.보류 && !건.초안) process.exitCode = 1;
    } catch (e) { console.error(e.message); process.exitCode = 2; }
  }
}

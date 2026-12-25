// 검수의 셈과 판정. 파일이나 프로그램은 건드리지 않는다(tools/검수.mjs가 쓴다).
import path from 'node:path';

const 슬래시 = (p) => String(p || '').replace(/\\/g, '/').normalize('NFC');
const 토막 = (낱말) => new RegExp(`(?:^|[\\/._-])(?:${낱말})s?(?=[\\/._-]|$)`, 'i');

// 되돌릴 수 없는 일: 잘못되면 고쳐도 이미 나간 돈, 글, 자료가 돌아오지 않는다.
const 되돌릴수없는것 = [
  [토막('auth|oauth|login|session|password|credential|permission|rls|entitlement'), '인증과 권한'],
  [토막('payment|billing|checkout|invoice|refund|ledger|order|tax'), '돈'],
  [/결제|입금|환불|주문|견적|청구|정산|판매|돈장부/, '돈'],
  [토막('migration|migrate|backup|restore|purge|retention'), '자료를 지우거나 옮기는 일'],
  [/이관|백업|복원|자동정리|보존점검/, '자료를 지우거나 옮기는 일'],
  [토막('mail|mailer|smtp|webhook|telegram|sms|push|dm|publish'), '밖으로 보내는 일'],
  [/메일|발행|게시|댓글|답장|발송|텔레그램/, '밖으로 보내는 일'],
  [토막('privacy|encrypt|crypto|secret|supabase'), '개인정보와 비밀'],
  [/개인정보|비밀|암호/, '개인정보와 비밀'],
  [/^tools\/(?:공개|배포판점검|deploy-security-check|문지기|바로올리기|내커밋올리기|되돌리기)\.c?js$|^tools\/lib\/git-(?:publish|commit)-core\.cjs$/, '내보내는 관문'],
];
const 글이나시험 = /(?:^|\/)tests?\/|\.(?:test|spec)\.[cm]?[jt]sx?$|_test\.py$|\.(?:md|txt|csv|jsonl)$|^docs\/_ops\/|^docs\/.*\.json$/i; // docs의 json은 게시 기록과 원고 자료다
const 안쪽 = /^(?:tools|\.github|\.claude)\//;
const 화면꼴 = /\.(?:html|css|jsx|tsx|svelte|vue)$|(?:^|\/)(?:renderer|ui|screens?|components?|views?)\//i;
const 대외글 = /(?:^|\/)[^/]*(?:제안서|지원서|신청서|소개서|사업계획서|소개글|판매글|상세페이지|보도자료)[^/]*\.(?:md|txt|html?)$/;
const 만든것 = /(?:^|\/)(?:dist|build|vendor|bundle)\/|\.min\.|(?:package-lock|pnpm-lock)|\.(?:png|jpe?g|webp|gif|mp[34]|wav|m4a|woff2?|ttf|pdf|zip|ico|glb)$/i;

export const 큰안쪽줄 = 300;   // 안쪽 도구라도 이만큼 새로 지으면 한 눈이 본다
export const 다시볼줄 = 60;    // 고친 양이 이보다 크면 고친 곳만 한 번 더 본다
export const 작은줄 = 60;      // 이만큼 작은 고침은 스스로 낸 시험(앞 판 빨강, 새 판 초록)으로 닫는다(옛 첫 회차 83묶음에서 손님이 겪을 흠은 3건)
export const 두눈줄 = 150;     // 손님이 쓰는 화면과 서비스는 이보다 크면 두 눈이 본다(150줄 넘는 서비스 코드에서 손님 흠이 묶음마다 0.63건)
export const 나눌줄 = 400;     // 이보다 크면 나눠 보는 편이 낫다(첫 회차가 깨끗하게 끝난 비율: 50줄 아래 79%, 400줄 넘으면 15%)
export const 최대회차 = 2, 되돌릴수없는최대 = 3; // 모델을 부르는 회차

const 코드만 = (파일들) => 파일들.map((f) => ({ ...f, 경로: 슬래시(f.경로) })).filter((f) => !만든것.test(f.경로) && !글이나시험.test(f.경로));
/** 뜻이 바뀐 줄. 글, 시험, 만들어진 파일은 세지 않는다. */
export const 제품줄 = (파일들) => 코드만(파일들).reduce((a, f) => a + (f.더함 || 0) + (f.뺌 || 0), 0);

/** 코드 검수가 아니라 제 관문을 거치는 것. 새 검수를 만들지 않고 지금 명령만 알려 준다. */
export function 다른관문(파일들) {
  const 있나 = (식) => 파일들.some((f) => 식.test(슬래시(f.경로)));
  return [
    있나(/(?:^|\/)(?:컷표\.json|영상지시문|이미지지시문|꾸러미)(?:\/|$)/) && '영상 편이 들어 있다. 굽기 전과 마감 관문을 그대로 거친다: node tools/영상기준.js "<편 폴더>"',
    있나(/(?:^|[\/_-])(?:mn|kk|ru|uz|vi|th|id|pt-BR|my)(?:[._/-]|$).*\.(?:txt|json|html|md)$/i) && '외국어 글이 들어 있다. 세 겹 역번역을 그대로 거친다: node tools/몽골어출구.js(몽골어), docs/AI_운영원칙.md#review-rules',
  ].filter(Boolean);
}

/** 바뀐 것의 성질 → 얼마나 깊게 볼까. 파일들: [{ 경로, 더함, 뺌 }] */
export function 갈래정하기(파일들) {
  const 코드 = 코드만(파일들);
  const 글 = 파일들.find((f) => 대외글.test(슬래시(f.경로)));
  if (글 && 코드.every((f) => 대외글.test(f.경로))) return { 갈래: '대외글', 까닭: 글.경로, 화면: 코드.length > 0 };
  const 화면 = 코드.some((f) => 화면꼴.test(f.경로));
  for (const [식, 무엇] of 되돌릴수없는것) {
    const 걸린 = 코드.find((f) => 식.test(f.경로) && !화면꼴.test(f.경로)); // 화면은 보여 주기만 한다
    if (걸린) return { 갈래: '되돌릴수없음', 까닭: `${걸린.경로} (${무엇})`, 화면 };
  }
  const 쓰는것 = 코드.find((f) => !안쪽.test(f.경로));
  if (쓰는것) return { 갈래: '쓰는것', 까닭: 쓰는것.경로, 화면 };
  const 줄 = 코드.reduce((a, f) => a + (f.더함 || 0), 0);
  if (줄 >= 큰안쪽줄) return { 갈래: '큰안쪽', 까닭: `안쪽 도구를 ${줄}줄 새로 썼다`, 화면 };
  const 설계 = !코드.length && 파일들.find((f) => /(?:^|\/)[^/]*(?:설계|기획)[^/]*\.md$/.test(슬래시(f.경로)));
  if (설계) return { 갈래: '설계글', 까닭: 설계.경로, 화면: false };
  return { 갈래: '안쪽', 까닭: 코드.length ? '안쪽 도구의 작은 고침' : '글과 시험뿐', 화면, 글만: !코드.length && 파일들.some((f) => /^docs\/(?!_ops\/).*\.md$/.test(슬래시(f.경로))) };
}

export const 빨강 = (s) => s === '어긋남' || s === '죽음';

/**
 * 새 판과 바탕 판에서 돌린 상태들 → 이 지적이 무엇인가.
 * 새 판에서 한 번이라도 약속한 까닭으로 빨가면 흠이다. 동시에 돌 때만 깨지는 흠은 본래 돌릴 때마다 다르다.
 */
export function 판정하기({ 새, 바탕 = [], 전부터 = false, 자리탓 = false }) {
  const 빨 = 새.filter(빨강).length, 옛빨 = 바탕.filter(빨강).length, 옛초록 = 바탕.length > 0 && 바탕.every((s) => s === '초록');
  if (새.length && 새.every((s) => s === '안끝남')) return 옛초록 ? '이번에깨짐' : '확인안됨';
  if (!빨) return 새.includes('초록') ? '헛지적' : '확인안됨';
  if (자리탓) return '확인안됨'; // 사본에 없는 파일을 찾다가 두 판이 함께 깨졌다
  if (옛초록) return '이번에깨짐';
  if (옛빨 && (전부터 || 빨 < 새.length)) return '전부터있던흠';
  return 옛빨 ? '약속못지킴' : '새기능의흠';
}

const 이번것 = new Set(['이번에깨짐', '새기능의흠', '약속못지킴', '읽어서찾음']);
/** 고쳐야 닫히는가: 이번 변경의 흠이고, 석 달 안에 겪을 만하거나 되돌릴 수 없는 것. */
export const 막는가 = (f) => 이번것.has(f.판정) && (Boolean(f.되돌릴수없음) || f.얼마나 !== '드묾');
export const 진짜인가 = (f) => 이번것.has(f.판정) || f.판정 === '전부터있던흠';
/** 얼마나 겪을지 다른 눈이 한 번 더 매길 것. 되던 일이 깨진 것, 되돌릴 수 없는 것, 글끼리의 어긋남은 찾은 눈의 말을 그대로 둔다. */
export const 다시매길까 = (f) => 막는가(f) && !f.되돌릴수없음 && ['새기능의흠', '약속못지킴'].includes(f.판정);

/** 지적의 「곳」이 짚은 파일들. 앞을 줄여 적거나 역슬래시, 절대 경로로 적어도 알아보고, 이름이 겹치는 옆 파일(Code.js와 Code.json)은 가린다. */
export function 짚은파일(곳, 파일들) {
  const 글 = 슬래시(곳), 찾음 = [], 경로글자 = /[^\s"'`()[\]{}<>,;:|]/;
  for (const p of 파일들) {
    const 토막들 = 슬래시(p).split('/');
    for (let i = 0; i < 토막들.length; i++) {
      const 꼬리 = 토막들.slice(i).join('/'), 온전 = i === 0;
      for (let s = 글.indexOf(꼬리); s >= 0; s = 글.indexOf(꼬리, s + 1)) {
        const 끝 = s + 꼬리.length, 앞 = 글.slice(0, s);
        if (/^(?:[\w/-]|\.\w)/.test(글.slice(끝))) continue; // 이름이 더 이어지는 다른 파일
        if (앞 && 경로글자.test(앞.at(-1)) && !/(?:^|[\s"'`(])\.\/$/.test(앞) && !(온전 && 앞.endsWith('/'))) continue; // 앞이 더 붙은 다른 경로. 온전한 경로면 절대 경로의 끝이다
        찾음.push({ p, 끝, 길이: 꼬리.length, 온전 });
      }
    }
  }
  const 낫다 = (a, b) => a.끝 === b.끝 && (a.길이 > b.길이 || (a.길이 === b.길이 && a.온전 && !b.온전));
  return [...new Set(찾음.filter((x) => !찾음.some((y) => 낫다(y, x))).map((x) => x.p))];
}

const 시험이름 = (p) => path.posix.basename(슬래시(p)).replace(/^[\s"'`「『(]+|[\s"'`」』)]+$/g, '').replace(/\.test\.\w+$/, '').toLowerCase();
/** 검수자가 쓴 결과 → 지적 목록. 꼴이 조금 어긋나도 시험 파일이 있으면 살린다. 끝남은 검수자가 결과를 끝까지 적었는가다. */
export function 결과읽기(글, 시험파일들, 접두) {
  let 답 = null;
  try { 답 = JSON.parse(String(글 || '').replace(/^\uFEFF/, '')); } catch { /* 시험 파일만으로 살린다 */ }
  const 끝남 = Array.isArray(답?.findings);
  const 남은 = new Set(시험파일들);
  const 지적 = (끝남 ? 답.findings : []).map((f) => {
    const 시험 = 시험파일들.find((p) => 시험이름(p) === 시험이름(f?.repro)) || null;
    남은.delete(시험);
    return { 제목: String(f?.title || '이름 없는 지적'), 곳: String(f?.where || ''), 장면: String(f?.scene || ''), 결과: String(f?.result || ''),
      얼마나: ['흔함', '가끔', '드묾'].find((w) => String(f?.often || '').includes(w)) || '가끔', 되돌릴수없음: f?.irreversible === true, 전부터: f?.before === true, 고칠법: String(f?.fix || ''), 시험,
      인용: (Array.isArray(f?.quotes) ? f.quotes : []).map((q) => ({ 곳: 슬래시(q?.file), 글: String(q?.text || '').normalize('NFC').replace(/\s+/g, ' ').trim() })).filter((q) => q.곳 && q.글.length >= 8) };
  });
  for (const p of 남은) 지적.push({ 제목: path.posix.basename(p).replace(/\.test\.\w+$/, ''), 곳: '', 장면: '', 결과: '', 얼마나: '가끔', 되돌릴수없음: false, 전부터: false, 고칠법: '', 시험: p, 인용: [] });
  return { 끝남, 약속: String(답?.promise || ''), 작은것: (Array.isArray(답?.minor) ? 답.minor : []).map(String), 지적: 지적.map((f, i) => ({ 번호: `${접두}${i + 1}`, ...f })) };
}

/** 모델이 한 번 더 볼까. 앞의 흠이 모두 풀렸을 때만 묻는다. */
export function 한번더({ 회차수, 갈래, 고친줄, 앞회차막음 = 0 }) {
  if (!회차수) return true;
  if (!고친줄) return false;
  if (갈래 !== '되돌릴수없음') return 회차수 < 최대회차 && 고친줄 > 다시볼줄;
  return 회차수 < 최대회차 || (회차수 < 되돌릴수없는최대 && 앞회차막음 > 0 && 고친줄 > 다시볼줄);
}

const 풀림 = new Set(['고침', '넘김']);
/** 이번 검수의 지적과, 앞에서 닫은 검수에서 이어 온 것(돌아왔는지만 다시 본다) */
export const 모든지적 = (기록) => [...기록.지적, ...(기록.이어온 || [])];
export const 남은막음 = (기록) => 모든지적(기록).filter((f) => 막는가(f) && !풀림.has(f.상태));
/** 드물어서 적어만 두고 닫은 것 가운데 아직 그대로인 것 */
export const 적어둔것 = (기록) => 모든지적(기록).filter((f) => 이번것.has(f.판정) && !막는가(f) && !풀림.has(f.상태));
/** 두 눈이 볼 차례에 한 눈이 막혀 아직 아무도 보지 못한 관점. 이것이 남아 있으면 닫지 않는다. */
export const 빈관점 = (기록) => 기록.회차.at(-1)?.눈들.find((x) => !x.누가)?.관점;

const 판정말 = { 이번에깨짐: '앞 판에서는 되던 일', 새기능의흠: '새 기능의 흠', 약속못지킴: '약속한 대로 되지 않음', 전부터있던흠: '전부터 있던 흠', 읽어서찾음: '두 곳이 서로 어긋남' };
/** 사람이 읽을 보고. 막는 것부터, 지적마다 두세 줄. */
export function 보고글(기록) {
  const 줄 = [];
  const 하나 = (f) => {
    줄.push(`${f.상태 === '고침' ? '풀림' : f.상태 === '넘김' ? '넘김' : '빨강'} ${f.번호}. ${f.제목}  [${판정말[f.판정]}, ${f.되돌릴수없음 ? '되돌릴 수 없음' : f.얼마나}${f.찾은눈은 ? `(찾은 눈은 ${f.찾은눈은})` : ''}${f.가끔 ? ', 돌릴 때마다 다름' : ''}]`);
    if (f.상태 === '넘김') return 줄.push(`   넘긴 까닭: ${f.까닭}`);
    if (f.상태 === '고침') return 줄.length;
    if (f.장면 || f.결과) 줄.push(`   ${[f.장면, f.결과].filter(Boolean).join(' / ')}`);
    if (f.본글) 줄.push(`   시험이 말한 것: ${f.본글}`);
    return 줄.push(`   ${f.곳}${f.고칠법 ? ` | ${f.고칠법}` : ''}`);
  };
  const 진짜 = [...기록.지적, ...(기록.이어온 || []).filter((f) => !풀림.has(f.상태))].filter(진짜인가);
  const 막음 = 진짜.filter(막는가), 그밖 = 진짜.filter((f) => !막는가(f) && f.판정 !== '전부터있던흠'), 옛것 = 진짜.filter((f) => f.판정 === '전부터있던흠');
  if (막음.length) { 줄.push(`고쳐야 닫히는 것 ${막음.filter((f) => !풀림.has(f.상태)).length}개`); 막음.forEach(하나); }
  if (그밖.length) { 줄.push('', `고치면 좋은 것 ${그밖.length}개(닫는 데 걸리지 않는다)`); 그밖.forEach(하나); }
  if (진짜.some((f) => f.판정 === '읽어서찾음' && !풀림.has(f.상태))) 줄.push('', '글로 찾은 것은 인용한 글이 사라져야 저절로 풀린다. 다른 자리를 고쳐 풀었으면 넘김에 「고쳤다」와 그 자리를 적어 닫는다.');
  if (옛것.length) { 줄.push('', `전부터 있던 흠 ${옛것.length}개(이번 일이 아니면 맡은 곳에 알린다)`); 옛것.forEach(하나); }
  const 버림 = 기록.지적.filter((f) => !진짜인가(f));
  if (버림.length) 줄.push('', `시험도 인용도 뒷받침하지 못해 버린 지적 ${버림.length}개: ${버림.map((f) => `${f.번호} ${f.제목}(${f.판정})`).join(', ').slice(0, 600)}`);
  return 줄.join('\n').trim();
}

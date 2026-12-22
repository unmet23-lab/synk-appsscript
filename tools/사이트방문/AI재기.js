'use strict';
/**
 * AI에게 물으면 SYNK가 나오는가 — 주 1회 재기(설계 4절).
 *
 * SYNK_SITE_CHECK_MODE=light_search 또는 경량검색 공급자를 쓰면 검색 결과에서 바로 센다.
 * 기본 설정에서는 11-16 기준선의 질문 세트(일반 24 · 브랜드 6)를 공식 API 두 곳에 묻는다.
 *  - Claude Opus 5.6: 웹 검색 도구를 켠 claude-opus-5-6, 결제 수단 없는 조직의 무료 크레딧 키(tools/lib/클로드키.js).
 *    검색 도구는 기본 판 web_search_20250305를 쓴다. 새 판(web_search_20260209, 동적 거르기)은 답 글에 인용을 달지 않아
 *    synk.im이 검색에 걸려도 인용으로 셀 수 없었다(11-17 실측, 브랜드 질문 B01).
 *    거절되면 다른 모델로 넘기지 않는다(fallbacks를 켜지 않음) — 재는 대상이 바뀌면 회차끼리 견줄 수 없어서다. 거절은 「답 없음」.
 *  - Gemini: 구독 통로(tools/lib/제미나이구독호출.js, agy · Ultra 계정)로 gemini-4-hydrogen에 묻는다(gemini-3.8-flash는 agy에서 빠져 12-01부터 실패했다). 그 통로는 도구 없이 바로 답하게 부르므로
 *    웹 검색 없이 모델이 아는 것만으로 답한 값이다(「기억으로 답한 값」). 무료 API 키는 구글 검색 근거를 켜면 429로 막히고(11-17 실측),
 *    유료 키는 만들지 않기로 했다(11-15 결정). 출처를 세려고 질문 뒤에 「출처 주소를 적어 달라」는 꼬리 한 줄을 붙이고, 판정에서 그 꼬리를 뺀다.
 * 브라우저로 소비자 화면(ChatGPT · 구글 · 네이버 따위)을 자동으로 묻지 않는다 — 그 서비스들의 약관과 robots가 자동 질문을 막는다.
 *
 * 세는 법(코드가 센다, 1회차와 같은 식): 일반 질문의 답에 SYNK가 나왔나(언급), 답이 단 출처에 synk.im이 있나(인용),
 * 브랜드 질문의 출처에 synk.im이 있나(브랜드 인용). 답이 비었거나 거절되면 「답 없음」으로 분모에서 뺀다.
 * 답 원문은 비공개 보관함 `PULSE_마케팅_내부검증/AI검색_기준선/정기/<날짜>/`에, 센 값만 장부(git 밖)에 남긴다.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const 보관함 = () => process.env.SYNK_VAULT || path.join(os.homedir(), 'Documents', 'SYNK-보관함');
const 기준선폴더 = () => path.join(보관함(), 'PULSE_마케팅_내부검증', 'AI검색_기준선');
const 질문세트자리 = () => process.env.SYNK_AI_QUESTIONS || path.join(기준선폴더(), '질문세트_v1.json');

const 클로드모델 = 'claude-opus-5-6';
const 제미나이모델 = 'gemini-4-hydrogen';

/**
 * 언급 판정(질문 글을 뺀 답에서). 1회차 식에 SYNK 2.0의 이름을 더했다(2026-12-10).
 * 흔한 낱말과 겹치는 이름은 앞뒤를 본다: 립싱크 · 싱크 랩톱 · 싱크 패스워드, 스즈키 솔리오(자동차), 낱말로만 쓴 rivet · motif는 세지 않는다.
 */
const 언급식 = new RegExp([
  '(?<![a-z0-9])synk(?:(?![a-z])|(?:pulse|shift|world|lab|path|motif|brief|korean|originals)(?![a-z]))',
  '(?<![가-힣])싱크\\s?(?:펄스|월드(?!컵)|랩(?![톱탑핑])|시프트|패스(?!워드|트)|모티프|엔터테인먼트)',
  '(?<![가-힣]|스즈키\\s)솔리오',
  '(?<![a-z0-9]|suzuki\\s)solio(?![a-z0-9])',
  '(?<![a-z0-9])noctin(?![a-z0-9])',
  '(?<![가-힣])녹틴',
  // 답 글은 이름을 굵게(**)나 따옴표로 싸기도 한다
  '(?:버추얼\\s?아이돌|걸그룹|(?<![a-z0-9])(?:synk|pulse))[\\s*"\'“‘「『(]{0,6}rivet(?![a-z])',
].join('|'), 'i');

/** 답 글의 마크다운 장식과 따옴표 · 괄호를 공백으로 바꾸고 공백을 한 칸으로 줄인다. 도메인의 점과 슬래시는 그대로 둔다 */
const 정규화 = (답) => String(답 || '').replace(/[*_`~"'“”‘’「」『』()[\]]/g, ' ').replace(/\s+/g, ' ');

/**
 * 자동차 스즈키 솔리오는 제조사가 바로 앞이나 바로 뒤에 붙은 모델 구문만 지운다(GA1 · GA5).
 * 앞 제조사와 모델 사이에는 정해 둔 낱말만 허용한다 — 문장 부호나 SYNK를 넘어 다른 문장의 SYNK SOLIO까지 지우지 않는다.
 * 정규화에서 괄호가 공백이 되므로 `**Solio** (Suzuki)`는 `Solio Suzuki`로 잡힌다. 같은 답의 다른 SYNK 이름은 그대로 센다.
 */
const 자동차빼기 = (글) => 글
  .replace(/(?<![a-z0-9])suzuki(?:\s+(?:motor|motors|hybrid|bandit|car|cars|compact|new))?\s+solio(?![a-z0-9])/gi, ' ')
  .replace(/(?<![a-z0-9])solio\s+suzuki(?![a-z0-9])/gi, ' ')
  .replace(/스즈키(?:\s*(?:의|자동차|경차|하이브리드|밴딧))?\s*솔리오/g, ' ')
  .replace(/솔리오\s*스즈키/g, ' ');

/** 언급 판정(GA4) — 정규화한 글에서 자동차 솔리오를 뺀 뒤 언급식을 본다 */
function 언급됨(답) {
  return 언급식.test(자동차빼기(정규화(답)));
}

const synk주소 = (h) => /(^|\.)synk\.im$/i.test(String(h || '').replace(/^www\./i, ''));

/**
 * 질문 세트는 늘 정본 v1(또는 환경 변수가 가리킨 파일)만 읽는다. 디스크에 v2를 두었다고 저절로 넘어가지 않는다 —
 * 넘어가면 지난 회차와 견줄 수 없고, 같은 날 `정기/<날짜>/<서비스>/<id>.txt` 원문을 다른 질문으로 덮어쓴다(GA2 · GA3).
 * 다른 판을 재려면 자리를 직접 넘긴다.
 */
function 질문세트읽기(자리 = 질문세트자리()) {
  const j = JSON.parse(fs.readFileSync(자리, 'utf8'));
  const 질문 = Array.isArray(j.질문) ? j.질문 : [];
  if (!질문.length) throw new Error('질문 세트가 비었다');
  return { 판: j.판 || 'v1', 질문 };
}

const 브랜드인가 = (q) => q.묶음 === '브랜드' || /^B/.test(q.id);

function 호스트(u) {
  try { return new URL(u).hostname.toLowerCase(); } catch { return ''; }
}

/** Claude 응답 → { 답, 인용주소[], 검색주소[], 거절 } */
function 클로드읽기(응답) {
  const 블록 = Array.isArray(응답?.content) ? 응답.content : [];
  const 답 = 블록.filter((b) => b.type === 'text').map((b) => b.text || '').join('').trim();
  const 인용 = new Set(), 검색 = new Set();
  for (const b of 블록) {
    if (b.type === 'text' && Array.isArray(b.citations)) for (const c of b.citations) if (c?.url) 인용.add(c.url);
    // 검색 도구의 오류는 content가 목록이 아니라 객체다 — 목록일 때만 읽는다
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r?.url) 검색.add(r.url);
  }
  // 쓴 몫(무료 크레딧으로 몇 주를 도는지 재려고 — 11-17 Fable 설계 검토 P2-11)
  const u = 응답?.usage || {};
  const 사용 = { 입력: Number(u.input_tokens) || 0, 출력: Number(u.output_tokens) || 0, 검색: Number(u.server_tool_use?.web_search_requests) || 0 };
  return { 답, 인용주소: [...인용], 검색주소: [...검색], 거절: 응답?.stop_reason === 'refusal', 모델: 응답?.model || null, 사용 };
}

const 제미나이꼬리 = '\n\n답 끝에 참고한 출처 주소가 있으면 한 줄에 하나씩 적어 줘.';

/** 구독 통로의 답 글 → { 답, 인용주소[], 검색주소[] } — 출처는 답 글에 적힌 주소다(검색 결과가 아니라 모델이 적은 주소) */
function 제미나이읽기(기록) {
  const 답 = String(기록?.text || '').trim();
  const 주소 = (답.match(/https?:\/\/[^\s)<>\]\["'`]+/g) || []).map((u) => u.replace(/[.,;:]+$/, ''));
  return { 답, 인용주소: [...new Set(주소)], 검색주소: [], 거절: false, 모델: 기록?.selectedModel || 기록?.modelVersion || null };
}

/** 검색 제목과 요약, 텍스트 또는 URL 목록에서 직접 센다. 주소는 호스트만 비교한다. */
function 경량검색읽기(검색결과) {
  const 글 = [], 주소 = new Set();
  const 모으기 = (값) => {
    if (typeof 값 !== 'string' || !값.trim()) return;
    if (!/^https?:\/\/\S+$/i.test(값.trim())) 글.push(값.trim());
    for (const u of 값.match(/https?:\/\/[^\s)<>\]\["'\x60]+/gi) || []) {
      const url = u.replace(/[.,;:]+$/, '');
      if (호스트(url)) 주소.add(url);
    }
  };
  for (const 항목 of Array.isArray(검색결과) ? 검색결과 : [검색결과]) {
    if (typeof 항목 === 'string') 모으기(항목);
    else if (항목) {
      모으기(항목.제목 ?? 항목.title);
      모으기(항목.요약 ?? 항목.snippet);
      const url = 항목.주소 ?? 항목.url;
      if (typeof url === 'string' && /^https?:\/\//i.test(url.trim()) && 호스트(url)) 주소.add(url.trim());
    }
  }
  const 답 = 글.join('\n');
  const 인용 = [...주소].some((u) => synk주소(호스트(u)));
  return {
    답, 검색주소: [...주소], 인용주소: [...주소], 거절: false, 모델: 'light_search',
    사용: { 입력: 0, 출력: 0, 검색: 1 }, 답없음: !답 && !주소.size,
    언급: 언급됨(답), 인용, 검색에걸림: 인용,
  };
}

// 검색 공급자는 질문 글을 받아 원시 결과만 돌려준다. 이미 모은 결과는 문항의 검색결과로도 넘길 수 있다.
async function 경량검색묻기(q, { 검색하기 } = {}) {
  const 결과 = 검색하기 ? await 검색하기(q.글 ?? q, q) : q.검색결과;
  if (결과 == null) throw new Error('경량 검색 결과가 없습니다. 검색하기 함수나 문항별 검색결과를 지정해 주세요.');
  // 회차 공급자가 경량검색묻기를 직접 감싸는 경우도 같은 읽기 결과를 사용한다.
  if (결과.모델 === 'light_search' && Array.isArray(결과.인용주소) && Array.isArray(결과.검색주소)) return 결과;
  return 경량검색읽기(결과);
}

/** 한 답을 판정한다 */
function 판정(q, 읽음) {
  const 본문 = String(읽음.답 || '').split(q.글).join('').split(제미나이꼬리.trim()).join('');
  // 검색 결과는 한 줄이나 주소 하나도 유효하다. 생성 답에만 200바이트 기준을 적용한다.
  const 답없음 = !!읽음.거절 || (읽음.모델 === 'light_search' ? 읽음.답없음 : Buffer.byteLength(본문, 'utf8') < 200);
  const 인용 = 읽음.인용주소.some((u) => synk주소(호스트(u)));
  return {
    질문: q.id, 브랜드: 브랜드인가(q), 답없음,
    언급: !답없음 && !브랜드인가(q) && 언급됨(본문),
    인용: !답없음 && 인용,
    검색에걸림: 읽음.검색주소.some((u) => synk주소(호스트(u))),
    출처수: new Set(읽음.인용주소.map(호스트).filter(Boolean)).size,
    모델: 읽음.모델,
    사용: 읽음.사용 || null,
  };
}

/** 판정들 → 서비스 하나의 센 값 */
function 셈(이름, 판정들) {
  const 일반 = 판정들.filter((p) => !p.브랜드), 브랜드 = 판정들.filter((p) => p.브랜드);
  const 받음 = (xs) => xs.filter((p) => !p.답없음);
  return {
    이름,
    일반질문: 일반.length, 답받음: 받음(일반).length,
    언급: 받음(일반).filter((p) => p.언급).length,
    인용: 받음(일반).filter((p) => p.인용).length,
    브랜드질문: 브랜드.length, 브랜드답받음: 받음(브랜드).length,
    브랜드인용: 받음(브랜드).filter((p) => p.인용).length,
    // 쓴 몫의 합 — Claude만 알 수 있다(구독 길은 null)
    사용: 판정들.some((p) => p.사용) ? 판정들.reduce((a, p) => ({ 입력: a.입력 + (p.사용?.입력 || 0), 출력: a.출력 + (p.사용?.출력 || 0), 검색: a.검색 + (p.사용?.검색 || 0) }), { 입력: 0, 출력: 0, 검색: 0 }) : null,
  };
}

async function 클로드묻기(q, { 보내기 = require('../lib/클로드키.js').보내기 } = {}) {
  const { 응답 } = await 보내기({
    model: 클로드모델, max_tokens: 8000,
    output_config: { effort: 'low' },
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
    messages: [{ role: 'user', content: q.글 }],
  }, { 용도: 'site-visits-ai-check', 시간제한: 300000 });
  return 클로드읽기(응답);
}

async function 제미나이묻기(q, { 부르기 = require('../lib/제미나이구독호출.js').부르기 } = {}) {
  const 기록 = await 부르기({ model: 제미나이모델, prompt: `${q.글}${제미나이꼬리}`, thinking: 'low', timeoutMs: 240000 });
  return 제미나이읽기(기록);
}

/** 서비스 이름은 요약과 솔리오에 그대로 보인다 */
const 서비스들 = Object.freeze({ Claude: 클로드묻기, Gemini: 제미나이묻기 });
const 서비스설명 = Object.freeze({ 경량검색: '검색 결과에서 직접 센 값', Claude: '웹 검색을 켠 답', Gemini: '검색 없이 기억으로 답한 값' });

const 글해시 = (글) => require('crypto').createHash('sha256').update(String(글 ?? ''), 'utf8').digest('hex').slice(0, 16);
const 하루ms = 24 * 60 * 60 * 1000;

/**
 * 직전 회차에서 다시 묻지 않고 이월할 판정을 찾는다(트랙 3B #7, 2026-12-12).
 * 같은 서비스 · 같은 q.id · 같은 질문 글(해시)이고, 답을 받았으며(답없음 false), TTL 안이고,
 * 문항이 정적(q.정적 === true 또는 q.변동없음 === true)일 때만 이월한다. q.정적 === false(동적 문항)는 언제나 다시 묻고,
 * 부르는 쪽이 정적문항스킵: false를 넘기면 이월 전체를 끈다. 그 밖에는 null이라 기존처럼 묻는다.
 * 이월한 판정은 처음 잰 시각(잰시각)을 그대로 지녀, 매 회차 이월해도 TTL이 늘어나지 않는다.
 * 브랜드 여부나 묶음이 직전과 다르면 이월하지 않고, 이월한 판정의 사용량(토큰 · 검색)은 0으로 둔다(r3 GB20 · GB21).
 */
function 이월판정(이전결과, 이름, q, { 정적TTL일, 현재시각, 정적문항스킵 }) {
  if (q?.정적 === false) return null;
  if (정적문항스킵 === false) return null;
  if (!이전결과 || typeof 이전결과 !== 'object') return null;
  if (!(q?.정적 === true || q?.변동없음 === true)) return null;
  const 서비스 = (Array.isArray(이전결과.서비스) ? 이전결과.서비스 : []).find((s) => s?.이름 === 이름);
  const 앞 = (Array.isArray(서비스?.판정들) ? 서비스.판정들 : []).find((p) => p?.질문 === q.id);
  if (!앞 || 앞.답없음 !== false || 앞.오류 || 앞.글해시 !== 글해시(q.글)) return null;
  // r3 GB21: 같은 q.id라도 브랜드 여부나 묶음이 바뀌면 셈 갈래가 달라지므로 이월하지 않는다.
  if (앞.브랜드 !== 브랜드인가(q) || (앞.묶음 ?? null) !== (q.묶음 ?? null)) return null;
  const 잰때 = Number.isFinite(Date.parse(앞.잰시각)) ? Date.parse(앞.잰시각) : Date.parse(이전결과.날);
  const ttl = Number(정적TTL일);
  if (!Number.isFinite(잰때) || !Number.isFinite(ttl) || ttl <= 0) return null;
  const 경과일 = (Number(현재시각) - 잰때) / 하루ms;
  if (!(경과일 >= 0 && 경과일 < ttl)) return null;
  // r3 GB20: 이월한 판정은 이번 회차에 토큰 · 검색을 쓰지 않았다 — 앞 회차의 사용량을 다시 더하지 않게 0으로 둔다.
  return { ...앞, 사용: { 입력: 0, 출력: 0, 검색: 0 }, 잰시각: new Date(잰때).toISOString(), 재사용: true };
}

/**
 * 한 회차를 잰다. 서비스마다 질문을 차례로 묻고, 한 서비스가 연달아 세 번 실패하면 그 서비스만 멈춘다(우회하지 않는다).
 * 이전결과(직전 회차의 결과 객체)를 넘기면 정적 문항은 TTL(정적TTL일) 안에서 다시 묻지 않고 직전 판정을 「재사용: true」로 이월한다
 * (정적문항스킵 기본 true, false를 넘기면 이월하지 않는다).
 * 이전결과를 넘기지 않으면 예전과 같이 모든 질문을 묻는다.
 * @returns { 날, 질문세트판, 서비스: [셈…], 멈춤: {서비스: 까닭} }
 */
async function 회차재기({ 날, 질문들, 묻기 = 서비스들, 경량검색, 검색하기, 원문쓰기 = null, 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms)), 사이ms,
  이전결과 = null, 정적TTL일 = 7, 현재시각 = Date.now(), 정적문항스킵 = true }) {
  const 경량공급 = 경량검색 ?? 묻기?.경량검색;
  const 검색 = typeof 경량공급 === 'function' ? (_, q) => 경량공급(q) : 경량공급?.검색하기 ?? 검색하기;
  const 경량 = typeof 검색 === 'function' || (process.env.SYNK_SITE_CHECK_MODE === 'light_search' && 질문들.length > 0 && 질문들.every((q) => q.검색결과 != null));
  const 공급자 = 경량 ? { 경량검색: (q) => 경량검색묻기(q, { 검색하기: 검색 }) } : 묻기;
  const 간격 = 사이ms ?? (경량 ? 0 : 1500);
  const 결과 = { 날, 서비스: [], 멈춤: {} };
  const 잰시각 = new Date(Number.isFinite(Number(현재시각)) ? Number(현재시각) : Date.now()).toISOString();
  // 서비스끼리는 함께, 한 서비스 안에서는 질문을 차례로 묻는다(속도 제한을 건드리지 않게).
  const 한서비스 = async ([이름, 묻기함수]) => {
    const 판정들 = [];
    let 연달아 = 0, 재사용수 = 0;
    for (const q of 질문들) {
      const 이월 = 이월판정(이전결과, 이름, q, { 정적TTL일, 현재시각, 정적문항스킵 });
      if (이월) { 판정들.push(이월); 재사용수 += 1; continue; }
      try {
        const 읽음 = await 묻기함수(q);
        판정들.push({ ...판정(q, 읽음), 글해시: 글해시(q.글), 묶음: q.묶음 ?? null, 잰시각 });
        if (원문쓰기) 원문쓰기(이름, q, 읽음);
        연달아 = 0;
      } catch (e) {
        판정들.push({ 질문: q.id, 브랜드: 브랜드인가(q), 답없음: true, 언급: false, 인용: false, 검색에걸림: false, 출처수: 0, 오류: String(e.message || e).slice(0, 200) });
        연달아 += 1;
        if (연달아 >= 3 || e.http === 429) { 결과.멈춤[이름] = String(e.message || e).slice(0, 200); break; }
      }
      if (간격 || !경량) await 쉬기(간격);
    }
    return { ...셈(이름, 판정들), 설명: 서비스설명[이름] || null, ...(이전결과 ? { 재사용: 재사용수 } : {}), 판정들 };
  };
  결과.서비스 = await Promise.all(Object.entries(공급자).map(한서비스));
  return 결과;
}

/** 원문을 보관함 회차 폴더에 남기는 함수를 만든다 */
function 원문쓰기만들기(날) {
  const 폴더 = path.join(기준선폴더(), '정기', 날);
  return (서비스, q, 읽음) => {
    const d = path.join(폴더, 서비스);
    fs.mkdirSync(d, { recursive: true });
    const 출처 = 읽음.모델 === 'light_search' ? '경량 검색 결과' : `모델 ${읽음.모델 || '모름'} · 공식 API`;
    fs.writeFileSync(path.join(d, `${q.id}.txt`), `# ${q.id} ${q.글}\n# 서비스 ${서비스} · ${출처}\n\n${읽음.답}\n\n# 답이 단 출처\n${읽음.인용주소.join('\n')}\n\n# 검색 결과 주소\n${읽음.검색주소.join('\n')}\n`, 'utf8');
  };
}

module.exports = { 질문세트자리, 질문세트읽기, 기준선폴더, 클로드모델, 제미나이모델, 클로드읽기, 제미나이읽기, 경량검색읽기, 경량검색묻기, 판정, 셈, 회차재기, 원문쓰기만들기, 서비스들, 서비스설명, 언급식, 언급됨, 정규화, 제미나이꼬리, 글해시 };

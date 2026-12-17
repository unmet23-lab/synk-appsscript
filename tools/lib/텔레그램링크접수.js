'use strict';
/**
 * 텔레그램 봇 개인 대화로 보낸 게시물 링크를 워크스페이스 「공유한 게시물」 접수로 넘긴다(2026-12-18 유호님 「넣고 텔레그램도 고쳐」).
 *
 * 12-02에 헤르메스 게이트웨이를 끈 뒤로 봇이 시안 답장과 버튼만 읽어, 대화방에 보낸 링크가 아무 데도 들어가지 않았다.
 * 이 모듈은 tools/시안승인.js의 수신(운영 사본 갱신 회차, getUpdates 하나)이 부른다. 새 폴러를 띄우지 않는다.
 *
 *  - 링크뽑기(msg): 글 · 엔티티에서 주소를 뽑아 받는 곳(인스타그램 · 유튜브)과 못 받는 곳으로 나눈다. 링크를 뺀 나머지 글은 메모(UTF-16 200자).
 *  - 작업실접수(링크들, 메모, opts): 작업실 자동화 계정으로 새 세션을 열어 POST /api/tip-shares/intake를 링크마다 부르고 로그아웃한다.
 *    서버 판정: 200 넣음 · 409 SYNK_TIP_INTAKE_DUPLICATE 이미 있음 · 400 SYNK_TIP_INVALID 거절.
 *    로그인 거절 · 자격 없음 · 401/403/404는 막힘(다시 해도 안 되니 부른 쪽이 바로 포기한다).
 *    연결 · 시간 초과 · 5xx · 접수 가득 참은 일시 오류(부른 쪽이 수신 위치를 옮기지 않고 다음 회차에 다시 받는다). 시간 부족은 시도로 세지 않는다.
 *  - 답장글(셈): 보낸 사람에게 돌려줄 한두 줄.
 *
 * 링크 원문과 메모는 state.json · 로그에 남기지 않는다(부른 쪽은 건수만 적는다). 서버가 주소를 다시 짜 추적 인자를 지운다.
 */

const 메모최대 = 200;   // 서버 tip-shares.mjs와 같은 UTF-16 길이
const 한번최대 = 5;
const IG = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);
const YT = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const 스킴식 = /^[a-z][a-z0-9+.-]*:\/\//i;

/** 받는 곳인가 — 호스트만 본다(경로 · 형식 검사는 서버 tipIntakeLink가 한다) */
function 받는곳인가(주소) {
  let u;
  try { u = new URL(주소); } catch { return false; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  const h = u.hostname.toLowerCase();
  return IG.has(h) || YT.has(h);
}

/** 서버가 https만 받으므로 스킴이 없거나 http면 https로 바꾼다. 끝의 문장부호는 뗀다 → { 주소, 명시 } (명시: 원문에 http(s):// · www.가 있었다) */
function 주소다듬기(주소) {
  let s = String(주소 || '').trim().replace(/[)\]}>.,!?。、」』"'’”]+$/u, '');
  const 명시 = /^(?:https?:\/\/|www\.)/i.test(s);
  if (/^http:\/\//i.test(s)) s = `https://${s.slice(7)}`;
  else if (!스킴식.test(s)) s = `https://${s}`;
  return { 주소: s, 명시 };
}

/** UTF-16 길이 최대까지 자른다 — 서로게이트 쌍(이모지)을 가르지 않는다 */
function 길이로자르기(글, 최대) {
  let 끝 = '';
  for (const ch of 글) { if (끝.length + ch.length > 최대) break; 끝 += ch; }
  return 끝;
}

/** 텔레그램 메시지 → { 받는: [주소], 못받는: [주소], 넘침: 수, 메모 } — 주소가 하나도 없으면 null */
function 링크뽑기(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const 글 = typeof msg.text === 'string' ? msg.text : typeof msg.caption === 'string' ? msg.caption : '';
  const 엔티티 = Array.isArray(msg.entities) ? msg.entities : Array.isArray(msg.caption_entities) ? msg.caption_entities : [];
  const 원주소 = [];
  const 지울곳 = [];
  for (const e of 엔티티) {
    if (!e || !Number.isInteger(e.offset) || !Number.isInteger(e.length)) continue;
    if (e.type === 'url') { 원주소.push(글.substr(e.offset, e.length)); 지울곳.push([e.offset, e.length]); }
    else if (e.type === 'text_link' && typeof e.url === 'string') 원주소.push(e.url);
  }
  // 엔티티가 없을 때(전달 · 일부 클라이언트)만 글에서 직접 찾는다
  if (!엔티티.length) {
    for (const m of 글.matchAll(/(?:https?:\/\/|www\.)[^\s<>"']+/giu)) { 원주소.push(m[0]); 지울곳.push([m.index, m[0].length]); }
  }
  const 본 = new Set();
  const 받는 = [];
  const 못받는 = [];
  for (const raw of 원주소) {
    const { 주소: s, 명시 } = 주소다듬기(raw);
    if (!s || 본.has(s)) continue;
    본.add(s);
    if (받는곳인가(s)) 받는.push(s);
    // 스킴 없이 잡힌 낱말(README.md 같은 것)은 못 받는 링크로 알리지 않는다
    else if (명시) 못받는.push(s);
  }
  if (!받는.length && !못받는.length) return null;
  // 메모: 주소 자리를 지운 나머지 글. 제어 문자는 공백으로, 줄과 공백은 하나로 모은다
  let 남은 = 글;
  for (const [o, l] of [...지울곳].sort((a, b) => b[0] - a[0])) 남은 = 남은.slice(0, o) + ' ' + 남은.slice(o + l);
  const 메모 = 길이로자르기(남은.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(), 메모최대);
  return { 받는: 받는.slice(0, 한번최대), 못받는, 넘침: Math.max(0, 받는.length - 한번최대), 메모 };
}

/** 접수 오류 → '이미' | '거절' | '막힘' | null(일시 오류) */
function 오류판정(e) {
  const code = e?.data?.code || '';
  if (e?.status === 409 && code === 'SYNK_TIP_INTAKE_DUPLICATE') return '이미';
  if (e?.status === 400) return '거절';
  if ([401, 403, 404].includes(e?.status)) return '막힘';
  return null;
}
/** 로그인 오류가 다시 해도 안 되는 것인가 — 자격 없음 · 로그인 거절(401/403/400) */
const 로그인막힘인가 = (e) => e?.code === 'NO_CREDENTIAL' || [400, 401, 403].includes(e?.status);

const 가림 = (e) => String(e?.message || e || '').replace(/(bot)?\d{6,}:[A-Za-z0-9_-]{20,}/g, '[가림]').slice(0, 160);

/**
 * 링크마다 작업실 접수를 부른다 → { ok, 결과: [{ 판정: '넣음'|'이미'|'거절'|'막힘'|'일시' }], 일시오류?, 막힘?, 안셈? }
 *   막힘: true면 다시 해도 안 되는 오류(부른 쪽이 바로 포기). 안셈: true면 시도하지 못했다(시간 부족 — 재시도 횟수에 넣지 않는다).
 * opts.연결: 시험용 connect(없으면 tools/작업실예약.js connect를 새 세션으로). opts.마감: 이 시각(ms)을 넘기지 않는다.
 */
async function 작업실접수(링크들, 메모, { 연결, 마감 = Date.now() + 10_000 } = {}) {
  const 결과 = [];
  const 남은ms = () => 마감 - Date.now();
  // 시험이 연결을 주입하지 않고 부르면 실제 자격과 실제 작업실로 가지 않게 막는다
  if (!연결 && process.env.NODE_TEST_CONTEXT) return { ok: false, 결과, 막힘: true, 일시오류: '시험 자리 — 실제 작업실을 부르지 않는다' };
  if (남은ms() < 1500) return { ok: false, 결과, 안셈: true, 일시오류: '시간 부족' };
  const connect = 연결 || require('../작업실예약.js').connect;
  let ws;
  let 시한넘음 = false;
  // SYNK_WORKSPACE_SESSION을 물려받지 않게 빈 세션으로 새로 로그인한다 — 장부를 올리는 동기 세션(isPusher)이면 서버가 접수를 거절한다
  const 로그인 = Promise.resolve().then(() => connect({ session: '', retryDelays: [] }));
  try {
    ws = await Promise.race([로그인, new Promise((_, no) => {
      const h = setTimeout(() => { 시한넘음 = true; no(Object.assign(new Error('로그인 시간 초과'), { code: 'LINK_INTAKE_TIMEOUT' })); }, Math.max(0, 남은ms() - 500));
      h.unref?.();
      로그인.finally(() => clearTimeout(h)).catch(() => {});
    })]);
  } catch (e) {
    // 시간 초과 뒤 늦게 끝난 로그인 세션은 남기지 않고 닫는다(best-effort)
    if (시한넘음) 로그인.then((늦은) => 늦은?.post?.('/api/logout', {}, { signal: AbortSignal.timeout(5000) })).catch(() => {});
    return 로그인막힘인가(e)
      ? { ok: false, 결과, 막힘: true, 일시오류: `작업실 로그인 거절: ${가림(e)}` }
      : { ok: false, 결과, 일시오류: `작업실 로그인 실패: ${가림(e)}` };
  }
  let 일시오류 = '';
  let 막힘 = false;
  try {
    for (const url of 링크들) {
      if (남은ms() < 1000) { 일시오류 = 일시오류 || '시간 부족'; 결과.push({ 판정: '일시' }); continue; }
      try {
        await ws.post('/api/tip-shares/intake', 메모 ? { url, memo: 메모 } : { url }, { signal: AbortSignal.timeout(Math.max(500, 남은ms() - 500)) });
        결과.push({ 판정: '넣음' });
      } catch (e) {
        const 판 = 오류판정(e);
        if (판 === '막힘') { 막힘 = true; 결과.push({ 판정: '막힘' }); 일시오류 = 일시오류 || `접수 거절: ${가림(e)}`; }
        else if (판) 결과.push({ 판정: 판 });
        else { 결과.push({ 판정: '일시' }); 일시오류 = 일시오류 || `접수 실패: ${가림(e)}`; }
      }
    }
  } finally {
    // 로그아웃은 best-effort — 남은 시간이 적어도 짧게 한 번 보낸다(세션은 서버에서 만료된다)
    try { await ws.post('/api/logout', {}, { signal: AbortSignal.timeout(Math.max(300, Math.min(3000, 남은ms() - 200))) }); } catch { /* 무시 */ }
  }
  if (!일시오류) return { ok: true, 결과 };
  // 일시 오류가 하나라도 있으면 다시 받는다(넣은 링크는 그때 「이미」로 돌아온다). 막힘만 있으면 포기한다
  const 일시있음 = 결과.some((x) => x.판정 === '일시');
  return { ok: false, 결과, 일시오류, ...(막힘 && !일시있음 ? { 막힘: true } : {}) };
}

/** 보낸 사람에게 돌려줄 한두 줄 */
function 답장글({ 넣음 = 0, 이미 = 0, 거절 = 0, 실패 = 0, 못받는 = 0, 넘침 = 0 } = {}) {
  const 줄 = [];
  if (넣음) 줄.push(넣음 > 1 ? `링크 ${넣음}개를 공유한 게시물에 넣었어요. 판단이 나오면 알려 드릴게요.` : '공유한 게시물에 넣었어요. 판단이 나오면 알려 드릴게요.');
  if (이미) 줄.push(이미 > 1 ? `링크 ${이미}개는 이미 공유한 게시물에 들어가 있어요.` : '이미 공유한 게시물에 들어가 있는 링크예요.');
  if (거절) 줄.push('주소 모양이 맞지 않는 링크가 있어 넣지 못했어요. 게시물 주소를 다시 보내 주세요.');
  if (실패) 줄.push('지금은 공유한 게시물에 넣지 못했어요. 조금 뒤에 다시 보내 주세요.');
  if (넘침) 줄.push(`한 번에 다섯 개까지만 받아서 나머지 ${넘침}개는 넣지 않았어요. 따로 보내 주세요.`);
  if (못받는) 줄.push('공유한 게시물은 지금 인스타그램과 유튜브 링크만 받아서, 다른 링크는 넣지 않았어요.');
  return 줄.join('\n');
}

module.exports = { 링크뽑기, 받는곳인가, 작업실접수, 답장글, 오류판정, 메모최대, 한번최대 };

// AI 상담(홈페이지 질문창과 전화)의 하루 목록을 읽어 아침 9시 한 통에 실을 글로 만든다(2026-12-24 유호님 「한글로 요약해서 전달해주면 좋을것같아」).
// 상담 서버(Cloud Run synk-concierge-hub)는 답할 상담만 그때 바로 알리고, 시험이 아닌 상담은 모두 구글 저장소의 하루 목록에 담는다.
// 목록에는 연락처를 가린 한국어 요약과 언어, 길, 길이, 바로 알림이 갔는지(told)만 있고 14일 뒤 저절로 지워진다.
//   상담읽기({ 토큰얻기, fetchImpl }) → { 상담들, 못읽은날 } (저장소에 닿지 못하면 던진다)
//   상담이벤트(상담들, { 실은것, 못읽은날, 지금 }) → { 이벤트, 실린: 번호들 } 또는 null(새로 온 상담이 없다). 바로 알려 드린 상담뿐이면 이벤트가 null이고 번호만 적어 둔다
//   실은것읽기(파일) → Map(번호 → 실은 때) · 실은것적기(파일, 실은것, 아이디들, 지금): 한 통이 나간 뒤에만 적는다. 못 나간 날의 상담은 다음 날 다시 실린다.
import fs from 'node:fs';

const 저장소 = 'synk-id-unmet23-concierge-state';
const 구글프로젝트 = 'synk-id-unmet23';
const 앞머리 = 'counters/daily-digest-';
const 목록이름 = /^counters\/daily-digest-\d{4}-\d{2}-\d{2}\.json$/;
const 기록주소 = 'https://elevenlabs.io/app/agents/history';
const 성한상담 = (i) => Boolean(i) && typeof i === 'object' && typeof i.id === 'string' && /^[\w.:-]{1,200}$/.test(i.id);
// 목록은 마지막으로 쓴 지 14일이면 지워진다. 그보다 넉넉히 기억해야 이미 실은 상담을 또 싣지 않는다.
const 하루 = 86_400_000;
const 실은것보관 = 40 * 하루;
export const 긴글상한 = 600;
export const 짧은글상한 = 360;

export async function 상담읽기({ 토큰얻기, fetchImpl = fetch, 한도ms = 15_000 } = {}) {
  const 얻기 = 토큰얻기 || (await import('../클라우드런배포.mjs')).getAccessToken;
  const headers = { Authorization: `Bearer ${await 얻기()}`, 'x-goog-user-project': 구글프로젝트 };
  const 받기 = async (주소) => {
    const r = await fetchImpl(주소, { headers, signal: AbortSignal.timeout(한도ms) });
    if (!r.ok) throw new Error(`상담 저장소 응답 ${r.status}`);
    return r.json();
  };
  const 뿌리 = `https://storage.googleapis.com/storage/v1/b/${저장소}/o`;
  const 있는것 = await 받기(`${뿌리}?prefix=${encodeURIComponent(앞머리)}&fields=${encodeURIComponent('items(name)')}`);
  const 이름들 = (Array.isArray(있는것?.items) ? 있는것.items : []).map((x) => String(x?.name || '')).filter((n) => 목록이름.test(n)).sort();
  let 못읽은날 = 0;
  const 상담들 = [];
  const 본문들 = await Promise.all(이름들.map((n) => 받기(`${뿌리}/${encodeURIComponent(n)}?alt=media`).catch(() => null)));
  for (const 본문 of 본문들) {
    // 하루치가 깨졌어도 다른 날 상담은 싣고, 그날도 성한 상담은 싣는다
    const 모두 = Array.isArray(본문?.items) ? 본문.items : null;
    const 성한것 = (모두 ?? []).filter(성한상담);
    if (!모두 || 성한것.length < 모두.length) 못읽은날 += 1;
    상담들.push(...성한것);
  }
  return { 상담들, 못읽은날 };
}

/** 이미 실은 상담의 번호와 실은 때. 파일이 없으면 처음이다. 열리지 않거나 깨졌으면 던져서, 앞서 실은 상담을 되풀이하지 않고 읽지 못했다고만 알리게 한다. */
export function 실은것읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) {
    if (e?.code === 'ENOENT') return new Map();
    throw new Error(`이미 실은 상담을 적어 둔 파일을 열지 못함(${e?.code || 'error'})`);
  }
  let ids;
  try { ids = JSON.parse(글)?.ids; } catch { /* 아래에서 던진다 */ }
  if (!ids || typeof ids !== 'object' || Array.isArray(ids) || !Object.values(ids).every(Number.isFinite)) throw new Error(`이미 실은 상담을 적어 둔 파일이 깨짐(지우면 다시 실림: ${파일})`);
  return new Map(Object.entries(ids));
}

export function 실은것적기(파일, 실은것, 아이디들, 지금 = Date.now()) {
  const 남길것 = [...실은것, ...아이디들.map((id) => [id, 지금])].filter(([, 때]) => 지금 - Number(때) < 실은것보관);
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, `${JSON.stringify({ ids: Object.fromEntries(남길것) }, null, 2)}\n`, 'utf8');
  fs.renameSync(임시, 파일);
}

/** 문장 끝에서 자르고, 뒤를 줄였으면 「…」를 붙인다. 그림 글자가 반쪽만 남으면 텔레그램이 한 통을 통째로 거절하므로 반쪽은 지운다. */
export function 줄이기(글, 폭) {
  const 편 = String(글 ?? '').replace(/\p{Cs}/gu, '').replace(/\s+/g, ' ').trim();
  if (편.length <= 폭) return 편;
  let out = '';
  for (const 문장 of 편.split(/(?<=[.!?。])\s+/)) {
    const 다음 = out ? `${out} ${문장}` : 문장;
    if (다음.length + 2 > 폭) break;
    out = 다음;
  }
  return out ? `${out} …` : `${편.slice(0, 폭 - 1).replace(/\p{Cs}/gu, '').trimEnd()}…`;
}

// 답할 상담은 상담이 끝난 그때 바로 알린다. 아침에 남는 것은 그 알림이 가지 않았을 수 있는 것뿐이라 맨 앞에 대화 주소와 함께 싣는다
const 갈래들 = [['reply', '알림이 안 갔을 수 있는 답할 상담'], ['unknown', '가리지 못한 상담'], ['notable', '연락처 없이 간 손님'], ['declined', '연락을 마다한 손님'], ['plain', 'AI가 답한 상담']];
const 앞뒤 = (x) => { const 자리 = 갈래들.findIndex(([이름]) => 이름 === x.level); return 자리 < 0 ? 갈래들.length - 1 : 자리; };
/** 바로 알려야 하는데 알림이 갔다는 표시가 없는 상담. 앞서 알린 손님이 연락을 마다했다고 바로잡는 알림이 못 간 것도 여기에 든다. */
const 알릴것 = (x) => x.told !== true && (x.alerting === true || 앞뒤(x) < 2);
const 답할것부터 = (a, b) => 알릴것(b) - 알릴것(a) || 앞뒤(a) - 앞뒤(b) || (Number(a.at) || 0) - (Number(b.at) || 0);

function 줄(x, 폭) {
  const 글 = [x.reason, x.summary].map((s) => String(s ?? '').trim()).filter(Boolean).join('. ');
  const 내용 = 줄이기(글, 폭) || '요약이 오지 않았어요.';
  // 연락처 없이 갔다고 본 손님이라도 요약에 가린 연락처가 있으면, 대화에서 찾으실 수 있게 주소를 붙인다
  const 주소 = 알릴것(x) || (x.level === 'notable' && /가림\)/.test(글));
  return `${알릴것(x) && 앞뒤(x) > 1 ? '알림이 안 갔을 수 있는, ' : ''}${갈래들[앞뒤(x)][1]}: ${[x.language, 내용].filter(Boolean).join(', ')}${주소 ? ` 대화 보기 ${기록주소}/${encodeURIComponent(x.id)}` : ''}`;
}

/** 답할 상담부터 담을 수 있는 만큼 한 줄씩 보이고, 나머지는 갈래마다 몇 건인지 적는다. 날마다 한 번만 싣고 다음 날로 미루지 않는다. 아침 한 통의 들여쓰기(두 칸)에 맞춘다. */
function 글짓기(새것, 끝줄, { 상한, 요약폭들 }) {
  const 잇기 = (수, 폭) => {
    const 남은것 = 새것.slice(수);
    const 건수 = 갈래들.map(([, 이름], i) => [이름, 남은것.filter((x) => 앞뒤(x) === i).length]).filter(([, n]) => n).map(([이름, n]) => `${이름} ${n}건`).join(', ');
    return [...새것.slice(0, 수).map((x) => 줄(x, 폭)), ...(건수 ? [`${수 ? '그 밖에 ' : ''}${건수}이 ${수 ? '더 ' : ''}있어요.`] : []), ...끝줄].join('\n  ');
  };
  // 모두 들어가는 가장 넓은 폭을 고르고, 가장 좁혀도 넘치면 앞에서부터 들어가는 만큼만 보인다
  const 넉넉한폭 = 요약폭들.find((폭) => 잇기(새것.length, 폭).length <= 상한);
  if (넉넉한폭) return 잇기(새것.length, 넉넉한폭);
  const 폭 = 요약폭들.at(-1);
  let 수 = 0;
  while (잇기(수 + 1, 폭).length <= 상한) 수 += 1;
  // 한 건도 안 들어가면 요약을 더 줄여서라도 맨 앞 상담의 대화 주소는 남긴다
  return !수 && 잇기(1, 20).length <= 상한 ? 잇기(1, 20) : 잇기(수, 폭);
}

/** 글자의 3분의 1도 한글이 아니면 한국어로 오지 않은 요약으로 본다. 영어 요약에 우리 이름만 한글로 적힌 것도 여기에 든다. STANDARD나 PULSE 같은 상품 이름은 세지 않는다. */
function 외국어인가(요약) {
  const 글자 = String(요약 ?? '').replace(/\b[A-Z\d][A-Z\d-]*\b/g, ' ').match(/\p{L}/gu) ?? [];
  return 글자.length > 0 && 글자.filter((c) => /[가-힣]/.test(c)).length * 3 < 글자.length;
}

export function 상담이벤트(상담들, { 실은것 = new Map(), 못읽은날 = 0, 지금 = Date.now() } = {}) {
  // 같은 상담이 두 번 들어 있으면 바로 알림이 갔다고 적힌 쪽을 쓴다
  const 알린것뒤로 = [...상담들].sort((a, b) => (a.told === true) - (b.told === true));
  // 막 끝나 상담 서버가 지금 알리는 중인 상담은 이번에 싣지도 적지도 않는다. 그 알림이 못 갔으면 다음 날 맨 앞에 실린다
  const 알리는중 = (x) => 알릴것(x) && 지금 - Date.parse(x.savedAt) < 180_000;
  const 아직 = [...new Map(알린것뒤로.map((x) => [x.id, x])).values()].filter((x) => !실은것.has(x.id) && !알리는중(x)).sort(답할것부터);
  if (!아직.length) return null;
  const 새것 = 아직.filter((x) => x.told !== true);
  const 뺀수 = 아직.length - 새것.length;
  const 도구실패 = 아직.reduce((n, x) => n + (Number(x.toolErrors) || 0), 0);
  const 외국어 = 아직.filter((x) => 외국어인가(x.summary)).length;
  const 고장 = [
    ...(도구실패 ? [`상담원이 쓰는 도구가 ${도구실패}번 실패했어요.`] : []),
    ...(외국어 ? [`요약 ${외국어}건이 한국어로 오지 않았어요.`] : []),
  ];
  const 끝줄 = [...(새것.length && 뺀수 ? [`앞서 바로 알려 드린 상담 ${뺀수}건은 뺐어요.`] : []), ...고장, `모두 보기 ${기록주소}`];
  const 답할수 = 새것.filter((x) => x.level === 'reply').length;
  return {
    실린: 아직.map((x) => x.id),
    이벤트: !새것.length && !고장.length ? null : {
      id: 'ai-consult', kind: 'ai_consult', needs_attention: true, notify: true,
      title: `${새것.length ? `새 AI 상담 ${새것.length}건` : 'AI 상담원에게 확인할 것이 있어요'}${답할수 ? `, 그중 답할 상담 ${답할수}건` : ''}${못읽은날 ? ` (${못읽은날}일 치는 읽지 못했어요)` : ''}`,
      detail: 글짓기(새것, 끝줄, { 상한: 짧은글상한, 요약폭들: [160, 90, 60] }),
      longDetail: 글짓기(새것, 끝줄, { 상한: 긴글상한, 요약폭들: [500, 300, 200, 140, 90] }),
    },
  };
}

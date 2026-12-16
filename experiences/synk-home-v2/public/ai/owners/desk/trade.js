const MAX_QTY = 100000;
const MAX_UNIT_PRICE = 100000000;
const MAX_MONEY = 1000000000;
const MAX_QUOTE_ROWS = 30;
const MAX_LEADS = 200;
const MAX_CSV_BATCH = 50;
const MAX_CASH_DAYS = 1500;
const LEAD_TYPES = ['미회신 견적', '미응답 문의', '재주문 예정'];

function cleanText(raw, maxLen = 100) {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function makeId(prefix) {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${stamp}_${rand}`;
}

function parseSafeInt(raw, { min = 0, max = MAX_MONEY, allowEmpty = false } = {}) {
  const cleaned = String(raw ?? '').trim().replace(/,/g, '');
  if (cleaned === '') {
    return allowEmpty
      ? { empty: true, ok: true, value: null }
      : { empty: true, ok: false, value: null };
  }
  if (!/^\d+$/.test(cleaned)) {
    return { empty: false, ok: false, value: null };
  }
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return { empty: false, ok: false, value: null };
  }
  return { empty: false, ok: true, value: num };
}

function isValidDateStr(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const parts = str.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function addDaysStr(dateStr, days) {
  if (!isValidDateStr(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function koreaNowHHMM() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(new Date());
    const hVal = parts.find((p) => p.type === 'hour')?.value || '09';
    const mVal = parts.find((p) => p.type === 'minute')?.value || '00';
    const hh = hVal === '24' ? '00' : hVal;
    return `${hh}:${mVal}`;
  } catch {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
}

function parseHHMM(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d{2}:\d{2}$/.test(text)) return null;
  const [h, m] = text.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return { text, minutes: h * 60 + m, h, m };
}

function formatTimeKor(parsed) {
  if (!parsed) return '';
  return `${String(parsed.h).padStart(2, '0')}시 ${String(parsed.m).padStart(2, '0')}분`;
}

function formatMonthKor(ym) {
  if (typeof ym !== 'string' || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-');
  return `${y}년 ${Number(m)}월`;
}

function hasPersonalContact(text) {
  const s = String(text ?? '');
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s)) return true;
  if (/\d{6}-[1-4]\d{6}/.test(s)) return true;
  const normalized = s.replace(
    /(^|[^\d])(?:\+\s*82|00\d{0,3}\s*82|82)[\s.()-]*0?[\s.()-]*((?:1[016789]|2|[3-6][1-5]|70|50\d)(?:[\s.()-]*\d){7,8})/g,
    (_, pre, body) => `${pre}0${body}`
  );
  const digits = normalized.replace(/[^\d]/g, '');
  if (/01[016789]\d{7,8}/.test(digits)) return true;
  if (/0(?:2|[3-6][1-5]|70|50\d)\d{7,8}/.test(digits)) return true;
  return false;
}

function getProfile(ctx) {
  const raw = ctx && ctx.state && typeof ctx.state.profile === 'object' && ctx.state.profile
    ? ctx.state.profile
    : {};
  return {
    shop: cleanText(raw.shop, 40),
    industry: cleanText(raw.industry, 40),
    hours: cleanText(raw.hours, 200),
    service: cleanText(raw.service, 240),
    price: cleanText(raw.price, 60),
    tone: cleanText(raw.tone, 40),
    region: cleanText(raw.region, 40),
    rules: cleanText(raw.rules, 800)
  };
}

function detectToneMode(tone) {
  if (/간결|짧|담백|명확|단정/.test(tone)) return 'concise';
  if (/친근|따뜻|다정|부드|밝/.test(tone)) return 'warm';
  return 'polite';
}

function buildGreeting(profile) {
  const target = '';
  const mode = detectToneMode(profile.tone);
  if (profile.shop) {
    if (mode === 'warm') return `안녕하세요. ${target}반갑게 인사드리는 ${profile.shop}입니다.`;
    if (mode === 'concise') return `안녕하세요. ${target}${profile.shop}입니다.`;
    return `안녕하세요. ${target}${profile.shop}에서 안내드립니다.`;
  }
  if (mode === 'warm') return `안녕하세요. ${target}문의 주셔서 진심으로 감사합니다.`;
  if (mode === 'concise') return `안녕하세요. ${target}문의 내용 확인했습니다.`;
  return `안녕하세요. ${target}문의 주셔서 감사합니다.`;
}

function buildClosing(profile) {
  const mode = detectToneMode(profile.tone);
  const hoursLine = profile.hours ? ` 영업시간은 ${profile.hours}입니다.` : '';
  if (mode === 'warm') return `편하실 때 답장 주시면 정성껏 챙겨드리겠습니다.${hoursLine} 좋은 하루 보내세요.`;
  if (mode === 'concise') return `확인 후 답장 부탁드립니다.${hoursLine} 감사합니다.`;
  return `천천히 확인해 보시고 편하실 때 답장 부탁드립니다.${hoursLine} 감사합니다.`;
}

function buildProfilePromptBlock(profile) {
  const lines = [];
  if (profile.shop) lines.push(`가게 이름 ${profile.shop}`);
  if (profile.industry) lines.push(`업종 ${profile.industry}`);
  if (profile.service) lines.push(`주요 상품 및 서비스 ${profile.service}`);
  if (profile.region) lines.push(`지역 ${profile.region}`);
  if (profile.hours) lines.push(`영업시간 ${profile.hours}`);
  if (profile.tone) lines.push(`희망 말투 ${profile.tone}`);
  if (profile.rules) lines.push(`가게 운영 원칙 ${profile.rules}`);
  return lines.length > 0 ? lines.join('\n') : '등록된 가게 기본 정보 없음';
}

function copyTextSafe(ctx, checkAlive, text, toastMsg, onError) {
  let out;
  try {
    out = ctx.copy(text);
  } catch {
    if (checkAlive()) onError('복사에 실패했습니다. 화면의 문구를 직접 복사해 주세요.');
    return;
  }
  Promise.resolve(out)
    .then((res) => {
      if (!checkAlive()) return;
      if (res === false) {
        onError('복사에 실패했습니다. 화면의 문구를 직접 복사해 주세요.');
        return;
      }
      ctx.toast(toastMsg);
    })
    .catch(() => {
      if (checkAlive()) onError('복사에 실패했습니다. 화면의 문구를 직접 복사해 주세요.');
    });
}

function normalizeLeadRecord(item) {
  if (!item || typeof item !== 'object') return null;
  const alias = cleanText(item.alias, 40);
  const type = LEAD_TYPES.includes(item.type) ? item.type : null;
  const createdAt = isValidDateStr(item.createdAt) ? item.createdAt : null;
  const followUpAt = isValidDateStr(item.followUpAt) ? item.followUpAt : null;
  if (!alias || !type || !createdAt || !followUpAt) return null;
  let amount = null;
  if (item.amount !== null && item.amount !== undefined && item.amount !== '') {
    const parsed = parseSafeInt(item.amount, { min: 0, max: MAX_MONEY });
    if (parsed.ok) amount = parsed.value;
  }
  return {
    id: cleanText(item.id, 60) || makeId('ld'),
    alias,
    type,
    createdAt,
    followUpAt,
    amount,
    excluded: Boolean(item.excluded),
    resolved: Boolean(item.resolved)
  };
}

function readRealLeads(ctx) {
  const raw = ctx && ctx.state && Array.isArray(ctx.state.leads) ? ctx.state.leads : [];
  const list = [];
  for (let i = 0; i < raw.length && list.length < MAX_LEADS; i += 1) {
    const norm = normalizeLeadRecord(raw[i]);
    if (norm) list.push(norm);
  }
  return list;
}

function leadDupKey(item) {
  const aliasKey = cleanText(item.alias, 40).toLowerCase();
  return `${aliasKey}|${item.type}|${item.followUpAt}`;
}

function normalizeCashRecord(item) {
  if (!item || typeof item !== 'object') return null;
  const date = isValidDateStr(item.date) ? item.date : null;
  if (!date) return null;
  const salesParsed = parseSafeInt(item.sales, { min: 0, max: MAX_MONEY });
  const expParsed = parseSafeInt(item.expense, { min: 0, max: MAX_MONEY });
  if (!salesParsed.ok || !expParsed.ok) return null;
  const category = cleanText(item.category, 40);
  return {
    date,
    sales: salesParsed.value,
    expense: expParsed.value,
    category: hasPersonalContact(category) ? '' : category
  };
}

function readRealCash(ctx) {
  const raw = ctx && ctx.state && Array.isArray(ctx.state.cash) ? ctx.state.cash : [];
  const map = new Map();
  for (let i = 0; i < raw.length && map.size < MAX_CASH_DAYS; i += 1) {
    const norm = normalizeCashRecord(raw[i]);
    if (norm) map.set(norm.date, norm);
  }
  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

function renderProfileHint(ctx, profile) {
  if (profile.shop) {
    const parts = [profile.shop];
    if (profile.industry) parts.push(profile.industry);
    if (profile.tone) parts.push(`${profile.tone} 말투 반영`);
    return `<p class="muted">${ctx.esc(parts.join(' / '))}</p>`;
  }
  return `<p class="muted">가게 이름과 말투를 설정하면 안내 문구에 바로 반영됩니다. <button type="button" class="link" data-action="go-profile">가게 정보 입력하기</button></p>`;
}

function bindProfileLink(root, ctx) {
  const btn = root.querySelector('[data-action="go-profile"]');
  if (btn) {
    btn.addEventListener('click', () => {
      ctx.go('profile');
    });
  }
}

export function order(ctx) {
  const root = ctx.root;
  const profile = getProfile(ctx);
  const itemHint = profile.service || (profile.industry ? `${profile.industry} 주문` : '예 하루 도시락');

  root.innerHTML = `
    <h2>오늘 주문 더 받아도 될까요</h2>
    <p class="lead">당일 생산량과 마감 시각을 기준으로 신규 주문 접수 가능 여부를 계산하고 고객 답장을 준비합니다.</p>
    <div class="actions">
      <button type="button" data-action="fill-sample">예시 채우기</button>
      <button type="button" data-action="reset-form">새로 쓰기</button>
    </div>
    <p class="note" data-role="sample-note" hidden>예시 자료를 보고 있습니다. 하루 도시락 30개 생산, 확정 22개, 신규 요청 12개, 문의 09시 30분, 마감 10시 00분 기준입니다. 실제 확인은 새로 쓰기를 눌러 입력해 주세요.</p>
    ${renderProfileHint(ctx, profile)}
    <div class="split">
      <section class="stack">
        <h2>수량과 시각</h2>
        <label for="ord-item">품목 이름 (선택)
          <input id="ord-item" type="text" maxlength="40" placeholder="${ctx.esc(itemHint)}">
        </label>
        <div class="pair">
          <label for="ord-cap">당일 생산량 (개)
            <input id="ord-cap" type="number" min="0" max="${MAX_QTY}" step="1" inputmode="numeric" placeholder="직접 입력">
          </label>
          <label for="ord-conf">현재 확정 수량 (개)
            <input id="ord-conf" type="number" min="0" max="${MAX_QTY}" step="1" inputmode="numeric" placeholder="직접 입력">
          </label>
        </div>
        <label for="ord-req">신규 요청 개수 (개)
          <input id="ord-req" type="number" min="1" max="${MAX_QTY}" step="1" inputmode="numeric" placeholder="1개 이상 입력">
        </label>
        <div class="pair">
          <label for="ord-cutoff">마감 시간
            <input id="ord-cutoff" type="time">
          </label>
          <label for="ord-inquired">문의 받은 시각 (한국 현재 기본)
            <input id="ord-inquired" type="time">
          </label>
        </div>
        <p class="muted">마감 시각 정각부터는 남은 수량이 있어도 마감 기준을 먼저 적용합니다.</p>
        <p class="error" data-role="error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" data-action="check">가능 여부 확인</button>
        </div>
      </section>
      <section class="result stack">
        <h2>판정과 답장</h2>
        <p class="muted" data-role="empty-guide">수량과 시각을 입력한 뒤 가능 여부 확인을 누르면 계산 결과와 예약 미확정 안내 문구가 표시됩니다.</p>
        <div class="stack" data-role="result-box" hidden>
          <p class="big" data-role="verdict"></p>
          <p class="note" data-role="summary"></p>
          <div class="stack" data-role="metrics"></div>
          <h3>고객 답장 초안 (예약 확정 전 안내)</h3>
          <div class="output" data-role="reply-text"></div>
          <div class="actions">
            <button type="button" class="primary" data-action="copy-reply">고객 답장 복사</button>
          </div>
          <div data-role="ai-box"></div>
        </div>
      </section>
    </div>
  `;

  bindProfileLink(root, ctx);

  const elItem = root.querySelector('#ord-item');
  const elCap = root.querySelector('#ord-cap');
  const elConf = root.querySelector('#ord-conf');
  const elReq = root.querySelector('#ord-req');
  const elCutoff = root.querySelector('#ord-cutoff');
  const elInquired = root.querySelector('#ord-inquired');
  const elSampleNote = root.querySelector('[data-role="sample-note"]');
  const elError = root.querySelector('[data-role="error"]');
  const elEmpty = root.querySelector('[data-role="empty-guide"]');
  const elResultBox = root.querySelector('[data-role="result-box"]');
  const elVerdict = root.querySelector('[data-role="verdict"]');
  const elSummary = root.querySelector('[data-role="summary"]');
  const elMetrics = root.querySelector('[data-role="metrics"]');
  const elReply = root.querySelector('[data-role="reply-text"]');
  const elAiBox = root.querySelector('[data-role="ai-box"]');

  let opSeq = 0;
  let currentReply = '';
  elInquired.value = koreaNowHHMM();

  function showError(msg) {
    elError.textContent = msg;
    elError.hidden = false;
  }

  function clearResult() {
    opSeq += 1;
    currentReply = '';
    elError.hidden = true;
    elError.textContent = '';
    elResultBox.hidden = true;
    elEmpty.hidden = false;
    elMetrics.replaceChildren();
    elAiBox.replaceChildren();
  }

  function evaluateOrder() {
    clearResult();
    const itemName = cleanText(elItem.value, 40);
    const capRes = parseSafeInt(elCap.value, { min: 0, max: MAX_QTY });
    if (!capRes.ok) {
      showError(capRes.empty ? '당일 생산량을 입력해 주세요.' : `당일 생산량은 0부터 ${MAX_QTY.toLocaleString('ko-KR')} 사이의 정수로 입력해 주세요.`);
      return;
    }
    const confRes = parseSafeInt(elConf.value, { min: 0, max: MAX_QTY });
    if (!confRes.ok) {
      showError(confRes.empty ? '현재 확정 수량을 입력해 주세요. 확정 건이 없으면 0을 입력해 주세요.' : `현재 확정 수량은 0부터 ${MAX_QTY.toLocaleString('ko-KR')} 사이의 정수로 입력해 주세요.`);
      return;
    }
    const reqRes = parseSafeInt(elReq.value, { min: 1, max: MAX_QTY });
    if (!reqRes.ok) {
      showError(reqRes.empty ? '신규 요청 개수를 입력해 주세요.' : `신규 요청 개수는 1부터 ${MAX_QTY.toLocaleString('ko-KR')} 사이의 정수로 입력해 주세요.`);
      return;
    }
    const cutoff = parseHHMM(elCutoff.value);
    if (!cutoff) {
      showError('마감 시간을 정확히 선택해 주세요.');
      return;
    }
    const inquired = parseHHMM(elInquired.value);
    if (!inquired) {
      showError('문의 받은 시각을 정확히 선택해 주세요.');
      return;
    }

    const cap = capRes.value;
    const conf = confRes.value;
    const req = reqRes.value;
    const isClosedByTime = inquired.minutes >= cutoff.minutes;
    const remaining = Math.max(0, cap - conf);
    const existingOverbook = Math.max(0, conf - cap);
    const totalNeeded = conf + req;
    const totalShortage = Math.max(0, totalNeeded - cap);
    const newRequestOverflow = existingOverbook > 0 ? req : Math.max(0, req - remaining);
    const afterAcceptRemain = Math.max(0, remaining - req);

    const subjectLabel = itemName || profile.service || '문의 주신 상품';
    const cutoffKor = formatTimeKor(cutoff);
    const inquiredKor = formatTimeKor(inquired);
    const greet = buildGreeting(profile);
    const close = buildClosing(profile);
    const rulesSentence = profile.rules ? ` ${profile.rules}` : '';

    let verdict = '';
    let summary = '';
    let reply = '';

    if (isClosedByTime) {
      verdict = '접수 마감 (마감 시각 경과)';
      summary = `문의 시각(${inquiredKor})이 마감 시각(${cutoffKor}) 정각 또는 이후이므로 남은 수량과 관계없이 당일 접수를 마감합니다.`;
      reply = `${greet}\n${subjectLabel} ${req}개 문의를 확인했습니다.\n아쉽게도 당일 주문 마감 시각인 ${cutoffKor}이 지나 오늘 준비분으로는 예약 접수가 어렵습니다.\n현재 예약이 확정된 상태가 아니오니, 다른 날짜로 이용을 원하시면 희망 날짜를 알려주시면 가능 여부를 다시 확인해 안내드리겠습니다.\n${close}`;
    } else if (existingOverbook > 0) {
      verdict = '접수 불가 (기존 과예약 상태)';
      summary = `이미 확정 수량이 생산량보다 ${existingOverbook}개 많은 과예약 상태입니다. 신규 요청 ${req}개를 더하면 총 ${totalShortage}개가 부족합니다.`;
      reply = `${greet}\n${subjectLabel} ${req}개 문의를 확인했습니다.\n오늘 준비한 수량이 모두 마감되어 당일 추가 예약 접수가 어렵습니다.\n현재 예약은 확정되지 않았으며, 다른 날짜로 주문 가능 여부를 확인해 드릴 수 있으니 희망 일정을 편히 알려주세요.\n${close}`;
    } else if (remaining === 0) {
      verdict = '접수 불가 (당일 준비 수량 소진)';
      summary = `마감 시각(${cutoffKor}) 전이지만 당일 생산량 ${cap}개가 모두 확정되어 남은 수량이 0개입니다.`;
      reply = `${greet}\n${subjectLabel} ${req}개 문의를 확인했습니다.\n오늘 준비된 수량이 모두 소진되어 당일 예약 진행이 어렵습니다.\n현재 예약이 확정된 상태는 아니며, 다른 날짜로 이용을 원하시면 일정을 확인해 다시 안내드리겠습니다.\n${close}`;
    } else if (req > remaining) {
      verdict = `일부만 가능 (최대 ${remaining}개, ${newRequestOverflow}개 초과)`;
      summary = `현재 남은 수량은 ${remaining}개입니다. 요청하신 ${req}개를 모두 받으면 ${newRequestOverflow}개 과예약이 발생하므로 ${remaining}개 이하로만 조율해야 합니다.`;
      reply = `${greet}\n${subjectLabel} ${req}개 문의 감사합니다.\n현재 오늘 준비 가능한 남은 수량이 ${remaining}개여서 요청하신 수량 중 ${newRequestOverflow}개는 당일 준비가 어렵습니다.\n아직 예약이 확정된 상태는 아니며, ${remaining}개로 수량 조정을 원하시거나 다른 날짜로 예약을 원하시면 답장 부탁드립니다. 확인 후 최종 가능 여부를 안내드리겠습니다.${rulesSentence}\n${close}`;
    } else {
      verdict = `접수 진행 가능 (반영 후 ${afterAcceptRemain}개 남음)`;
      summary = `마감 시각(${cutoffKor}) 이전 문의이며 남은 수량 ${remaining}개 안에서 ${req}개 모두 준비할 수 있습니다.`;
      reply = `${greet}\n${subjectLabel} ${req}개 문의 감사합니다.\n현재 당일 준비 가능 수량이 남아 있어 ${req}개 준비가 가능합니다.\n다만 이 안내만으로는 아직 예약이 최종 확정되지 않았습니다. 희망 수령 시각과 주문자 확인이 완료되면 최종 확정을 도와드리겠으니 진행 원하시면 답장 부탁드립니다.${rulesSentence}\n${close}`;
    }

    const metricRows = [
      `당일 생산량 ${cap}개 / 현재 확정 ${conf}개 / 현재 남은 수량 ${remaining}개`,
      `신규 요청 ${req}개 반영 시 총 필요 수량 ${totalNeeded}개`,
      existingOverbook > 0
        ? `과예약 차이 안내 이미 기존 확정분에서 ${existingOverbook}개 과예약이 발생했고 이번 요청까지 합치면 총 ${totalShortage}개 부족`
        : totalShortage > 0
          ? `초과 및 과예약 차이 현재는 과예약이 아니나(${remaining}개 여유) 전량 수락 시 ${totalShortage}개 과예약 발생`
          : `초과 및 과예약 없음 (이번 주문 반영 후 ${afterAcceptRemain}개 여유)`,
      `시각 기준 마감 ${cutoffKor} / 문의 ${inquiredKor} (${isClosedByTime ? '마감 시각 경과로 마감 우선 적용' : '마감 전 문의'})`
    ];

    metricRows.forEach((line) => {
      const div = document.createElement('div');
      div.className = 'item';
      div.textContent = line;
      elMetrics.appendChild(div);
    });

    currentReply = reply;
    elVerdict.textContent = verdict;
    elSummary.textContent = summary;
    elReply.textContent = reply;
    elEmpty.hidden = true;
    elResultBox.hidden = false;

    const aiPrompt = [
      '아래 확정된 주문 판정 사실과 가게 정보를 바탕으로 고객에게 보낼 한국어 존댓말 답장을 자연스럽게 다듬어 주세요.',
      '수량이나 시각 같은 숫자와 가능 여부 판정은 절대 변경하거나 새로 계산하지 마세요.',
      '어떤 경우에도 예약을 확정했다고 단정하지 말고 최종 확인 절차가 남았음을 친절하게 안내해 주세요.',
      '',
      '[가게 정보]',
      buildProfilePromptBlock(profile),
      '',
      '[확정된 판정 사실]',
      `품목 ${subjectLabel}`,
      `판정 ${verdict}`,
      `당일 생산량 ${cap}개, 확정 수량 ${conf}개, 현재 남은 수량 ${remaining}개, 신규 요청 ${req}개`,
      `마감 시각 ${cutoffKor}, 문의 시각 ${inquiredKor}`,
      '',
      '[초안 문구]',
      reply
    ].join('\n');

    ctx.ai(elAiBox, aiPrompt);
  }

  [elItem, elCap, elConf, elReq, elCutoff, elInquired].forEach((input) => {
    input.addEventListener('input', clearResult);
    input.addEventListener('change', clearResult);
  });

  root.querySelector('[data-action="check"]').addEventListener('click', evaluateOrder);

  root.querySelector('[data-action="fill-sample"]').addEventListener('click', () => {
    elSampleNote.hidden = false;
    elItem.value = '하루 도시락';
    elCap.value = '30';
    elConf.value = '22';
    elReq.value = '12';
    elInquired.value = '09:30';
    elCutoff.value = '10:00';
    evaluateOrder();
  });

  root.querySelector('[data-action="reset-form"]').addEventListener('click', () => {
    elSampleNote.hidden = true;
    elItem.value = '';
    elCap.value = '';
    elConf.value = '';
    elReq.value = '';
    elCutoff.value = '';
    elInquired.value = koreaNowHHMM();
    clearResult();
  });

  root.querySelector('[data-action="copy-reply"]').addEventListener('click', () => {
    if (!currentReply) return;
    const seq = opSeq;
    copyTextSafe(
      ctx,
      () => root.isConnected && seq === opSeq,
      currentReply,
      '고객 답장을 복사했습니다.',
      showError
    );
  });
}

export function leads(ctx) {
  const root = ctx.root;
  const profile = getProfile(ctx);
  let isSample = false;
  let sampleLeads = [];
  let opSeq = 0;
  let activeDraftId = '';
  let activeDraftText = '';

  root.innerHTML = `
    <h2>다시 연락할 손님 챙기기</h2>
    <p class="lead">미회신 견적과 미응답 문의, 재주문 예정 건을 날짜순으로 챙겨 놓친 매출을 다시 연결합니다.</p>
    <div class="actions">
      <button type="button" data-action="show-sample">예시 보기</button>
      <button type="button" data-action="reset-real">새로 쓰기</button>
      <button type="button" data-action="toggle-csv">일괄 붙여넣기 열기</button>
    </div>
    <p class="note" data-role="sample-note" hidden>예시 목록 화면입니다. 실제 저장된 고객 별칭 목록과 섞이지 않으며 저장이나 삭제가 반영되지 않습니다. 실제 업무로 돌아가려면 새로 쓰기를 눌러 주세요.</p>
    ${renderProfileHint(ctx, profile)}
    <div class="split">
      <section class="stack">
        <h2>확인할 손님 등록</h2>
        <label for="ld-alias">연락처 없는 고객 별칭
          <input id="ld-alias" type="text" maxlength="40" placeholder="예 단체 도시락 김님, 3층 학원 간식 문의">
        </label>
        <p class="muted">전화번호나 이메일 같은 개인정보는 입력하지 마세요.</p>
        <div class="pair">
          <label for="ld-type">유형 선택
            <select id="ld-type">
              <option value="미회신 견적">미회신 견적</option>
              <option value="미응답 문의">미응답 문의</option>
              <option value="재주문 예정">재주문 예정</option>
            </select>
          </label>
          <label for="ld-amount">예상 금액 (원, 선택)
            <input id="ld-amount" type="number" min="1" max="${MAX_MONEY}" step="1" inputmode="numeric" placeholder="없으면 비움">
          </label>
        </div>
        <div class="pair">
          <label for="ld-created">발생일
            <input id="ld-created" type="date">
          </label>
          <label for="ld-follow">다시 확인할 날짜
            <input id="ld-follow" type="date">
          </label>
        </div>
        <div class="row">
          <label class="row" for="ld-excluded">
            <input id="ld-excluded" type="checkbox">
            <span>연락 제외 (안내 문구 생성 금지)</span>
          </label>
          <label class="row" for="ld-resolved">
            <input id="ld-resolved" type="checkbox">
            <span>해결 완료 상태로 저장</span>
          </label>
        </div>
        <p class="error" data-role="form-error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" data-action="add-lead">내역 저장</button>
        </div>

        <div class="stack" data-role="csv-panel" hidden>
          <h3>쉼표 구분 텍스트 일괄 붙여넣기</h3>
          <p class="note">한 줄에 한 건씩 쉼표로 구분해 붙여넣으세요. 큰따옴표는 사용할 수 없으며 한 줄이라도 형식이 틀리거나 중복되면 전체 등록이 차단됩니다. 금액과 연락제외는 비워둘 수 있습니다.</p>
          <div class="output" data-role="csv-example"></div>
          <label for="ld-csv">일괄 입력 텍스트 (한 번에 최대 ${MAX_CSV_BATCH}건)
            <textarea id="ld-csv" rows="5" placeholder="별칭,유형,발생일,재확인일,금액,연락제외"></textarea>
          </label>
          <p class="error" data-role="csv-error" hidden></p>
          <div class="actions">
            <button type="button" class="primary" data-action="import-csv">검증 후 일괄 저장</button>
          </div>
        </div>
      </section>

      <section class="result stack">
        <h2>연락할 날과 안부 글</h2>
        <div class="note" data-role="summary-bar"></div>
        <div class="stack" data-role="draft-panel" hidden>
          <h3 data-role="draft-title">선택한 내역 안내 초안</h3>
          <div class="output" data-role="draft-output"></div>
          <div class="actions">
            <button type="button" class="primary" data-action="copy-draft">이 초안 복사</button>
            <button type="button" data-action="close-draft">초안 닫기</button>
          </div>
          <div data-role="ai-box"></div>
        </div>
        <div class="stack" data-role="lists-box"></div>
      </section>
    </div>
  `;

  bindProfileLink(root, ctx);

  const elAlias = root.querySelector('#ld-alias');
  const elType = root.querySelector('#ld-type');
  const elAmount = root.querySelector('#ld-amount');
  const elCreated = root.querySelector('#ld-created');
  const elFollow = root.querySelector('#ld-follow');
  const elExcluded = root.querySelector('#ld-excluded');
  const elResolved = root.querySelector('#ld-resolved');
  const elFormErr = root.querySelector('[data-role="form-error"]');
  const elSampleNote = root.querySelector('[data-role="sample-note"]');
  const elCsvBtn = root.querySelector('[data-action="toggle-csv"]');
  const elCsvPanel = root.querySelector('[data-role="csv-panel"]');
  const elCsvExample = root.querySelector('[data-role="csv-example"]');
  const elCsvInput = root.querySelector('#ld-csv');
  const elCsvErr = root.querySelector('[data-role="csv-error"]');
  const elSummaryBar = root.querySelector('[data-role="summary-bar"]');
  const elDraftPanel = root.querySelector('[data-role="draft-panel"]');
  const elDraftTitle = root.querySelector('[data-role="draft-title"]');
  const elDraftOutput = root.querySelector('[data-role="draft-output"]');
  const elAiBox = root.querySelector('[data-role="ai-box"]');
  const elListsBox = root.querySelector('[data-role="lists-box"]');

  const initToday = ctx.today();
  elCreated.value = initToday;
  elCsvExample.textContent = [
    '별칭,유형,발생일,재확인일,금액,연락제외',
    `세미나 도시락 박님,미회신 견적,${addDaysStr(initToday, -3)},${initToday},180000,아니오`,
    `답례품 세트 최님,미응답 문의,${addDaysStr(initToday, -1)},${addDaysStr(initToday, 1)},,아니오`,
    `월간 간식 정님,재주문 예정,${addDaysStr(initToday, -14)},${addDaysStr(initToday, 5)},95000,제외`
  ].join('\n');

  function showFormError(msg) {
    elFormErr.textContent = msg;
    elFormErr.hidden = false;
  }

  function clearFormError() {
    elFormErr.hidden = true;
    elFormErr.textContent = '';
  }

  function showCsvError(msg) {
    elCsvErr.textContent = msg;
    elCsvErr.hidden = false;
  }

  function clearCsvError() {
    elCsvErr.hidden = true;
    elCsvErr.textContent = '';
  }

  function clearDraft() {
    opSeq += 1;
    activeDraftId = '';
    activeDraftText = '';
    elDraftPanel.hidden = true;
    elDraftOutput.textContent = '';
    elAiBox.replaceChildren();
  }

  function getActiveList() {
    return isSample ? sampleLeads : readRealLeads(ctx);
  }

  function buildLeadDraft(item) {
    if (item.excluded) return '';
    const greet = buildGreeting(profile);
    const close = buildClosing(profile);
    const servicePhrase = profile.service ? ` (${profile.service})` : '';

    if (item.type === '미회신 견적') {
      return `${greet}\n지난 ${item.createdAt}에 요청 주셨던 견적${servicePhrase} 관련하여 일정이나 수량 조정이 필요하신지 여쭙고자 연락드렸습니다. 구성을 바꾸시거나 예산을 조율하셔도 괜찮으니 필요하신 점 있으면 편히 말씀해 주세요.\n${close}`;
    }
    if (item.type === '미응답 문의') {
      return `${greet}\n지난 ${item.createdAt}에 남겨 주신 문의${servicePhrase}와 관련해 추가로 궁금하신 점이 있으신지 확인차 안내드립니다. 이용 일정이나 구성 안내가 더 필요하시면 언제든 편하게 알려주세요.\n${close}`;
    }
    return `${greet}\n늘 찾아 주셔서 감사합니다. 이전에 이용하셨던 주문${servicePhrase}과 관련해 희망하시는 다음 주문 일정이 있으실지 확인차 인사드립니다. 필요한 날짜와 수량을 알려주시면 정성껏 준비 가능 여부를 확인해 드리겠습니다.\n${close}`;
  }

  function openDraftForLead(item, copyImmediately) {
    if (item.excluded) {
      clearDraft();
      showFormError('연락 제외로 설정된 내역은 연락 문구를 만들거나 복사할 수 없습니다.');
      return;
    }
    clearFormError();
    const draft = buildLeadDraft(item);
    opSeq += 1;
    const seq = opSeq;
    activeDraftId = item.id;
    activeDraftText = draft;
    elDraftTitle.textContent = `${item.alias} (${item.type}) 안내 초안`;
    elDraftOutput.textContent = draft;
    elDraftPanel.hidden = false;

    const prompt = [
      '아래 고객 확인 내역과 가게 정보를 바탕으로 부담스럽지 않고 정중한 한국어 안부 및 확인 메시지를 다듬어 주세요.',
      '금액이 있는 경우 숫자를 절대 임의로 바꾸지 말고, 예약을 일방적으로 확정하지 마세요.',
      '',
      '[가게 정보]',
      buildProfilePromptBlock(profile),
      '',
      '[내역 정보]',
      `고객 별칭 ${item.alias}`,
      `유형 ${item.type}`,
      `발생일 ${item.createdAt}`,
      `재확인 예정일 ${item.followUpAt}`,
      item.amount !== null ? `예상 금액 ${ctx.money(item.amount)}` : '예상 금액 미입력',
      '',
      '[기본 초안]',
      draft
    ].join('\n');

    ctx.ai(elAiBox, prompt);

    if (copyImmediately) {
      copyTextSafe(
        ctx,
        () => root.isConnected && seq === opSeq,
        draft,
        '안내 초안을 복사했습니다.',
        showFormError
      );
    }
  }

  function saveRealLeads(nextList, toastMsg) {
    if (isSample) {
      showFormError('예시 화면에서는 저장이나 변경을 할 수 없습니다. 새로 쓰기를 눌러 실제 내역을 관리해 주세요.');
      return false;
    }
    const ok = ctx.save({ leads: nextList });
    if (!ok) {
      showFormError('내역 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      return false;
    }
    if (toastMsg) ctx.toast(toastMsg);
    return true;
  }

  function renderLeadCard(item, todayStr) {
    const row = document.createElement('div');
    row.className = 'item stack';

    const top = document.createElement('div');
    top.className = 'row';
    const title = document.createElement('strong');
    title.textContent = `${item.alias} (${item.type})`;
    top.appendChild(title);

    const statusBadge = document.createElement('span');
    statusBadge.className = 'muted';
    const statusParts = [];
    if (item.resolved) {
      statusParts.push('해결 완료');
    } else if (item.followUpAt < todayStr) {
      statusParts.push('기한 경과 우선 확인');
    } else if (item.followUpAt === todayStr) {
      statusParts.push('오늘 확인');
    } else {
      statusParts.push('확인 예정');
    }
    if (item.excluded) statusParts.push('연락 제외');
    statusBadge.textContent = statusParts.join(' / ');
    top.appendChild(statusBadge);
    row.appendChild(top);

    const meta = document.createElement('p');
    meta.className = 'muted';
    const amountText = item.amount !== null ? `예상 금액 ${ctx.money(item.amount)}` : '금액 미입력';
    meta.textContent = `재확인일 ${item.followUpAt} / 발생일 ${item.createdAt} / ${amountText}`;
    row.appendChild(meta);

    if (item.excluded) {
      const exNote = document.createElement('p');
      exNote.className = 'muted';
      exNote.textContent = '연락 제외 대상이므로 연락 문구를 생성하거나 복사하지 않습니다.';
      row.appendChild(exNote);
    }

    const actions = document.createElement('div');
    actions.className = 'actions';

    if (!item.excluded) {
      const btnCopy = document.createElement('button');
      btnCopy.type = 'button';
      btnCopy.textContent = '초안 보기 및 복사';
      btnCopy.addEventListener('click', () => openDraftForLead(item, true));
      actions.appendChild(btnCopy);
    }

    const btnResolve = document.createElement('button');
    btnResolve.type = 'button';
    btnResolve.textContent = item.resolved ? '다시 열기' : '해결 완료';
    btnResolve.addEventListener('click', () => {
      if (isSample) {
        showFormError('예시 화면에서는 상태를 저장할 수 없습니다. 새로 쓰기를 눌러 주세요.');
        return;
      }
      const next = readRealLeads(ctx).map((entry) => (
        entry.id === item.id ? { ...entry, resolved: !entry.resolved } : entry
      ));
      if (saveRealLeads(next, item.resolved ? '확인 할 일로 다시 열었습니다.' : '해결 완료로 표시했습니다.')) {
        renderLists();
      }
    });
    actions.appendChild(btnResolve);

    const btnExclude = document.createElement('button');
    btnExclude.type = 'button';
    btnExclude.textContent = item.excluded ? '연락 제외 해제' : '연락 제외';
    btnExclude.addEventListener('click', () => {
      if (isSample) {
        showFormError('예시 화면에서는 상태를 저장할 수 없습니다. 새로 쓰기를 눌러 주세요.');
        return;
      }
      const nextExcluded = !item.excluded;
      const next = readRealLeads(ctx).map((entry) => (
        entry.id === item.id ? { ...entry, excluded: nextExcluded } : entry
      ));
      if (saveRealLeads(next, nextExcluded ? '연락 제외로 전환했습니다.' : '연락 제외를 해제했습니다.')) {
        if (nextExcluded && activeDraftId === item.id) clearDraft();
        renderLists();
      }
    });
    actions.appendChild(btnExclude);

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.textContent = '삭제';
    btnDelete.addEventListener('click', () => {
      if (isSample) {
        showFormError('예시 화면에서는 삭제할 수 없습니다. 새로 쓰기를 눌러 주세요.');
        return;
      }
      const next = readRealLeads(ctx).filter((entry) => entry.id !== item.id);
      if (saveRealLeads(next, '내역을 삭제했습니다.')) {
        if (activeDraftId === item.id) clearDraft();
        renderLists();
      }
    });
    actions.appendChild(btnDelete);

    row.appendChild(actions);
    return row;
  }

  function appendGroup(titleText, emptyText, items, todayStr) {
    const wrap = document.createElement('div');
    wrap.className = 'stack';
    const heading = document.createElement('h3');
    heading.textContent = `${titleText} (${items.length}건)`;
    wrap.appendChild(heading);

    if (items.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = emptyText;
      wrap.appendChild(p);
    } else {
      items.forEach((item) => {
        wrap.appendChild(renderLeadCard(item, todayStr));
      });
    }
    elListsBox.appendChild(wrap);
  }

  function renderLists() {
    const todayStr = ctx.today();
    const list = getActiveList();

    if (activeDraftId) {
      const found = list.find((it) => it.id === activeDraftId);
      if (!found || found.excluded) clearDraft();
    }

    const byDateAsc = (a, b) => (
      a.followUpAt.localeCompare(b.followUpAt)
      || Number(a.excluded) - Number(b.excluded)
      || a.createdAt.localeCompare(b.createdAt)
      || a.alias.localeCompare(b.alias, 'ko')
    );

    const dueNow = list.filter((it) => !it.resolved && it.followUpAt <= todayStr).sort(byDateAsc);
    const upcoming = list.filter((it) => !it.resolved && it.followUpAt > todayStr).sort(byDateAsc);
    const completed = list.filter((it) => it.resolved).sort((a, b) => b.followUpAt.localeCompare(a.followUpAt));

    const actionableDue = dueNow.filter((it) => !it.excluded);
    const dueKnownSum = actionableDue.reduce((acc, it) => acc + (it.amount || 0), 0);
    const sumPart = dueKnownSum > 0 ? ` / 입력된 예상 금액 합계 ${ctx.money(dueKnownSum)}` : '';
    elSummaryBar.textContent = `한국 오늘 날짜 ${todayStr} 기준 오늘 및 지난 할 일 ${dueNow.length}건 (연락 가능 ${actionableDue.length}건${sumPart}) / 다가오는 예정 ${upcoming.length}건 / 해결 완료 ${completed.length}건`;

    elListsBox.replaceChildren();
    appendGroup('오늘 및 이전 확인할 일 (우선)', '오늘이나 이전에 확인할 미해결 내역이 없습니다.', dueNow, todayStr);
    appendGroup('다가오는 확인 예정', '내일 이후 예정된 내역이 없습니다.', upcoming, todayStr);
    appendGroup('해결 완료 내역', '아직 완료된 내역이 없습니다.', completed, todayStr);
  }

  function validateSingleInput(aliasRaw, typeRaw, createdRaw, followRaw, amountRaw, excludedFlag, resolvedFlag) {
    const alias = cleanText(aliasRaw, 40);
    if (!alias) return { ok: false, error: '연락처 없는 고객 별칭을 입력해 주세요.' };
    if (hasPersonalContact(alias)) {
      return { ok: false, error: '별칭에 전화번호나 이메일 같은 개인정보를 넣을 수 없습니다. 단골 김님처럼 별칭만 입력해 주세요.' };
    }
    if (!LEAD_TYPES.includes(typeRaw)) {
      return { ok: false, error: '유형은 미회신 견적, 미응답 문의, 재주문 예정 중에서 선택해 주세요.' };
    }
    if (!isValidDateStr(createdRaw)) {
      return { ok: false, error: '발생일을 올바른 날짜(YYYY-MM-DD)로 입력해 주세요.' };
    }
    if (!isValidDateStr(followRaw)) {
      return { ok: false, error: '다시 확인할 날짜를 올바른 날짜(YYYY-MM-DD)로 입력해 주세요.' };
    }
    if (followRaw < createdRaw) {
      return { ok: false, error: '다시 확인할 날짜는 발생일과 같거나 그 이후여야 합니다.' };
    }
    const amtRes = parseSafeInt(amountRaw, { min: 1, max: MAX_MONEY, allowEmpty: true });
    if (!amtRes.ok) {
      return { ok: false, error: `예상 금액은 비워두거나 1원부터 ${ctx.money(MAX_MONEY)} 사이의 정수로 입력해 주세요.` };
    }
    return {
      ok: true,
      record: {
        id: makeId('ld'),
        alias,
        type: typeRaw,
        createdAt: createdRaw,
        followUpAt: followRaw,
        amount: amtRes.empty ? null : amtRes.value,
        excluded: Boolean(excludedFlag),
        resolved: Boolean(resolvedFlag)
      }
    };
  }

  [elAlias, elType, elAmount, elCreated, elFollow, elExcluded, elResolved].forEach((el) => {
    el.addEventListener('input', clearFormError);
    el.addEventListener('change', clearFormError);
  });
  elCsvInput.addEventListener('input', clearCsvError);

  root.querySelector('[data-action="add-lead"]').addEventListener('click', () => {
    clearFormError();
    if (isSample) {
      showFormError('예시 화면에서는 저장할 수 없습니다. 새로 쓰기를 눌러 실제 내역을 등록해 주세요.');
      return;
    }
    const current = readRealLeads(ctx);
    if (current.length >= MAX_LEADS) {
      showFormError(`내역은 최대 ${MAX_LEADS}건까지 보관할 수 있습니다. 오래된 완료 내역을 정리해 주세요.`);
      return;
    }
    const check = validateSingleInput(
      elAlias.value,
      elType.value,
      elCreated.value,
      elFollow.value,
      elAmount.value,
      elExcluded.checked,
      elResolved.checked
    );
    if (!check.ok) {
      showFormError(check.error);
      return;
    }
    const dupKey = leadDupKey(check.record);
    if (current.some((it) => leadDupKey(it) === dupKey)) {
      showFormError('같은 별칭, 유형, 재확인 날짜 내역이 이미 등록되어 있습니다.');
      return;
    }
    if (saveRealLeads([...current, check.record], '확인 내역을 저장했습니다.')) {
      elAlias.value = '';
      elAmount.value = '';
      elFollow.value = '';
      elExcluded.checked = false;
      elResolved.checked = false;
      renderLists();
    }
  });

  elCsvBtn.addEventListener('click', () => {
    const nextHidden = !elCsvPanel.hidden;
    elCsvPanel.hidden = nextHidden;
    elCsvBtn.textContent = nextHidden ? '일괄 붙여넣기 열기' : '일괄 붙여넣기 닫기';
    clearCsvError();
  });

  root.querySelector('[data-action="import-csv"]').addEventListener('click', () => {
    clearCsvError();
    if (isSample) {
      showCsvError('예시 화면에서는 일괄 저장을 할 수 없습니다. 새로 쓰기를 먼저 눌러 주세요.');
      return;
    }
    const rawText = String(elCsvInput.value ?? '').trim();
    if (!rawText) {
      showCsvError('붙여넣을 텍스트를 입력해 주세요.');
      return;
    }
    const rawLines = rawText.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
    if (rawLines.length === 0) {
      showCsvError('붙여넣을 데이터 줄이 없습니다.');
      return;
    }

    let startIdx = 0;
    const firstCols = rawLines[0].split(',').map((c) => c.trim());
    if (firstCols[0] === '별칭' && firstCols[1] === '유형') {
      startIdx = 1;
    }
    const dataCount = rawLines.length - startIdx;
    if (dataCount <= 0) {
      showCsvError('헤더 아래에 등록할 데이터 줄을 한 줄 이상 입력해 주세요.');
      return;
    }
    if (dataCount > MAX_CSV_BATCH) {
      showCsvError(`한 번에 최대 ${MAX_CSV_BATCH}줄까지만 일괄 입력할 수 있습니다. (현재 ${dataCount}줄)`);
      return;
    }

    const existing = readRealLeads(ctx);
    if (existing.length + dataCount > MAX_LEADS) {
      showCsvError(`전체 보관 한도(${MAX_LEADS}건)를 초과하여 등록할 수 없습니다.`);
      return;
    }

    const seenKeys = new Set(existing.map(leadDupKey));
    const parsedBatch = [];

    for (let i = startIdx; i < rawLines.length; i += 1) {
      const lineNo = i + 1;
      const line = rawLines[i];
      if (line.includes('"')) {
        showCsvError(`${lineNo}번째 줄에 큰따옴표가 있습니다. 따옴표 없이 쉼표로만 구분해 주세요. 전체 등록을 중단했습니다.`);
        return;
      }
      const cols = line.split(',').map((c) => c.trim());
      if (cols.length < 4 || cols.length > 6) {
        showCsvError(`${lineNo}번째 줄의 항목 개수가 맞지 않습니다. 별칭,유형,발생일,재확인일,금액,연락제외 순서로 입력해 주세요.`);
        return;
      }
      const exRaw = (cols[5] || '').toLowerCase();
      let exFlag = false;
      if (exRaw === '' || exRaw === '아니오' || exRaw === 'n' || exRaw === 'false') {
        exFlag = false;
      } else if (exRaw === '제외' || exRaw === '연락제외' || exRaw === '예' || exRaw === 'y' || exRaw === 'true') {
        exFlag = true;
      } else {
        showCsvError(`${lineNo}번째 줄의 연락제외 값(${cols[5]})을 인식할 수 없습니다. 제외 또는 아니오로 입력해 주세요.`);
        return;
      }

      const check = validateSingleInput(cols[0], cols[1], cols[2], cols[3], cols[4] || '', exFlag, false);
      if (!check.ok) {
        showCsvError(`${lineNo}번째 줄 오류로 전체 등록을 차단했습니다. ${check.error}`);
        return;
      }
      const key = leadDupKey(check.record);
      if (seenKeys.has(key)) {
        showCsvError(`${lineNo}번째 줄(${check.record.alias})이 기존 목록이나 위쪽 줄과 중복되어 전체 등록을 차단했습니다.`);
        return;
      }
      seenKeys.add(key);
      parsedBatch.push(check.record);
    }

    if (saveRealLeads([...existing, ...parsedBatch], `${parsedBatch.length}건을 일괄 등록했습니다.`)) {
      elCsvInput.value = '';
      renderLists();
    }
  });

  root.querySelector('[data-action="copy-draft"]').addEventListener('click', () => {
    if (!activeDraftText) return;
    const seq = opSeq;
    copyTextSafe(
      ctx,
      () => root.isConnected && seq === opSeq,
      activeDraftText,
      '안내 초안을 복사했습니다.',
      showFormError
    );
  });

  root.querySelector('[data-action="close-draft"]').addEventListener('click', clearDraft);

  root.querySelector('[data-action="show-sample"]').addEventListener('click', () => {
    const t = ctx.today();
    isSample = true;
    sampleLeads = [
      {
        id: 'sample_1',
        alias: '세미나 단체 도시락 김님',
        type: '미회신 견적',
        createdAt: addDaysStr(t, -3),
        followUpAt: addDaysStr(t, -1),
        amount: 240000,
        excluded: false,
        resolved: false
      },
      {
        id: 'sample_2',
        alias: '어린이집 간식 문의 박님',
        type: '미응답 문의',
        createdAt: addDaysStr(t, -1),
        followUpAt: t,
        amount: null,
        excluded: false,
        resolved: false
      },
      {
        id: 'sample_3',
        alias: '월례 회의 다과 이님',
        type: '재주문 예정',
        createdAt: addDaysStr(t, -20),
        followUpAt: addDaysStr(t, 4),
        amount: 110000,
        excluded: true,
        resolved: false
      },
      {
        id: 'sample_4',
        alias: '주말 행사 답례품 최님',
        type: '미회신 견적',
        createdAt: addDaysStr(t, -7),
        followUpAt: addDaysStr(t, -2),
        amount: 165000,
        excluded: false,
        resolved: true
      }
    ];
    elSampleNote.hidden = false;
    clearFormError();
    clearCsvError();
    clearDraft();
    renderLists();
  });

  root.querySelector('[data-action="reset-real"]').addEventListener('click', () => {
    isSample = false;
    sampleLeads = [];
    elSampleNote.hidden = true;
    elAlias.value = '';
    elType.value = '미회신 견적';
    elAmount.value = '';
    elCreated.value = ctx.today();
    elFollow.value = '';
    elExcluded.checked = false;
    elResolved.checked = false;
    elCsvInput.value = '';
    clearFormError();
    clearCsvError();
    clearDraft();
    renderLists();
  });

  renderLists();
}

function parseWonAmount(rawAmount) {
  const s = String(rawAmount ?? '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const v = Number(s);
    return Number.isSafeInteger(v) && v >= 0 && v <= MAX_UNIT_PRICE ? v : null;
  }
  if (s === '만') return 10000;
  if (s === '천') return 1000;
  const decMatch = /^(\d+)\.(\d+)\s*(만|천)$/.exec(s);
  if (decMatch) {
    const unit = decMatch[3] === '만' ? 10000 : 1000;
    const scale = 10 ** decMatch[2].length;
    if (unit % scale !== 0) return null;
    const v = Number(decMatch[1]) * unit + Number(decMatch[2]) * (unit / scale);
    return Number.isSafeInteger(v) && v >= 0 && v <= MAX_UNIT_PRICE ? v : null;
  }
  const um = /^(\d+\s*만)?\s*(\d+\s*천)?\s*(\d+\s*백)?\s*(\d+)?$/.exec(s);
  if (!um || (!um[1] && !um[2] && !um[3])) return null;
  let total = 0;
  if (um[1]) total += Number(um[1].replace(/[^\d]/g, '')) * 10000;
  if (um[2]) {
    const n = Number(um[2].replace(/[^\d]/g, ''));
    if (um[1] && n >= 10) return null;
    total += n * 1000;
  }
  if (um[3]) {
    const n = Number(um[3].replace(/[^\d]/g, ''));
    if ((um[1] || um[2]) && n >= 10) return null;
    total += n * 100;
  }
  if (um[4]) {
    const n = Number(um[4]);
    if ((um[3] && n >= 100) || (!um[3] && um[2] && n >= 1000) || (!um[3] && !um[2] && um[1] && n >= 10000)) {
      return null;
    }
    total += n;
  }
  return Number.isSafeInteger(total) && total >= 0 && total <= MAX_UNIT_PRICE ? total : null;
}

function stripContactsAndCleanName(raw) {
  let s = String(raw ?? '');
  const hadContact = hasPersonalContact(s);
  s = s
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ')
    .replace(/\d{6}\s*-\s*[1-4]\d{6}/g, ' ')
    .replace(/(^|[^\d])(?:\+\s*82|00\d{0,3}\s*82|82)[\s.()-]*0?[\s.()-]*(?:1[016789]|2|[3-6][1-5]|70|50\d)(?:[\s.()-]*\d){7,8}/g, '$1 ')
    .replace(/(^|[^\d])0(?:1[016789]|2|[3-6][1-5]|70|50\d)(?:[\s.()-]*\d){7,8}/g, '$1 ');
  s = s
    .replace(/(?:문의드립니다|문의합니다|주문합니다|주문|견적|부탁드립니다|단가|수량|(?:인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포)당)/g, ' ')
    .replace(/[()[\]{}<>~]/g, ' ');
  s = cleanText(s, 60);
  if (hadContact && s) {
    s = cleanText(
      s
        .replace(/^(?:고객님|[가-힣]{1,4}\s*고객님|(?!선생|사장|부모|어머|아버|스승)[가-힣]{1,3}님)\s+/, '')
        .replace(/\s+(?:고객님|[가-힣]{1,4}\s*고객님|(?!선생|사장|부모|어머|아버|스승)[가-힣]{1,3}님)$/, ''),
      60
    );
  }
  if (hasPersonalContact(s)) return '';
  return s;
}

function applyLineUnitsToReply(text, itemLines) {
  let out = String(text ?? '');
  let cursor = 0;
  for (let i = 0; i < itemLines.length; i += 1) {
    const ln = itemLines[i];
    const namePos = out.indexOf(ln.name, cursor);
    if (namePos === -1) continue;
    const afterName = namePos + ln.name.length;
    const lineEnd = out.indexOf('\n', afterName);
    const segEnd = lineEnd === -1 ? Math.min(out.length, afterName + 60) : Math.min(lineEnd, afterName + 60);
    const tail = out.slice(afterName, segEnd);
    if (ln.unit && ln.unit !== '개') {
      const qFmt = ln.qty.toLocaleString('ko-KR');
      const qRaw = String(ln.qty);
      const qRe = new RegExp(`(^|[^0-9,])(${qFmt}|${qRaw})([ \t]*)개`);
      const m = qRe.exec(tail);
      if (m) {
        const rep = `${m[1]}${m[2]}${m[3]}${ln.unit}`;
        out = out.slice(0, afterName + m.index) + rep + out.slice(afterName + m.index + m[0].length);
        cursor = afterName + m.index + rep.length;
        continue;
      }
    }
    cursor = afterName;
  }
  return out;
}

function extractQuoteLinesFromText(rawText) {
  const source = String(rawText ?? '').slice(0, 2000);
  if (!source.trim()) return [];
  let normalized = source;
  while (/(\d),(\d{3})(?!\d)/.test(normalized)) {
    normalized = normalized.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');
  }

  const roughSegments = normalized
    .replace(
      /((?:\d[\d\s만천백.]*|만|천)\s*원(?:씩|짜리)?|\d+\s*(?:인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포)(?!\s*(?:입|들이|당)))(?:\s*(?:와|과|랑|하고|및|그리고)\s+)/g,
      '$1\n'
    )
    .split(/\r?\n|[/;,]+/);

  const extracted = [];
  const unsupportedRe = /[$€¥£]\s*\d|\d\s*(?:달러|유로|위안|엔화)|\d\s*[억조]|[일이삼사오육칠팔구십백]+\s*(?:만|천|백|십)\s*원|(?:^|[^\d-])\d+(?:\.\d+)?\s*(?:만|천|백)?\s*[~∼-]\s*\d+(?:\.\d+)?\s*(?:만|천|백)?\s*원/;
  const priceRe = /(?:(단가(?:는|가)?\s*(?:(?:1|한)\s*)?(?:(인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포)당)?|(?:(?:1|한)\s*)?(인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포)당)\s*)?(\d+\.\d+\s*(?:만|천)|\d+\s*만(?:\s*\d+\s*천)?(?:\s*\d+\s*백)?(?:\s*\d+)?|\d+\s*천(?:\s*\d+\s*백)?(?:\s*\d+)?|\d+\s*백(?:\s*\d+)?|\d+|만|천)\s*원(?:(씩|짜리)|\s*\/\s*(인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포))?/g;
  const qtyAllRe = /(?:수량\s*(\d+)\s*(인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포)?(?!(?:\s*(?:입|들이|당)|인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포|\d))|(\d+)\s*(인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포)(?!(?:\s*(?:입|들이|당)|월|년|주|일|시|분|초|용|째|차|번|호|층))|[xX*×]\s*(\d+)(?!\s*(?:원|만|천|백|입|들이|\d)))/g;

  for (let i = 0; i < roughSegments.length && extracted.length < MAX_QUOTE_ROWS; i += 1) {
    const seg = roughSegments[i].trim();
    if (!seg || unsupportedRe.test(seg)) continue;

    const priceCands = [];
    const excludedSpans = [];
    let m;
    priceRe.lastIndex = 0;
    while ((m = priceRe.exec(seg)) !== null) {
      if (m.index > 0 && /[\d.$€¥£₩~∼]/.test(seg[m.index - 1])) continue;
      if (!m[1] && (m[4] === '만' || m[4] === '천') && m.index > 0 && /[가-힣A-Za-z0-9.]/.test(seg[m.index - 1])) continue;
      const before = seg.slice(Math.max(0, m.index - 16), m.index);
      const after = seg.slice(m.index + m[0].length, m.index + m[0].length + 10);
      const exBefore = !m[1]
        ? /(?:^|[^가-힣])((?:총|합계|총액|총금액|총합|소계|결제\s*금액|주문\s*금액|전체|모두|도합|합쳐서|예산|배달비|배송비|택배비|추가비|추가\s*금액|할인|차감)\s*(?:금액|비용|가격)?\s*(?:은|는|이|가)?\s*)$/.exec(before)
        : null;
      if (exBefore || /^\s*(?:어치|분량|예산|할인|차감)/.test(after)) {
        const spanStart = exBefore ? m.index - exBefore[1].length : m.index;
        excludedSpans.push([spanStart, m.index + m[0].length]);
        continue;
      }
      const val = parseWonAmount(m[4]);
      if (val === null) continue;
      priceCands.push({
        val,
        index: m.index,
        end: m.index + m[0].length,
        isExplicit: Boolean(m[1] || m[5] || m[6]),
        priceUnit: m[2] || m[3] || m[6] || ''
      });
    }

    const explicitPrices = priceCands.filter((c) => c.isExplicit);
    const plainPrices = priceCands.filter((c) => !c.isExplicit);
    let selectedPrice = null;
    if (explicitPrices.length === 1) {
      selectedPrice = explicitPrices[0];
    } else if (explicitPrices.length === 0 && plainPrices.length === 1) {
      selectedPrice = plainPrices[0];
    }
    if (!selectedPrice) continue;

    let maskedChars = seg.split('');
    const maskSpan = (sIdx, eIdx) => {
      for (let k = Math.max(0, sIdx); k < Math.min(maskedChars.length, eIdx); k += 1) maskedChars[k] = ' ';
    };
    excludedSpans.forEach(([sIdx, eIdx]) => maskSpan(sIdx, eIdx));
    const cleanForName = maskedChars.join('');
    maskSpan(selectedPrice.index, selectedPrice.end);
    const masked = maskedChars.join('');

    if (/(?:^|[^\d-])\d+\s*[~∼-]\s*\d+\s*(?:인분|박스|세트|상자|봉지|개|팩|봉|줄|건|병|잔|통|매|장|회|캔|컵|권|포)(?!\s*(?:입|들이))/.test(masked)) {
      continue;
    }

    const qtyCands = [];
    let qm;
    qtyAllRe.lastIndex = 0;
    while ((qm = qtyAllRe.exec(masked)) !== null) {
      if (qm[3] && qm.index > 0 && /[\d.-]/.test(masked[qm.index - 1])) continue;
      const qVal = Number(qm[1] || qm[3] || qm[5]);
      if (!Number.isSafeInteger(qVal) || qVal < 1 || qVal > MAX_QTY) continue;
      const qUnit = qm[2] || qm[4] || '';
      const afterQ = masked.slice(qm.index + qm[0].length, qm.index + qm[0].length + 6);
      const isPack = /^\s*(?:씩|입|들이|구성|묶음)/.test(afterQ);
      qtyCands.push({
        qty: qVal,
        unit: qUnit,
        isPack,
        index: qm.index,
        end: qm.index + qm[0].length
      });
    }

    let selectedQty = null;
    if (selectedPrice.priceUnit) {
      const matchedUnit = qtyCands.filter((c) => c.unit === selectedPrice.priceUnit && !c.isPack);
      if (matchedUnit.length === 1) {
        selectedQty = matchedUnit[0];
      } else if (matchedUnit.length === 0 && qtyCands.length === 1 && !qtyCands[0].unit && !qtyCands[0].isPack) {
        selectedQty = { ...qtyCands[0], unit: selectedPrice.priceUnit };
      }
    } else {
      const nonPack = qtyCands.filter((c) => !c.isPack);
      if (nonPack.length === 1) {
        selectedQty = { ...nonPack[0], unit: nonPack[0].unit || '개' };
      }
    }
    if (!selectedQty) continue;

    const firstNumIdx = Math.min(selectedPrice.index, selectedQty.index);
    let cleanedName = stripContactsAndCleanName(cleanForName.slice(0, firstNumIdx));
    if (!cleanedName) {
      const lastEnd = Math.max(selectedPrice.end, selectedQty.end);
      cleanedName = stripContactsAndCleanName(cleanForName.slice(lastEnd));
    }

    extracted.push({
      name: cleanedName || `추출 품목 ${extracted.length + 1}`,
      qty: String(selectedQty.qty),
      price: String(selectedPrice.val),
      unit: selectedQty.unit || '개'
    });
  }
  return extracted;
}

export function quote(ctx) {
  const root = ctx.root;
  const profile = getProfile(ctx);
  let isSample = false;
  let rowSeed = 0;
  let opSeq = 0;
  let currentCalc = null;

  root.innerHTML = `
    <h2>견적서와 답장 만들기</h2>
    <p class="lead">품목별 수량과 단가로 원화 단순 합계를 안전하게 계산하고 견적서 파일과 고객 답장을 만듭니다.</p>
    <div class="actions">
      <button type="button" data-action="fill-sample">예시 채우기</button>
      <button type="button" data-action="reset-form">새로 쓰기</button>
    </div>
    <p class="note" data-role="sample-note" hidden>예시 견적 화면입니다. 놓친 매출 목록에는 등록할 수 없으며 실제 견적 작성은 새로 쓰기를 눌러 시작해 주세요.</p>
    ${renderProfileHint(ctx, profile)}
    <div class="split">
      <section class="stack">
        <h2>문의와 품목</h2>
        <label for="qt-inquiry">고객 문의 문장 (선택, 보관하지 않음)
          <textarea id="qt-inquiry" rows="3" maxlength="2000" placeholder="단가(원)와 수량(개, 박스 등)이 함께 적힌 문장을 붙여넣으면 품목으로 추출할 수 있습니다."></textarea>
        </label>
        <div class="actions">
          <button type="button" data-action="extract">단가와 수량 추출</button>
        </div>
        <p class="note" data-role="extract-msg" hidden></p>

        <h3>견적 품목 목록 (최대 ${MAX_QUOTE_ROWS}줄)</h3>
        <div class="stack" data-role="rows-box"></div>
        <div class="actions">
          <button type="button" data-action="add-row">품목 줄 추가</button>
        </div>

        <div class="pair">
          <label for="qt-extra-label">추가비 항목명 (선택)
            <input id="qt-extra-label" type="text" maxlength="30" placeholder="예 배달비, 포장비">
          </label>
          <label for="qt-extra-amt">추가비 금액 (원, 선택)
            <input id="qt-extra-amt" type="number" min="0" max="${MAX_UNIT_PRICE}" step="1" inputmode="numeric" placeholder="없으면 비움">
          </label>
        </div>
        <div class="pair">
          <label for="qt-disc-label">할인 항목명 (선택)
            <input id="qt-disc-label" type="text" maxlength="30" placeholder="예 단체 주문 할인">
          </label>
          <label for="qt-disc-amt">할인 금액 (원, 선택)
            <input id="qt-disc-amt" type="number" min="0" max="${MAX_UNIT_PRICE}" step="1" inputmode="numeric" placeholder="없으면 비움">
          </label>
        </div>
        <p class="muted">부가세나 세금계산서 등 세무 판단 없이 원화 단순 합계만 계산합니다.</p>
        <p class="error" data-role="error" hidden></p>
        <div class="actions">
          <button type="button" class="primary" data-action="calc">견적 계산하기</button>
        </div>
      </section>

      <section class="result stack">
        <h2>견적서와 안내</h2>
        <p class="muted" data-role="empty-guide">품목 수량과 단가를 입력하고 견적 계산하기를 누르면 합계와 견적서 내려받기, 답장 초안이 준비됩니다.</p>
        <div class="stack" data-role="result-box" hidden>
          <p class="big" data-role="final-total"></p>
          <p class="note" data-role="breakdown"></p>

          <h3>고객용 견적서 문서</h3>
          <div class="output" data-role="doc-preview"></div>
          <div class="actions">
            <button type="button" class="primary" data-action="download-doc">견적서 내려받기</button>
          </div>

          <h3>고객 답장 초안</h3>
          <div class="output" data-role="reply-preview"></div>
          <div class="actions">
            <button type="button" class="primary" data-action="copy-reply">답장 복사</button>
          </div>
          <div data-role="ai-box"></div>

          <div class="stack" data-role="lead-reg-box">
            <h3>놓친 매출 목록에 등록 (선택)</h3>
            <p class="muted">문의 원문은 저장하지 않으며 별칭과 견적 합계, 다시 확인할 날짜만 미회신 견적으로 등록합니다.</p>
            <div class="pair">
              <label for="qt-lead-alias">연락처 없는 고객 별칭
                <input id="qt-lead-alias" type="text" maxlength="40" placeholder="예 세미나 도시락 박님">
              </label>
              <label for="qt-lead-follow">다시 확인할 날짜
                <input id="qt-lead-follow" type="date">
              </label>
            </div>
            <p class="error" data-role="lead-error" hidden></p>
            <p class="note" data-role="lead-done" hidden></p>
            <div class="actions">
              <button type="button" data-action="save-lead">미회신 견적으로 등록</button>
              <button type="button" class="link" data-action="go-leads" hidden>놓친 매출 화면으로 이동</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;

  bindProfileLink(root, ctx);

  const elInquiry = root.querySelector('#qt-inquiry');
  const elExtractMsg = root.querySelector('[data-role="extract-msg"]');
  const elRowsBox = root.querySelector('[data-role="rows-box"]');
  const elExtraLabel = root.querySelector('#qt-extra-label');
  const elExtraAmt = root.querySelector('#qt-extra-amt');
  const elDiscLabel = root.querySelector('#qt-disc-label');
  const elDiscAmt = root.querySelector('#qt-disc-amt');
  const elSampleNote = root.querySelector('[data-role="sample-note"]');
  const elError = root.querySelector('[data-role="error"]');
  const elEmpty = root.querySelector('[data-role="empty-guide"]');
  const elResultBox = root.querySelector('[data-role="result-box"]');
  const elFinalTotal = root.querySelector('[data-role="final-total"]');
  const elBreakdown = root.querySelector('[data-role="breakdown"]');
  const elDocPreview = root.querySelector('[data-role="doc-preview"]');
  const elReplyPreview = root.querySelector('[data-role="reply-preview"]');
  const elAiBox = root.querySelector('[data-role="ai-box"]');
  const elLeadAlias = root.querySelector('#qt-lead-alias');
  const elLeadFollow = root.querySelector('#qt-lead-follow');
  const elLeadErr = root.querySelector('[data-role="lead-error"]');
  const elLeadDone = root.querySelector('[data-role="lead-done"]');
  const elGoLeadsBtn = root.querySelector('[data-action="go-leads"]');
  let extractedFromInquiry = false;
  let extractInvalidated = false;
  let lastExtractedInquiry = '';

  function showError(msg) {
    elError.textContent = msg;
    elError.hidden = false;
  }

  function showLeadError(msg) {
    elLeadErr.textContent = msg;
    elLeadErr.hidden = false;
  }

  function clearResult() {
    opSeq += 1;
    currentCalc = null;
    elError.hidden = true;
    elError.textContent = '';
    elLeadErr.hidden = true;
    elLeadErr.textContent = '';
    elLeadDone.hidden = true;
    elLeadDone.textContent = '';
    elGoLeadsBtn.hidden = true;
    elResultBox.hidden = true;
    elEmpty.hidden = false;
    elAiBox.replaceChildren();
  }

  function getRowElements() {
    return Array.from(elRowsBox.querySelectorAll('[data-role="quote-row"]'));
  }

  function createRow({ name = '', qty = '', price = '', unit = '개' } = {}) {
    if (getRowElements().length >= MAX_QUOTE_ROWS) {
      showError(`품목은 최대 ${MAX_QUOTE_ROWS}줄까지만 추가할 수 있습니다.`);
      return;
    }
    extractedFromInquiry = false;
    extractInvalidated = false;
    rowSeed += 1;
    const rid = rowSeed;
    const wrap = document.createElement('div');
    wrap.className = 'item stack';
    wrap.setAttribute('data-role', 'quote-row');
    wrap.dataset.unit = cleanText(unit, 10) || '개';
    wrap.innerHTML = `
      <label for="qt-name-${rid}">품목명
        <input id="qt-name-${rid}" data-field="name" type="text" maxlength="60" placeholder="예 수제 도시락">
      </label>
      <div class="pair">
        <label for="qt-qty-${rid}">수량
          <input id="qt-qty-${rid}" data-field="qty" type="number" min="1" max="${MAX_QTY}" step="1" inputmode="numeric" placeholder="1 이상">
        </label>
        <label for="qt-price-${rid}">단가 (원)
          <input id="qt-price-${rid}" data-field="price" type="number" min="0" max="${MAX_UNIT_PRICE}" step="1" inputmode="numeric" placeholder="단가 입력">
        </label>
      </div>
      <div class="actions">
        <button type="button" data-action="remove-row">이 줄 삭제</button>
      </div>
    `;

    const nameInput = wrap.querySelector('[data-field="name"]');
    const qtyInput = wrap.querySelector('[data-field="qty"]');
    const priceInput = wrap.querySelector('[data-field="price"]');
    nameInput.value = name;
    qtyInput.value = qty;
    priceInput.value = price;

    [nameInput, qtyInput, priceInput].forEach((inp) => {
      inp.addEventListener('input', clearResult);
      inp.addEventListener('change', clearResult);
    });

    wrap.querySelector('[data-action="remove-row"]').addEventListener('click', () => {
      clearResult();
      const rows = getRowElements();
      if (rows.length <= 1) {
        nameInput.value = '';
        qtyInput.value = '';
        priceInput.value = '';
        return;
      }
      wrap.remove();
    });

    elRowsBox.appendChild(wrap);
  }

  function replaceAllRows(items) {
    elRowsBox.replaceChildren();
    const list = items.length > 0 ? items : [{ name: '', qty: '', price: '' }];
    list.slice(0, MAX_QUOTE_ROWS).forEach((it) => createRow(it));
  }

  function calculateQuote() {
    clearResult();
    const rowEls = getRowElements();
    if (rowEls.length === 0) {
      showError('품목을 한 줄 이상 입력해 주세요.');
      return;
    }

    const lines = [];
    let itemsSubtotal = 0;

    for (let i = 0; i < rowEls.length; i += 1) {
      const idx = i + 1;
      const rowEl = rowEls[i];
      const name = cleanText(rowEl.querySelector('[data-field="name"]').value, 60);
      const qtyRaw = rowEl.querySelector('[data-field="qty"]').value;
      const priceRaw = rowEl.querySelector('[data-field="price"]').value;

      if (!name) {
        showError(extractInvalidated
          ? '문의 내용이 변경되었거나 품목 추출에 실패했습니다. 다시 추출하거나 아래 품목 칸에 직접 입력해 확인한 뒤 계산해 주세요.'
          : `${idx}번째 품목의 품목명을 입력해 주세요.`);
        return;
      }
      if (extractInvalidated) {
        showError('문의 내용이 변경되었거나 품목 추출에 실패했습니다. 다시 추출하거나 아래 품목 칸에 직접 입력해 확인한 뒤 계산해 주세요.');
        return;
      }
      if (hasPersonalContact(name)) {
        showError(`${idx}번째 품목명에 전화번호나 이메일 같은 개인정보를 넣을 수 없습니다. 품목명만 남도록 수정해 주세요.`);
        return;
      }
      const qtyRes = parseSafeInt(qtyRaw, { min: 1, max: MAX_QTY });
      if (!qtyRes.ok) {
        showError(qtyRes.empty ? `${idx}번째 품목(${name})의 수량을 입력해 주세요.` : `${idx}번째 품목(${name})의 수량은 1부터 ${MAX_QTY.toLocaleString('ko-KR')} 사이의 정수여야 합니다.`);
        return;
      }
      const priceRes = parseSafeInt(priceRaw, { min: 0, max: MAX_UNIT_PRICE });
      if (!priceRes.ok) {
        showError(priceRes.empty ? `${idx}번째 품목(${name})의 단가를 입력해 주세요. 무료 품목은 0을 직접 입력해 주세요.` : `${idx}번째 품목(${name})의 단가는 0원부터 ${ctx.money(MAX_UNIT_PRICE)} 사이의 정수여야 합니다.`);
        return;
      }

      const lineTotal = qtyRes.value * priceRes.value;
      if (!Number.isSafeInteger(lineTotal) || lineTotal > MAX_MONEY) {
        showError(`${idx}번째 품목 금액이 허용 한도(${ctx.money(MAX_MONEY)})를 초과했습니다.`);
        return;
      }
      itemsSubtotal += lineTotal;
      if (!Number.isSafeInteger(itemsSubtotal) || itemsSubtotal > MAX_MONEY) {
        showError(`품목 합계가 허용 한도(${ctx.money(MAX_MONEY)})를 초과했습니다.`);
        return;
      }

      const unit = (rowEl && cleanText(rowEl.dataset.unit, 10)) || '개';
      lines.push({
        name,
        qty: qtyRes.value,
        unit,
        price: priceRes.value,
        lineTotal
      });
    }

    const extraLabel = cleanText(elExtraLabel.value, 30) || '추가 비용';
    const extraRes = parseSafeInt(elExtraAmt.value, { min: 0, max: MAX_UNIT_PRICE, allowEmpty: true });
    if (!extraRes.ok) {
      showError(`추가비 금액은 비워두거나 0원부터 ${ctx.money(MAX_UNIT_PRICE)} 사이의 정수로 입력해 주세요.`);
      return;
    }
    const extraAmt = extraRes.empty ? 0 : extraRes.value;

    const discLabel = cleanText(elDiscLabel.value, 30) || '할인 금액';
    const discRes = parseSafeInt(elDiscAmt.value, { min: 0, max: MAX_UNIT_PRICE, allowEmpty: true });
    if (!discRes.ok) {
      showError(`할인 금액은 비워두거나 0원부터 ${ctx.money(MAX_UNIT_PRICE)} 사이의 정수로 입력해 주세요.`);
      return;
    }
    const discAmt = discRes.empty ? 0 : discRes.value;

    const gross = itemsSubtotal + extraAmt;
    if (!Number.isSafeInteger(gross) || gross > MAX_MONEY) {
      showError(`합계 금액이 허용 한도(${ctx.money(MAX_MONEY)})를 초과했습니다.`);
      return;
    }
    if (discAmt > gross) {
      showError('할인 금액이 품목 합계와 추가비를 더한 금액보다 클 수 없습니다.');
      return;
    }

    const finalTotal = gross - discAmt;
    const todayStr = ctx.today();

    const docLines = [
      '[견적 안내서]',
      `작성일 ${todayStr}`
    ];
    if (profile.shop) docLines.push(`상호 ${profile.shop}`);
    if (profile.industry) docLines.push(`업종 ${profile.industry}`);
    if (profile.region) docLines.push(`지역 ${profile.region}`);
    if (profile.hours) docLines.push(`영업시간 ${profile.hours}`);
    docLines.push('');
    docLines.push('[품목 내역]');
    lines.forEach((ln, index) => {
      docLines.push(`${index + 1}. ${ln.name} / 수량 ${ln.qty.toLocaleString('ko-KR')}${ln.unit} / 단가 ${ctx.money(ln.price)} / 금액 ${ctx.money(ln.lineTotal)}`);
    });
    docLines.push('');
    docLines.push(`품목 소계 ${ctx.money(itemsSubtotal)}`);
    if (!extraRes.empty && extraAmt > 0) {
      docLines.push(`${extraLabel} ${ctx.money(extraAmt)} 추가`);
    }
    if (!discRes.empty && discAmt > 0) {
      docLines.push(`${discLabel} ${ctx.money(discAmt)} 차감`);
    }
    docLines.push(`총 견적 합계 ${ctx.money(finalTotal)}`);
    docLines.push('');
    docLines.push('원화 단순 합계 기준 안내 금액입니다.');
    if (profile.rules) docLines.push(profile.rules);
    docLines.push('수량이나 일정 변경 시 금액이 달라질 수 있으며 최종 확인 후 예약이 진행됩니다.');

    const docText = docLines.join('\n');

    const greet = buildGreeting(profile);
    const close = buildClosing(profile);
    const itemSummaryLines = lines.map(
      (ln) => `${ln.name} ${ln.qty.toLocaleString('ko-KR')}개 (단가 ${ctx.money(ln.price)}, 소계 ${ctx.money(ln.lineTotal)})`
    );
    const adjParts = [];
    if (!extraRes.empty && extraAmt > 0) adjParts.push(`${extraLabel} ${ctx.money(extraAmt)} 포함`);
    if (!discRes.empty && discAmt > 0) adjParts.push(`${discLabel} ${ctx.money(discAmt)} 적용`);
    const adjSentence = adjParts.length > 0 ? `\n(${adjParts.join(', ')})` : '';
    const rulesNote = profile.rules ? `\n${profile.rules}` : '';

    const replyText = `${greet}\n문의 주신 내역을 바탕으로 원화 단순 합계 기준 견적을 안내드립니다.\n\n${itemSummaryLines.join('\n')}${adjSentence}\n총 합계 금액은 ${ctx.money(finalTotal)}입니다.${rulesNote}\n\n수량이나 일정 조정이 필요하시면 말씀해 주세요. 희망 일정을 알려주시면 최종 진행 여부를 확인해 드리겠습니다.\n${close}`;

    const breakdownParts = [`품목 소계 ${ctx.money(itemsSubtotal)}`];
    if (!extraRes.empty && extraAmt > 0) breakdownParts.push(`${extraLabel} ${ctx.money(extraAmt)} 추가`);
    if (!discRes.empty && discAmt > 0) breakdownParts.push(`${discLabel} ${ctx.money(discAmt)} 할인`);
    breakdownParts.push('원화 단순 합계 기준');

    currentCalc = {
      todayStr,
      finalTotal,
      docText,
      replyText
    };

    elFinalTotal.textContent = `총 합계 ${ctx.money(finalTotal)}`;
    elBreakdown.textContent = breakdownParts.join(' / ');
    elDocPreview.textContent = docText;
    elReplyPreview.textContent = replyText;
    if (!elLeadFollow.value) {
      elLeadFollow.value = addDaysStr(todayStr, 2);
    }
    elEmpty.hidden = true;
    elResultBox.hidden = false;

    const aiPrompt = [
      '아래 확정된 견적 내역과 가게 정보를 바탕으로 고객에게 보낼 친절한 한국어 존댓말 견적 안내 답장을 다듬어 주세요.',
      '품목별 수량, 단가, 추가비, 할인, 총 합계 숫자는 절대 바꾸거나 다시 계산하지 마세요.',
      '부가세, 공급가액, 세금계산서 같은 세무 판단이나 세금 관련 표현은 절대 추가하지 말고 원화 단순 합계로만 안내하세요.',
      '',
      '[가게 정보]',
      buildProfilePromptBlock(profile),
      '',
      '[확정된 견적 수치]',
      ...lines.map((ln) => `${ln.name} 수량 ${ln.qty}${ln.unit} 단가 ${ctx.money(ln.price)} 금액 ${ctx.money(ln.lineTotal)}`),
      `품목 소계 ${ctx.money(itemsSubtotal)}`,
      !extraRes.empty && extraAmt > 0 ? `${extraLabel} ${ctx.money(extraAmt)}` : '추가비 없음',
      !discRes.empty && discAmt > 0 ? `${discLabel} ${ctx.money(discAmt)}` : '할인 없음',
      `총 합계 ${ctx.money(finalTotal)}`,
      '',
      '[답장 초안]',
      applyLineUnitsToReply(replyText, lines)
    ].join('\n');

    const unitFixedReply = applyLineUnitsToReply(replyText, lines);
    if (currentCalc) currentCalc.replyText = unitFixedReply;
    elReplyPreview.textContent = unitFixedReply;

    ctx.ai(elAiBox, aiPrompt);
  }

  const invalidateExtractedRows = () => {
    if (extractedFromInquiry) {
      replaceAllRows([{}]);
    }
    extractedFromInquiry = false;
    extractInvalidated = true;
    lastExtractedInquiry = '';
  };

  elInquiry.addEventListener('input', () => {
    elExtractMsg.hidden = true;
    clearResult();
    if (extractedFromInquiry) {
      invalidateExtractedRows();
    }
  });
  elInquiry.addEventListener('change', () => {
    clearResult();
    if (extractedFromInquiry) {
      invalidateExtractedRows();
    }
  });

  [elExtraLabel, elExtraAmt, elDiscLabel, elDiscAmt].forEach((inp) => {
    inp.addEventListener('input', () => {
      elExtractMsg.hidden = true;
      clearResult();
    });
    inp.addEventListener('change', clearResult);
  });

  elRowsBox.addEventListener('input', () => {
    extractedFromInquiry = false;
    extractInvalidated = false;
  });
  elRowsBox.addEventListener('change', () => {
    extractedFromInquiry = false;
    extractInvalidated = false;
  });

  [elLeadAlias, elLeadFollow].forEach((inp) => {
    inp.addEventListener('input', () => {
      elLeadErr.hidden = true;
    });
  });

  root.querySelector('[data-action="add-row"]').addEventListener('click', () => {
    const wasInvalid = extractInvalidated;
    clearResult();
    createRow();
    if (wasInvalid) extractInvalidated = true;
  });

  root.querySelector('[data-action="extract"]').addEventListener('click', () => {
    clearResult();
    elExtractMsg.hidden = true;
    const raw = elInquiry.value;
    if (!String(raw ?? '').trim()) {
      invalidateExtractedRows();
      showError('먼저 고객 문의 문장을 입력한 뒤 추출 버튼을 눌러 주세요.');
      return;
    }
    const found = extractQuoteLinesFromText(raw);
    if (found.length === 0) {
      invalidateExtractedRows();
      elExtractMsg.textContent = '단가(원)와 수량(개, 박스 등)이 함께 명시된 품목을 찾지 못했습니다. 아래 품목 칸에 직접 입력해 주세요.';
      elExtractMsg.hidden = false;
      return;
    }
    replaceAllRows(found);
    getRowElements().forEach((rowEl, idx) => {
      if (found[idx] && found[idx].unit) rowEl.dataset.unit = found[idx].unit;
    });
    extractedFromInquiry = true;
    extractInvalidated = false;
    lastExtractedInquiry = raw;
    elExtractMsg.textContent = `문의 문장에서 품목 ${found.length}줄을 추출했습니다. 품목명과 수량, 단가가 맞는지 확인해 주세요.`;
    elExtractMsg.hidden = false;
    ctx.toast(`품목 ${found.length}건을 불러왔습니다.`);
  });

  root.querySelector('[data-action="calc"]').addEventListener('click', () => {
    if (extractedFromInquiry && elInquiry.value !== lastExtractedInquiry) {
      invalidateExtractedRows();
    }
    if (extractInvalidated) {
      clearResult();
      showError('문의 내용이 변경되었거나 품목 추출에 실패했습니다. 다시 추출하거나 아래 품목 칸에 직접 입력해 확인한 뒤 계산해 주세요.');
      return;
    }
    calculateQuote();
  });

  root.querySelector('[data-action="download-doc"]').addEventListener('click', () => {
    if (!currentCalc) return;
    const shopPart = profile.shop ? profile.shop.replace(/[^\w가-힣]/g, '').slice(0, 16) : '';
    const filename = shopPart
      ? `견적서_${shopPart}_${currentCalc.todayStr}.txt`
      : `견적서_${currentCalc.todayStr}.txt`;
    try {
      ctx.download(filename, currentCalc.docText, 'text/plain;charset=utf-8');
      ctx.toast('견적서 문서를 내려받았습니다.');
    } catch {
      showError('견적서 파일 내려받기에 실패했습니다.');
    }
  });

  root.querySelector('[data-action="copy-reply"]').addEventListener('click', () => {
    if (!currentCalc) return;
    const seq = opSeq;
    copyTextSafe(
      ctx,
      () => root.isConnected && seq === opSeq,
      currentCalc.replyText,
      '견적 답장을 복사했습니다.',
      showError
    );
  });

  root.querySelector('[data-action="save-lead"]').addEventListener('click', () => {
    elLeadErr.hidden = true;
    elLeadDone.hidden = true;
    if (!currentCalc) {
      showLeadError('먼저 견적을 계산해 주세요.');
      return;
    }
    if (isSample) {
      showLeadError('예시 견적은 놓친 매출 목록에 등록할 수 없습니다. 새로 쓰기를 눌러 실제 견적을 작성해 주세요.');
      return;
    }
    const alias = cleanText(elLeadAlias.value, 40);
    if (!alias) {
      showLeadError('연락처 없는 고객 별칭을 입력해 주세요.');
      return;
    }
    if (hasPersonalContact(alias)) {
      showLeadError('별칭에 전화번호나 이메일 같은 개인정보를 포함할 수 없습니다.');
      return;
    }
    const followUpAt = elLeadFollow.value;
    const todayStr = ctx.today();
    if (!isValidDateStr(followUpAt)) {
      showLeadError('다시 확인할 날짜를 정확히 선택해 주세요.');
      return;
    }
    if (followUpAt < todayStr) {
      showLeadError('다시 확인할 날짜는 오늘 날짜 이후로 선택해 주세요.');
      return;
    }

    const existing = readRealLeads(ctx);
    if (existing.length >= MAX_LEADS) {
      showLeadError(`놓친 매출 목록 한도(${MAX_LEADS}건)가 가득 차 등록할 수 없습니다.`);
      return;
    }

    const newLead = {
      id: makeId('ld'),
      alias,
      type: '미회신 견적',
      createdAt: todayStr,
      followUpAt,
      amount: Number.isSafeInteger(currentCalc.finalTotal) && currentCalc.finalTotal >= 0 ? currentCalc.finalTotal : null,
      excluded: false,
      resolved: false
    };

    const key = leadDupKey(newLead);
    if (existing.some((it) => leadDupKey(it) === key)) {
      showLeadError('같은 별칭과 재확인 날짜의 미회신 견적이 이미 등록되어 있습니다.');
      return;
    }

    const ok = ctx.save({ leads: [...existing, newLead] });
    if (!ok) {
      showLeadError('목록 저장에 실패했습니다. 다시 시도해 주세요.');
      return;
    }
    elLeadAlias.value = '';
    elLeadDone.textContent = `${alias} 건을 문의 원문 없이 미회신 견적으로 등록했습니다.`;
    elLeadDone.hidden = false;
    elGoLeadsBtn.hidden = false;
    ctx.toast('놓친 매출 목록에 등록했습니다.');
  });

  elGoLeadsBtn.addEventListener('click', () => {
    ctx.go('leads');
  });

  root.querySelector('[data-action="fill-sample"]').addEventListener('click', () => {
    isSample = true;
    elSampleNote.hidden = false;
    elExtractMsg.hidden = true;
    elInquiry.value = '회의용 수제 도시락 15,000원 20개와 계절 과일컵 4,500원 20개 견적 문의드립니다.';
    replaceAllRows([
      { name: '회의용 수제 도시락', qty: '20', price: '15000' },
      { name: '계절 과일컵', qty: '20', price: '4500' }
    ]);
    elExtraLabel.value = '차량 배달비';
    elExtraAmt.value = '15000';
    elDiscLabel.value = '단체 주문 할인';
    elDiscAmt.value = '10000';
    elLeadAlias.value = '';
    calculateQuote();
  });

  root.querySelector('[data-action="reset-form"]').addEventListener('click', () => {
    isSample = false;
    elSampleNote.hidden = true;
    elExtractMsg.hidden = true;
    elInquiry.value = '';
    elExtraLabel.value = '';
    elExtraAmt.value = '';
    elDiscLabel.value = '';
    elDiscAmt.value = '';
    elLeadAlias.value = '';
    elLeadFollow.value = '';
    replaceAllRows([{ name: '', qty: '', price: '' }]);
    clearResult();
  });

  replaceAllRows([{ name: '', qty: '', price: '' }]);
}

function buildMonthOptionsList(todayStr, entries) {
  const set = new Set();
  const baseParts = todayStr.split('-').map(Number);
  const baseY = baseParts[0] || 2026;
  const baseM = baseParts[1] || 1;
  for (let offset = 0; offset < 12; offset += 1) {
    const dt = new Date(Date.UTC(baseY, baseM - 1 - offset, 1));
    const ym = `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    set.add(ym);
  }
  entries.forEach((it) => {
    if (typeof it.date === 'string' && it.date.length >= 7) {
      set.add(it.date.slice(0, 7));
    }
  });
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

function summarizeCashGroup(entries) {
  let sales = 0;
  let expense = 0;
  entries.forEach((it) => {
    sales += it.sales;
    expense += it.expense;
  });
  return {
    days: entries.length,
    sales,
    expense,
    net: sales - expense
  };
}

function formatNetCashText(ctx, net) {
  if (net < 0) return `적자 ${ctx.money(Math.abs(net))}`;
  if (net > 0) return `남은 금액 ${ctx.money(net)}`;
  return `수지 같음 (${ctx.money(0)})`;
}

export function cash(ctx) {
  const root = ctx.root;
  const profile = getProfile(ctx);
  let isSample = false;
  let sampleCash = [];
  let pendingOverwrite = null;
  let showAllMonthsList = false;

  root.innerHTML = `
    <h2>하루 매출과 지출 정리</h2>
    <p class="lead">날짜별 일매출과 지출을 기록해 매출에서 입력한 지출을 뺀 금액과 월별 흐름을 비교합니다.</p>
    <div class="actions">
      <button type="button" data-action="show-sample">예시 보기</button>
      <button type="button" data-action="reset-real">새로 쓰기</button>
    </div>
    <p class="note" data-role="sample-note" hidden>예시 장부 화면입니다. 실제 매출 자료와 섞이지 않으며 저장이나 삭제가 반영되지 않습니다. 실제 장부로 돌아가려면 새로 쓰기를 눌러 주세요.</p>
    ${renderProfileHint(ctx, profile)}
    <div class="split">
      <section class="stack">
        <h2>오늘 매출과 지출</h2>
        <label for="cs-date">날짜
          <input id="cs-date" type="date">
        </label>
        <div class="pair">
          <label for="cs-sales">일매출 (원)
            <input id="cs-sales" type="number" min="0" max="${MAX_MONEY}" step="1" inputmode="numeric" placeholder="0원인 날도 0 직접 입력">
          </label>
          <label for="cs-expense">입력할 지출 (원)
            <input id="cs-expense" type="number" min="0" max="${MAX_MONEY}" step="1" inputmode="numeric" placeholder="0원인 날도 0 직접 입력">
          </label>
        </div>
        <p class="muted">빈칸은 0원으로 처리하지 않습니다. 매출이나 지출이 없는 날은 숫자 0을 직접 입력해 주세요.</p>
        <label for="cs-cat">주요 지출 또는 메모 항목 (선택, 개인정보 입력 금지)
          <input id="cs-cat" type="text" maxlength="40" placeholder="예 식자재 구입, 포장 용기, 배달 정산">
        </label>
        <div class="stack" data-role="reuse-box" hidden>
          <p class="muted">자주 쓴 항목 다시 선택</p>
          <div class="actions" data-role="reuse-chips"></div>
        </div>

        <p class="error" data-role="error" hidden></p>

        <div class="stack" data-role="confirm-box" hidden>
          <p class="note" data-role="confirm-msg"></p>
          <div class="actions">
            <button type="button" class="primary" data-action="confirm-overwrite">확인하고 수정 저장</button>
            <button type="button" data-action="cancel-overwrite">수정 취소</button>
          </div>
        </div>

        <div class="actions">
          <button type="button" class="primary" data-action="save-cash">내역 저장</button>
        </div>
      </section>

      <section class="result stack">
        <h2>합계와 달별 비교</h2>
        <div class="pair">
          <label for="cs-base-month">기준 월 선택
            <select id="cs-base-month"></select>
          </label>
          <label for="cs-comp-month">비교할 월 선택
            <select id="cs-comp-month"></select>
          </label>
        </div>

        <div class="stack" data-role="base-summary">
          <p class="big" data-role="base-net"></p>
          <p class="error" data-role="base-deficit-alert" hidden></p>
          <p class="note" data-role="base-detail"></p>
        </div>

        <div class="stack">
          <h3>선택 월 비교 (매출에서 입력한 지출 차감 기준)</h3>
          <p class="note" data-role="compare-box"></p>
        </div>

        <div class="stack">
          <h3>전체 누적 합계</h3>
          <p class="muted" data-role="total-box"></p>
        </div>

        <div class="row">
          <h3 data-role="list-heading">일자별 기록</h3>
          <button type="button" class="link" data-action="toggle-scope">전체 월 기록 보기</button>
        </div>
        <div class="stack" data-role="entries-box"></div>
      </section>
    </div>
  `;

  bindProfileLink(root, ctx);

  const elDate = root.querySelector('#cs-date');
  const elSales = root.querySelector('#cs-sales');
  const elExpense = root.querySelector('#cs-expense');
  const elCat = root.querySelector('#cs-cat');
  const elReuseBox = root.querySelector('[data-role="reuse-box"]');
  const elReuseChips = root.querySelector('[data-role="reuse-chips"]');
  const elSampleNote = root.querySelector('[data-role="sample-note"]');
  const elError = root.querySelector('[data-role="error"]');
  const elConfirmBox = root.querySelector('[data-role="confirm-box"]');
  const elConfirmMsg = root.querySelector('[data-role="confirm-msg"]');
  const elBaseMonth = root.querySelector('#cs-base-month');
  const elCompMonth = root.querySelector('#cs-comp-month');
  const elBaseNet = root.querySelector('[data-role="base-net"]');
  const elBaseDeficit = root.querySelector('[data-role="base-deficit-alert"]');
  const elBaseDetail = root.querySelector('[data-role="base-detail"]');
  const elCompareBox = root.querySelector('[data-role="compare-box"]');
  const elTotalBox = root.querySelector('[data-role="total-box"]');
  const elListHeading = root.querySelector('[data-role="list-heading"]');
  const elScopeBtn = root.querySelector('[data-action="toggle-scope"]');
  const elEntriesBox = root.querySelector('[data-role="entries-box"]');

  elDate.value = ctx.today();

  function getEntries() {
    return isSample ? sampleCash : readRealCash(ctx);
  }

  function showError(msg) {
    elError.textContent = msg;
    elError.hidden = false;
  }

  function clearFeedback() {
    pendingOverwrite = null;
    elConfirmBox.hidden = true;
    elConfirmMsg.textContent = '';
    elError.hidden = true;
    elError.textContent = '';
  }

  function renderReuseCategories(entries) {
    const counts = new Map();
    entries.forEach((it) => {
      if (it.category) {
        counts.set(it.category, (counts.get(it.category) || 0) + 1);
      }
    });
    const topCats = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
      .slice(0, 6)
      .map((pair) => pair[0]);

    elReuseChips.replaceChildren();
    if (topCats.length === 0) {
      elReuseBox.hidden = true;
      return;
    }
    elReuseBox.hidden = false;
    topCats.forEach((label) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        clearFeedback();
        elCat.value = label;
      });
      elReuseChips.appendChild(btn);
    });
  }

  function syncMonthSelectors(entries, preferredBase = '') {
    const todayStr = ctx.today();
    const months = buildMonthOptionsList(todayStr, entries);
    const monthCounts = new Map();
    entries.forEach((it) => {
      const ym = it.date.slice(0, 7);
      monthCounts.set(ym, (monthCounts.get(ym) || 0) + 1);
    });

    const prevBase = preferredBase || elBaseMonth.value || todayStr.slice(0, 7);
    const prevComp = elCompMonth.value;

    elBaseMonth.replaceChildren();
    elCompMonth.replaceChildren();

    months.forEach((ym) => {
      const cnt = monthCounts.get(ym) || 0;
      const text = cnt > 0 ? `${formatMonthKor(ym)} (${cnt}일 기록)` : `${formatMonthKor(ym)} (기록 없음)`;
      const opt1 = document.createElement('option');
      opt1.value = ym;
      opt1.textContent = text;
      elBaseMonth.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = ym;
      opt2.textContent = text;
      elCompMonth.appendChild(opt2);
    });

    elBaseMonth.value = months.includes(prevBase) ? prevBase : months[0];
    if (prevComp && months.includes(prevComp) && prevComp !== elBaseMonth.value) {
      elCompMonth.value = prevComp;
    } else {
      const alt = months.find((m) => m !== elBaseMonth.value && (monthCounts.get(m) || 0) > 0)
        || months.find((m) => m !== elBaseMonth.value)
        || months[0];
      elCompMonth.value = alt;
    }
  }

  function renderSummaryAndList() {
    const entries = getEntries();
    renderReuseCategories(entries);

    const baseYm = elBaseMonth.value || ctx.today().slice(0, 7);
    const compYm = elCompMonth.value || baseYm;

    const baseEntries = entries.filter((it) => it.date.startsWith(baseYm));
    const compEntries = entries.filter((it) => it.date.startsWith(compYm));

    const baseSum = summarizeCashGroup(baseEntries);
    const compSum = summarizeCashGroup(compEntries);
    const totalSum = summarizeCashGroup(entries);

    if (baseSum.days === 0) {
      elBaseNet.textContent = `${formatMonthKor(baseYm)} 기록 없음`;
      elBaseDeficit.hidden = true;
      elBaseDetail.textContent = '선택한 기준 월에 입력된 내역이 없습니다. 기록하지 않은 날짜는 0원으로 계산하지 않습니다.';
    } else {
      elBaseNet.textContent = `${formatMonthKor(baseYm)} ${formatNetCashText(ctx, baseSum.net)}`;
      if (baseSum.net < 0) {
        elBaseDeficit.textContent = `적자 상태입니다. 입력한 지출이 일매출 합계보다 ${ctx.money(Math.abs(baseSum.net))} 많습니다.`;
        elBaseDeficit.hidden = false;
      } else {
        elBaseDeficit.hidden = true;
      }
      elBaseDetail.textContent = `기록 일수 ${baseSum.days}일 / 매출 합계 ${ctx.money(baseSum.sales)} / 입력한 지출 합계 ${ctx.money(baseSum.expense)}`;
    }

    if (baseYm === compYm) {
      elCompareBox.textContent = '비교할 월을 기준 월과 다른 달로 선택하면 두 달의 매출과 지출, 차액을 비교합니다.';
    } else if (baseSum.days === 0 || compSum.days === 0) {
      const missingMonth = baseSum.days === 0 ? formatMonthKor(baseYm) : formatMonthKor(compYm);
      elCompareBox.textContent = `${missingMonth}에 기록된 날짜가 없어 월별 증감을 계산하지 않습니다. 빈 달은 0원으로 오인하지 않습니다.`;
    } else {
      const salesDiff = baseSum.sales - compSum.sales;
      const expDiff = baseSum.expense - compSum.expense;
      const netDiff = baseSum.net - compSum.net;
      const salesWord = salesDiff === 0 ? '변동 없음' : (salesDiff > 0 ? `${ctx.money(salesDiff)} 증가` : `${ctx.money(Math.abs(salesDiff))} 감소`);
      const expWord = expDiff === 0 ? '변동 없음' : (expDiff > 0 ? `${ctx.money(expDiff)} 증가` : `${ctx.money(Math.abs(expDiff))} 감소`);
      const netTail = netDiff === 0 ? '변동 없음입니다' : (netDiff > 0 ? `${ctx.money(netDiff)} 개선했습니다` : `${ctx.money(Math.abs(netDiff))} 감소했습니다`);

      elCompareBox.textContent = `${formatMonthKor(compYm)} (${compSum.days}일 기록, ${formatNetCashText(ctx, compSum.net)}) 대비 ${formatMonthKor(baseYm)} 매출은 ${salesWord}, 입력한 지출은 ${expWord}, 매출에서 입력한 지출을 뺀 차액은 ${netTail}.`;
    }

    if (totalSum.days === 0) {
      elTotalBox.textContent = '아직 저장된 일자별 매출 및 지출 기록이 없습니다.';
    } else {
      elTotalBox.textContent = `총 ${totalSum.days}일 기록 / 누적 매출 ${ctx.money(totalSum.sales)} / 누적 입력 지출 ${ctx.money(totalSum.expense)} / 누적 차액 ${formatNetCashText(ctx, totalSum.net)}`;
    }

    const visibleEntries = showAllMonthsList ? entries : baseEntries;
    elListHeading.textContent = showAllMonthsList
      ? `전체 일자별 기록 (${entries.length}일)`
      : `${formatMonthKor(baseYm)} 일자별 기록 (${baseEntries.length}일)`;
    elScopeBtn.textContent = showAllMonthsList ? '선택한 기준 월만 보기' : '전체 월 기록 보기';

    elEntriesBox.replaceChildren();
    if (visibleEntries.length === 0) {
      const emptyMsg = document.createElement('p');
      emptyMsg.className = 'muted';
      emptyMsg.textContent = showAllMonthsList
        ? '저장된 내역이 없습니다.'
        : `${formatMonthKor(baseYm)}에 저장된 내역이 없습니다.`;
      elEntriesBox.appendChild(emptyMsg);
      return;
    }

    visibleEntries.forEach((item) => {
      const net = item.sales - item.expense;
      const card = document.createElement('div');
      card.className = 'item stack';

      const top = document.createElement('div');
      top.className = 'row';
      const dateTitle = document.createElement('strong');
      dateTitle.textContent = item.category ? `${item.date} (${item.category})` : item.date;
      top.appendChild(dateTitle);

      const netBadge = document.createElement('span');
      netBadge.className = net < 0 ? 'error' : 'muted';
      netBadge.textContent = formatNetCashText(ctx, net);
      top.appendChild(netBadge);
      card.appendChild(top);

      const detail = document.createElement('p');
      detail.className = 'muted';
      detail.textContent = `일매출 ${ctx.money(item.sales)} / 입력 지출 ${ctx.money(item.expense)}`;
      card.appendChild(detail);

      const actions = document.createElement('div');
      actions.className = 'actions';

      const btnLoad = document.createElement('button');
      btnLoad.type = 'button';
      btnLoad.textContent = '입력칸으로 불러오기';
      btnLoad.addEventListener('click', () => {
        clearFeedback();
        elDate.value = item.date;
        elSales.value = String(item.sales);
        elExpense.value = String(item.expense);
        elCat.value = item.category || '';
        ctx.toast(`${item.date} 내역을 입력칸에 불러왔습니다.`);
      });
      actions.appendChild(btnLoad);

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.textContent = '삭제';
      btnDel.addEventListener('click', () => {
        clearFeedback();
        if (isSample) {
          showError('예시 장부에서는 삭제할 수 없습니다. 새로 쓰기를 눌러 실제 장부를 이용해 주세요.');
          return;
        }
        const next = readRealCash(ctx).filter((entry) => entry.date !== item.date);
        const ok = ctx.save({ cash: next });
        if (!ok) {
          showError('삭제 저장에 실패했습니다.');
          return;
        }
        ctx.toast(`${item.date} 내역을 삭제했습니다.`);
        syncMonthSelectors(next, elBaseMonth.value);
        renderSummaryAndList();
      });
      actions.appendChild(btnDel);

      card.appendChild(actions);
      elEntriesBox.appendChild(card);
    });
  }

  function validateCashForm() {
    const dateVal = elDate.value;
    if (!isValidDateStr(dateVal)) {
      return { ok: false, error: '날짜를 올바르게 선택해 주세요.' };
    }
    const salesRes = parseSafeInt(elSales.value, { min: 0, max: MAX_MONEY, allowEmpty: false });
    if (!salesRes.ok) {
      return {
        ok: false,
        error: salesRes.empty
          ? '일매출이 비어 있습니다. 빈칸은 0원으로 처리하지 않으니 매출이 없는 날은 숫자 0을 직접 입력해 주세요.'
          : `일매출은 0원부터 ${ctx.money(MAX_MONEY)} 사이의 정수로 입력해 주세요.`
      };
    }
    const expRes = parseSafeInt(elExpense.value, { min: 0, max: MAX_MONEY, allowEmpty: false });
    if (!expRes.ok) {
      return {
        ok: false,
        error: expRes.empty
          ? '지출 칸이 비어 있습니다. 빈칸은 0원으로 처리하지 않으니 지출이 없는 날은 숫자 0을 직접 입력해 주세요.'
          : `입력할 지출은 0원부터 ${ctx.money(MAX_MONEY)} 사이의 정수로 입력해 주세요.`
      };
    }
    const category = cleanText(elCat.value, 40);
    if (hasPersonalContact(category)) {
      return {
        ok: false,
        error: '항목 메모에 전화번호나 이메일 같은 고객 개인정보를 저장할 수 없습니다. 식자재 구입처럼 지출 성격만 적어 주세요.'
      };
    }
    return {
      ok: true,
      record: {
        date: dateVal,
        sales: salesRes.value,
        expense: expRes.value,
        category
      }
    };
  }

  function commitCashRecord(record, isUpdate) {
    const current = readRealCash(ctx);
    if (!isUpdate && current.length >= MAX_CASH_DAYS) {
      showError(`장부는 최대 ${MAX_CASH_DAYS}일까지 보관할 수 있습니다.`);
      return;
    }
    const filtered = current.filter((it) => it.date !== record.date);
    const next = [...filtered, record].sort((a, b) => b.date.localeCompare(a.date));
    const ok = ctx.save({ cash: next });
    if (!ok) {
      showError('장부 저장에 실패했습니다. 다시 시도해 주세요.');
      return;
    }
    clearFeedback();
    elSales.value = '';
    elExpense.value = '';
    elCat.value = '';
    ctx.toast(isUpdate ? `${record.date} 내역을 수정했습니다.` : `${record.date} 내역을 저장했습니다.`);
    syncMonthSelectors(next, record.date.slice(0, 7));
    renderSummaryAndList();
  }

  [elDate, elSales, elExpense, elCat].forEach((inp) => {
    inp.addEventListener('input', clearFeedback);
    inp.addEventListener('change', clearFeedback);
  });

  elBaseMonth.addEventListener('change', renderSummaryAndList);
  elCompMonth.addEventListener('change', renderSummaryAndList);

  elScopeBtn.addEventListener('click', () => {
    showAllMonthsList = !showAllMonthsList;
    renderSummaryAndList();
  });

  root.querySelector('[data-action="save-cash"]').addEventListener('click', () => {
    clearFeedback();
    if (isSample) {
      showError('예시 장부 화면에서는 저장할 수 없습니다. 새로 쓰기를 눌러 실제 장부에 기록해 주세요.');
      return;
    }
    const check = validateCashForm();
    if (!check.ok) {
      showError(check.error);
      return;
    }
    const existing = readRealCash(ctx).find((it) => it.date === check.record.date);
    if (existing) {
      pendingOverwrite = check.record;
      const oldMemo = existing.category || '없음';
      const newMemo = check.record.category || '없음';
      const memoDropMsg = existing.category && !check.record.category
        ? ` 새 메모를 비워 두어 기존 메모(${existing.category})가 삭제됩니다.`
        : '';
      elConfirmMsg.textContent = `${existing.date} 날짜에 이미 저장된 내역(일매출 ${ctx.money(existing.sales)}, 입력 지출 ${ctx.money(existing.expense)}, 메모 ${oldMemo})이 있습니다. 새로 입력한 내용(일매출 ${ctx.money(check.record.sales)}, 입력 지출 ${ctx.money(check.record.expense)}, 메모 ${newMemo})으로 수정할까요?${memoDropMsg}`;
      elConfirmBox.hidden = false;
      return;
    }
    commitCashRecord(check.record, false);
  });

  root.querySelector('[data-action="confirm-overwrite"]').addEventListener('click', () => {
    if (!pendingOverwrite || isSample) {
      clearFeedback();
      return;
    }
    const target = pendingOverwrite;
    commitCashRecord(target, true);
  });

  root.querySelector('[data-action="cancel-overwrite"]').addEventListener('click', clearFeedback);

  root.querySelector('[data-action="show-sample"]').addEventListener('click', () => {
    const todayStr = ctx.today();
    const [y, m] = todayStr.split('-').map(Number);
    const prevDateObj = new Date(Date.UTC(y, m - 2, 15));
    const prevYm = `${String(prevDateObj.getUTCFullYear()).padStart(4, '0')}-${String(prevDateObj.getUTCMonth() + 1).padStart(2, '0')}`;
    const curYm = todayStr.slice(0, 7);

    isSample = true;
    sampleCash = [
      { date: todayStr, sales: 480000, expense: 195000, category: '식자재 구입' },
      { date: addDaysStr(todayStr, -1), sales: 210000, expense: 340000, category: '포장 용기 대량 구입' },
      { date: addDaysStr(todayStr, -2), sales: 520000, expense: 180000, category: '배달 수수료 및 재료' },
      { date: `${prevYm}-20`, sales: 390000, expense: 160000, category: '식자재 구입' },
      { date: `${prevYm}-12`, sales: 410000, expense: 290000, category: '주방 소모품' }
    ].sort((a, b) => b.date.localeCompare(a.date));

    elSampleNote.hidden = false;
    clearFeedback();
    syncMonthSelectors(sampleCash, curYm);
    elCompMonth.value = prevYm;
    renderSummaryAndList();
  });

  root.querySelector('[data-action="reset-real"]').addEventListener('click', () => {
    isSample = false;
    sampleCash = [];
    showAllMonthsList = false;
    elSampleNote.hidden = true;
    elDate.value = ctx.today();
    elSales.value = '';
    elExpense.value = '';
    elCat.value = '';
    clearFeedback();
    const realEntries = readRealCash(ctx);
    syncMonthSelectors(realEntries, ctx.today().slice(0, 7));
    renderSummaryAndList();
  });

  const initialEntries = readRealCash(ctx);
  syncMonthSelectors(initialEntries, ctx.today().slice(0, 7));
  renderSummaryAndList();
}

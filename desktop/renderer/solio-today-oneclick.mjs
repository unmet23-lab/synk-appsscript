/* 솔리오 「오늘」 첫 화면의 장면(2026-12-13 메뉴 정리 1단계, docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3-2절). DOM이 없다.
   점검실 원클릭과 사무실 원클릭 두 콕핏의 줄을 네 묶음으로 나눠 한 장으로 합친다. 줄의 판정, 글, 여는 곳은 두 콕핏(solio-oneclick-hub.mjs)이
   지은 것을 그대로 쓰고, 여기서는 묶고 세고 고르기만 한다. 단계와 진행, 마지막 점검 시각은 조정기의 오늘 회차 한 장(run)에서만 읽는다.
   끝낸 것은 이번 누름에서 점검했고 양호인 줄만 센다. 확인 전, 최신화 중, 이번에 점검하지 못한 줄은 끝낸 것으로 세지 않는다(설계 1절 3항).
   화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */
import { agoWords, cleanText } from './solio-oneclick-hub.mjs';

/* 네 묶음. 판정이 off(이 계정에 없는 방)인 줄은 묶음과 개수에서 빠진다 */
export const TODAY_GROUPS = Object.freeze([
  Object.freeze({ key: 'pc', name: 'PC와 파일', rows: Object.freeze(['pc', 'backup', 'update']) }),
  Object.freeze({ key: 'ai', name: 'AI 도구', rows: Object.freeze(['ai', 'runtime', 'rsi']) }),
  Object.freeze({ key: 'work', name: '손님과 일', rows: Object.freeze(['todo', 'sns']) }),
  Object.freeze({ key: 'biz', name: '사이트와 사업', rows: Object.freeze(['site', 'biz']) }),
]);
/* 오늘 회차가 도는 차례. 묶음 차례와 같아 묶음이 위에서 아래로 한 번씩만 돈다(설계 3-2절 「도는 차례」).
   점검실 회차에는 이 목록을, 사무실 회차에는 아래 차례로 줄 세운 그 계정의 줄 열쇠를 넘긴다 */
export const TODAY_CHECKUP_STEPS = Object.freeze(['pc', 'backup', 'update', 'ai', 'runtime']);
export const TODAY_OFFICE_ORDER = Object.freeze(['rsi', 'todo', 'sns', 'site', 'biz']);
export const todayOfficeSteps = steps => (Array.isArray(steps) ? [...steps].filter(k => TODAY_OFFICE_ORDER.includes(k)).sort((a, b) => TODAY_OFFICE_ORDER.indexOf(a) - TODAY_OFFICE_ORDER.indexOf(b)) : []);
export const TODAY_ROW_NAME = Object.freeze({
  pc: '보안과 저장 공간', backup: '업무 파일 백업', update: '앱 새 판',
  ai: 'AI 구독과 비용', runtime: 'AI 도구 연결', rsi: '시스템 건강',
  todo: '일감과 문의', sns: 'SNS 계정',
  site: '내 사이트', biz: '내 가게 정보와 조사',
});
/* 직접 챙길 것의 차례: 손님이 기다리는 것부터 */
export const TODAY_PICK_ORDER = Object.freeze(['todo', 'backup', 'pc', 'ai', 'runtime', 'sns', 'site', 'biz', 'update', 'rsi']);
export const TODAY_PICK_MAX = 3;
/* 처음 한 번 해 두면 되는 줄의 순위 자리 글과 머리 아래 한 줄(메뉴 정리 2단계 4-2절) */
export const TODAY_SETUP_RANK = '처음 한 번';
export const TODAY_SETUP_LINE = '처음 한 번 해 두면 되는 것이 있습니다.';
/* 주 단추는 누르면 실제로 하는 일만 말한다(GPT 검수 GB8 · GC1). 끝난 뒤 다시 눌러도 같은 일이 다시 돈다(GPT 2차 검수 GB1) */
export const TODAY_CTA = Object.freeze({
  plain: '지금 점검하기', backup: '점검하고 백업하기', free: '공간 비우고 백업하기',
  plainAgain: '다시 점검하기', backupAgain: '다시 점검하고 백업하기', freeAgain: '다시 비우고 백업하기',
});
export const TODAY_LEAD = Object.freeze({ plain: '한 번에 점검합니다.', backup: '점검하고 백업까지 한 번에 합니다.', free: '공간을 비우고 백업까지 한 번에 합니다.' });
export const TODAY_FIRSTRUN = '처음 안내 시작하기';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const KOR = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
/* 「한 가지」 … 「열두 가지」, 열셋부터는 「13가지」 */
export const countWords = n => (Number.isInteger(n) && n > 0 && n < KOR.length ? `${KOR[n]} 가지` : `${Math.max(0, Math.trunc(Number(n) || 0))}가지`);
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
// 수와 단위: 개, 건, 곳, %, GB처럼 수에 붙여 읽는 단위는 붙이고(3건, 12%, 6GB) 「현재 판」 같은 말은 띄운다
export const valueWords = (value, unit) => { const v = String(value ?? '').trim(), u = String(unit ?? '').trim(); return !v ? '' : !u ? v : /^(개|건|곳|%|[KMGT]B\b)/.test(u) ? v + u : `${v} ${u}`; };
// 이름과 판정을 잇는다. 판정의 첫 낱말이 이름의 끝 낱말과 같으면 한 번만 쓴다(「내 가게 정보와 조사」와 「조사 전」은 「내 가게 정보와 조사 전」)
export const nameWord = (name, word) => { const n = String(name || '').trim(), w = String(word || '').trim(); if (!w) return n; const last = n.split(' ').pop(); return last && (w === last || w.startsWith(last + ' ')) ? n + w.slice(last.length) : `${n} ${w}`.trim(); };
export const dateWords = now => { const d = new Date(now); return Number.isFinite(d.getTime()) ? `${d.getMonth() + 1}월 ${d.getDate()}일 ${DAYS[d.getDay()]}요일` : ''; };

/* 단추 글은 줄 열쇠가 아니라 실제로 여는 곳으로 정한다(설계 3-2절 표). 같은 pc 줄도 진단 다리가 없으면 백업 방을 연다 */
const ROOM_VERB = Object.freeze({ backup: '백업 열기', subs: '구독 보기', workflows: '협업 흐름 보기', todo: '일감 보기', health: 'SNS 상태 보기', visits: '사이트 보기', rsi: '시스템 건강 보기', bizplan: 'AI 심사 열기' });
export function openLabel(open) {
  if (!isObj(open)) return '';
  if (open.kind === 'aside') return open.key === 'pc' ? 'PC 진단 보기' : open.key === 'settings' && open.focus === 'update' ? '새 판 보기' : '자세히 보기';
  if (open.kind === 'office-feature') return ['competitors', 'contests', 'oss'].includes(open.feature) ? '조사 결과 보기' : open.feature === 'auto-reply' ? '답장 초안 보기' : '자세히 보기';
  if (open.kind === 'room') return ROOM_VERB[open.key] || '자세히 보기';
  return '자세히 보기';
}
const groupOf = key => TODAY_GROUPS.find(g => g.rows.includes(key))?.key || null;
/* 줄의 단추 글. 콕핏이 따로 준 글(백업이 멈췄으면 「백업 상태 보기」)이 있으면 그것을 쓴다(메뉴 정리 2단계 4-1절) */
const labelOf = x => (typeof x.openLabel === 'string' && x.openLabel ? cleanText(x.openLabel) : isObj(x.open) ? openLabel(x.open) : '');
/* 켜기 안내(수집기 3-2절의 글). 조정기가 solio-collect-model.mjs collectConsent로 지어 넘긴다 */
const consentOf = c => (!isObj(c) ? null : {
  again: cleanText(c.again || ''), head: cleanText(c.head || ''), listTitle: cleanText(c.listTitle || ''),
  list: Array.isArray(c.list) ? c.list.filter(x => typeof x === 'string' && x.trim()).map(cleanText) : [], market: cleanText(c.market || ''),
  confirm: cleanText(c.confirm || ''), cancel: cleanText(c.cancel || ''),
});
/* 오늘이 여는 부서 기능은 그 부서에서만 연다. 부서가 사라졌으면 다른 부서로 대신 열지 않고 이유를 말한다(아스트라 설계 검토, 컨트롤러 oneclickRunHere strict) */
const openOf = open => (!isObj(open) ? null : open.kind === 'office-feature' ? { ...open, strict: true } : { ...open });

/* 오늘 장면.
   checkup · office: 두 콕핏 장면(buildOneclickCockpit, buildOfficeCockpit). 조정기가 이 계정의 회차를 얹어 넘긴다.
   run: 이 계정의 오늘 회차 한 장({ stage: checkup · office · done · aborted, officeStarted, doneAt }). 다른 계정의 것은 넘기지 않는다.
   firstrun: 처음 안내를 아직 마치지 않았다. spots: 아래 세 자리({ shortform, bizplanLine }).
   schedule: 매일 정한 시각 점검의 한 줄({ line, saysLast, run }, 메뉴 정리 2단계 2절). 꺼져 있으면 넘기지 않는다.
   fixes: 그 자리에서 끝내는 단추(메뉴 정리 2단계 4-1절). { [줄 열쇠]: { id, label, busy, note, fail, failOpen, failLabel, consent } }.
     단추를 세울지는 다리를 가진 조정기가 정하고, 여기서는 그 줄에 싣기만 한다. label이 비면 단추 없이 결과 한 줄만 남는다 */
export function buildTodayOneclick({ checkup = null, office = null, run = null, firstrun = false, spots = null, schedule = null, fixes = null, now = Date.now() } = {}) {
  if (!isObj(checkup) || checkup.visible !== true) return { visible: false };
  const r = isObj(run) ? run : null;
  const stage = r && ['checkup', 'office', 'done', 'aborted'].includes(r.stage) ? r.stage : null;
  const officeOn = isObj(office) && office.visible === true;
  const live = row => isObj(row) && typeof row.key === 'string' && row.tone !== 'off';
  const byKey = new Map([
    ...(Array.isArray(checkup.rows) ? checkup.rows : []).filter(live).map(x => [x.key, { ...x, from: 'checkup' }]),
    ...(officeOn && Array.isArray(office.rows) ? office.rows : []).filter(live).map(x => [x.key, { ...x, from: 'office' }]),
  ]);
  const ordered = TODAY_GROUPS.flatMap(g => g.rows.map(k => byKey.get(k)).filter(Boolean));
  const total = ordered.length;
  const running = stage === 'checkup' || stage === 'office';
  // 이번 누름에서 점검한 줄. 점검실 줄의 결과는 누를 때 비우므로 회차가 있으면 믿는다.
  // 사무실 줄은 이번 누름의 사무실 회차가 시작된 뒤에만 믿는다. 그 전에는 지난 누름의 결과를 갖고 있어도 대기다(설계 3-2절 「오늘 회차 한 장」).
  // 단계가 건너뛴 줄(skip: 이 PC에 그 다리가 없음, 회차가 버려짐)은 점검한 것으로 세지 않는다(아스트라 설계 검토)
  const officeStarted = !!r && r.officeStarted === true;
  const ran = x => (typeof x.result === 'string' ? x.result === 'done' || x.result === 'warn' : x.checked === true);
  const ranNow = x => !!r && ran(x) && (x.from === 'checkup' || officeStarted);
  // 이번 회차가 거쳐 간 줄. 건너뛴 줄(skip)도 지나간 차례다. 도는 동안의 차례(막대, 단추와 머리의 수)와 묶음의 대기와 마침은 이것으로 센다.
  // 끝낸 셈과 멈춘 회차의 결과 보이기는 위의 ranNow 그대로다(카본 검수 B1)
  const passedNow = x => !!r && (typeof x.result === 'string' ? ['done', 'warn', 'skip'].includes(x.result) : x.checked === true) && (x.from === 'checkup' || officeStarted);
  const anyRan = ordered.some(ranNow);
  const phase = running ? 'running' : stage === 'done' || (stage === 'aborted' && anyRan) ? 'done' : 'idle';
  const nowKey = stage === 'checkup' ? (checkup.phase === 'running' ? checkup.stepKey || null : null)
    : stage === 'office' && officeOn && office.phase === 'running' ? office.stepKey || null : null;
  const step = phase === 'done' ? total : phase === 'running' ? ordered.filter(passedNow).length : 0;
  const percent = total ? Math.round((step / total) * 100) : 0;
  // 도는 동안 단추와 머리의 수는 지금 점검하는 차례다(묶음의 「점검 중 2/3」과 같은 뜻). 막대는 거쳐 간 수(step)로 찬다
  const pos = phase === 'running' ? Math.min(total, step + 1) : step;

  // 셈: 끝낸 것(ok)은 이번에 점검한 양호 줄만, 챙길 것(k)은 경고 줄, 처음 설정(s)은 처음 한 번으로 챙길 것에 실제로 선 줄,
  // 나머지(확인 전 · 최신화 중 · 이번에 점검하지 못한 줄과 셋에서 잘린 처음 설정 줄)는 확인 못한 것(m)이다. 한 줄을 두 번 세지 않는다(메뉴 정리 2단계 4-2절)
  const warnRows = ordered.filter(x => x.tone === 'warn');
  const okCount = ordered.filter(x => x.tone === 'ok' && ranNow(x)).length;
  // 직접 챙길 것: 끝난 뒤에만, 경고 줄을 손님이 기다리는 차례로 먼저, 그 뒤에 처음 설정 줄을 합쳐 셋까지 둔다.
  // 처음 설정은 그 줄이 경고도 끝냄도 아닐 때만 선다. 경고인 줄은 경고로만 선다
  const rank = key => { const i = TODAY_PICK_ORDER.indexOf(key); return i < 0 ? TODAY_PICK_ORDER.length : i; };
  const byRank = (a, b) => rank(a.key) - rank(b.key);
  const sorted = phase === 'done' ? [...warnRows].sort(byRank) : [];
  const setupRows = phase === 'done' ? ordered.filter(x => isObj(x.setup) && x.tone !== 'warn' && !(x.tone === 'ok' && ranNow(x))).sort(byRank) : [];
  const shownWarn = sorted.slice(0, TODAY_PICK_MAX);
  const shownSetup = setupRows.slice(0, Math.max(0, TODAY_PICK_MAX - shownWarn.length));
  const k = warnRows.length, s = shownSetup.length, m = Math.max(0, total - okCount - k - s);

  // 그 자리에서 끝내는 단추와 그 결과 한 줄(메뉴 정리 2단계 4-1절). 단추 글이 없으면 결과 한 줄만 남는다
  const fixOf = key => {
    const f = isObj(fixes) && isObj(fixes[key]) ? fixes[key] : null;
    if (!f || typeof f.id !== 'string' || !f.id) return null;
    const label = cleanText(typeof f.label === 'string' ? f.label : ''), note = cleanText(typeof f.note === 'string' ? f.note : '');
    if (!label && !note) return null;
    const failOpen = f.fail === true && isObj(f.failOpen) ? { ...f.failOpen } : null;
    return { id: f.id, label, busy: f.busy === true, note, fail: f.fail === true, failOpen, failLabel: failOpen ? cleanText(f.failLabel || openLabel(failOpen)) : '',
      consent: f.busy === true ? null : consentOf(f.consent) };
  };
  const act = isObj(checkup.actions) ? checkup.actions : {};
  const kind = act.free ? 'free' : act.backup ? 'backup' : 'plain';
  // 저절로 돈 회차는 백업과 공간 비우기를 하지 않았으므로, 그 뒤의 주 단추는 「다시」를 붙이지 않는다(메뉴 정리 2단계 2절)
  const again = phase === 'done' && (kind === 'plain' || r?.auto !== true);
  const cta = phase === 'running'
    ? { label: `점검 중 ${pos}/${total}`, busy: true, disabled: true, kind, again: false }
    : { label: TODAY_CTA[again ? `${kind}Again` : kind], busy: false, disabled: total === 0, kind, again };

  const N = countWords(total);
  const stopped = stage === 'aborted';
  let say, sub;
  if (phase === 'running') { say = [`${N}를 점검하는 중,`, '다른 일을 하셔도 됩니다.']; sub = '끝나면 직접 챙길 것만 여기에 모아 둡니다.'; }
  else if (phase === 'done') {
    const rest = m ? `연결 전이거나 확인 전인 ${countWords(m)}는 오른쪽에 있습니다.` : '';
    // 도중에 멈춘 회차는 끝냈다고 하지 않는다(설계 1절 3항)
    if (stopped) say = ['점검이 중간에 멈췄습니다.', k ? `${countWords(k)}는 챙겨 주세요.` : '다시 점검하면 남은 것을 확인합니다.'];
    else if (!k && !m && !s) say = [`${N}를 모두 끝냈습니다.`, '오늘은 더 챙길 것이 없습니다.'];
    else if (!k) say = ['점검을 마쳤습니다.', '지금 직접 챙길 것은 없습니다.'];
    else if (!m && !s && okCount > 0) say = [`${countWords(okCount)}는 끝냈습니다.`, `${countWords(k)}만 챙겨 주세요.`];
    else say = ['점검을 마쳤습니다.', `${countWords(k)}만 챙겨 주세요.`];
    // 머리의 「n 가지만 챙겨 주세요」는 경고(k)만 말한다. 경고 없이 처음 설정만 있으면 그 아래에 한 줄을 둔다
    sub = [!stopped && !k && s ? TODAY_SETUP_LINE : '', rest].filter(Boolean).join(' ');
  } else {
    say = [`오늘 챙길 ${N},`, TODAY_LEAD[kind]];
    sub = '끝나면 직접 챙길 것만 남겨 드립니다.';
  }

  const groups = TODAY_GROUPS.map(g => {
    const rows = g.rows.map(key => byKey.get(key)).filter(Boolean);
    if (!rows.length) return null;
    const n = rows.length, past = rows.filter(passedNow).length, warn = rows.filter(x => x.tone === 'warn').length;
    let state = '', st = '';
    if (phase === 'running') {
      if (nowKey && rows.some(x => x.key === nowKey)) { state = 'run'; st = `점검 중 ${Math.min(n, past + 1)}/${n}`; }
      else if (past < n) { state = 'wait'; st = past ? `${past}/${n}` : '대기'; }
      else { state = 'done'; st = warn ? `챙길 일 ${warn}건` : rows.every(x => x.tone === 'ok') ? '정상' : '마침'; }
    }
    const name = x => TODAY_ROW_NAME[x.key] || cleanText(x.title || '');
    // 끝난 뒤에는 줄마다 「이름 판정」을 이은 결과 한 줄, 그 밖에는 점검할 것의 이름만
    const line = phase === 'done' ? rows.map(x => nameWord(name(x), cleanText(x.word || ''))).join(', ') : rows.map(name).join(', ');
    // 묶음 시트의 한 줄: 끝난 뒤에는 챙길 일, 확인하지 못한 것, 모두 마침 순으로 하나만 말한다
    const unsure = rows.filter(x => x.tone !== 'warn' && !(x.tone === 'ok' && ranNow(x))).length;
    const lead = phase === 'done' ? (warn ? `직접 챙길 일이 ${warn}건 있습니다.` : unsure ? `아직 확인하지 못한 ${countWords(unsure)}가 있습니다.` : `${countWords(n)} 모두 점검을 마쳤습니다.`)
      : phase === 'running' ? '점검하는 중입니다. 끝나면 줄마다 결과가 섭니다.' : `이 묶음에서 점검하는 ${countWords(n)}입니다.`;
    return {
      key: g.key, name: g.name, state, st, line: cleanText(line), warn, lead,
      rows: rows.map(x => ({ key: x.key, name: name(x), title: cleanText(x.title || ''), tone: x.tone, word: cleanText(x.word || ''),
        value: x.value ? String(x.value) : '', unit: x.unit ? String(x.unit) : '', val: x.value ? valueWords(x.value, x.unit) : '', line: cleanText(x.line || ''), open: openOf(x.open),
        label: labelOf(x), fix: fixOf(x.key) })),
    };
  }).filter(Boolean);

  // 직접 챙길 것의 카드. 경고 줄은 「n순위」, 처음 설정 줄은 「처음 한 번」이고 그 줄의 처음 설정 글과 여는 곳을 쓴다.
  // 여는 곳이 없는 경고 줄은 그 묶음 시트를 여는 단추를 단다(머리글의 k와 늘 맞는다)
  const card = (x, i, su) => {
    const open = openOf(su ? su.open : x.open);
    return {
      key: x.key, rank: su ? TODAY_SETUP_RANK : `${i + 1}순위`, setup: !!su, word: cleanText((su ? su.word : x.word) || ''),
      count: !su && x.value ? cleanText(valueWords(x.value, x.unit)) : '',
      title: cleanText((su ? su.title : x.title) || ''), line: cleanText((su ? su.line : x.line) || ''), open, group: groupOf(x.key),
      label: su && typeof su.label === 'string' && su.label.trim() ? cleanText(su.label) : !su && typeof x.openLabel === 'string' && x.openLabel ? cleanText(x.openLabel) : isObj(open) ? openLabel(open) : '묶음 보기',
      fix: fixOf(x.key),
    };
  };
  const picks = [...shownWarn.map((x, i) => card(x, i, null)), ...shownSetup.map((x, i) => card(x, i, x.setup))];
  // 셋에서 잘린 경고 줄만 「그 밖에」로 센다. 잘린 처음 설정 줄은 m에 들어 아래 한 줄이 오른쪽 묶음으로 안내한다
  const more = Math.max(0, sorted.length - shownWarn.length);

  const last = r && typeof r.doneAt === 'number' && phase === 'done' ? agoWords(r.doneAt, now) : '';
  const doing = stage === 'checkup' ? checkup.foot : stage === 'office' && officeOn ? office.foot : '';
  // 매일 점검 한 줄은 왼쪽에 선다. 도는 동안에는 막대에 자리를 내준다
  const schedLine = isObj(schedule) ? cleanText(typeof schedule.line === 'string' ? schedule.line : '') : '';
  const sched = schedLine && phase !== 'running' ? { line: schedLine, run: isObj(schedule.run) ? { ...schedule.run } : null } : null;
  // 오른쪽 머리 아래 한 줄. 끝난 뒤에는 마지막 점검 때(앱을 다시 켜면 모르므로 이번 실행에서 점검한 때만).
  // 매일 점검 한 줄이 왼쪽에서 마지막 점검을 말하면 오른쪽에서 되풀이하지 않는다
  const saysLast = !!sched && schedule.saysLast === true;
  const chief = phase === 'running' ? cleanText(doing || '') : phase === 'idle' ? '이 PC와 계정에서 쓰는 것만 골라 점검합니다.'
    : stopped ? '점검이 중간에 멈췄습니다. 다시 점검하면 남은 것을 확인합니다.' : last && !saysLast ? `마지막 점검 ${last}` : '';
  const sp = isObj(spots) ? spots : {};
  const bizLine = cleanText(typeof sp.bizplanLine === 'string' ? sp.bizplanLine : '');
  return {
    visible: true, phase, date: dateWords(now), say: say.map(cleanText), sub: cleanText(sub),
    chief,
    head: { title: phase === 'done' ? '오늘 점검한 것' : phase === 'running' ? '지금 점검하는 것' : '오늘 점검할 것', count: phase === 'done' ? '' : phase === 'running' ? `${pos}/${total}` : `${total}가지` },
    cta, step, total, percent,
    firstrun: firstrun === true && phase !== 'running' ? { label: TODAY_FIRSTRUN, run: { kind: 'room', key: 'todo' } } : null,
    sched,
    ok: okCount, warn: k, setup: s, unsettled: m,
    picks, more, moreLine: more ? `그 밖에 ${more}건은 오른쪽 묶음에 있습니다.` : '',
    groups,
    spots: [
      { key: 'setup', label: '내 AI 세팅', line: '사업계획서 정본과 브랜드를 내 AI가 읽도록 둡니다.', run: { kind: 'nav', target: 'design' } },
      ...(sp.shortform === true ? [{ key: 'shortform', label: '가게 숏폼', line: '매장 사진으로 15초 세로 홍보 영상을 만듭니다.', run: { kind: 'room', key: 'shortform' } }] : []),
      { key: 'bizplan', label: '사업계획서', line: bizLine && bizLine !== '계획서를 놓으면 시작합니다' ? bizLine : 'AI 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.', run: { kind: 'room', key: 'bizplan' } },
    ],
  };
}

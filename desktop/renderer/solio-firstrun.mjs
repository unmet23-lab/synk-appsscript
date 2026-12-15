// 솔리오 「처음 안내」(docs/디자인/솔리오_12월_20261201/README.md 「원클릭 기준 다섯」 3, 12월 순서 12-02 ~ 03). DOM이 없다.
// 처음 한 번만 첫 화면 카드 더미 맨 앞에 서는 카드 한 장이다. 꽉 찬 단추는 「이대로 시작」 하나이고, 누르면 추천값으로 끝까지 간다.
// 고르는 것은 「바꾸기」 안에 두고 기본값이 추천안이다. 담는 차례는 유호님 11-23 말씀 그대로다(PC 진단 설계 2절):
//   사업계획서 → AI 팀 → 이 PC에 이렇게 맞췄습니다 → 맞춘 기능 켜기
// · AI 팀은 사무실 일 맡기기가 도는 판(본체 office-task-runtime.cjs의 enabled, 사무실 판에 tasking이 실려 옴)에서만 선다. 손님 구독 연결은 두 회사 답이 온 뒤 켠다(결정 12-01 첫째).
// · 구독 로그인 파일과 토큰은 읽지 않는다. 내 PC 진단(본체 pc-profile.cjs)이 이미 잰 「있는지만」을 쓴다(11-24 원칙).
// · 켜는 단계에는 이 회원에게 실제로 열린 기능만 넣는다. 원클릭(업무 백업)은 본체가 볼 계정에만 available:true로 답한다.
// · 한 번 끝내면 이 PC에 계정마다 적어 두고 다시 묻지 않는다. 설정 방의 「처음 안내」 줄에서 다시 연다.
// 컨트롤러(orb-face.mjs)가 장면을 짓고, 화면은 solio-firstrun-view.mjs가 그린다. 시험: desktop/tests/solio-firstrun.test.mjs
import { officeCapacity, countWord } from './office-model.mjs';
import { josa } from './solio-today.mjs';
import { sizeWords } from './pc-fit-model.mjs';
import { REPORT_STYLES, PERMISSION_MODES, REPORT_EXAMPLES, PERMISSION_NOTES, PREFS_CHANGE_NOTE, PREFS_DEFAULT, reportWord, isReportStyle, isPermissionMode } from './solio-feature-tour.mjs';

/* 이 PC에 계정마다 적는 자리. { v, at, plan, team, backup } */
export const FIRSTRUN_KEY = 'synk.solio.firstrun.';
/* 계획서를 넣지 않고 넘어갔을 때 「한 번에 처리」에 서는 줄의 열쇠 */
export const FIRSTRUN_PLAN_KEY = 'firstrun:bizplan';
/* 받은 계획서가 보내기 전 확인을 기다리는 줄 */
export const FIRSTRUN_ASK_KEY = 'firstrun:consent';
/* 계획서를 놓거나 고른 뒤 본체가 답하기까지 「읽고 있습니다」로 두는 한도(ms). 고르기 창을 닫거나 본체가 답하면 바로 푼다 */
export const FIRSTRUN_PLAN_WAIT = 2 * 60000;

const PLAN_MARKS = Object.freeze(['skip', 'given', 'none']);
const TEAM_KEYS = Object.freeze(['claude', 'gpt']);
const BACKUP_MARKS = Object.freeze(['on', 'later']);
/* 첫 AI 팀 고르기 6판(docs/디자인/솔리오_첫계정고르기_20261121, 유호님 11-23 「너무 훌륭해 깔끔하다」)의 두 팀과 그 장면.
   Gemini는 사무실 일 맡기기가 아직 부르지 않아(preload officeTaskInput은 claude · codex만 받는다) 팀 글에 넣지 않는다 */
export const FIRSTRUN_TEAMS = Object.freeze({
  claude: Object.freeze({ label: '팀장 Claude', value: '팀장 Claude, 함께 일하는 GPT', img: '/assets/solio/team-claude.jpg', alt: '검은 구 셋이 낮은 책상에 둘러앉은 장면. 가운데 큰 구가 팀장이고 양옆의 두 구가 노트북과 종이로 일합니다.' }),
  gpt: Object.freeze({ label: '팀장 GPT', value: '팀장 GPT, 함께 일하는 Claude', img: '/assets/solio/team-gpt.jpg', alt: '계획판 옆의 큰 구가 둥근 탁자에 앉은 두 구에게 일을 설명하는 장면.' }),
});

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const known = v => typeof v === 'number' && Number.isFinite(v);
const eul = w => josa(w, ['을', '를']);
/* 낱말 뒤에 붙일 조사만(「드라이브 둘(C: 953GB, D: 1.9TB)을」처럼 사이에 괄호가 끼는 자리) */
const eulOnly = w => eul(w).slice(w.length);

/* 적어 둔 값을 믿을 수 있는 꼴로만 받는다. 깨졌으면 아직 마치지 않은 것으로 본다 */
export function firstrunMemoRead(raw) {
  let v = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return null; } }
  if (!isObj(v) || v.v !== 1 || !known(v.at) || v.at <= 0) return null;
  return {
    v: 1, at: v.at,
    plan: PLAN_MARKS.includes(v.plan) ? v.plan : 'skip',
    team: TEAM_KEYS.includes(v.team) ? v.team : null,
    backup: BACKUP_MARKS.includes(v.backup) ? v.backup : null,
  };
}

/* 사업계획서 원클릭 판(본체 solio-bizplan.cjs snapshot)에서 계획서가 어디까지 왔는지. 판이 없거나 이 계정에 없는 방이면 null(단계를 세우지 않는다) */
export function firstrunPlanOf(snap) {
  if (!isObj(snap) || snap.ok === false) return null;
  const free = isObj(snap.free) && Number.isInteger(snap.free.left) ? snap.free.left : null;
  const read = isObj(snap.view?.read) && ['ok', 'partial'].includes(snap.view.read.status) ? snap.view.read : null;
  const nameOf = v => (typeof v?.name === 'string' && v.name.trim() ? v.name.trim() : '');
  if (snap.busy) return { state: 'busy', name: nameOf(snap.busy.plan), free };
  if (snap.pending) return { state: 'pending', name: nameOf(snap.pending.plan), free };
  if (read) return { state: 'read', name: nameOf(read.plan), free };
  return { state: 'none', name: '', free };
}

/* 이 PC에서 찾은 AI 프로그램으로 팀을 추천한다(PC 진단 3절 「도구」: 실행 파일과 자격 파일이 있는지만).
   둘 다 로그인돼 있거나 둘 다 없으면 팀장 Claude다(6판 추천받기의 「둘 다 쓰거나, 아직 없어요」와 같다). pair: 둘 다 로그인돼 있어 함께 일한다.
   팀 이름은 GPT로 부르고 프로그램은 「GPT(Codex)」로 한 번 잇는다. 제품 글에 「Claude Code」라는 이름을 쓰지 않는다 */
export function firstrunTeamPick(pc) {
  const t = pc?.ok === true && isObj(pc.profile?.tools) ? pc.profile.tools : null;
  if (!t) return { team: 'claude', known: false, pair: false, why: pc && pc.ok !== true ? '이 PC의 AI 프로그램을 읽지 못해 팀장 Claude로 두었습니다.' : '이 PC의 AI 프로그램을 찾고 있습니다.' };
  const c = t.claude?.signedIn === true, x = t.codex?.signedIn === true, ci = t.claude?.installed === true, xi = t.codex?.installed === true;
  if (c && x) return { team: 'claude', known: true, pair: true, why: '이 PC에 Claude와 GPT(Codex)가 모두 로그인되어 있어 둘 다 직원으로 씁니다.' };
  if (x) return { team: 'gpt', known: true, pair: false, why: '이 PC에는 GPT(Codex)만 로그인되어 있어 팀장을 GPT로 정했습니다.' + (ci ? ' Claude도 로그인하면 함께 일합니다.' : '') };
  if (c) return { team: 'claude', known: true, pair: false, why: '이 PC에는 Claude만 로그인되어 있어 팀장을 Claude로 정했습니다.' + (xi ? ' GPT(Codex)도 로그인하면 함께 일합니다.' : '') };
  return { team: 'claude', known: true, pair: false, why: ci || xi ? 'AI 프로그램은 깔려 있지만 로그인한 흔적이 없습니다. 구독 방의 계정 관리에서 로그인할 수 있습니다.'
    : '이 PC에서 AI 프로그램을 아직 찾지 못했습니다. 구독 방의 계정 관리에서 설치하고 로그인하면 일을 시작합니다.' };
}

/* 원클릭(업무 백업)에서 지금 켤 수 있는 보호. 처음 시작 전이거나 부품이 지워졌을 때만이다. 이미 지키거나 도는 중이면 null */
export function firstrunBackupOf(scene, raw) {
  if (!scene || scene.visible !== true || scene.busy || !['시작 전', '백업 부품 없음'].includes(scene.note)) return null;
  const act = (scene.acts || []).find(a => a && a.act === 'backup-start' && a.arg === 'protect' && !a.disabled);
  if (!act) return null;
  const view = raw?.view;
  const how = view === 'engine-removed' ? '백업 부품을 다시 깔고 이어서 지킵니다. 클라우드의 백업은 그대로입니다.'
    : view === 'needs-setup' ? 'Google 계정으로 바로 이어 갑니다.'
      : '백업 부품을 깔고, Windows 확인 한 번 뒤 Google 계정으로 이어 갑니다.';
  return { arg: 'protect', how };
}

/* ── 이 PC(PC 진단 설계 2절 셋째 단계 「이 PC에 이렇게 맞췄습니다」) ──
   숫자 옆에 까닭 한 줄을 붙인다. 「그래서」 문장은 이 회원에게 열린 기능(사무실 · 원클릭)에 대해서만 쓴다(pc-fit-model.mjs와 같은 관문) */
const coresOf = p => (Number.isSafeInteger(p?.cpu?.cores) && p.cpu.cores > 0 ? p.cpu.cores : null);
const memOf = p => (known(p?.mem?.totalGb) ? Math.round(p.mem.totalGb) : null);
const kindOf = p => (p?.power?.laptop === true ? '노트북' : p?.power?.laptop === false ? '데스크톱' : 'PC');
const shownDrives = p => (Array.isArray(p?.drives?.shown) ? p.drives.shown.filter(d => d && typeof d.letter === 'string') : []);
const GB = 1024 ** 3;
/* C:가 빠듯하고 다른 드라이브가 넉넉할 때 그 드라이브(pc-fit-model.mjs roomyOther와 같은 셈) */
function roomyOther(p) {
  const drives = shownDrives(p), c = drives.find(d => d.letter === 'C');
  if (!c || !known(c.free) || !known(c.size) || c.free >= Math.max(32 * GB, c.size * 0.1)) return null;
  return drives.filter(d => d.letter !== 'C' && known(d.free) && d.free >= 100 * GB && d.free >= c.free * 3).sort((a, b) => b.free - a.free)[0] || null;
}
export function firstrunPcStep(pc, features = {}, reading = false) {
  const base = { id: 'pc', name: '이 PC', act: { id: 'pc-more', label: '자세히' } };
  if (pc && pc.ok === true && pc.available === false) return { ...base, value: '이 PC는 아직 진단하지 않습니다.', note: 'Windows PC에서만 잽니다.', act: null };
  const p = pc?.ok === true ? pc.profile : null;
  if (!p) {
    if (pc && !reading) return { ...base, value: '이 PC의 사양을 읽지 못했습니다.', note: '「자세히」에서 다시 잴 수 있습니다. 읽지 못해도 다른 단계는 그대로 씁니다.' };
    return { ...base, value: '이 PC의 사양을 읽고 있습니다.', note: '몇 초면 끝나고, 이 PC 밖으로 보내지 않습니다.', act: null, busy: true };
  }
  const cores = coresOf(p), mem = memOf(p), kind = kindOf(p), drives = shownDrives(p);
  const value = cores && mem != null ? `논리 코어 ${cores}개, 메모리 ${mem}GB ${kind}입니다.`
    : cores ? `논리 코어 ${cores}개 ${kind}입니다. 메모리는 읽지 못했습니다.`
      : mem != null ? `메모리 ${mem}GB ${kind}입니다. 프로세서는 읽지 못했습니다.` : '프로세서와 메모리를 읽지 못했습니다.';
  const lines = [];
  const many = countWord(drives.length);
  if (drives.length) lines.push(`드라이브 ${many}(${drives.map(d => `${d.letter}: ${sizeWords(d.size)}`).join(', ')})${eulOnly(many)} 씁니다.`);
  // 「그래서」 문장은 카드가 한 화면에 들게 하나만 쓴다. 사무실 수용 인원(office-model officeCapacity, 직접 정한 수가 이긴다)이 먼저이고,
  // 없으면 원클릭 판의 드라이브(PC 진단 5.1), 노트북의 배터리 쉼(엔진 power.rs) 차례다. 나머지는 「자세히」(내 PC 진단 판)에 다 있다
  let fit = '';
  if (features.office && cores) {
    const c = officeCapacity({ cores, totalMemGb: mem, manual: features.officeCap ?? null });
    const byCores = Math.floor(cores / 2), byMem = mem == null ? null : Math.floor(mem / 4);
    // 숫자는 바로 위 값에 있다. 까닭에는 어느 쪽이 수를 정했는지만 쓴다(적은 쪽이 정한다)
    const basis = byMem == null ? '' : byMem < byCores ? `메모리 ${mem}GB` : byMem > byCores ? `논리 코어 ${cores}개` : '논리 코어와 메모리';
    fit = c.source === 'manual' ? `AI 직원은 직접 정한 ${countWord(c.cap)}까지 함께 일합니다.` : c.memKnown ? `그래서 AI 직원은 ${countWord(c.pcCap)}까지 함께 일합니다. ${eul(basis)} 보고 정했습니다.` : '';
  }
  if (!fit && features.backup && drives.length > 1) fit = `그래서 원클릭 판에는 드라이브 ${josa(many, ['이', '가'])} 모두 보입니다.`;
  if (!fit && features.backup && p.power?.laptop === true) fit = '노트북이라 배터리가 30% 아래면 업무 백업을 쉽니다.';
  if (fit) lines.push(fit);
  const other = roomyOther(p);
  if (other) lines.push(`C:가 거의 찼습니다. 새 프로젝트와 다운로드는 ${other.letter}:에 두면 덜 찹니다.`);
  return { ...base, value, note: lines.join(' ') };
}

/* ── 사업계획서 ── */
/* reading: 놓거나 고른 파일을 본체가 읽는 동안. 다 읽으면 컨트롤러가 사업계획서 방을 연다. 단추는 자리를 지키되 누를 수 없다(초점이 그 자리에 남는다) */
function planStep(plan, reading = false) {
  const base = { id: 'plan', name: '사업계획서' };
  if (plan.state === 'busy') return { ...base, value: plan.name ? `「${plan.name}」 파일을 심사하고 있습니다.` : '계획서를 심사하고 있습니다.', note: '다른 일을 하셔도 심사는 이어집니다. 끝나면 직접 고칠 곳을 오늘 할 일로 보여 드립니다.', act: { id: 'plan-open', label: 'AI 심사 열기' } };
  if (plan.state === 'pending') return { ...base, value: plan.name ? `「${plan.name}」 파일을 받았습니다.` : '계획서를 받았습니다.', note: '보내기 전에 AI 심사에서 한 번 확인해 주세요.', act: { id: 'plan-open', label: 'AI 심사 열기' } };
  if (plan.state === 'read') return { ...base, value: plan.name ? `「${plan.name}」 파일을 심사했습니다.` : '계획서를 심사했습니다.', note: '결과는 내 가게의 AI 심사에 있고, 직접 정할 곳은 오늘 할 일에 있습니다.', act: { id: 'plan-open', label: 'AI 심사 열기' } };
  if (reading) return { ...base, value: '계획서를 읽고 있습니다.', note: '다 읽으면 AI 심사로 넘어갑니다.', act: { id: 'plan-pick', label: '파일 고르기', off: true }, busy: true };
  const free = plan.free > 0 ? `무료 심사가 ${plan.free}번 남았습니다. ` : '';
  return { ...base, value: '계획서를 이 카드에 놓으면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.', note: `${free}지금 없으면 넘어가도 됩니다. 오늘 할 일에 남겨 둡니다.`, act: { id: 'plan-pick', label: '파일 고르기' }, drop: true };
}

/* ── 보고 스타일 · 실행 권한(솔리오 기본 6, 12-04) ──
   PC 앱 본체가 회원 설정(solioPrefs)을 줄 때만 선다. 고르는 줄은 「바꾸기」 안에 숨기지 않고 늘 보인다. 보고 스타일을 고를 때마다 실제 보고 예시 한 줄이 바로 바뀐다 */
export function firstrunPrefsSteps(prefs, choice = {}) {
  if (!isObj(prefs)) return { steps: [], reportStyle: null, permissionMode: null };
  const style = isReportStyle(choice.reportStyle) ? choice.reportStyle : isReportStyle(prefs.reportStyle) ? prefs.reportStyle : PREFS_DEFAULT.reportStyle;
  const mode = isPermissionMode(choice.permissionMode) ? choice.permissionMode : isPermissionMode(prefs.permissionMode) ? prefs.permissionMode : PREFS_DEFAULT.permissionMode;
  return { reportStyle: style, permissionMode: mode, steps: [
    { id: 'style', name: '보고 스타일', value: `${reportWord(style)} 보고합니다.`, note: '예시: ' + REPORT_EXAMPLES[style],
      pick: { label: '보고 스타일', options: REPORT_STYLES.map(([k, w]) => ({ id: 'style:' + k, label: w, on: k === style, rec: k === PREFS_DEFAULT.reportStyle })) } },
    { id: 'perm', name: '실행 권한', value: { readonly: '보고만 받습니다.', confirm: '실행하기 전에 먼저 확인합니다.', auto_scoped: '정한 범위 안에서는 바로 실행합니다.' }[mode], note: `${PERMISSION_NOTES[mode]} ${PREFS_CHANGE_NOTE}`,
      pick: { label: '실행 권한', options: PERMISSION_MODES.map(([k, w]) => ({ id: 'perm:' + k, label: w, on: k === mode, rec: k === PREFS_DEFAULT.permissionMode })) } },
  ] };
}

/* 회원 설정을 아직 읽는 중이거나 읽지 못했을 때 그 자리에 서는 단계. 이 단계가 서 있으면 「이대로 시작」을 누를 수 없다(설정이 늦게 와서 카드가 두 번 서지 않게) */
export const FIRSTRUN_PREFS_LOADING = '설정을 불러오는 중입니다.';
export const FIRSTRUN_PREFS_FAILED = '설정을 불러오지 못했습니다.';
export const FIRSTRUN_SAVE_FAILED = '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
function prefsWaitStep(state) {
  const base = { id: 'prefs', name: '보고 스타일과 실행 권한' };
  return state === 'error' ? { ...base, value: FIRSTRUN_PREFS_FAILED, note: '「다시 불러오기」를 눌러 주세요. 불러오면 이어서 고를 수 있습니다.', act: { id: 'prefs-retry', label: '다시 불러오기' } }
    : { ...base, value: FIRSTRUN_PREFS_LOADING, note: '불러오면 바로 고를 수 있습니다.', busy: true };
}

/* ── 카드 한 장 ──
   prefsState: 회원 설정 다리가 있는데 아직 값이 없을 때 'loading' · 'error'. saving: 「이대로 시작」의 저장을 기다리는 중. error: 저장하지 못한 까닭(고른 값은 그대로 둔다)
   input: { reopen: 설정에서 다시 열었다, plan: 사업계획서 판, planReading: 놓거나 고른 계획서를 본체가 읽는 중, tasking: 사무실 일 맡기기가 도는가, pc: 진단 답, pcReading, pcOn: 진단 다리가 있는가, features: { backup, office, officeCap },
            backup: 원클릭 장면, backupRaw: 원클릭 판, choice: { team, backup }, change: 바꾸기가 열렸나, memo: 앞서 적은 값, next: 뒤에 겹칠 일 }
   돌려주는 것: 화면이 그릴 장면과 「이대로 시작」이 적고 할 일(apply) */
export function firstrunScene(input = {}) {
  const { reopen = false, planReading = false, tasking = false, pc = null, pcReading = false, pcOn = true, features = {}, choice = {}, change = false, memo = null } = input;
  const plan = firstrunPlanOf(input.plan);
  const steps = [];
  // 보고 스타일 · 실행 권한은 맨 앞에 선다(회원 설정 다리가 있는 PC 앱에서만). 처음 이용자가 반드시 보고 고른다
  const prefsPart = firstrunPrefsSteps(input.prefs, choice);
  const prefsWait = !prefsPart.steps.length && ['loading', 'error'].includes(input.prefsState) ? input.prefsState : '';
  const saving = input.saving === true;
  steps.push(...prefsPart.steps);
  if (prefsWait) steps.push(prefsWaitStep(prefsWait));
  if (plan) steps.push(planStep(plan, planReading));
  let team = null;
  if (tasking) {
    const rec = firstrunTeamPick(pc), pick = TEAM_KEYS.includes(choice.team) ? choice.team : TEAM_KEYS.includes(memo?.team) ? memo.team : rec.team, t = FIRSTRUN_TEAMS[pick];
    team = pick;
    steps.push({ id: 'team', name: 'AI 팀', value: rec.pair ? t.value : t.label, note: pick === rec.team ? rec.why : `추천은 ${FIRSTRUN_TEAMS[rec.team].label}입니다. ${rec.why}`, img: { src: t.img, alt: t.alt },
      pick: change ? { label: 'AI 팀', options: TEAM_KEYS.map(k => ({ id: 'team:' + k, label: FIRSTRUN_TEAMS[k].label, on: k === pick, rec: k === rec.team })) } : null });
  }
  // 내 PC 진단 다리가 없는 판(PC 앱이 아닌 곳)에는 이 PC 단계를 세우지 않는다
  if (pcOn) steps.push(firstrunPcStep(pc, features, pcReading));
  const can = features.backup ? firstrunBackupOf(input.backup, input.backupRaw) : null;
  let backup = null;
  if (can) {
    // 설정에서 다시 열었으면 앞서 고른 값에서 시작한다(「나중에」를 골랐던 회원에게 「이대로 시작」이 보호를 켜지 않게, 검수 A2)
    backup = BACKUP_MARKS.includes(choice.backup) ? choice.backup : BACKUP_MARKS.includes(memo?.backup) ? memo.backup : 'on';
    steps.push({ id: 'turn', name: '켤 기능', value: backup === 'on' ? '업무 폴더 보호를 시작합니다.' : '업무 폴더 보호는 나중에 시작합니다.',
      note: backup === 'on' ? can.how : '오늘 할 일에 남겨 둡니다.',
      pick: change ? { label: '업무 폴더 보호', options: [{ id: 'backup:on', label: '지금 시작', on: backup === 'on', rec: true }, { id: 'backup:later', label: '나중에', on: backup === 'later', rec: false }] } : null });
  }
  steps.forEach((s, i) => { s.no = String(i + 1).padStart(2, '0'); });
  const choosable = steps.some(s => s.id === 'team' || s.id === 'turn');
  const prefsOn = prefsPart.steps.length > 0;
  return {
    // 설정에서 다시 연 카드는 꼬리표와 첫 문장이 다르고, 적지도 켜지도 않고 내리는 「닫기」가 있다(Fable F4)
    meta: '처음 안내', tag: reopen ? '설정에서 다시 열었습니다' : '처음 한 번만 나옵니다',
    say: reopen ? '맞춰 둔 값을 다시 봅니다.' : '처음 한 번만 맞춰 두면 다음부터 묻지 않습니다.',
    then: prefsWait === 'loading' ? FIRSTRUN_PREFS_LOADING : prefsWait === 'error' ? FIRSTRUN_PREFS_FAILED + ' 「다시 불러오기」를 눌러 주세요.'
      : reopen ? (choosable ? '바꾸고 싶은 것만 「바꾸기」에서 고르고 「이대로 시작」을 누르세요.' : '「이대로 시작」을 누르면 이대로 씁니다. 보기만 하셨다면 「닫기」를 누르세요.')
      : prefsOn ? (choosable ? '보고 스타일과 실행 권한을 고른 뒤 「이대로 시작」을 누르세요. 나머지는 추천대로 채워 두었고 「바꾸기」에서 바꿀 수 있습니다.' : '보고 스타일과 실행 권한을 고른 뒤 「이대로 시작」을 누르세요.')
      : choosable ? '추천대로 채워 두었습니다. 다르게 고르고 싶은 것만 「바꾸기」에서 바꾸세요.' : '추천대로 채워 두었습니다. 「이대로 시작」을 누르면 이대로 씁니다.',
    steps,
    main: { id: 'start', label: saving ? '저장하는 중' : '이대로 시작', ...(saving || prefsWait ? { off: true } : {}) },
    ...(saving ? { saving: true } : {}),
    error: String(input.error || ''),
    change: choosable ? { id: 'change', label: change ? '접기' : '바꾸기', open: !!change } : null,
    close: reopen ? { id: 'close', label: '닫기' } : null,
    // 「이대로 시작」이 보호를 켜면 단추 옆 작은 글이 먼저 말한다(창이 낮아 켤 기능 단계가 아래로 밀려도 보인다, 원클릭 기준 4)
    fine: backup === 'on' && can ? '업무 폴더 보호도 함께 시작합니다. Windows가 한 번 물으면 「예」를 눌러 주세요. 이 PC의 값은 밖으로 보내지 않습니다.' : '이 PC의 값은 밖으로 보내지 않습니다. 설정의 「처음 안내」에서 다시 열 수 있습니다.',
    drop: steps.some(s => s.drop),
    next: Array.isArray(input.next) ? input.next.slice(0, 3).map(n => ({ key: String(n.key), say: n.say || '', where: n.where || '' })) : [],
    apply: { plan: plan ? (plan.state === 'none' ? 'skip' : 'given') : null, team, backup, backupArg: can && backup === 'on' ? can.arg : null,
      ...(prefsOn ? { reportStyle: prefsPart.reportStyle, permissionMode: prefsPart.permissionMode } : {}) },
  };
}

/* 끝낸 뒤 적을 값. 장면에 없던 단계(이 판에 없는 AI 팀 따위)는 앞서 적은 값을 그대로 둔다 */
export function firstrunMemoAfter(apply = {}, prev = null, at = Date.now(), { given = false } = {}) {
  return {
    v: 1, at,
    plan: given ? 'given' : prev?.plan === 'none' && apply.plan === 'skip' ? 'none' : apply.plan || prev?.plan || 'skip',
    team: apply.team || prev?.team || null,
    backup: apply.backup || prev?.backup || null,
  };
}

/* 계획서를 넣지 않고 넘어간 뒤 「한 번에 처리」에 서는 줄. 계획서가 들어오면(받음 · 심사 중 · 심사함) 빠지고 「사업계획서를 넣었습니다」로 남는다.
   이 줄은 판에 계획서가 실제로 들어왔을 때만 빠진다. 놓거나 고른 파일을 본체가 읽는 동안에도, 적어 둔 값(skip · given)과 상관없이 그대로 둔다.
   빼면 그 줄이 앞 카드였을 때 받기도 전에 끝낸 일로 세어진다(Fable F1 · 다시 검수 c). 읽는 사이 「이대로 시작」을 누르면 답이 올 때까지 이 줄이 앞에 잠깐 설 수 있지만,
   받으면 「사업계획서를 넣었습니다」로 바르게 끝난다. 「계획서가 없어요」는 이 PC에 계정마다 적어 다시 세우지 않는다.
   받은 계획서는 보내기 전에 사람이 한 번 확인해야 심사가 돈다. 처음 받은 것이면 그 확인이 다음 줄로 선다(심사 중이거나 심사했으면 서지 않는다) */
export function firstrunTodoItems({ memo = null, plan: snap = null } = {}) {
  const plan = firstrunPlanOf(snap);
  if (memo && plan?.state === 'pending' && !snap.view?.read) return [{ key: FIRSTRUN_ASK_KEY, src: 'bizplan', where: '사업계획서', since: memo.at,
    say: '받은 계획서가 확인을 기다립니다.', todo: '사업계획서 심사 시작하기', todoLine: `${plan.name ? `「${plan.name}」 파일을` : '계획서를'} 받았습니다. 보내는 내용을 확인하고 시작하면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.`,
    then: '보내는 내용을 확인하고 시작하면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.',
    acts: [{ id: 'go', label: 'AI 심사 열기', kind: 'go', run: { bizplan: {} } }] }];
  if (!memo || memo.plan === 'none' || !plan || plan.state !== 'none') return [];
  const free = plan.free > 0 ? ` 무료 심사가 ${plan.free}번 남았습니다.` : '';
  return [{ key: FIRSTRUN_PLAN_KEY, src: 'bizplan', where: '사업계획서', since: memo.at,
    // todo: 오늘 한 목록의 제목(solio-queue.mjs와 같은 칸)
    say: '사업계획서를 아직 넣지 않았습니다.', todo: '사업계획서 심사받기', then: `계획서를 놓으면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.${free}`, done: '사업계획서를 넣었습니다.',
    acts: [{ id: 'go', label: '사업계획서 넣기', kind: 'go', run: { bizplan: {} } }, { id: 'none', label: '계획서가 없어요', kind: 'do', run: { firstrun: 'plan-none' } }] }];
}

/* 설정 방의 줄 하나. 누르면 처음 안내 카드를 첫 화면 맨 앞에 다시 세운다 */
export function firstrunSettingsRow(memo = null) {
  const at = memo?.at ? new Date(memo.at) : null;
  const mid = at ? `${at.getMonth() + 1}월 ${at.getDate()}일에 마쳤습니다` : '아직 마치지 않았습니다';
  return { key: 'firstrun', nm: '처음 안내', mid, val: '', when: '', label: `처음 안내, ${mid}. 자세한 내용은 이 줄 아래에 펼쳐집니다.`, more: [
    ['note', '사업계획서와 이 PC에 맞춘 값을 한 장에서 다시 보고 바꿉니다. 고른 것은 이 PC에 계정마다 기억합니다.'],
    ['acts', [['처음 안내 다시 열기', 'firstrun-open', '', '']]],
    ['live', ''],
  ] };
}

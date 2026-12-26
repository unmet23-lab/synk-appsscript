'use strict';

// 사람·조직 화면. 2026-12-05에 승인된 젤리 유리 시안(docs/디자인/워크스페이스_클라이언트_20261212, 앱.html의 사람 화면과 README 「사람」 1~7차)으로 다시 입혔다.
// 직원은 사원증 벽(또는 목록)으로 보이고, 업무 정보는 벽 옆 창(760px 이하는 아래에서 올라오는 창)에서 고친다. 사진은 쓰지 않고 회사 색 창 앞에 이름 첫 글자를 둔다.
// 기능 계약(WORKSPACE.md 「사람·조직 · 2026-11-13」)은 그대로다: 회사 · 검색 · 팀 · 이용 상태 · 미완성 거르기, 역할 80자와 맡은 일 600자 저장,
// 다른 관리자가 먼저 저장하면 409로 막고 쓰던 글을 남긴 채 최신 정보를 다시 읽기, 관리자만 고치기, 팀 관리와 계정 권한은 따로 펼치기.
// 창은 공통 modal()을 그대로 써서 초점 이동, Escape, 배경 inert를 다른 창과 똑같이 지킨다.
// 이 파일은 app.js보다 먼저 읽히고 시험 VM에서도 돌므로, 창 크기 · 움직임 · 관찰자 같은 브라우저 기능은 있는지 먼저 확인하고 쓴다.

// 2026-12-15 유호님 「응, 바꿔줘」: 거르기와 사원증 색은 회사 권한 대신 두 사업부 일곱 부서(docs/오리진/조직과_홈페이지_20261213.md)를 따른다.
// 부서는 관리자가 업무 정보 창에서 고르고, 고르기 전에는 회사 권한에서 처음 값을 채운다. 부서는 설명 정보라 접근 권한을 열지 않는다.
const organizationBrands = ['SHIFT', 'PULSE', 'PATH'];
// 회사 권한 코드는 지난 기록과 접근 권한을 잇는 키라 그대로 두고, 화면에는 그 권한이 여는 일을 지금 부서 이름으로 적는다
// (서버 workspace-access.mjs의 회사 이름, 권한 창의 WA_ORG_LABELS와 같은 글)
const organizationBrandInfo = {
  SHIFT: { name: 'ACADEMY (AI 강의)', room: 'shift' },
  PULSE: { name: 'PULSE (광고 제작)', room: 'pulse' },
  PATH: { name: 'LIFE (유학 상담)', room: 'path' }
};
// 사원증 색은 옛 사업 색을 잇는다. STUDIOS는 한국어 숏폼 채널의 산호, PULSE는 와인, LIFE는 세이지이고, SYNK SHIFT의 세 부서는
// SHIFT 파랑을 함께 쓴다. EXPERIENCE는 첫 상품을 팔기 전이라 색 없이 둔다. 순서는 서버 member-organization.mjs의 MEMBER_DEPARTMENTS와 같다
const organizationDivisions = [
  { name: 'SYNK 엔터테인먼트', departments: ['STUDIOS', 'PULSE', 'LIFE', 'EXPERIENCE'] },
  { name: 'SYNK SHIFT', departments: ['PRODUCTS', 'LABS', 'ACADEMY'] }
];
const organizationDepartments = organizationDivisions.flatMap(division => division.departments);
// 서버가 부서 칸을 주지 않는 옛 응답이면 서버와 같은 표로 채운다. 오프라인 한국어 학원(LAB)은 12-16에 걷어 내 회사 권한에서 빠졌다
const organizationDepartmentFromBrand = [['PULSE', 'PULSE'], ['PATH', 'LIFE'], ['SHIFT', 'ACADEMY']];
function organizationDivisionName(department) { return organizationDivisions.find(division => division.departments.includes(department))?.name || ''; }
function organizationDepartmentLabel(department) { return department ? `${organizationDivisionName(department)} ${department}` : '부서 없음'; }
// 시안 앱.js의 감쇠 스프링(맑은 유리 soft 220/24, jelly 300/16)을 미리 계산한 곡선. linear()를 못 쓰는 브라우저는 비슷한 곡선으로 움직인다
const organizationSprings = {
  soft: { ms: 540, fallback: 'cubic-bezier(.2,.8,.2,1)', ease: 'linear(0,0.034,0.087,0.177,0.253,0.332,0.41,0.509,0.578,0.642,0.699,0.75,0.809,0.846,0.878,0.905,0.934,0.952,0.966,0.978,0.989,0.996,1.001,1.004,1.006,1.008,1.009,1.009,1.009,1.009,1.008,1.007,1.007,1.006,1.005,1.004,1.004,1.003,1.002,1.002,1)' },
  jelly: { ms: 750, fallback: 'cubic-bezier(.3,1.35,.4,1)', ease: 'linear(0,0.096,0.225,0.422,0.587,0.779,0.911,1.017,1.113,1.168,1.186,1.184,1.167,1.135,1.104,1.066,1.038,1.008,0.99,0.975,0.968,0.965,0.966,0.969,0.975,0.983,0.988,0.995,0.999,1.003,1.005,1.006,1.007,1.006,1.005,1.004,1.003,1.002,1.001,1,1)' }
};
const organizationPills = new WeakMap();
let organizationWriteVersion = 0;
let organizationDetailEpoch = 0;
let organizationLinear = null;
let organizationPaintQueued = false;
let organizationOpenLayout = null;
let organizationSheetShown = false;
let organizationNearTag = null;
function organizationFoldSearch(value) { return String(value || '').toLowerCase(); }
function organizationNormalizeText(value) { return String(value ?? '').replace(/\r\n?/g, '\n'); }
function organizationSameDraft(a, b) {
  return organizationNormalizeText(a?.jobTitle) === organizationNormalizeText(b?.jobTitle)
    && organizationNormalizeText(a?.responsibilities) === organizationNormalizeText(b?.responsibilities)
    && String(a?.department ?? '') === String(b?.department ?? '');
}
function organizationReadDraft(form) {
  return {
    department: String(form?.elements.namedItem('department')?.value ?? ''),
    jobTitle: String(form?.elements.namedItem('jobTitle')?.value ?? ''),
    responsibilities: String(form?.elements.namedItem('responsibilities')?.value ?? '')
  };
}
function organizationWriteStamp() { return organizationWriteVersion; }
function organizationLockForm(form) {
  const controls = Array.from(form?.elements || []).map(element => [element, element.disabled]);
  for (const [element] of controls) element.disabled = true;
  return () => { for (const [element, disabled] of controls) if (element.isConnected) element.disabled = disabled; };
}
// layout: 사원증 벽(wall) 또는 목록(list). openId: 지금 옆 창에 연 직원. sheetTab: 옆 창 탭(work/access/workload/handoff)
const organizationView = { userId: null, department: 'all', query: '', team: 'all', status: 'active', incomplete: false, layout: 'wall', openId: null, sheetTab: 'work', workload: null, workloadFor: '', workloadLoading: false, workloadError: '', workloadReq: 0, savedHandoff: null, handoffActionBusyIds: new Set() };

function organizationSyncIdentity() {
  if (organizationView.userId !== state.user?.id) {
    Object.assign(organizationView, { userId: state.user?.id, department: 'all', query: '', team: 'all', status: 'active', incomplete: false, layout: 'wall', openId: null, sheetTab: 'work', workload: null, workloadFor: '', workloadLoading: false, workloadError: '', workloadReq: 0, savedHandoff: null, handoffActionBusyIds: new Set() });
  }
}
function organizationDetails(member) {
  const details = member.organization || {};
  const brands = organizationBrands.filter(brand => details.brands?.includes(brand));
  const department = typeof details.department === 'string'
    ? (organizationDepartments.includes(details.department) ? details.department : '')
    : organizationDepartmentFromBrand.find(([brand]) => brands.includes(brand))?.[1] || '';
  return {
    brands,
    department,
    departmentChosen: details.departmentChosen === true,
    jobTitle: details.jobTitle || '',
    responsibilities: details.responsibilities || '',
    revision: details.revision || null,
    updatedAt: details.updatedAt || null
  };
}
function organizationIncomplete(member) {
  const details = organizationDetails(member);
  return !details.department || !details.jobTitle || !details.responsibilities;
}
function organizationTeam(member) { return (state.data.teams || []).find(team => team.id === member.teamId)?.name || '팀 미지정'; }
function organizationIncompleteCount() { return organizationMembers({ ignoreIncomplete: true }).filter(organizationIncomplete).length; }
function organizationMembers({ ignoreIncomplete = false } = {}) {
  const query = organizationFoldSearch(organizationView.query.trim());
  return (state.data.members || []).filter(member => {
    const details = organizationDetails(member), active = member.active !== false;
    return (organizationView.status === 'all' || (organizationView.status === 'active' ? active : !active))
      && (organizationView.department === 'all' || (organizationView.department === 'unassigned' ? !details.department : details.department === organizationView.department))
      && (organizationView.team === 'all' || (organizationView.team === 'unassigned' ? !member.teamId : member.teamId === organizationView.team))
      && (ignoreIncomplete || !organizationView.incomplete || organizationIncomplete(member))
      && (!query || organizationFoldSearch([member.name, member.email, organizationTeam(member), details.jobTitle, details.responsibilities, ...details.brands, ...details.brands.map(b => organizationBrandInfo[b]?.name || ''), details.department, organizationDivisionName(details.department), member.absence?.active ? '부재 대리' : '', member.absence?.backupUserName || member.absence?.backupName || ''].join(' ')).includes(query));
  }).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ko'));
}
function organizationButton(label, action, attributes = '', css = '') {
  return `<button type="button" class="btn ${css}" data-org-action="${action}" ${attributes}>${escape(label)}</button>`;
}

// 움직임 줄이기를 켰거나 고를 수 없는 곳(시험 VM)에서는 끝 모습으로 바로 옮긴다
function organizationCalm() { return typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches; }
function organizationEase(kind) {
  if (organizationLinear === null) organizationLinear = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('transition-timing-function', 'linear(0, 1)');
  const spring = organizationSprings[kind];
  return organizationLinear ? spring.ease : spring.fallback;
}
function organizationInitial(member) { return Array.from(String(member.name ?? '').trim() || '?')[0]; }
// 맡은 일 글을 줄, 쉼표, 가운뎃점으로 나눠 사원증에는 짧은 칸 몇 개로 보인다(저장하는 글은 그대로다)
function organizationDuties(text) { return organizationNormalizeText(text).split(/[\n,;/·]+/).map(part => part.trim()).filter(Boolean); }
// 부서 표식(12-06 안 C를 12-15에 부서로 바꿈): 사원증 오른쪽 위는 부서 이름 배지, 부서 고르는 줄은 7px 부서 색 점이다. 3D 그림은 그리지 않는다
function organizationCharm(department, css) {
  if (!organizationDepartments.includes(department)) return '';
  if (css === 'org-tag-charm') return `<span class="org-tag-charm" data-dept="${department}" aria-hidden="true">${escape(department)}</span>`;
  return `<i class="org-dot ${css}" data-dept="${department}" aria-hidden="true"></i>`;
}
// 회사 권한은 색 없이 그 권한이 여는 일로 적는다(색은 부서 한 가지 뜻만 맡는다)
function organizationBadges(member) {
  const brands = organizationDetails(member).brands;
  return brands.length ? brands.map(brand => `<span class="org-badge" data-brand="${brand}"><span>${escape(organizationBrandInfo[brand].name)}</span></span>`).join('') : '<span class="org-unset">회사 권한 없음</span>';
}
function organizationDepartmentOptions(selected) {
  const option = (value, label) => `<option value="${value}"${selected === value ? ' selected' : ''}>${escape(label)}</option>`;
  return option('', '부서 없음') + organizationDivisions.map(division => `<optgroup label="${escape(division.name)}">${division.departments.map(department => option(department, department)).join('')}</optgroup>`).join('');
}
// 사원증 한 장: 회사 색 창(첫 글자), 회사 코드 배지, 이름판(이름 · 역할 · 맡은 일 · 회사와 권한). 사원증 전체를 덮는 단추 하나가 업무 정보를 연다
function organizationTag(member) {
  const details = organizationDetails(member), lead = details.department, admin = isAdmin();
  const team = member.teamId ? organizationTeam(member) : '', duties = organizationDuties(details.responsibilities), shown = duties.slice(0, 3);
  // 역할을 아직 안 적었어도 팀은 보인다(옛 표가 늘 보이던 것, 카본 B3)
  const role = details.jobTitle ? `${escape(details.jobTitle)}${team ? `, ${escape(team)}` : ''}` : `${team ? `${escape(team)}, ` : ''}<span class="org-unset">업무 역할이 비어 있어요</span>`;
  const duty = shown.length
    ? shown.map(item => `<span class="org-chip">${escape(item)}</span>`).join('') + (duties.length > shown.length ? `<span class="org-chip org-chip-more">+${duties.length - shown.length}</span>` : '')
    : admin ? `<span class="org-ask" aria-hidden="true">${icon('plus')}맡은 일 적기</span>` : '<span class="org-unset">맡은 일이 비어 있어요</span>';
  // 사원증 아래 줄은 부서가 속한 사업부다(오른쪽 위 배지가 부서)
  const companies = lead ? `<span class="org-badge" data-dept="${lead}">${escape(organizationDivisionName(lead))}</span>` : '<span class="org-unset">부서 없음</span>';
  const backupLabel = member.absence?.backupUserName || member.absence?.backupName || '';
  const absence = member.absence?.active ? `<span class="org-absent-badge">부재 중${backupLabel ? ` (대리 ${escape(backupLabel)})` : ''}</span>` : '';
  return `<li class="org-tag" data-id="${escape(member.id)}" data-co="${lead || 'none'}"${member.active === false ? ' data-off' : ''}${member.absence?.active ? ' data-absent="true"' : ''}${organizationView.openId === member.id ? ' data-picked' : ''}>`
    + `<div class="org-tag-card"><span class="org-tag-win" aria-hidden="true"><span class="org-tag-initial">${escape(organizationInitial(member))}</span></span>${lead ? organizationCharm(lead, 'org-tag-charm') : ''}`
    + `<div class="org-tag-plate"><div class="org-tag-id"><h3 class="org-tag-name"><span class="org-tag-person">${escape(member.name)}</span>${member.id === state.user.id ? '<span class="org-me">나</span>' : ''}${member.active === false ? '<span class="org-off">이용 멈춤</span>' : ''}${absence}</h3><p class="org-tag-role">${role}</p></div>`
    + `<p class="org-tag-duty">${duty}</p><p class="org-tag-co">${companies}</p><p class="org-tag-perm">${escape(roleLabel(member.role))}</p></div></div>`
    + `<button type="button" class="org-tag-open" data-org-action="detail" data-id="${escape(member.id)}" aria-label="${escape(member.name)} ${admin ? '업무 정보' : '자세히'}"></button></li>`;
}
function organizationResults({ arriving = false } = {}) {
  const members = organizationMembers();
  return `<h2 class="org-sr">직원 목록 <span data-org-result-count>${members.length}명</span></h2>${members.length ? `<ul class="org-wall${arriving ? ' is-arriving' : ''}" data-layout="${organizationView.layout === 'list' ? 'list' : 'wall'}" role="list">${members.map(member => organizationTag(member)).join('')}</ul>` : `<div class="org-empty"><h3>이 조건에 맞는 직원이 없어요</h3><p>검색어나 부서, 이용 상태를 바꿔 보세요.</p>${organizationButton('전체 직원 보기', 'reset')}</div>`}`;
}
function organizationTeams() {
  if (!canManageTeam()) return '';
  const teams = state.data.teams || [];
  return `<details class="org-team-management" id="organization-teams"><summary>팀 관리 <span>${teams.length}개 팀</span></summary><p>팀은 함께 일하는 단위예요. 소속 회사와 별도로 관리해요.</p>${isAdmin() ? button('새 팀', 'team-edit', 'plus', 'small') : ''}<div class="org-team-list">${teams.map(team => `<div><span><strong>${escape(team.name)}</strong><small>${team.active === false ? '운영 멈춤' : `직원 ${team.memberCount || 0}명`}</small></span><div>${typeof waFeature !== 'function' || waFeature('social') ? button('현황 보기', 'team-scope', 'arrow', 'small quiet', `data-id="${escape(team.id)}"`) : ''}${isAdmin() ? button('팀 수정', 'team-edit', '', 'small quiet', `data-id="${escape(team.id)}"`) : ''}</div></div>`).join('') || '<p class="org-hint">아직 만든 팀이 없어요. 소속 회사 배정은 팀을 만들기 전에도 할 수 있어요.</p>'}</div></details>`;
}
function organizationPage() {
  organizationSyncIdentity();
  const members = state.data.members || [], active = members.filter(member => member.active !== false), incomplete = organizationIncompleteCount();
  const scope = isAdmin() ? '전체' : state.user.role === 'manager' && state.user.teamId ? '우리 팀' : '열람 가능한';
  // 다른 화면에서 들어올 때만 사원증을 차례로 놓는다. 같은 화면을 새로 그릴 때(저장, 새로고침)는 그대로 둔다
  const arriving = !document.querySelector?.('.organization-page');
  organizationSchedulePaint();
  // 부서 고르는 줄의 수는 이용 중인 직원 기준이다. 두 사업부와 「부서 없음」 사이에 가는 선을 둔다
  const count = value => active.filter(member => { const department = organizationDetails(member).department; return value === 'all' || (value === 'unassigned' ? !department : department === value); }).length;
  const chip = (value, word, label) => {
    const n = count(value), dept = organizationDepartments.includes(value);
    return `<button type="button" class="org-seg-item" data-org-action="department" data-department="${value}" aria-pressed="${organizationView.department === value}" aria-label="${escape(label)}, 이용 중 ${n}명"${dept ? ` title="${escape(label)}"` : ''}>${dept ? organizationCharm(value, 'org-seg-ic') : ''}<span>${escape(word)}</span><b class="org-seg-n">${n}</b></button>`;
  };
  const sep = '<span class="org-seg-sep" aria-hidden="true"></span>';
  // 사업부 하나가 칩 묶음 하나다. 판이 좁으면 묶음째 다음 줄로 내려간다
  const seg = html => `<span class="org-seg-group">${html}</span>`;
  const companies = seg(chip('all', '전체', '전체')) + organizationDivisions.map(division => seg(sep + division.departments.map(department => chip(department, department, `${division.name} ${department}`)).join(''))).join('') + seg(sep + chip('unassigned', '부서 없음', '부서 없음'));
  const layouts = [['wall', '사원증'], ['list', '목록']].map(([value, word]) => `<button type="button" class="org-seg-item" data-org-action="layout" data-org-layout="${value}" aria-pressed="${organizationView.layout === value}">${word}</button>`).join('');
  const hint = isAdmin() ? '사원증을 누르면 업무 정보를 확인하고 고칠 수 있어요.' : '내가 볼 수 있는 직원만 보여요.';
  const teamOptions = `<option value="all" ${organizationView.team === 'all' ? 'selected' : ''}>모든 팀</option><option value="unassigned" ${organizationView.team === 'unassigned' ? 'selected' : ''}>팀 미지정</option>${(state.data.teams || []).map(team => `<option value="${escape(team.id)}" ${organizationView.team === team.id ? 'selected' : ''}>${escape(team.name)}${team.active === false ? ' (운영 멈춤)' : ''}</option>`).join('')}`;
  const statusOptions = [['active', '이용 중'], ['inactive', '이용 멈춤'], ['all', '전체 상태']].map(([value, label]) => `<option value="${value}" ${organizationView.status === value ? 'selected' : ''}>${label}</option>`).join('');
  return `<section class="organization-page"><header class="org-heading"><div class="org-heading-text"><h1>사람·조직</h1><p>${scope} 직원이 <strong>${active.length}명</strong> 있어요. ${hint}</p></div><div class="org-heading-actions">${organizationButton('새로고침', 'refresh', '', 'quiet')}${isAdmin() ? `${typeof waInvites === 'function' ? button('초대 관리', 'wa-invites', '', 'quiet') : ''}${button('직원 초대', 'invite', 'plus', 'primary')}` : ''}</div></header>`
    + `<div class="org-tools"><div class="org-seg org-brands" id="organization-brands" role="group" aria-label="부서로 직원 찾기"><span class="org-seg-pill" aria-hidden="true"></span>${companies}</div></div>`
    + `<div class="org-filters"><label class="org-select"><span class="org-sr">팀</span><select data-org-filter="team">${teamOptions}</select></label><label class="org-select"><span class="org-sr">이용 상태</span><select data-org-filter="status">${statusOptions}</select></label>${organizationButton(`업무 정보 미완성 ${incomplete}`, 'incomplete', `aria-pressed="${organizationView.incomplete}"`, 'org-toggle')}<label class="org-search">${icon('search')}<span class="org-sr">직원 찾기</span><input type="search" data-org-filter="query" value="${escape(organizationView.query)}" placeholder="이름이나 맡은 일로 찾기" autocomplete="off" maxlength="160"></label><div class="org-seg org-layouts" role="group" aria-label="보는 방식"><span class="org-seg-pill" aria-hidden="true"></span>${layouts}</div></div>`
    + `<div class="org-live-count org-sr" role="status" aria-live="polite" aria-atomic="true"></div><div class="org-results">${organizationResults({ arriving })}</div>${organizationTeams()}`
    + `<footer class="org-footer"><span>내 업무로 이어가기</span>${button('배정 작업 보드', 'tab', 'clock', 'small quiet', 'data-tab="home"')}${typeof waViewAllowed !== 'function' || waViewAllowed('workroom') ? button('작업실', 'tab', 'bookmark', 'small quiet', 'data-tab="workroom"') : ''}${button('메신저', 'tab', 'chat', 'small quiet', 'data-tab="messenger"')}</footer></section>`;
}
function organizationRefreshResults({ glide = true } = {}) {
  const page = document.querySelector('.organization-page');
  if (!page) return;
  const before = glide ? organizationMeasure(page) : null;
  page.querySelector('.org-results').innerHTML = organizationResults();
  page.querySelector('.org-live-count').textContent = `${organizationMembers().length}명 표시`;
  page.querySelectorAll('[data-org-action="department"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.department === organizationView.department)));
  page.querySelectorAll('[data-org-action="layout"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.orgLayout === organizationView.layout)));
  const incompleteButton = page.querySelector('[data-org-action="incomplete"]');
  if (incompleteButton) {
    incompleteButton.textContent = `업무 정보 미완성 ${organizationIncompleteCount()}`;
    incompleteButton.setAttribute('aria-pressed', String(organizationView.incomplete));
  }
  organizationPlacePills(page, false);
  if (before) organizationGlide(page, before);
}

// ── 움직임 ──
// 거르거나 창을 여닫을 때 사원증이 새 자리로 미끄러진다(FLIP). 자리는 문서 좌표로 재서 스크롤과 상관없다
function organizationMeasure(root) {
  if (!root || organizationCalm() || typeof window === 'undefined') return null;
  const tags = root.querySelectorAll('.org-tag[data-id]');
  if (!tags.length || tags.length > 120 || typeof tags[0].animate !== 'function') return null;
  const at = new Map();
  for (const tag of tags) { const box = tag.getBoundingClientRect(); at.set(tag.dataset.id, { x: box.left + window.scrollX, y: box.top + window.scrollY }); }
  return { at, width: window.innerWidth };
}
function organizationGlide(root, before) {
  if (!root || !before || organizationCalm() || before.width !== window.innerWidth) return null;
  const tags = Array.from(root.querySelectorAll('.org-tag[data-id]'));
  // 앞선 미끄러짐만 멈추고 잰다(물러나는 색 전환 같은 CSS 움직임은 그대로 둔다)
  for (const tag of tags) for (const motion of tag.getAnimations?.() || []) if (motion.id === 'org-glide') motion.cancel();
  const after = new Map(), sx = window.scrollX, sy = window.scrollY, low = -160, high = window.innerHeight + 160, moves = [];
  for (const tag of tags) {
    const box = tag.getBoundingClientRect(), x = box.left + sx, y = box.top + sy, from = before.at.get(tag.dataset.id);
    after.set(tag.dataset.id, { x, y });
    const seen = box.bottom >= low && box.top <= high;
    if (!from) { if (seen) moves.push([tag, null]); continue; }
    const dx = from.x - x, dy = from.y - y, fromTop = from.y - sy;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    if (!seen && (fromTop + box.height < low || fromTop > high)) continue;
    moves.push([tag, `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`]);
  }
  let fresh = 0;
  for (const [tag, from] of moves) {
    if (from) tag.animate([{ transform: from }, { transform: 'none' }], { id: 'org-glide', duration: organizationSprings.soft.ms, easing: organizationEase('soft') });
    else tag.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { id: 'org-glide', duration: 380, delay: Math.min(fresh++, 8) * 28, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
  }
  return { at: after, width: window.innerWidth };
}
// 누르면 사원증이 젤리처럼 살짝 눌렸다 돌아온다
function organizationPress(tag) {
  if (!tag?.classList || organizationCalm()) return;
  tag.classList.remove('is-pressed');
  void tag.offsetWidth;
  tag.classList.add('is-pressed');
  const done = event => { if (event.animationName !== 'org-tag-press') return; tag.classList.remove('is-pressed'); tag.removeEventListener('animationend', done); };
  tag.addEventListener('animationend', done);
}
// 고르는 줄의 젤리 알약: 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다. 늘어나는 동안 두께가 조금 준다(시안 앱.js Pill)
function organizationPlacePills(root, instant) {
  for (const group of root?.querySelectorAll?.('.org-seg') || []) organizationPlacePill(group, instant);
}
function organizationPlacePill(group, instant) {
  const pill = group.querySelector('.org-seg-pill'), on = group.querySelector('[aria-pressed="true"]');
  if (!pill) return;
  if (!on || !on.offsetWidth) { pill.classList.remove('is-on'); return; }
  const target = { ta: on.offsetLeft, tb: on.offsetLeft + on.offsetWidth, top: on.offsetTop, height: on.offsetHeight };
  let spring = organizationPills.get(pill);
  if (spring && !spring.frame && spring.ta === target.ta && spring.tb === target.tb && spring.top === target.top && spring.height === target.height) return;
  if (!spring || instant || organizationCalm() || typeof requestAnimationFrame !== 'function') {
    if (spring?.frame) cancelAnimationFrame(spring.frame);
    spring = { ...target, a: target.ta, b: target.tb, va: 0, vb: 0, frame: 0 };
    organizationPills.set(pill, spring);
    organizationDrawPill(pill, spring);
    pill.classList.add('is-on');
    return;
  }
  const forward = (target.ta + target.tb) / 2 > (spring.a + spring.b) / 2;
  Object.assign(spring, target, { ka: forward ? 150 : 430, kb: forward ? 430 : 150 });
  if (spring.frame) cancelAnimationFrame(spring.frame);
  let last = performance.now();
  const step = now => {
    const dt = Math.min(1 / 30, (now - last) / 1000);
    last = now;
    for (let i = 0; i < 4; i++) {
      const h = dt / 4, ca = 2 * Math.sqrt(spring.ka) * .8, cb = 2 * Math.sqrt(spring.kb) * .8;
      spring.va += (-spring.ka * (spring.a - spring.ta) - ca * spring.va) * h; spring.a += spring.va * h;
      spring.vb += (-spring.kb * (spring.b - spring.tb) - cb * spring.vb) * h; spring.b += spring.vb * h;
    }
    const settled = Math.abs(spring.a - spring.ta) < .3 && Math.abs(spring.b - spring.tb) < .3 && Math.abs(spring.va) < 3 && Math.abs(spring.vb) < 3;
    if (settled) Object.assign(spring, { a: spring.ta, b: spring.tb, va: 0, vb: 0 });
    organizationDrawPill(pill, spring);
    spring.frame = settled || !pill.isConnected ? 0 : requestAnimationFrame(step);
  };
  spring.frame = requestAnimationFrame(step);
  pill.classList.add('is-on');
}
function organizationDrawPill(pill, spring) {
  const length = Math.max(8, spring.b - spring.a), rest = Math.max(1, spring.tb - spring.ta);
  const thin = Math.min(.16, Math.max(0, length - rest) / rest * .3), height = spring.height * (1 - thin), top = spring.top + (spring.height - height) / 2;
  pill.style.setProperty('transform', `translate(${spring.a.toFixed(2)}px, ${top.toFixed(2)}px)`);
  pill.style.setProperty('width', `${length.toFixed(2)}px`);
  pill.style.setProperty('height', `${height.toFixed(2)}px`);
}
// 찾기 칸이 좁으면 안내 글도 짧게 쓴다(긴 글이 「이…」로 잘린다)
function organizationFitSearch(root) {
  const input = root?.querySelector?.('[data-org-filter="query"]');
  if (!input || !input.clientWidth) return;
  const width = input.clientWidth, text = width >= 168 ? '이름이나 맡은 일로 찾기' : width >= 112 ? '이름이나 맡은 일' : '찾기';
  if (input.placeholder !== text) input.placeholder = text;
}
// 그린 뒤 한 번: 알약을 고른 칸에 놓고 찾기 안내 글 길이를 맞춘다. 창이 열려 있으면 벽이 비켜설 폭도 다시 잰다
function organizationSchedulePaint() {
  if (organizationPaintQueued || typeof requestAnimationFrame !== 'function') return;
  organizationPaintQueued = true;
  requestAnimationFrame(() => { organizationPaintQueued = false; organizationSettle(); });
}
function organizationSettle() {
  const page = document.querySelector('.organization-page');
  if (!page) return;
  organizationPlacePills(page, true);
  organizationFitSearch(page);
  if (organizationSheetNode()) organizationSqueeze();
}

// ── 업무 정보 옆 창 ──
function organizationSheetNode() { return document.querySelector?.('#overlay .org-sheet') || null; }
function organizationMarkPicked() {
  for (const tag of document.querySelectorAll?.('.organization-page .org-tag') || []) tag.toggleAttribute('data-picked', tag.dataset.id === organizationView.openId);
}
// PC에서는 창 폭만큼 화면이 비켜서서 고른 사원증이 창에 가리지 않는다. 비켜설 폭은 창의 실제 왼쪽 끝으로 잰다
function organizationSqueeze() {
  const sheet = organizationSheetNode(), page = document.querySelector?.('.organization-page'), root = document.documentElement;
  if (!sheet || !page || !root?.style) return;
  if (typeof matchMedia === 'function' && !matchMedia('(min-width: 761px)').matches) { root.style.removeProperty('--org-squeeze'); return; }
  const left = root.clientWidth - (parseFloat(getComputedStyle(sheet).right) || 0) - sheet.offsetWidth;
  root.style.setProperty('--org-squeeze', `${Math.max(0, Math.ceil(page.getBoundingClientRect().right - (left - 28)))}px`);
}
// 사람 화면을 굴리는 칸. 새 틀에서는 본문 칸(#main)이 구르고, 그렇지 않으면 창 전체가 구른다
function organizationScroller() {
  const main = document.getElementById?.('main');
  return main && main.scrollHeight > main.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(main).overflowY) ? main : null;
}
// 벽이 좁아져 고른 사원증이 아래로 밀렸으면 그 줄까지 내려 준다. 본문 칸이 구를 때는 그 위에 붙은 제목줄 아래부터가 보이는 자리다
function organizationRevealPicked() {
  if (typeof window === 'undefined' || (typeof matchMedia === 'function' && !matchMedia('(min-width: 761px)').matches)) return;
  const tag = document.querySelector('.organization-page .org-tag[data-picked]');
  if (!tag) return;
  const box = tag.getBoundingClientRect(), wall = organizationScroller(), frame = wall?.getBoundingClientRect();
  const top = frame ? Math.max(frame.top, document.querySelector('.organization-page .org-heading')?.getBoundingClientRect().bottom || 0) + 16 : 24;
  const bottom = (frame ? frame.bottom : window.innerHeight) - 24;
  let shift = 0;
  if (box.bottom > bottom) shift = Math.min(box.bottom - bottom, box.top - top);
  else if (box.top < top) shift = box.top - top;
  if (Math.abs(shift) > 1) (wall || window).scrollBy({ top: shift, behavior: organizationCalm() ? 'auto' : 'smooth' });
}
function organizationDressSheet(member, { reopening = false, before = null } = {}) {
  const sheet = overlay?.querySelector?.('.modal');
  if (!sheet?.classList) return;
  sheet.classList.add('org-sheet');
  if (reopening) sheet.classList.add('is-steady');
  sheet.dataset.co = organizationDetails(member).department || 'none';
  sheet.closest('.modal-backdrop')?.classList.add('org-sheet-backdrop');
  organizationView.openId = member.id;
  organizationSheetShown = true;
  organizationMarkPicked();
  if (reopening) return;
  const page = document.querySelector('.organization-page');
  organizationSqueeze();
  organizationFitSearch(page);
  organizationRevealPicked();
  organizationOpenLayout = organizationGlide(page, before);
}
// 창이 닫히면(×, Esc, 저장, 다른 창으로 바뀜) 벽이 다시 넓어지며 사원증이 제자리로 돌아간다
function organizationSheetClosed() {
  const layout = organizationOpenLayout, closedId = organizationView.openId;
  organizationOpenLayout = null;
  organizationView.openId = null;
  organizationView.sheetTab = 'work';
  organizationView.workload = null;
  organizationView.workloadFor = '';
  organizationView.workloadLoading = false;
  organizationView.workloadError = '';
  organizationNear(null);
  document.documentElement?.style?.removeProperty('--org-squeeze');
  const page = document.querySelector('.organization-page');
  if (!page) return;
  organizationMarkPicked();
  organizationFitSearch(page);
  if (layout) organizationGlide(page, layout);
  if (closedId) organizationReturnFocus(closedId);
}
// 창을 닫는 순간에는 뒤 벽이 아직 inert라 closeModal이 초점을 돌려주지 못한다. 벽이 풀린 다음 장면에서, 초점이 갈 곳을 잃었을 때만 그 사원증으로 돌려준다
function organizationReturnFocus(id) {
  if (typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) return;
    if (organizationSheetNode()) return;
    const button = Array.from(document.querySelectorAll('.organization-page .org-tag-open')).find(node => node.dataset.id === id);
    if (button && !button.disabled && !button.closest('[inert],[hidden]')) button.focus({ preventScroll: true });
  });
}
// 창을 연 동안 뒤 벽은 inert라 손이 닿지 않는다. 바탕을 누른 자리에 다른 사원증이 있으면 그 직원으로 창을 바꾼다
function organizationTagAt(x, y) {
  for (const tag of document.querySelectorAll('.organization-page .org-tag')) {
    const box = tag.getBoundingClientRect();
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return tag;
  }
  return null;
}
function organizationNear(tag) {
  if (organizationNearTag === tag) return;
  organizationNearTag?.removeAttribute('data-near');
  organizationNearTag = tag?.isConnected ? tag : null;
  organizationNearTag?.setAttribute('data-near', '');
  document.querySelector?.('#overlay .org-sheet-backdrop')?.classList.toggle('is-over-tag', Boolean(organizationNearTag));
}
function organizationLoadWorkload(userId) {
  if (!userId || !state.user) return;
  const req = ++organizationView.workloadReq;
  const auth = companyAuthSnapshot();
  organizationView.workloadFor = userId;
  organizationView.workloadLoading = true;
  organizationView.workloadError = '';
  organizationView.workload = null;
  organizationPaintWorkloadSlot(userId);
  api('/api/members/' + encodeURIComponent(userId) + '/workload').then(data => {
    if (req !== organizationView.workloadReq) return;
    if (!companyAuthCurrent(auth) || organizationView.workloadFor !== userId) {
      organizationView.workloadLoading = false;
      return;
    }
    organizationView.workload = data;
    organizationView.workloadLoading = false;
    organizationPaintWorkloadSlot(userId);
    organizationPaintHandoffSlot(userId);
  }).catch(error => {
    if (req !== organizationView.workloadReq) return;
    organizationView.workloadLoading = false;
    if (error?.code === 'SESSION_CHANGED' || !companyAuthCurrent(auth) || organizationView.workloadFor !== userId) return;
    organizationView.workloadError = error.message || '담당 업무 현황을 불러오지 못했어요.';
    organizationPaintWorkloadSlot(userId);
  });
}
function organizationWorkloadHtml(member) {
  if (organizationView.workloadLoading && organizationView.workloadFor === member.id) {
    return '<p class="org-hint" role="status">담당 중인 프로젝트와 상담 일정을 모아 보고 있어요.</p>';
  }
  if (organizationView.workloadError && organizationView.workloadFor === member.id) {
    return `<div class="org-conflict" role="alert">${escape(organizationView.workloadError)}</div><div class="org-inline-actions">${organizationButton('다시 불러오기', 'reload-workload', `data-id="${escape(member.id)}"`, 'small')}</div>`;
  }
  const w = organizationView.workloadFor === member.id ? organizationView.workload : null;
  if (!w) return '<p class="org-hint">성과와 담당 현황을 불러오고 있어요.</p>';
  const counts = w.counts || {};
  const items = w.items || {};
  const projects = Array.isArray(items.projects) ? items.projects : (Array.isArray(w.projects) ? w.projects : []);
  const pathCases = Array.isArray(items.pathCases) ? items.pathCases : (Array.isArray(w.pathCases) ? w.pathCases : []);
  const companyWork = Array.isArray(items.companyWork) ? items.companyWork : (Array.isArray(w.companyWork) ? w.companyWork : []);
  const channels = Array.isArray(items.channels) ? items.channels : (Array.isArray(w.channels) ? w.channels : []);
  const backupName = w.absence?.backupUserName || w.absence?.backupName || '지정됨';
  const listBlock = (title, rows, renderRow) => `<section class="org-wl-section"><h4>${escape(title)} <span>${rows.length}건</span></h4>${rows.length ? `<ul class="org-wl-list">${rows.slice(0, 8).map(renderRow).join('')}</ul>` : '<p class="org-hint">배정된 항목이 없어요.</p>'}</section>`;
  return `<div class="org-workload">
    <div class="org-wl-stats">
      <div><small>광고 프로젝트</small><strong>${escape(String(counts.projects || 0))}건</strong></div>
      <div><small>유학 정착 상담</small><strong>${escape(String(counts.pathCases || 0))}건</strong></div>
      <div><small>회사 업무 일정</small><strong>${escape(String(counts.companyWork || 0))}건</strong></div>
      <div><small>관리 SNS 채널</small><strong>${escape(String(counts.channels || 0))}건</strong></div>
    </div>
    ${w.absence?.active ? `<div class="org-absent-panel"><strong>현재 부재 중입니다</strong><p>대리 담당자: ${escape(backupName)}${w.absence.returnDate ? ` / 복귀 예정일 ${escape(w.absence.returnDate)}` : ''}${w.absence.reason ? ` / 사유: ${escape(w.absence.reason)}` : ''}</p></div>` : ''}
    ${listBlock('광고 프로젝트 담당', projects, p => `<li><strong>${escape(p.title)}</strong><span>${escape(p.customerName || '')} ${escape(p.dueDate || '')}</span></li>`)}
    ${listBlock('유학 정착 상담', pathCases, c => `<li><strong>${escape(c.studentName || c.id || '상담 건')}</strong><span>${escape(c.status || '')}</span></li>`)}
    ${listBlock('회사 업무 일정', companyWork, item => `<li><strong>${escape(item.title)}</strong><span>${escape(organizationDepartmentFromBrand.find(([brand]) => brand === item.company)?.[1] || item.company || '')} ${escape(item.date || item.dueDate || '')}</span></li>`)}
    ${listBlock('관리 SNS 채널', channels, ch => `<li><strong>${escape(ch.name || ch.handle || ch.platform)}</strong><span>${escape(ch.platform || '')}</span></li>`)}
  </div>`;
}
function organizationPaintWorkloadSlot(userId) {
  const slot = overlay?.querySelector?.('[data-org-workload-slot]');
  const member = (state.data?.members || []).find(row => row.id === userId);
  if (slot && member) slot.innerHTML = organizationWorkloadHtml(member);
}
function organizationPaintHandoffSlot(userId) {
  // 부재 인계 탭은 업무량 상세 응답이 오면 사유·건수를 다시 그린다(검수 GC10). 작성 중인 인계 양식은 건드리지 않는다.
  const slot = overlay?.querySelector?.('[data-org-handoff-slot]');
  const member = (state.data?.members || []).find(row => row.id === userId);
  if (!slot || !member || slot.dataset.id !== userId || slot.querySelector?.('[data-org-handoff-form]')) return;
  // 복귀·해제 요청이 진행 중일 때 상세 응답이 와서 다시 그려도 잠금과 초점을 잃지 않는다(검수 GA3).
  // 잠금은 렌더 HTML 자체(직원별 handoffActionBusyIds)에 반영하고, 교체 전 초점을 받던 버튼으로 교체 뒤 초점을 되돌린다.
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const focusedAction = active && slot.contains?.(active) ? active.dataset?.orgAction || '' : '';
  const errorLine = slot.querySelector?.('[data-org-handoff-error]');
  const errorText = errorLine && !errorLine.hidden ? errorLine.textContent : '';
  slot.innerHTML = organizationHandoffHtml(member);
  if (errorText) {
    const nextError = slot.querySelector?.('[data-org-handoff-error]');
    if (nextError) { nextError.textContent = errorText; nextError.hidden = false; }
  }
  if (focusedAction) slot.querySelector?.(`[data-org-action="${focusedAction}"]`)?.focus?.({ preventScroll: true });
}
// 같은 팀 매니저도 서버(canManageHandoff)와 똑같이 부재 인계를 맡을 수 있다(검수 GC6).
function organizationCanHandoff(member) {
  if (!state.user || !member) return false;
  if (isAdmin()) return true;
  if (organizationView.workloadFor === member.id && organizationView.workload && typeof organizationView.workload.canHandoff === 'boolean') return organizationView.workload.canHandoff;
  return state.user.role === 'manager' && Boolean(state.user.teamId) && state.user.teamId === member.teamId && member.role !== 'admin';
}
// 목록 응답에는 사유가 없으므로 업무량 상세 응답(workload.absence)을 먼저 읽고, 방금 저장한 사유도 바로 보여 준다(검수 GC10).
function organizationAbsenceFor(member) {
  if (!member?.absence?.active) return null;
  const w = organizationView.workloadFor === member.id ? organizationView.workload : null;
  const detail = w?.absence?.active && (!member.absence.handoffId || !w.absence.handoffId || w.absence.handoffId === member.absence.handoffId) ? w.absence : null;
  const saved = organizationView.savedHandoff?.userId === member.id && (!member.absence.handoffId || organizationView.savedHandoff.handoffId === member.absence.handoffId) ? organizationView.savedHandoff : null;
  const reason = typeof detail?.reason === 'string' ? detail.reason : (typeof saved?.reason === 'string' ? saved.reason : (typeof member.absence.reason === 'string' ? member.absence.reason : null));
  return { ...member.absence, ...(detail || {}), reason, handoffId: member.absence.handoffId || detail?.handoffId || saved?.handoffId || '' };
}
function organizationHandoffHtml(member) {
  const absence = organizationAbsenceFor(member);
  if (absence) {
    const counts = absence.counts || {};
    const backupName = absence.backupUserName || absence.backupName || '지정됨';
    const total = (counts.projects || 0) + (counts.pathCases || 0) + (counts.companyWork || 0) + (counts.channels || 0);
    // 복귀·해제 요청이 이 직원에 대해 진행 중이면 새로 그린 버튼도 잠근 채 그린다(검수 GA3).
    // 잠금은 직원별로 따로 둔다(검수 R3 GA6·GA8) — 다른 직원의 요청이 이 직원의 잠금을 덮거나 지우지 않게.
    const busy = organizationView.handoffActionBusyIds.has(member.id) ? ' disabled aria-busy="true"' : '';
    return `<div class="org-handoff-active">
      <div class="org-absent-panel">
        <strong>현재 부재 인계가 적용 중이에요</strong>
        <dl class="org-handoff-dl">
          <div><dt>대리 담당자</dt><dd>${escape(backupName)}</dd></div>
          <div><dt>복귀 예정일</dt><dd>${escape(absence.returnDate || '미정')}</dd></div>
          <div><dt>부재 사유</dt><dd>${absence.reason === null ? (organizationView.workloadLoading && organizationView.workloadFor === member.id ? '불러오는 중…' : '확인 중') : escape(absence.reason || '없음')}</dd></div>
          <div><dt>인계한 담당 건수</dt><dd>총 ${total}건 (프로젝트 ${counts.projects || 0} / 상담 ${counts.pathCases || 0} / 일정 ${counts.companyWork || 0} / 채널 ${counts.channels || 0})</dd></div>
        </dl>
      </div>
      <p class="org-hint">${member.active === false
        ? '이용 중지된 직원이라 담당을 되돌리지 않고 부재 표시만 해제해요. 인계된 업무는 대리 담당자에게 그대로 유지됩니다.'
        : '복귀 버튼을 누르면 인계했던 프로젝트, 상담, 일정, 채널 담당자가 이 직원으로 한 번에 원복됩니다. 부재 중 권한이 바뀌어 되돌릴 수 없으면 「부재 상태만 해제」로 대리 담당을 유지한 채 부재만 끝낼 수 있어요.'}</p>
      <p class="org-conflict" role="alert" data-org-handoff-error hidden></p>
      <div class="org-inline-actions">${member.active === false
        ? organizationButton('부재 상태만 해제 (담당 유지)', 'handoff-release-only', `data-id="${escape(member.id)}" data-handoff-id="${escape(absence.handoffId || '')}"${busy}`, 'primary')
        : organizationButton('복귀 완료 및 담당 일괄 원복', 'handoff-restore', `data-id="${escape(member.id)}" data-handoff-id="${escape(absence.handoffId || '')}"${busy}`, 'primary')
          + organizationButton('부재 상태만 해제 (담당 유지)', 'handoff-release-only', `data-id="${escape(member.id)}" data-handoff-id="${escape(absence.handoffId || '')}"${busy}`, 'small')}</div>
    </div>`;
  }
  // 팀 매니저는 같은 팀 동료에게만 넘길 수 있다(서버와 같은 규칙).
  const sameTeamOnly = !isAdmin();
  const backups = (state.data?.members || []).filter(m => m.id !== member.id && m.active !== false && m.role !== 'viewer' && !m.absence?.active && (!sameTeamOnly || m.teamId === state.user?.teamId));
  return `<form data-org-handoff-form data-id="${escape(member.id)}" class="form-stack org-handoff-form">
    <div class="form-error" role="alert"></div>
    <p class="org-hint">휴가나 출장으로 자리를 비울 때 대리 담당자를 고르면 맡고 있던 프로젝트, 상담, 일정, 채널을 한 번에 넘기고 복귀 시 클릭 한 번으로 되돌릴 수 있어요.</p>
    <label class="field">대리 담당자<select name="backupUserId" required><option value="">대리할 동료 고르기</option>${backups.map(b => `<option value="${escape(b.id)}">${escape(b.name)} (${escape(organizationTeam(b))})</option>`).join('')}</select></label>
    <label class="field">복귀 예정일<input type="date" name="returnDate"></label>
    <label class="field">부재 사유<input type="text" name="reason" maxlength="200" placeholder="예: 연차 휴가, 외부 출장"></label>
    <fieldset class="org-handoff-scopes">
      <legend>일괄 인계할 범위</legend>
      <label><input type="checkbox" name="scope" value="projects" checked><span>광고 프로젝트 (담당 및 검토자)</span></label>
      <label><input type="checkbox" name="scope" value="pathCases" checked><span>유학 정착 상담</span></label>
      <label><input type="checkbox" name="scope" value="companyWork" checked><span>회사 업무 일정</span></label>
      <label><input type="checkbox" name="scope" value="channels" checked><span>관리 SNS 채널</span></label>
    </fieldset>
    <div class="modal-actions"><button type="submit" class="btn primary"${backups.length ? '' : ' disabled'}>부재 설정 및 담당 일괄 인계</button></div>
  </form>`;
}
function organizationDetail(userId, { conflict = false, draft = null, base = null, pending = null, auth = null, dirty = false, detailsOpen = false, focus = '', tab = '' } = {}) {
  const member = (state.data.members || []).find(row => row.id === userId);
  if (!member) { notify('목록이 바뀌었어요. 새로고침한 뒤 직원을 다시 골라 주세요.'); return; }
  organizationDetailEpoch++;
  const details = organizationDetails(member), editable = isAdmin();
  const canHandoff = organizationCanHandoff(member);
  const allowedTabs = editable ? ['work', 'access', 'workload', 'handoff'] : [...(member.id === state.user?.id || state.user?.role === 'manager' ? ['work', 'workload'] : ['work']), ...(canHandoff ? ['handoff'] : [])];
  const requestedTab = tab || (organizationView.openId === userId ? organizationView.sheetTab : 'work');
  const activeTab = allowedTabs.includes(requestedTab) ? requestedTab : 'work';
  organizationView.sheetTab = activeTab;
  const baseState = base || { department: details.department, departmentChosen: details.departmentChosen, jobTitle: details.jobTitle, responsibilities: details.responsibilities, revision: details.revision };
  const currentDraft = draft || { department: details.department, jobTitle: details.jobTitle, responsibilities: details.responsibilities };
  const pendingLatest = editable ? pending : null;
  const conflictBox = pendingLatest ? `<div role="status" class="org-conflict org-read-profile" data-org-conflict><strong>다른 관리자가 바꾼 최신 업무 정보가 있어요. 작성 중인 초안을 유지할지 최신 정보로 바꿀지 골라 주세요.</strong><dl class="org-conflict-compare"><div><dt>최신 부서</dt><dd>${escape(organizationDepartmentLabel(pendingLatest.department))}</dd></div><div><dt>최신 업무 역할</dt><dd>${escape(pendingLatest.jobTitle || '미입력')}</dd></div><div><dt>최신 맡은 일</dt><dd>${escape(pendingLatest.responsibilities || '미입력')}</dd></div></dl><div class="org-conflict-actions modal-actions">${organizationButton('작성한 초안 유지', 'keep-draft', `data-id="${escape(member.id)}"`, 'small')}${organizationButton('최신 정보로 바꾸기', 'apply-latest', `data-id="${escape(member.id)}"`, 'small')}</div></div>` : '';
  const accessActions = editable ? `${typeof waMemberModal === 'function' ? button('회사 직무 창으로 열기', 'wa-member', '', 'small quiet', `data-id="${escape(member.id)}"`) : ''}${member.id === state.user.id ? button('내 팀 정하기', 'member-assignment', '', 'small', `data-id="${escape(member.id)}"`) : member.role !== 'admin' ? button('팀과 권한 바꾸기', 'member-assignment', '', 'small', `data-id="${escape(member.id)}"`) : ''}${member.id !== state.user.id && member.role !== 'admin' ? `${member.active !== false ? button('비밀번호 재설정 링크', 'member-password-reset', '', 'small quiet', `data-id="${escape(member.id)}"`) : ''}${button(member.active !== false ? '이용 멈추기' : '다시 허용하기', 'member-status', '', 'small quiet', `data-id="${escape(member.id)}"`)}` : ''}` : '';
  const tabLabels = { work: '업무 정보', access: '소속 권한', workload: '성과 담당', handoff: member.absence?.active ? '부재 중' : '부재 인계' };
  const tabBar = allowedTabs.length > 1 ? `<div class="org-sheet-tabs" role="group" aria-label="직원 관리 항목">${allowedTabs.map(key => `<button type="button" class="org-sheet-tab${activeTab === key ? ' is-on' : ''}" aria-pressed="${activeTab === key}" data-org-action="sheet-tab" data-tab="${key}" data-id="${escape(member.id)}">${escape(tabLabels[key])}</button>`).join('')}</div>` : '';
  const access = member.workspaceAccess || { memberships: [], duties: [], revision: 0 };
  let tabContent = '';
  if (activeTab === 'access' && editable) {
    const stoppedNote = member.active === false ? '<div class="org-conflict">현재 이용 중지된 계정이에요. 배정 내용은 저장되지만 이용을 다시 허용하기 전까지 실제 권한은 열리지 않아요.</div>' : '';
    tabContent = `${typeof waFields === 'function' ? `<form data-form="wa-member" data-id="${escape(member.id)}" data-revision="${access.revision || 0}" class="form-stack org-access-inline"><div class="form-error" role="alert"></div>${stoppedNote}${waFields(access)}<p class="org-hint">저장하면 이 직원의 다른 기기 로그인은 정리되고 새 권한이 적용돼요.</p><div class="modal-actions"><button type="submit" class="btn primary">소속과 직무 저장</button></div></form>` : ''}${accessActions ? `<div class="org-account-management"><h4>계정과 팀 관리</h4><p>팀이나 이용 상태를 바꾸면 직원이 다시 로그인해야 할 수 있어요.</p><div>${accessActions}</div></div>` : ''}`;
  } else if (activeTab === 'workload') {
    tabContent = `<div data-org-workload-slot>${organizationWorkloadHtml(member)}</div>`;
  } else if (activeTab === 'handoff' && canHandoff) {
    tabContent = `<div data-org-handoff-slot data-id="${escape(member.id)}">${organizationHandoffHtml(member)}</div>`;
  } else {
    tabContent = `${!pendingLatest && conflict ? '<p role="status" class="org-conflict">최신 업무 정보를 불러왔어요. 내용을 확인하고 다시 수정해 주세요.</p>' : ''}${editable ? `<form data-org-form data-id="${escape(member.id)}" class="form-stack"><div class="form-error" role="alert"></div>${conflictBox}<label class="field org-dept-field">부서<select name="department"${details.departmentChosen ? '' : ' aria-describedby="org-dept-note"'}>${organizationDepartmentOptions(currentDraft.department || '')}</select></label>${details.departmentChosen ? '' : `<p class="org-hint" id="org-dept-note">${details.department ? '아직 부서를 고르지 않아 회사 권한에서 채운 값이에요. 저장하면 이 부서로 정해져요.' : '아직 부서를 고르지 않았어요. 회사 권한을 주면 그에 맞는 부서로 채워져요.'}</p>`}<label class="field">업무 역할<input name="jobTitle" maxlength="80" value="${escape(currentDraft.jobTitle)}" placeholder="예: AI 강의, 영상 제작, 고객 운영"></label><label class="field">맡은 일<textarea name="responsibilities" maxlength="600" rows="4" placeholder="담당 업무와 동료가 도움을 요청할 수 있는 일을 적어 주세요">${escape(currentDraft.responsibilities)}</textarea></label><div class="org-company-field"><h3>회사 권한</h3><div class="org-badges">${organizationBadges(member)}</div><p class="org-hint">회사 권한과 직무는 위 소속 권한 탭에서 바꿀 수 있어요.</p></div><p class="org-hint">부서, 업무 역할, 맡은 일을 저장해요.</p><div class="modal-actions">${organizationButton('최신 정보 다시 읽기', 'reload-detail', `data-id="${escape(member.id)}"`, 'quiet')}<button type="submit" class="btn primary"${pendingLatest ? ' disabled' : ''}>업무 정보 저장</button></div></form>` : `<div class="org-read-profile"><h3>부서</h3><p>${escape(organizationDepartmentLabel(details.department))}</p><h3>회사 권한</h3><div class="org-badges">${organizationBadges(member)}</div><h3>업무 역할</h3><p>${escape(details.jobTitle || '미입력')}</p><h3>맡은 일</h3><p>${escape(details.responsibilities || '미입력')}</p><p class="org-hint">업무 정보를 바꾸려면 관리자에게 알려 주세요.</p></div>`}${accessActions ? `<details class="org-account-management"${detailsOpen ? ' open' : ''}><summary>소속과 계정 빠른 관리</summary><p>팀이나 이용 권한을 바꾸면 직원이 다시 로그인해야 할 수 있어요.</p><div>${accessActions}</div></details>` : ''}`;
  }
  const body = `<div class="org-profile-summary">${typeof waMembershipText === 'function' ? `<span>${escape(waMembershipText(member.workspaceAccess))}</span>` : ''}${member.email ? `<span class="org-email">${escape(member.email)}</span>` : ''}<span>${escape(organizationTeam(member))}</span><span>이용 권한: ${escape(roleLabel(member.role))}</span><span>${member.active === false ? '이용 멈춤' : '이용 중'}</span>${member.absence?.active ? `<span class="org-absent-badge">부재 중 (대리 ${escape(member.absence.backupUserName || member.absence.backupName || '지정됨')})</span>` : ''}</div>${tabBar}${tabContent}`;
  // 사람 화면에서 열면 벽 옆 창이 되고, 머리에 회사 색 얼굴과 이름, 소속 회사와 팀을 적는다. 다른 화면(관리)에서 열면 지금까지의 창 그대로다
  const onPage = Boolean(document.querySelector?.('.organization-page'));
  const reopening = onPage && Boolean(overlay?.querySelector?.('.org-sheet'));
  const before = onPage && !reopening ? organizationMeasure(document.querySelector('.organization-page')) : null;
  const title = onPage ? `<span class="org-sheet-face" aria-hidden="true">${escape(organizationInitial(member))}</span><span class="org-sheet-name">${escape(member.name)}</span><span class="sr-only"> 업무 정보</span>` : escape(member.name) + ' 업무 정보';
  const subtitle = onPage ? escape(`${organizationDepartmentLabel(details.department)}, ${organizationTeam(member)}`) : '부서와 실제로 맡은 일을 함께 확인해요.';
  modal(title, subtitle, body, true);
  if (onPage) organizationDressSheet(member, { reopening, before });
  const form = overlay.querySelector('[data-org-form]');
  if (form) {
    form.elements.namedItem('jobTitle').value = currentDraft.jobTitle;
    form.elements.namedItem('responsibilities').value = currentDraft.responsibilities;
    if (form.elements.namedItem('department')) form.elements.namedItem('department').value = currentDraft.department || '';
    form._organizationBase = baseState;
    form._organizationRevision = baseState.revision;
    form._organizationPending = pendingLatest;
    form._organizationDirty = Boolean(dirty);
    form._organizationAuth = auth || companyAuthSnapshot();
    // 사원증의 「맡은 일 적기」를 눌러 열었으면 맡은 일 칸에 바로 쓴다(공통 창은 첫 칸에 초점을 준 뒤다)
    if (focus === 'responsibilities' && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (form.isConnected) form.elements.namedItem('responsibilities')?.focus(); });
  }
  const extraForm = overlay?.querySelector?.('[data-form="wa-member"], [data-org-handoff-form]');
  if (extraForm) extraForm._orgInitialSnapshot = organizationFormSnapshot(extraForm);
  if ((activeTab === 'workload' || (activeTab === 'handoff' && member.absence?.active)) && (organizationView.workloadFor !== userId || (!organizationView.workload && !organizationView.workloadLoading))) {
    organizationLoadWorkload(userId);
  }
  if (tab && typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      const escTab = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(activeTab) : activeTab;
      const tabBtn = overlay?.querySelector?.(`[data-org-action="sheet-tab"][data-tab="${escTab}"]`);
      if (tabBtn && tabBtn.isConnected) tabBtn.focus({ preventScroll: true });
    });
  }
}

function organizationFormSnapshot(form) {
  if (!form || typeof FormData !== 'function') return '';
  const entries = [];
  for (const [k, v] of new FormData(form).entries()) entries.push(`${k}=${String(v)}`);
  return entries.sort().join('\0');
}

function organizationHasUnsavedSheet() {
  const workForm = overlay?.querySelector?.('[data-org-form]');
  if (workForm && (!organizationSameDraft(organizationReadDraft(workForm), workForm._organizationBase || {}) || workForm._organizationPending)) {
    return true;
  }
  const extraForm = overlay?.querySelector?.('[data-form="wa-member"], [data-org-handoff-form]');
  if (extraForm && typeof extraForm._orgInitialSnapshot === 'string') {
    return organizationFormSnapshot(extraForm) !== extraForm._orgInitialSnapshot;
  }
  return false;
}

document.addEventListener('input', event => {
  if (event.target.matches('[data-org-filter="query"]')) { organizationView.query = event.target.value; organizationRefreshResults(); }
  const form = event.target.closest?.('[data-org-form]');
  if (form) form._organizationDirty = true;
  const extraForm = event.target.closest?.('[data-form="wa-member"], [data-org-handoff-form]');
  if (extraForm) extraForm._orgTabDirty = true;
});
document.addEventListener('change', event => {
  const filter = event.target.dataset.orgFilter;
  if (['team', 'status'].includes(filter)) { organizationView[filter] = event.target.value; organizationRefreshResults(); }
  const extraForm = event.target.closest?.('[data-form="wa-member"], [data-org-handoff-form]');
  if (extraForm) extraForm._orgTabDirty = true;
});
document.addEventListener('click', async event => {
  const target = event.target.closest('[data-org-action]');
  if (!target || target.disabled) return;
  const action = target.dataset.orgAction;
  try {
    if (action === 'department') { organizationView.department = target.dataset.department; organizationRefreshResults(); }
    else if (action === 'incomplete') { organizationView.incomplete = !organizationView.incomplete; organizationRefreshResults(); }
    else if (action === 'layout') {
      const layout = target.dataset.orgLayout === 'list' ? 'list' : 'wall';
      if (organizationView.layout !== layout) {
        organizationView.layout = layout;
        organizationRefreshResults({ glide: false });
        if (!organizationCalm()) document.querySelector('.organization-page .org-wall')?.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    }
    else if (action === 'reset') { Object.assign(organizationView, { department: 'all', query: '', team: 'all', status: 'all', incomplete: false }); render(); }
    else if (action === 'sheet-tab') {
      if (target.dataset.tab === organizationView.sheetTab && target.dataset.id === organizationView.openId) return;
      if (organizationHasUnsavedSheet()) {
        notify('작성 중인 변경 사항이 있어요. 먼저 저장하거나 창을 닫은 뒤 탭을 옮겨 주세요.');
        return;
      }
      organizationDetail(target.dataset.id, { tab: target.dataset.tab });
    }
    else if (action === 'reload-workload') {
      organizationLoadWorkload(target.dataset.id);
    }
    else if (action === 'handoff-restore' || action === 'handoff-release-only') {
      const id = target.dataset.id, auth = companyAuthSnapshot(), epoch = organizationDetailEpoch, modalReq = state.modalRequest;
      const releaseOnly = action === 'handoff-release-only';
      // 화면에 보이던 인계 ID를 그대로 보내, 그사이 바뀐 인계를 서버가 409로 거절하게 한다(검수 GC1).
      const handoffId = target.dataset.handoffId || (state.data?.members || []).find(row => row.id === id)?.absence?.handoffId || '';
      if (organizationView.handoffActionBusyIds.has(id)) return;
      const actions = [...(target.closest('.org-inline-actions')?.querySelectorAll?.('button') || [target])];
      const errorLine = target.closest('.org-handoff-active')?.querySelector?.('[data-org-handoff-error]');
      organizationView.handoffActionBusyIds.add(id);
      for (const button of actions) { button.disabled = true; button.setAttribute?.('aria-busy', 'true'); }
      if (errorLine) { errorLine.hidden = true; errorLine.textContent = ''; }
      let result;
      try {
        result = await api(`/api/members/${encodeURIComponent(id)}/handoff/restore`, { ...(handoffId ? { handoffId } : {}), ...(releaseOnly ? { releaseAbsenceOnly: true } : {}) });
      } catch (error) {
        organizationView.handoffActionBusyIds.delete(id);
        // 요청 중 상세 응답으로 칸이 다시 그려졌으면 지금 화면의 버튼·안내 줄을 다룬다(검수 GA3).
        const slot = overlay?.querySelector?.('[data-org-handoff-slot]');
        const liveSlot = slot && slot.dataset?.id === id ? slot : null;
        const liveActions = actions.some(button => button.isConnected) ? actions : [...(liveSlot?.querySelectorAll?.('.org-inline-actions button') || [])];
        // 잠금을 풀 때 aria-busy도 함께 지워 보조기기가 계속 '처리 중'으로 읽지 않게 한다(검수 R3 GA10).
        for (const button of liveActions) if (button.isConnected) { button.disabled = false; button.removeAttribute?.('aria-busy'); }
        const liveError = errorLine?.isConnected ? errorLine : liveSlot?.querySelector?.('[data-org-handoff-error]');
        if (error?.code !== 'SESSION_CHANGED' && companyAuthCurrent(auth) && liveError?.isConnected) {
          liveError.textContent = error.code === 'TARGET_INELIGIBLE' ? `${error.message} 아래 「부재 상태만 해제」를 누르면 대리 담당은 그대로 두고 부재만 끝내요.` : error.message;
          liveError.hidden = false;
        }
        throw error;
      }
      // 성공 뒤 새 목록을 받을 때까지 잠금을 유지해, 그사이 도착한 상세 응답이 이미 끝난 인계 버튼을 다시 풀어 그리지 않게 한다(검수 GA3).
      try {
        if (!companyAuthCurrent(auth)) return;
        organizationView.savedHandoff = null;
        organizationView.workload = null;
        organizationView.workloadFor = '';
        await loadState();
      } finally {
        organizationView.handoffActionBusyIds.delete(id);
      }
      if (!companyAuthCurrent(auth)) return;
      if (epoch === organizationDetailEpoch && modalReq === state.modalRequest && overlay?.children?.length) {
        organizationDetail(id, { tab: 'handoff' });
      }
      const restoredCount = Number(result.restoredTotal ?? 0);
      notify(result.releasedOnly ? '담당은 대리인에게 유지한 채 부재 상태만 해제했어요.' : `복귀 처리를 마치고 담당 ${restoredCount}건을 원래대로 되돌렸어요.`);
    }
    else if (action === 'detail') {
      const tag = target.closest('.org-tag'), ask = tag?.querySelector('.org-ask')?.getBoundingClientRect();
      organizationPress(tag);
      // 마우스로 「맡은 일 적기」 자리를 눌렀으면 창을 열며 맡은 일 칸에 초점을 준다
      const onAsk = Boolean(ask && event.detail && event.clientX >= ask.left && event.clientX <= ask.right && event.clientY >= ask.top && event.clientY <= ask.bottom);
      organizationDetail(target.dataset.id, onAsk ? { focus: 'responsibilities' } : {});
    }
    else if (action === 'keep-draft' || action === 'apply-latest') {
      const form = target.closest('[data-org-form]'), pending = form?._organizationPending;
      if (!form || !pending) return;
      if (!companyAuthCurrent(form._organizationAuth)) throw companyAuthChanged();
      if (action === 'apply-latest') {
        if (form.elements.namedItem('department')) form.elements.namedItem('department').value = pending.department || '';
        form.elements.namedItem('jobTitle').value = pending.jobTitle;
        form.elements.namedItem('responsibilities').value = pending.responsibilities;
        form._organizationDirty = false;
      } else {
        form._organizationDirty = true;
      }
      form._organizationBase = pending;
      form._organizationRevision = pending.revision;
      form._organizationPending = null;
      form.querySelector('.form-error').textContent = '';
      form.querySelector('[data-org-conflict]')?.remove();
      const submit = form.querySelector('[type="submit"]');
      if (submit) { submit.disabled = false; submit.focus(); }
      notify(action === 'keep-draft' ? '작성한 초안을 유지했어요. 저장하면 반영돼요.' : '최신 업무 정보로 바꿨어요.');
    }
    else if (action === 'refresh') {
      const auth = companyAuthSnapshot(), modalReq = state.modalRequest, hadTargetFocus = document.activeElement === target;
      const restoreFocus = hadTargetFocus || !document.activeElement || document.activeElement === document.body;
      target.disabled = true;
      try {
        await loadState();
        if (companyAuthCurrent(auth)) {
          if (restoreFocus && state.tab === 'members' && state.modalRequest === modalReq && (!document.activeElement || document.activeElement === document.body || document.activeElement === target)) {
            document.querySelector('.organization-page [data-org-action="refresh"]')?.focus({ preventScroll: true });
          }
          notify('직원 정보를 새로 불러왔어요.');
        }
      } catch (refreshErr) {
        if (target.isConnected) {
          target.disabled = false;
          if (hadTargetFocus && companyAuthCurrent(auth) && state.tab === 'members' && state.modalRequest === modalReq && (!document.activeElement || document.activeElement === document.body)) {
            target.focus({ preventScroll: true });
          }
        }
        throw refreshErr;
      }
    }
    else if (action === 'reload-detail') {
      const form = target.closest('[data-org-form]');
      if (!form) return;
      const id = form.dataset.id, request = state.modalRequest, epoch = ++organizationDetailEpoch;
      const draft = organizationReadDraft(form), base = form._organizationBase || { ...draft, revision: form._organizationRevision ?? null };
      const detailsOpen = Boolean(overlay.querySelector('.org-account-management')?.open);
      const hadPending = Boolean(form._organizationPending), dirty = Boolean(form._organizationDirty) || !organizationSameDraft(draft, base);
      const auth = form._organizationAuth, unlock = organizationLockForm(form);
      try {
        if (!companyAuthCurrent(auth)) throw companyAuthChanged();
        await loadState();
        if (!companyAuthCurrent(auth) || epoch !== organizationDetailEpoch || request !== state.modalRequest || !form.isConnected) return;
        const member = (state.data.members || []).find(row => row.id === id);
        if (!member) { notify('목록이 바뀌었어요. 새로고침한 뒤 직원을 다시 골라 주세요.'); return; }
        const latest = organizationDetails(member);
        const nextBase = { department: latest.department, departmentChosen: latest.departmentChosen, jobTitle: latest.jobTitle, responsibilities: latest.responsibilities, revision: latest.revision };
        if (organizationSameDraft(latest, base)) {
          organizationDetail(id, { draft, base: nextBase, auth, dirty, detailsOpen });
          notify('최신 업무 정보를 확인했어요.');
        } else if (!hadPending && !dirty) {
          organizationDetail(id, { draft: { department: latest.department, jobTitle: latest.jobTitle, responsibilities: latest.responsibilities }, base: nextBase, auth, dirty: false, detailsOpen });
          notify('최신 업무 정보를 불러왔어요.');
        } else if (organizationSameDraft(latest, draft)) {
          organizationDetail(id, { draft, base: nextBase, auth, dirty: false, detailsOpen });
          notify('최신 업무 정보와 작성한 내용이 같아 그대로 유지했어요.');
        } else {
          organizationDetail(id, { draft, base, pending: nextBase, auth, dirty: true, detailsOpen });
        }
      }
      finally { unlock(); }
    }
  } catch (error) { if (error.code !== 'SESSION_CHANGED') notify(error.message); }
  finally { if (target.isConnected) target.disabled = false; }
});
document.addEventListener('submit', async event => {
  const handoffForm = event.target.closest('[data-org-handoff-form]');
  if (handoffForm) {
    event.preventDefault();
    const submit = handoffForm.querySelector('[type="submit"]'), errorBox = handoffForm.querySelector('.form-error');
    if (submit?.disabled) return;
    const auth = companyAuthSnapshot(), id = handoffForm.dataset.id, epoch = organizationDetailEpoch, modalReq = state.modalRequest;
    const fd = new FormData(handoffForm);
    const backupUserId = String(fd.get('backupUserId') || '').trim();
    const returnDate = String(fd.get('returnDate') || '').trim();
    const reason = String(fd.get('reason') || '').trim();
    const scopes = fd.getAll('scope').map(String);
    if (!backupUserId) { if (errorBox) errorBox.textContent = '대리 담당자를 먼저 골라 주세요.'; return; }
    if (!scopes.length) { if (errorBox) errorBox.textContent = '인계할 범위를 하나 이상 골라 주세요.'; return; }
    const unlock = organizationLockForm(handoffForm);
    if (errorBox) errorBox.textContent = '';
    try {
      const res = await api(`/api/members/${encodeURIComponent(id)}/handoff`, { toUserId: backupUserId, returnDate, reason, scopes });
      if (!companyAuthCurrent(auth)) return;
      organizationView.savedHandoff = { userId: id, handoffId: res.handoff?.id || '', reason: typeof res.handoff?.reason === 'string' ? res.handoff.reason : reason };
      organizationView.workload = null;
      organizationView.workloadFor = '';
      await loadState();
      if (!companyAuthCurrent(auth)) return;
      handoffForm._orgTabDirty = false;
      if (epoch === organizationDetailEpoch && modalReq === state.modalRequest && overlay?.children?.length) {
        organizationDetail(id, { tab: 'handoff' });
      }
      const movedCount = Number(res.movedTotal ?? res.handoff?.movedTotal ?? 0);
      const warnSuffix = Array.isArray(res.warnings) && res.warnings.length ? ' ' + res.warnings.join(' ') : '';
      notify(`부재 설정과 함께 담당 ${movedCount}건을 대리 담당자에게 넘겼어요.${warnSuffix}`);
    } catch (error) {
      if (error?.code !== 'SESSION_CHANGED' && companyAuthCurrent(auth)) {
        if (errorBox?.isConnected) errorBox.textContent = error.message;
        else notify(error.message);
      }
    } finally { unlock(); }
    return;
  }
  const form = event.target.closest('[data-org-form]');
  if (!form) return;
  event.preventDefault();
  const submit = form.querySelector('[type="submit"]'), errorBox = form.querySelector('.form-error');
  if (form._organizationPending) {
    errorBox.textContent = '작성한 초안을 유지할지 최신 정보로 바꿀지 먼저 골라 주세요.';
    return;
  }
  if (submit.disabled) return;
  form._organizationDirty = true;
  const data = new FormData(form), request = state.modalRequest;
  const unlock = organizationLockForm(form);
  errorBox.textContent = '';
  organizationWriteVersion++;
  try {
    if (!companyAuthCurrent(form._organizationAuth)) throw companyAuthChanged();
    // 아직 고르지 않아 비어 있는 부서는 보내지 않는다. 보내면 「부서 없음」을 고른 것이 되어, 나중에 회사 권한을 줘도 처음 값이 채워지지 않는다
    const department = String(data.get('department') ?? ''), unpicked = !department && !form._organizationBase?.department && !form._organizationBase?.departmentChosen;
    const result = await api(`/api/members/${encodeURIComponent(form.dataset.id)}/organization`, { ...(form.elements.namedItem('department') && !unpicked ? { department } : {}), jobTitle: data.get('jobTitle'), responsibilities: data.get('responsibilities'), expectedRevision: form._organizationRevision });
    if (!companyAuthCurrent(form._organizationAuth)) return;
    form._organizationRevision = result.organization.revision;
    form._organizationBase = { department: typeof result.organization.department === 'string' ? result.organization.department : '', departmentChosen: result.organization.departmentChosen === true, jobTitle: result.organization.jobTitle || '', responsibilities: result.organization.responsibilities || '', revision: result.organization.revision };
    form._organizationDirty = false;
    // A delayed write response may already be superseded by another administrator.
    // Refresh canonical state after the write; never apply that response to the directory.
    organizationWriteVersion++;
    try {
      await loadState();
      if (request === state.modalRequest && form.isConnected) closeModal();
      if (companyAuthCurrent(form._organizationAuth)) notify('업무 정보를 저장했어요.');
    } catch (refreshError) {
      if (request === state.modalRequest && form.isConnected) closeModal();
      if (refreshError?.code !== 'SESSION_CHANGED' && companyAuthCurrent(form._organizationAuth)) notify('업무 정보는 저장했지만 직원 목록을 새로 불러오지 못했어요. 새로고침해 확인해 주세요.');
    }
  } catch (error) {
    if (error?.code !== 'SESSION_CHANGED' && companyAuthCurrent(form._organizationAuth)) {
      if (request === state.modalRequest && form.isConnected) errorBox.textContent = error.message;
      else notify(error.message);
    }
  } finally {
    organizationWriteVersion++;
    unlock();
  }
});
// 창이 벽 옆에 서는 넓은 화면인지. 휴대폰에서는 창이 아래에서 올라오는 시트라 위쪽 바탕을 누르면 창이 닫혀야 한다(카본 B1)
function organizationBeside() { return typeof matchMedia !== 'function' || matchMedia('(min-width: 761px)').matches; }
// 바탕을 누르면 창이 닫히고(app.js), 넓은 화면에서 누른 자리에 다른 사원증이 있으면 창을 그 직원으로 바꾼다.
// 저장하지 않은 업무 정보가 있으면 어느 쪽도 하지 않고 알린다. 넓은 화면의 바탕은 투명해서 빈 자리를 잘못 누르기 쉽다(Fable F2)
document.addEventListener('click', event => {
  if (!event.target?.classList?.contains('org-sheet-backdrop')) return;
  const form = overlay.querySelector('[data-org-form]');
  const unsaved = Boolean(form) && !organizationSameDraft(organizationReadDraft(form), form._organizationBase || {});
  const tag = organizationBeside() ? organizationTagAt(event.clientX, event.clientY) : null;
  const other = Boolean(tag) && tag.dataset.id !== organizationView.openId;
  if (unsaved || (other && form?._organizationPending)) {
    event.stopPropagation();
    notify(other ? '작성 중인 업무 정보가 있어요. 저장하거나 창을 닫은 뒤 다른 직원을 골라 주세요.' : '작성 중인 업무 정보가 있어요. 저장하거나 닫기 단추로 닫아 주세요.');
    return;
  }
  if (!other) return;
  event.stopPropagation();
  state.returnFocus = tag.querySelector('.org-tag-open') || state.returnFocus;
  organizationPress(tag);
  organizationDetail(tag.dataset.id);
}, true);
// 창을 연 동안에도 마우스가 가리킨 사원증은 조금 또렷해진다(다른 동료를 고를 수 있는 자리라는 표시)
document.addEventListener('pointermove', event => {
  const onBackdrop = event.pointerType === 'mouse' && event.target?.classList?.contains('org-sheet-backdrop') && organizationBeside();
  if (!onBackdrop && !organizationNearTag) return;
  organizationNear(onBackdrop ? organizationTagAt(event.clientX, event.clientY) : null);
}, { passive: true });
// 창을 연 동안 벽은 잠겨 있어 바퀴와 손가락 끌기를 투명한 바탕이 받는다. 넓은 화면에서는 그만큼 벽을 대신 굴린다
function organizationWallUnder(event) {
  return event.target?.classList?.contains('org-sheet-backdrop') && organizationBeside() ? organizationScroller() : null;
}
let organizationRollTo = 0, organizationRollAt = 0, organizationTouchY = null;
document.addEventListener('wheel', event => {
  const wall = event.ctrlKey || !event.deltaY ? null : organizationWallUnder(event);
  if (!wall) return;
  const step = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? wall.clientHeight : 1), now = performance.now();
  // 마우스 바퀴는 한 칸이 커서 부드럽게 굴리고, 이어 굴리면 앞 칸이 가려던 자리에서 잇는다. 트랙패드의 잔걸음은 그대로 따라간다
  if (Math.abs(step) < 40 || organizationCalm()) { organizationRollAt = 0; wall.scrollTop += step; return; }
  const from = now - organizationRollAt < 240 ? organizationRollTo : wall.scrollTop;
  organizationRollTo = Math.max(0, Math.min(wall.scrollHeight - wall.clientHeight, from + step));
  organizationRollAt = now;
  wall.scrollTo({ top: organizationRollTo, behavior: 'smooth' });
}, { passive: true });
document.addEventListener('touchstart', event => { organizationTouchY = event.touches.length === 1 && organizationWallUnder(event) ? event.touches[0].clientY : null; }, { passive: true });
document.addEventListener('touchmove', event => {
  const wall = organizationTouchY === null || event.touches.length !== 1 ? null : organizationWallUnder(event);
  if (!wall) return;
  wall.scrollTop += organizationTouchY - event.touches[0].clientY;
  organizationTouchY = event.touches[0].clientY;
}, { passive: true });
const organizationOverlayNode = typeof document.getElementById === 'function' ? document.getElementById('overlay') : null;
if (organizationOverlayNode && typeof MutationObserver === 'function') {
  new MutationObserver(() => {
    const open = Boolean(organizationOverlayNode.querySelector('.org-sheet'));
    if (open === organizationSheetShown) return;
    organizationSheetShown = open;
    if (!open) organizationSheetClosed();
  }).observe(organizationOverlayNode, { childList: true });
}
// 창 크기가 바뀌거나 글꼴이 늦게 들어오면 알약 자리와 찾기 안내 글, 비켜설 폭을 다시 잰다
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  let organizationResizeTimer = 0;
  const organizationLater = () => { clearTimeout(organizationResizeTimer); organizationResizeTimer = setTimeout(organizationSettle, 60); };
  window.addEventListener('resize', organizationLater);
  document.fonts?.addEventListener?.('loadingdone', organizationLater);
}

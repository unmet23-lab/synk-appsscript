'use strict';

// 사람·조직 화면. 2026-12-05에 승인된 젤리 유리 시안(docs/디자인/워크스페이스_젤리글래스_20261204, 앱.html의 사람 화면과 README 「사람」 1~7차)으로 다시 입혔다.
// 직원은 사원증 벽(또는 목록)으로 보이고, 업무 정보는 벽 옆 창(760px 이하는 아래에서 올라오는 창)에서 고친다. 사진은 쓰지 않고 회사 색 창 앞에 이름 첫 글자를 둔다.
// 기능 계약(WORKSPACE.md 「사람·조직 · 2026-11-13」)은 그대로다: 회사 · 검색 · 팀 · 이용 상태 · 미완성 거르기, 역할 80자와 맡은 일 600자 저장,
// 다른 관리자가 먼저 저장하면 409로 막고 쓰던 글을 남긴 채 최신 정보를 다시 읽기, 관리자만 고치기, 팀 관리와 계정 권한은 따로 펼치기.
// 창은 공통 modal()을 그대로 써서 초점 이동, Escape, 배경 inert를 다른 창과 똑같이 지킨다.
// 이 파일은 app.js보다 먼저 읽히고 시험 VM에서도 돌므로, 창 크기 · 움직임 · 관찰자 같은 브라우저 기능은 있는지 먼저 확인하고 쓴다.

const organizationBrands = ['LAB', 'SHIFT', 'PULSE', 'PATH'];
// 회사마다 하는 일 낱말(사무실 방 이름과 같다)과 회사 오브제 그림 이름(/ws-jelly/<room>-ic.webp)
const organizationBrandInfo = {
  LAB: { word: '한국어', name: 'LAB 한국어', room: 'lab' },
  SHIFT: { word: 'AI 강의', name: 'SHIFT AI 강의', room: 'shift' },
  PULSE: { word: '광고', name: 'PULSE 광고', room: 'pulse' },
  PATH: { word: '유학', name: 'PATH 유학', room: 'path' }
};
// 시안 앱.js의 감쇠 스프링(맑은 유리 soft 220/24, jelly 300/16)을 미리 계산한 곡선. linear()를 못 쓰는 브라우저는 비슷한 곡선으로 움직인다
const organizationSprings = {
  soft: { ms: 540, fallback: 'cubic-bezier(.2,.8,.2,1)', ease: 'linear(0,0.034,0.087,0.177,0.253,0.332,0.41,0.509,0.578,0.642,0.699,0.75,0.809,0.846,0.878,0.905,0.934,0.952,0.966,0.978,0.989,0.996,1.001,1.004,1.006,1.008,1.009,1.009,1.009,1.009,1.008,1.007,1.007,1.006,1.005,1.004,1.004,1.003,1.002,1.002,1)' },
  jelly: { ms: 750, fallback: 'cubic-bezier(.3,1.35,.4,1)', ease: 'linear(0,0.096,0.225,0.422,0.587,0.779,0.911,1.017,1.113,1.168,1.186,1.184,1.167,1.135,1.104,1.066,1.038,1.008,0.99,0.975,0.968,0.965,0.966,0.969,0.975,0.983,0.988,0.995,0.999,1.003,1.005,1.006,1.007,1.006,1.005,1.004,1.003,1.002,1.001,1,1)' }
};
// 그림을 못 읽은 회사는 이 화면을 연 동안 다시 부르지 않는다
const organizationCharmMissing = new Set();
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
    && organizationNormalizeText(a?.responsibilities) === organizationNormalizeText(b?.responsibilities);
}
function organizationReadDraft(form) {
  return {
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
// layout: 사원증 벽(wall) 또는 목록(list). openId: 지금 옆 창에 연 직원
const organizationView = { userId: null, brand: 'all', query: '', team: 'all', status: 'active', incomplete: false, layout: 'wall', openId: null };

function organizationSyncIdentity() {
  if (organizationView.userId !== state.user?.id) {
    Object.assign(organizationView, { userId: state.user?.id, brand: 'all', query: '', team: 'all', status: 'active', incomplete: false, layout: 'wall', openId: null });
  }
}
function organizationDetails(member) {
  const details = member.organization || {};
  return {
    brands: organizationBrands.filter(brand => details.brands?.includes(brand)),
    jobTitle: details.jobTitle || '',
    responsibilities: details.responsibilities || '',
    revision: details.revision || null,
    updatedAt: details.updatedAt || null
  };
}
function organizationIncomplete(member) {
  const details = organizationDetails(member);
  return !details.brands.length || !details.jobTitle || !details.responsibilities;
}
function organizationTeam(member) { return (state.data.teams || []).find(team => team.id === member.teamId)?.name || '팀 미지정'; }
function organizationIncompleteCount() { return organizationMembers({ ignoreIncomplete: true }).filter(organizationIncomplete).length; }
function organizationMembers({ ignoreIncomplete = false } = {}) {
  const query = organizationFoldSearch(organizationView.query.trim());
  return (state.data.members || []).filter(member => {
    const details = organizationDetails(member), active = member.active !== false;
    return (organizationView.status === 'all' || (organizationView.status === 'active' ? active : !active))
      && (organizationView.brand === 'all' || (organizationView.brand === 'unassigned' ? !details.brands.length : details.brands.includes(organizationView.brand)))
      && (organizationView.team === 'all' || (organizationView.team === 'unassigned' ? !member.teamId : member.teamId === organizationView.team))
      && (ignoreIncomplete || !organizationView.incomplete || organizationIncomplete(member))
      && (!query || organizationFoldSearch([member.name, member.email, organizationTeam(member), details.jobTitle, details.responsibilities, ...details.brands].join(' ')).includes(query));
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
function organizationCharm(brand, css) {
  const room = organizationBrandInfo[brand]?.room;
  if (!room || organizationCharmMissing.has(room)) return '';
  return `<img class="org-charm ${css}" src="/ws-jelly/${room}-ic.webp" data-org-charm="${room}" alt="" width="40" height="40" decoding="async" draggable="false">`;
}
function organizationBadges(member) {
  const brands = organizationDetails(member).brands;
  return brands.length ? brands.map(brand => `<span class="org-badge" data-brand="${brand}">${organizationCharm(brand, 'org-badge-ic')}<span>${escape(organizationBrandInfo[brand].name)}</span></span>`).join('') : '<span class="org-unset">소속 없음</span>';
}
// 사원증 한 장: 회사 색 창(첫 글자), 회사 오브제, 이름판(이름 · 역할 · 맡은 일 · 회사와 권한). 사원증 전체를 덮는 단추 하나가 업무 정보를 연다
function organizationTag(member) {
  const details = organizationDetails(member), lead = details.brands[0] || '', admin = isAdmin();
  const team = member.teamId ? organizationTeam(member) : '', duties = organizationDuties(details.responsibilities), shown = duties.slice(0, 3);
  // 역할을 아직 안 적었어도 팀은 보인다(옛 표가 늘 보이던 것, 카본 B3)
  const role = details.jobTitle ? `${escape(details.jobTitle)}${team ? `, ${escape(team)}` : ''}` : `${team ? `${escape(team)}, ` : ''}<span class="org-unset">업무 역할이 비어 있어요</span>`;
  const duty = shown.length
    ? shown.map(item => `<span class="org-chip">${escape(item)}</span>`).join('') + (duties.length > shown.length ? `<span class="org-chip org-chip-more">+${duties.length - shown.length}</span>` : '')
    : admin ? `<span class="org-ask" aria-hidden="true">${icon('plus')}맡은 일 적기</span>` : '<span class="org-unset">맡은 일이 비어 있어요</span>';
  const companies = details.brands.length ? details.brands.map(brand => `<span class="org-badge" data-brand="${brand}">${escape(details.brands.length > 1 ? brand : organizationBrandInfo[brand].name)}</span>`).join('') : '<span class="org-unset">소속 없음</span>';
  return `<li class="org-tag" data-id="${escape(member.id)}" data-co="${lead || 'none'}"${member.active === false ? ' data-off' : ''}${organizationView.openId === member.id ? ' data-picked' : ''}>`
    + `<div class="org-tag-card"><span class="org-tag-win" aria-hidden="true"><span class="org-tag-initial">${escape(organizationInitial(member))}</span></span>${lead ? organizationCharm(lead, 'org-tag-charm') : ''}`
    + `<div class="org-tag-plate"><div class="org-tag-id"><h3 class="org-tag-name"><span class="org-tag-person">${escape(member.name)}</span>${member.id === state.user.id ? '<span class="org-me">나</span>' : ''}${member.active === false ? '<span class="org-off">이용 멈춤</span>' : ''}</h3><p class="org-tag-role">${role}</p></div>`
    + `<p class="org-tag-duty">${duty}</p><p class="org-tag-co">${companies}</p><p class="org-tag-perm">${escape(roleLabel(member.role))}</p></div></div>`
    + `<button type="button" class="org-tag-open" data-org-action="detail" data-id="${escape(member.id)}" aria-label="${escape(member.name)} ${admin ? '업무 정보' : '자세히'}"></button></li>`;
}
function organizationResults({ arriving = false } = {}) {
  const members = organizationMembers();
  return `<h2 class="org-sr">직원 목록 <span data-org-result-count>${members.length}명</span></h2>${members.length ? `<ul class="org-wall${arriving ? ' is-arriving' : ''}" data-layout="${organizationView.layout === 'list' ? 'list' : 'wall'}" role="list">${members.map(member => organizationTag(member)).join('')}</ul>` : `<div class="org-empty"><h3>이 조건에 맞는 직원이 없어요</h3><p>검색어나 소속 회사, 이용 상태를 바꿔 보세요.</p>${organizationButton('전체 직원 보기', 'reset')}</div>`}`;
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
  // 회사 고르는 줄의 수는 이용 중인 직원 기준이다. 여러 회사를 맡은 직원은 회사마다 세고 「전체」에는 한 번만 센다
  const count = value => active.filter(member => { const brands = organizationDetails(member).brands; return value === 'all' || (value === 'unassigned' ? !brands.length : brands.includes(value)); }).length;
  const companies = [['all', '전체'], ...organizationBrands.map(brand => [brand, organizationBrandInfo[brand].word]), ['unassigned', '소속 없음']].map(([value, word]) => {
    const n = count(value), info = organizationBrandInfo[value];
    return `<button type="button" class="org-seg-item" data-org-action="brand" data-brand="${value}" aria-pressed="${organizationView.brand === value}" aria-label="${info ? info.name : word}, 이용 중 ${n}명"${info ? ` title="${info.name}"` : ''}>${info ? organizationCharm(value, 'org-seg-ic') : ''}<span>${word}</span><b class="org-seg-n">${n}</b></button>`;
  }).join('');
  const layouts = [['wall', '사원증'], ['list', '목록']].map(([value, word]) => `<button type="button" class="org-seg-item" data-org-action="layout" data-org-layout="${value}" aria-pressed="${organizationView.layout === value}">${word}</button>`).join('');
  const hint = isAdmin() ? '사원증을 누르면 업무 정보를 확인하고 고칠 수 있어요.' : '내가 볼 수 있는 직원만 보여요.';
  const teamOptions = `<option value="all" ${organizationView.team === 'all' ? 'selected' : ''}>모든 팀</option><option value="unassigned" ${organizationView.team === 'unassigned' ? 'selected' : ''}>팀 미지정</option>${(state.data.teams || []).map(team => `<option value="${escape(team.id)}" ${organizationView.team === team.id ? 'selected' : ''}>${escape(team.name)}${team.active === false ? ' (운영 멈춤)' : ''}</option>`).join('')}`;
  const statusOptions = [['active', '이용 중'], ['inactive', '이용 멈춤'], ['all', '전체 상태']].map(([value, label]) => `<option value="${value}" ${organizationView.status === value ? 'selected' : ''}>${label}</option>`).join('');
  return `<section class="organization-page"><header class="org-heading"><div class="org-heading-text"><h1>사람·조직</h1><p>${scope} 직원이 <strong>${active.length}명</strong> 있어요. ${hint}</p></div><div class="org-heading-actions">${organizationButton('새로고침', 'refresh', '', 'quiet')}${isAdmin() ? `${typeof waInvites === 'function' ? button('초대 관리', 'wa-invites', '', 'quiet') : ''}${button('직원 초대', 'invite', 'plus', 'primary')}` : ''}</div></header>`
    + `<div class="org-tools"><div class="org-seg org-brands" id="organization-brands" role="group" aria-label="소속 회사로 직원 찾기"><span class="org-seg-pill" aria-hidden="true"></span>${companies}</div><label class="org-search">${icon('search')}<span class="org-sr">직원 찾기</span><input type="search" data-org-filter="query" value="${escape(organizationView.query)}" placeholder="이름이나 맡은 일로 찾기" autocomplete="off" maxlength="160"></label><div class="org-seg org-layouts" role="group" aria-label="보는 방식"><span class="org-seg-pill" aria-hidden="true"></span>${layouts}</div></div>`
    + `<div class="org-filters"><label class="org-select"><span class="org-sr">팀</span><select data-org-filter="team">${teamOptions}</select></label><label class="org-select"><span class="org-sr">이용 상태</span><select data-org-filter="status">${statusOptions}</select></label>${organizationButton(`업무 정보 미완성 ${incomplete}`, 'incomplete', `aria-pressed="${organizationView.incomplete}"`, 'org-toggle')}</div>`
    + `<div class="org-live-count org-sr" role="status" aria-live="polite" aria-atomic="true"></div><div class="org-results">${organizationResults({ arriving })}</div>${organizationTeams()}`
    + `<footer class="org-footer"><span>내 업무로 이어가기</span>${button('배정 작업 보드', 'tab', 'clock', 'small quiet', 'data-tab="home"')}${typeof waViewAllowed !== 'function' || waViewAllowed('workroom') ? button('작업실', 'tab', 'bookmark', 'small quiet', 'data-tab="workroom"') : ''}${button('메신저', 'tab', 'chat', 'small quiet', 'data-tab="messenger"')}</footer></section>`;
}
function organizationRefreshResults({ glide = true } = {}) {
  const page = document.querySelector('.organization-page');
  if (!page) return;
  const before = glide ? organizationMeasure(page) : null;
  page.querySelector('.org-results').innerHTML = organizationResults();
  page.querySelector('.org-live-count').textContent = `${organizationMembers().length}명 표시`;
  page.querySelectorAll('[data-org-action="brand"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.brand === organizationView.brand)));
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
// 벽이 좁아져 고른 사원증이 아래로 밀렸으면 그 줄까지 내려 준다
function organizationRevealPicked() {
  if (typeof window === 'undefined' || (typeof matchMedia === 'function' && !matchMedia('(min-width: 761px)').matches)) return;
  const tag = document.querySelector('.organization-page .org-tag[data-picked]');
  if (!tag) return;
  const box = tag.getBoundingClientRect(), room = window.innerHeight;
  let shift = 0;
  if (box.bottom > room - 24) shift = Math.min(box.bottom - (room - 24), box.top - 24);
  else if (box.top < 24) shift = box.top - 24;
  if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: organizationCalm() ? 'auto' : 'smooth' });
}
function organizationDressSheet(member, { reopening = false, before = null } = {}) {
  const sheet = overlay?.querySelector?.('.modal');
  if (!sheet?.classList) return;
  sheet.classList.add('org-sheet');
  if (reopening) sheet.classList.add('is-steady');
  sheet.dataset.co = organizationDetails(member).brands[0] || 'none';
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
function organizationDetail(userId, { conflict = false, draft = null, base = null, pending = null, auth = null, dirty = false, detailsOpen = false, focus = '' } = {}) {
  const member = (state.data.members || []).find(row => row.id === userId);
  if (!member) { notify('목록이 바뀌었어요. 새로고침한 뒤 직원을 다시 골라 주세요.'); return; }
  organizationDetailEpoch++;
  const details = organizationDetails(member), editable = isAdmin();
  const baseState = base || { jobTitle: details.jobTitle, responsibilities: details.responsibilities, revision: details.revision };
  const currentDraft = draft || { jobTitle: details.jobTitle, responsibilities: details.responsibilities };
  const pendingLatest = editable ? pending : null;
  const conflictBox = pendingLatest ? `<div role="status" class="org-conflict org-read-profile" data-org-conflict><strong>다른 관리자가 바꾼 최신 업무 정보가 있어요. 작성 중인 초안을 유지할지 최신 정보로 바꿀지 골라 주세요.</strong><dl class="org-conflict-compare"><div><dt>최신 업무 역할</dt><dd>${escape(pendingLatest.jobTitle || '미입력')}</dd></div><div><dt>최신 맡은 일</dt><dd>${escape(pendingLatest.responsibilities || '미입력')}</dd></div></dl><div class="org-conflict-actions modal-actions">${organizationButton('작성한 초안 유지', 'keep-draft', `data-id="${escape(member.id)}"`, 'small')}${organizationButton('최신 정보로 바꾸기', 'apply-latest', `data-id="${escape(member.id)}"`, 'small')}</div></div>` : '';
  const accessActions = editable ? `${typeof waMemberModal === 'function' ? button('회사·직무 정하기', 'wa-member', '', 'small', `data-id="${escape(member.id)}"`) : ''}${member.id === state.user.id ? button('내 팀 정하기', 'member-assignment', '', 'small', `data-id="${escape(member.id)}"`) : member.role !== 'admin' ? button('팀·권한 바꾸기', 'member-assignment', '', 'small', `data-id="${escape(member.id)}"`) : ''}${member.id !== state.user.id && member.role !== 'admin' ? `${member.active !== false ? button('비밀번호 재설정 링크', 'member-password-reset', '', 'small quiet', `data-id="${escape(member.id)}"`) : ''}${button(member.active !== false ? '이용 멈추기' : '다시 허용하기', 'member-status', '', 'small quiet', `data-id="${escape(member.id)}"`)}` : ''}` : '';
  const body = `${!pendingLatest && conflict ? '<p role="status" class="org-conflict">최신 업무 정보를 불러왔어요. 내용을 확인하고 다시 수정해 주세요.</p>' : ''}<div class="org-profile-summary">${typeof waMembershipText === 'function' ? `<span>${escape(waMembershipText(member.workspaceAccess))}</span>` : ''}${member.email ? `<span class="org-email">${escape(member.email)}</span>` : ''}<span>${escape(organizationTeam(member))}</span><span>이용 권한: ${escape(roleLabel(member.role))}</span><span>${member.active === false ? '이용 멈춤' : '이용 중'}</span></div>${editable ? `<form data-org-form data-id="${escape(member.id)}" class="form-stack"><div class="form-error" role="alert"></div>${conflictBox}<div class="org-company-field"><h3>소속 회사</h3><div class="org-badges">${organizationBadges(member)}</div><p class="org-hint">회사와 회사별 직무는 회사·직무 정하기에서 관리해요.</p></div><label class="field">업무 역할<input name="jobTitle" maxlength="80" value="${escape(currentDraft.jobTitle)}" placeholder="예: 한국어 교육, 영상 제작, 고객 운영"></label><label class="field">맡은 일<textarea name="responsibilities" maxlength="600" rows="4" placeholder="담당 업무와 동료가 도움을 요청할 수 있는 일을 적어 주세요">${escape(currentDraft.responsibilities)}</textarea></label><p class="org-hint">업무 역할과 맡은 일만 저장해요. 소속 회사와 이용 권한은 아래에서 관리해요.</p><div class="modal-actions">${organizationButton('최신 정보 다시 읽기', 'reload-detail', `data-id="${escape(member.id)}"`, 'quiet')}<button type="submit" class="btn primary"${pendingLatest ? ' disabled' : ''}>업무 정보 저장</button></div></form>` : `<div class="org-read-profile"><h3>소속 회사</h3><div class="org-badges">${organizationBadges(member)}</div><h3>업무 역할</h3><p>${escape(details.jobTitle || '미입력')}</p><h3>맡은 일</h3><p>${escape(details.responsibilities || '미입력')}</p><p class="org-hint">업무 정보를 바꾸려면 관리자에게 알려 주세요.</p></div>`}${accessActions ? `<details class="org-account-management"${detailsOpen ? ' open' : ''}><summary>소속과 계정 관리</summary><p>팀이나 이용 권한을 바꾸면 직원이 다시 로그인해야 할 수 있어요.</p><div>${accessActions}</div></details>` : ''}`;
  // 사람 화면에서 열면 벽 옆 창이 되고, 머리에 회사 색 얼굴과 이름, 소속 회사와 팀을 적는다. 다른 화면(관리)에서 열면 지금까지의 창 그대로다
  const onPage = Boolean(document.querySelector?.('.organization-page'));
  const reopening = onPage && Boolean(overlay?.querySelector?.('.org-sheet'));
  const before = onPage && !reopening ? organizationMeasure(document.querySelector('.organization-page')) : null;
  const title = onPage ? `<span class="org-sheet-face" aria-hidden="true">${escape(organizationInitial(member))}</span><span class="org-sheet-name">${escape(member.name)}</span><span class="sr-only"> 업무 정보</span>` : escape(member.name) + ' 업무 정보';
  const subtitle = onPage ? escape(`${details.brands.map(brand => organizationBrandInfo[brand].name).join(', ') || '소속 없음'}, ${organizationTeam(member)}`) : '소속 회사와 실제로 맡은 일을 함께 확인해요.';
  modal(title, subtitle, body, true);
  if (onPage) organizationDressSheet(member, { reopening, before });
  const form = overlay.querySelector('[data-org-form]');
  if (form) {
    form.elements.namedItem('jobTitle').value = currentDraft.jobTitle;
    form.elements.namedItem('responsibilities').value = currentDraft.responsibilities;
    form._organizationBase = baseState;
    form._organizationRevision = baseState.revision;
    form._organizationPending = pendingLatest;
    form._organizationDirty = Boolean(dirty);
    form._organizationAuth = auth || companyAuthSnapshot();
    // 사원증의 「맡은 일 적기」를 눌러 열었으면 맡은 일 칸에 바로 쓴다(공통 창은 첫 칸에 초점을 준 뒤다)
    if (focus === 'responsibilities' && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (form.isConnected) form.elements.namedItem('responsibilities')?.focus(); });
  }
}

document.addEventListener('input', event => {
  if (event.target.matches('[data-org-filter="query"]')) { organizationView.query = event.target.value; organizationRefreshResults(); }
  const form = event.target.closest?.('[data-org-form]');
  if (form) form._organizationDirty = true;
});
document.addEventListener('change', event => {
  const filter = event.target.dataset.orgFilter;
  if (['team', 'status'].includes(filter)) { organizationView[filter] = event.target.value; organizationRefreshResults(); }
});
document.addEventListener('click', async event => {
  const target = event.target.closest('[data-org-action]');
  if (!target || target.disabled) return;
  const action = target.dataset.orgAction;
  try {
    if (action === 'brand') { organizationView.brand = target.dataset.brand; organizationRefreshResults(); }
    else if (action === 'incomplete') { organizationView.incomplete = !organizationView.incomplete; organizationRefreshResults(); }
    else if (action === 'layout') {
      const layout = target.dataset.orgLayout === 'list' ? 'list' : 'wall';
      if (organizationView.layout !== layout) {
        organizationView.layout = layout;
        organizationRefreshResults({ glide: false });
        if (!organizationCalm()) document.querySelector('.organization-page .org-wall')?.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    }
    else if (action === 'reset') { Object.assign(organizationView, { brand: 'all', query: '', team: 'all', status: 'all', incomplete: false }); render(); }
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
        const nextBase = { jobTitle: latest.jobTitle, responsibilities: latest.responsibilities, revision: latest.revision };
        if (organizationSameDraft(latest, base)) {
          organizationDetail(id, { draft, base: nextBase, auth, dirty, detailsOpen });
          notify('최신 업무 정보를 확인했어요.');
        } else if (!hadPending && !dirty) {
          organizationDetail(id, { draft: { jobTitle: latest.jobTitle, responsibilities: latest.responsibilities }, base: nextBase, auth, dirty: false, detailsOpen });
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
    const result = await api(`/api/members/${encodeURIComponent(form.dataset.id)}/organization`, { jobTitle: data.get('jobTitle'), responsibilities: data.get('responsibilities'), expectedRevision: form._organizationRevision });
    if (!companyAuthCurrent(form._organizationAuth)) return;
    form._organizationRevision = result.organization.revision;
    form._organizationBase = { jobTitle: result.organization.jobTitle || '', responsibilities: result.organization.responsibilities || '', revision: result.organization.revision };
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
// 회사 오브제 그림을 못 읽으면 그 그림만 걷고 다음부터는 부르지 않는다(인라인 onerror는 CSP가 막는다)
document.addEventListener('error', event => {
  const room = event.target?.dataset?.orgCharm;
  if (!room) return;
  organizationCharmMissing.add(room);
  for (const image of document.querySelectorAll(`img[data-org-charm="${room}"]`)) image.remove();
}, true);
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

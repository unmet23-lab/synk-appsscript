import { randomUUID } from 'node:crypto';
import { normalizeWorkspaceProfile } from './workspace-access.mjs';

// Company assignments come only from the invitation/access profile.
// This document stores descriptive work information and never grants access.
export const MEMBER_BRANDS = Object.freeze(['SHIFT', 'PULSE', 'PATH']);
// 두 사업부 일곱 부서(docs/오리진/조직과_홈페이지_20261213.md). 부서는 설명 정보라 접근 권한을 열지 않는다.
export const MEMBER_DEPARTMENTS = Object.freeze(['STUDIOS', 'PULSE', 'LIFE', 'EXPERIENCE', 'PRODUCTS', 'LABS', 'ACADEMY']);
// 관리자가 부서를 고르기 전에는 회사 권한에서 처음 값을 채운다(2026-12-15 유호님 「응, 바꿔줘」). 오프라인 한국어 학원(LAB)은 12-16에 걷어 내
// 회사 권한에서 빠졌다(workspace-access.mjs가 지난 LAB 줄을 걸러 읽는다).
const DEPARTMENT_FROM_BRAND = Object.freeze([['PULSE', 'PULSE'], ['PATH', 'LIFE'], ['SHIFT', 'ACADEMY']]);
// 저장된 부서는 일곱 부서 가운데 하나이거나 '부서 없음'으로 고른 빈 글이다. 칸이 없으면 아직 고르지 않은 것이다.
const chosenDepartment = value => typeof value === 'string' && (value === '' || MEMBER_DEPARTMENTS.includes(value));
const kind = 'memberOrganization';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

export function memberOrganization(store, userId) {
  const saved = store.get(kind, userId);
  let brands = [];
  try { brands = normalizeWorkspaceProfile(store.get('users', userId)?.workspaceProfile, { allowEmpty: true, stored: true }).memberships.map(row => row.company); } catch { /* Unassigned or invalid profiles have no company assignment. */ }
  const departmentChosen = chosenDepartment(saved?.department);
  return {
    brands: MEMBER_BRANDS.filter(brand => brands.includes(brand)),
    department: departmentChosen ? saved.department : DEPARTMENT_FROM_BRAND.find(([brand]) => brands.includes(brand))?.[1] || '',
    departmentChosen,
    jobTitle: typeof saved?.jobTitle === 'string' ? saved.jobTitle : '',
    responsibilities: typeof saved?.responsibilities === 'string' ? saved.responsibilities : '',
    revision: typeof saved?.revision === 'string' ? saved.revision : null,
    updatedAt: typeof saved?.updatedAt === 'string' ? saved.updatedAt : null,
  };
}

function field(value, label, max) {
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) {
    throw fail(`${label}은 ${max}자 이내의 글로 적어 주세요.`);
  }
  return value.trim();
}

export function saveMemberOrganization(store, actor, userId, input, { clock = () => new Date().toISOString(), audit = () => {} } = {}) {
  if (!actor || actor.active === false || actor.role !== 'admin') throw fail('업무 정보는 관리자만 정할 수 있어요.', 403);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('저장할 업무 정보를 확인해 주세요.');
  const fields = ['jobTitle', 'responsibilities', 'expectedRevision'];
  if (Object.keys(input).some(key => !fields.includes(key) && key !== 'department') || fields.some(key => !Object.hasOwn(input, key))) {
    throw fail('부서, 업무 역할, 맡은 일과 확인한 판만 보내 주세요. 회사 권한은 회사·직무 설정에서 관리해요.');
  }
  // 부서 칸은 고를 때만 보낸다. 보내지 않으면 저장된 부서를 그대로 둔다(부서 칸이 없는 옛 화면의 저장이 부서를 지우지 않게)
  const hasDepartment = Object.hasOwn(input, 'department');
  if (hasDepartment && !chosenDepartment(input.department)) throw fail('부서는 목록에서 골라 주세요.');
  if (input.expectedRevision !== null && (typeof input.expectedRevision !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(input.expectedRevision))) {
    throw fail('업무 정보를 다시 읽은 뒤 저장해 주세요.');
  }
  const details = {
    jobTitle: field(input.jobTitle, '업무 역할', 80),
    responsibilities: field(input.responsibilities, '맡은 일', 600),
  };
  return store.transaction(() => {
    const currentActor = store.get('users', actor.id);
    if (!currentActor || currentActor.active === false || currentActor.role !== 'admin') throw fail('업무 정보는 관리자만 정할 수 있어요.', 403);
    if (!store.get('users', userId)) throw fail('직원을 찾지 못했어요. 목록을 새로고침해 주세요.', 404);
    const before = memberOrganization(store, userId);
    if (before.revision !== input.expectedRevision) throw fail('다른 곳에서 업무 정보가 바뀌었어요. 최신 내용을 확인한 뒤 다시 수정해 주세요.', 409);
    const saved = store.get(kind, userId);
    const department = hasDepartment ? input.department : chosenDepartment(saved?.department) ? saved.department : undefined;
    const organization = { ...details, ...(department === undefined ? {} : { department }), revision: randomUUID(), updatedAt: clock() };
    store.put(kind, userId, { id: userId, ...organization });
    audit(currentActor, 'member-organization-updated', userId, {});
    return { organization: memberOrganization(store, userId) };
  });
}

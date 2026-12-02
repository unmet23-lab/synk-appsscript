import { calculateWorkHours } from './work-hours.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

const visas = ['D-2', 'D-2-1', 'D-2-2', 'D-2-3', 'D-2-4', 'D-2-6', 'D-2-7', 'D-2-8', 'D-4', 'D-4-1', 'D-4-7'];
const detailsByReason = {
  'unsupported-visa-course': ['비자와 과정을 선택해 주세요. 표에 없는 조합은 출입국 담당자에게 확인하세요.', 'Select your visa and program. Check combinations outside this table with immigration.'],
  'permit-required': ['이 일자리의 허가를 받은 뒤에 일을 시작할 수 있어요.', 'Get a permit for this job before starting work.'],
  'months-since-status': ['자격을 받은 날부터 지난 달 수를 확인해 주세요. 비자로 입국했다면 입국일부터 세세요.', 'Check how many full months have passed since your status changed, or since entry if you entered on that visa.'],
  'six-month-wait': ['자격을 받은 날이나 입국일부터 6개월이 지나야 신청할 수 있어요.', 'You can apply once six months have passed since your change of status or entry.'],
  'permit-unknown': ['현재 일자리의 시간제 취업 허가 여부를 확인해 주세요.', 'Check whether you have a current part-time work permit for this job.'],
  'exchange-visit-hour-table': ['공식 시간표에 교환·방문학생에게 적용할 과정이 지정돼 있지 않아요. 학교나 출입국 담당자에게 확인하세요.', 'The official hours table does not specify which row covers exchange or visiting students. Check with your school or immigration.'],
  period: ['계산할 기간을 선택해 주세요.', 'Choose the period you want to check.'],
  'undergraduate-year': ['학사 과정의 현재 학년을 선택해 주세요.', 'Choose your current undergraduate year.'],
  'equivalent-korean': ['이 과정에서 인정하는 대체 한국어 증빙이 있는지 확인해 주세요.', 'Check whether your alternative proof of Korean meets this program’s requirement.'],
  topik: ['유효한 TOPIK 급수나 인정받은 대체 증빙을 확인해 주세요.', 'Check your valid TOPIK level or recognized alternative proof.'],
  'preferential-status': ['이 과정의 인증 대학 여부와 본인의 성적 또는 한국어 우대 자격을 확인해 주세요.', 'Check your program’s university accreditation and whether you qualify for a grade or Korean-language preference.'],
  'language-vacation-bonus': ['공식 자료는 어학연수 우대 시간을 주중으로 명시해요. 방학에 적용할 시간은 별도 확인이 필요해요.', 'The official guide specifies a weekday bonus for language trainees. Confirm how many hours apply during vacation.'],
  'below-korean-standard': ['이 과정의 한국어 기준에 미달할 때 적용되는 시간이에요.', 'These hours apply below the Korean-language requirement.']
};

const englishSources = {
  'Study in Korea 시간제 취업 안내': 'Study in Korea part-time work guide',
  '하이코리아 체류민원 자격별 안내 매뉴얼 2026-11-16판': 'HiKorea residence manual (16 Nov 2026)',
  '출입국관리법 제20조 체류자격 외 활동': 'Immigration Act, Article 20'
};

const englishConditions = [
  'You need a work contract, confirmation from your school and permission for the specific job. Get a new permit before changing workplaces.',
  'These are the general part-time work rules. Follow the workplace, hours and conditions on your individual permit.',
  'Delivery riding, parcel delivery and designated driving are prohibited. Manufacturing requires proof of Korean equivalent to level 4 or above.',
  'Your previous semester’s grades can affect permission. Separate rules apply to standard work placements and regional exceptions.'
];

const flag = value => value === 'yes' ? true : value === 'no' ? false : null;
const number = value => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null;

export function renderWorkHours(view = {}) {
  const fields = view.workHours ?? {};
  const en = view.lang === 'en';
  const L = (ko, english) => en ? english : ko;
  const newTab = `<span class="sr-only"> (${L('새 탭에서 열림', 'opens in new tab')})</span>`;
  const result = calculateWorkHours({
    visa: fields.visa, course: fields.course, period: fields.period, year: number(fields.year),
    topik: number(fields.topik), monthsSinceStatus: number(fields.monthsSinceStatus),
    permitGranted: flag(fields.permitGranted), equivalentKorean: flag(fields.equivalentKorean),
    certified: flag(fields.certified), recognizedExcellence: flag(fields.recognizedExcellence)
  });

  function select(key, label, options) {
    const choices = [['', L('확인 전', 'Not sure yet')], ...options];
    return `<div class="sx-field"><label for="work-${key}">${esc(label)}</label><select id="work-${key}" data-action="workHoursChange" data-key="${key}">${choices.map(([value, title]) => `<option value="${esc(value)}"${(fields[key] ?? '') === value ? ' selected' : ''}>${esc(title)}</option>`).join('')}</select></div>`;
  }
  const yesNo = [['yes', L('예', 'Yes')], ['no', L('아니요', 'No')]];
  const course = select('course', L('과정', 'Program'), [
    ['language', L('어학연수', 'Language training')], ['associate', L('전문학사', 'Associate degree')],
    ['undergraduate', L('학사', 'Bachelor’s degree')], ['graduate', L('석사 또는 박사', 'Master’s or doctorate')]
  ]);
  const year = fields.course === 'undergraduate' ? select('year', L('학년', 'Year of study'),
    ['1', '2', '3', '4'].map(n => [n, L(`${n}학년`, `Year ${n}`)])) : '';
  const months = fields.course === 'language' || fields.visa === 'D-2-8' ? select('monthsSinceStatus',
    L('자격 취득 후 지난 달 수 (비자로 입국한 경우 입국일부터)', 'Full months since status change or entry on this visa'),
    ['0', '1', '2', '3', '4', '5', '6'].map(n => [n, n === '6' ? L('6개월 이상', '6 months or more') : L(`${n}개월`, `${n} month${n === '1' ? '' : 's'}`)])) : '';
  const topik = select('topik', L('유효한 TOPIK 급수', 'Valid TOPIK level'), [
    ['0', L('급수 없음', 'No valid level')], ...['1', '2', '3', '4', '5', '6'].map(n => [n, L(`${n}급`, `Level ${n}`)])
  ]);
  let heading;
  if (result.kind === 'limited') {
    heading = result.scope === 'weekdays' ? L(`주중 주 ${result.weeklyHours}시간까지`, `${result.weeklyHours} hours per week on weekdays`)
      : L(`주말 포함 주 ${result.weeklyHours}시간까지`, `${result.weeklyHours} hours per week including weekends`);
  } else if (result.kind === 'uncapped') heading = L('방학 중 일반 기준 상한 없음', 'No general weekly cap during vacation');
  else if (result.kind === 'blocked') heading = L('현재 근무 가능 시간은 0시간이에요', 'Currently allowed hours: 0');
  else heading = L('확인 필요', 'More information needed');
  const reason = detailsByReason[result.reason];
  const sources = result.policy.sources.map(source => {
    const title = en ? englishSources[source.title] || source.title : source.title;
    return `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(title)}${newTab}</a> · ${L('확인', 'Checked')} ${esc(source.checkedAt ?? result.policy.checkedAt)}</li>`;
  }).join('');
  const plan = result.announcement;
  return `<section class="sx-domain-panel" aria-labelledby="work-heading"><h2 class="sx-h" id="work-heading">${L('내 아르바이트 가능 시간', 'Check your part-time work hours')}</h2>
<div class="sx-row2">${select('visa', L('비자', 'Visa'), [...visas.map(id => [id, id]), ['other', L('그 밖의 비자', 'Other visa')]])}${course}${year}${months}
${select('permitGranted', L('현재 일자리의 유효한 취업 허가가 있나요?', 'Do you have a valid permit for this job?'), yesNo)}
${select('period', L('근무 기간', 'Work period'), [['semester', L('학기 중', 'During term')], ['vacation', L('방학', 'Vacation')]])}
${topik}${select('equivalentKorean', L('과정 기준을 충족하는 대체 한국어 증빙이 있나요?', 'Do you have recognized alternative proof of Korean for this program?'), yesNo)}
${select('certified', L('이 과정에 적용되는 인증 대학인가요?', 'Does university accreditation apply to this program?'), yesNo)}
${select('recognizedExcellence', L('성적 또는 한국어 우대 대상인가요?', 'Do you qualify for the grade or Korean-language preference?'), yesNo)}</div>
<div class="sx-note is-box" data-work-result="${result.kind}"><strong>${esc(heading)}</strong>
${reason ? `<p>${esc(L(...reason))}</p>` : ''}${result.weekendUncapped ? `<p>${L('주말에는 일반 기준 시간 상한이 없어요.', 'There is no general cap on weekends.')}</p>` : ''}
${result.weekdayBonusHours ? `<p>${L(`이 시간에는 주중에만 쓸 수 있는 우대 ${result.weekdayBonusHours}시간이 포함돼요.`, `This total includes ${result.weekdayBonusHours} bonus hours for weekdays only.`)}</p>` : ''}
${['limited', 'uncapped'].includes(result.kind) ? `<p>${L('실제 근무는 개인 허가서의 일터와 시간 조건을 따르세요.', 'Follow the workplace and hours on your individual permit.')}</p>` : ''}</div>
<details data-fold="work-hours-rules"><summary>${L('시행 중인 기준과 예외, 변경 계획', 'Current rules, exceptions and announced changes')}</summary>
<p><b>${en ? 'In force' : esc(result.policy.label)}</b></p><ul>${sources}</ul>
<ul>${result.conditions.map((condition, i) => `<li>${esc(en ? englishConditions[i] ?? condition : condition)}</li>`).join('')}</ul>
<p><b>${en ? 'Announced plan' : esc(plan.label)}</b> · <a href="${esc(plan.url)}" target="_blank" rel="noopener noreferrer">${en ? 'Part-time work permit reform' : esc(plan.title)}${newTab}</a>
(${esc(plan.announcedOn)}) · ${plan.effectiveOn ? esc(plan.effectiveOn) : L('시행일 미정', 'Start date unconfirmed')} · ${L('확인', 'Checked')} ${esc(plan.checkedAt)}</p></details></section>`;
}

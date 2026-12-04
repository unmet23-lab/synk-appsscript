import { renderDates } from './channel-ui.mjs';
import { dateStatus, programDates } from './channel-data.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const newTab = T => `<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span>`;
const seasons = { spring: ['봄', 'Spring'], summer: ['여름', 'Summer'], fall: ['가을', 'Fall'], winter: ['겨울', 'Winter'] };
export const PREPARATION_DAYS = Object.freeze([0, 3, 7, 14, 30]);

function termLabel(term, T) {
  const [year, season] = term.split('-');
  return T.L(`${year}년 ${seasons[season][0]}학기`, `${seasons[season][1]} ${year}`);
}

function field(key, title, options, selected) {
  const choices = options.map(([value, label]) => `<option value="${esc(value)}"${String(selected ?? '') === String(value) ? ' selected' : ''}>${esc(label)}</option>`).join('');
  return `<label>${esc(title)}<select id="admission-${key}" data-admission-field="${key}">${choices}</select></label>`;
}

/**
 * 차수를 고르지 않은 기본 화면에서, 보이는 차수보다 앞서 마감한 차수의 서류 기한 가운데 아직 지나지 않은 것.
 * 앞 차수에 원서를 낸 학생이 다음 차수 일정만 보고 남은 서류 기한을 놓치지 않게 한다.
 * 학생이 차수를 고르거나 「냈어요」로 표시하면(roundStart) 그 차수 일정만 보이므로 빈 목록이다. 엔진(buildAdmissionPlan)의 결과는 바꾸지 않는다.
 */
export function earlierRoundDocs({ program, plan, roundStart }, asOf) {
  if (plan.status !== 'available' || roundStart) return [];
  const earlier = plan.rounds.filter(round => round.start < plan.round.start && round.status.state === 'past');
  if (!earlier.length) return [];
  return programDates(program).filter(d => d.docsDue && !d.anyRound
    && earlier.some(round => d.id.startsWith(round.id + '-'))
    && dateStatus(d, asOf).state !== 'past');
}

export function renderAdmissionControls(view, { program, plan, roundStart }, T) {
  const form = view.admission || {};
  const publishedYear = Number(program.intake.slice(0, 4));
  const terms = [publishedYear, publishedYear + 1].flatMap(year => Object.keys(seasons).map(season => `${year}-${season}`));
  if (!terms.includes(plan.targetTerm)) terms.push(plan.targetTerm);
  const countries = [['', T.L('선택해 주세요', 'Select')], ['MN', T.L('몽골', 'Mongolia')], ['other', T.L('그 밖의 나라', 'Another country')]];
  const options = [field('targetTerm', T.L('목표 입학 학기', 'Target intake'), terms.map(term => [term, termLabel(term, T)]), plan.targetTerm)];
  if (plan.status === 'available' || plan.rounds.length) {
    const rounds = plan.rounds.map(round => [round.start, `${T.pick(round.label)} (${T.md(round.start)} – ${T.md(round.end)})`]);
    options.push(field('roundStart', T.L('지원 차수', 'Application round'), [['', T.L('현재 또는 다음 차수', 'Current or next round')], ...rounds], roundStart));
  }
  if (plan.status === 'available') {
    const lead = PREPARATION_DAYS.map(n => [n, n === 0 ? T.L('마감 당일', 'On the deadline') : T.L(`마감 ${n}일 전`, `${n} days before the deadline`)]);
    options.push(field('prepareDaysBefore', T.L('개인 준비 시작일', 'When to start preparing'), [['', T.L('정하지 않음', 'Not set')], ...lead], form.prepareDaysBefore));
    options.push(field('nationality', T.L('국적', 'Nationality'), countries, form.nationality));
    options.push(field('visaApplicationCountry', T.L('비자 신청 국가', 'Country where you will apply for a visa'), countries, form.visaApplicationCountry));
  }
  const notes = [];
  if (plan.status !== 'available') {
    notes.push(T.L('선택한 학기와 차수의 대학 요강을 확인해야 서류와 마감을 안내할 수 있어요.', 'Documents and deadlines are available once the guide for your intake and round is confirmed.'));
  } else {
    if (plan.rounds.length > 1) notes.push(T.L('이미 원서를 냈다면 지원 차수에서 그 차수를 골라 주세요. 그 차수의 일정만 볼 수 있어요.', 'If you already applied, choose that round under Application round to see only its dates.'));
    if (!plan.visaGuide) notes.push(T.L('위에서 국적과 비자 신청 국가를 모두 몽골로 고르면 비자 서류도 함께 보여요. 그 밖의 경우에는 비자를 신청할 곳에서 서류를 확인해 주세요.', 'Choose Mongolia for both nationality and visa application country above to see the visa documents too. In other cases, check the documents with the office where you will apply.'));
  }
  return `<section class="sx-card sx-domain-panel" aria-labelledby="path-plan-heading"><h2 id="path-plan-heading">${T.L('입학 준비 일정', 'Admission plan')}</h2><div class="sx-domain-fields">${options.join('')}</div>${notes.map(note => `<p class="sx-note">${note}</p>`).join('')}</section>`;
}

/** 선택 차수의 공식 일정, 기본 화면이면 앞 차수의 남은 서류 기한, 출처, 개인 준비일 순서로 보인다. */
export function renderPlanDates(view, target, T) {
  const { plan } = target;
  const official = plan.timeline.filter(event => event.basis === 'guide');
  const personal = plan.timeline.filter(event => event.basis === 'personal');
  const earlier = earlierRoundDocs(target, T.asOf)
    .map(event => ({ ...event, source: plan.documentGuide.source, checkedAt: plan.documentGuide.checkedAt }));
  const guideSources = [...new Map([...official, ...earlier].map(event => [event.source.url + event.checkedAt, event])).values()];
  const sources = guideSources.map(({ source, checkedAt }) => `<p class="sx-src"><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(T.pick(source.title))}${newTab(T)}</a> · ${T.L('확인', 'checked')} ${esc(checkedAt)}</p>`).join('');
  const reminders = personal.map(event => `<li><time datetime="${event.start}">${esc(T.md(event.start))}</time> · ${esc(T.pick(event.anchorLabel))}</li>`).join('');
  const dates = renderDates(view, { dates: official }, T.L('선택한 차수의 공식 일정', 'Official dates for your round'));
  const live = event => !['past', 'cancelled'].includes(dateStatus(event, T.now).state);
  const remaining = earlier.length ? renderDates(view, { dates: earlier },
    T.L('이미 앞 차수에 원서를 냈다면 남은 서류 기한', 'Remaining document deadlines if you already applied in an earlier round'),
    { id: 'sx-dates-earlier-h', level: 3, note: false, store: !official.some(live) }) : '';
  return `${dates}${remaining}${sources}${personal.length ? `<h3 class="sx-h">${T.L('내가 정한 준비 시작일', 'My preparation dates')}</h3><ul class="sx-rules">${reminders}</ul>` : ''}`;
}

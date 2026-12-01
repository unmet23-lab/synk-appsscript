// PATH 정착 동행 3조각 「주간 안부」의 화면 글. 상태를 받아 HTML 글을 내는 순수 함수만 둔다.
// 결: 1조각 「내 날짜」의 검정 판(.sd)과 같은 무대에 .cr 덩어리. 고르는 칸은 fieldset과 실제 라디오 입력이다.
// 학생의 답을 판정하지 않는다: 「힘들어요」를 골라도 색이나 말이 바뀌지 않고, 늘 같은 글을 둔다.
// 화면 글은 한국어와 영어다. 몽골어는 저장소 몽골어 검문을 지난 뒤에만 넣는다(안부_설계.md 「내보내는 조건」).
import { CARE_VALUES, consentCurrent } from './care-shape.mjs';
import { CONTACTS, EMERGENCY_CHECKED } from './emergency.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const BACK = svg('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
const GO = svg('<path d="M7.5 4.5 13 10l-5.5 5.5"/>');
const ON = svg('<path d="m5 10.4 3.2 3.1L15 6.6"/>');
const HEART = svg('<path d="M10 16s-5.5-3.3-5.5-7.2A3 3 0 0 1 10 7a3 3 0 0 1 5.5 1.8C15.5 12.7 10 16 10 16Z"/>');
export const PRIVACY_URL = 'https://synk.im/privacy/#synk-id';

const ROW_LABEL = Object.freeze({ study: ['수업', 'Classes'], money: ['생활비', 'Living costs'], mind: ['몸과 마음', 'Body and mind'] });
const VALUE_LABEL = Object.freeze({ good: ['괜찮아요', 'Doing fine'], mid: ['그저 그래요', 'So-so'], hard: ['힘들어요', 'Having a hard time'] });
/** 답과 상관없이 늘 같은 글(설계 검토 P1-4). */
const SEEN = ['담당 선생님이 보고 필요하면 연락해요. 바로 보지는 않아요. 급하면 아래 긴급 연락처를 보세요.', 'Your teacher reads this and gets in touch if needed. It is not read right away. If it is urgent, see the emergency numbers below.'];

/** 동의 글 care-v1(유호님 승인 전 초안). 항목: [머리 ko, en, 글 ko, en] */
export const CARE_CONSENT_ITEMS = Object.freeze([
  ['저장하는 것', 'What is saved', '한 주에 한 번 고른 수업 · 생활비의 상태(괜찮아요 · 그저 그래요 · 힘들어요)와 답한 화면 언어, 동의한 시각이에요. 몸과 마음은 따로 동의할 때만 저장해요.', 'Once a week, the state you choose for classes and living costs (doing fine, so-so, having a hard time), the screen language, and when you agreed. Body and mind is saved only if you agree to it separately.'],
  ['쓰는 곳', 'What it is for', '담당 선생님이 내 상태를 보고 필요하면 먼저 연락하는 데 써요. 성적이나 비자 심사에 쓰지 않아요.', 'So your teacher can see how you are and reach out first if needed. It is not used for grades or visa decisions.'],
  ['보는 사람', 'Who sees it', '내가 든 반에 배정된 SYNK 직원(담당 멘토, 그 지점 원장, 대표)만 봐요. 다른 반 직원, 대학, 부모님은 보지 않아요. 답하지 않은 주는 「답 없음」으로 보여요.', 'Only SYNK staff assigned to your class (your mentor, the branch director and the CEO). Staff of other classes, universities and parents do not see it. Weeks you skip show as “no answer”.'],
  ['저장하는 곳', 'Where it is stored', 'SYNK 계정 데이터베이스(Supabase, Inc.)의 싱가포르 서버예요. 정보가 몽골 밖으로 옮겨져요.', 'Servers in Singapore for the SYNK account database (Supabase, Inc.). Your information leaves Mongolia.'],
  ['보관', 'How long', '26주가 지난 답은 지워요. 그만하거나, 반 공유나 계정의 학습 동의를 끄거나, 반을 옮기거나, 계정을 지우면 바로 지워요. 만 18세 미만으로 동의한 표시는 계정을 지울 때까지 남아요.', 'Answers older than 26 weeks are deleted. They are deleted right away if you stop, turn off class sharing or learning consent on your account, change class, or delete your account. The under-18 mark stays until you delete your account.'],
  ['거부', 'Saying no', '하지 않아도 돼요. 하지 않아도 수업과 앱은 그대로 써요. 언제든 이 쪽 아래에서 그만할 수 있어요.', 'You do not have to. Classes and the app work the same either way. You can stop at any time at the bottom of this page.'],
]);

const L = (v) => (ko, en) => (v.lang === 'en' ? en : ko);
const pair = (v, p) => (v.lang === 'en' ? p[1] : p[0]);
/** 'YYYY-MM-DD' → 「12월 7일」(앞자리 0 없이). */
const monthDay = (day) => { const [, m, d] = day.split('-').map(Number); return `${m}월 ${d}일`; };
const errLine = (ui) => (ui.error ? `<p class="sd-err" id="cr-error" role="alert" tabindex="-1">${esc(ui.error)}</p>` : '');

function head(v) {
  const t = L(v);
  return `<button type="button" class="sd-back" id="cr-back" data-action="nav" data-page="today">${BACK}${t('오늘', 'Today')}</button>
<h1 class="sd-title page-title" id="cr-title" tabindex="-1">${t('주간 안부', 'Weekly check-in')}</h1>`;
}

function classPick(v) {
  if (!Array.isArray(v.classes) || v.classes.length < 2) return '';
  const t = L(v);
  return `<label class="cr-class"><span>${t('반', 'Class')}</span><select id="cr-class" class="sd-in" data-action="careClass">${v.classes.map((c) => `<option value="${esc(c.id)}"${c.id === v.classId ? ' selected' : ''}>${esc(c.name || c.id)}</option>`).join('')}</select></label>
<p class="sd-fine">${t('안부는 반마다 따로예요. 그 반의 선생님만 봐요.', 'Check-ins are separate for each class. Only that class’s staff see them.')}</p>`;
}

function emergency(v) {
  const t = L(v), kr = CONTACTS.filter((c) => c.country === 'KR');
  const rows = kr.map((c) => `<li><a href="tel:${esc(c.number)}"><b>${esc(c.number)}</b> ${esc(v.lang === 'en' ? c.label.en : c.label.ko)}</a><small>${esc(v.lang === 'en' ? c.what.en : c.what.ko)}</small></li>`).join('');
  return `<details class="cr-sos" id="cr-sos" data-fold="cr-sos"><summary><span>${t('지금 도움이 필요하면', 'If you need help now')}</span><span class="cr-sos-ic" aria-hidden="true">${GO}</span></summary>
<p class="sd-fine">${t('한국의 긴급 연락처예요. 누르면 전화를 걸어요.', 'Emergency numbers in Korea. Tap to call.')}</p>
<ul class="cr-sos-list">${rows}</ul>
<p class="sd-fine">${t(`번호는 ${EMERGENCY_CHECKED}에 공식 안내에서 확인했어요.`, `Numbers checked against official sources on ${EMERGENCY_CHECKED}.`)}</p></details>`;
}

function consentForm(v) {
  const t = L(v), care = v.care, ui = v.ui || {};
  const wasMinor = !!(care.consent.checkin?.under18 || care.consent.mind?.under18);
  const startMind = consentCurrent(care.consent.checkin); // 안부는 하고 있고 몸과 마음만 켠다
  const age = ui.age || null, needGuardian = age === 'teen' || ((wasMinor || ui.guardianNeeded === true) && age !== 'under14');
  const ready = age && age !== 'under14' && (!needGuardian || ui.guardian === true) && ui.agree === true && !ui.sending;
  const why = !age ? t('나이를 고르면 시작할 수 있어요.', 'Choose your age to start.')
    : age === 'under14' ? t('만 14세 미만은 주간 안부를 쓸 수 없어요.', 'Weekly check-ins are not available under 14.')
      : needGuardian && ui.guardian !== true ? t('보호자 확인을 누르면 시작할 수 있어요.', 'Tick the guardian check to start.')
        : ui.agree !== true ? t('동의 칸을 누르면 시작할 수 있어요.', 'Tick the consent box to start.') : '';
  const items = CARE_CONSENT_ITEMS.map(([hk, he, tk, te]) => `<div class="cr-consent-row"><dt>${esc(t(hk, he))}</dt><dd>${esc(t(tk, te))}</dd></div>`).join('');
  const ageOpt = (id, ko, en) => `<label class="cr-opt"><input type="radio" name="cr-age" id="cr-age-${id}" value="${id}" data-action="careAge"${age === id ? ' checked' : ''}><span>${ON}${esc(t(ko, en))}</span></label>`;
  const box = (id, action, checked, ko, en) => `<label class="cr-check"><input type="checkbox" id="${id}" data-action="${action}"${checked ? ' checked' : ''}><span>${ON}</span><span>${esc(t(ko, en))}</span></label>`;
  const guardianNote = wasMinor ? `<p class="sd-fine">${t('예전에 만 18세 미만으로 동의했어요. 계정을 지울 때까지 보호자와 함께 동의해야 해요.', 'You agreed as under 18 before. Until you delete your account, a guardian must agree with you.')}</p>` : '';
  return `<section class="cr-sec" aria-labelledby="cr-consent-h">
<h2 class="sd-h" id="cr-consent-h" tabindex="-1">${startMind ? t('몸과 마음 안부도 할까요?', 'Add body and mind?') : t('주간 안부를 시작할까요?', 'Start weekly check-ins?')}</h2>
<p class="sd-fine">${startMind ? t('수업과 생활비에 더해 몸과 마음이 어떤지도 세 칸 가운데 하나로 골라요. 이 칸은 따로 동의할 때만 저장해요.', 'Besides classes and living costs, also pick one of three for body and mind. This is saved only with separate consent.') : t('한 주에 한 번, 수업과 생활비가 어떤지 세 칸 가운데 하나를 골라요. 담당 선생님이 봐요.', 'Once a week, pick one of three for how classes and living costs are going. Your teacher sees it.')}</p>
<dl class="cr-consent">${items}</dl>
<p class="sd-fine"><a href="${PRIVACY_URL}" target="_blank" rel="noopener noreferrer">${t('개인정보처리방침', 'Privacy policy')}<span class="sr-only"> (${t('새 탭에서 열림', 'opens in new tab')})</span></a> · ${t('문의: 담당 선생님 또는 hello@synk.im', 'Questions: your teacher or hello@synk.im')}</p>
<fieldset class="cr-row"><legend>${t('나이', 'Age')}</legend><div class="cr-opts">${ageOpt('adult', '만 18세 이상', '18 or older')}${ageOpt('teen', '만 14~17세', '14 to 17')}${ageOpt('under14', '만 14세 미만', 'Under 14')}</div></fieldset>
${guardianNote}
${needGuardian ? box('cr-guardian', 'careGuardian', ui.guardian === true, '보호자가 이 내용을 함께 읽고 동의했어요', 'A parent or guardian read this with me and agreed') : ''}
${startMind ? '' : box('cr-mind-on', 'careMindOn', ui.mind === true, '몸과 마음 안부도 해요(따로 동의, 안 해도 돼요)', 'Also check in on body and mind (separate consent, optional)')}
${box('cr-agree', 'careAgree', ui.agree === true, '위 내용을 읽고 동의해요', 'I have read the above and agree')}
${errLine(ui)}${ui.note ? `<p class="sd-fine" role="status">${esc(ui.note)}</p>` : ''}
${why ? `<p class="sd-fine cr-why" id="cr-why">${esc(why)}</p>` : ''}
<div class="sd-hero-act"><button type="button" class="sd-go" id="cr-consent-go" data-action="careConsent"${why ? ' aria-describedby="cr-why"' : ''}${ready ? '' : ' disabled aria-disabled="true"'}>${ui.sending ? t('보내는 중…', 'Sending…') : startMind ? t('동의하고 켜기', 'Agree and turn on') : t('동의하고 시작', 'Agree and start')}</button>${startMind ? `<button type="button" class="sd-txt" id="cr-mind-cancel" data-action="careMindCancel">${t('그만두기', 'Not now')}</button>` : ''}</div>
</section>`;
}

function checkinForm(v) {
  const t = L(v), care = v.care, ui = v.ui || {}, a = care.answer, editing = !a || ui.edit === true;
  const rows = ['study', 'money', ...(consentCurrent(care.consent.mind) ? ['mind'] : [])];
  const pick = ui.pick || {};
  if (!editing) {
    const said = rows.map((r) => `<li><span>${esc(pair(v, ROW_LABEL[r]))}</span><b>${a[r] ? esc(pair(v, VALUE_LABEL[a[r]])) : t('고르지 않음', 'Not chosen')}</b></li>`).join('');
    return `<section class="cr-sec" aria-labelledby="cr-week-h"><h2 class="sd-h" id="cr-week-h" tabindex="-1">${t('이번 주 안부를 보냈어요', 'This week’s check-in is sent')}</h2>
<ul class="cr-said">${said}</ul>
${errLine(ui)}${ui.note ? `<p class="sd-fine" role="status">${esc(ui.note)}</p>` : ''}
<p class="sd-fine">${esc(pair(v, SEEN))}</p>
<button type="button" class="sd-txt" id="cr-edit" data-action="careEdit">${t('고치기', 'Edit')}</button></section>`;
  }
  const row = (r) => `<fieldset class="cr-row"><legend>${esc(pair(v, ROW_LABEL[r]))}${r === 'mind' ? `<small>${t(' · 비워 둬도 돼요', ' · optional')}</small>` : ''}</legend><div class="cr-opts">${CARE_VALUES.map((val) => `<label class="cr-opt"><input type="radio" name="cr-${r}" id="cr-${r}-${val}" value="${val}" data-action="carePick" data-row="${r}"${pick[r] === val ? ' checked' : ''}${ui.sending ? ' disabled' : ''}><span>${ON}${esc(pair(v, VALUE_LABEL[val]))}</span></label>`).join('')}</div></fieldset>`;
  const ready = pick.study && pick.money && !ui.sending;
  const why = !pick.study || !pick.money ? t('수업과 생활비를 고르면 보낼 수 있어요.', 'Choose classes and living costs to send.') : '';
  return `<section class="cr-sec" aria-labelledby="cr-week-h"><h2 class="sd-h" id="cr-week-h" tabindex="-1">${t('이번 주는 어때요?', 'How is this week?')}</h2>
<p class="sd-fine">${t(`${monthDay(care.week)}에 시작한 주예요.`, `Week starting ${care.week}.`)}</p>
${rows.map(row).join('')}
${rows.includes('mind') && pick.mind && !ui.sending ? `<button type="button" class="sd-txt" id="cr-mind-clear" data-action="careMindClear">${t('몸과 마음 칸 비우기', 'Clear body and mind')}</button>` : ''}
<p class="sd-fine">${esc(pair(v, SEEN))}</p>
${errLine(ui)}${ui.note ? `<p class="sd-fine" role="status">${esc(ui.note)}</p>` : ''}
${why ? `<p class="sd-fine cr-why" id="cr-why">${esc(why)}</p>` : ''}
<div class="sd-hero-act"><button type="button" class="sd-go" id="cr-send" data-action="careSend"${why ? ' aria-describedby="cr-why"' : ''}${ready ? '' : ' disabled aria-disabled="true"'}>${ui.sending ? t('보내는 중…', 'Sending…') : ui.retry ? t('다시 보내기', 'Send again') : t('보내기', 'Send')} ${GO}</button>${a ? `<button type="button" class="sd-txt" id="cr-edit-cancel" data-action="careEditCancel">${t('그대로 두기', 'Keep as sent')}</button>` : ''}</div></section>`;
}

function history(v) {
  const h = v.care.history;
  if (!h.length) return '';
  const t = L(v), rows = ['study', 'money', ...(consentCurrent(v.care.consent.mind) ? ['mind'] : [])];
  return `<section class="cr-sec" aria-labelledby="cr-past-h"><h2 class="sd-h" id="cr-past-h">${t('지난 안부', 'Past check-ins')}</h2>
<ul class="cr-past">${h.map((x) => `<li><span class="cr-past-w">${esc(t(`${monthDay(x.week)} 주`, `Week of ${x.week}`))}</span><span>${rows.map((r) => `${esc(pair(v, ROW_LABEL[r]))} ${x[r] ? esc(pair(v, VALUE_LABEL[x[r]])) : '—'}`).join(' · ')}</span></li>`).join('')}</ul></section>`;
}

function stop(v) {
  const t = L(v), c = v.care.consent;
  if (!consentCurrent(c.checkin)) return '';
  return `<section class="cr-sec cr-stop" aria-labelledby="cr-stop-h"><h2 class="sd-h" id="cr-stop-h">${t('그만하기', 'Stop')}</h2>
<p class="sd-fine">${t('그만하면 그 기록을 바로 지워요. 다시 하려면 처음부터 동의해요.', 'Stopping deletes those records right away. To start again, you agree from the beginning.')}</p>
${consentCurrent(c.mind) ? `<button type="button" class="sd-txt" id="cr-stop-mind" data-action="careStop" data-scope="mind">${t('몸과 마음 안부 그만하기', 'Stop body and mind check-ins')}</button>` : `<button type="button" class="sd-txt" id="cr-mind-start" data-action="careMindStart">${t('몸과 마음 안부도 하기', 'Also check in on body and mind')}</button>`}
<button type="button" class="sd-txt sd-clear" id="cr-stop-all" data-action="careStop" data-scope="checkin">${t('주간 안부 그만하기', 'Stop weekly check-ins')}</button></section>`;
}

/** 안부 쪽. view: { lang, phase, classes, classId, care, ui } — phase가 ready이고 care가 있을 때만 내용이 있다. */
export function renderCare(view) {
  const t = L(view);
  if (view.phase !== 'ready' || !view.care) {
    const ui = view.ui || {};
    const msg = view.phase === 'loading' ? t('안부를 불러오는 중이에요', 'Loading your check-in') : view.phase === 'closed' && ui.note ? ui.note : t('지금은 안부를 불러오지 못했어요. 잠시 뒤 다시 들어와 주세요.', 'Your check-in could not be loaded right now. Please come back a little later.');
    const again = view.phase === 'error' ? `<div class="sd-hero-act"><button type="button" class="sd-go" id="cr-reload" data-action="careReload">${t('다시 읽기', 'Try again')}</button></div>` : '';
    return `<section class="sd cr" data-lang="${view.lang === 'en' ? 'en' : 'ko'}" aria-labelledby="cr-title">${head(view)}<div class="sd-hero" data-tone="none"><p class="sd-hero-e" role="status">${esc(msg)}</p>${again}</div>${classPick(view)}${emergency(view)}</section>`;
  }
  const care = view.care, ui = view.ui || {};
  const needConsent = !consentCurrent(care.consent.checkin) || ui.mindStart === true;
  const body = needConsent ? consentForm(view) : `${checkinForm(view)}${history(view)}${stop(view)}`;
  return `<section class="sd cr" data-lang="${view.lang === 'en' ? 'en' : 'ko'}" aria-labelledby="cr-title">${head(view)}
<div class="sd-hero cr-hero" data-tone="none"><span class="sd-obj is-big" data-obj="care" aria-hidden="true">${HEART}</span><p class="sd-hero-k">${t('주간 안부', 'Weekly check-in')}</p><p class="sd-hero-e">${needConsent ? t('한 주에 한 번, 어떤지 골라요', 'Once a week, pick how it is going') : care.answer ? t('이번 주 안부를 보냈어요', 'This week’s check-in is sent') : t('이번 주 안부를 보내 주세요', 'Send this week’s check-in')}</p></div>
${classPick(view)}
${body}
${emergency(view)}</section>`;
}

/** 오늘 화면의 입구 카드. 안부가 열린 반이 있을 때만 그린다(그 밖에는 빈 글). */
export function renderCareEntry(view) {
  if (view.phase !== 'ready' || !view.care) return '';
  const t = L(view), care = view.care;
  const title = !consentCurrent(care.consent.checkin) ? t('주간 안부를 시작해요', 'Start weekly check-ins') : care.answer ? t('이번 주 안부를 보냈어요', 'This week’s check-in is sent') : t('이번 주 안부를 보내 주세요', 'Send this week’s check-in');
  const sub = !consentCurrent(care.consent.checkin) ? t('한 주에 한 번, 수업과 생활비가 어떤지 골라요.', 'Once a week, pick how classes and living costs are going.') : t('담당 선생님이 봐요. 고칠 수도 있어요.', 'Your teacher sees it. You can edit it.');
  return `<section class="sd-entry" aria-label="${t('주간 안부', 'Weekly check-in')}"><button type="button" class="sd-entry-btn" id="cr-entry" data-action="careOpen"><span class="sd-obj" data-obj="care" aria-hidden="true">${HEART}</span><span class="sd-entry-t"><small>${t('주간 안부', 'Weekly check-in')}</small><b>${esc(title)}</b><span>${esc(sub)}</span></span><span class="sd-entry-go" aria-hidden="true">${GO}</span></button></section>`;
}

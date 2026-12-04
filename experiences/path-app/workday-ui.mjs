// PATH 「일터 체험 기록」의 화면 글. 상태를 받아 HTML 글을 내는 순수 함수만 둔다.
// 결: 유호님이 12-04에 고르신 시안 가 「하루의 줄」. 일터 체험 쪽의 줄, 은색 집게, 종이를 앱 안으로 이었다.
// 기록 종이는 한국의 고용주가 읽는 글이라 늘 한국어다. 둘레의 안내와 단추만 앱 언어(한국어 · 영어)를 따른다.
import { recordCells } from '../path-vr/workday/engine/record-lines.mjs';
import { paperHtml } from '../path-vr/workday/engine/record-paper.mjs';
import { keptDay } from '../path-vr/workday/engine/record-words.mjs';
import { KEEP_LIMITS, SHARE_DAYS } from '../path-vr/workday/engine/record-shape.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${p}"/></svg>`;
const CHEVRON = svg('M7.5 4.5 13 10l-5.5 5.5');
const GO = svg('M4 10h11.5M11 5.5 15.5 10 11 14.5');
const PRIVACY_URL = 'https://synk.im/privacy/#synk-id';
const SYNK_ID_URL = 'https://synk.im/id/';
export const CHECK_URL = 'https://synk.im/path/workday/check.html#';

/** 일터 사진. 일터 체험 쪽(/path/workday/)의 사진을 그대로 쓴다. jobs/index.json의 poster와 같아야 한다(시험이 맞춰 본다). */
export const WORKDAY_PHOTOS = Object.freeze({
  'care-home': 'care-home/places/office-senior.jpg', 'hotel-front': 'hotel-front/places/front-senior.jpg', 'duty-free': 'duty-free/places/counter-senior.jpg',
  'trade-office': 'trade-office/places/meeting-two.jpg', 'medical-coordinator': 'medical-coordinator/places/desk-senior.jpg', 'customer-care': 'customer-care/places/entrance-lead.jpg',
});
const photo = (job) => (Object.hasOwn(WORKDAY_PHOTOS, job) ? `<img src="../workday/jobs/${WORKDAY_PHOTOS[job]}" alt="" decoding="async">` : '');
/** 이 일터의 기록에서 이어지는 비자 길(「일자리까지 남은 칸」). 없으면 그 화면만 연다. */
export const WORKDAY_TRACKS = Object.freeze({ 'care-home': 'care-e72' });

const say = (v) => (ko, en) => (v.lang === 'en' ? en : ko);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 'YYYY-MM-DD' → 「12월 1일」 · "Dec 1". */
function day(v, date, year = false) {
  const [y, m, d] = date.split('-').map(Number);
  return v.lang === 'en' ? `${MONTHS[m - 1]} ${d}${year ? `, ${y}` : ''}` : `${year ? `${y}년 ` : ''}${m}월 ${d}일`;
}
const backHref = (job) => `../workday/play.html?job=${encodeURIComponent(job)}`;
const paper = (cells, options, extra = '') => `<article class="paper" id="wd-paper" lang="ko" aria-label="체험 기록" tabindex="-1">${paperHtml(cells, options)}${extra}</article>`;
const error = (v) => (v.ui.error ? `<p class="wd-err" id="wd-error" role="alert" tabindex="-1">${esc(v.ui.error)}</p>` : '');
const heading = (kicker, thin, strong) => `<p class="wd-kicker">${esc(kicker)}</p><h1 class="wd-h1 page-title" id="wd-title" tabindex="-1"><span class="thin">${esc(thin)}</span> <span>${esc(strong)}</span></h1>`;

/* ── 남기기 ── */
function facts(v) {
  const t = say(v), row = (label, text, small = '') => `<div><dt>${esc(label)}</dt><dd>${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}</dd></div>`;
  return `<dl class="wd-facts">${[
    row(t('남기는 것', 'What you keep'), t('기록 한 장', 'This one record'), t('이름, 고른 것, 적은 글 포함', 'With your name, your choices and the words you typed')),
    row(t('남는 곳', 'Where it stays'), t('내 SYNK 계정', 'Your SYNK account')),
    row(t('지워지는 때', 'When it is deleted'), t('내가 지울 때나 계정을 지울 때', 'When you delete it or delete your account')),
    row(t('고용주에게', 'Employers'), t('SYNK가 먼저 보내지 않아요', 'SYNK never sends it to them'), t('확인 주소는 내가 켤 때만 열려요', 'A verification link works only while you keep it on')),
  ].join('')}</dl>`;
}

function agePick(v) {
  const t = say(v), { age, guardian } = v.ui;
  const option = (id, ko, en) => `<label><input type="radio" name="wd-age" id="wd-age-${id}" value="${id}" data-action="wdAge"${age === id ? ' checked' : ''}><span>${esc(t(ko, en))}</span></label>`;
  return `<fieldset class="wd-pick"><legend>${t('나이', 'Age')}</legend><div class="wd-seg">${option('adult', '만 18세 이상', '18 or older')}${option('teen', '만 14~17세', '14 to 17')}${option('under14', '만 14세 미만', 'Under 14')}</div></fieldset>
${age === 'teen' ? `<label class="wd-tick"><input type="checkbox" id="wd-guardian" data-action="wdGuardian"${guardian ? ' checked' : ''}><i aria-hidden="true"></i><span>${t('보호자가 이 기록을 계정에 남기는 데 동의했어요', 'My parent or guardian agreed to keeping this record in my account')}</span></label>` : ''}
${age === 'under14' ? `<p class="wd-note">${t('만 14세 미만은 계정에 남길 수 없어요. 체험 화면으로 돌아가 PDF로 받아 두세요.', 'Under 14, a record cannot be kept in an account. Go back and save it as a PDF instead.')}</p>` : ''}`;
}

/** 남길 수 없을 때의 한 줄과 그때 할 일 */
const STOPS = Object.freeze({
  error: ['계정의 일터 체험 기록을 불러오지 못했어요. 연결을 확인하고 다시 해 주세요.', 'Could not load the workday records in your account. Check your connection and try again.'],
  closed: ['지금은 계정에 남길 수 없어요. 체험 화면으로 돌아가 PDF로 받아 두세요.', 'Records cannot be kept right now. Go back and save it as a PDF.'],
  stale: ['체험 내용이 그사이 새로워져서 이 기록을 남기지 못했어요. 체험 화면으로 돌아가 다시 눌러 주세요.', 'The experience was updated, so this record could not be kept. Go back and press the button again.'],
  update: ['앱이 새로워졌어요. 이 화면을 새로 고친 뒤 다시 해 주세요.', 'The app was updated. Reload this page and try again.'],
});

function keepActs(v) {
  const t = say(v), { age, guardian, sending } = v.ui;
  const back = `<a class="wd-btn quiet" href="${backHref(v.note.job)}">${t('남기지 않고 돌아가기', 'Go back without keeping it')}</a>`;
  const row = (...buttons) => `<div class="wd-acts">${buttons.join('')}${back}</div>`;
  const newTab = `<span class="sr-only"> (${t('새 탭에서 열림', 'opens in new tab')})</span>`;
  const signIn = `${row(`<button type="button" class="wd-btn ink" id="wd-signin" data-action="accountSignIn">${t('로그인하고 남기기', 'Sign in and keep it')}</button>`)}<p class="wd-fine">${t('로그인하면 이 화면으로 돌아와요.', 'You come back to this page after signing in.')}</p>`;
  if (STOPS[v.phase]) return `<p class="wd-err" id="wd-error" role="alert" tabindex="-1">${esc(t(...STOPS[v.phase]))}</p>${row(v.phase === 'error' ? `<button type="button" class="wd-btn ink" id="wd-retry" data-action="wdRetry">${t('다시 확인하기', 'Try again')}</button>` : '')}`;
  if (v.phase === 'full') return `<p class="wd-err" id="wd-error" role="alert" tabindex="-1">${t(`${KEEP_LIMITS.records}장을 모두 남겼어요. 지난 기록을 하나 지우고 다시 남겨 주세요.`, `You have kept all ${KEEP_LIMITS.records} records. Delete an older one, then keep this one.`)}</p>${row(`<button type="button" class="wd-btn ink" id="wd-see" data-action="wdSee">${t('남긴 기록 보기', 'See kept records')}</button>`)}`;
  if (v.phase === 'signin') return signIn;
  // 저장된 로그인을 확인하지 못했다. 다시 확인해도 풀리지 않으니 로그인을 바로 준다.
  if (v.phase === 'relogin') return `<p class="wd-err" id="wd-error" role="alert" tabindex="-1">${t('계정을 확인하지 못했어요. 연결을 확인하고 다시 로그인해 주세요.', 'Could not check your account. Check your connection and sign in again.')}</p>${signIn}`;
  if (v.phase === 'wait') return `<p class="wd-fine" role="status">${t('계정을 확인하고 있어요.', 'Checking your account.')}</p>`;
  const first = v.phase === 'first';
  const why = !first ? '' : !age ? t('나이를 고르면 남길 수 있어요.', 'Choose your age to keep it.') : age === 'teen' && !guardian ? t('보호자 확인을 누르면 남길 수 있어요.', 'Tick the guardian box to keep it.') : '';
  const ready = !sending && (!first || (age === 'adult' || (age === 'teen' && guardian)));
  const label = sending ? t('남기는 중이에요', 'Keeping it') : first ? t('동의하고 남기기', 'Agree and keep it') : t('내 계정에 남기기', 'Keep in my account');
  // 남의 로그인이 남은 기기(학교, 상담실)에서 온 사람이 읽고 누르도록, 어느 계정에 남는지와 계정 바꾸기를 남기기 바로 위아래에 둔다.
  const same = v.same ? `<p class="wd-err" id="wd-same" role="alert">${t('아까 로그아웃한 계정으로 다시 들어왔어요. 이 브라우저의 SYNK ID에 그 계정이 로그인돼 있어서예요. 다른 계정에 남기려면 SYNK ID에서 로그아웃한 뒤 계정 바꾸기를 다시 눌러 주세요.', 'You are back in the account you just signed out of, because SYNK ID in this browser is still signed in to it. To keep it in another account, sign out of SYNK ID, then switch accounts here again.')} <a href="${SYNK_ID_URL}" target="_blank" rel="noopener noreferrer">${t('SYNK ID 열기', 'Open SYNK ID')}${newTab}</a></p>` : '';
  const keep = `<button type="button" class="wd-btn ink" id="wd-keep" data-action="wdKeep" aria-describedby="wd-who${why ? ' wd-why' : ''}"${ready ? '' : ' disabled'}>${label}</button>`;
  const change = `<button type="button" class="wd-btn line" id="wd-switch" data-action="wdSwitch"${sending ? ' disabled' : ''}>${t('로그아웃하고 계정 바꾸기', 'Sign out and switch accounts')}</button>`;
  return `${first ? agePick(v) : ''}<p class="wd-who" id="wd-who">${t('지금 로그인한 계정에 남아요. 내 계정이 아니거나 확실하지 않으면 먼저 계정을 바꿔 주세요.', 'It goes to the account signed in now. If it is not yours, or you are not sure, switch accounts first.')}</p>${same}${error(v)}${row(keep, change)}
${why ? `<p class="wd-fine" id="wd-why">${why}</p>` : ''}
${first ? `<p class="wd-fine">${t('남기지 않아도 체험과 PDF는 그대로 쓸 수 있어요.', 'The experience and the PDF work the same without it.')} <a href="${PRIVACY_URL}" target="_blank" rel="noopener noreferrer">${t('개인정보처리방침', 'Privacy policy')}${newTab}</a></p>` : ''}`;
}

/** 같은 번호로 남긴 기록이 있고 내용이 다를 때의 물음(시안 가 2b). 다시 그려도 열려 있도록 open을 함께 적는다. */
function twinDialog(v) {
  if (!v.ui.twin) return '';
  const t = say(v);
  return `<dialog class="wd wd-dialog" id="wd-twin" open aria-labelledby="wd-twin-h"><h2 id="wd-twin-h">${t('이미 남긴 기록이에요. 새 기록으로 남길까요?', 'You already kept this record. Keep a new one?')}</h2>
<p>${t('같은 기록 번호로 남긴 기록이 있는데 내용이 달라요. 새로 남기면 새 번호가 붙고, 먼저 남긴 기록도 그대로 있어요.', 'A record with the same number is kept, but the words differ. A new one gets a new number, and the first one stays.')}</p>
<p class="wd-serial">${esc(v.note.record.serial)}</p>
<div class="wd-dialog-acts"><button type="button" class="wd-btn ink" id="wd-twin-new" data-action="wdKeepNew">${t('새 기록으로 남기기', 'Keep as a new record')}</button><button type="button" class="wd-btn quiet" id="wd-twin-see" data-action="wdSee">${t('남긴 기록 보기', 'See the kept record')}</button><button type="button" class="wd-btn quiet" id="wd-twin-close" data-action="wdTwinClose">${t('닫기', 'Close')}</button></div></dialog>`;
}

/**
 * 남기기 쪽. phase: expired(60분이 지남) · gone(이 탭에 없음) · dropped(로그인이 끝나 지움) · wait · signin · relogin(저장된 로그인을 확인하지 못함) · first(처음 동의)
 * · again(이미 남긴 적 있음) · error(계정의 기록을 못 읽음) · closed · stale · update · full
 */
export function renderKeep(v) {
  const t = say(v);
  const press = t('「내 계정에 남기기」를 다시 눌러 주세요.', 'press 「내 계정에 남기기」 (Keep in my account) again.');
  if (v.phase === 'expired') return `<div class="wd wd-alone">${heading(t('일터 체험', 'Workday experience'), t('시간이 지나', 'This record'), t('기록을 가져오지 못했어요', 'timed out'))}
<p class="wd-lead">${t('일터 체험으로 돌아가 ', 'Go back to the workday experience and ')}${press}</p>
<div class="wd-acts"><a class="wd-btn ink" href="${backHref(v.note.job)}">${t('일터 체험으로 돌아가기', 'Back to the workday')}</a></div></div>`;
  // 뒤로 가기로 되살아난 쪽: 쪽지는 남겼거나 일터 체험 쪽으로 돌아갔다.
  if (v.phase === 'gone') return `<div class="wd wd-alone">${heading(t('일터 체험', 'Workday experience'), t('남기던 기록이', 'The record is'), t('이 탭에 없어요', 'no longer in this tab'))}
<p class="wd-lead">${t('이미 남긴 기록은 「나」에서 볼 수 있어요. 남기지 않았다면 일터 체험으로 돌아가 ', 'Records you kept are under “Me”. If you did not keep it, go back to the workday experience and ')}${press}</p>
<div class="wd-acts"><a class="wd-btn ink" href="${backHref(v.note.job)}">${t('일터 체험으로 돌아가기', 'Back to the workday')}</a></div></div>`;
  // 남기기 쪽을 보던 중에 로그아웃하거나 로그인이 끊겨, 이름이 든 기록을 이 기기에서 지웠다.
  if (v.phase === 'dropped') return `<div class="wd wd-alone">${heading(t('일터 체험', 'Workday experience'), t('남기던 기록을', 'The record you were keeping'), t('지웠어요', 'is removed'))}
<p class="wd-lead">${t('로그인이 끝나 이름이 든 기록을 이 기기에서 지웠어요. 일터 체험으로 돌아가 ', 'Your sign-in ended, so the record with your name was removed from this device. Go back to the workday experience and ')}${press}</p>
<div class="wd-acts"><a class="wd-btn ink" href="${backHref(v.note.job)}">${t('일터 체험으로 돌아가기', 'Back to the workday')}</a></div></div>`;
  const again = v.phase === 'again' || v.phase === 'full', asks = ['signin', 'relogin', 'wait', 'first'].includes(v.phase);
  const cells = recordCells(v.note.record), mini = { ...cells, facts: cells.facts.slice(0, 2), sections: cells.sections.slice(0, 1), notice: [] };
  const kicker = v.phase === 'signin' || v.phase === 'relogin' ? t('먼저 로그인해요', 'Sign in first') : v.phase === 'first' ? t('처음 한 번만 물어요', 'We ask only once') : t('내 계정', 'My account');
  return `<div class="wd wd-keep"><div class="wd-ask">${again ? heading(kicker, t('일터 체험 기록', 'Keep this'), t('남기기', 'workday record')) : heading(kicker, t('일터 체험 기록을', 'Keep this workday record'), t('내 계정에 남길까요?', 'in your account?'))}
${again && v.count ? `<p class="wd-lead">${t(`지금까지 ${v.count}장을 남겼어요.`, `${v.count} kept so far.`)}</p>` : ''}${asks ? facts(v) : ''}${keepActs(v)}</div>
<aside class="wd-side" aria-label="${t('남길 기록', 'The record')}"><h2>${t('남길 기록', 'The record')}</h2><div class="wd-hang">${paper(mini, {}, `<p class="wd-mini">${t('지금은 이 기기에만 있어요.', 'It is only on this device now.')}</p>`)}</div></aside></div>${twinDialog(v)}`;
}

/* ── 남긴 기록 ── */
function card(v, entry) {
  const t = say(v), on = entry.share, until = on && day(v, keptDay(on.until));
  return `<li><button type="button" class="wd-card" id="wd-card-${entry.id}" data-action="wdPick" data-id="${entry.id}" aria-pressed="${entry.id === v.pick.id}"><span class="wd-photo">${photo(entry.record.job.id)}<span class="wd-flag${on ? ' on' : ''}">${on ? t(`${until}까지 열림`, `Open until ${until}`) : t('확인 주소 꺼짐', 'Link off')}</span></span><span class="wd-name"><b lang="ko">${esc(entry.record.job.title)}</b><span>${t(`${day(v, entry.record.issuedAt)} 체험, ${day(v, keptDay(entry.keptAt))} 남김`, `Tried ${day(v, entry.record.issuedAt)}, kept ${day(v, keptDay(entry.keptAt))}`)}</span></span></button></li>`;
}

function sharePanel(v) {
  const t = say(v), { share } = v.pick, busy = v.ui.sending ? ' disabled' : '';
  if (share) {
    const address = `${CHECK_URL.replace('https://', '')}`;
    return `<section class="wd-share" aria-labelledby="wd-share-h"><h2 id="wd-share-h" tabindex="-1">${t('확인 주소', 'Verification link')}</h2><p class="wd-state">${t(`${day(v, keptDay(share.until))}까지 열림`, `Open until ${day(v, keptDay(share.until))}`)}</p>
<p>${t('이 주소를 지원서에 붙이면 고용주가 기록이 바뀌지 않았는지 확인할 수 있어요.', 'Put this link in your application so an employer can check that the record has not changed.')}</p>
<p class="wd-url" id="wd-url">${esc(address)}<wbr>${esc(share.code)}</p>
<div class="wd-share-acts"><button type="button" class="wd-btn ink" id="wd-copy" data-action="wdCopy">${t('주소 복사', 'Copy link')}</button><button type="button" class="wd-btn line" id="wd-off" data-action="wdShareOff"${busy}>${t('끄기', 'Turn off')}</button></div>
<p class="wd-fine">${t('끄고 다시 켜면 새 주소가 만들어져요.', 'Turning it off and on again makes a new link.')}</p></section>`;
  }
  if (!v.open) return '';
  if (!v.ui.setup) return `<section class="wd-share" aria-labelledby="wd-share-h"><h2 id="wd-share-h" tabindex="-1">${t('확인 주소', 'Verification link')}</h2>
<p>${t('고용주가 이 기록이 바뀌지 않았는지 직접 확인하는 주소예요. 내가 켠 기간에만 열려요.', 'A link an employer can open to check that this record has not changed. It works only for the days you choose.')}</p>
<button type="button" class="wd-btn ink" id="wd-setup" data-action="wdSetup">${t('확인 주소 켜기', 'Turn on the link')}</button></section>`;
  const until = keptDay(new Date(v.now + v.ui.days * 86400000).toISOString());
  return `<section class="wd-share" aria-labelledby="wd-share-h"><h2 id="wd-share-h" tabindex="-1">${t('확인 주소 켜기', 'Turn on a verification link')}</h2>
<p>${t('고용주는 이 주소에서 기록 종이를 그대로 봐요. 내가 적은 글에는 「본인이 적음」 표시가 붙어요.', 'An employer sees this record as it is. Words you typed are marked as your own.')}</p>
<dl class="wd-sees"><div><dt>${t('보이는 것', 'They see')}</dt><dd>${t('이름, 일터, 마친 장면, 한국어로 한 일, 고른 것과 까닭, 힘들 것 같은 점, 일자리 준비에 적은 값', 'Your name, the workplace, finished scenes, what you did in Korean, your choices and reasons, what seemed hard, and the job steps you typed')}</dd></div><div><dt>${t('안 보이는 것', 'They do not')}</dt><dd>${t('연락처, 계정 이메일', 'Your contact details and account email')}</dd></div></dl>
<fieldset class="wd-pick"><legend>${t('열어 둘 기간', 'Keep it open for')}</legend><div class="wd-seg">${SHARE_DAYS.map((n) => `<label><input type="radio" name="wd-days" id="wd-days-${n}" value="${n}" data-action="wdDays"${v.ui.days === n ? ' checked' : ''}><span>${t(`${n}일`, `${n} days`)}</span></label>`).join('')}</div></fieldset>
<p class="wd-until">${t(`${day(v, until, true)}까지 열려요`, `Open until ${day(v, until, true)}`)}</p>
<label class="wd-tick"><input type="checkbox" id="wd-adult" data-action="wdAdult"${v.ui.adult ? ' checked' : ''}><i aria-hidden="true"></i><span>${t('만 18세 이상이에요', 'I am 18 or older')}</span></label>
<button type="button" class="wd-btn ink" id="wd-on" data-action="wdShareOn"${v.ui.adult && !v.ui.sending ? '' : ' disabled'}>${v.ui.sending ? t('만드는 중이에요', 'Making it') : t('주소 만들기', 'Make the link')}</button>
<button type="button" class="wd-btn quiet" id="wd-close" data-action="wdSetupClose">${t('닫기', 'Close')}</button></section>`;
}

/** 남긴 기록 쪽. phase: wait · error · ready. pick: 지금 펼친 기록 */
export function renderRecords(v) {
  const t = say(v), n = v.records.length;
  const top = heading(t('내 계정', 'My account'), t('계정에 남긴', 'Workday records'), t('일터 체험 기록', 'in your account'));
  const note = `${v.ui.note ? `<p class="wd-done" role="status">${esc(v.ui.note)}</p>` : ''}${v.held ? `<button type="button" class="wd-btn line wd-back" id="wd-resume" data-action="wdResume">${t('남기던 기록 이어서 남기기', 'Go back to the record you were keeping')}</button>` : ''}`;
  if (v.phase !== 'ready') return `<div class="wd wd-alone">${top}${v.phase === 'error' ? `<p class="wd-err" id="wd-error" role="alert" tabindex="-1">${t('기록을 불러오지 못했어요. 연결을 확인하고 다시 해 주세요.', 'Could not load your records. Check your connection and try again.')}</p><div class="wd-acts"><button type="button" class="wd-btn ink" id="wd-retry" data-action="wdRetry">${t('다시 불러오기', 'Load again')}</button></div>` : `<p class="wd-lead" role="status">${t('기록을 불러오고 있어요.', 'Loading your records.')}</p>`}</div>`;
  if (!n) return `<div class="wd wd-alone">${top}${note}<p class="wd-lead">${t('남긴 기록이 없어요. 일터 체험을 마치고 「내 계정에 남기기」를 누르면 여기에 걸려요.', 'Nothing kept yet. Finish a workday and press 「내 계정에 남기기」 (Keep in my account), and it hangs here.')}</p><div class="wd-acts"><a class="wd-btn ink" href="../workday/">${t('일터 체험 보기', 'See workdays')}</a></div></div>`;
  const entry = v.pick, record = entry.record, setup = v.open && v.ui.setup && !entry.share;
  const next = Object.hasOwn(WORKDAY_TRACKS, record.job.id);
  return `<div class="wd">${top}${note}<p class="wd-lead">${t(`${n}장을 남겼어요. ${KEEP_LIMITS.records}장까지 남길 수 있어요.`, `${n} kept. You can keep up to ${KEEP_LIMITS.records}.`)}</p>
<ul class="wd-shelf" aria-label="${t('남긴 기록', 'Kept records')}">${v.records.map((item) => card(v, item)).join('')}</ul>
<div class="wd-body"><div class="wd-hang"><h2 class="${setup ? 'wd-label' : 'sr-only'}">${setup ? t('고용주가 이 주소에서 보는 것', 'What an employer sees') : t('고른 기록', 'The record you picked')}</h2>${paper(recordCells(record, { keptAt: entry.keptAt }), { marked: true })}</div>
<div class="wd-panel">${error(v)}${sharePanel(v)}${setup ? '' : `<div class="wd-links"><button type="button" class="wd-btn" id="wd-pdf" data-action="wdPdf"${v.ui.sending ? ' disabled' : ''}>${t('PDF로 받기', 'Save as PDF')}</button><button type="button" class="wd-btn quiet" id="wd-remove" data-action="wdRemove"${v.ui.sending ? ' disabled' : ''}>${t('이 기록 지우기', 'Delete this record')}</button></div>
<button type="button" class="wd-next" id="wd-ladder" data-action="wdLadder"><span><b>${t('일자리까지 남은 칸 보기', 'See what is left to work in Korea')}</b><small>${next ? t('요양보호사(E-7-2)가 되기까지 남은 준비를 이어서 봐요.', 'Continue with what is left to become a care worker (E-7-2).') : t('내 비자와 한국어로 갈 수 있는 길과 남은 준비를 이어서 봐요.', 'Continue with the paths open to you and what is left.')}</small></span>${CHEVRON}</button>`}</div></div></div>`;
}

/* ── 오늘 화면과 「나」의 자리 ── */
/** 오늘 화면의 카드. 남기다 만 기록, 남긴 기록 차례로 보이고, 둘 다 없으면 일터 체험으로 가는 길이다. */
export function renderWorkdayEntry(v) {
  const t = say(v), shown = v.records.filter((entry) => entry.share).length, last = v.records.at(-1);
  const card = (tag, attributes, job, title, small) => `<section class="wd wd-entry" aria-label="${t('일터 체험', 'Workday experience')}"><${tag} class="wd-entry-btn" id="wd-entry" ${attributes}><span class="wd-entry-photo" aria-hidden="true">${photo(job)}</span><span class="wd-entry-text"><b>${esc(title)}</b><small>${esc(small)}</small></span><span class="sx-go" aria-hidden="true">${GO}</span></${tag}></section>`;
  if (v.held) return card('button', 'type="button" data-action="wdResume"', v.note.job, t('남기던 일터 체험 기록이 있어요', 'A workday record is waiting'), t('이어서 내 계정에 남겨요.', 'Keep it in your account.'));
  // 다른 쪽에 가 있는 사이 로그아웃하거나 로그인이 끊겨 남기던 기록을 이 기기에서 지웠다. 이름은 보이지 않고, 다시 넘길 일터로 간다.
  if (v.dropped) return card('a', `href="${backHref(v.dropped)}"`, v.dropped, t('남기던 일터 체험 기록을 지웠어요', 'The workday record you were keeping is gone'), t('로그인이 끝나 이 기기에서 지웠어요. 일터 체험에서 다시 넘길 수 있어요.', 'Your sign-in ended, so it was removed from this device. You can send it again from the workday.'));
  if (last) return card('button', 'type="button" data-action="wdOpen"', last.record.job.id, t(`일터 체험 기록 ${v.records.length}장`, `Workday records: ${v.records.length}`), shown ? t(`고용주 확인 주소 ${shown}개가 열려 있어요.`, `Verification links open: ${shown}.`) : t('다시 보고 PDF로 받거나, 고용주에게 확인 주소를 보여 줘요.', 'See it again, save a PDF or show an employer.'));
  return card('a', 'href="../workday/"', 'care-home', t('한국 일터의 하루 겪어 보기', 'Try a workday in Korea'), t('선배와 하루를 걸어 보고 나와 맞는 일인지 먼저 알아봐요.', 'Walk through a day with a senior colleague and see if the job suits you.'));
}
/** 「나」의 설정 칸. 남긴 기록이 있을 때만 있다. */
export function renderWorkdaySettings(v) {
  if (!v.records.length) return '';
  const t = say(v);
  return `<section class="settings-group"><h2>${t('일터 체험 기록', 'Workday records')}</h2><p>${t(`계정에 ${v.records.length}장을 남겼어요.`, `${v.records.length} kept in your account.`)}</p><div class="actions wd-set"><button type="button" class="btn-line" id="wd-all-open" data-action="wdOpen">${t('기록 보기', 'See records')}</button><button type="button" class="btn-line danger" id="wd-all-clear" data-action="wdClear"${v.ui.sending ? ' disabled' : ''}>${t('계정의 일터 체험 기록 모두 지우기', 'Delete all workday records')}</button></div>${error(v)}</section>`;
}

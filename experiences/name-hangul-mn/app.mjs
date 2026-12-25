import { convert } from './engine.mjs';
import { createPractice, makeCard } from './ink.mjs';
import {
  GIFT_FORM_URL,
  localTodayISO,
  formatBudgetPreview,
  validateGiftQuote,
  buildGiftQuoteParams,
} from './gift-form.mjs';

function markSave() {}
function markReserve() {}
function markGift() {}
function markGiftSent() {}

const TEXT_CHOOSE_ACTION = 'Энэ бичиглэлийг сонгоё';
const TEXT_REJECT_DEFAULT = 'Энэ нэрийг энд хөрвүүлэх боломжгүй байна.';
const TEXT_REJECT_FULL_NAME = 'Зөвхөн өөрийн нэрээ нэг үгээр бичнэ үү.';
const TEXT_SAVE_ERROR = 'Карт үүсгэж чадсангүй. Дахин оролдоно уу.';
const TEXT_CARD_ALT = 'Хангыл үсгээр бичсэн нэрийн карт';
const DOWNLOAD_FILENAME = 'hangul-name-card.png';
const TEXT_GIFT_SUBMIT = 'Үнийн саналын хүсэлт илгээх';
const TEXT_GIFT_SENDING = 'Илгээж байна…';
const TEXT_GIFT_SEND_ERROR =
  'Илгээж чадсангүй. Интернэт холболтоо шалгаад дахин дарна уу. Болохгүй бол hello@synk.im хаяг руу имэйл бичнэ үү.';

const nameInput = document.getElementById('name');
const errorEl = document.getElementById('error');
const choicesEl = document.getElementById('choices');
const practiceEl = document.getElementById('practice');
const chosenEl = document.getElementById('chosen');
const demoEl = document.getElementById('demo');
const traceEl = document.getElementById('trace');
const replayBtn = document.getElementById('replay');
const clearBtn = document.getElementById('clear');
const finishEl = document.getElementById('finish');
const saveBtn = document.getElementById('save');
const resultEl = document.getElementById('result');
const cardImg = document.getElementById('card');
const reserveLink = document.getElementById('reserve');
const giftQuoteLink = document.getElementById('gift-quote');
const giftPanel = document.getElementById('gift-panel');
const giftForm = document.getElementById('gift-form');
const giftEmailInput = document.getElementById('gift-email');
const giftEmailErrorEl = document.getElementById('gift-email-error');
const giftBudgetInput = document.getElementById('gift-budget');
const giftCurrencySelect = document.getElementById('gift-currency');
const giftBudgetPreviewEl = document.getElementById('gift-budget-preview');
const giftBudgetErrorEl = document.getElementById('gift-budget-error');
const giftDateInput = document.getElementById('gift-date');
const giftDateErrorEl = document.getElementById('gift-date-error');
const giftConsentInput = document.getElementById('gift-consent');
const giftConsentErrorEl = document.getElementById('gift-consent-error');
const giftSubmitErrorEl = document.getElementById('gift-submit-error');
const giftSubmitBtn = document.getElementById('gift-submit');
const giftSentEl = document.getElementById('gift-sent');
const giftSentEmailEl = document.getElementById('gift-sent-email');
const giftEditAgainBtn = document.getElementById('gift-edit-again');

let pen = null;
let selectedWord = '';
let saveVersion = 0;
let isSaving = false;
let giftSent = false;
let isGiftSubmitting = false;
let lastSubmittedEmail = '';

function scrollToSection(target) {
  if (!target || typeof target.scrollIntoView !== 'function') {
    return;
  }
  target.scrollIntoView({
    behavior: 'instant',
    block: 'start',
  });
}

function setError(message) {
  const text = message ? String(message) : '';
  let saveErrorEl = document.getElementById('save-error');

  if (!text) {
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
    if (saveErrorEl) {
      saveErrorEl.textContent = '';
      saveErrorEl.hidden = true;
    }
    return;
  }

  if (text === TEXT_SAVE_ERROR) {
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
    if (!saveErrorEl) {
      const finishHead =
        (saveBtn && typeof saveBtn.closest === 'function' && saveBtn.closest('.finish-head')) ||
        document.querySelector('.finish-head');
      if (!finishHead || !finishHead.parentNode) {
        if (errorEl) {
          errorEl.textContent = text;
          errorEl.hidden = false;
        }
        return;
      }
      saveErrorEl = document.createElement('p');
      saveErrorEl.id = 'save-error';
      saveErrorEl.className = 'error-msg';
      saveErrorEl.setAttribute('role', 'alert');
      finishHead.parentNode.insertBefore(saveErrorEl, finishHead.nextSibling);
    }
    saveErrorEl.textContent = text;
    saveErrorEl.hidden = false;

    const viewportHeight =
      (window.visualViewport && window.visualViewport.height) ||
      window.innerHeight ||
      document.documentElement.clientHeight ||
      0;
    const viewportWidth =
      (window.visualViewport && window.visualViewport.width) ||
      window.innerWidth ||
      document.documentElement.clientWidth ||
      0;
    const offsetTop = (window.visualViewport && window.visualViewport.offsetTop) || 0;
    const offsetLeft = (window.visualViewport && window.visualViewport.offsetLeft) || 0;
    const rect = saveErrorEl.getBoundingClientRect();
    const isOutOfView =
      viewportHeight > 0 &&
      (rect.top < offsetTop ||
        rect.bottom > offsetTop + viewportHeight ||
        (viewportWidth > 0 && (rect.left < offsetLeft || rect.right > offsetLeft + viewportWidth)));

    if (isOutOfView && typeof saveErrorEl.scrollIntoView === 'function') {
      try {
        saveErrorEl.scrollIntoView({ behavior: 'instant', block: 'nearest' });
      } catch (_) {
        saveErrorEl.scrollIntoView(false);
      }
    }
    return;
  }

  if (saveErrorEl) {
    saveErrorEl.textContent = '';
    saveErrorEl.hidden = true;
  }
  if (errorEl) {
    errorEl.textContent = text;
    errorEl.hidden = false;
  }
}

function renderSyllables(container, word) {
  container.replaceChildren();
  const chars = Array.from(word);
  if (chars.length <= 8) {
    container.appendChild(document.createTextNode(word));
    return;
  }
  const half = Math.ceil(chars.length / 2);
  container.appendChild(document.createTextNode(chars.slice(0, half).join('')));
  container.appendChild(document.createElement('br'));
  container.appendChild(document.createTextNode(chars.slice(half).join('')));
}

function invalidatePendingSave() {
  saveVersion += 1;
  isSaving = false;
  if (saveBtn) {
    saveBtn.disabled = false;
  }
}

function hideResult() {
  if (resultEl) {
    resultEl.hidden = true;
  }
  if (cardImg) {
    cardImg.removeAttribute('src');
  }
}

function destroyPractice() {
  if (pen) {
    const activePen = pen;
    pen = null;
    activePen.destroy();
  }
}

function clearChoiceStates() {
  if (!choicesEl) {
    return;
  }
  const buttons = choicesEl.querySelectorAll('button.choice');
  for (const button of buttons) {
    button.classList.remove('selected');
    button.setAttribute('aria-pressed', 'false');
  }
}

function resetPracticeAndResult() {
  invalidatePendingSave();
  destroyPractice();
  selectedWord = '';
  hideResult();
  if (chosenEl) {
    chosenEl.replaceChildren();
  }
  if (practiceEl) {
    practiceEl.hidden = true;
  }
  if (finishEl) {
    finishEl.hidden = true;
  }
}

function triggerDownload(pngUrl) {
  if (!document.body) {
    return;
  }
  const anchor = document.createElement('a');
  anchor.href = pngUrl;
  anchor.download = DOWNLOAD_FILENAME;
  anchor.rel = 'noopener';
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function showCard(png) {
  markSave();
  if (cardImg) {
    if (!cardImg.getAttribute('alt')) {
      cardImg.alt = TEXT_CARD_ALT;
    }
    cardImg.src = png;
  }
  if (resultEl) {
    resultEl.hidden = false;
  }
  triggerDownload(png);
  scrollToSection(resultEl);
}

function labelForGiftControl(control) {
  if (!control) {
    return null;
  }
  if (control === giftCurrencySelect && giftBudgetInput) {
    return document.querySelector('label[for="gift-budget"]');
  }
  if (control.id) {
    return document.querySelector(`label[for="${control.id}"]`);
  }
  return null;
}

function ensureGiftControlVisible(control) {
  if (!control || typeof control.getBoundingClientRect !== 'function') {
    return;
  }
  if (typeof control.scrollIntoView === 'function') {
    try {
      control.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    } catch (_) {
      control.scrollIntoView(false);
    }
  }
  const label = labelForGiftControl(control);
  const controlRect = control.getBoundingClientRect();
  const labelRect = label ? label.getBoundingClientRect() : controlRect;
  const top = Math.min(controlRect.top, labelRect.top);
  const bottom = Math.max(controlRect.bottom, labelRect.bottom);
  const viewportHeight =
    (window.visualViewport && window.visualViewport.height) ||
    window.innerHeight ||
    document.documentElement.clientHeight ||
    0;
  const offsetTop = (window.visualViewport && window.visualViewport.offsetTop) || 0;
  if (viewportHeight <= 0) {
    return;
  }
  const minTop = offsetTop + 8;
  const maxBottom = offsetTop + viewportHeight - 8;
  if (top < minTop) {
    window.scrollBy(0, top - minTop);
  } else if (bottom > maxBottom) {
    const maxShift = Math.max(0, top - minTop);
    const shift = Math.min(bottom - maxBottom, maxShift);
    if (shift > 0) {
      window.scrollBy(0, shift);
    }
  }
}

function focusGiftTarget(target) {
  if (!target || typeof target.focus !== 'function') {
    return;
  }
  try {
    target.focus({ preventScroll: true });
  } catch (_) {
    target.focus();
  }
  ensureGiftControlVisible(target);
}

function setGiftFieldError(el, message, invalidControl = null) {
  const text = message ? String(message) : '';
  if (el) {
    el.textContent = text;
    el.hidden = !text;
  }
  if (invalidControl) {
    if (text) {
      invalidControl.setAttribute('aria-invalid', 'true');
    } else {
      invalidControl.removeAttribute('aria-invalid');
    }
  }
}

function updateGiftBudgetPreview() {
  if (!giftBudgetPreviewEl) {
    return;
  }
  const budget = giftBudgetInput ? giftBudgetInput.value : '';
  const currency = giftCurrencySelect ? giftCurrencySelect.value : 'MNT';
  giftBudgetPreviewEl.textContent = formatBudgetPreview(budget, currency);
}

function setGiftFormDisabled(disabled) {
  const controls = [
    giftEmailInput,
    giftBudgetInput,
    giftCurrencySelect,
    giftDateInput,
    giftConsentInput,
    giftSubmitBtn,
  ];
  for (const control of controls) {
    if (control) {
      control.disabled = disabled;
    }
  }
  if (giftSubmitBtn) {
    giftSubmitBtn.textContent = disabled ? TEXT_GIFT_SENDING : TEXT_GIFT_SUBMIT;
  }
}

function showGiftSent() {
  markGiftSent();
  giftSent = true;
  if (giftForm) {
    giftForm.hidden = true;
  }
  if (giftSentEmailEl) {
    giftSentEmailEl.textContent = lastSubmittedEmail;
  }
  if (giftSentEl) {
    giftSentEl.hidden = false;
    if (resultEl && !resultEl.hidden) {
      focusGiftTarget(giftSentEl);
    }
  }
}

function openGift(event) {
  markGift();
  if (event) {
    event.preventDefault();
  }
  if (!giftPanel) {
    return;
  }
  if (giftDateInput) {
    giftDateInput.min = localTodayISO();
  }
  if (giftPanel.hidden) {
    giftPanel.hidden = false;
    if (giftQuoteLink) {
      giftQuoteLink.setAttribute('aria-expanded', 'true');
    }
  }
  if (giftSent) {
    focusGiftTarget(giftSentEl);
  } else {
    focusGiftTarget(giftEmailInput);
  }
}

async function handleGiftSubmit(event) {
  if (event) {
    event.preventDefault();
  }
  if (isGiftSubmitting || giftSent) {
    return;
  }

  setGiftFieldError(giftSubmitErrorEl, '');
  const todayISO = localTodayISO();
  if (giftDateInput) {
    giftDateInput.min = todayISO;
  }

  const check = validateGiftQuote(
    {
      email: giftEmailInput ? giftEmailInput.value : '',
      budget: giftBudgetInput ? giftBudgetInput.value : '',
      currency: giftCurrencySelect ? giftCurrencySelect.value : 'MNT',
      date: giftDateInput ? giftDateInput.value : '',
      consent: Boolean(giftConsentInput && giftConsentInput.checked),
    },
    todayISO,
  );

  setGiftFieldError(giftEmailErrorEl, check.errors.email, giftEmailInput);
  setGiftFieldError(giftBudgetErrorEl, check.errors.budget, giftBudgetInput);
  setGiftFieldError(giftDateErrorEl, check.errors.date, giftDateInput);
  setGiftFieldError(giftConsentErrorEl, check.errors.consent, giftConsentInput);

  if (!check.ok) {
    if (check.errors.email) {
      focusGiftTarget(giftEmailInput);
    } else if (check.errors.budget) {
      focusGiftTarget(giftBudgetInput);
    } else if (check.errors.date) {
      focusGiftTarget(giftDateInput);
    } else if (check.errors.consent) {
      focusGiftTarget(giftConsentInput);
    }
    return;
  }

  const params = buildGiftQuoteParams(check.normalized);
  const submittedEmail = check.normalized.email;

  isGiftSubmitting = true;
  setGiftFormDisabled(true);

  try {
    await fetch(GIFT_FORM_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: params.toString(),
    });
    isGiftSubmitting = false;
    setGiftFormDisabled(false);
    lastSubmittedEmail = submittedEmail;
    showGiftSent();
  } catch {
    isGiftSubmitting = false;
    setGiftFormDisabled(false);
    setGiftFieldError(giftSubmitErrorEl, TEXT_GIFT_SEND_ERROR);
  }
}

function handleGiftEditAgain() {
  if (isGiftSubmitting) {
    return;
  }
  giftSent = false;
  if (giftSentEl) {
    giftSentEl.hidden = true;
  }
  if (giftForm) {
    giftForm.hidden = false;
  }
  setGiftFieldError(giftSubmitErrorEl, '');
  updateGiftBudgetPreview();
  focusGiftTarget(giftEmailInput);
}

function openReserve() {
  markReserve();
}

function selectCandidate(word, activeButton) {
  const normalizedCandidate = typeof word === 'string' ? word.trim() : '';
  if (selectedWord && (word === selectedWord || normalizedCandidate === selectedWord) && pen) {
    scrollToSection(practiceEl);
    return;
  }
  invalidatePendingSave();
  destroyPractice();
  hideResult();
  clearChoiceStates();
  setError('');

  selectedWord = word;
  activeButton.classList.add('selected');
  activeButton.setAttribute('aria-pressed', 'true');

  if (chosenEl) {
    renderSyllables(chosenEl, word);
  }
  if (practiceEl) {
    practiceEl.hidden = false;
  }
  if (finishEl) {
    finishEl.hidden = false;
  }

  pen = createPractice({
    word,
    demo: demoEl,
    trace: traceEl,
  });

  scrollToSection(practiceEl);
}

function buildChoiceButton(word) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'choice';
  button.setAttribute('aria-pressed', 'false');

  const koSpan = document.createElement('span');
  koSpan.className = 'ko';
  renderSyllables(koSpan, word);

  const actionSpan = document.createElement('span');
  actionSpan.className = 'action';
  actionSpan.textContent = TEXT_CHOOSE_ACTION;

  button.append(koSpan, actionSpan);
  button.addEventListener('click', () => {
    selectCandidate(word, button);
  });
  return button;
}

function extractCandidates(verdict) {
  const list =
    Array.isArray(verdict?.후보) && verdict.후보.length > 0
      ? verdict.후보
      : typeof verdict?.한글 === 'string' && verdict.한글.length > 0
        ? [verdict.한글]
        : [];
  return list.filter((item) => typeof item === 'string' && item.length > 0).slice(0, 2);
}

function handleNameInput() {
  resetPracticeAndResult();
  if (choicesEl) {
    choicesEl.replaceChildren();
  }

  const raw = nameInput ? nameInput.value : '';
  const verdict = convert(raw);

  if (!verdict || verdict.허용 !== true || raw.trim().length === 0) {
    const reason = typeof verdict?.사유 === 'string' ? verdict.사유 : '';
    const message = reason.includes('전체 이름')
      ? TEXT_REJECT_FULL_NAME
      : TEXT_REJECT_DEFAULT;
    setError(message);
    return;
  }

  const candidates = extractCandidates(verdict);
  if (candidates.length === 0) {
    setError(TEXT_REJECT_DEFAULT);
    return;
  }

  setError('');
  if (choicesEl) {
    for (const candidate of candidates) {
      choicesEl.appendChild(buildChoiceButton(candidate));
    }
  }
}

function handleInkActivity() {
  if (!pen) {
    return;
  }
  invalidatePendingSave();
  hideResult();
  setError('');
}

async function handleSaveClick() {
  if (!pen || !selectedWord || isSaving) {
    return;
  }

  const requestId = ++saveVersion;
  const word = selectedWord;
  const original = nameInput ? nameInput.value.trim() : '';

  isSaving = true;
  if (saveBtn) {
    saveBtn.disabled = true;
  }
  setError('');
  hideResult();

  try {
    const png = await makeCard({
      word,
      original,
      ink: pen.ink(),
    });

    if (requestId !== saveVersion) {
      return;
    }

    isSaving = false;
    if (saveBtn) {
      saveBtn.disabled = false;
    }

    if (typeof png !== 'string' || !png.startsWith('data:image/png')) {
      setError(TEXT_SAVE_ERROR);
      return;
    }

    showCard(png);
  } catch {
    if (requestId !== saveVersion) {
      return;
    }
    isSaving = false;
    if (saveBtn) {
      saveBtn.disabled = false;
    }
    hideResult();
    setError(TEXT_SAVE_ERROR);
  }
}

resetPracticeAndResult();
if (choicesEl) {
  choicesEl.replaceChildren();
}
setError('');

if (nameInput) {
  nameInput.addEventListener('input', handleNameInput);
  if (nameInput.value.length > 0) {
    handleNameInput();
  }
}

if (traceEl) {
  traceEl.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') {
      if (event.button !== 0) return;
    } else if (event.pointerType === 'touch') {
      if (event.isPrimary === false) return;
    } else if (
      (typeof event.button === 'number' && event.button !== 0) ||
      (event.pointerType === 'pen' && event.isPrimary === false)
    ) {
      return;
    }
    handleInkActivity();
  });
}

if (replayBtn) {
  replayBtn.addEventListener('click', () => {
    if (pen) {
      pen.replay();
    }
  });
}

if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    if (!pen) {
      return;
    }
    handleInkActivity();
    pen.clear();
  });
}

if (saveBtn) {
  saveBtn.addEventListener('click', () => {
    void handleSaveClick();
  });
}

if (giftQuoteLink) {
  giftQuoteLink.addEventListener('click', openGift);
}

if (giftForm) {
  giftForm.addEventListener('submit', (event) => {
    void handleGiftSubmit(event);
  });
}

if (giftEditAgainBtn) {
  giftEditAgainBtn.addEventListener('click', handleGiftEditAgain);
}

if (giftBudgetInput) {
  giftBudgetInput.addEventListener('input', () => {
    updateGiftBudgetPreview();
    if (giftBudgetErrorEl && !giftBudgetErrorEl.hidden) {
      setGiftFieldError(giftBudgetErrorEl, '', giftBudgetInput);
    }
    if (giftSubmitErrorEl && !giftSubmitErrorEl.hidden) {
      setGiftFieldError(giftSubmitErrorEl, '');
    }
  });
}

if (giftCurrencySelect) {
  giftCurrencySelect.addEventListener('change', () => {
    updateGiftBudgetPreview();
    if (giftBudgetErrorEl && !giftBudgetErrorEl.hidden) {
      setGiftFieldError(giftBudgetErrorEl, '', giftBudgetInput);
    }
    if (giftSubmitErrorEl && !giftSubmitErrorEl.hidden) {
      setGiftFieldError(giftSubmitErrorEl, '');
    }
  });
}

if (giftEmailInput) {
  giftEmailInput.addEventListener('input', () => {
    if (giftEmailErrorEl && !giftEmailErrorEl.hidden) {
      setGiftFieldError(giftEmailErrorEl, '', giftEmailInput);
    }
    if (giftSubmitErrorEl && !giftSubmitErrorEl.hidden) {
      setGiftFieldError(giftSubmitErrorEl, '');
    }
  });
}

if (giftDateInput) {
  giftDateInput.min = localTodayISO();
  const clearDateError = () => {
    if (giftDateErrorEl && !giftDateErrorEl.hidden) {
      setGiftFieldError(giftDateErrorEl, '', giftDateInput);
    }
    if (giftSubmitErrorEl && !giftSubmitErrorEl.hidden) {
      setGiftFieldError(giftSubmitErrorEl, '');
    }
  };
  giftDateInput.addEventListener('input', clearDateError);
  giftDateInput.addEventListener('change', clearDateError);
}

if (giftConsentInput) {
  giftConsentInput.addEventListener('change', () => {
    if (giftConsentErrorEl && !giftConsentErrorEl.hidden && giftConsentInput.checked) {
      setGiftFieldError(giftConsentErrorEl, '', giftConsentInput);
    }
    if (giftSubmitErrorEl && !giftSubmitErrorEl.hidden) {
      setGiftFieldError(giftSubmitErrorEl, '');
    }
  });
}

const giftFocusableControls = [
  giftEmailInput,
  giftBudgetInput,
  giftCurrencySelect,
  giftDateInput,
  giftConsentInput,
].filter(Boolean);

for (const control of giftFocusableControls) {
  control.addEventListener('focus', () => {
    ensureGiftControlVisible(control);
  });
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    const active = document.activeElement;
    if (active && giftFocusableControls.includes(active)) {
      ensureGiftControlVisible(active);
    }
  });
}

if (reserveLink) {
  reserveLink.addEventListener('click', openReserve);
}

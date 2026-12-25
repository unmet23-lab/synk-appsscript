import { convert } from './engine.mjs';
import { createPractice, makeCard } from './ink.mjs';

function markSave() {}
function markReserve() {}
function markGift() {}

const TEXT_CHOOSE_ACTION = 'Энэ бичиглэлийг сонгоё';
const TEXT_REJECT_DEFAULT = 'Энэ нэрийг энд хөрвүүлэх боломжгүй байна.';
const TEXT_REJECT_FULL_NAME = 'Зөвхөн өөрийн нэрээ нэг үгээр бичнэ үү.';
const TEXT_SAVE_ERROR = 'Карт үүсгэж чадсангүй. Дахин оролдоно уу.';
const TEXT_CARD_ALT = 'Хангыл үсгээр бичсэн нэрийн карт';
const DOWNLOAD_FILENAME = 'hangul-name-card.png';

// SYNK 앱들이 함께 쓰는 상자(play-common/me). 고르신 이름은 이 기기에만 적힌다. 상자를 못 받았으면 지금처럼 빈칸으로 연다.
const me = globalThis.SynkMe?.start('name');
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

let pen = null;
let selectedWord = '';
let saveVersion = 0;
let isSaving = false;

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

function openGift() {
  markGift();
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
  me?.pick('name', { ko: word, raw: nameInput.value.trim() });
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

// 적으셨던 이름이 있으면 칸에 넣어 둔다. 다른 SYNK 앱에서 온 이름이면 까닭과 되돌리기를 칸 아래에 둔다.
function fillKnownName() {
  const known = nameInput.value ? null : me?.seat('이름 칸');
  if (!known || extractCandidates(convert(known.value)).length === 0) return;
  nameInput.value = known.value;
  if (known.from.length === 0) return;
  const line = document.createElement('p');
  line.className = 'because';
  const why = document.createElement('span');
  why.textContent = known.why('mn');
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.textContent = me.words('mn').undo;
  undo.addEventListener('click', () => {
    known.undo();
    line.remove();
    nameInput.value = '';
    resetPracticeAndResult();
    choicesEl?.replaceChildren();
    setError('');
    nameInput.focus();
  });
  line.append(why, undo);
  nameInput.after(line);
  nameInput.addEventListener('input', () => line.remove(), { once: true });
}

if (nameInput) {
  fillKnownName();
  nameInput.addEventListener('input', handleNameInput);
  // 이름을 지우고 마치셨으면 다음에 다시 채우지 않는다.
  nameInput.addEventListener('change', () => { if (!nameInput.value.trim()) me?.pick('name', null); });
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

document.getElementById('gift-quote')?.addEventListener('click', openGift);

if (reserveLink) {
  reserveLink.addEventListener('click', openReserve);
}

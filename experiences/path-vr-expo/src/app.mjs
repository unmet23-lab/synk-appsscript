// SYNK PATH hotel front cinema shift: see, listen and speak with three live-action guests.
// Text stays minimal; the film leads. Pressure is felt (a hairline, a sigh on film), not counted.
// The engine is path-vr-shared/workplace_app.mjs. The passport slip, room assignment, guest dots and
// lobby phone belong to the hotel only and live here.
import { createCinemaState } from './cinema_state.mjs';
import { createCinemaStage } from './cinema_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import * as view from './cinema_ui.mjs';
import * as words from './i18n_hints.mjs?v=5';
import * as card from './record_card.mjs?v=4';
import { make, startWorkplace } from '../../path-vr-shared/workplace_app.mjs?v=1';
import { renderPerks } from '../../path-vr-shared/app_desk_panels.mjs?v=1';
import { screenLanguage } from '../../path-vr-shared/app_screen_lang.mjs?v=1';

const PHONE_FIRST_MS = 4000;
const PHONE_EVERY_MS = 11000;
const HINTS = { passport: '여권을 먼저 확인해 주세요', vip: '단골 카드를 먼저 확인해 주세요' };

function frontDeskPanels(app) {
  const { $, state, sfx, pilot, render, act, T, ui } = app;

  function renderProgress(snap) {
    const box = $('shift-dots');
    const dots = view.progressDots(snap);
    box.classList.toggle('hidden', !dots);
    const sr = $('shift-dots-text');
    if (!dots) {
      if (sr.textContent) sr.textContent = '';
      return;
    }
    const text = T(`손님 ${dots.label}`);
    if (sr.textContent !== text) sr.textContent = text;
    box.querySelectorAll('.dot').forEach((d, i) => {
      d.classList.toggle('is-done', i < dots.done);
      d.classList.toggle('is-now', i === dots.current - 1 && i >= dots.done);
    });
  }

  function renderPassport(snap) {
    const slip = $('passport-slip');
    const show = snap.step === 'id' && snap.idOpen && Boolean(snap.idCard);
    slip.classList.toggle('hidden', !show);
    if (!show) return;
    const id = snap.idCard;
    if (slip.dataset.guest === snap.guestId) return;
    slip.dataset.guest = snap.guestId;
    $('slip-tag').textContent = id.tag;
    $('slip-title').textContent = T(id.title);
    slip.setAttribute('aria-label', T(id.title));
    const rows = $('slip-rows');
    rows.textContent = '';
    for (const [k, v] of id.rows) {
      const row = document.createElement('div');
      row.append(make('dt', '', k), make('dd', k === '여권 번호' ? 'mono' : '', v));
      rows.append(row);
    }
  }

  // Buttons are made once per guest and then only updated, so keyboard focus survives a wrong pick.
  function renderRooms(snap) {
    const box = $('pms-rooms');
    const perks = $('pms-perks');
    if (box.dataset.guest !== snap.guestId) {
      box.replaceChildren();
      perks.replaceChildren();
      box.dataset.guest = snap.guestId;
    }
    for (const r of snap.rooms) {
      let b = box.querySelector(`[data-room="${r.no}"]`);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.dataset.room = r.no;
        b.append(make('span', 'room-no'), make('span', 'room-state'));
        b.addEventListener('click', () => pickRoom(r.no));
        box.append(b);
      }
      b.className = `room-btn${r.selectable ? '' : ' is-busy'}${snap.roomHint?.no === r.no && !snap.roomHint?.perk ? ' is-wrong' : ''}`;
      b.querySelector('.room-no').textContent = r.no;
      b.querySelector('.room-state').textContent = [r.status, r.note].filter(Boolean).map(T).join(' ');
      b.setAttribute('aria-label', ui.lang === 'ko' ? view.roomLabel(r) : [r.no, T(r.status), T(r.note)].filter(Boolean).join(' '));
      if (snap.roomHint?.no === r.no) b.setAttribute('aria-describedby', 'pms-hint');
      else b.removeAttribute('aria-describedby');
    }
    renderPerks(perks, snap, app, togglePerk);
    $('pms-hint').textContent = T(snap.roomHint?.text || '');
  }

  function pickRoom(no) {
    const res = state.selectRoom(no);
    if (res.ok) sfx.playTap();
    else if (res.hint) sfx.playWarn();
    render(res.snapshot);
  }

  const togglePerk = (id) => act(state.togglePerk(id));
  const confirmPassport = () => { act(state.confirmId()); };

  return {
    listPanelId: 'pms-panel',
    listProp: 'pms',
    confirmButtonId: 'btn-passport-ok',
    paperNames: ['passport', 'vip'],
    paperSound: 'playPassport',
    cardClass: 'guest',
    doneBoxId: 'done-guests',
    caseId: (snap) => snap.guestId,
    isNewPerson: (prev, snap) => snap.guestId !== prev?.guestId,
    isOpen: () => false,
    isListOpen: (snap) => snap.pmsOpen,
    toastFor: (prev, snap) => view.guestToast(prev, snap, pilot),
    renderProgress,
    renderPaper: renderPassport,
    renderList: renderRooms,
    confirmPaper: confirmPassport,
    forget() { $('passport-slip').dataset.guest = ''; },
    handleXrAction(id) {
      if (id === 'passport-ok') confirmPassport();
      else if (id.startsWith('room-')) pickRoom(id.slice(5));
      else if (id.startsWith('perk-')) togglePerk(id.slice(5));
      else return false;
      return true;
    },
    handle: { confirmPassport, selectRoom: pickRoom, toggleVipPerk: (perk) => togglePerk(perk).ok }
  };
}

// The lobby phone keeps ringing softly while the listed guests wait in the rush hour.
const lobbyPhone = {
  fields: () => ({ phoneAt: 0 }),
  tick({ ui, sfx }, snap, mode) {
    if (mode?.phone && (mode.phoneGuests || []).includes(snap.guestId)) {
      const nowMs = Date.now();
      if (!ui.phoneAt) ui.phoneAt = nowMs + PHONE_FIRST_MS;
      if (nowMs >= ui.phoneAt) {
        sfx.playPhoneSoft();
        ui.phoneAt = nowMs + PHONE_EVERY_MS;
      }
    } else {
      ui.phoneAt = 0;
    }
  }
};

function placeBesideProp(el, p, side) {
  const r = el.getBoundingClientRect();
  const w = r.width || 240;
  const h = r.height || 220;
  let left = side === 'right' ? p.x + 24 : p.x - w / 2;
  left = Math.max(16, Math.min(left, window.innerWidth * 0.34 - 8, window.innerWidth - w - 16));
  const top = Math.max(64, Math.min(p.y - h / 2, window.innerHeight - h - 24));
  return { left, top };
}

startWorkplace({
  key: 'hotel',
  pilotUrl: 'data/cinema_pilot.json',
  createState: createCinemaState,
  createStage: createCinemaStage,
  createVoiceMic,
  createVrSfx,
  view: { ...view, hintText: (hint) => HINTS[hint] },
  sounds: { bell: 'playBell', encode: 'playEncode' },
  panels: frontDeskPanels,
  phone: lobbyPhone,
  placeBesideProp,
  voiceWanted: (snap) => snap.voiceKind,
  actionButtonId: 'btn-prop-action',
  tensionIds: ['tension-edge'],
  vrButtonText: { enter: 'VR 보기', exit: 'VR 나가기' },
  orbTitle: false,
  showModelFailure: false,
  captionAriaLabel: true,
  toastOverDone: true,
  quietColdEnd: true,
  arrowsWithModifiers: true,
  lang: screenLanguage({
    words,
    card,
    slug: 'workday',
    reserveFrom: 'path-workday',
    noticeSelector: '[data-i18n="notice"]',
    text: {
      titleTab: 'hotelTab',
      lead: '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요',
      rush: '러시아워',
      start: '근무 시작',
      badges: '얻은 실전 감각',
      switchId: 'btn-switch-trade',
      switchText: '해외영업과 무역 실사 VR도 체험하기'
    },
    applyOwn({ $, T, common }) {
      $('btn-sound').querySelector('.sr-only').textContent = common('mute');
      $('btn-passport-ok').textContent = T('확인');
      $('pms-head').textContent = T('객실 배정');
      $('pms-panel').setAttribute('aria-label', T('객실 배정'));
      $('pms-perks').setAttribute('aria-label', T('함께 챙길 요청'));
    },
    personMeta({ T, ui }, item, debrief, i) {
      if (ui.lang === 'ko') return [item.room, item.perks, item.time, item.method];
      const raw = debrief.guests[i] || {};
      return [words.roomText(ui.lang, raw.room, raw.upgrade), (raw.perks || []).map(T).join(', '), words.durationText(ui.lang, item.time), T(item.method)];
    }
  })
}, '__SYNK_CINEMA_VR__');

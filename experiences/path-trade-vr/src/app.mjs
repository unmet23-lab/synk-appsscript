// SYNK PATH export desk shift: team lead orientation, then three live-action cases (the 3 pm
// shipping paper typo, an overseas buyer's shortage claim, a regular buyer's order terms) and the
// team lead's closing words. The film leads; pressure is felt (a hairline, a pulse), not counted.
// The engine is path-vr-shared/workplace_app.mjs; this file names the parts of this workplace.
import { createTradeState } from './trade_state.mjs';
import { createTradeStage } from './trade_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import * as view from './trade_ui.mjs';
import * as words from './i18n_hints.mjs?v=5';
import * as card from './record_card.mjs?v=3';
import { startWorkplace } from '../../path-vr-shared/workplace_app.mjs?v=1';
import { deskPanels } from '../../path-vr-shared/app_desk_panels.mjs?v=1';
import { screenLanguage } from '../../path-vr-shared/app_screen_lang.mjs?v=1';

let chipNames = null;

// Labels only this desk has. The chip names are read once, while they are still Korean.
function applyOwnLabels({ $, T, common }) {
  const chips = [...document.querySelectorAll('#progress-chips .chip-name')];
  chipNames ||= chips.map((el) => el.textContent);
  chips.forEach((el, i) => { el.textContent = T(chipNames[i]); });
  $('btn-cc').setAttribute('aria-label', common('cc'));
  $('btn-sound').textContent = common('sound');
  $('btn-sound').setAttribute('aria-label', common('mute'));
  $('erp-perks').setAttribute('aria-label', T('필수 조건'));
}

startWorkplace({
  key: 'trade',
  pilotUrl: 'data/trade_pilot.json',
  createState: createTradeState,
  createStage: createTradeStage,
  createVoiceMic,
  createVrSfx,
  view,
  sounds: { phone: 'playPhoneClick', stamp: 'playStamp' },
  panels: deskPanels({
    listName: 'erp',
    listTitle: view.erpTitle,
    paper: 'docs',
    confirmText: '서류 확인',
    mono: ['문서 번호', '수하인', '바이어']
  }),
  lang: screenLanguage({
    words,
    card,
    slug: 'trade',
    reserveFrom: 'path-trade-vr',
    text: {
      titleTab: 'tradeTab',
      lead: '서울 강남 수출 회사, 세 건의 실전 무역 업무',
      rush: '선적 마감 러시',
      start: '출근하기',
      badges: '획득 배지',
      switchId: 'btn-switch-hotel',
      switchText: '호텔 프런트 실사 VR 체험하기'
    },
    applyOwn: applyOwnLabels,
    personMeta({ T, ui }, item, debrief) {
      const perks = ui.lang === 'ko' ? item.perks : (debrief.cases.find((x) => x.id === item.id)?.perks || []).map(T).join(', ');
      return [T(item.order), perks, T(item.time), T(item.method)];
    }
  })
}, '__SYNK_TRADE_VR__');

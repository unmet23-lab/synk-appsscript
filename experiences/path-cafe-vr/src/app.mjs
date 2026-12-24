// SYNK PATH Seoul Yeonnam specialty cafe barista shift: manager orientation, then three
// live-action customers (milk allergy oat-milk decaf order, missed tumbler discount & shot error claim,
// regular hand-drip bean grind & gift wrap) and his closing words.
// The engine is path-vr-shared/workplace_app.mjs; this file names the parts of this workplace.
import { createCafeState } from './cafe_state.mjs';
import { createCafeStage } from './cafe_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import * as hints from './hint_lang.mjs?v=2';
import * as card from './record_card.mjs?v=3';
import * as view from './cafe_ui.mjs?v=2';
import { startWorkplace } from '../../path-vr-shared/workplace_app.mjs?v=1';
import { deskPanels } from '../../path-vr-shared/app_desk_panels.mjs?v=1';
import { hintLanguage } from '../../path-vr-shared/app_hint_lang.mjs?v=1';

startWorkplace({
  key: 'cafe',
  pilotUrl: 'data/cafe_pilot.json',
  createState: createCafeState,
  createStage: createCafeStage,
  createVoiceMic,
  createVrSfx,
  view,
  sounds: { phone: 'playPhoneClick', bean: 'playBean' },
  panels: deskPanels({
    listName: 'pos',
    listTitle: view.posTitle,
    paper: 'card',
    confirmText: '주문표 확인',
    mono: ['확인 주문', '확인 품번', '주문 번호'],
    alert: ['주의 사항', '필수 제외']
  }),
  lang: hintLanguage({
    hints,
    card,
    quickCard: true,
    slug: 'cafe'
  }),
  stampBadges: true
}, '__SYNK_CAFE_VR__');

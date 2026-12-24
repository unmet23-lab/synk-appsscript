// SYNK PATH Seoul Seongsu K-beauty flagship shift: the store manager's orientation, then three
// live-action customers (sensitive-skin ingredient check, missing tax-refund & travel kit claim,
// regular VIP 5-set gift order) and her closing words.
// The engine is path-vr-shared/workplace_app.mjs; this file names the parts of this workplace.
import { createKbeautyState } from './kbeauty_state.mjs';
import { createKbeautyStage } from './kbeauty_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import * as hints from './hint_lang.mjs?v=2';
import * as card from './record_card.mjs?v=3';
import * as view from './kbeauty_ui.mjs?v=2';
import { startWorkplace } from '../../path-vr-shared/workplace_app.mjs?v=1';
import { deskPanels } from '../../path-vr-shared/app_desk_panels.mjs?v=1';
import { hintLanguage } from '../../path-vr-shared/app_hint_lang.mjs?v=1';

startWorkplace({
  key: 'kbeauty',
  pilotUrl: 'data/kbeauty_pilot.json',
  createState: createKbeautyState,
  createStage: createKbeautyStage,
  createVoiceMic,
  createVrSfx,
  view,
  sounds: { phone: 'playPhoneClick', gift: 'playGift' },
  panels: deskPanels({
    listName: 'pos',
    listTitle: view.posTitle,
    paper: 'card',
    confirmText: '상담표 확인',
    mono: ['확인 품번', '주문 품번'],
    alert: ['필수 제외']
  }),
  lang: hintLanguage({
    hints,
    card,
    slug: 'kbeauty'
  }),
  stampBadges: true
}, '__SYNK_KBEAUTY_VR__');

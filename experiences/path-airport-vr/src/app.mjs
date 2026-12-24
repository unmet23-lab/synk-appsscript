// SYNK PATH Incheon International Airport Terminal 2 check-in shift: senior manager orientation, then three
// live-action passengers (power-bank safety separation, transfer fragile equipment claim, VIP lounge & priority tag)
// and closing debrief.
// The engine is path-vr-shared/workplace_app.mjs; this file names the parts of this workplace.
import { createAirportState } from './airport_state.mjs';
import { createAirportStage } from './airport_stage.mjs';
import { createVoiceMic } from './voice_mic.mjs';
import { createVrSfx } from './sfx_vr.mjs';
import * as hints from './hint_lang.mjs?v=2';
import * as card from './record_card.mjs?v=3';
import * as view from './airport_ui.mjs?v=2';
import { startWorkplace } from '../../path-vr-shared/workplace_app.mjs?v=1';
import { deskPanels } from '../../path-vr-shared/app_desk_panels.mjs?v=1';
import { hintLanguage } from '../../path-vr-shared/app_hint_lang.mjs?v=1';

startWorkplace({
  key: 'airport',
  pilotUrl: 'data/airport_pilot.json',
  createState: createAirportState,
  createStage: createAirportStage,
  createVoiceMic,
  createVrSfx,
  view,
  sounds: { phone: 'playPhoneClick', tag: 'playTag' },
  panels: deskPanels({
    listName: 'pos',
    listTitle: view.posTitle,
    paper: 'card',
    confirmText: '안전 규정표 확인',
    mono: ['확인 예약', '확인 품번', '주문 번호'],
    alert: ['주의 사항', '필수 제외']
  }),
  lang: hintLanguage({
    hints,
    card,
    rememberEverywhere: true, // a pick here follows the visitor to every desk
    quickCard: true,
    slug: 'airport'
  }),
  stampBadges: true,
  focusPanels: true
}, '__SYNK_AIRPORT_VR__');

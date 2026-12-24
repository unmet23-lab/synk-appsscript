// This workplace's "My live shift record" card. Drawing, saving and sharing live in path-vr-shared/desk_record_card.mjs.
import { defineRecordCard } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export { RECORD_W, RECORD_H, recordDate, clipLine, recordCardTexts } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export const {
  RECORD_COLORS, recordFileName, recordCardSpec, drawRecordCard, renderRecordCardBlob, saveRecordCard, shareRecordCard
} = defineRecordCard({
  filePrefix: 'synk-path-airport',
  title: '인천공항 체크인',
  subtitle: '인천국제공항 제2여객터미널, 세 건의 실전 지상직 수속',
  completeTitle: '첫 인천공항 체크인 근무를 마쳤습니다',
  colors: {
    faint: '#9fb3cf'
  }
});

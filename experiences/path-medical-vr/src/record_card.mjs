// This workplace's "My live shift record" card. Drawing, saving and sharing live in path-vr-shared/desk_record_card.mjs.
import { defineRecordCard } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export { RECORD_W, RECORD_H, recordDate, clipLine, recordCardTexts } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export const {
  RECORD_COLORS, recordFileName, recordCardSpec, drawRecordCard, renderRecordCardBlob, saveRecordCard, shareRecordCard
} = defineRecordCard({
  filePrefix: 'synk-path-medical-record',
  title: '의료 코디네이터',
  subtitle: '서울 강남 국제진료실, 세 건의 실전 환자 응대',
  completeTitle: '첫 국제진료실 실전 근무를 마쳤습니다',
  glow: 0.16,
  chip: 0.14,
  rule: 0.2,
  colors: {
    panel: 'rgba(11, 11, 11, 0.88)',
    faint: '#a9bdb9',
    line: 'rgba(255, 255, 255, 0.42)',
    caseLine: 'rgba(255, 255, 255, 0.26)'
  }
});

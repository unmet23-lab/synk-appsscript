// This workplace's "My live shift record" card. Drawing, saving and sharing live in path-vr-shared/desk_record_card.mjs.
import { defineRecordCard } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export { RECORD_W, RECORD_H, recordDate, clipLine, recordCardTexts } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export const {
  RECORD_COLORS, recordFileName, recordCardSpec, drawRecordCard, renderRecordCardBlob, saveRecordCard, shareRecordCard
} = defineRecordCard({
  filePrefix: 'synk-path-cafe',
  title: '카페 바리스타',
  subtitle: '서울 연남동 스페셜티 카페, 세 건의 실전 바리스타 응대',
  completeTitle: '첫 연남동 스페셜티 카페 근무를 마쳤습니다',
  accent: '226, 168, 107',
  colors: {
    faint: '#c3b4a4',
    line: 'rgba(226, 168, 107, 0.44)'
  }
});

// This workplace's "My live shift record" card. Drawing, saving and sharing live in path-vr-shared/desk_record_card.mjs.
import { defineRecordCard } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export { RECORD_W, RECORD_H, recordDate, clipLine, recordCardTexts } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export const {
  RECORD_COLORS, recordFileName, recordCardSpec, drawRecordCard, renderRecordCardBlob, saveRecordCard, shareRecordCard
} = defineRecordCard({
  filePrefix: 'synk-path-startup',
  title: 'IT 스타트업 오피스',
  subtitle: '서울 성수 프로덕트 스튜디오, 세 건의 실전 IT 협업',
  completeTitle: '첫 성수 IT 스타트업 출근을 마쳤습니다',
  colors: {
    faint: '#9fa8c2'
  }
});

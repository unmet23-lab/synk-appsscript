// This workplace's "My live shift record" card. Drawing, saving and sharing live in path-vr-shared/desk_record_card.mjs.
import { defineRecordCard } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export { RECORD_W, RECORD_H, recordDate, clipLine, recordCardTexts } from '../../path-vr-shared/desk_record_card.mjs?v=1';

export const {
  RECORD_COLORS, recordFileName, recordCardSpec, drawRecordCard, renderRecordCardBlob, saveRecordCard, shareRecordCard
} = defineRecordCard({
  filePrefix: 'synk-path-kbeauty',
  title: 'K-뷰티 어드바이저',
  subtitle: '서울 성수 플래그십 스토어, 세 건의 실전 뷰티 응대',
  completeTitle: '첫 성수 플래그십 실전 근무를 마쳤습니다',
  colors: {
    faint: '#c4b1aa'
  }
});

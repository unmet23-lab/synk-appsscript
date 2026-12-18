import { 하루, 서울날, iso } from './바탕.mjs';
import { 분류지문 } from './공개분류.mjs';

const 빈칸 = () => ({
  분류완료:0, 자동:0, Snap:0, Gemini:0, 정밀:0, 대기:0, 코드:0, 기타:0, 통과:0, 제외:0, 불확실:0, 장애:0,
  직접사용:0, 사용예정:0, 판단변경:0, 보류:0, 미선택:0, 분류비율:null,
});

export function 사용집계(stores,now) {
  const 시작=서울날(now-13*하루), 전체=빈칸(), 일별={};
  for (const cards of Object.values(stores)) for (const c of Object.values(cards)) {
    const s=c.screen, t=c.triage;
    if (!s) continue;
    const 일치=t?.hash && t.hash===분류지문(c);
    const 자동=일치 && t.reason==='applied' && ['gemini-decision-2','subq-snap-1.3'].includes(t.model) &&
      ['pass','filtered'].includes(t.verdict) && c.judgedSha===c.contentSha &&
      ((s.by==='L1' && s.status===t.verdict && s.at===t.at) || (s.by==='사람' && c.revivedAt && t.verdict==='filtered'));
    const when=Date.parse(자동?t.at:s.at);
    if (!Number.isFinite(when) || when>now || 서울날(when)<시작) continue;
    const day=서울날(when);
    for (const row of [전체,일별[day]??=빈칸()]) {
      if (일치 && t.reason==='uncertain') row.불확실++;
      if (일치 && t.reason==='unavailable') row.장애++;
      if (s.status==='pending') { row.대기++; continue; }
      if (['코드','L0'].includes(s.by)) { row.코드++; continue; }
      if (자동) {
        row.자동++; row.분류완료++; row[t.model==='subq-snap-1.3'?'Snap':'Gemini']++;
        if (t.verdict==='pass') row.통과++; else row.제외++;
        const d=c.decision, at=Date.parse(d?.decidedAt);
        if (!c.decisionConflict && at>=when && at<=now) {
          if (d.status==='써 봄') row.직접사용++;
          if (d.status==='써 볼 것') row.사용예정++;
          if (d.status==='보류') row.보류++;
          if (d.status==='안 씀' && t.verdict==='pass' || ['써 봄','써 볼 것','보류'].includes(d.status) && t.verdict==='filtered') row.판단변경++;
        } else row.미선택++;
      } else if (['GPT','Muse','Grok'].includes(s.by) && ['pass','filtered'].includes(s.status) && c.contentSha && c.judgedSha===c.contentSha) {
        row.정밀++; row.분류완료++;
      } else row.기타++;
    }
  }
  for(const r of [전체,...Object.values(일별)]) if(r.분류완료) r.분류비율=r.자동/r.분류완료;
  return {판:1,시각:iso(now),시작,끝:서울날(now),전체,일별};
}

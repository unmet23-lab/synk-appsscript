// 드라마 말하기 대표 노트용 대사 은행과 눈가림 문맥 읽기(2026-12-12, 파일 읽기 전용).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { DRAMA_JUDGE_VERSION } from './드라마판정.mjs';
import { dramaLines, linesHash, readEpisodes } from '../build-world-speaking-talk.mjs';
import { dramaReviewRows } from './drama-spec-review-unit.mjs';
import 공개7판 from '../../experiences/drama/pilot/releases/drama-judge-7/world-drama-lines.cjs';

// 2026-11-17에 수집한 합성 50줄의 전체 입력. 파일 이름이나 메타의 자기 신고로 옛 승인을 선택하지 않는다.
const 합성50지문 = '79159007449388a67ed1b5a2c200c163ba8fc94f4f9e40e18ee43cd0b8059b5f';
const 합성맥락지문 = 'd5d83d53287aa3c06709096cb3b9a96cb5c6cfd5128a0bf2a62de32a9d76c2c5';
const 문서지문 = (글) => createHash('sha256').update(글.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')).digest('hex');
/** 수집 당시 은행과 눈가림 문맥. 새 표본은 현재 은행의 검수 상태로 채점한다. */
export async function 은행읽기(입력원문 = '') {
  if (입력원문 && 문서지문(입력원문) === 합성50지문) {
    // 대사 지문은 qa/대표노트-20261117/합성50_보고.md, 장면·앞 대사는 수집 커밋 89ad9f2의 ep01.mjs에서 옮겼다.
    const 지문 = linesHash(공개7판.LINES);
    if (공개7판.JUDGE_VERSION !== 'drama-judge-7' || 지문 !== 'cf6cf8b2039fe364' || 공개7판.LINES_HASH !== 지문)
      throw new Error('합성 50줄을 수집한 대사 은행의 판이나 지문이 다르다');
    const 맥락원문 = fs.readFileSync(new URL('../../tests/fixtures/대표노트_합성50_맥락.json', import.meta.url), 'utf8');
    if (문서지문(맥락원문) !== 합성맥락지문) throw new Error('합성 50줄을 수집한 장면 맥락의 지문이 다르다');
    const 맥락 = new Map(Object.entries(JSON.parse(맥락원문.trim())));
    return { 은행: 공개7판.LINES, 맥락, 지문, 맥락지문: 합성맥락지문, 대사검수판: 공개7판.JUDGE_VERSION };
  }
  const 에피소드 = await readEpisodes();
  const 은행 = dramaLines(에피소드);
  const 맥락 = new Map();
  for (const ep of 에피소드) for (const { row, kind, day, before } of dramaReviewRows(ep)) {
    맥락.set(row.id, { kind, 장면: day ? [day.이름, day.장소].filter(Boolean).join(' · ') : '', 앞대사: before ? `${before.누가}: ${before.말}` : '', 상황: row.상황 ?? '', 뜻: row.뜻 ?? '' });
  }
  return { 은행, 맥락, 지문: linesHash(은행), 대사검수판: DRAMA_JUDGE_VERSION };
}

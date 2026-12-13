'use strict';

// 파일 경로, 브라우저, FFmpeg 실행 환경과 독립적으로 같은 규격과 원시 프레임을 비교한다.
const { createHash } = require('node:crypto');
const hash = value => createHash('sha256').update(value).digest('hex');
function 규격확인(probe) {
  const { streams, format, chapters } = probe;
  const picture = streams.find(s => s.codec_type === 'video');
  if (!['video','video,audio','audio,video'].includes(streams.map(s => s.codec_type).join(',')) ||
      picture.disposition?.attached_pic || !(+format.duration > 0) || chapters?.length)
    throw new Error('일반 MP4 영상과 선택적 음성 한 트랙만 지원');
  return picture;
}
function 지문계산(probe,rows) {
  const {streams,format}=probe;
  const picture=규격확인(probe);
  const video = [], audio = [];
  for (const line of rows.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    if (!/^[01],(?:\s*-?\d+,){4}\s*[a-f0-9]{64}(?:,.*)?$/.test(line)) throw new Error('프레임 지문 형식 오류');
    (line.startsWith('0,') ? video : audio).push(line);
  }
  if (!video.length || video.length !== Number(picture.nb_frames) || Boolean(audio.length) !== (streams.length === 2))
    throw new Error('영상 또는 소리 디코딩 불완전');
  // 컨테이너의 파일명, 파일 크기, 인코더 이름과 가변 비트레이트는 비교에서 제외한다.
  const meta = streams.map(({ bit_rate, tags, ...info }) => ({ ...info, tags: { ...tags, encoder: undefined } }));
  return { 규격: hash(JSON.stringify([format.duration, format.start_time, meta])), 화면: hash(video.join('\n')), 소리: hash(audio.join('\n')), 프레임: video.length, 행: video };
}
function 판정(ref,candidate) {
  const 차이=['규격','화면','소리','프레임'].filter(k=>ref[k]!==candidate[k]);
  const 결과={일치:차이.length===0,차이,기준프레임:ref.프레임,후보프레임:candidate.프레임};
  if (차이.includes('화면')) {
    let 첫차이=0, 다른수=0;
    for (let i=0; i<Math.max(ref.행.length,candidate.행.length); i++) {
      if (ref.행[i]===candidate.행[i]) continue;
      if (!다른수) 첫차이=i;
      다른수++;
    }
    결과.다른프레임수=다른수;
    결과.첫차이프레임=첫차이;
  }
  return 결과;
}
module.exports={규격확인,지문계산,판정};

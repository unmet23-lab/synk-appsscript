import React from 'react';
import { AbsoluteFill, Composition, OffthreadVideo, Sequence, staticFile } from 'remotion';
import './lib/fonts';
import { FPS, frame, sample } from './m133/data';

// 첫 장면 심사 전용. 본편과 게시 판은 이 구성으로 출력하지 않는다.
const Scene: React.FC = () => (
  <AbsoluteFill style={{backgroundColor: '#100d0a'}}>
    {sample.map(({id, at, to}) => (
      <Sequence key={id} from={frame(at) - frame(sample[0].at)} durationInFrames={frame(to) - frame(at)}>
        <OffthreadVideo src={staticFile('vid/' + id + '.mp4')} style={{width: '100%', height: '100%', objectFit: 'cover'}}/>
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const RemotionRoot: React.FC = () => (
  <Composition id="m133-scene" component={Scene} fps={FPS} width={1080} height={1920}
    durationInFrames={frame(sample[sample.length - 1].to) - frame(sample[0].at)} />
);

import {Cover} from './m133/Cover';
import { Film } from './m133/Film';
import React from 'react';
import { AbsoluteFill, Composition, OffthreadVideo, Sequence, staticFile } from 'remotion';
import './lib/fonts';
import { DoorThought } from './m133/DoorThought';
import { SfxTrack, type SfxCueItem } from './lib/SfxTrack';
import track from './sfx_트랙.json';
import { FPS, frame, sample, timing, useFraming } from './m133/data';

// 첫 장면 심사 전용. 본편과 게시 판은 이 구성으로 출력하지 않는다.
const Scene: React.FC = () => (
  <AbsoluteFill style={{backgroundColor: '#100d0a'}}>
    {sample.map(({id, at, to}) => (
      <Sequence key={id} from={frame(at) - frame(sample[0].at)} durationInFrames={frame(to) - frame(at)}>
        <VideoView id={id} {...timing[id]} muted src={staticFile('vid/'+(id==='s5out'?'s5':id)+'.mp4')} style={{width: '100%', height: '100%', objectFit: 'cover'}}/>
        {id === 's7' && <>
          <Sequence from={9} durationInFrames={13}><DoorThought crossed={false} /></Sequence>
          <Sequence from={22} durationInFrames={32}><DoorThought crossed /></Sequence>
        </>}
      </Sequence>
    ))}
    <SfxTrack cues={track.events as SfxCueItem[]} sourceFps={track.fps} />
  </AbsoluteFill>
);

export const RemotionRoot: React.FC = () => (
  <><Composition id="m133" component={Film} fps={FPS} width={1080} height={1920} durationInFrames={frame(21.3)} /><Composition id="m133-cover" component={Cover} fps={30} width={1080} height={1920} durationInFrames={1}/><Composition id="m133-proof" component={Film} defaultProps={{proof:true}} fps={FPS} width={1080} height={1920} durationInFrames={frame(21.3)}/>
  <Composition id="m133-scene" component={Scene} fps={FPS} width={1080} height={1920}
    durationInFrames={frame(sample[sample.length - 1].to) - frame(sample[0].at)} /></>
);


const VideoView = ({id,style,...props}: React.ComponentProps<typeof OffthreadVideo> & {id: string}) =>
  <OffthreadVideo {...props} style={{...style,...useFraming(id)}}/>;

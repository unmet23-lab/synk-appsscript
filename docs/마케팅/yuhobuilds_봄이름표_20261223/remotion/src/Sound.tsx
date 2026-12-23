
import {Audio,staticFile,Sequence} from 'remotion';
import {SfxTrack} from './lib/SfxTrack';
const cues=[
  {
    "id": "tag-1",
    "src": "sfx/swish.wav",
    "fromFrame": 1,
    "durationFrames": 7,
    "volume": 0.19
  },
  {
    "id": "tag-2",
    "src": "sfx/tick.wav",
    "fromFrame": 10,
    "durationFrames": 1,
    "volume": 0.28
  },
  {
    "id": "tag-3",
    "src": "sfx/tok.wav",
    "fromFrame": 24,
    "durationFrames": 3,
    "volume": 0.46
  },
  {
    "id": "tag-4",
    "src": "sfx/tick.wav",
    "fromFrame": 90,
    "durationFrames": 1,
    "volume": 0.28
  },
  {
    "id": "tag-5",
    "src": "sfx/tick.wav",
    "fromFrame": 106,
    "durationFrames": 1,
    "volume": 0.28
  },
  {
    "id": "tag-6",
    "src": "sfx/tick.wav",
    "fromFrame": 122,
    "durationFrames": 1,
    "volume": 0.28
  },
  {
    "id": "tag-7",
    "src": "sfx/tok.wav",
    "fromFrame": 138,
    "durationFrames": 3,
    "volume": 0.28
  },
  {
    "id": "tag-8",
    "src": "sfx/swish.wav",
    "fromFrame": 180,
    "durationFrames": 7,
    "volume": 0.19
  },
  {
    "id": "tag-9",
    "src": "sfx/tok.wav",
    "fromFrame": 186,
    "durationFrames": 3,
    "volume": 0.28
  },
  {
    "id": "tag-10",
    "src": "sfx/swish.wav",
    "fromFrame": 269,
    "durationFrames": 7,
    "volume": 0.19
  },
  {
    "id": "tag-11",
    "src": "sfx/tick.wav",
    "fromFrame": 276,
    "durationFrames": 1,
    "volume": 0.28
  },
  {
    "id": "tag-12",
    "src": "sfx/tick.wav",
    "fromFrame": 294,
    "durationFrames": 1,
    "volume": 0.28
  },
  {
    "id": "tag-13",
    "src": "sfx/ding.wav",
    "fromFrame": 318,
    "durationFrames": 39,
    "volume": 0.12
  },
  {
    "id": "tag-14",
    "src": "sfx/tok.wav",
    "fromFrame": 360,
    "durationFrames": 3,
    "volume": 0.28
  },
  {
    "id": "tag-15",
    "src": "sfx/tok.wav",
    "fromFrame": 387,
    "durationFrames": 3,
    "volume": 0.28
  },
  {
    "id": "tag-16",
    "src": "sfx/ding.wav",
    "fromFrame": 444,
    "durationFrames": 39,
    "volume": 0.12
  },
  {
    "id": "tag-17",
    "src": "sfx/swish.wav",
    "fromFrame": 509,
    "durationFrames": 7,
    "volume": 0.19
  },
  {
    "id": "tag-18",
    "src": "sfx/tick.wav",
    "fromFrame": 516,
    "durationFrames": 1,
    "volume": 0.28
  }
];
export const Sound=()=> <>
  <Audio src={staticFile("bgm.wav")}/>
  {[5,94,184,274,361,389,448,516,605].map((from,i)=>
    <Sequence from={from} key={from} durationInFrames={Math.min(60,660-from)}>
     <Audio src={staticFile('vo/V'+(i+1)+'.wav')} volume={.84}/>
    </Sequence>)}
  <SfxTrack cues={cues} sourceFps={30}/>
</>;

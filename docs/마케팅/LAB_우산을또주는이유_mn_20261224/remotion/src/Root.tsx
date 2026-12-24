import React from 'react';
import {Composition} from 'remotion';
import './lib/fonts';
import {Rain} from './m137/Rain';
export const RemotionRoot:React.FC=()=> <>
  <Composition id="rain-scene" component={Rain} defaultProps={{scene:true,proof:false}} durationInFrames={153} fps={30} width={1080} height={1920}/>
  <Composition id="rain" component={Rain} defaultProps={{scene:false,proof:false}} durationInFrames={600} fps={30} width={1080} height={1920}/>
  <Composition id="check-rain" component={Rain} defaultProps={{scene:false,proof:true}} durationInFrames={600} fps={30} width={1080} height={1920}/>
</>;

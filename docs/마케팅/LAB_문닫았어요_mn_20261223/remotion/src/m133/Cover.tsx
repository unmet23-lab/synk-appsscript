import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {KO, EN} from '../lib/fonts';

export const Cover: React.FC = () => <AbsoluteFill style={{backgroundColor:'#2b1914'}}>
  <Img src={staticFile('proof/s5.jpg')} style={{width:'100%',height:'100%'}}/>
  <div style={{position:'absolute',top:299,left:100,width:865,transform:'rotate(-2.5deg)',filter:'drop-shadow(0 12px 13px rgba(25,9,2,.42))'}}>
    <div style={{borderRadius:32,background:'#fff4d9',padding:'26px 12px',textAlign:'center',boxShadow:'inset 0 0 0 8px #502b1b, inset 0 0 0 15px #f5c27e',color:'#361d15'}}>
      <div style={{fontFamily:KO,fontWeight:950,fontSize:115,letterSpacing:-5,lineHeight:1.05}}>문 닫았어요<span style={{color:'#bd3c22'}}>?</span></div>
      <div style={{fontFamily:EN,fontWeight:800,fontSize:54,lineHeight:1.25,marginTop:5}}>Хаалга нь нээлттэй байхад?</div>
    </div>
  </div>
</AbsoluteFill>;

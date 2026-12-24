'use strict';
// 손님께 보내는 글에는 날짜와 시각을 말하는 대로 적는다: 2026-12-24 14:00은 12월 24일 목요일 오후 2시, 15:30까지면 「오후 2시부터 3시 30분까지」다.
// 메일을 읽는 쪽과 영업 쪽이 모두 쓴다. 다른 모듈을 부르지 않아야 두 쪽이 서로를 부르게 되어도 빈 함수를 받지 않는다
const half=t=>t<'12:00'?'오전 ':'오후 ';
const hour=t=>(Number(t.slice(0,2))%12||12)+'시'+(t.endsWith(':00')?'':' '+Number(t.slice(3))+'분');
const whenKo=(day,time)=>Number(day.slice(5,7))+'월 '+Number(day.slice(8,10))+'일 '+'일월화수목금토'[new Date(day+'T00:00:00Z').getUTCDay()]+'요일 '+half(time)+hour(time);
const spanKo=(day,from,to)=>whenKo(day,from)+'부터 '+(half(from)===half(to)?'':half(to))+hour(to)+'까지';

module.exports={whenKo,spanKo};

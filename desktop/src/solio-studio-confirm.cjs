'use strict';
const {createHash}=require('node:crypto');
const url='https://synk.im/shift/solio/confirm/#';
function encode(o){
  const {id,version,item,count,date,time,amount,terms,image,expires,price,rate}=o;
  return Buffer.from(JSON.stringify({id,version,item,count,date,time,amount,terms,image,expires,price,rate})).toString('base64url');
}
function makeLink(o){
  const data=encode(o);
  if(data.length>3000)throw Error('공개 조건이나 주소가 너무 깁니다.');
  return url+data;
}
function readReply(o,text,now){
  if(now>=o.expires)throw Error('회신 기한이 지났습니다. 다시 견적을 확인해 주세요.');
  const mark=createHash('sha256').update(encode(o)).digest('hex').slice(0,32);
  const m=typeof text==='string'&&text.length<1500&&/^솔리오 (조건 확인|수정 요청) ([a-f0-9]{16}) (\d+)판\n([a-f0-9]{32})(?:\n내 요청[ \u00a0]+(.{1,400}))?$/.exec(text.trim().replace(/\r\n/g,'\n'));
  if(!m||m[2]!==o.id||m[3]!==String(o.version)||m[4]!==mark||(m[1]==='수정 요청')!==!!m[5]?.trim())
    throw Error('이 견적의 최신 회신과 맞지 않습니다. 원래 대화에서 회신 전체를 다시 복사하세요.');
  return {status:m[1]==='조건 확인'?'confirmed':'change',message:m[5]||''};
}
module.exports={makeLink,readReply};

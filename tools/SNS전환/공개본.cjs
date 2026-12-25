'use strict';
// 공개본에서 관측 부분만 확장한다. 판이 달라져 위치가 불명확하면 쓰지 않는다.
const fs=require('node:fs'),path=require('node:path');
const {source,observers,ads}=require('./관측.cjs');
const yt=require('../유튜브편성확인.cjs'),sns=require('../SNS편성확인.cjs');
const keys=[...Object.keys(yt.groupOf),...Object.keys(sns.groupOf)];
const tags=keys.flatMap(k=>[k,'p-'+k]).concat('p-igshift','topik4-p-lab-facebook');
const names=[...tags,...ads];
const files=['assets/v10/visit-count.js','id/dist/app.js','ai/book/book.mjs','reserve/app.js','reserve/path/app.mjs','ub/app.js','ai/owners/coach/app.js'];
function decorate(win,tag){
  if(!tag)return;
  function add(a){
    try{
      const u=new URL(a.href);
      if(u.protocol!=='https:'||u.origin!=='https://docs.google.com'||u.pathname!=='/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/viewform')return;
      const field='entry.1372278933',before=u.searchParams.get(field)||'';
      if(before.includes('[SYNK SNS '))return;
      u.searchParams.set(field,(before?before+'\n':'')+'[SYNK SNS '+tag+']\n');
      a.href=u.href;
    }catch{}
  }
  const doc=win.document;
  for(const a of doc.querySelectorAll('a[href*="docs.google.com/forms/"]'))add(a);
  doc.addEventListener('click',e=>{const a=e.target?.closest?.('a[href*="docs.google.com/forms/"]');if(a)add(a)},true);
}
const notice='privacy/index.html';
function build(input,publicKey){
 if(!publicKey?.n||publicKey.kty!=='RSA'||!publicKey.e)throw Error('대조용 공개 키 필요');
 const out={...input};
 const replace=(file,find,repl)=>{
   const parts=out[file].split(find);
   if(parts.length!==2)throw Error('확인 필요 '+file+' '+find.slice(0,38));
   out[file]=parts.join(repl);
 };
 const [visit,id,book,reserve,pathReserve,ub,coach]=files;
 const action=input[visit].match(/action: '(https:\/\/docs.google.com\/forms\/d\/e\/[a-zA-Z0-9_-]+\/formResponse)'/)?.[1];
 if(!action||!input[visit].includes("record: 'entry.1246660192'")||!input[visit].includes('export function counting(win, doc = {})')||!input[book].includes('const order = (json && json.order) || {};'))throw Error('집계 대상 확인');
 const init='function snsOrigin1219(mode,win){try{return ('+source.toString()+')(win||window,'+JSON.stringify(names)+',mode)}catch{return ""}}\n';
 const reader=init+'const snsCapture1219=('+observers.toString()+')(globalThis.window,()=>snsOrigin1219("read"),'+JSON.stringify({action,record:'entry.1246660192',publicKey:{kty:'RSA',n:publicKey.n,e:publicKey.e}})+');\n';
 for(const f of files)if(input[f].includes('snsOrigin1219'))throw Error('이미 적용됨 '+f);
 out[visit]+='\n'+init+'if(typeof window!=="undefined")try{const init=()=>{if(counting(window,document))('+decorate.toString()+')(window,snsOrigin1219("land"))};if(document.prerendering)document.addEventListener("prerenderingchange",init,{once:true});else init()}catch{}\n';
 // 기존 확인 분기와 반환값을 유지한다. SDK에는 가짜 클릭이나 식별자를 주지 않는다.
 const landing='try{if(new URL(window.location.href).searchParams.has("from"))snsOrigin1219("land")}catch{}\n';
 out[id]=reader+landing+out[id];
 replace(id,'function rememberEmail(result,startedAt){remembering=','function rememberEmail(result,startedAt){snsCapture1219.email(result,startedAt);remembering=');
 replace(id,'async function confirmedUser(user){if(running)','async function confirmedUser(user){void snsCapture1219.verified(user);if(running)');
 replace(id,'async function googleCompleted(result){try{','async function googleCompleted(result){void snsCapture1219.google(result);try{');
 out[book]=reader+landing+out[book];
 const statement='const made = parseOrderResponse(await deps.client.createOrder(body));';
 replace(book,statement,statement+'\n  void snsCapture1219.order(made.order);');
 for(const f of [reserve,ub,pathReserve,coach]){
   out[f]+='\n'+init;
   if(f===coach){
     out[f]=landing+out[f];
     const line="hid('entry.1372278933', sum)";
     replace(f,line,"hid('entry.1372278933', sum + (snsOrigin1219('read') ? '\\n[SYNK SNS '+snsOrigin1219('read')+']' : ''))");
   }else{
     const field=f===pathReserve?'fromKey(win.location.search)':'fromKey(location.search)';
     replace(f,'from: '+field+',',"from: snsOrigin1219('land'"+(f===pathReserve?',win':'')+") || "+field+',');
   }
 }
 replace(notice,'<p id="site-visits">','<p id="sns-outcomes"><strong>SNS 유입 통계(2026년 12월 19일부터)</strong> SNS 링크나 광고를 따라오면 같은 탭에서 최대 24시간 동안 계정이나 광고의 이름과 링크 위치를 기억합니다. 이 탭에는 중복을 확인하는 값과 이메일 가입을 대조하는 임시 값도 남습니다. 문의나 신청을 보내면 접수 내용에 출처가 표시될 수 있습니다. 가입이 완료되거나 서점 주문을 접수하면 출처, 사건 종류와 중복 확인용 임의 값 또는 암호화된 주문 대조값을 아래 방문 통계와 같은 Google Forms로 전송합니다. SYNK는 접수 내역과 주문 원장에서 상담일, 결제 및 환불을 확인해 채널별 실적을 합산하고 다음 콘텐츠를 정합니다. 통계로 이름, 이메일, 주문번호 원문을 보내지 않습니다. 아래 통계 끄기 설정과 보관 원칙을 적용합니다.</p>\n    <p id="site-visits">');
 replace(notice,'<p id="site-visits-en">','<p id="sns-outcomes-en"><strong>Social referrals (from December 19, 2026)</strong> We remember the social account or ad name and link placement in this tab for up to 24 hours. The tab also holds temporary values for matching email registration and preventing duplicates. Your form submission may include its source. For completed sign-ups and book orders we send the source, event type and a random value or an encrypted order match to the same Google Forms service described below. We use our inquiry and order records to count consultations, payments and refunds by channel and plan content. Analytics events exclude names, email addresses and raw order numbers. The opt-out and retention rules below apply.</p>\n    <p id="site-visits-en">');
 return out;
}
// 이미 덧댄 공개본은 기억할 이름 목록만 새로 적는다. 목록을 하나로 찾지 못하거나 있던 이름이 빠지면 쓰지 않는다.
function relist(file,text){
 const parts=text.split(/(?<=\)\(win\|\|window,)(\[[^\]]*\])(?=,mode\)\}catch\{return ""\}\})/);
 if(parts.length!==3)throw Error('확인 필요 '+file+' 이름 목록');
 if(JSON.parse(parts[1]).some(k=>!names.includes(k)))throw Error('빠지는 이름 있음 '+file);
 return parts[0]+JSON.stringify(names)+parts[2];
}
if(require.main===module){
 const listOnly=process.argv[2]==='--목록',[src,dest,key]=process.argv.slice(listOnly?3:2);
 if(!src||!dest||path.resolve(src)===path.resolve(dest))throw Error('원본과 별도 후보 폴더 지정');
 const input=Object.fromEntries((listOnly?files:[...files,notice]).map(f=>[f,fs.readFileSync(path.join(src,f),'utf8')]));
 const out=listOnly?Object.fromEntries(files.map(f=>[f,relist(f,input[f])])):
  build(input,require('node:crypto').createPublicKey(fs.readFileSync(key)).export({format:'jwk'}));
 for(const file of Object.keys(input)){
   const target=path.join(dest,file);fs.mkdirSync(path.dirname(target),{recursive:true});
   fs.writeFileSync(target,out[file]);
 }
}
module.exports={decorate,build,relist,files,tags,ads,notice};

'use strict';
// 같은 탭에서만 동작하는 독립적인 관측기. 가입과 주문 처리는 이 결과를 읽거나 기다리지 않는다.
function source(win, accounts, mode, at = Date.now()) {
  try {
    const u=new URL(win.location.href), s=win.sessionStorage, key='synk.sns.source.1';
    if(u.origin!=='https://synk.im')return '';
    const v=u.searchParams.get('from')||u.searchParams.get('utm_source')||'';
    const clear=()=>{s.removeItem(key);return ''};
    if(win.navigator?.webdriver||win.navigator?.globalPrivacyControl||win.document?.prerendering||
       /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pagespeed/i.test(win.navigator?.userAgent||'')||
       u.searchParams.get('nocount')==='1'||win.localStorage.getItem('synk.count.off')==='1'||
       s.getItem('synk.visit.skip')==='1'||['qa','self','launch-check'].includes(v))return clear();
    const match=accounts.includes(v);
    if(mode==='land'){
      if(match)s.setItem(key,JSON.stringify({v,at}));
      else if(v||u.searchParams.has('synk_ref')||(win.document?.referrer&&new URL(win.document.referrer).origin!==u.origin))return clear();
    }
    const saved=JSON.parse(s.getItem(key)||'null');
    if(!saved||!accounts.includes(saved.v)||!Number.isSafeInteger(saved.at)||saved.at>at||at-saved.at>=86400000)return clear();
    return saved.v;
  }catch{return ''}
}
function observers(win, get, form) {
  const send=async(kind,tag,proof)=>{
    try{
      if(!tag||!proof||!/^[a-f0-9]{64}$/.test(proof))return;
      const key='synk.sns.'+kind+'.'+proof;
      const s=win.sessionStorage;
      if(s.getItem(key))return;
      let token=proof;
      if(kind==='order'){
        const alg={name:'RSA-OAEP',hash:'SHA-256'};
        const pub=await win.crypto.subtle.importKey('jwk',form.publicKey,alg,false,['encrypt']);
        const cipher=await win.crypto.subtle.encrypt({name:alg.name},pub,new TextEncoder().encode(proof+'|'+tag));
        token=btoa(String.fromCharCode(...new Uint8Array(cipher)));
      }
      if(s.getItem(key)||get()!==tag)return;
      const body=new URLSearchParams({[form.record]:JSON.stringify({판:'sns-v1',경로:tag,종류:kind,증거:token})});
      s.setItem(key,'1');
      win.fetch(form.action,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',mode:'no-cors',keepalive:true,body}).catch(()=>{try{s.removeItem(key)}catch{}});
    }catch{}
  };
  async function digest(input){
    const bytes=await win.crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
    return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  }
  let pending=Promise.resolve();
  const emailKey='synk.sns.await.1';
  async function prepare(result,start){
    try{
      const u=result?.data?.user,tag=get(),at=Date.parse(u?.created_at);
      if(!tag||!Number.isFinite(start)||!Number.isFinite(at)||at<start-300000||at>Date.now()+300000||
         result.error||!u.id||!u.identities?.some(i=>i.provider==='email'))return;
      const nonce=win.crypto.randomUUID(),check=await digest(nonce+'\n'+u.id+'\n'+u.created_at);
      win.sessionStorage.setItem(emailKey,JSON.stringify({tag,check,nonce}));
    }catch{}
  }
  return {
    email(result,start){pending=prepare(result,start)},
    async verified(u){
      try{
        await pending;
        const s=win.sessionStorage,r=JSON.parse(s.getItem(emailKey)||'null');
        if(!r||!u?.id||!Number.isFinite(Date.parse(u.email_confirmed_at))||u.is_anonymous===true||
           !u.identities?.some(i=>i.provider==='email')||await digest(r.nonce+'\n'+u.id+'\n'+u.created_at)!==r.check)return;
        s.removeItem(emailKey);
        if(get()===r.tag)send('signup',r.tag,await digest(r.nonce));
      }catch{}
    },
    async google(result){
      try{
        const tag=get();
        if(tag&&result?.ok===true&&result.account?.status==='active'&&result.registration?.version==='google-registration-1'){
          const k='synk.sns.google.1';
          if(win.sessionStorage.getItem(k))return;
          win.sessionStorage.setItem(k,'1');
          send('signup',tag,await digest(win.crypto.randomUUID()));
        }
      }catch{}
    },
    // 생성 시점의 출처만 저장한다. 결제 여부는 내부 원장의 PAID와 환불 상태로만 판정한다.
    async order(order){
      try{
        const tag=get();
        if(!tag||!/^SYNK-\d{6}-[A-Z0-9]{6}$/.test(order?.orderId)||!Number.isFinite(Date.parse(order.createdAt))||
           Math.abs(Date.now()-Date.parse(order.createdAt))>300000)return;
        await send('order',tag,await digest('book-v1\n'+order.orderId+'\n'+order.createdAt));
      }catch{}
    }
  };
}
// 돈을 내는 광고의 이름. 문의에는 남기지만 계정이 아니라서 계정별 집계에는 넣지 않는다.
const ads=['ig-ad-pulse-reels','ig-ad-pulse-feed','ig-ad-pulse-story','yt-ad-pulse-shorts','ig-ad-book-reels','ig-ad-book-feed','ig-ad-book-story','yt-ad-book-shorts'];
module.exports={source,observers,ads};

'use strict';
const http=require('node:http');
const crypto=require('node:crypto');
const {createAgendaStorage}=require('./solio-agenda-store.cjs');
const {readMailClients}=require('./office-mail-vault.cjs');
const {createLogin,fail,sha256}=require('./solio-member-file.cjs');
const BASE='https://www.googleapis.com/calendar/v3';
const TOKEN='https://oauth2.googleapis.com/token';
const FREE='https://www.googleapis.com/auth/calendar.freebusy';
const OWN='https://www.googleapis.com/auth/calendar.app.created';
const rand=()=>crypto.randomBytes(32).toString('base64url');
const validId=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
const millis=t=>Date.parse(t);
const iso=t=>new Date(t).toISOString();
const scopes=s=>new Set(String(s||'').split(' '));
const binding=g=>g?.calendar?sha256(g.sub+'\n'+g.calendar):'';
const demand=(ok,code='CAL_RESPONSE')=>{if(!ok)throw fail(code);};
const goodTime=t=>Number.isSafeInteger(t)&&t>0&&t<8640000000000000;
const tagOk=x=>typeof x==='string'&&/^"[^"\s]{1,256}"$/.test(x);

async function authorize(client,write,open,signal,check,loginHint){
  const verifier=rand(),state=rand(),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
  const server=http.createServer({maxHeaderSize:8192,requestTimeout:10000});
  let redirect,timer,settled=false,abort;
  try{
    const code=await new Promise((resolve,reject)=>{
      const end=(err,value)=>{if(settled)return;settled=true;if(err)reject(err);else resolve(value);};
      abort=()=>end(fail('CAL_CANCELLED'));
      signal.addEventListener('abort',abort,{once:true});
      timer=setTimeout(abort,300000);
      server.on('error',()=>end(fail('CAL_LOCAL')));
      server.on('request',(req,res)=>{
        res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','text/plain; charset=utf-8');
        res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'");
        const bad=()=>{res.statusCode=400;res.end('요청을 확인할 수 없습니다.');};
        if(settled||!redirect||req.method!=='GET'||req.headers.host!==redirect.host||!req.url.startsWith('/?'))return bad();
        const q=new URL(req.url,redirect).searchParams;
        if(q.getAll('state').length!==1||q.get('state')!==state)return bad();
        if(q.has('error')){res.end('캘린더 연결이 취소되었습니다.');abort();return;}
        if(q.getAll('code').length!==1||!q.get('code'))return bad();
        res.end('Google 확인이 끝났습니다. 솔리오에서 연결 결과를 확인하세요.');
        end(null,q.get('code'));
      });
      server.listen(0,'127.0.0.1',async()=>{
        if(settled)return;
        redirect=new URL('http://127.0.0.1:'+server.address().port+'/');
        const params=new URLSearchParams({client_id:client.id,redirect_uri:redirect.href,response_type:'code',state,
          code_challenge:challenge,code_challenge_method:'S256',access_type:'offline',prompt:'consent',
          scope:['openid','email',FREE,...(write?[OWN]:[])].join(' ')});
        if(loginHint)params.set('login_hint',loginHint);
        try{check();await open('https://accounts.google.com/o/oauth2/v2/auth?'+params);}
        catch{end(fail('CAL_BROWSER'));}
      });
    });
    check();return {code,code_verifier:verifier,redirect_uri:redirect.href,grant_type:'authorization_code'};
  }finally{
    clearTimeout(timer);signal.removeEventListener('abort',abort);
    server.close();server.closeAllConnections?.();
  }
}
function createCalendar({userData,getAuthState,safeStorage,openExternal,fetch=globalThis.fetch,readClients=readMailClients,
  store=createAgendaStorage(userData,safeStorage),now=Date.now}){
  const login=createLogin(getAuthState), active=new Set();
  let epoch=0,cache=null,linking=false,consent=null;
  function close(){epoch++;cache=null;for(const controller of active)controller.abort();}
  async function run(account,work,isConsent=false){
    const held=login.login(),generation=epoch,controller=new AbortController();
    const alive=()=>held&&login.matches(held,account)&&login.same(held)&&epoch===generation&&!controller.signal.aborted;
    const check=()=>demand(alive(),'AUTH_CHANGED');
    check();active.add(controller);if(isConsent)consent=controller;
    try{
      const client=(await readClients()).gmail;
      const grant=await store.read(held.id,'company','grant');check();
      const configured=!!client?.id;
      const connected=!!(configured&&grant?.client===client.id&&grant.refresh&&grant.sub);
      const status=g=>({configured,connected:!!g,write:!!g?.calendar,email:g?.email||'',binding:binding(g)});
      const save=async g=>{check();await store.write(held.id,'company',g,alive,'grant');check();cache=null;};
      async function request(url,init={}){
        check();
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(18000)]);
        let response,data;
        try{
          response=await fetch(url,{...init,redirect:'error',signal});
          data=response.status===204?{}:await response.json();
        }catch{check();throw fail('CAL_NETWORK');}
        check();
        if(!response.ok){
          if(data?.error?.errors?.some?.(x=>x.reason==='accessNotConfigured'))throw fail('CAL_DISABLED');
          const code=({401:'CAL_RECONNECT',403:'CAL_PERMISSION',404:'CAL_NOT_FOUND',409:'CAL_CONFLICT',410:'CAL_GONE',412:'CAL_CONFLICT'})[response.status]||
            (data?.error==='invalid_grant'?'CAL_RECONNECT':'CAL_NETWORK');
          throw fail(code);
        }
        demand(data&&typeof data==='object');return data;
      }
      async function token(fields){
        demand(configured,'CAL_CONFIG');
        const form=new URLSearchParams({client_id:client.id,...fields});
        if(client.secret)form.set('client_secret',client.secret);
        const t=await request(TOKEN,{method:'POST',body:form});
        demand(typeof t.access_token==='string'&&t.access_token,'CAL_RECONNECT');
        return t;
      }
      async function api(access,suffix,{method='GET',body,etag}={}){
        const headers={Authorization:'Bearer '+access};
        if(body)headers['Content-Type']='application/json';
        if(etag)headers['If-Match']=etag;
        return request(BASE+suffix,{headers,method,body:body?JSON.stringify(body):undefined});
      }
      async function connect({write=false}={}){
        demand(configured,'CAL_CONFIG');
        const hint=account.email||grant?.email;
        const fields=await authorize(client,write,openExternal,controller.signal,check,hint);
        const t=await token(fields),scope=scopes(t.scope);
        demand(t.refresh_token&&scope.has(FREE)&&(!write||scope.has(OWN)),'CAL_PERMISSION');
        const info=await request('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+t.access_token}});
        demand(typeof info.sub==='string'&&info.sub&&info.email_verified===true&&typeof info.email==='string','CAL_ACCOUNT');
        demand(!grant?.sub||grant.sub===info.sub,'CAL_ACCOUNT');
        if(hint)demand(info.email.toLowerCase()===hint.toLowerCase(),'CAL_ACCOUNT');
        const next={client:client.id,sub:info.sub,email:info.email,refresh:t.refresh_token,calendar:null};
        if(write){
          // 연결 해제 뒤에도 사본을 찾을 수 있게 같은 계정의 달력 번호만 보존한다.
          if(grant?.calendar||grant?.previous){
            const id=grant.calendar||grant.previous;
            try{
              const verified=await api(t.access_token,'/calendars/'+encodeURIComponent(id));
              demand(verified.id===id,'CAL_ACCOUNT');next.calendar=id;
            }catch(err){
              if(!['CAL_NOT_FOUND','CAL_GONE'].includes(err.code))throw err;
            }
          }
          if(!next.calendar){
            const result=await api(t.access_token,'/calendars',{method:'POST',body:{summary:'솔리오 업무 일정',timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}});
            demand(typeof result.id==='string'&&result.id);
            next.calendar=result.id;
          }
        }else if(grant?.calendar||grant?.previous)next.previous=grant.calendar||grant.previous;
        await save(next);return status(next);
      }
      const access=async()=>{
        demand(connected,'CAL_RECONNECT');
        if(cache?.owner===held.id&&cache.sub===grant.sub&&cache.until>now())return cache.access;
        const t=await token({grant_type:'refresh_token',refresh_token:grant.refresh});
        cache={owner:held.id,sub:grant.sub,until:now()+Math.max(0,(Number(t.expires_in)||60)-90)*1000,access:t.access_token};
        return t.access_token;
      };
      const remote=async(op,p)=>{
        demand(connected&&grant.calendar&&p.binding===binding(grant)&&validId(p.id),'CAL_ACCOUNT');
        const url='/calendars/'+encodeURIComponent(grant.calendar)+'/events',item=url+'/'+p.id;
        const auth=await access();
        function result(x){
          demand(x?.id===p.id&&x.extendedProperties?.private?.solioAgenda===p.id&&tagOk(x.etag),'CAL_CONFLICT');
          const start=millis(x.start?.dateTime),end=millis(x.end?.dateTime);
          demand(goodTime(start)&&goodTime(end)&&end>start,'CAL_CONFLICT');
          return {id:p.id,start,end,etag:x.etag};
        }
        async function inspect(){
          try{const x=await api(auth,item);return x.status==='cancelled'&&x.id===p.id?null:result(x);}
          catch(e){
            if(e.code==='CAL_NOT_FOUND'||e.code==='CAL_GONE'){
              // 구독 권한 자체가 끊긴 경우를 개별 사본 삭제로 오인하지 않는다.
              const c=await api(auth,'/calendars/'+encodeURIComponent(grant.calendar));demand(c.id===grant.calendar);return null;
            }
            throw e;
          }
        }
        if(op==='inspect')return inspect();
        if(op==='remove'){
          demand(tagOk(p.etag),'CAL_CONFLICT');
          const got=await inspect();if(!got)return true;
          demand(got.etag===p.etag,'CAL_CONFLICT');
          await api(auth,item+'?sendUpdates=none',{method:'DELETE',etag:p.etag});return true;
        }
        demand(goodTime(p.start)&&goodTime(p.end)&&p.end>p.start,'VALUE');
        const body={summary:'솔리오 업무 일정',start:{dateTime:iso(p.start)},end:{dateTime:iso(p.end)},extendedProperties:{private:{solioAgenda:p.id}}};
        if(p.etag){
          demand(tagOk(p.etag),'CAL_CONFLICT');
          const before=await inspect();demand(before?.etag===p.etag,'CAL_CONFLICT');
          return result(await api(auth,item+'?sendUpdates=none',{method:'PATCH',body,etag:p.etag}));
        }
        try{return result(await api(auth,url+'?sendUpdates=none',{method:'POST',body:{...body,id:p.id}}));}
        catch(e){
          if(!['CAL_CONFLICT','CAL_NETWORK'].includes(e.code))throw e;
          const old=await inspect();
          if(old?.start===p.start&&old.end===p.end)return old;
          throw e;
        }
      };
      const busy=async({from,to})=>{
        demand(goodTime(from)&&goodTime(to)&&from<to,'VALUE');
        const res=await api(await access(),'/freeBusy',{method:'POST',body:{timeMin:iso(from),timeMax:iso(to),items:[{id:'primary'}]}});
        const cal=res.calendars?.primary;
        demand(cal&&!cal.errors?.length&&Array.isArray(cal.busy),'CAL_BUSY');
        return cal.busy.map(item=>{
          const start=millis(item.start),end=millis(item.end);demand(goodTime(start)&&goodTime(end)&&end>start,'CAL_BUSY');
          return {start,end};
        });
      };
      const result=await work({status:()=>status(connected?grant:null),connect,busy,remote,
        disconnect:async()=>{if(grant)await save({sub:grant.sub,previous:grant.calendar||grant.previous||null});return status(null);}});
      check();return result;
    }finally{active.delete(controller);if(consent===controller)consent=null;}
  }
  return {
    status:a=>run(a,x=>x.status()),
    async connect(a,p){demand(!linking,'CAL_BUSY');linking=true;try{return await run(a,x=>x.connect(p),true);}finally{linking=false;}},
    stopConnect:()=>consent?.abort(),
    disconnect:a=>run(a,x=>x.disconnect()),busy:(a,p)=>run(a,x=>x.busy(p)),
    put:(a,p)=>run(a,x=>x.remote('put',p)),inspect:(a,p)=>run(a,x=>x.remote('inspect',p)),
    remove:(a,p)=>run(a,x=>x.remote('remove',p)),close
  };
}
module.exports={createCalendar};

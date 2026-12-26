'use strict';
// Device consent is separate from mailbox authorization. No global preferences,
// secrets or mail data are copied between members.
const {fs}=require('./write-guard.cjs');
const {createHash,randomUUID}=require('node:crypto');
const path=require('node:path');
const {secureAvailable}=require('./estimate-store.cjs');
const {readClientConfig,configPath}=require('./estimate-auth.cjs');
const digest=value=>createHash('sha256').update(value).digest('hex');
const hash=value=>digest(JSON.stringify(value));
const hex=/^[0-9a-f]{64}$/;
function accountsOf(boxes,client){
  if(!Array.isArray(boxes)||!boxes.length||boxes.some(b=>!b.id||!b.label||!b.provider))return null;
  return boxes.map(b=>[b.provider,b.id,b.label,client?.[b.provider]?.clientId||'']).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
// 12-24 전에 받은 동의. 가게 설정까지 묶여 있어 그 조건 그대로일 때만 쓴다. 새로 적지는 않는다
function signature(owner,boxes,shop,client){
  const accounts=accountsOf(boxes,client);
  return shop&&accounts?hash([owner,accounts,Object.keys(shop).sort().map(k=>[k,shop[k]])]):'';
}
// 메일 문의를 먼저 읽어 두겠다는 동의는 회원과 이은 메일함에만 묶인다. 가게 이름이나 가격을 고쳐도 이어지고, 메일함이 하나라도 바뀌면 다시 받는다
function mailSignature(owner,boxes,client){
  const accounts=accountsOf(boxes,client);
  return accounts?hash(['mail',owner,accounts]):'';
}
const agreed=(doc,owner,boxes,shop,client)=>[mailSignature(owner,boxes,client),signature(owner,boxes,shop,client)].some(id=>id&&id===doc?.id);
function parseClient(raw){
  const obj=JSON.parse(raw.replace(/^\uFEFF/,''));
  if(!obj||typeof obj!=='object'||Array.isArray(obj)||obj.web||obj.refresh_token||obj.access_token||obj.type||
     !!obj.gmail===!!obj.installed)throw Error('FORMAT');
  const row=obj.installed||obj.gmail;
  const clientId=obj.installed?row.client_id:row.clientId;
  const clientSecret=obj.installed?row.client_secret:row.clientSecret;
  if(typeof clientId!=='string'||!/^\d+-[A-Za-z0-9_-]{4,200}\.apps\.googleusercontent\.com$/.test(clientId)||
    typeof clientSecret!=='string'||!/^[\x21-\x7e]{4,512}$/.test(clientSecret))throw Error('FORMAT');
  return {clientId,clientSecret};
}
function deviceStore({userData,owner,safe,env=process.env}){
  if(typeof owner!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(owner))throw Error('OWNER');
  const parent=path.join(userData,'Estimate');
  const dir=path.join(parent,digest(owner));
  const file=k=>path.join(dir,'device-'+k+'.enc');
  const isFile=p=>{try{return fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
  function checkDir(create=false){
    for(const name of [parent,dir]){
      if(!isFile(name)&&create)fs.mkdirSync(name,{mode:0o700,recursive:true});
      const stat=isFile(name);
      if(stat&&(!stat.isDirectory()||stat.isSymbolicLink()))throw Error('DIR');
    }
  }
  function read(k){
    checkDir();
    const name=file(k),stat=isFile(name);if(!stat)return null;
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>131072||!secureAvailable(safe))throw Error('STORAGE');
    const doc=JSON.parse(safe.decryptString(fs.readFileSync(name)));
    if(doc.v!==1||doc.owner!==owner||doc.kind!==k)throw Error('SCOPE');
    return doc.data;
  }
  function put(k,data,onlyNew=false){
    if(!secureAvailable(safe))throw Error('STORAGE');
    const bytes=safe.encryptString(JSON.stringify({v:1,owner,kind:k,data}));
    if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>131072)throw Error('STORAGE');
    checkDir(true);
    const name=file(k),tmp=name+'.'+randomUUID()+'.tmp';
    try{
      fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600,flush:true});
      if(onlyNew)fs.linkSync(tmp,name);else fs.renameSync(tmp,name);
    }finally{try{fs.unlinkSync(tmp);}catch{}}
  }
  function revoke(){
    try{
      checkDir();
      if(isFile(file('stop'))||!isFile(file('watch')))return true;
      try{fs.unlinkSync(file('watch'));return true;}catch{}
      try{put('watch',null);return true;}catch{}
      fs.writeFileSync(file('stop'),'1',{mode:0o600,flag:'wx',flush:true});return true;
    }catch{return false;}
  }
  function remember(data){
    if(!data||!hex.test(data.id))throw Error('SCOPE');
    put('watch',data);
    if(isFile(file('stop')))fs.unlinkSync(file('stop'));
  }
  function consent(){
    checkDir();if(isFile(file('stop')))return null;
    const doc=read('watch');
    if(doc===null)return null;
    if(!hex.test(doc?.id)||!Array.isArray(doc.seen)||doc.seen.length>800||doc.seen.some(x=>!hex.test(x))||
       !Number.isSafeInteger(doc.since)||doc.since<1)throw Error('INVALID');
    return doc;
  }
  async function config(){
    const existing=await readClientConfig({filename:configPath(env,process.platform,userData)});
    if(existing.gmail||env.SYNK_ESTIMATE_MAIL_CONFIG)return existing;
    const gmail=read('client');
    if(gmail)existing.gmail=parseClient(JSON.stringify({gmail}));
    return existing;
  }
  async function canInstall(){
    if(!secureAvailable(safe)||env.SYNK_ESTIMATE_MAIL_CONFIG)return false;
    try{return !(await config()).gmail;}catch{return damaged();}
  }
  function damaged(){
    if(!secureAvailable(safe))return false;
    try{read('client');return false;}catch{
      checkDir();
      const st=isFile(file('client'));
      return !!st?.isFile()&&!st.isSymbolicLink();
    }
  }
  async function install(filename,valid){
    if(!valid()||!await canInstall()||!valid())return false;
    const stat=isFile(filename);
    if(!stat||!stat.isFile()||stat.isSymbolicLink()||stat.size<2||stat.size>32768)return false;
    const candidate=parseClient(fs.readFileSync(filename,'utf8'));
    if(!await canInstall()||!valid())return false;
    if(damaged()){
      if(!valid()||!revoke())return false;
      fs.renameSync(file('client'),file('client')+'.'+randomUUID()+'.unreadable');
    }
    put('client',candidate,true);
    return true;
  }
  async function office(){
    if(!env.LOCALAPPDATA||!path.isAbsolute(env.LOCALAPPDATA)||!await canInstall()||damaged())return null;
    const dir=path.join(env.LOCALAPPDATA,'synk','solio-office-dev','office-access');
    const {readGmailClientState,readMailClients}=require('./office-mail-vault.cjs');
    const checked=await readGmailClientState(dir);
    if(checked.status!=='present')return null;
    const {gmail}=await readMailClients(dir);
    if(!gmail||gmail.id!==checked.gmailClientId)return null;
    try{return parseClient(JSON.stringify({gmail:{clientId:gmail.id,clientSecret:gmail.secret}}));}catch{return null;}
  }
  async function useOffice(key,valid){
    const candidate=await office();
    if(!candidate||hash(candidate)!==key||!valid()||!await canInstall()||damaged()||!valid())return false;
    put('client',candidate,true);
    return true;
  }
  return {remember,consent,revoke,config,canInstall,damaged,install,useOffice,
    officeKey:async()=>{const candidate=await office();return candidate?hash(candidate):'';}};

}
module.exports={deviceStore,signature,mailSignature,agreed,hash,parseClient};

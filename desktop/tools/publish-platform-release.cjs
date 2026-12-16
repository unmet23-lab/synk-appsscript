'use strict';
// One publication transaction advances homepage downloads and the desktop feed.
// Build first. This command never rebuilds or replaces a published release asset.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const {validateManifest,compareVersion}=require(fs.existsSync(path.join(__dirname,'../src/platform-update.cjs'))?'../src/platform-update.cjs':'../source/src/platform-update.cjs');
// The feed is signed here, on the publisher's PC, with a key pinned in the app (update-signing.cjs).
const {signForPublication}=require('./update-signing.cjs');
const REPO='unmet23-lab/synk-policy', FEED='desktop/releases/preview.json';
const assert=(ok,message)=>{if(!ok)throw Error(message);};
// 원문 자리를 그대로 지키는 가벼운 HTML 토크나이저. 주석 · 선언 · script/style/textarea/title 속 글은 태그로 보지 않고,
// 따옴표 속 >도 값으로 읽으며, <template> 안의 토큰에는 inTemplate을 단다. 고칠 때는 토큰의 start/end로 원문을 자른다.
const RAWTEXT=new Set(['script','style','textarea','title']),SPACE=/[ \t\n\r\f]/;
function scanHtml(html){
  const tokens=[],n=html.length;let i=0,templateDepth=0;
  while(i<n){
    const lt=html.indexOf('<',i);if(lt<0)break;i=lt;
    if(html.startsWith('<!--',i)){const close=html.indexOf('-->',i+4);i=close<0?n:close+3;continue;}
    if(html[i+1]==='!'||html[i+1]==='?'){const close=html.indexOf('>',i+2);i=close<0?n:close+1;continue;}
    const closing=html[i+1]==='/',nameAt=i+(closing?2:1);
    const name=/^[A-Za-z][A-Za-z0-9:-]*/.exec(html.slice(nameAt,nameAt+64));
    if(!name){i++;continue;}
    const tag=name[0].toLowerCase();
    if(closing){
      const close=html.indexOf('>',nameAt);if(close<0)break;
      if(tag==='template'&&templateDepth>0)templateDepth--;
      tokens.push({type:'close',tag,start:lt,end:close+1,inTemplate:templateDepth>0});i=close+1;continue;
    }
    const attrs=new Map(),attrRanges=new Map();let j=nameAt+name[0].length,end=-1,selfClosing=false;
    while(j<n){
      while(j<n&&SPACE.test(html[j]))j++;
      if(j>=n)break;
      if(html[j]==='>'){end=j+1;break;}
      if(html[j]==='/'){if(html[j+1]==='>'){selfClosing=true;end=j+2;break;}j++;continue;}
      const nameStart=j;j++;// 첫 글자는 =이어도 이름에 넣는다(HTML 규약).
      while(j<n&&!/[ \t\n\r\f/>=]/.test(html[j]))j++;
      const attr=html.slice(nameStart,j).toLowerCase();let k=j;
      while(k<n&&SPACE.test(html[k]))k++;
      let value='';
      if(html[k]==='='){
        k++;while(k<n&&SPACE.test(html[k]))k++;
        if(html[k]==='"'||html[k]==="'"){const close=html.indexOf(html[k],k+1);value=html.slice(k+1,close<0?n:close);j=close<0?n:close+1;}
        else{const from=k;while(k<n&&!/[ \t\n\r\f>]/.test(html[k]))k++;value=html.slice(from,k);j=k;}
      }
      if(!attrs.has(attr)){attrs.set(attr,value);attrRanges.set(attr,[nameStart,j]);}
    }
    if(end<0)break;// 닫히지 않은 태그는 브라우저도 버린다.
    const token={type:'open',tag,attrs,attrRanges,start:lt,end,selfClosing,inTemplate:templateDepth>0};tokens.push(token);i=end;
    if(RAWTEXT.has(tag)){
      const closeTag=new RegExp('</'+tag+'(?=[\\s/>])','ig');closeTag.lastIndex=end;const found=closeTag.exec(html);
      const gt=found?html.indexOf('>',found.index):-1;
      token.closed=gt>=0;token.fullEnd=gt<0?n:gt+1;i=token.fullEnd;
    }else if(tag==='template'&&!selfClosing)templateDepth++;
  }
  return tokens;
}
const visibleOpen=(t,tag)=>t.type==='open'&&!t.inTemplate&&(!tag||t.tag===tag);
// 홈 소식 구역(id="now")의 여는 태그 자리와, 그 구역을 닫는 </section>(안쪽 <section>은 깊이로 건너뜀)의 자리. 닫히지 않으면 끝 자리는 -1이다.
const nowOf=source=>{
  const tokens=scanHtml(source),at=tokens.findIndex(t=>visibleOpen(t)&&t.attrs.get('id')==='now');if(at<0)return null;
  let depth=0;
  for(const t of tokens.slice(at+1)){if(t.inTemplate||t.tag!=='section')continue;if(t.type==='open'&&!t.selfClosing)depth++;else if(t.type==='close'){if(!depth)return [tokens[at].start,t.start];depth--;}}
  return [tokens[at].start,-1];
};
// 문서의 언어: 실제 <html> 여는 태그의 lang(주석 속 <html lang>은 읽지 않는다).
const docLang=html=>{const t=scanHtml(html).find(t=>visibleOpen(t,'html'));return (t?.attrs.get('lang')||'').trim().toLowerCase();};
// URL 속성값을 브라우저가 읽는 모양으로 맞춘다: 문자 참조를 풀고(WHATWG URL) 앞뒤 C0 제어 · 빈칸을 떼며 안쪽 탭 · 줄바꿈을 지운다.
const NAMED_REFS={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",tab:'\t',newline:'\n'};
const codePoint=n=>n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'�';
const normalizeUrlAttr=v=>String(v??'')
  .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|tab|newline));/gi,(all,dec,hex,name)=>dec?codePoint(Number(dec)):hex?codePoint(parseInt(hex,16)):NAMED_REFS[name.toLowerCase()])
  .replace(/^[\u0000- ]+|[\u0000- ]+$/g,'').replace(/[\t\n\r]/g,'');
const hasDownloadAnchor=(tokens,url)=>tokens.some(t=>visibleOpen(t,'a')&&normalizeUrlAttr(t.attrs.get('href'))===url);
// 속성값을 쪽 경로(relative) 기준으로 브라우저처럼(WHATWG URL) 풀어 synk.im 위의 주소로 본다.
const resolveSiteUrl=(raw,relative)=>{
  const value=normalizeUrlAttr(raw);if(!value)return null;
  try{return new URL(value,'https://synk.im/'+relative);}catch{return null;}
};
// 내 client.js: 같은 출처(synk.im, 기본 포트)의 /desktop/releases/client.js로 풀리는 태그만.
const isOwnClientScript=(t,relative)=>{
  if(!visibleOpen(t,'script'))return false;
  const u=resolveSiteUrl(t.attrs.get('src'),relative);
  return Boolean(u)&&(u.origin==='https://synk.im'||u.origin==='http://synk.im')&&u.pathname.toLowerCase()==='/desktop/releases/client.js';
};
// 사후 확인용: 출처 · 경로와 상관없이 client.js를 싣는 태그는 모두 센다.
const isAnyClientScript=(t,relative)=>{
  if(!visibleOpen(t,'script'))return false;
  const raw=normalizeUrlAttr(t.attrs.get('src'));
  if(/(?:^|\/)desktop\/releases\/client\.js(?:[?#]|$)/i.test(raw))return true;
  const u=resolveSiteUrl(raw,relative);
  return Boolean(u)&&/(?:^|\/)desktop\/releases\/client\.js$/i.test(u.pathname);
};
// 홈 소식 줄의 PC 앱 줄이 가리킬 수 있는 자리. 홈 안의 구역이거나 로케일에 맞는 내려받기 쪽이다.
const PLATFORM_NEWS_HREFS=new Set(['#platform-get','#platform','/shift/solio/#platform','/en/shift/#platform']);
// 첫 경로 조각이 실제 ISO 639-1 언어 코드(ja/, mn/, zh-cn/ …)인 폴더만 외국어 폴더다. pc/ · ai/ · go/처럼 언어가 아닌 두 글자와 ko/, SYNK ID의 id/는 아니다.
const LANG_NAMES=new Intl.DisplayNames(['en'],{type:'language',fallback:'none'});
function isForeignLocaleDir(p){
  const m=/^(([a-z]{2})(?:-(?:[a-z]{2}|hans|hant|latn|cyrl))?)\//.exec(String(p).toLowerCase());if(!m)return false;
  if(m[2]==='ko'||m[1]==='id')return false;
  try{return Boolean(LANG_NAMES.of(m[1]));}catch{return false;}
}
const json=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');};
// The public checkout holds site-repository content, and Windows looks for a bare program name in the working
// folder before PATH. So no tool runs there: children start in this folder with that lookup off, git gets -C,
// and gh always names its repository.
const childEnv={...process.env,NoDefaultCurrentDirectoryInExePath:'1'};
const run=(exe,args,cwd)=>cp.execFileSync(exe,exe==='git'&&cwd?['-C',cwd,...args]:args,{cwd:__dirname,env:childEnv,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],maxBuffer:16e6}).trim();
// Site files are read and written only as plain files inside the checkout, never through a link.
function safeTarget(root,relative){let at=root;for(const part of relative.split('/')){at=path.join(at,part);let stat=null;try{stat=fs.lstatSync(at);}catch(error){if(error.code!=='ENOENT')throw error;}if(stat?.isSymbolicLink())throw Error('Refusing a link in the public checkout: '+relative);}return at;}
async function sha(file){const h=crypto.createHash('sha256');for await(const c of fs.createReadStream(file))h.update(c);return h.digest('hex');}
async function verifyPublicArtifact(artifact){
  const result=await new Promise((resolve,reject)=>{
    const child=cp.spawn(process.platform==='win32'?'curl.exe':'curl',['--fail','--location','--silent','--show-error',artifact.url],{cwd:__dirname,env:childEnv,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const hash=crypto.createHash('sha256');let bytes=0,errors='';
    child.stdout.on('data',chunk=>{bytes+=chunk.length;hash.update(chunk);if(bytes>artifact.bytes)child.kill();});
    child.stderr.on('data',chunk=>{errors=(errors+chunk.toString()).slice(-2000);});child.on('error',reject);
    child.on('close',code=>{if(code!==0)reject(Error('Public download failed: '+errors));else resolve({bytes,sha256:hash.digest('hex')});});
  });
  assert(result.bytes===artifact.bytes&&result.sha256===artifact.sha256,'Public artifact does not match the release');
  return {...result,url:artifact.url};
}
function validateRelease(manifest,previous){
  const keys=manifest.artifacts?.map(a=>a.platform+'-'+a.arch).sort();
  assert(JSON.stringify(keys)===JSON.stringify(['darwin-arm64','darwin-x64','win32-x64']),'All three platform artifacts must be present before publication');
  for(const item of manifest.artifacts)validateManifest(manifest,{platform:item.platform,arch:item.arch,currentVersion:manifest.version,currentBuildId:manifest.buildId});
  if(previous){const difference=compareVersion(manifest.version,previous.version);assert(difference>0||difference===0&&JSON.stringify(manifest)===JSON.stringify(previous),'A version is immutable; increment it for any changed bytes');}
  const names=manifest.artifacts.map(a=>path.posix.basename(new URL(a.url).pathname));
  assert(new Set(names).size===names.length,'Duplicate asset filenames');
  for(const name of names)assert(name.includes('-'+manifest.version+'-'),'Filename version must match release');
  return names;
}
function updateSiteText(source,manifest){
  const byKey=Object.fromEntries(manifest.artifacts.map(a=>[a.platform+'-'+a.arch,a]));
  const artifactFor=name=>/-win-x64\.exe$/.test(name)?byKey['win32-x64']:/-mac-arm64\.dmg$/.test(name)?byKey['darwin-arm64']:/-mac-x64\.dmg$/.test(name)?byKey['darwin-x64']:null;
  let result=source.replace(/https:\/\/github\.com\/unmet23-lab\/synk-policy\/releases\/download\/platform-preview-[^/\s"'<>]+\/SYNK-Platform-Preview-[^\s"'<>]+?\.(?:exe|dmg)/g,old=>artifactFor(old)?.url||old);
  // 태그는 platform-preview-x.y.z까지만 읽는다(마크다운 링크의 닫는 괄호 · 문장 끝 마침표를 함께 먹지 않게, 2026-12-16 교차 검수 GA4).
  result=result.replace(/https:\/\/github\.com\/unmet23-lab\/synk-policy\/releases\/tag\/platform-preview-\d+\.\d+\.\d+/g,'https://github.com/'+REPO+'/releases/tag/'+manifest.releaseId);
  result=result.replace(/SYNK-Platform-Preview-\d+\.\d+\.\d+(?:-Signal)?-(?:win-x64\.exe|mac-(?:arm64|x64)\.dmg)/g,old=>{const a=artifactFor(old);return a?path.posix.basename(new URL(a.url).pathname):old;});
  result=result.replace(/SYNK-Platform-Preview-\d+\.\d+\.\d+ DMG/g,'SYNK-Platform-Preview-'+manifest.version+' DMG');
  result=result.replace(/Preview \d+\.\d+\.\d+/g,'Preview '+manifest.version);
  return result;
}
// 판을 낸 날(서울, publishedAt 기준). 홈 소식 줄의 PC 앱 줄과 바닥 기준일이 이 날을 따른다 —
// SYNK-website site-v10/platform-release.mjs의 platformReleaseDay와 같은 셈이라 원고를 다시 빌드해도 같은 날이 나온다.
function releaseDay(manifest){const t=Date.parse(manifest.publishedAt);assert(Number.isFinite(t),'Release publishedAt is missing');return new Date(t+9*36e5).toISOString().slice(0,10);}
const dayLabel=day=>day.replace(/-/g,'.');
// 홈 소식 줄(#now): PC 앱 줄(#platform-get)의 날짜를 판을 낸 날로 바꾸고, 그날보다 늦지 않은 첫 줄 앞(보통 맨 앞)으로 옮긴다.
// 펼친 줄 수와 「지난 소식 N」의 N은 그대로 둔다 — 빌드(site-v10/build.mjs)가 최신순으로 셋을 펼치고 나머지를 접는 모양을 지킨다.
// 소식 구역이 없거나(90일 · 3개 규칙으로 숨음) PC 앱 줄이 없으면 그대로 두고, 구역 모양이 빌드와 다르면 멈춘다.
function updateHomeNews(source,manifest){
  const day=releaseDay(manifest),now=nowOf(source);if(!now)return source;
  const [start,end]=now;assert(end>start,'Home news section is not closed');
  const section=source.slice(start,end),lists=[...section.matchAll(/<ol class="news">([\s\S]*?)<\/ol>/g)];
  const groups=lists.map(m=>m[1].match(/<li>[\s\S]*?<\/li>/g)||[]);
  lists.forEach((m,i)=>assert(groups[i].join('')===m[1],'Unexpected home news markup'));
  const items=groups.flat(),dated=li=>li.match(/<time datetime="(\d{4}-\d{2}-\d{2})">/)?.[1]||'';
  // 줄의 첫 보이는 <a>의 href로 PC 앱 줄을 찾는다(따옴표 · 빈칸 · 다른 속성과 상관없이).
  const index=items.findIndex(li=>{const a=scanHtml(li).find(t=>visibleOpen(t,'a'));return Boolean(a)&&PLATFORM_NEWS_HREFS.has(normalizeUrlAttr(a.attrs.get('href')));});if(index<0)return source;
  assert(dated(items[index]),'Platform news item has no date');
  const platform=items[index].replace(/<time datetime="\d{4}-\d{2}-\d{2}">[^<]*<\/time>/,`<time datetime="${day}">${dayLabel(day)}</time>`);
  const order=items.filter((_,i)=>i!==index);let at=order.findIndex(li=>dated(li)<=day);if(at<0)at=order.length;order.splice(at,0,platform);
  let offset=0,k=0;const next=groups.map(g=>order.slice(offset,offset+=g.length));
  return source.slice(0,start)+section.replace(/<ol class="news">[\s\S]*?<\/ol>/g,()=>'<ol class="news">'+next[k++].join('')+'</ol>')+source.slice(end);
}
// 바닥 「회사·사업 안내 기준일」은 홈 소식 줄의 가장 최근 날짜보다 앞설 수 없다(SYNK-website qa/news.test.mjs) — 판을 낸 날보다 앞서면 그날로 올리고, 뒤로는 돌리지 않는다.
function updateFooterDate(source,manifest){
  const day=releaseDay(manifest);
  return source.replace(/(<div class="foot-bottom">(?:(?!<\/div>)[\s\S])*?<time class="mono" datetime=")(\d{4}-\d{2}-\d{2})(">)[^<]*(<\/time>)/,(all,a,iso,b,c)=>iso<day?a+day+b+dayLabel(day)+c:all);
}
// 판 번호 줄이 사는 파일. planSite가 판을 낼 때 고치고, synk.im 공개(tools/공개.js)는 원고로 이 파일을 다시 올릴 때 alignVersionLines로 맞춘다.
const SITE_PAGES=['index.html','en/index.html',...['lab','shift','pulse','path','atlas','founder'].flatMap(name=>[name+'/index.html','en/'+name+'/index.html']),'shift/solio/index.html','mn/index.html'];
const SITE_TEXTS=['llms.txt','en/llms.txt','docs/platform.md','en/docs/platform.md'];
const KNOWLEDGE_FILES=['knowledge.json','en/knowledge.json'];
const VERSION_FILES=new Set([...SITE_PAGES,...SITE_TEXTS,...KNOWLEDGE_FILES]);
const HOME_PAGES=new Set(['index.html','en/index.html']);
// 내려받기 쪽은 이 네 곳에서만 찾는다. 다른 쪽(예: /mn/)에 링크 하나가 있어도 세 OS를 요구하지 않고 링크 글만 고친다.
const DOWNLOAD_CANDIDATES=new Set(['index.html','en/index.html','shift/solio/index.html','en/shift/index.html']);
// 실제 #platform 구역의 여는 태그에만 판 번호를 단다(있으면 그 속성만 바꾸고, 없으면 태그 끝 > 앞에 붙인다). 구역이 없으면 그대로 둔다.
function setPlatformVersion(source,version){
  const section=scanHtml(source).find(t=>visibleOpen(t,'section')&&t.attrs.get('id')==='platform');if(!section)return source;
  const attr='data-platform-version="'+version+'"',range=section.attrRanges.get('data-platform-version');
  if(range)return source.slice(0,range[0])+attr+source.slice(range[1]);
  const at=section.end-(section.selfClosing?2:1);return source.slice(0,at)+' '+attr+source.slice(at);
}
// 판 번호 줄만 이 판으로 맞춘다. 내려받기 주소 · 파일 이름 · 「Preview x.y.z」 글, 홈 소식의 PC 앱 줄, 내려받기 구역의 data-platform-version이다.
// planSite가 같은 파일에 하는 일 가운데 판에서 바로 나오는 것만 같은 함수로 하고, 바닥 기준일 · client.js 태그 · data-knowledge의 ?v= ·
// 끊긴 소식 링크는 건드리지 않는다. 원고로 쪽을 다시 올리는 공개가 그사이 나간 PC 앱 판을 되돌리지 않게 쓴다. 홈 소식 모양이 빌드와 다르면 planSite처럼 던진다.
function alignVersionLines(source,manifest,relative){
  if(!VERSION_FILES.has(relative))return source;
  let value=updateSiteText(source,manifest);
  if(HOME_PAGES.has(relative))value=updateHomeNews(value,manifest);
  if(DOWNLOAD_CANDIDATES.has(relative))value=setPlatformVersion(value,manifest.version);
  return value;
}
// 공개본에 쓸 파일을 쓰지 않고 만든다. 공개(release를 공개로 돌림) 전에 한 번 돌려 쪽 모양이 안 맞으면 release를 만들기 전에 멈춘다.
function planSite({publicDir,manifest,clientFile}){
  const writes=[];
  // Windows 체크아웃의 줄끝도 해시를 구하기 전에 공개본과 같은 LF로 맞춘다.
  const lf=value=>value.replace(/\r\n?/g,'\n');
  const read=relative=>{const file=safeTarget(publicDir,relative);if(fs.existsSync(file))return lf(fs.readFileSync(file,'utf8'));if(!fs.existsSync(path.join(publicDir,'.git')))return null;try{return lf(run('git',['show','HEAD:'+relative],publicDir)+'\n');}catch{return null;}};
  const put=(relative,value)=>writes.push({relative,value:lf(value)});
  put(FEED,JSON.stringify(manifest,null,2)+'\n');
  const client=lf(fs.readFileSync(clientFile,'utf8')),hash=crypto.createHash('sha256').update(client).digest('hex').slice(0,12);
  put('desktop/releases/client.js',client);
  const knowledgeHashes={};
  for(const relative of KNOWLEDGE_FILES){const before=read(relative);if(before===null)continue;const value=updateSiteText(before,manifest);knowledgeHashes[relative]=crypto.createHash('sha256').update(value).digest('hex').slice(0,12);put(relative,value);}
  const pages=SITE_PAGES;
  // 내려받기 구역은 국문 /shift/solio/, 영문 /en/shift/에 있다. 홈은 소식 줄만 고치고 client.js를 붙이지 않는다.
  const downloadPages=new Set();
  // 내 client.js 태그(따옴표 유무, 절대 주소, 태그 안 빈칸과 상관없이)를 뒤에서부터 원문 자리로 지운다. 태그 뒤 빈칸과 줄바꿈 하나도 함께 지운다.
  const removeOwnClient=(html,relative)=>{
    for(const t of scanHtml(html).filter(t=>isOwnClientScript(t,relative)).reverse()){
      assert(t.closed,'Unclosed client.js script tag');
      let to=t.fullEnd;while(html[to]===' '||html[to]==='\t')to++;if(html[to]==='\r')to++;if(html[to]==='\n')to++;
      html=html.slice(0,t.start)+html.slice(to);
    }
    return html;
  };
  const hasId=(tokens,id)=>tokens.some(t=>visibleOpen(t)&&t.attrs.get('id')===id);
  const hasAllDownloads=tokens=>manifest.artifacts.every(a=>hasDownloadAnchor(tokens,a.url));
  // 소식 구역이 닫히지 않았으면 글 끝까지를 구역으로 본다.
  const nowRange=source=>{const now=nowOf(source);return now&&[now[0],now[1]<0?source.length:now[1]];};
  // 홈 소식 구역(#now) 안의 PC 앱 소식 링크는 모두 실제로 내려받기 자리를 가리켜야 한다.
  // #platform-get · #platform은 홈이 내려받기 쪽이고 그 id가 있을 때만, 로케일에 맞는 /shift/solio/#platform · /en/shift/#platform은
  // 그 쪽이 실제로 id="platform"과 세 OS 링크를 모두 가질 때만 맞다. 다른 로케일의 주소는 늘 틀리다.
  const localeOf=relative=>{const english=relative==='en/index.html';return {shiftHref:english?'/en/shift/#platform':'/shift/solio/#platform',targetFile:english?'en/shift/index.html':'shift/solio/index.html'};};
  const targetReadyOf=(targetFile,readTarget)=>{const page=readTarget(targetFile);if(page===null)return false;const target=scanHtml(updateSiteText(page,manifest));return hasId(target,'platform')&&hasAllDownloads(target);};
  const isValidPlatformHref=(href,tokens,isDownloadPage,shiftHref,targetReady)=>{
    if(href==='#platform-get')return isDownloadPage&&hasId(tokens,'platform-get');
    if(href==='#platform')return isDownloadPage&&hasId(tokens,'platform');
    if(href===shiftHref)return targetReady;
    return false;
  };
  const brokenNewsLinks=(tokens,now,isDownloadPage,shiftHref,targetReady)=>tokens.filter(t=>{
    if(!visibleOpen(t,'a')||t.start<now[0]||t.end>now[1])return false;
    const href=normalizeUrlAttr(t.attrs.get('href'));
    return PLATFORM_NEWS_HREFS.has(href)&&!isValidPlatformHref(href,tokens,isDownloadPage,shiftHref,targetReady);
  });
  // 끊긴 소식 링크는 홈이 내려받기 쪽일 때 홈의 #platform, 없으면 #platform-get(isValidPlatformHref와 같은 순서)을 먼저, 아니면 대응 내려받기 쪽으로 고친다. 모두 없으면 멈춘다.
  // 고칠 때는 href 속성 자리만 바꿔 속성 순서 · 따옴표 · 빈칸과 상관없이 같은 결과를 낸다. 주석 · script · template 속 줄은 건드리지 않는다.
  // 끊긴 링크가 이미 옮겨 간 주소(/shift/solio/#platform 등)뿐이면 그 쪽이 내려받기를 잃은 것이라, 로케일 내려받기 확인이 먼저 원인을 말하도록 멈춤을 뒤로 미룬다.
  const deferredNewsErrors=[];
  const fixHomeNewsAnchor=(source,relative,isDownloadPage,readTarget)=>{
    const now=nowRange(source);if(!now)return source;
    const tokens=scanHtml(source),{shiftHref,targetFile}=localeOf(relative),targetReady=targetReadyOf(targetFile,readTarget);
    const broken=brokenNewsLinks(tokens,now,isDownloadPage,shiftHref,targetReady);
    if(!broken.length)return source;
    const preferredHref=isDownloadPage&&hasId(tokens,'platform')?'#platform'
      :isDownloadPage&&hasId(tokens,'platform-get')?'#platform-get'
      :targetReady?shiftHref:null;
    if(!preferredHref){
      const legacy=broken.some(t=>normalizeUrlAttr(t.attrs.get('href'))==='#platform-get');
      assert(!legacy,'Homepage news still links to removed #platform-get: '+relative);
      deferredNewsErrors.push('Homepage news links to missing platform downloads: '+relative);
      return null;
    }
    for(const t of broken.reverse()){const [from,to]=t.attrRanges.get('href');source=source.slice(0,from)+'href="'+preferredHref+'"'+source.slice(to);}
    return source;
  };
  for(const relative of [...pages,...SITE_TEXTS]){
    const before=read(relative);if(before===null)continue;
    let value=updateSiteText(before,manifest);
    value=value.replace(/(data-knowledge="\/)((?:en\/)?knowledge\.json)\?v=[a-f0-9]+/g,(all,start,file)=>knowledgeHashes[file]?start+file+'?v='+knowledgeHashes[file]:all);
    if(pages.includes(relative))value=updateFooterDate(value,manifest);
    const isHome=HOME_PAGES.has(relative);
    // 실제 <section id="platform">이 있으면 내려받기 쪽이다(세 OS 중 하나라도 빠지면 아래에서 멈춘다). 구역이 없으면 세 OS 링크가 모두 있어야 내려받기 쪽으로 본다.
    // 그래서 구역 없는 홈에 Windows 링크 하나만 남아도 내려받기 쪽으로 잘못 보고 멈추지 않는다. 주석 · template 속 구역과 링크는 세지 않는다.
    const tokens=scanHtml(value);
    const isDownloadPage=DOWNLOAD_CANDIDATES.has(relative)&&(tokens.some(t=>visibleOpen(t,'section')&&t.attrs.get('id')==='platform')||hasAllDownloads(tokens));
    let newsChecked=false;
    if(isHome){const fixed=fixHomeNewsAnchor(value,relative,isDownloadPage,read);newsChecked=fixed!==null;value=updateHomeNews(fixed??value,manifest);}
    if(isDownloadPage){
      value=setPlatformVersion(value,manifest.version);
      value=removeOwnClient(value,relative);
      // 주석 · script · template 속 </body>는 건너뛰고 실제로 닫는 마지막 </body> 바로 앞에만 붙인다.
      const body=scanHtml(value).filter(t=>t.type==='close'&&!t.inTemplate&&t.tag==='body').pop();
      assert(body,'Download page body missing: '+relative);
      value=value.slice(0,body.start)+'<script defer src="/desktop/releases/client.js?v='+hash+'"></script>\n'+value.slice(body.start);
      const shown=scanHtml(value);
      for(const artifact of manifest.artifacts)assert(hasDownloadAnchor(shown,artifact.url),relative+' is missing '+artifact.platform+' '+artifact.arch);
      downloadPages.add(relative);
    }else if(isHome){
      // 내려받기 구역이 빠진 홈에 남은 옛 client.js는 지운다.
      value=removeOwnClient(value,relative);
    }
    // 고친 뒤 모양을 다시 확인한다. 내려받기 쪽은 client.js를 꼭 한 번, 내려받기 쪽이 아닌 홈은 한 번도 싣지 않고,
    // 홈 소식 구역에는 실제 내려받기 자리를 가리키지 않는 PC 앱 소식 링크가 하나도 남지 않아야 한다.
    const after=scanHtml(value),clientRefs=after.filter(t=>isAnyClientScript(t,relative)).length;
    if(isDownloadPage)assert(clientRefs===1,'Download page must load client.js exactly once: '+relative);
    else if(isHome)assert(clientRefs===0,'Home without downloads still loads client.js: '+relative);
    if(isHome&&newsChecked){
      const now=nowRange(value),{shiftHref,targetFile}=localeOf(relative);
      assert(!now||!brokenNewsLinks(after,now,isDownloadPage,shiftHref,targetReadyOf(targetFile,read)).length,'Homepage news links to missing platform downloads: '+relative);
    }
    put(relative,value);
  }
  // 로케일마다 내려받기 쪽이 하나라도 남아 있어야 한다(실수로 구역이 통째로 빠지는 사고를 막는다).
  // 그 로케일의 쪽이 하나라도 있으면 내려받기 쪽 두 후보가 모두 사라진 경우에도 멈춘다.
  // pages 목록 밖의 쪽(예: en/help/index.html)도 세도록 공개본의 파일과, git 체크아웃이면 HEAD의 파일 목록까지 본다.
  const siteHtml=[];
  const walk=(dir,prefix)=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){if(entry.name==='.git'||entry.name==='node_modules')continue;const relative=prefix+entry.name;if(entry.isDirectory())walk(path.join(dir,entry.name),relative+'/');else if(entry.isFile()&&relative.endsWith('.html'))siteHtml.push(relative);}};
  walk(publicDir,'');
  if(fs.existsSync(path.join(publicDir,'.git'))){try{siteHtml.push(...run('git',['-c','core.quotepath=false','ls-tree','-r','--name-only','HEAD'],publicDir).split(/\r?\n/).filter(p=>p.endsWith('.html')));}catch{}}
  // 쪽의 로케일은 실제 <html lang>이 있으면 그것으로 정한다(주석 속 <html lang>은 읽지 않는다).
  // lang이 없으면 영문은 en/ 아래인 쪽, 국문은 en/ · mn/ 밖에서 pages 목록의 국문 자리이거나 실제 외국어 폴더(ja/ 등)가 아닌 쪽이다.
  // 글을 읽을 수 없는 쪽(HEAD에만 있고 읽기에 실패)도 버리지 않고 경로로 판정한다. 외국어 쪽의 「한국어」 언어 전환 링크로 국문을 잘못 세지 않도록 한글 유무는 보지 않는다.
  const koPages=new Set(pages.filter(p=>!p.startsWith('en/')&&p!=='mn/index.html'));
  const isLang=(lang,code)=>lang===code||lang.startsWith(code+'-');
  const inLocaleOf={
    ko:p=>{
      const html=read(p),lang=html===null?'':docLang(html);
      if(lang)return isLang(lang,'ko');
      if(p.startsWith('en/')||p.startsWith('mn/'))return false;
      return koPages.has(p)||!isForeignLocaleDir(p);
    },
    en:p=>{
      const html=read(p),lang=html===null?'':docLang(html);
      return lang?isLang(lang,'en'):p.startsWith('en/');
    },
  };
  const hasLocaleHtml=locale=>siteHtml.some(inLocaleOf[locale]);
  const present=pages.filter(relative=>read(relative)!==null);
  for(const [locale,candidates] of [['ko',['shift/solio/index.html','index.html']],['en',['en/shift/index.html','en/index.html']]]){
    if(!hasLocaleHtml(locale)&&!present.some(inLocaleOf[locale]))continue;
    assert(candidates.some(relative=>downloadPages.has(relative)),'No '+locale+' download page carries all three platform downloads');
  }
  assert(!deferredNewsErrors.length,deferredNewsErrors[0]);
  return writes;
}
function stageSite({publicDir,manifest,clientFile}){
  const changed=[];
  for(const {relative,value} of planSite({publicDir,manifest,clientFile})){const file=safeTarget(publicDir,relative);if(fs.existsSync(file)&&fs.readFileSync(file,'utf8')===value)continue;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value);changed.push(relative);}
  return changed;
}
async function verifyLocalFiles(manifest,directory,{remoteArtifacts=[]}={}){
  const files=[];for(const artifact of manifest.artifacts){const file=path.join(directory,path.posix.basename(new URL(artifact.url).pathname));
    if(!fs.existsSync(file)){const remote=remoteArtifacts.find(a=>a.name===path.basename(file));assert(remote?.size===artifact.bytes&&remote?.digest==='sha256:'+artifact.sha256,'Missing or unverified remote artifact '+path.basename(file));continue;}
    const stat=fs.lstatSync(file);assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.size===artifact.bytes,'Artifact size mismatch '+path.basename(file));assert(await sha(file)===artifact.sha256,'Artifact hash mismatch '+path.basename(file));files.push(file);}return files;
}
async function main(){
  const get=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
  for(const name of ['manifest','artifacts','public','client'])assert(get(name),'Missing --'+name+'=<path>');
  // Signing is deterministic, so a resumed --apply rebuilds the very feed it staged before.
  const manifest=signForPublication(JSON.parse(fs.readFileSync(get('manifest'),'utf8')),{keyFile:get('signing-key')}),publicDir=path.resolve(get('public')),artifactDir=path.resolve(get('artifacts'));
  // A program-like file at the checkout root would only matter to a bare-name lookup; refuse it anyway.
  const planted=fs.readdirSync(publicDir).filter(name=>/^(git|gh|curl)(\.(exe|com|bat|cmd|ps1))?$/i.test(name));assert(!planted.length,'Executable-looking file in the public checkout root: '+planted.join(','));
  const feed=safeTarget(publicDir,FEED);
  const previous=fs.existsSync(feed)?JSON.parse(fs.readFileSync(feed,'utf8')):run('git',['ls-tree','--name-only','HEAD','--',FEED],publicDir)?JSON.parse(run('git',['show','HEAD:'+FEED],publicDir)):null;
  const names=validateRelease(manifest,previous);
  const remoteArtifacts=process.argv.includes('--remote-artifacts')?JSON.parse(run('gh',['release','view',manifest.releaseId,'--repo',REPO,'--json','assets'],publicDir)).assets:[];
  const files=await verifyLocalFiles(manifest,artifactDir,{remoteArtifacts});
  assert(run('git',['status','--porcelain'],publicDir)==='','Use a clean public checkout; unrelated files must not be published');
  let head=run('git',['rev-parse','HEAD'],publicDir),remote=run('git',['ls-remote','origin','refs/heads/main'],publicDir).split(/\s/)[0];
  if(head!==remote&&process.argv.includes('--apply')){
    const receiptFile=path.join(artifactDir,'publication.json'),receipt=fs.existsSync(receiptFile)?JSON.parse(fs.readFileSync(receiptFile,'utf8')):null;
    assert(receipt?.siteCommitPending&&receipt.commit===head&&receipt.sourceCommit===remote&&receipt.releaseId===manifest.releaseId&&JSON.stringify(previous)===JSON.stringify(manifest),'Refresh the public checkout before publishing');
    run('git',['push','origin','HEAD:main'],publicDir);receipt.siteCommitPending=false;receipt.published=true;json(receiptFile,receipt);if(get('website'))json(path.join(path.resolve(get('website')),FEED),manifest);console.log(JSON.stringify(receipt));return;
  }
  assert(head===remote,'Refresh the public checkout before publishing');
  const report={ok:true,releaseId:manifest.releaseId,sourceCommit:head,artifacts:names,published:false};
  // 홈 · 소식 줄 · 바닥 기준일을 바꿀 수 있는지 release를 공개하기 전에 미리 만들어 본다(못 바꾸면 여기서 멈춘다).
  report.siteFiles=planSite({publicDir,manifest,clientFile:path.resolve(get('client'))}).length;
  if(!process.argv.includes('--apply')){console.log(JSON.stringify(report));return;}
  let release;try{release=JSON.parse(run('gh',['release','view',manifest.releaseId,'--repo',REPO,'--json','isDraft,assets,targetCommitish'],publicDir));}catch{
    run('gh',['release','create',manifest.releaseId,'--repo',REPO,'--target',head,'--draft','--prerelease','--title','SYNK Platform Preview '+manifest.version,'--notes','공통 배포: 홈페이지 다운로드와 PC 업데이트가 같은 설치 파일을 사용합니다. Preview는 정식 서명·공증 전입니다.'],publicDir);
    release={isDraft:true,assets:[]};
  }
  if(release.isDraft){
    for(const file of files){const old=release.assets.find(a=>a.name===path.basename(file));if(old){assert(old.size===fs.statSync(file).size&&old.digest==='sha256:'+await sha(file),'Existing draft asset differs; do not replace it');}else run('gh',['release','upload',manifest.releaseId,file,'--repo',REPO],publicDir);}
    const uploaded=JSON.parse(run('gh',['release','view',manifest.releaseId,'--repo',REPO,'--json','assets'],publicDir)).assets;
    for(const item of manifest.artifacts){const remote=uploaded.find(a=>a.name===path.posix.basename(new URL(item.url).pathname));assert(remote?.size===item.bytes&&remote?.digest==='sha256:'+item.sha256,'Uploaded release does not match manifest');}
    run('gh',['release','edit',manifest.releaseId,'--repo',REPO,'--draft=false'],publicDir);
  }
  // Read the public bytes, not just a successful upload response, before advancing links.
  report.publicArtifacts=await Promise.all(manifest.artifacts.map(verifyPublicArtifact));
  assert(run('git',['ls-remote','origin','refs/heads/main'],publicDir).split(/\s/)[0]===head,'Public site changed during upload; refresh before advancing feed');
  const changed=stageSite({publicDir,manifest,clientFile:path.resolve(get('client'))});
  if(changed.length){run('git',['add','--sparse','--',...changed],publicDir);run('git',['commit','-m','Publish unified Platform '+manifest.version+' downloads and update feed'],publicDir);report.commit=run('git',['rev-parse','HEAD'],publicDir);report.changed=changed;report.siteCommitPending=true;json(path.join(artifactDir,'publication.json'),report);run('git',['push','origin','HEAD:main'],publicDir);report.siteCommitPending=false;}
  report.published=true;report.commit=run('git',['rev-parse','HEAD'],publicDir);report.changed=changed;
  if(get('website'))json(path.join(path.resolve(get('website')),FEED),manifest);
  json(path.join(artifactDir,'publication.json'),report);console.log(JSON.stringify(report));
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={FEED,VERSION_FILES,validateRelease,updateSiteText,releaseDay,updateHomeNews,updateFooterDate,setPlatformVersion,alignVersionLines,planSite,stageSite,verifyLocalFiles,verifyPublicArtifact};

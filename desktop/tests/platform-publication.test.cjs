'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {validateRelease,updateSiteText,releaseDay,updateHomeNews,updateFooterDate,planSite,stageSite}=require('../tools/publish-platform-release.cjs');
const sample=()=>({schemaVersion:1,product:'platform',channel:'preview',version:'0.4.4',releaseId:'platform-preview-0.4.4',buildId:'20261014.1',publishedAt:'2026-10-14T00:00:00.000Z',artifacts:[['win32','x64','win','exe'],['darwin','arm64','mac','dmg'],['darwin','x64','mac','dmg']].map(([platform,arch,os,ext])=>({platform,arch,url:`https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-0.4.4/SYNK-Platform-Preview-0.4.4-Signal-${os}-${arch}.${ext}`,bytes:123,sha256:'a'.repeat(64),asarSHA256:'b'.repeat(64)}))});
test('publication requires every platform and never changes bytes under the same version',()=>{
 const release=sample();assert.equal(validateRelease(release).length,3);assert.doesNotThrow(()=>validateRelease(release,structuredClone(release)));
 const partial=sample();partial.artifacts.pop();assert.throws(()=>validateRelease(partial),/three/);
 const altered=sample();altered.artifacts[0].sha256='c'.repeat(64);assert.throws(()=>validateRelease(altered,release),/immutable/);
 const previous=sample();previous.version='0.4.5';assert.throws(()=>validateRelease(release,previous),/immutable/);
});
test('static links and update manifest advance together while unrelated content stays intact',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-site-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release=sample(),old=release.artifacts.map(a=>`<a href="${a.url.replaceAll('0.4.4','0.4.3')}">download</a>`).join('');
 const original=`<html><body>KEEP USER CONTENT ${old} Preview 0.4.3</body></html>`;
 fs.writeFileSync(path.join(directory,'index.html'),original);fs.mkdirSync(path.join(directory,'en'));fs.writeFileSync(path.join(directory,'en/index.html'),original);
 const client=path.join(directory,'input-client.js');fs.writeFileSync(client,'// fixed client\n');
 const changed=stageSite({publicDir:directory,manifest:release,clientFile:client});assert(changed.includes('desktop/releases/preview.json'));
 const page=fs.readFileSync(path.join(directory,'index.html'),'utf8');assert(page.includes('KEEP USER CONTENT'));assert(!page.includes('0.4.3'));assert.equal((page.match(/client\.js/g)||[]).length,1);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory,'desktop/releases/preview.json'))),release);
 assert.equal(stageSite({publicDir:directory,manifest:release,clientFile:client}).length,0);
});
test('unrelated release links remain unchanged',()=>{
 const other='https://github.com/unmet23-lab/synk-policy/releases/download/other/product.exe';assert.equal(updateSiteText(other,sample()),other);
});

test('CRLF checkout outputs LF before client and knowledge cache hashes, then stages identical bytes',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-lf-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release=sample(),links=release.artifacts.map(a=>`<a href="${a.url}">download</a>`).join('\r\n');
 const home=`<html>\r\n<body data-knowledge="/knowledge.json?v=deadbeef">${links}\r\nPreview 0.4.3\n</body></html>\r\n`;
 const downloadList=release.artifacts.map(a=>'[Download]('+a.url+')').join('\n');
 const previousListing=('Preview '+release.version+'\n'+downloadList+'\nKEEP\n').replaceAll(release.version,'0.4.3').replaceAll('\n','\r\n');
 for(const [file,value] of Object.entries({'index.html':home,'knowledge.json':'{\r\n "version":"Preview 0.4.3"\r\n}\r\n','llms.txt':previousListing,'docs/platform.md':'Preview 0.4.3\r\n'})){
  fs.mkdirSync(path.dirname(path.join(directory,file)),{recursive:true});fs.writeFileSync(path.join(directory,file),value);
 }
 const client=path.join(directory,'input-client.js');fs.writeFileSync(client,'// client\r\n// two\n');
 const writes=planSite({publicDir:directory,manifest:release,clientFile:client}),values=Object.fromEntries(writes.map(x=>[x.relative,x.value]));
 const hash=value=>require('node:crypto').createHash('sha256').update(value).digest('hex').slice(0,12);
 for(const {relative,value} of writes)assert(!value.includes('\r'),relative);
 assert(values['index.html'].includes('/knowledge.json?v='+hash(values['knowledge.json'])));
 assert(values['index.html'].includes('/desktop/releases/client.js?v='+hash(values['desktop/releases/client.js'])));
 assert.deepEqual(JSON.parse(values['desktop/releases/preview.json']),release);
 assert.equal(values['llms.txt'],'Preview '+release.version+'\n'+downloadList+'\nKEEP\n');
 stageSite({publicDir:directory,manifest:release,clientFile:client});
 for(const {relative,value} of writes)assert.equal(fs.readFileSync(path.join(directory,relative),'utf8'),value,relative);
 assert.equal(stageSite({publicDir:directory,manifest:release,clientFile:client}).length,0);
});
// 2026-11-08: 홈 소식 줄(#now)은 synk.im 빌드(SYNK-website site-v10/build.mjs)와 같은 모양 — 최신순 셋을 펼치고 나머지는 「지난 소식 N」 접이 안.
const li=(href,date,who,title)=>`<li><a href="${href}"><time datetime="${date}">${date.replace(/-/g,'.')}</time><span class="news-who"><i class="dot dot-synk" aria-hidden="true"></i>${who}</span><span class="news-what"><span class="news-title">${title}</span></span><span class="news-go" aria-hidden="true">→</span></a></li>`;
const pcLine=(date,version)=>`<li><a href="#platform-get"><time datetime="${date}">${date.replace(/-/g,'.')}</time><span class="news-who"><i class="dot dot-synk" aria-hidden="true"></i>플랫폼</span><span class="news-what"><span class="news-title">PC 앱 Preview ${version}</span></span><span class="news-go news-go-pf" aria-hidden="true"></span></a></li>`;
const homeNews=(open,rest)=>`<section class="duo-col duo-now reveal" id="now" aria-labelledby="now-title"><h2 class="h2" id="now-title"><span>최근에 새로 연 것</span></h2>
<ol class="news">${open.join('')}</ol>${rest.length?`
<details class="more news-more"><summary><span>지난 소식 <span class="news-more-n">${rest.length}</span></span></summary><ol class="news">${rest.join('')}</ol></details>`:''}
</section>`;
const footer=date=>`<footer class="foot"><div class="foot-bottom"><span>© 2026 SYNK.</span><span>hello@synk.im · 회사·사업 안내 기준일 <time class="mono" datetime="${date}">${date.replace(/-/g,'.')}</time></span></div></footer>`;
const newsOf=html=>{const s=html.slice(html.indexOf('id="now"'),html.indexOf('</section>',html.indexOf('id="now"')));const open=s.slice(0,s.indexOf('<details')<0?s.length:s.indexOf('<details'));
 const rows=part=>[...part.matchAll(/<li><a href="([^"]+)"><time datetime="([\d-]+)">([\d.]+)<\/time>[\s\S]*?<span class="news-title">([^<]+)<\/span>/g)].map(m=>[m[2],m[4]]);
 return {open:rows(open),rest:rows(s.slice(open.length)),more:s.match(/news-more-n">(\d+)</)?.[1]};};
const footDate=html=>html.match(/<time class="mono" datetime="([\d-]+)">([\d.]+)<\/time>/).slice(1);
test('a Platform release dates its home news line on the Seoul publishing day, moves it to the front and keeps the fold shape',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-news-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 // 11-09 15:30 UTC는 서울 11-10 00:30 — 소식 날짜는 서울 날짜다.
 const release={...sample(),publishedAt:'2026-11-09T15:30:00.000Z'},old=release.artifacts.map(a=>`<a href="${a.url.replaceAll('0.4.4','0.4.3')}">download</a>`).join('');
 // 옛 판(10-31)의 PC 앱 줄은 접이 안에 있고, 바닥 기준일은 11-06이다.
 const home=`<html><body>KEEP ${homeNews([li('/lab/#world','2026-11-05','LAB','WORLD 새 놀이'),li('/pulse/casting/','2026-11-03','PULSE','아이돌 두 팀'),li('#drama','2026-11-01','LAB','상황극 1화')],[pcLine('2026-10-31','0.4.3'),li('/pulse/casting/','2026-10-24','PULSE','한결'),li('/mn/','2026-10-22','SYNK','몽골어')])}<section id="platform"><span>Preview 0.4.3</span>${old}</section>${footer('2026-11-06')}</body></html>`;
 for(const page of ['index.html','en/index.html']){fs.mkdirSync(path.dirname(path.join(directory,page)),{recursive:true});fs.writeFileSync(path.join(directory,page),home);}
 for(const page of ['pulse/index.html','en/pulse/index.html','mn/index.html']){fs.mkdirSync(path.dirname(path.join(directory,page)),{recursive:true});fs.writeFileSync(path.join(directory,page),`<html><body>PAGE ${footer('2026-11-06')}</body></html>`);}
 const client=path.join(directory,'input-client.js');fs.writeFileSync(client,'// fixed client\n');
 const changed=stageSite({publicDir:directory,manifest:release,clientFile:client});
 for(const page of ['index.html','en/index.html']){
  const html=fs.readFileSync(path.join(directory,page),'utf8'),news=newsOf(html);
  assert.deepEqual(news.open,[['2026-11-10','PC 앱 Preview 0.4.4'],['2026-11-05','WORLD 새 놀이'],['2026-11-03','아이돌 두 팀']],page+': the new release line opens the list with the publishing day');
  assert.deepEqual(news.rest,[['2026-11-01','상황극 1화'],['2026-10-24','한결'],['2026-10-22','몽골어']],page+': the line it pushed out folds first, the rest keep their order');
  assert.equal(news.more,'3',page+': the fold count stays');
  assert(html.includes('<time datetime="2026-11-10">2026.11.10</time>'),page+': numbers-only label');
  assert(!html.includes('2026-10-31')&&!html.includes('2026.10.31'),page+': the old release date is gone');
  assert(html.includes('KEEP'));assert.deepEqual(footDate(html),['2026-11-10','2026.11.10'],page+': the footer date is not earlier than the newest news');
 }
 for(const page of ['pulse/index.html','en/pulse/index.html','mn/index.html']){assert(changed.includes(page),page);assert.deepEqual(footDate(fs.readFileSync(path.join(directory,page),'utf8')),['2026-11-10','2026.11.10'],page+': every page carries the same footer date');}
 assert.equal(stageSite({publicDir:directory,manifest:release,clientFile:client}).length,0,'a second run changes nothing');
 assert.equal(releaseDay(release),'2026-11-10');
});
test('home news keeps newest first: a line dated after the release stays ahead, and a later footer date never moves back',()=>{
 const release={...sample(),publishedAt:'2026-11-04T01:00:00.000Z'};
 const html=`${homeNews([li('/lab/#world','2026-11-05','LAB','WORLD 새 놀이'),pcLine('2026-11-01','0.4.3'),li('/pulse/casting/','2026-11-03','PULSE','아이돌 두 팀')],[])}${footer('2026-11-12')}`;
 const value=updateFooterDate(updateHomeNews(html,release),release);
 assert.deepEqual(newsOf(value).open.map(r=>r[0]),['2026-11-05','2026-11-04','2026-11-03']);
 assert.equal(newsOf(value).more,undefined,'no fold appears');
 assert.deepEqual(footDate(value),['2026-11-12','2026.11.12']);
 // 소식 구역이 숨었거나(90일 · 3개 규칙) PC 앱 줄이 없으면 그대로, 빌드와 다른 모양이면 공개 전에 멈춘다.
 const hidden='<html><body><section id="platform">Preview 0.4.3</section></body></html>';assert.equal(updateHomeNews(hidden,release),hidden);
 const without=homeNews([li('/lab/#world','2026-11-05','LAB','a'),li('#drama','2026-11-01','LAB','b'),li('/mn/','2026-10-22','SYNK','c')],[]);assert.equal(updateHomeNews(without,release),without);
 assert.throws(()=>updateHomeNews(homeNews([pcLine('2026-11-01','0.4.3')+'\n<!-- x -->'],[]),release),/Unexpected home news markup/);
});
// 2026-12-10: 홈(/, /en/)에서 내려받기 구역을 빼고 국문 /shift/solio/, 영문 /en/shift/로 옮겼다. 홈은 소식 줄만 판을 따라간다.
test('download pages live on /shift/solio/ and /en/shift/: home news advances, only download pages carry client.js, and losing every download page stops publication',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-shift-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release={...sample(),publishedAt:'2026-11-09T15:30:00.000Z'},oldUrls=release.artifacts.map(a=>a.url.replaceAll('0.4.4','0.4.3'));
 const newsLine=(href,who,title)=>`<li><a href="${href}"><time datetime="2026-10-31">2026.10.31</time><span class="who">${who}</span><b>${title}</b><span class="arr" aria-hidden="true">→</span></a></li>`;
 const other=(d,t)=>`<li><a href="/world/"><time datetime="${d}">${d.replace(/-/g,'.')}</time><span class="who">x</span><b>${t}</b><span class="arr" aria-hidden="true">→</span></a></li>`;
 const home=(href,who,title)=>`<html><body><section class="band dk" id="news"><div class="news" id="now"><ol class="news">${other('2026-11-05','A')}${newsLine(href,who,title)}${other('2026-11-03','B')}</ol><details><summary>3</summary><ol class="news">${other('2026-10-24','C')}${other('2026-10-22','D')}${other('2026-10-20','E')}</ol></details></div></section></body></html>`;
 const client='<script defer src="/desktop/releases/client.js?v=0123456789ab"></script>\n';
 const download=`<html><body><section class="band dk" id="platform" data-platform-version="0.4.3" aria-labelledby="pf-t"><span id="platform-get" class="anchor" aria-hidden="true"></span><div class="plats" data-platform-downloads>${oldUrls.map(u=>`<a href="${u}"><small>Preview 0.4.3</small></a>`).join('')}</div><a href="https://github.com/unmet23-lab/synk-policy/releases/tag/platform-preview-0.4.3">SHA-256</a></section>\n${client}</body></html>`;
 const files={'index.html':home('/shift/solio/#platform','플랫폼','PC 앱 Preview 0.4.3'),'en/index.html':home('/en/shift/#platform','Platform','Desktop app (Preview 0.4.3)'),'shift/solio/index.html':download,'en/shift/index.html':download};
 for(const [file,value] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(directory,file)),{recursive:true});fs.writeFileSync(path.join(directory,file),value);}
 const clientFile=path.join(directory,'input-client.js');fs.writeFileSync(clientFile,'// fixed client\n');
 const hash=require('node:crypto').createHash('sha256').update('// fixed client\n').digest('hex').slice(0,12);
 stageSite({publicDir:directory,manifest:release,clientFile});
 const read=file=>fs.readFileSync(path.join(directory,file),'utf8');
 for(const [file,href,title] of [['index.html','/shift/solio/#platform','PC 앱 Preview 0.4.4'],['en/index.html','/en/shift/#platform','Desktop app (Preview 0.4.4)']]){
  const html=read(file);
  assert(html.startsWith(`<html><body><section class="band dk" id="news"><div class="news" id="now"><ol class="news"><li><a href="${href}"><time datetime="2026-11-10">2026.11.10</time>`),file+': the app line opens the news with the publishing day');
  assert(html.includes(`<b>${title}</b>`),file);assert(!html.includes('0.4.3')&&!html.includes('2026-10-31'),file);
  assert(!html.includes('client.js'),file+': the home carries no download client');assert(!/id="platform"/.test(html),file);
 }
 for(const file of ['shift/solio/index.html','en/shift/index.html']){
  const html=read(file);
  assert(html.includes('data-platform-version="0.4.4"'),file);assert(!html.includes('0.4.3'),file);
  for(const a of release.artifacts)assert(html.includes(a.url),file+' '+a.platform+' '+a.arch);
  assert(html.includes('releases/tag/platform-preview-0.4.4'),file);
  assert.equal((html.match(/client\.js/g)||[]).length,1,file);assert(html.endsWith(`<script defer src="/desktop/releases/client.js?v=${hash}"></script>\n</body></html>`),file);
 }
 assert.equal(stageSite({publicDir:directory,manifest:release,clientFile}).length,0,'a second run changes nothing');
 // 내려받기 쪽이 한 로케일에서 통째로 사라지면 공개 전에 멈춘다.
 fs.writeFileSync(path.join(directory,'en/shift/index.html'),'<html><body>no downloads</body></html>');
 assert.throws(()=>planSite({publicDir:directory,manifest:release,clientFile}),/No en download page/);
 fs.writeFileSync(path.join(directory,'en/shift/index.html'),download);fs.writeFileSync(path.join(directory,'shift/solio/index.html'),'<html><body>no downloads</body></html>');
 assert.throws(()=>planSite({publicDir:directory,manifest:release,clientFile}),/No ko download page/);
});
// 2026-12-10 GPT 교차 검수(GA2~GA5): 내려받기 쪽 판정은 네 후보에서만, 주석 속 링크는 없는 것으로 보고, 홈에 남은 옛 client.js는 지우며, 영문 쪽이 있으면 영문 내려받기 쪽도 있어야 한다.
test('download page checks: only the four candidates, comments do not count, stale home client.js goes, and an English site needs an English download page',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-ga-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release=sample(),[win,armMac,intelMac]=release.artifacts.map(a=>a.url.replaceAll('0.4.4','0.4.3'));
 const link=u=>`<a href="${u}">download</a>`;
 const download=`<html><body><section id="platform">${[win,armMac,intelMac].map(link).join('')}</section></body></html>`;
 const write=(file,value)=>{fs.mkdirSync(path.dirname(path.join(directory,file)),{recursive:true});fs.writeFileSync(path.join(directory,file),value);};
 const remove=file=>fs.rmSync(path.join(directory,file),{force:true});
 const clientFile=path.join(directory,'input-client.js');fs.writeFileSync(clientFile,'// fixed client\n');
 const plan=()=>Object.fromEntries(planSite({publicDir:directory,manifest:release,clientFile}).map(x=>[x.relative,x.value]));
 const staleClient='<script defer src="/desktop/releases/client.js?v=0123456789ab"></script>\n';
 write('index.html',`<html><body>HOME ${staleClient}</body></html>`);write('en/index.html',`<html><body>HOME ${staleClient}</body></html>`);
 write('shift/solio/index.html',download);write('en/shift/index.html',download);
 // GA4: /mn/에 Windows 링크 하나만 있어도 내려받기 쪽으로 보지 않고, 링크 글만 새 판으로 고친다.
 write('mn/index.html',`<html><body>MN ${link(win)}</body></html>`);
 let values=plan();
 assert(values['mn/index.html'].includes(release.artifacts[0].url),'the mn link advances');
 assert(!values['mn/index.html'].includes(release.artifacts[1].url)&&!values['mn/index.html'].includes('client.js'),'mn is not treated as a download page');
 // GA5: 내려받기 구역이 없는 홈에 남은 옛 client.js 태그는 지운다.
 for(const file of ['index.html','en/index.html'])assert(!values[file].includes('client.js'),file+': stale client.js removed');
 for(const file of ['shift/solio/index.html','en/shift/index.html'])assert.equal((values[file].match(/client\.js/g)||[]).length,1,file);
 // GA3: 주석으로 감싼 Intel Mac 링크는 없는 것으로 본다.
 write('en/shift/index.html',`<html><body><section id="platform">${link(win)}${link(armMac)}<!-- ${link(intelMac)} --></section></body></html>`);
 assert.throws(plan,/en\/shift\/index\.html is missing darwin x64/);
 // 주석 속 구역 표시나 링크만 있는 쪽은 내려받기 쪽이 아니다.
 write('en/shift/index.html',`<html><body><!-- <section id="platform">${[win,armMac,intelMac].map(link).join('')}</section> --></body></html>`);
 assert.throws(plan,/No en download page/);
 // GA2: 영문 홈과 영문 내려받기 쪽이 모두 없어도 다른 영문 쪽이 있으면 멈춘다.
 remove('en/shift/index.html');remove('en/index.html');write('en/founder/index.html','<html><body>FOUNDER</body></html>');
 assert.throws(plan,/No en download page/);
 remove('en/founder/index.html');assert.doesNotThrow(plan,'no English pages, no English download page needed');
 // 국문도 같다: 국문 쪽이 남았는데 두 후보가 모두 사라지면 멈추고, /mn/만으로는 국문 쪽으로 세지 않는다.
 remove('shift/solio/index.html');remove('index.html');write('founder/index.html','<html><body>FOUNDER</body></html>');
 assert.throws(plan,/No ko download page/);
 remove('founder/index.html');assert.doesNotThrow(plan);
});
// 2026-12-10 GPT 6.2 아스트라 핵심 검수(GA1~GA5): href 정확히 일치, 목록 밖 영문 쪽, 구역 없는 홈의 단일 링크, 주석 속 </body>, 끊긴 #platform-get 소식 줄.
test('astra GA1-GA5: exact href, unlisted English pages, single home link, commented </body>, stale #platform-get news',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-astra-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release=sample(),urls=release.artifacts.map(a=>a.url),link=u=>`<a href="${u}">download</a>`;
 const write=(file,value)=>{fs.mkdirSync(path.dirname(path.join(directory,file)),{recursive:true});fs.writeFileSync(path.join(directory,file),value);};
 const remove=file=>fs.rmSync(path.join(directory,file),{force:true});
 const clientFile=path.join(directory,'input-client.js');fs.writeFileSync(clientFile,'// fixed client\n');
 const hash=require('node:crypto').createHash('sha256').update('// fixed client\n').digest('hex').slice(0,12);
 const tag=`<script defer src="/desktop/releases/client.js?v=${hash}"></script>\n`;
 const plan=()=>Object.fromEntries(planSite({publicDir:directory,manifest:release,clientFile}).map(x=>[x.relative,x.value]));
 const download=`<html><body><section id="platform">${urls.map(link).join('')}</section></body></html>`;
 // GA3: 구역 없는 홈에 Windows 직링크 하나만 있어도 내려받기 쪽으로 보지 않고, /shift/solio/가 세 OS를 갖추면 통과한다.
 write('index.html',`<html><body>HOME ${link(urls[0])}</body></html>`);write('shift/solio/index.html',download);
 let values=plan();
 assert(!values['index.html'].includes('client.js'),'the single-link home is not a download page');
 assert(values['shift/solio/index.html'].endsWith(tag+'</body></html>'));
 // GA1: .sha256 꼬리가 붙은 주소나 href 밖의 글 조각은 내려받기 링크로 세지 않는다.
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(u=>link(u+'.sha256')).join('')}</section></body></html>`);
 assert.throws(plan,/shift\/solio\/index\.html is missing win32 x64/);
 write('shift/solio/index.html',`<html><body><section id="platform">${link(urls[0])}${link(urls[1])}<p>${urls[2]}</p></section></body></html>`);
 assert.throws(plan,/shift\/solio\/index\.html is missing darwin x64/);
 // GA4: 주석 속 </body>가 실제 </body> 앞에 있든 뒤에 있든 client.js는 실제로 닫는 </body> 바로 앞에만 붙는다.
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(link).join('')}</section><!-- </body> --></body></html>`);
 assert.equal(plan()['shift/solio/index.html'],`<html><body><section id="platform" data-platform-version="0.4.4">${urls.map(link).join('')}</section><!-- </body> -->${tag}</body></html>`);
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(link).join('')}</section></body><!-- </body> --></html>`);
 assert.equal(plan()['shift/solio/index.html'],`<html><body><section id="platform" data-platform-version="0.4.4">${urls.map(link).join('')}</section>${tag}</body><!-- </body> --></html>`);
 write('shift/solio/index.html',download);
 // GA2: pages 목록 밖의 영문 쪽(en/help/)만 있어도 영문 내려받기 쪽 두 후보가 없으면 멈춘다.
 write('en/help/index.html','<html><body>HELP</body></html>');
 assert.throws(plan,/No en download page/);
 write('en/shift/index.html',download);assert.doesNotThrow(plan);
 remove('en/shift/index.html');remove('en/help/index.html');assert.doesNotThrow(plan);
 // GA5(r2에서 바뀜): 내려받기 자리가 없는 홈의 소식 줄이 옛 #platform-get을 가리키면, /shift/solio/가 있으니 그쪽으로 고친다(아래 r2 GA3에서 자세히 본다).
 write('index.html',`<html><body>${homeNews([li('/lab/#world','2026-11-05','LAB','WORLD'),pcLine('2026-10-01','0.4.3'),li('#drama','2026-09-01','LAB','drama')],[])}</body></html>`);
 assert(plan()['index.html'].includes('<li><a href="/shift/solio/#platform"'));
 write('index.html',`<html><body>${homeNews([li('/lab/#world','2026-11-05','LAB','WORLD'),li('/shift/solio/#platform','2026-10-01','플랫폼','PC 앱'),li('#drama','2026-09-01','LAB','drama')],[])}</body></html>`);
 assert.doesNotThrow(plan);
});
// 2026-12-10 아스트라 r2(GA1~GA7): <a> 태그 href만 세고, 작은따옴표 client.js도 지우며, 끊긴 #platform-get 소식은 고치거나 멈추고, 다른 언어 폴더를 국문으로 세지 않는다.
test('astra r2 GA1-GA7: anchor-only href, quoted client.js tags, #platform-get news repair, other-language folders',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-astra2-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release=sample(),urls=release.artifacts.map(a=>a.url),link=u=>`<a href="${u}">download</a>`;
 const write=(file,value)=>{fs.mkdirSync(path.dirname(path.join(directory,file)),{recursive:true});fs.writeFileSync(path.join(directory,file),value);};
 const remove=file=>fs.rmSync(path.join(directory,file),{force:true});
 const clientFile=path.join(directory,'input-client.js');fs.writeFileSync(clientFile,'// fixed client\n');
 const hash=require('node:crypto').createHash('sha256').update('// fixed client\n').digest('hex').slice(0,12);
 const tag=`<script defer src="/desktop/releases/client.js?v=${hash}"></script>\n`;
 const plan=()=>Object.fromEntries(planSite({publicDir:directory,manifest:release,clientFile}).map(x=>[x.relative,x.value]));
 const download=`<html><body><section id="platform">${urls.map(link).join('')}</section></body></html>`;
 // GA1+GA5: = 앞뒤에 빈칸이 있는 <a href = "…">는 센다.
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(u=>`<a class="x" href = "${u}">d</a>`).join('')}</section></body></html>`);
 assert.doesNotThrow(plan);
 // <link rel="prefetch" href="…">와 .sha256 꼬리가 붙은 버튼은 내려받기 링크가 아니다.
 write('shift/solio/index.html',`<html><head><link rel="prefetch" href="${urls[0]}"></head><body><section id="platform"><a href="${urls[0]}.sha256">sha</a>${link(urls[1])}${link(urls[2])}</section></body></html>`);
 assert.throws(plan,/shift\/solio\/index\.html is missing win32 x64/);
 // GA2+GA6: 작은따옴표로 쓴 옛 client.js 태그도 하나로 바뀌고, 내려받기 쪽이 아닌 홈에서는 모두 지워진다.
 const stale=`<script defer src='/desktop/releases/client.js?v=old'></script>\n`,spaced=`<script defer src = "/desktop/releases/client.js?v=old2"></script>\n`;
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(link).join('')}</section>${stale}</body></html>`);
 write('index.html',`<html><body>HOME ${stale}${spaced}</body></html>`);
 let values=plan();
 assert.equal((values['shift/solio/index.html'].match(/client\.js/g)||[]).length,1);
 assert(values['shift/solio/index.html'].endsWith(tag+'</body></html>'));
 assert(!values['index.html'].includes('client.js'),'every stale home tag is removed');
 // GA3+GA7 (a): 내려받기 구역을 /shift/solio/로 옮긴 홈에 옛 #platform-get 소식이 남아 있으면 /shift/solio/#platform으로 고치고, 두 번째 실행은 아무것도 바꾸지 않는다.
 write('shift/solio/index.html',download);
 const news=homeNews([li('/lab/#world','2026-11-05','LAB','WORLD'),pcLine('2026-10-01','0.4.3'),li('#drama','2026-09-01','LAB','drama')],[]);
 write('index.html',`<html><body>${news}</body></html>`);
 stageSite({publicDir:directory,manifest:release,clientFile});
 const home=fs.readFileSync(path.join(directory,'index.html'),'utf8');
 assert(home.includes('<li><a href="/shift/solio/#platform"><time datetime="2026-10-14">'),'the stale line now points at the moved download page');
 assert(!home.includes('#platform-get'));
 assert.equal(stageSite({publicDir:directory,manifest:release,clientFile}).length,0,'a second run changes nothing');
 // 영문 홈도 /en/shift/가 있으면 /en/shift/#platform으로 고친다.
 write('en/index.html',`<html><body>${news}</body></html>`);write('en/shift/index.html',download);
 assert(plan()['en/index.html'].includes('<li><a href="/en/shift/#platform"'));
 remove('en/index.html');remove('en/shift/index.html');
 // (b) 대응 내려받기 쪽이 없어도 홈 자체에 id="platform"과 세 OS 링크가 있으면 #platform으로 고친다.
 remove('shift/solio/index.html');
 write('index.html',`<html><body>${news}<section id="platform">${urls.map(link).join('')}</section></body></html>`);
 values=plan();
 assert(values['index.html'].includes('<li><a href="#platform"><time'),'the line points at the home download section');
 assert(!values['index.html'].includes('#platform-get'),'no broken anchor stays');
 // (c) #platform-get도, 대응 내려받기 쪽도, 홈의 #platform도 없으면 멈춘다.
 write('index.html',`<html><body>${news}</body></html>`);
 assert.throws(plan,/Homepage news still links to removed #platform-get: index\.html/);
 // 홈에 id='platform-get'(작은따옴표) 자리가 남아 있으면 그대로 둔다.
 write('index.html',`<html><body>${news}<section id="platform"><span id = 'platform-get'></span>${urls.map(link).join('')}</section></body></html>`);
 assert(plan()['index.html'].includes('<li><a href="#platform-get"'));
 // GA4: en/shift/(세 OS 완비)와 ja/index.html만 있으면 국문 사이트가 없으니 통과한다.
 remove('index.html');
 write('en/shift/index.html',download);write('ja/index.html','<html><body>JA</body></html>');
 assert.doesNotThrow(plan);
 write('ja/index.html','<html lang="ja"><body>JA</body></html>');assert.doesNotThrow(plan);
 // 국문 lang을 단 쪽이 있으면 국문 내려받기 쪽을 요구한다.
 write('ko-extra/index.html','<html lang="ko-KR"><body>KO</body></html>');
 assert.throws(plan,/No ko download page/);
 remove('ko-extra/index.html');
 // 영문 쪽(en/help/)만 있고 영문 내려받기 쪽이 없으면 여전히 멈춘다.
 remove('en/shift/index.html');write('en/help/index.html','<html><body>HELP</body></html>');
 assert.throws(plan,/No en download page/);
});
// 2026-12-10 Fable 5.2 설계 검토(r3): data-href·data-id 오매칭 차단, 주석을 가린 자리 찾기, 고친 뒤 모양 사후 확인.
test('fable r3: data-href and data-id never count, commented #now is skipped, and client.js tags are checked after cleanup',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-release-fable3-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const release=sample(),urls=release.artifacts.map(a=>a.url),link=u=>`<a href="${u}">download</a>`;
 const write=(file,value)=>{fs.mkdirSync(path.dirname(path.join(directory,file)),{recursive:true});fs.writeFileSync(path.join(directory,file),value);};
 const remove=file=>fs.rmSync(path.join(directory,file),{force:true});
 const clientFile=path.join(directory,'input-client.js');fs.writeFileSync(clientFile,'// fixed client\n');
 const hash=require('node:crypto').createHash('sha256').update('// fixed client\n').digest('hex').slice(0,12);
 const tag=`<script defer src="/desktop/releases/client.js?v=${hash}"></script>\n`;
 const plan=()=>Object.fromEntries(planSite({publicDir:directory,manifest:release,clientFile}).map(x=>[x.relative,x.value]));
 const download=`<html><body><section id="platform">${urls.map(link).join('')}</section></body></html>`;
 // 1. data-href에 주소가 있고 진짜 href가 다른 곳이면 내려받기 링크가 아니다. 반대로 data-href 뒤의 진짜 href는 센다.
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(u=>`<a data-href="${u}" href="/other">d</a>`).join('')}</section></body></html>`);
 assert.throws(plan,/shift\/solio\/index\.html is missing win32 x64/);
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(u=>`<a data-href="/other" href="${u}">d</a>`).join('')}</section></body></html>`);
 assert.doesNotThrow(plan);
 // data-id="platform"은 내려받기 구역이 아니다: 구역 없는 홈은 내려받기 쪽이 되지 않고, 판 번호는 진짜 id="platform" 구역에만 붙는다.
 write('index.html',`<html><body><section data-id="platform">HOME ${link(urls[0])}</section></body></html>`);
 write('shift/solio/index.html',`<html><body><section data-id="platform"></section><section id="platform">${urls.map(link).join('')}</section></body></html>`);
 let values=plan();
 assert(!values['index.html'].includes('client.js')&&!values['index.html'].includes('data-platform-version'),'data-id does not make a download page');
 assert(values['shift/solio/index.html'].includes('<section data-id="platform"></section><section id="platform" data-platform-version="0.4.4">'));
 // 대응 내려받기 쪽이 없고 홈에 data-id="platform"만 있으면 #platform으로 고칠 곳이 없으니 멈춘다.
 remove('shift/solio/index.html');
 const news=homeNews([li('/lab/#world','2026-11-05','LAB','WORLD'),pcLine('2026-10-01','0.4.3'),li('#drama','2026-09-01','LAB','drama')],[]);
 write('index.html',`<html><body>${news}<div data-id="platform"></div><div data-id="platform-get"></div></body></html>`);
 assert.throws(plan,/Homepage news still links to removed #platform-get: index\.html/);
 // 2. 실제 #now 앞에 주석으로 남긴 옛 구역이 있어도 실제 구역만 날짜를 고치고 /shift/solio/#platform으로 옮기며, 주석은 그대로 둔다.
 write('shift/solio/index.html',download);
 const ghost=`<!-- <div id="now"><ol class="news"><li><a href="#platform-get">old</a></li></ol></div> -->`;
 write('index.html',`<html><body>${ghost}${news}</body></html>`);
 values=plan();
 assert(values['index.html'].startsWith(`<html><body>${ghost}`),'the commented block stays untouched');
 assert(values['index.html'].includes('<li><a href="/shift/solio/#platform"><time datetime="2026-10-14">2026.10.14</time>'),'the real news line moved and is dated');
 assert.equal(values['index.html'].split(ghost)[1].includes('#platform-get'),false);
 assert.equal(updateHomeNews(`${ghost}${homeNews([li('/lab/#world','2026-11-05','LAB','WORLD'),li('#platform','2026-10-01','플랫폼','PC 앱')],[])}`,release).startsWith(ghost+'<section'),true);
 assert(updateHomeNews(`${ghost}${homeNews([li('/lab/#world','2026-11-05','LAB','WORLD'),li('#platform','2026-10-01','플랫폼','PC 앱')],[])}`,release).includes('<time datetime="2026-10-14">'));
 // 3. 태그 사이 빈칸이 있는 옛 태그와 https://synk.im 절대 주소 태그도 지운다: 내려받기 쪽은 새 태그 하나, 내려받기 쪽이 아닌 홈은 하나도 없다.
 const spaced=`<script defer src="/desktop/releases/client.js?v=old"> </script>\n`,absolute=`<script defer src='https://synk.im/desktop/releases/client.js?v=old'></script>\n`;
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(link).join('')}</section>${spaced}${absolute}</body></html>`);
 write('index.html',`<html><body>HOME ${spaced}${absolute}</body></html>`);
 values=plan();
 assert.equal((values['shift/solio/index.html'].match(/client\.js/g)||[]).length,1);
 assert(values['shift/solio/index.html'].endsWith(tag+'</body></html>'));
 assert(!values['index.html'].includes('client.js'),'every stale home tag is removed');
 // 지우는 모양에서 벗어난 client.js 태그가 남으면 사후 확인이 멈춘다.
 write('index.html',`<html><body>HOME <script src="https://cdn.example/desktop/releases/client.js"></script></body></html>`);
 assert.throws(plan,/Home without downloads still loads client\.js: index\.html/);
 write('shift/solio/index.html',`<html><body><section id="platform">${urls.map(link).join('')}</section><script src="https://cdn.example/desktop/releases/client.js"></script></body></html>`);write('index.html','<html><body>HOME</body></html>');
 assert.throws(plan,/Download page must load client\.js exactly once: shift\/solio\/index\.html/);
});

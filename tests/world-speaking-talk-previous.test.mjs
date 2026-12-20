// 앞 판 함께 받기(2026-12-15, 「나의 서울 드라마」 2화 재생 장의 「열려 있던 1화 창」) — tools/build-world-speaking-talk.mjs가 대사 은행 사본에 싣는 PREVIOUS.
// 대사 판 번호는 은행 전체로 셈해서, 2화 줄을 더하기만 해도 글이 그대로인 1화 줄의 번호까지 바뀐다. 지금 학생에게 나가 있는 판과 견줘 글과 판정 명세가
// 그대로인 줄만 실리는지, 견줄 은행을 제대로 고르는지, 앞 판이 말없이 사라지지 않는지 본다.
// 함수가 이 목록으로 말하기를 받고 거절하는 것은 SYNK-talk tests/world-speaking.test.js가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
import {dramaLines,readEpisodes,linesHash,linesModule,previousBank,previousOf,droppedVersions,lessonVersions,LESSONS_DIR,RELEASES_DIR,TALK_FILES} from '../tools/build-world-speaking-talk.mjs';

const require=createRequire(import.meta.url);
const BUILDER=fileURLToPath(new URL('../tools/build-world-speaking-talk.mjs',import.meta.url));
const released=name=>path.join(RELEASES_DIR,name,'world-drama-lines.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));
/** 만든 사본(CommonJS)을 함수가 읽는 꼴로 — 앞 은행도 이 꼴로 준다. */
const load=source=>{const module={exports:{}};new Function('module',source)(module);return module.exports;};
const bankOf=(lines,previous=null)=>load(linesModule(lines,previous));
const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-talk-previous-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};

const [ep01,ep02]=await readEpisodes();
const first=dramaLines([ep01]),both=dramaLines([ep01,ep02]),all=dramaLines(await readEpisodes());
const ids=lines=>lines.map(line=>line.id);

test('2화 줄을 더하면 번호는 바뀌고, 그대로인 1화 줄의 이름이 앞 판 번호와 함께 실린다(2화 줄은 실리지 않는다)',()=>{
 assert.notEqual(linesHash(both),linesHash(first),'은행 전체로 셈하므로 1화 줄이 그대로여도 번호가 바뀐다');
 const previous=previousOf(both,bankOf(first));
 assert.deepEqual(previous,{version:linesHash(first),ids:ids(first)});
 assert.ok(both.some(line=>line.episode==='s1e02'));
 const made=bankOf(both,previous);
 assert.deepEqual(made.PREVIOUS,previous);
 assert.equal(made.LINES_HASH,linesHash(both),'앞 판을 실어도 새 판의 번호는 줄에서만 나온다');
 assert.deepEqual(made.LINES,copy(both));
});

test('글이나 판정 명세가 바뀐 줄과 없어진 줄은 목록에서 빠지고, 검수 상태와 녹음 상한만 다르거나 칸 차례만 다른 줄은 남는다',()=>{
 const bank=bankOf(first),without=(...gone)=>ids(first).filter(id=>!gone.includes(id));
 const after=edit=>{const lines=copy(both);edit(Object.fromEntries(lines.map(line=>[line.id,line])),lines);return previousOf(lines,bank);};
 assert.deepEqual(after(line=>{line['s1e01-2'].line+=' ';}).ids,without('s1e01-2'),'글');
 assert.deepEqual(after(line=>{line['s1e01-t1'].spec.variants=[...(line['s1e01-t1'].spec.variants||[]),'다른 말로 해 봤어요.'];}).ids,without('s1e01-t1'),'판정 명세');
 assert.deepEqual(after(line=>{delete line['s1e01-t1'].spec.free;}).ids,without('s1e01-t1'),'명세의 칸 하나가 빠져도 바뀐 것이다');
 assert.deepEqual(after((line,lines)=>{lines.splice(lines.indexOf(line['s1e01-9']),1);}).ids,without('s1e01-9'),'없어진 줄');
 assert.deepEqual(after(line=>{line['s1e01-1'].line+='!';line['s1e01-3'].spec.keys=[];}).ids,without('s1e01-1','s1e01-3'),'둘이 바뀌면 둘 다');
 assert.deepEqual(after(line=>{line['s1e01-2'].review={status:'draft'};line['s1e01-3'].answerSec+=1;}).ids,ids(first),'열림과 상한은 지금 은행의 것을 쓴다');
 assert.deepEqual(after(line=>{line['s1e01-2'].spec=Object.fromEntries(Object.entries(line['s1e01-2'].spec).reverse());}).ids,ids(first),'적은 차례만 다르다');
});

test('견줄 앞 은행이 없거나 그대로인 줄이 하나도 없으면 앞 판이 없고, 번호와 줄이 어긋난 은행은 멈춘다',()=>{
 assert.equal(previousOf(both,null),null);
 assert.equal(previousOf(dramaLines([ep02]),bankOf(first)),null,'1화 줄이 하나도 남지 않았다');
 assert.equal(bankOf(both).PREVIOUS,null,'앞 판이 없는 사본도 칸은 있다');
 const touched=copy(bankOf(first));touched.LINES[0].line+='!';
 assert.throws(()=>previousOf(both,touched),/번호가 그 줄들에서 셈한 값과 다르다/);
 assert.throws(()=>previousOf(both,{LINES_HASH:linesHash(first)}),/번호가 그 줄들에서 셈한 값과 다르다/);
});

test('번호가 같은 은행을 다시 만들면 그 은행이 받던 앞 판을 그대로 잇고, 그다음 은행부터는 그 은행이 앞 판이 된다(앞 판은 하나)',()=>{
 const previous=previousOf(both,bankOf(first)),now=bankOf(both,previous);
 assert.deepEqual(previousOf(both,now),previous,'공개한 뒤 같은 줄로 다시 만들어도 열려 있던 창이 끊기지 않는다');
 assert.equal(previousOf(both,bankOf(both)),null);
 const next=copy(both);next.at(-1).line+='!';
 assert.deepEqual(previousOf(next,now),{version:linesHash(both),ids:ids(both).slice(0,-1)});
});

test('은행이 두 번 바뀌어도 공개 강의가 아직 쥔 번호는 더 옛 판으로 이어지고, 아무 강의도 쥐지 않은 번호는 이어지지 않는다',()=>{
 const v1=linesHash(first),v2=linesHash(both),second=bankOf(both,previousOf(both,bankOf(first)));
 const next=copy(both);next.find(line=>line.id==='s1e01-2').line+='!';next.at(-1).line+='!';
 const kept=previousOf(next,second,[v1,v2]);
 assert.deepEqual(kept,{version:v2,ids:ids(both).filter(id=>!['s1e01-2',ids(both).at(-1)].includes(id)),older:[{version:v1,ids:ids(first).filter(id=>id!=='s1e01-2')}]});
 const made=bankOf(next,kept);
 assert.deepEqual([made.PREVIOUS,made.OLDER],[{version:v2,ids:kept.ids},kept.older],'PREVIOUS의 꼴은 전과 같다');
 assert.deepEqual(bankOf(both,previousOf(both,bankOf(first))).OLDER,[]);
 assert.equal(previousOf(next,second,[v2]).older,undefined,'쥔 강의가 없는 번호');
 assert.deepEqual(previousOf(next,made,[v1]),kept,'같은 은행을 다시 만들면 더 옛 판까지 그대로 잇는다');
 const after=copy(next);after[0].line+='!';
 const third=previousOf(after,made,[v1,v2]);
 assert.deepEqual([third.version,third.older.map(old=>old.version)],[linesHash(next),[v1,v2]],'오래된 것부터');
 assert.ok(third.older.every(old=>!old.ids.includes(after[0].id)),'한 번이라도 바뀐 줄은 옛 판에서도 빠진다');
 assert.deepEqual(droppedVersions(linesHash(next),kept,[v1,v2,linesHash(next)]),[]);
 assert.deepEqual(droppedVersions(linesHash(next),previousOf(next,second),[v1,v2]),[v1]);
 assert.deepEqual(droppedVersions(linesHash(next),null,[v1]),[v1]);
 // 대본을 되돌려 지금 판이 앞 은행의 앞 판과 같아지면 그 번호는 더 옛 판에 다시 실리지 않는다(서버가 받는 판 목록에 같은 번호가 두 번 들어가지 않는다)
 const back=previousOf(both,bankOf(next,previousOf(next,second,[v1,v2])),[v1,v2]);
 assert.deepEqual([back.version,(back.older??[]).map(old=>old.version)],[linesHash(next),[v1]]);
});

test('실제로 나갔던 얼린 8판과 7판에서도, 줄마다 글과 명세를 따로 견준 그대로인 1화 줄만 실린다',()=>{
 const line=new Map(all.map(entry=>[entry.id,entry]));
 for(const [name,version] of [['drama-judge-8','279c34ccdf821cb8'],['drama-judge-7','cf6cf8b2039fe364']]){
  const bank=require(released(name)),previous=previousOf(all,bank);
  assert.equal(previous.version,version,name);
  assert.deepEqual(previous.ids,bank.LINES.filter(old=>line.get(old.id)?.line===old.line&&isDeepStrictEqual(copy(line.get(old.id).spec),old.spec)).map(old=>old.id),name);
  assert.ok(previous.ids.length>0&&previous.ids.every(id=>id.startsWith('s1e01-')),name);
 }
 // 7판 뒤에 다시 쓴 t5는 글이 달라 빠진다(2026-12-05 8판).
 assert.ok(!previousOf(all,require(released('drama-judge-7'))).ids.includes('s1e01-t5'));
});

test('견줄 은행은 공개 강의가 쥔 번호의 얼린 은행이고, 없으면 멈춰 묻는다. 파일이나 none으로 직접 고를 수 있다',t=>{
 const now=linesHash(all),older=Object.keys(lessonVersions()).filter(version=>version!==now);
 assert.ok(older.length<=1,`공개 강의들이 쥔 앞 판이 둘이면 다음 은행을 만들 수 없다: ${older}`);
 const same=previousBank(null,{now});assert.equal(same.LINES_HASH,now,'지금 판을 쥔 강의가 있으니 그 판의 얼린 은행을 고른다');
 assert.deepEqual([same.PREVIOUS.version,same.OLDER.map(old=>old.version)],['c0cdd61845f94721',older],'받던 앞 판들이 그대로 이어진다');
 assert.deepEqual(droppedVersions(now,previousOf(all,same,[now,...older]),[now,...older]),[]);
 assert.ok(Object.values(lessonVersions()).flat().includes('world-lesson.json'),LESSONS_DIR);
 assert.equal(previousBank('none'),null);
 assert.equal(previousBank(released('drama-judge-7')).LINES_HASH,'cf6cf8b2039fe364');
 const lessons=temp(t),releases=path.join(lessons,'releases');
 const say=(linesVersion,name='world-lesson.json')=>fs.writeFileSync(path.join(lessons,name),JSON.stringify({linesVersion}));
 const freeze=(name,bank)=>{fs.mkdirSync(path.join(releases,name),{recursive:true});fs.writeFileSync(path.join(releases,name,'world-drama-lines.cjs'),bank);};
 freeze('가',linesModule(first));freeze('나',linesModule(both,previousOf(both,bankOf(first))));
 fs.mkdirSync(path.join(releases,'은행이 없는 폴더'));
 say(linesHash(first));assert.equal(previousBank(null,{lessons,releases}).LINES_HASH,linesHash(first));
 say(linesHash(both));assert.deepEqual(previousBank(null,{lessons,releases}).PREVIOUS.ids,ids(first));
 for(const missing of [linesHash(all),undefined]){say(missing);assert.throws(()=>previousBank(null,{lessons,releases}),/얼린 은행이 .*없다 — .*--previous <파일>로 주세요/);}
});

test('화마다 다른 판을 쥐고 있으면: 지금 만드는 판을 쥔 화는 두고 나머지가 쥔 판을 잇고, 나머지가 둘로 갈려 있으면 하나를 조용히 고르지 않고 멈춘다',t=>{
 const lessons=temp(t),releases=path.join(lessons,'releases'),now=linesHash(both);
 const say=(name,linesVersion)=>fs.writeFileSync(path.join(lessons,name),JSON.stringify({linesVersion}));
 const freeze=(name,bank)=>{fs.mkdirSync(path.join(releases,name),{recursive:true});fs.writeFileSync(path.join(releases,name,'world-drama-lines.cjs'),bank);};
 freeze('가',linesModule(first));
 fs.writeFileSync(path.join(lessons,'world-lesson-옛.json'),'{}');   // 강의가 아닌 파일은 보지 않는다
 // 2화를 더한 첫 공개: 1화는 앞 판, 2화는 지금 만드는 판이다.
 say('world-lesson.json',linesHash(first));say('world-lesson-s1e02.json',now);
 assert.deepEqual(lessonVersions(lessons),{[linesHash(first)]:['world-lesson.json'],[now]:['world-lesson-s1e02.json']});
 assert.throws(()=>previousBank(null,{lessons,releases,now}),/이미 쥐고 있는데 그 얼린 은행이 .*--previous <파일>로 주세요/,'1화가 쥔 옛 판을 조용히 고르지 않는다');
 assert.equal(previousBank(path.join(releases,'가','world-drama-lines.cjs'),{lessons,releases,now}).LINES_HASH,linesHash(first));
 // 그다음 은행: 1화 창과 2화 창이 쥔 판이 다르다. 어느 쪽을 골라도 다른 쪽이 빠진다.
 freeze('나',linesModule(both,previousOf(both,bankOf(first))));
 const next=linesHash(all);
 assert.throws(()=>previousBank(null,{lessons,releases,now:next}),error=>error.message.includes('하나가 아니다')&&error.message.includes('world-lesson.json')&&error.message.includes('world-lesson-s1e02.json'));
 assert.equal(previousBank(released('drama-judge-8'),{lessons,releases,now:next}).LINES_HASH,'279c34ccdf821cb8','직접 고르면 그대로 쓴다');
 // 1화 강의도 같은 판으로 맞춰 공개하면 다음 은행을 만들 수 있고, 같은 은행을 다시 만들 때는 받던 앞 판을 잇는다.
 say('world-lesson.json',now);
 assert.equal(previousBank(null,{lessons,releases,now:next}).LINES_HASH,now);
 assert.deepEqual(previousOf(both,previousBank(null,{lessons,releases,now})),{version:linesHash(first),ids:ids(first)});
});

test('--talk는 고른 앞 판을 사본에 싣고 번호와 줄 수를 알린다. 바뀐 줄은 이름을 대고, 앞 판을 정할 수 없으면 아무 파일도 쓰지 않는다',t=>{
 const talk=temp(t);fs.mkdirSync(path.join(talk,'lib'));
 const file=path.join(talk,TALK_FILES.lines);
 const run=(...args)=>spawnSync(process.execPath,[BUILDER,'--talk',talk,...args],{encoding:'utf8',windowsHide:true});
 for(const args of [['--previous'],['--previous','--check'],['--previous',path.join(talk,'없는 파일.cjs')]]){
  assert.notEqual(run(...args).status,0,args.join(' '));
  assert.deepEqual(fs.readdirSync(path.join(talk,'lib')),[],args.join(' '));
 }
 const bank=previousBank(null,{now:linesHash(all)}),previous=previousOf(all,bank,Object.keys(lessonVersions())),made=run();
 assert.equal(made.status,0,made.stderr);
 assert.equal(fs.readFileSync(file,'utf8'),linesModule(all,previous));
 assert.ok(made.stdout.includes(previous?`함께 받는 앞 판 ${previous.version} · 그대로인 줄 ${previous.ids.length}`:'함께 받는 앞 판 없음'));
 assert.equal(run('--check').status,0);
 // 공개 강의가 쥔 번호를 받지 않게 되는 앞 판은 직접 골라도 멈추고, 있던 사본을 건드리지 않는다.
 const before=fs.readFileSync(file,'utf8'),lost=run('--previous',released('drama-judge-7'));
 assert.notEqual(lost.status,0);
 assert.match(lost.stderr,/공개 강의가 쥔 대사 판 .*279c34ccdf821cb8.*받지 않는다/);
 assert.equal(fs.readFileSync(file,'utf8'),before);
 // 1화 강의의 판을 받던 은행을 앞 판으로 주면 1화의 판이 더 옛 판으로 이어지고, 바뀐 줄은 이름을 대며 알린다.
 const judge8=require(released('drama-judge-8')),edited=copy(all);edited.find(line=>line.id==='s1e01-t5').line+='!';
 const live=path.join(talk,'라이브 은행.cjs');fs.writeFileSync(live,linesModule(edited,previousOf(edited,judge8)));
 const older=run('--previous',live);
 assert.equal(older.status,0,older.stderr);
 const chained=load(fs.readFileSync(file,'utf8'));
 assert.equal(chained.PREVIOUS.version,linesHash(edited));
 assert.deepEqual(chained.OLDER,[{version:'279c34ccdf821cb8',ids:ids(judge8.LINES).filter(id=>id!=='s1e01-t5')}]);
 assert.match(older.stdout,/함께 받는 더 옛 판 279c34ccdf821cb8 · 그대로인 줄 17/);
 assert.ok(older.stderr.includes(`앞 판 ${linesHash(edited)}에서 글이나 판정 명세가 바뀌었거나 없어진 줄 s1e01-t5`));
 // none도 같다. 옛 판을 쥔 공개 강의가 남아 있으면 만들지 않고, 있던 사본을 건드리지 않는다.
 const kept=fs.readFileSync(file,'utf8'),none=run('--previous','none');
 assert.notEqual(none.status,0);
 assert.match(none.stderr,/공개 강의가 쥔 대사 판 .*279c34ccdf821cb8.*받지 않는다/);
 assert.equal(fs.readFileSync(file,'utf8'),kept);
 fs.writeFileSync(file,linesModule(all));
 const stale=run('--check');assert.equal(stale.status,1,'앞 판이 빠진 사본은 낡은 사본이다');assert.match(stale.stderr,/낡음: lib\/world-drama-lines\.js/);
});

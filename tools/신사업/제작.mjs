// 계좌 개설 전 버전. 승인 범위를 검토하기 위한 비공개 시안만 만든다.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync, mkdirSync, realpathSync, mkdtempSync, lstatSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {견적폴더} from '../문의답장/견적.mjs';
import {cases,digest,proof} from './실습자료.mjs';
const root=path.join(path.dirname(견적폴더),'제작검토');
const renderer=fileURLToPath(new URL('./납품시안.py',import.meta.url));
const checklist=fileURLToPath(new URL('./실습점검.py',import.meta.url));
const check=ok=>{if(!ok)throw Error('PROOF_CHECK')};
const write=(dir,file,value)=>writeFileSync(path.join(dir,file),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const plain=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join('|')===keys.sort().join('|');
export const sample={cards:[{name:'Анужин',selected:'아누진',confirmed:true}],training:{branch:'LAB-01',modules:['minibar','bus','logbook']}};
const lesson=JSON.parse(readFileSync(new URL('./수업문구.json',import.meta.url),'utf8'));
function lessonFor(task){
  const t=structuredClone(task);
  t.guide=lesson.label;
  t.heading={minibar:lesson.minibarHead,bus:lesson.busHead,logbook:lesson.shiftHead}[t.id];
  t.model=t.example;
  if(t.id==='bus'){
    t.model=lesson.busLine;
    t.tool.note=lesson.note;
    t.question=lesson.busQuestion;
  }
  if(t.id==='logbook'){
    t.model=lesson.report;
    t.tool.rows[0][1]=lesson.bill;
    t.tool.rows[3][1]=lesson.row;
  }
  return t;
}
const defs={
  minibar:['1105호 미니바 요금',2], bus:['공항버스 안내',0], logbook:['교대 인계',3]
};

export function prepare(request){
  check(request && Object.keys(request).length>0&&Object.keys(request).every(k=>['cards','training'].includes(k)));
  const result={};
  if('cards' in request){
    check(Array.isArray(request.cards)&&request.cards.length>0&&request.cards.length<=50);
    result.cards=request.cards.map(c=>{
      check(plain(c,['name','selected','confirmed'])&&c.confirmed===true);
      return proof(c.name,c.selected);
    });
  }
  if('training' in request){
    check(plain(request.training,['branch','modules']));
    const {branch,modules}=request.training;
    check(typeof branch==='string'&&/^[A-Z]{2,6}-\d{2}$/.test(branch)&&Array.isArray(modules)&&modules.length>0&&new Set(modules).size===modules.length);
    const bank=cases();
    result.branch=branch;
    result.tasks=modules.map(id=>{
      const t=bank.find(t=>t.id===id);
      check(t);
      const [title,row]=defs[id];
      return {...lessonFor(t),title,row};
    });
  }
  return result;
}
function run(cmd,args,dir,input){
  const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8',windowsHide:true,timeout:300000,input,stdio:['pipe','pipe','pipe']});
  if(r.status!==0) throw Error('RENDER_'+cmd+'_'+(r.stderr?.match(/(?:ValueError|ImportError|ModuleNotFoundError|Exception|KeyError|TypeError|AttributeError|RuntimeError|OSError)/g)?.at(-1)||'CHECK'));
  return r.stdout;
}
function storyboard(data){
  const detail=[],scenes={}, words=[];
  const beats=[4,4,4,2.5,3.5,4], labels=['기','승','승','전','전','결'];
  const changes=['새 업무가 시작되며 손님의 질문을 크게 보인다.','질문의 단서가 든 확인표를 열어 읽는다.','확인표 옆에서 고를 보기를 펼친다.','선택 시간이 끝나면 표에서 답의 근거를 밝힌다.','확인 결과를 말로 바꾸어 보여 준다.','표를 걷고 응대 문장을 확대해 스스로 연습한다.'];
  let start=0;
  for(const t of data.tasks){
    const answer=t.options.find(o=>o.id===t.answer);
    const lines=[t.question,t.tool.title,t.options.map(o=>o.label).join(' / '),answer.feedback,t.task,t.model];
    for(const [j,dur] of beats.entries()){
      const n=detail.length, cut='C'+(n+1), pic='정지/'+String(n+1).padStart(2,'0')+'.png';
      if(j===0)scenes[t.id]={장소:t.tool.title,빛:'흰 종이의 고른 빛',기준그림:pic,실내:true};
      const close=j===0||j===5;
      detail.push({cut,t:start,dur,in:0,out:dur,band:labels[j],시작그림:pic,장면:t.id,인물:[],실내:true,
        line:lines[j],이어찍기:j>=2&&j<=4,구도:close?'한 문장을 크게 읽는 화면':'근거 표와 문답을 양쪽에 나란히 둔다.',
        앵글:{크기:j===0?'극접':close?'클로즈':'넓게',높이:'눈높이',방향:'정면',렌즈:j===0?85:close?50:35,기법:[],까닭:changes[j]},
        카메라:'수업용 그래픽. 실사 촬영 없이 글자 크기로 화각을 구분한다.',연기:[],소품:[],
        넘어옴:changes[j],소리:j===3?'정답 확인음':'스스로 읽고 말할 시간',타당성:t.id+' / '+t.answer});
      words.push({글:lines[j],종류:'장면속',어디:cut,시안:[pic,pic.replace('정지/','대안/')],만드는법:'교재의 글과 표를 하나의 벡터 원고로 조판하고 장면과 함께 한 장으로 굽는다.'});
      start+=dur;
    }
  }
  const last=detail.at(-1);
  return {틀:2,편:{이름:'호텔 프런트 실습',편집주전:'GPT',분야:'기타',비율:'16:9',길이:start},한문장:'표를 읽고 손님에게 어떻게 말할지 연습한다.',
    컨셉:'교육',이기는것:'공력. 근거 행이 어떻게 응대 문장으로 이어지는지 따라간다.',색감:'맑음',세트:'White paper, charcoal type and blue ink.',렌즈:[35,50,85],
    엔진:{그림:'실습 교재 조판',영상:'수업용 타이머'},장면:scenes,글자:words,
    감정흐름:{기:{감정:'호기심',갈래:'락',세기:2},승:{감정:'고민',갈래:'긴장',세기:3},전:{감정:'발견',갈래:'희',세기:4},결:{감정:'자신감',갈래:'락',세기:3}},
    끝:{컷:last.cut,가장센그림:'확인한 내용이 담긴 응대 문장',제품보임:true,로고멈춤초:4,소리한방:'앞서 답을 고를 때만 확인음. 마지막은 소리 내어 읽는 시간이다.'},
    인물:{},소품:[],사건:[],소리사건:[],소리:{목소리:'없음',첫말초:null,초반을끄는것:'실수하기 쉬운 첫 요청을 크게 읽는다.',음악:'없음',열쇠소리:'정답을 공개하는 확인음'},
    seq:detail.map(d=>[d.cut,d.t.toFixed(1),d.band,d.line]),end:start,detail};
}
export function makeProof(req,dir){
  const data=prepare(req);
  const files=(data.cards||[]).map((_,i)=>'gift-'+String(i+1).padStart(2,'0')+'/name-gift.pdf');
  if(data.tasks){
    const book=storyboard(data);
    write(dir,'컷표.json',book);
    files.push('training.pdf','instructor.pdf','컷표.json',...book.글자.flatMap(row=>row.시안));
  }
  run('python',['-B','-X','utf8',renderer],dir,JSON.stringify(data));
  if(data.tasks){
    run('python',['-B','-X','utf8',checklist],dir,JSON.stringify({branch:data.branch,tasks:data.tasks}));
    files.push('self-check.pdf');
  }
  const spec={schema:1,reviewOnly:true,deliverable:false,source:digest(data),renderer:hash(renderer),checklist:hash(checklist),files:Object.fromEntries(files.map(f=>[f,hash(path.join(dir,f))]))};
  write(dir,'검토.json',spec);
  return digest(spec);
}
export function inspect(dir,seal){
  const spec=JSON.parse(readFileSync(path.join(dir,'검토.json'),'utf8'));
  check(digest(spec)===seal&&spec.reviewOnly===true&&spec.deliverable===false&&spec.renderer===hash(renderer)&&spec.checklist===hash(checklist));
  for(const [file,fingerprint] of Object.entries(spec.files)){
    check(/^(?:gift-\d\d\/name-gift\.pdf|training\.pdf|instructor\.pdf|self-check\.pdf|컷표\.json|(?:정지|대안)\/\d\d\.png)$/.test(file));
    check(hash(path.join(dir,file))===fingerprint);
  }
  return spec;
}
function encode(dir,seal){
  const spec=inspect(dir,seal);
  const {detail,end}=JSON.parse(readFileSync(path.join(dir,'컷표.json'),'utf8'));
  const bank=cases();
  const planned=storyboard({tasks:detail.filter((_,i)=>i%6===0).map(d=>{
    const t=bank.find(t=>t.id===d.장면);
    return lessonFor(t);
  })});
  check(detail.length>=6&&detail.length<=18&&detail.length%6===0&&planned.end===end&&digest(planned.detail)===digest(detail));
  const args=['-n','-loglevel','error','-filter_complex_threads','3'],filters=[];
  for(const [i,d] of detail.entries()){
    const id=d.시작그림;
    check(spec.files[id]);
    args.push('-threads','1','-loop','1','-framerate','24','-t',String(d.dur),'-i',id);
    // 아래 파란 선의 길이로 남은 연습 시간을 표시한다.
    filters[i]='['+i+':v]scale=1280:720,format=yuv420p,setpts=PTS-STARTPTS[b'+i+'];color=c=0x1548dd:s=1280x10:r=24:d='+d.dur+
      '[p'+i+'];[b'+i+'][p'+i+']overlay=x=-1280*t/'+d.dur+':y=710:shortest=1[v'+i+']';
  }
  filters.push(detail.map((_,i)=>'[v'+i+']').join('')+'concat=n='+detail.length+':v=1:a=0[v]');
  const tone="aevalsrc=exprs='if(between(mod(t,22),12,12.32),0.10*sin(2*PI*880*t)*exp(-14*(mod(t,22)-12)),0)':s=48000:d="+end;
  const out='front-desk.mp4';
  args.push('-f','lavfi','-i',tone,'-filter_complex',filters.join(';'),'-map','[v]','-map',detail.length+':a','-c:v','libx264','-crf','17','-threads','4','-preset','fast','-c:a','aac','-b:a','128k','-movflags','+faststart','-t',String(end),out);
  run('ffmpeg',args,dir);
  const info=JSON.parse(run('ffprobe',['-v','error','-show_streams','-of','json',out],dir));
  const v=info.streams.find(s=>s.codec_type==='video'), a=info.streams.find(s=>s.codec_type==='audio');
  check(v.width===1280&&v.height===720&&Number(v.nb_frames)===24*end&&Math.abs(Number(a.duration)-end)<.06);
  run('ffmpeg',['-v','error','-xerror','-i',out,'-f','null','-'],dir);
  inspect(dir,seal);
  write(dir,'영상검토.json',{seal,sha256:hash(path.join(dir,out)),seconds:end,reviewOnly:true,deliverable:false});
}
export function main(args){
  mkdirSync(root,{recursive:true});
  const under=file=>{
    const p=realpathSync(file);
    check(p.startsWith(realpathSync(root)+path.sep)&&!lstatSync(file).isSymbolicLink());
    return p;
  };
  if(args[0]==='영상'&&args.length===3){
    const dir=under(args[1]);
    check(!existsSync(path.join(dir,'front-desk.mp4')));
    encode(dir,args[2]);
    return {reviewOnly:true,video:true};
  }
  check(args.length===1);
  const demo=args[0]==='예시';
  const input=demo?sample:JSON.parse(readFileSync(under(args[0]),'utf8').replace(/^\uFEFF/,''));
  prepare(input);
  const dir=mkdtempSync(path.join(root,demo?'DEMO-':'REVIEW-'));
  return {folder:path.basename(dir),seal:makeProof(input,dir),reviewOnly:true};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{console.log(JSON.stringify(main(process.argv.slice(2))))}
  catch(e){console.error('시안 준비를 멈췄습니다. 승인한 표기, 실습 범위와 파일을 다시 확인해 주세요.',/^RENDER_\w+$/.test(e.message)?e.message:'');process.exitCode=1}
}

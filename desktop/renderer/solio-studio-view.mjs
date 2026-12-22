import {mountTraining} from './solio-studio-lessons.mjs';
import {mount as setup} from './solio-daily-setup.mjs';
import {mount as manage} from './solio-daily-ledger.mjs';
import {mount as finance} from './solio-daily-finance.mjs';
import {mount as routine} from './solio-daily-routine.mjs';
import {mount as mobile} from './solio-daily-mobile.mjs';

const css = `
dialog.studio {color-scheme:dark;--ink:#f8f8f8;--line:#393939;--muted:#b4b4b4;color:var(--ink);background:#101010;
 border:1px solid var(--line);padding:0;width:min(1120px,96vw);max-width:100vw;height:min(830px,94dvh);max-height:100dvh;
 font:14px/1.62 SUIT,"Malgun Gothic",sans-serif;letter-spacing:-.025em;overflow:hidden}
.studio::backdrop{background:#000b}
.studio[open]{display:grid;grid-template-rows:auto auto 1fr auto}
.studio *{box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
.studio [hidden]{display:none!important}
.studio .st-columns>div[inert]{opacity:.45}
.studio header,.studio-row,.studio nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.studio header{padding:15px 24px;justify-content:space-between;border-bottom:1px solid var(--line)}
.studio header strong{font-size:19px;font-weight:750}
.studio nav{gap:20px;padding:0 24px;overflow:auto;flex-wrap:nowrap;border-bottom:1px solid var(--line)}
.studio button,.studio input,.studio select,.studio textarea{font:inherit;letter-spacing:inherit;border-radius:4px;color:inherit;background:#151515;border:1px solid #494949;padding:8px 12px;max-width:100%}
.studio button{cursor:pointer;font-weight:650;background:#222;min-height:37px}
.studio button:hover{background:#383838}
.studio button.primary{color:#080808;background:#fff;border-color:white}
.studio button:disabled{opacity:.5;cursor:wait}
.studio nav button{flex:none;padding:13px 0;border:0;border-bottom:2px solid transparent;background:transparent;color:#aaa;border-radius:0}
.studio nav [aria-current=true]{color:white;border-color:white}
.studio main{padding:18px 24px;overflow:auto;overscroll-behavior:contain}
.studio .st-grid label{margin-bottom:8px}
.studio select{margin-bottom:8px}
.studio .st-grid input{padding:6px 10px}
.studio input[type=file]::file-selector-button{border:0;background:#eee;color:#111;font:inherit;padding:4px 10px;margin-right:10px;border-radius:2px;cursor:pointer}
.studio .st-columns{display:grid;grid-template-columns:1fr 1.16fr;gap:28px}
.studio .st-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px;align-items:end}
.studio main{word-break:keep-all}
.studio .st-columns>div+div{min-width:0}
.studio details[open]{padding-bottom:12px}
.studio section>label{line-height:1.7}
.studio button:focus-visible,.studio input:focus-visible,.studio select:focus-visible{outline:2px solid #fed027;outline-offset:2px}
.studio .st-entry[aria-pressed=false]:hover{background:#1d1d1d}
.studio h2,.studio h3,.studio p{margin:0 0 12px}
.studio h2{font-size:21px;letter-spacing:-.04em}
.studio h3{font-size:16px}
.studio label{display:block;color:#ccc;margin:0 0 12px}
.studio input:not([type=checkbox]),.studio select,.studio textarea{width:100%;display:block;margin-top:4px;color:white}
.studio textarea{resize:vertical;min-height:72px}
.studio input[type=checkbox]{accent-color:white}
.studio pre{white-space:pre-wrap;font:inherit;color:var(--ink);margin:10px 0 15px}
.studio p,.studio footer{color:var(--muted)}
.studio section{border-top:1px solid var(--line);padding:17px 0;margin-top:16px}
.studio .st-columns>div:first-child{border-right:1px solid var(--line);padding-right:24px}
.studio img{width:100%;max-height:260px;object-fit:contain;margin:8px 0}
.studio footer{border-top:1px solid var(--line);padding:10px 24px;background:#161616;max-height:18vh;overflow:auto}
.studio footer[data-error=true]{color:#ffb7a0}
.studio .studio-row{margin-bottom:10px}
.studio table{display:block;overflow:auto}
.studio button.st-entry{width:100%;text-align:left;padding:13px 12px;border:0;border-bottom:1px solid var(--line);background:transparent}
.studio button.st-entry[aria-pressed=true]{background:#272727;box-shadow:inset 3px 0 #fff}
.studio .st-entry small{display:block;font-size:13px;color:#bbb;font-weight:400}
.studio summary{cursor:pointer;font-weight:650;padding:12px 0}
.studio details{margin-bottom:16px;border-block:1px solid var(--line)}
.studio header select{display:inline-block!important;width:auto!important;margin:0;max-width:44vw}
.studio header strong{flex:1}
.studio nav{scrollbar-width:thin}
.studio .st-brief{display:flex;gap:16px;justify-content:space-between;align-items:center;border-top:1px solid var(--line);padding:14px 0}
.studio .st-brief button{flex-shrink:0}
.studio .st-brief span{white-space:pre-line;line-height:1.65}
.studio .st-urgent{padding:22px 0 26px;border-top:2px solid white}
.studio .st-urgent small{font-size:14px;color:#ddd}
.studio .st-urgent b{display:block;font-size:clamp(32px,4vw,48px);line-height:1.3;letter-spacing:-.055em;font-variant-numeric:tabular-nums}
.studio .st-urgent .studio-row{margin:14px 0 0}
.studio .st-urgent span{flex:1;color:var(--muted)}
.studio .st-cash{font-variant-numeric:tabular-nums;padding:16px 0;border-top:1px solid var(--line)}
.studio .st-cash>div{display:flex;align-items:baseline;justify-content:space-between;gap:6px}
.studio .st-cash strong{font-size:19px;text-align:right;letter-spacing:-.04em}
.studio .st-cash small{font-size:13px;color:var(--muted)}
.studio .st-cash p{margin:3px 0 0;font-size:13px}
.studio [data-low=true] strong{color:#ffb6aa}
.studio .st-cash summary{padding:7px 0 0;color:#bbb;font-size:13px}
.studio .st-cash details{border:0;margin:0}
.studio .st-funds{scroll-margin-top:18px}
.studio .st-flowplot{display:flex;position:relative;height:100px;justify-content:space-around;align-items:center;margin:6px 0 0;gap:6px}
.studio .st-flowplot::before{content:"";position:absolute;left:0;right:0;top:50%;border-top:1px solid #777}
.studio .st-flowplot i{display:block;position:relative;width:100%;max-width:55px;background:#eee}
.studio .st-flowplot i[data-low=true]{background:#ffb6aa}
.studio .st-ticks{display:flex;justify-content:space-around;gap:6px;margin:4px 0 16px}
.studio .st-ticks small{width:100%;text-align:center;font-size:12px;color:#bbb}
.studio .st-metrics{display:flex;gap:32px;margin-bottom:18px}
.studio .st-metrics button{padding:4px 0 9px;background:none;border:0;text-align:left;font-weight:400;color:#c6c6c6}
.studio .st-metrics button:hover,.studio .st-brief button:hover,.studio .st-links button:hover{text-decoration:underline}
.studio .st-metrics b{display:block;color:white;font-weight:750;font-size:23px;line-height:1.3;letter-spacing:-.05em}
.studio .st-amount{font-size:25px;letter-spacing:-.045em;font-weight:750;line-height:1.4;margin-bottom:8px}
.studio .st-brief button,.studio .st-links button{border:0;background:none;color:#eee;padding:8px 0}
.studio .st-brief button::after{content:' →'}
.studio .st-links{justify-content:space-between}
.studio .st-urgent{background:#f8f8f8;color:#0a0a0a;padding:20px 22px;margin:14px 0 22px}
.studio .st-urgent small,.studio .st-urgent span{color:#444}
.studio .st-urgent button.primary{background:#0a0a0a;color:#fff}
.studio .st-links button:first-child{font-weight:800;font-size:16px}
.studio .st-links button:last-child{color:#aaa;font-weight:400}
.studio .st-order h3:first-child{font-size:23px;letter-spacing:-.05em}
.studio .st-order p{margin:6px 0}
.studio .st-order pre{font-size:16px}
.studio .st-order .st-amount{font-size:30px}
.studio .st-order section{padding:0}
.studio .st-order button:not(.primary){background:transparent;border:0;padding-left:0;color:#ccc;text-decoration:underline;text-underline-offset:4px}
.studio .st-order button.st-cancel{color:#ffb6aa;text-decoration:none;font-size:13px}
.studio .st-order .studio-row details{border:0;margin:0;color:#aaa;padding:0;font-size:13px}
.studio .st-master>p{font-size:13px;margin-top:14px}
.studio .st-flowplot::after{content:'0원';position:absolute;right:0;bottom:50%;font:11px/1.6 SUIT,sans-serif;color:#bbb}
.studio .st-flowplot,.studio .st-ticks{padding-right:24px}
.studio .st-ticks small{white-space:pre-line}
.studio .st-master .st-grid{grid-template-columns:1.2fr 1fr;align-items:end}
.studio .st-master .st-grid label{font-size:13px;padding:0}
.studio .st-master .st-grid input,.studio .st-master .st-grid select{font-size:14px;padding:8px}
.studio .st-master details{margin-top:18px}
.studio .st-brief span::first-line{font-size:17px;font-weight:670;letter-spacing:-.035em}
.studio .st-funds>p:first-of-type{margin-bottom:0}
.studio .st-funds>details summary{font-size:13px;color:#ccc}
.studio .st-ticks small{color:#eee;font-size:13px}
@media(max-width:740px){
 .studio header strong{display:none}
 .studio header select{border:0;padding-left:0;font-size:17px;font-weight:700;background:transparent;max-width:66vw}
 .studio header select option{background:#101010}
 .studio header button{background:none;border:0;color:#ccc}
 .studio .st-master>section{display:none}
}
@media(min-width:741px){
 .studio[open]{grid-template-columns:138px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}
 .studio header,.studio footer{grid-column:1/-1}
 .studio header select:not(:focus){position:absolute;width:1px!important;height:1px;clip-path:inset(50%);padding:0}
 .studio nav{display:flex;flex-direction:column;align-items:stretch;gap:0;padding:12px 0;border:0;border-right:1px solid var(--line)}
 .studio nav button{padding:10px 18px;border:0;text-align:left}
 .studio nav button[aria-current=true]{box-shadow:inset 2px 0 white;background:#222}
 .studio main:has(.st-register){padding:0;overflow:hidden}
 .studio .st-register{height:100%;gap:0;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)}
 .studio .st-register>div{overflow:auto;scrollbar-width:thin;padding:24px}
 .studio .st-register>div:first-child{background:#171717}
 .studio .st-register .st-entry[aria-pressed=true]{color:white;background:#292929;box-shadow:inset 3px 0 white}
 .studio nav .st-more{border-top:1px solid var(--line);color:#ccc;margin-top:12px}
}
@media(max-width:740px){dialog.studio{width:100vw;height:100dvh;border:0}.studio[open]{grid-template-rows:auto 1fr auto}.studio main,.studio header,.studio footer{padding:14px 16px}.studio nav{display:none}.studio .st-columns{display:block}.studio .st-columns>div:first-child{border:0;padding:0;margin-bottom:18px}.studio h2{font-size:19px}}
`;

const money=n=>Number(n).toLocaleString('ko-KR')+'원';
export function openStudio(doc,api,initialRevision,onClose,start=''){
  const el=(tag,text='',cls='')=>{
    const e=doc.createElement(tag);
    if(text)e.textContent=text;
    if(cls)e.className=cls;
    return e;
  };
  const group=(cls,...children)=>{const e=el('div','',cls);e.append(...children);return e;};
  const row=(...parts)=>group('studio-row',...parts);
  const p=t=>el('p',t),pre=t=>el('pre',t),title=t=>el('h2',t);
  const dialog=el('dialog','','studio'),main=el('main'),foot=el('footer'),nav=el('nav');
  let model,revision=initialRevision,active=0,busy=false,generation=0,disposed=false,url='',selected='',fileTarget=null;
  const notice=(msg='',error=false)=>{foot.textContent=msg;foot.dataset.error=String(error);};
  const handle=e=>{
    if(disposed)return;
    notice(e.message||'내용을 다시 확인하세요.',true);
    if(e.stale&&model)foot.append(button('닫고 사업 점검 다시 읽기',()=>close()));
  };
  function button(label,run,primary=false){
    const b=el('button',label,primary?'primary':'');
    b.type='button';
    b.onclick=async()=>{try{await run();}catch(e){handle(e);}};
    return b;
  }
  function release(){if(url)URL.revokeObjectURL(url);url='';fileTarget=null;generation++;}
  function close(silent=false,cardId=''){
    if(disposed)return;
    disposed=true;release();model=null;dialog.close();dialog.remove();
    if(!silent)onClose(cardId);
  }
  const header=el('header');
  const jump=el('select');jump.setAttribute('aria-label','업무 바로가기');jump.disabled=true;
  header.append(el('strong','주문과 업무'),jump,button('닫기',()=>close()));
  foot.setAttribute('role','status');dialog.setAttribute('aria-label','주문과 업무');
  dialog.append(el('style',css),header,nav,main,foot);
  doc.body.append(dialog);dialog.showModal();
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onpaste=e=>{
    const image=[...(e.clipboardData?.files||[])].find(v=>v.type.startsWith('image/'));
    if(image&&fileTarget){e.preventDefault();fileTarget(image).catch(handle);}
  };
  async function call(cmd,value={}){
    if(busy||disposed)throw Error('앞선 작업이 끝난 뒤 다시 시도하세요.');
    const ticket=generation;
    busy=true;jump.disabled=main.inert=nav.inert=true;notice('자료를 확인하고 있습니다.');
    try{
      const res=await api.run({revision,action:'studio',payload:JSON.stringify({cmd,value})});
      if(disposed||ticket!==generation)throw Error('창이 바뀌었습니다.');
      if(!res?.ok){
        if(['AUTH_CHANGED','SIGN_IN_REQUIRED'].includes(res?.code))close();
        if(res?.code==='STALE')throw Object.assign(Error('자료가 바뀌었습니다. 사업 점검을 새로 읽어 주세요.'),{stale:true});
        throw Error(res?.message||'요청을 처리하지 못했습니다.');
      }
      revision=res.revision;
      if(res.model)model=res.model;
      notice(res.response?.message||'이 기기의 자료입니다. 고객에게 자동으로 보내지 않습니다.');
      return res.response;
    }finally{busy=false;main.inert=false;jump.disabled=nav.inert=!model;}
  }
  const copy=(text,label='복사')=>button(label,async()=>{
    try{await navigator.clipboard.writeText(text);notice('복사했습니다. 전달 전 내용을 확인하세요.');}
    catch{const t=el('textarea');t.value=text;t.readOnly=true;main.append(t);t.focus();t.select();notice('선택된 내용을 직접 복사하세요.');}
  });
  function field(label,type='text',value=''){
    const box=el('label',label),control=el(type==='textarea'?'textarea':'input');
    if(type!=='textarea')control.type=type;
    if(type==='checkbox'){control.checked=!!value;box.prepend(control);}else{control.value=value??'';box.append(control);}
    return [box,control];
  }
  const summary=o=>[o.item+' × '+o.count,money(o.amount),o.date+' '+o.time,o.terms,o.image].filter(Boolean).join('\n');
  function inquiry(){
    const old=model.orders.find(o=>o.id===selected);
    const left=group(''),right=group(''),columns=group('st-columns',left,right);
    const pick=el('input');pick.type='file';pick.accept='image/png,image/jpeg';pick.setAttribute('aria-label','캡처 선택');
    const img=el('img');img.hidden=true;img.alt='선택한 대화 캡처';
    const [label,source]=field('고객이 보낸 부분만 남기세요','textarea');
    const origin=el('select');origin.setAttribute('aria-label','접수 경로');
    for(const s of ['직접 접수','카톡 캡처','대화 입력','메일'])origin.append(el('option',s));
    origin.value=old?.source||'직접 접수';
    source.rows=5;source.maxLength=12000;source.placeholder='여기에 사진이나 문의를 붙여 넣으세요.';
    const readout=el('div'),result=el('div'),fields={};
    const [changed,agreeChange]=field('기존 확정을 풀고 새 회신을 받겠습니다.','checkbox');
    const invalidate=()=>result.replaceChildren();
    let locked=false,parsed=false;
    source.oninput=()=>{if(origin.value==='직접 접수')origin.value='대화 입력';parsed=false;locked=true;invalidate();readout.replaceChildren(p('수정한 내용을 다시 읽어 주세요.'));};
    async function interpret(){
      const note=await call('parse',{text:source.value});
      invalidate();parsed=true;locked=note.stop||note.change&&!old;
      readout.replaceChildren(pre(note.warning+(note.counts.length>1?'\n수량 후보  '+note.counts.join(', '):'')));
      if(note.stop)return;
      right.inert=false;
      for(const key of ['item','price','date','time','count']){
        const value=note.fields[key];
        fields[key].value=value??'';
      }
      applyRule();
    }
    fileTarget=async f=>{
      if(busy)return;
      if(!['image/png','image/jpeg'].includes(f.type)||f.size>6*1024*1024)throw Error('6MB 이하 PNG 또는 JPG 한 장을 선택하세요.');
      if(url)URL.revokeObjectURL(url);
      img.src=url=URL.createObjectURL(f);img.hidden=false;source.value='';source.oninput();
      origin.value='카톡 캡처';
      const id=url;
      const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('사진을 읽지 못했습니다.'));r.readAsDataURL(f);});
      if(disposed||url!==id)return;
      try{
        const {text}=await call('capture',{image:data.split(',')[1]});
        source.value=text;await interpret();
      }catch(e){
        if(!disposed&&id===url){
          right.inert=true;
          readout.replaceChildren(p(old?'문의 내용을 붙여 넣거나 기존 조건으로 돌아가세요.':'문의 내용을 붙여 넣거나 빈 견적으로 시작을 눌러 새로 작성하세요.'));
          reset.classList.add('primary');reset.focus();
        }
        throw e;
      }
    };
    pick.onchange=()=>{const f=pick.files[0];pick.value='';if(f)fileTarget(f).catch(handle);};
    origin.onchange=invalidate;
    left.append(title('문의 읽기'),origin,p('카톡 캡처를 붙여 넣거나 선택하세요. 사진과 대화 원문은 저장하지 않습니다.'),pick,img,label,button('문의 내용 읽기',interpret),readout);
    if(!model.catalog.length)left.append(button('첫 설정에서 단가표 등록',()=>show(6)));
    const reset=button(old?'기존 조건으로 돌아가기':'빈 견적으로 시작',()=>{
      show(0);notice(old?'기존 조건을 불러왔습니다.':'사진과 입력을 비웠습니다. 견적을 직접 작성하세요.');
    });
    left.append(reset);
    if(old)left.append(el('section'),el('h3','기존 조건  '+old.id+' / '+old.version+'판'),pre(summary(old)),button('새 주문으로 시작',()=>{selected='';show(0);}));
    const make=(key,name,type='text',defaultValue='')=>{
      const [box,input]=field(name,type,old?.[key]??defaultValue);
      fields[key]=input;input.oninput=invalidate;
      return box;
    };
    const rateInfo=p('');
    let manualRate=false;
    function applyRule(){
      invalidate();
      const key=s=>s.normalize('NFKC').replace(/\s/g,'').toLowerCase();
      const item=fields.item.value.trim();
      const official=model.catalog.find(r=>key(r.item)===key(item))?.item||item;
      const rule=model.rules.find(r=>r.item===official);
      if(old){rateInfo.textContent='변경 견적은 기존 급행료를 확인하고 직접 조정하세요.';return;}
      if(manualRate&&fields.rush.checked){
        rateInfo.textContent='직접 입력한 급행료를 유지했습니다. 새 품목에 적용할 비율을 확인하세요.';
        return;
      }
      manualRate=false;
      fields.rate.value=fields.rush.checked?(rule?.rate??0):0;
      rateInfo.textContent=!fields.rush.checked?'':rule?official+'에 승인한 급행료 '+rule.rate+'%를 적용했습니다.':
        '이 품목에 승인된 급행료가 없습니다. 단가표에서 고르거나 1~100%를 직접 입력하세요.';
    }
    const menu=el('select');menu.setAttribute('aria-label','단가표에서 선택');
    menu.append(el('option','단가표에서 선택하거나 직접 입력'));
    for(const entry of model.catalog)menu.append(el('option',entry.item+'  '+money(entry.price)));
    menu.onchange=()=>{const r=model.catalog[menu.selectedIndex-1];if(r){fields.item.value=r.item;fields.price.value=r.price;applyRule();}};
    const grid=(...nodes)=>group('st-grid',...nodes);
    right.append(title(old?'변경 견적':'견적 준비'),menu,make('item','품목'),
      grid(make('price','단가 (원)','number'),make('count','수량','number'),make('date','수령일','date'),make('time','수령 시각','time'),
        make('leadMinutes','최소 준비시간 (분)','number'),make('rate','급행료 (%)','number',0)),
      make('rush','급행 주문','checkbox',false),rateInfo,
      make('terms','고객에게 공개할 조건 (선택)','textarea'),make('image','공개 시안 주소 (선택)','url'));
    fields.rate.oninput=()=>{
      invalidate();manualRate=fields.rate.value!=='';
      rateInfo.textContent=fields.rush.checked?'직접 입력한 급행료를 확인하세요.':'급행 주문을 선택해야 적용됩니다.';
    };
    fields.item.oninput=()=>{menu.selectedIndex=0;applyRule();};fields.rush.onchange=()=>{if(!fields.rush.checked)fields.rate.value=0;applyRule();};
    if(old)applyRule();
    fields.leadMinutes.placeholder='가게 기준 사용';
    fields.terms.maxLength=180;fields.item.maxLength=48;fields.image.maxLength=240;
    const get=()=>({id:old?.id,version:old?.version,source:origin.value,...Object.fromEntries(Object.entries(fields).map(([key,f])=>[key,
      f.type==='checkbox'?f.checked:f.type==='number'?(f.value===''?null:Number(f.value)):f.value]))});
    async function preview(){
      if(locked||source.value&&!parsed)throw Error(old?'원문을 다시 확인하거나 기존 조건으로 돌아가세요.':'문의 내용을 읽거나 빈 견적으로 시작을 누르세요.');
      invalidate();
      const v=get(),o=await call('preview',v);
      result.append(el('section'),el('h3','검토할 조건'),pre(summary(o.order)),pre([o.priceWarning,o.reason].filter(Boolean).join('\n')),pre(o.draft),copy(o.draft,'답장 복사'));
      if(o.reason){
        for(const item of o.options)result.append(button(item.date+' '+item.time,()=>{fields.date.value=item.date;fields.time.value=item.time;return preview();}));
        const slot=o.options[0];
        if(slot&&o.others.length){
          result.append(p(slot.date+' '+slot.time+'에 다른 상품으로 바꿔 볼 수 있습니다. 선택하면 금액을 다시 계산합니다. 상품별 준비시간과 재고를 확인하세요.'));
          for(const entry of o.others)result.append(button(entry.item+' '+money(entry.price),()=>{
            fields.item.value=entry.item;fields.price.value=entry.price;fields.date.value=slot.date;fields.time.value=slot.time;
            fields.image.value='';fields.terms.value='';applyRule();return preview();
          }));
        }
      }else{
        const [box,confirm]=field('원문, 금액, 실제 작업 일정과 공개 범위를 확인했습니다.','checkbox');
        result.append(p('링크를 가진 누구나 조건과 시안을 볼 수 있습니다. 개인정보는 빼세요. 이전 링크에 보낸 회신은 접수되지 않습니다.'),box);
        if(old?.confirmed){agreeChange.checked=false;result.append(changed);}
        result.append(button('견적 저장하고 확인 링크 만들기',async()=>{
          if(!confirm.checked||old?.confirmed&&!agreeChange.checked)throw Error('위 조건을 확인하고 체크하세요.');
          const {link}=await call('issue',{...v,approved:true,replace:agreeChange.checked,checkedDifference:o.priceWarning});
          selected='';show(1);main.prepend(row(copy(link,'새 확인 링크 복사'),p('준비 시작 시각 또는 발급 후 7일 중 이른 때까지 회신할 수 있습니다.')));
        },true));
      }
      result.scrollIntoView({block:'nearest'});
    }
    right.append(button('일정과 견적 확인',preview,true),result);main.append(columns);
  }
  function ledger(){
    main.append(title('견적과 고객 회신'),p('주문과 급행료는 업무 폴더별로 구분합니다. 폴더 없이 만든 주문은 연결을 해제하면 다시 보입니다. 회신 코드는 고객의 신원을 증명하지 않습니다.'));
    if(!model.orders.length)main.append(p('저장된 견적이 없습니다.'),button('첫 견적 준비',()=>show(0)));
    const sorted=[...model.orders].reverse().sort((a,b)=>Number(b.id===selected)-Number(a.id===selected));
    for(const o of sorted){
      const part=el('section'),status=model.daily?.ledger.rows.find(r=>r.id===o.id)?.state||'회신 대기';
      const tools=row(),out=el('div');
      part.append(el('h3',status+'   '+o.id+' / '+o.version+'판'),pre(summary(o)),tools,out);
      const id={id:o.id,version:o.version};
      if(status==='회신 대기'){
        tools.append(button('링크 보기',async()=>{const {link}=await call('link',id);out.replaceChildren(pre(link),copy(link,'링크 복사'));}),
          button('회신 확인',()=>{
            const [box,input]=field('회신 전체','textarea');input.maxLength=6000;
            const check=el('div');input.oninput=()=>check.replaceChildren();
            out.replaceChildren(box,button('주문 대조',async()=>{
              const data={...id,reply:input.value};const {reply}=await call('check',data);
              const [label,tick]=field('원래 대화 상대와 최종 조건을 대조했습니다.','checkbox');
              const [payment,paid]=field('입금이 필요한 조건인지 확인하고 필요한 입금을 거래 내역과 대조했습니다.','checkbox');
              const needsPayment=reply.status==='confirmed'&&/예약금|선금|계약금|선입금|입금|선결제/.test(o.terms);
              check.replaceChildren(pre(reply.status==='change'?'수정 요청\n'+reply.message:'조건 확인\n'+summary(o)),label,
                ...(needsPayment?[payment]:[]),
                button(reply.status==='change'?'수정 요청으로 표시':'예약 확정',async()=>{
                  if(!tick.checked)throw Error('대화 상대와 조건을 확인해 주세요.');
                  await call('accept',{...data,approved:true,paymentChecked:needsPayment&&paid.checked});show(1);
                },true));
            }),check);
          },true));
      }
      if(!o.cancelled&&status!=='전달 완료')tools.append(button('조건 변경',()=>{selected=o.id;show(0);}));
      tools.append(button('입금과 고객 기록',()=>{Object.assign(ledgerState,{query:o.id,filter:'모든 주문'});show(7);}),button('기록 지우기',()=>{
        out.replaceChildren(p('예약과 회신, 학습 표본도 목록에서 빠집니다. 이 작업은 되돌릴 수 없습니다.'),
          button('이 주문 삭제',async()=>{await call('remove',{...id,approved:true,confirmed:!!o.confirmed,change:!!o.change});show(1);}),
          button('취소',()=>out.replaceChildren()));
      }));
      main.append(part);
    }
  }
  function rules(){
    main.append(title('반복해서 적용한 급행료'),p('같은 품목의 최근 급행 견적 30건 중 직접 적용한 비율이 과반이고 3건 이상이면 추천합니다. 승인 뒤 새로 선택한 급행 주문부터 적용합니다.'));
    for(const r of model.rules)main.append(row(pre(r.item+'  급행료 '+r.rate+'%'),button('적용 해제',async()=>{await call('rule',{...r,enable:false});show(2);})));
    for(const r of model.proposals.filter(p=>!model.rules.some(a=>a.item===p.item&&a.rate===p.rate)))
      main.append(row(pre(r.item+'  '+r.total+'건 중 '+r.n+'건에 '+r.rate+'% 적용'),button('이 품목에 적용',async()=>{await call('rule',{...r,enable:true});show(2);},true)));
    if(!model.rules.length&&!model.proposals.length)main.append(p('아직 추천할 만큼 반복된 조건이 없습니다.'));
  }
  function reports(){
    main.append(title('내일 준비할 일'),pre(model.tomorrow),copy(model.tomorrow,'준비표 복사'),el('section'),title('주문별 예상 손익'),pre(model.profit),copy(model.profit,'손익 내역 복사'));
  }
  function business(){
    main.append(title('매출 변화와 확인할 일'),pre(model.report),copy(model.report,'분석 복사'),el('section'),title('사업계획서 변경 제안'),
      p('실적을 반영할 항목을 선택하세요. 홍보 초안은 사업 점검의 업종별 업무에서 검토할 수 있습니다.'));
    for(const o of model.options){
      const part=el('section');
      part.append(el('h3',o.key==='channels'?'홍보 채널':'사업 목표와 실적'),p(o.reason),
        pre('기존   '+(o.before||'미입력')+'\n변경   '+o.after),button('이 항목만 저장',async()=>{await call('plan',{...o,approved:true});show(4);}));
      main.append(part);
    }
    if(!model.options.length)main.append(p('지금은 변경할 항목이 없습니다.'));
  }
  function teach(){
    if(!model.training){main.append(title('업무 가르치기'),p(model.notice));return;}
    mountTraining(main,model.training,async value=>{
      const res=await call('train',value);
      return model.training=res.training;
    });
  }
  const ledgerState={};
  function panel(section,mount){
    return ()=>{
      const ticket=generation;
      const live=()=>{if(disposed||ticket!==generation)throw Error('업무 화면을 다시 열어 주세요.');};
      mount({doc,main,el,group,row,p,pre,title,button,field,model,notice,money,copy,ledgerState,
        call:(cmd,value)=>{live();return call(cmd,value);},
        save:input=>{live();return call('daily',{section,input});},
        refresh:(target='')=>{
          live();
          const top=main.scrollTop;
          const listTop=main.querySelector('.st-master')?.scrollTop;
          show(active);
          if(active===8&&target==='funds')main.querySelector('.st-funds')?.scrollIntoView({block:'start'});
          else if(active===7&&doc.defaultView.innerWidth>740){
            const pane=main.querySelector('.st-master');
            if(pane)pane.scrollTop=listTop||0;
            pane?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
          }
          else main.scrollTop=top;
        },
        goOrder:id=>{selected=id;show(1);},goMail:id=>close(false,id)});
    };
  }
  function morning(){
    const {ledger,brief}=model.daily;
    const date=new Date(ledger.today+'T12:00:00');
    main.append(title(date.toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'})));
    const shortage=brief.find(x=>x.tab===8&&/ 예상 잔액 -/.test(x.text));
    const amount=shortage?.text.match(/^([\d-]+) 예상 잔액 (-[\d,]+원)/);
    if(amount)main.append(group('st-urgent',el('small',(amount[1]===ledger.today?'오늘':amount[1])+' 예상 잔액'),el('b',amount[2]),
      row(el('span','지급 일정을 확인하세요.'),button('가격과 자금',()=>show(8),true))));
    for(const item of brief){
      if(amount&&item===shortage)continue;
      main.append(group('st-brief',el('span',item.text.replace(ledger.today+' ','오늘 ').replace(/\s+\/\s+/g,'\n')),button(item.label,()=>{
        if(item.tab===7)Object.assign(ledgerState,{query:item.id||'',filter:item.filter||'모든 주문'});
        if(item.tab===1)selected=item.id||'';
        show(item.tab);
      })));
    }
    if(!brief.length)main.append(p('지금 확인할 일이 없습니다. 등록한 주문과 연결된 자료를 기준으로 표시합니다.'));
    main.append(el('section'),group('studio-row st-links',button('새 견적 작성',()=>show(0)),button('내일 준비',()=>show(3)),button('첫 설정',()=>show(6))));
  }
  const panels=[inquiry,ledger,rules,reports,business,teach,panel('setup',setup),panel('ledger',manage),
    panel('finance',finance),panel('routine',routine),panel('mobile',mobile),morning];
  function show(index){
    if(!model||disposed||busy)return;
    if(active!==index)notice('이 기기에 저장된 자료입니다. 고객에게 자동으로 보내지 않습니다.');
    release();active=index;jump.selectedIndex=index;main.replaceChildren();main.scrollTop=0;
    redrawNav();
    panels[index]();nav.children[index].scrollIntoView({block:'nearest',inline:'nearest'});
  }
  const labels=['문의와 견적','주문 목록','급행료 학습','준비와 손익','매출과 계획','업무 가르치기','첫 설정','주문 관리','가격과 자금','업종별 할 일','휴대폰','아침 브리핑'];
  const move=i=>{if(active!==i){selected='';show(i);}};
  jump.setAttribute('aria-keyshortcuts','Control+k Meta+k');
  jump.title='업무 바로가기 (Ctrl 또는 ⌘ + K)';
  dialog.addEventListener('keydown',e=>{
    if(e.isComposing||!model||disposed||busy||jump.disabled||e.altKey||e.shiftKey)return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
      e.preventDefault();e.stopPropagation();jump.focus();
    }
  });
  labels.forEach((name,i)=>{nav.append(button(name,()=>move(i)));jump.append(el('option',name));});
  let allMenus=false;
  const mainMenus=[11,0,1,7,8,9,10];
  const more=button('모든 업무 ＋',()=>{allMenus=!allMenus;redrawNav();});
  more.classList.add('st-more');more.style.order='20';nav.append(more);
  function redrawNav(){
    labels.forEach((name,i)=>{
      const b=nav.children[i],at=mainMenus.indexOf(i);
      b.setAttribute('aria-current',String(i===active));
      b.hidden=!allMenus&&at<0&&active!==i;
      b.style.order=String(at<0?7+i:at);
    });
    more.textContent=allMenus?'메뉴 접기 −':'모든 업무 ＋';
    more.setAttribute('aria-expanded',String(allMenus));
  }
  jump.onchange=()=>move(jump.selectedIndex);
  async function open(){
    try{
      await call('open');
      if(!model)throw Error('주문 자료를 불러오지 못했습니다.');
      show(start==='brief'?11:0);
    }catch(e){
      if(disposed)return;
      nav.inert=true;
      main.replaceChildren(title('주문을 불러오지 못했습니다'),
        e.stale?button('사업 점검 다시 읽기',()=>close(),true):button('다시 시도',open,true));
      handle(e);
    }
  }
  open();
  return ()=>close(true);
}

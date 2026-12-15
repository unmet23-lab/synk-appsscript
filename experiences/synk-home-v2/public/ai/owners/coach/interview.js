'use strict';
(()=>{const C={
  "interviewTitle": "사장님과 AI 모의 면접",
  "interviewIntro": "사장님을 고른 뒤 역할 안내를 복사해 평소 쓰는 AI 대화창에 붙여 넣으세요.",
  "actors": [
    {
      "name": "조급한 사장님",
      "case": "의왕에서 카페를 운영하는 가상 사례로, 공고 본문만 훑어보고 첨부 서류의 카페 제외 문구를 보지 않은 채 신청 가능 여부만 당장 확인하려는 상황입니다.",
      "opener": "지금 손님이 밀려서 바쁜데 긴 설명은 생략하고 우리 카페가 이 공고에 되는지 안 되는지만 딱 말해 주실 수 있나요?"
    },
    {
      "name": "위축된 사장님",
      "case": "동네 음식점을 운영하는 가상 사례로, 공고문의 사후 정산과 자부담 용어를 이해하지 못해 신청 자체를 두려워하며 대신 판단해 주기를 바라는 상황입니다.",
      "opener": "공고문을 열어 봤는데 정산이니 자부담이니 말이 너무 어려워서 도저히 못 읽겠는데 그냥 포기하는 게 맞을까요?"
    },
    {
      "name": "확신이 강한 사장님",
      "case": "온라인 쇼핑몰을 운영하는 가상 사례로, 사업장 소재지가 다른 지역인데도 전국 배송이 가능하니 신청할 수 있다고 단정 짓고 필수 신고 서류도 확인하지 않은 상황입니다.",
      "opener": "아는 사장님도 온라인 판매로 지원받았다고 하던데 전국으로 배송하는 우리 쇼핑몰도 그냥 신청하면 되는 거 아닌가요?"
    },
    {
      "name": "신중한 사장님",
      "case": "반찬 가게를 운영하는 가상 사례로, 사업자등록증상 업태와 공고에서 요구하는 필수 제출 서류가 정확히 맞는지 불확실해 접수하지 못하고 망설이는 상황입니다.",
      "opener": "서류 하나라도 잘못 내면 바로 탈락한다고 해서 걱정이 큰데 제가 공고에서 놓친 기준이 있는지 어떻게 확인하면 좋을까요?"
    }
  ],
  "prompt": "내가 고른 가상 사례의 사장님 역할로 4턴 동안 해설 없이 대화해 주시고, 역할을 안 적었으면 먼저 물어봐 주세요. 내가 정답을 바로 말하면 근거를 못 찾고, 공고나 첨부 서류를 직접 보도록 질문하면 스스로 오류를 찾아 다시 판단하게 연기해 주세요. 연습 중 실제 개인정보나 고객 정보, 매장 자료 입력은 금지하며 입력 시 즉시 중단해 주세요. 4턴 대화 후에는 코치로 전환해 질문, 근거 확인, 직접 재시도를 각각 0점부터 2점까지 채점해 이유와 보충 과제를 주고, 마지막에 '질문 n / 확인 n / 재시도 n' 형식으로 점수를 회신해 주세요."
};
const $=id=>document.getElementById(id);
const root=$('interview');
if(!root)return;
const str=v=>typeof v==='string'&&v.trim()!=='';
if(!C||typeof C!=='object'||!str(C.interviewTitle)||!str(C.prompt)||!Array.isArray(C.actors)||!C.actors.length||!C.actors.every(a=>a&&str(a.name)&&str(a.case)&&str(a.opener)))return;
const persona=$('persona'),scene=$('iv-scene'),caseEl=$('iv-case'),opener=$('iv-opener'),rolePrompt=$('role-prompt'),copyBtn=$('copy-role'),copyMsg=$('iv-copymsg'),myLine=$('my-line'),lineCheck=$('line-check'),lineResult=$('line-result'),mark=$('ai-mark'),makeDrill=$('make-drill'),aiMsg=$('ai-msg'),aiNext=$('ai-next'),clearBtn=$('clear-role'),title=$('iv-title'),intro=$('iv-intro');
if(!persona||!scene||!caseEl||!opener||!rolePrompt||!copyBtn||!copyMsg||!myLine||!lineCheck||!lineResult||!mark||!makeDrill||!aiMsg||!aiNext||!clearBtn||!title||!intro)return;
title.textContent=C.interviewTitle;
if(str(C.interviewIntro))intro.textContent=C.interviewIntro;else intro.hidden=true;
C.actors.forEach((a,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=a.name;persona.appendChild(o)});
const empty=el=>{while(el.firstChild)el.removeChild(el.firstChild)};
const para=(text,cls)=>{const p=document.createElement('p');if(cls)p.className=cls;p.textContent=text;return p};
const clearLine=()=>empty(lineResult);
const clearDrill=()=>{empty(aiNext);aiMsg.textContent=''};
const current=()=>persona.value===''?null:C.actors[Number(persona.value)]||null;
function setRole(){
const a=current();
myLine.value='';mark.value='';copyMsg.textContent='';clearLine();clearDrill();
if(!a){scene.hidden=true;caseEl.textContent='';opener.textContent='';rolePrompt.value='';copyBtn.disabled=true;return}
caseEl.textContent=a.case;opener.textContent=a.opener;scene.hidden=false;
rolePrompt.value=['[역할]',a.name,'','[상황]',a.case,'','[첫 대사]',a.opener,'',C.prompt].join('\n');
copyBtn.disabled=false;
}
persona.addEventListener('change',setRole);
function manualCopy(){rolePrompt.focus();rolePrompt.select();try{rolePrompt.setSelectionRange(0,rolePrompt.value.length)}catch(e){}copyMsg.textContent='자동 복사가 되지 않았어요. 선택된 글을 직접 복사해 주세요.'}
copyBtn.addEventListener('click',()=>{
const text=rolePrompt.value;
if(!text)return;
if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(text).then(()=>{copyMsg.textContent='복사했어요. AI 대화창에 붙여넣어 보내 주세요.'},manualCopy)}else manualCopy();
});
const VALUES=[
/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/,
/(?:(?:^|\D)0|\+82[-\s.]{0,2}0?)\d{1,2}[-–.\s)]{0,3}\d{3,4}[-–.\s]{0,3}\d{4}(?!\d)/,
/\d{6}\s*[-–]\s*[1-8]\d{6}/,
/\d{4}(?:[-–\s]\d{4}){3}/,
/\d{3,6}[-–]\d{2,6}[-–]\d{4,}/,
/\d{10,}(?!\d|\s*원)/
];
const WHO=/(?:고객|손님|회원|단골|직원)(?!\s*(?:센터|가입))(?:(?!공고|사업장|부서|기관|담당|가상|예시|에게(?!\s*받)|한테(?!\s*받)).){0,10}?(?:이름|성함|전화|번호|연락처|주소|명단|목록|정보|자료|데이터|계좌|생일|생년월일|메일)/.source;
const SECRET=/주민\s*(?:등록)?\s*번호|(?:카드|계좌|비밀|휴대폰|휴대\s*전화)\s*번호|개인\s*정보(?!\s*(?:처리|보호|수집|동의))|연락처\s*(?:목록|전부)|명단/.source;
const GIVE=/(?:(?!공고|사업장|가상|예시).){0,24}?(?:(?:보내|알려|올려|붙여|넣어|적어|써|불러|말해|말씀해|보여|공유해|전달해|입력해|복사해|전송해|제공해|넘겨|읽어|가르쳐)\s*(?:주(?:세|십|시겠|시죠|시고|시기|시길|셔|실\s*(?:수|래|까)|시?면\s*(?:감사|고맙|좋|돼|되|됩|안\s*(?:될까|되나)))|줘|줄래|줄\s*수|달라(?!고\s*하지|고\s*하면\s*안|는\s*말)|보세|보시겠)|(?:보내|올리|넣으|적으|붙이|입력하|말하|말씀하)\s*(?:세요|십시오|시겠)|(?:받을|볼|알)\s*수\s*있을까)/.source;
const DIRECT=/(?:은|는|이|가|을|를|도|만|좀|\s)*(?:주세|주십|주시겠|주실\s*수|줘|뭐(?:예요|에요|죠|야)|무엇인가|몇\s*번|어떻게\s*되(?:세|시|나))/.source;
const REQUEST=new RegExp('(?:'+WHO+'|'+SECRET+')(?:'+GIVE+'|'+DIRECT+')');
const HARMLESS=/(?:선정|합격|공고)\S*\s*명단|가상의?\s*(?:고객|손님|회원|단골|직원)/g;
const CUT=/[.!?。\n]+|말고|마시고|말아\s*주시고|마세요|말라\S*|않(?:고|게|도록)|빼고|뺀|제외(?:하고|한)|지우고|지운|가리고|가린|비워\s*두고|대신|없이|아니라|안\s*(?:되(?!나)|돼|됩)\S*/;
const risky=v=>{const t=v.normalize('NFKC');return VALUES.some(r=>r.test(t))||t.replace(HARMLESS,' ').split(CUT).some(s=>REQUEST.test(s))};
const ASK=/[?？]|까요|나요|가요|는지요|을까|어때|어떤|어떻게|무엇|뭐가|뭘|어디|언제|왜/;
const EVIDENCE=/근거|확인|어디서|어디에|어느|찾아|찾으|보여|출처|자료|기록|영수증|화면|숫자|증거/;
const TRY=/직접|해\s*보|눌러\s*보|적어\s*보|써\s*보|골라\s*보|다시\s*해|스스로|한\s*번\s*더/;
lineCheck.addEventListener('click',()=>{
clearLine();
const v=myLine.value.trim();
if(!v){lineResult.appendChild(para('대답을 한 문장 적은 뒤 눌러 주세요.','hint'));myLine.focus();return}
if(risky(v)){myLine.value='';lineResult.appendChild(para('실제 번호나 이메일, 또는 고객 자료를 달라는 말이 보여서 연습을 멈췄어요. 적으신 문장은 지웠습니다. 가상 예시로 바꿔 다시 적어 주세요.','warn'));myLine.focus();return}
const lines=['낱말만 살핀 힌트이고 AI 점수가 아닙니다.'];
lines.push(ASK.test(v)?'질문이 들어 있어요.':'질문이 아직 없어요. 예) 지금 어디까지 해 보셨어요?');
lines.push(EVIDENCE.test(v)?'근거를 찾게 하는 말이 들어 있어요.':'근거를 찾게 하는 말이 아직 없어요. 예) 그 숫자는 어느 화면에서 보셨어요?');
lines.push(TRY.test(v)?'사장님이 직접 해 보게 돕는 말이 들어 있어요.':'사장님이 직접 해 보게 돕는 말이 아직 없어요. 예) 그 칸만 직접 다시 눌러 보시겠어요?');
if(v.split(/[.?!。？！]+/).filter(s=>s.trim()).length>1)lines.push('한 문장으로 줄이면 사장님이 따라오기 쉬워요.');
lineResult.appendChild(para(lines.join('\n'),'summary'));
});
myLine.addEventListener('input',clearLine);
const SP='[ \t\u00a0\u3000]';
const MARK=new RegExp('^\\s*'+['질문','(?:근거'+SP+'*)?확인','(?:직접'+SP+'*)?재시도'].map(k=>'(?:'+k+SP+'*[:：]?'+SP+'*)?([0-2])(?:'+SP+'*점)?').join('(?:'+SP+'*[/,]'+SP+'*|'+SP+'+)')+'\\s*$');
const DRILL=[
{key:'질문',task:'사장님 첫 대사를 다시 읽고 답을 말하기 전에 되묻는 질문 세 개를 적어 보세요. 예) 지금 화면에서 어디까지 해 보셨어요?',pass:'세 문장이 모두 질문으로 끝나고 정답을 먼저 알려 주는 말이 없으면 통과입니다.'},
{key:'확인',task:'사장님이 한 말에서 근거가 될 화면이나 자료를 찾게 하는 말 두 개를 적어 보세요. 예) 그 금액은 어느 영수증에서 보셨어요?',pass:'두 문장 모두 사장님이 화면이나 자료를 다시 들여다보게 만들면 통과입니다.'},
{key:'재시도',task:'사장님이 막힌 장면을 하나 떠올리고 강사가 대신 하지 않고 다시 해 보게 하는 말 두 개를 적어 보세요. 예) 그 칸만 다시 직접 눌러 보시겠어요?',pass:'두 문장 모두 사장님 손으로 다시 시도하는 순서가 들어 있고 강사가 대신 고쳐 주는 말이 없으면 통과입니다.'}
];
function block(head,task,pass){const h=document.createElement('h3');h.textContent=head;aiNext.appendChild(h);aiNext.appendChild(para('연습\n'+task+'\n\n성공 판정\n'+pass,'summary'))}
function drill(){
clearDrill();
const m=MARK.exec(mark.value);
if(!m){mark.value='';aiMsg.textContent='0에서 2 사이 숫자 세 개만 받아요. 질문 1 / 확인 2 / 재시도 0 처럼 적어 주세요.';mark.focus();return}
const s=[Number(m[1]),Number(m[2]),Number(m[3])];
const low=Math.min(s[0],s[1],s[2]);
if(low===2){block('새로운 상황 심화 연습 5분','다른 사장님을 골라 새로운 상황에서 한 번 더 연습해 보세요.','새로운 상황에서도 세 항목 모두 2점을 받으면 통과입니다.');aiMsg.textContent='세 항목 모두 만점이라 심화 연습을 골랐어요.';return}
DRILL.forEach((d,i)=>{if(s[i]===low)block(d.key+' 보충 연습 5분',d.task,d.pass)});
aiMsg.textContent='가장 낮은 항목으로 보충 연습을 골랐어요.';
}
makeDrill.addEventListener('click',drill);
mark.addEventListener('input',clearDrill);
mark.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();drill()}});
mark.addEventListener('paste',e=>{
e.preventDefault();
const t=e.clipboardData?e.clipboardData.getData('text'):'';
const joined=mark.value.slice(0,mark.selectionStart)+t+mark.value.slice(mark.selectionEnd);
const ok=[t,joined].find(x=>MARK.test(x));
clearDrill();
mark.value=ok===undefined?'':ok.trim();
if(ok===undefined)aiMsg.textContent='평가 원문은 받지 않아요. 점수 숫자 세 개만 적어 주세요.';
});
mark.addEventListener('drop',e=>{e.preventDefault()});
function clearAll(){persona.value='';setRole()}
clearBtn.addEventListener('click',()=>{clearAll();copyMsg.textContent='면접 연습 칸을 모두 비웠어요.';persona.focus()});
// app.js의 resetAll()만 이 이벤트를 보낸다. 점검 저장, 불러오기, 수업 날짜 변경에는 면접 칸을 그대로 둔다.
// 이 파일이 app.js보다 늦게 실행되어 첫 이벤트를 놓쳐도 아래 setRole()이 처음 상태를 맞춘다.
window.addEventListener('synk-coach-reset',clearAll);
window.addEventListener('pageshow',e=>{if(e.persisted)clearAll()});
setRole();
root.hidden=false;
})();

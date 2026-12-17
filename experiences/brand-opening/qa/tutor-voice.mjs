// 시험이 함께 쓰는 튜터 말투 잣대(2026-12-17). 마린과 까몽이 퇴역해 튜터는 유주와 노야, 몽글은 길동무다.
// 유주와 노야의 잣대는 캐릭터 바이블(docs/캐릭터/오리지널5종_화보_20261208/캐릭터바이블_상세.md 「다섯 줄 규칙」, 12-09 유호님 확정)을
// tools/혼잣말검사.js ⑤-b와 같은 꼴로 옮긴 것이다. 낫표 안(「감사합니다.」처럼 배우는 말)은 그 화자의 말투가 아니라 빼고 잰다.
export const TUTOR_IDS=Object.freeze(['yuzu','noya','mongle']);
export const TUTOR_NAMES=Object.freeze({yuzu:'유주',noya:'노야',mongle:'몽글'});
const quoteless=text=>String(text||'').replace(/「[^」]*」/g,'「X」');
// 해요체는 문장 끝 어미로만 잰다(「필요한」 · 「조용히」처럼 낱말 안의 「요」는 세지 않는다).
const polite=sentence=>/[요죠][.,?!…~)」』"'\s]*$/.test(sentence);

// 노야는 한 발 물러서서 꿰뚫는다: 해요체(문장 끝 「요」), 느낌표, 호들갑(우와 · 최고야 · 대박 · 시끄러워)이 없다.
export function noyaVoice(text){
 const plain=quoteless(text);
 return !!plain&&!/요(?=[.,?!…~]|$)/.test(plain)&&!/!/.test(plain)&&!/우와|최고야|대박|시끄러워/.test(plain);
}
// 유주는 해요체로 쉼을 건넨다: 마지막 문장이 해요체이고, 반말로 끝나는 문장과 재촉(빨리 · 당장 · 서둘러 · 밤새우자)이 없다.
export function yuzuVoice(text){
 const plain=quoteless(text),sentences=plain.split(/(?<=[.?!])\s+/).filter(Boolean);
 if(!sentences.length||!polite(sentences.at(-1)))return false;
 if(sentences.some(sentence=>!polite(sentence)&&/[어아야지네래해자까니와가봐게데든][.?!]$/.test(sentence)))return false;
 return !/빨리|당장|서둘러|서두르자|밤새우자|어서 해/.test(plain);
}
// 몽글은 세상에 묻는다: 낫표 밖에 물음표나 느낌표가 있다.
export const mongleVoice=text=>/[!?]/.test(quoteless(text));

// 시그니처 교차: 「어머」는 노야, 「여기까지예요」는 유주만 쓴다(「어머니」 · 「어머님」은 낱말이라 밖이다).
function signatureOwnedElsewhere(id,text){
 const plain=quoteless(text);
 return (id!=='noya'&&/어머(?!니|님)/.test(plain))||(id!=='yuzu'&&/여기까지예요/.test(plain));
}
export function tutorVoice(id,text){
 if(!text||signatureOwnedElsewhere(id,text))return false;
 return id==='yuzu'?yuzuVoice(text):id==='noya'?noyaVoice(text):id==='mongle'?mongleVoice(text):false;
}

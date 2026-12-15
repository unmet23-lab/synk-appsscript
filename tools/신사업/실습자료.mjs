// 내부 자료 검증 전용. 고객 주문, 계좌, 발송 경로가 없다.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gift,practice} from './첫시험.mjs';
const job = JSON.parse(readFileSync(new URL('../../experiences/path-vr/workday/jobs/hotel-front/job.json', import.meta.url)));
const check=(ok)=>{if(!ok) throw Error('실습 원본 또는 표기 선택 확인 필요')};
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const examples=[
 ['Ну','누'],['Бат','바트'],['Анужин','아누진'],['Батболд','바트볼드'],['Ариунболд','아리운볼드'],
 ['Батэрдэнэ','바트에르데네'],['Ариунэрдэнэ','아리운에르데네'],['Эрдэнэмөнхбат','에르데네뭉흐바트'],
 ['Наран','나란'],['Наран','나랑'],['Наран'],['Наран','다른'],[''],['<tag>'],['Наран','나랑\u200b']
];
export function proof(name,selected){
 check(typeof name==='string'&&typeof selected==='string'&&/^[가-힣]{1,8}$/u.test(selected));
 const card=gift(name,selected);
 check(card.state==='proof' && card.selected===selected && card.letters.map(x=>x.syllable).join('')===selected);
 return card;
}
export function logbook(source=job){
 const scene=source.scenes.find(s=>s.id==='shift-end'), step=scene.steps.find(s=>s.id==='logbook');
 const {tool,options,prompt}=step;
 const keys=['bill','early','noise','heating'];
 check(tool.rows.length===4&&options.length===4&&keys.every((id,i)=>options[i].id===id&&
   tool.rows[i][0].startsWith(options[i].label.split(' ')[0])&&
   tool.rows[i][1].endsWith('끝')===(i!==3)&&options[i].then[0]?.text));
 check(tool.rows[3][0]==='1208호 난방 고장'&&tool.rows[3][1]==='시설팀에 부탁함 · 담요 보냄');
 return {id:'logbook',question:prompt,tool,answer:'heating',
   options:options.map(o=>({id:o.id,label:o.label,feedback:o.then[0].text})),
   task:scene.steps.find(s=>s.id==='shift-report').prompt,example:scene.steps.find(s=>s.id==='shift-report').items.find(s=>s.id==='heating').text};
}
export function cases(source=job){
 const result=[...practice(source),logbook(source)];
 check(digest(result)==='326a99b529b802529c9cdafb8e5a9634b235d5664d1ea3f3a02d005650dfeaa9');
 return result;
}

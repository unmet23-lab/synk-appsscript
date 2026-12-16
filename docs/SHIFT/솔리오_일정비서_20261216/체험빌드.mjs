// 카본 원고에 브랜드 글꼴과 한 주 실험 결과만 담는다. 파일 하나로 오프라인 실행 가능.
import fs from 'node:fs';
import path from 'node:path';
import fonts from '../../../tools/lib/브랜드폰트.js';
import {preview} from './한주.mjs';

const root=path.resolve(import.meta.dirname,'../../..');
const asset=name=>path.join(root,'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts',name);
const embed=(face,file,weight)=>"@font-face{font-family:'"+face+"';src:url(data:font/woff2;base64,"+
  fs.readFileSync(asset(file)).toString('base64')+") format('woff2');font-weight:"+weight+";font-display:swap}";
const source=fs.readFileSync(path.join(import.meta.dirname,'체험.html.in'),'utf8');
const week=preview();
if(week.options.length!==2 || week.options.some(o=>o.days.length!==5))throw Error('한 주 자료 확인 필요');
const contents=JSON.stringify(week).replaceAll('<','\\u003c');
const result=fonts.심기(source
  .replace('/*@@fonts@@*/',()=>[embed('Inter Tight','InterTight.woff2','100 900'),embed('SYNK Latin','SYNKLatin-SemiBold.woff2','600')].join('\n'))
  .replace('@@week@@',()=>contents)).html;
if(result.includes('@@') || !result.includes(contents) || !fonts.심겼나(result))throw Error('글꼴과 일정 포함 여부 확인 필요');
const output=path.join(root,'.tmp','solio-agenda-1216','index.html');
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,result);
console.log(output);

"""기존 세 글자 견본의 위치, 같은 크기에서 필요한 너비와 쓰기 칸을 가상 표기로 측정."""
import json
import subprocess
import time
from pathlib import Path
from 견본 import W, M, pdfmetrics, register

here = Path(__file__).resolve().parent
test = """
import {examples,proof,logbook,cases} from './실습자료.mjs';
const t=performance.now();
const bank=examples.map(([a,b])=>{try {const {selected,letters}=proof(a,b);return {selected,letters}}catch{return null}});
const start=performance.now(),x=logbook(),mid=performance.now();cases();
console.log(JSON.stringify({bank,giftMs:start-t,logMs:mid-start,checkMs:performance.now()-mid,
  log:x.options.map((o,i)=>[o.label,x.tool.rows[i][1],o.feedback])}))
"""
data=json.loads(subprocess.check_output(["node","--input-type=module","-e",test], cwd=here, encoding="utf8"))
register()
def measure(card):
    if not card:
        return ["보류"]
    letters=card["letters"]
    k=len(letters)
    first=28
    last=first+(k-1)*110+pdfmetrics.stringWidth(letters[-1]["syllable"],"Head",163)
    # 별도의 한 줄 조판과 구판의 대각선 조판을 혼동하지 않는다.
    return [card["selected"]," / ".join("".join(e["parts"]) for e in letters),k,
            round(last-first,1),first,round(W-last,1),round((W-2*M)/k,1),k==3]
start=time.perf_counter()
rows=[measure(c) for c in data.pop("bank")]
print(json.dumps({**data,"layoutMs":(time.perf_counter()-start)*1000,"rows":rows},ensure_ascii=False))

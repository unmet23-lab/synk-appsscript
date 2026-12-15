"""승인한 표기 / 검증된 LIFE 실습으로 사내 대조용 파일을 만든다. 네트워크 호출 없음."""
import json
import math
import sys
from pathlib import Path
from io import BytesIO
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.lib.colors import HexColor
import pymupdf as pdf
from 견본 import register, sheet, header, line, rule, W, H, M, BLACK, WHITE, CORAL, GREY, MARK

STAMP = "검토용   /   발송 금지"
INK = "#1548DD"
LIGHT = "#E9F0FF"
width = pdfmetrics.stringWidth


def fit(s, face, size, limit):
    if not s or any(ord(ch) not in pdfmetrics.getFont(face).face.charWidths for ch in s if ch != " "):
        raise ValueError("missing glyph")
    return min(size, limit / width(s, face, 1))


def wrap(s, face, size, limit):
    lines = [""]
    for word in s.split():
        if width(word, face, size) > limit:
            raise ValueError("word overflow")
        candidate = (lines[-1] + " " + word).strip()
        if width(candidate, face, size) <= limit:
            lines[-1] = candidate
        else:
            lines.append(word)
    return lines


def footer(c, num):
    rule(c, 652)
    line(c, M, 676, STAMP, 10, "Body", GREY)
    line(c, W-M, 676, num, 10, "Bold", BLACK, "right")


def check(path, count, required):
    with pdf.open(path) as doc:
        if len(doc) != count:
            raise ValueError("page count")
        for i, page in enumerate(doc):
            text = "".join(page.get_text().split())
            if "발송금지" not in text or "\ufffd" in text or any(v not in text for v in required[i]):
                raise ValueError("proof mismatch")
            for word in page.get_text("words"):
                if not page.rect.contains(pdf.Rect(word[:4])):
                    raise ValueError("page overflow")


from functools import lru_cache
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from 견본 import BRAND


@lru_cache(maxsize=1)
def glyph_font():
    f=TTFont(BRAND / "SUIT" / "SUIT-Variable.woff2")
    return instantiateVariableFont(f,{"wght":900},inplace=True)


def name_proof(out, card):
    dst = "name-gift.pdf"
    c = sheet(out, dst, "SYNK   /   Hangeul")
    name = card["selected"]
    letters = card["letters"]
    n = len(letters)
    if not 1 <= n <= 8 or name != "".join(r["syllable"] for r in letters):
        raise ValueError("invalid spelling")
    # 첫 글자의 획을 마스크 삼아 자모 수만큼 인쇄한 띠를 넣는다.
    ink="#141414"
    red="#C42D24"
    paper="#FFF8EC"
    c.setFillColor(HexColor(paper))
    c.rect(0,0,W,H,fill=1,stroke=0)
    c.drawImage(str(MARK/"synk-entertainment-dark.png"),M,H-49,147,23,preserveAspectRatio=True,anchor="w",mask="auto")
    line(c,W-M,44,"HANGEUL",12,"Bold",red,"right")
    c.saveState()
    path=c.beginPath()
    path.rect(M,H-365,W-2*M,284)
    c.clipPath(path,stroke=0)
    size=360
    # 장식도 고른 첫 음절의 실제 윤곽으로 그린다. PDF 추출 텍스트와 분리한다.
    from fontTools.pens.basePen import BasePen
    class Outline(BasePen):
        def _moveTo(self,p): shape.moveTo(*p)
        def _lineTo(self,p): shape.lineTo(*p)
        def _curveToOne(self,p,q,r): shape.curveTo(*p,*q,*r)
        def _closePath(self): shape.close()
    font=glyph_font()
    glyphs=font.getGlyphSet()
    first=glyphs[font.getBestCmap()[ord(name[0])]]
    shape=c.beginPath()
    first.draw(Outline(glyphs))
    scale=size/font["head"].unitsPerEm
    c.translate((W-first.width*scale)/2,H-357)
    c.scale(scale,scale)
    c.setFillColor(HexColor(red))
    c.drawPath(shape,stroke=0,fill=1,fillMode=1)
    c.clipPath(shape,stroke=0,fill=0,fillMode=1)
    count=sum(len(e["parts"]) for e in letters)
    c.setStrokeColor(HexColor(paper))
    for i in range(12+count):
        y=(i/(11+count))*260/scale
        c.setLineWidth((.5+1.45*math.sin(math.pi*i/(11+count)))/scale)
        c.bezier(-80,y-130,260,y+245,520,y-186,1100,y+144)
    c.restoreState()
    cols=n if n<=4 else math.ceil(n/2)
    groups=[name[i:i+cols] for i in range(0,n,cols)]
    size=min(fit(s,"Head",130 if n<=4 else 77,W-2*M-12) for s in groups)
    for j,s in enumerate(groups):
        gap=min(10,(W-2*M-width(s,"Head",size))/max(1,len(s)-1))
        x=(W-width(s,"Head",size)-(len(s)-1)*gap)/2
        for ch in s:
            line(c,x,(497 if n<=4 else 448+j*82),ch,size,"Head",ink)
            x+=width(ch,"Head",size)+gap
    line(c,W/2,589,card["name"],fit(card["name"],"Bold",30,W-2*M-6),"Bold",red,"center")
    line(c,W/2,616,"나의 한글 이름",13,"Body",ink,"center")
    line(c,W/2,680,STAMP,9,"Body",GREY,"center")
    line(c,W-M,680,"01 / 02",10,"Bold",BLACK,"right")
    c.showPage()
    header(c, "entertainment", "HANGEUL   /   02")
    line(c, M, 132, name, fit(name, "Head", 49, W-2*M-1), "Head")
    line(c, M, 162, "내 이름을 한 글자씩 써 봐요.", 16)
    for j, text in enumerate(groups):
        pitch = min(129, (W-2*M)/cols)
        top = (202 if len(groups) == 1 else 178+j*230)
        box = min(99, pitch-12) if len(groups) == 1 else 57
        for i, ch in enumerate(text):
            x = W/2+(i-(len(text)-1)*.5)*pitch
            parts = "  ".join(letters[j*cols+i]["parts"])
            line(c, x, top+45, ch, 49, "Head", BLACK, "center")
            line(c, x, top+75, parts, fit(parts,"Head",17,pitch-6), "Head", BLACK, "center")
            y = H-top-92-box
            c.setLineWidth(.65)
            c.setStrokeColor(HexColor("#A5A5A5"))
            c.rect(x-box/2,y,box,box)
            c.setDash(2,3)
            c.line(x,y,x,y+box)
            c.line(x-box/2,y+box/2,x+box/2,y+box/2)
            c.setDash()
            line(c,x,top+92+box*.73,ch,box*.63,"Body","#C9C9C9","center")
            for blank in range(2 if len(groups)==1 else 1):
                by=y-(blank+1)*(box+10)
                c.rect(x-box/2,by,box,box)
                c.setDash(2,3)
                c.line(x,by,x,by+box)
                c.line(x-box/2,by+box/2,x+box/2,by+box/2)
                c.setDash()
    footer(c, "02 / 02")
    c.save()
    check(out/dst,2,[[name],[name]])


def text_block(c, value, top, bottom, size=15, face="Body", color=BLACK):
    fit(value,face,size,W-2*M)
    for s in wrap(value,face,size,W-2*M):
        if top > bottom:
            raise ValueError("paragraph overflow")
        line(c,M,top,s,size,face,color)
        top += size*1.38


def tidy(value):
    return value.replace(" · ", "   /   ")


def workbook(out, order):
    tasks=order["tasks"]
    for answers in [False,True]:
        filename="instructor.pdf" if answers else "training.pdf"
        c=sheet(out,filename,"SYNK   /   Front desk")
        required=[]
        for i,t in enumerate(tasks):
            header(c,"shift",order["branch"]+"   /   "+("KEY" if answers else "LAB")+"  %02d"%(i+1))
            line(c,M,123,t["title"],fit(t["title"],"Head",31,375),"Head")
            question=t["question"].split(". ",1)
            if len(question)==2:
                text_block(c,question[0]+".",164,164,17)
                text_block(c,question[1],191,191,17)
            else:
                text_block(c,t["question"],167,216,17)
            rule(c,225,BLACK)
            answer=next(o for o in t["options"] if o["id"]==t["answer"])
            if not answers:
                line(c,M,252,tidy(t["tool"]["title"]),14,"Head",INK)
                for j,(a,b) in enumerate(t["tool"]["rows"]):
                    y=286+29*j
                    line(c,M,y,a,fit(a,"Body",14,154))
                    line(c,198,y,tidy(b),fit(tidy(b),"Body",14,209),"Body",BLACK)
                if t["tool"].get("note"):
                    line(c,M,380,t["tool"]["note"],12,"Body",GREY)
                rule(c,403)
                for j,o in enumerate(t["options"]):
                    y=442+32*j
                    line(c,M,y,chr(65+j),12,"Bold",INK)
                    line(c,M+30,y,o["label"],16,"Body")
                    c.setStrokeColor(HexColor("#8C8C8C"))
                    c.rect(W-M-13,H-y-1,12,12,stroke=1,fill=0)
                prompt=t["task"].replace("그대로 말해 보세요","인계할 내용을 말해 보세요")
                if t["id"]=="bus":
                    prompt="손님께 탈 수 있는 가장 늦은 버스와 길이 막힐 때를 대비해 추천하는 버스를 함께 안내해요."
                text_block(c,prompt,589,615,14,"Head")
                rule(c,636)
            else:
                for j,o in enumerate(t["options"]):
                    y=252+j*(69 if len(t["options"])==4 else 86)
                    color=INK if o==answer else BLACK
                    line(c,M,y,chr(65+j),13,"Bold",color)
                    line(c,M+30,y,o["label"],16,"Head",color)
                    if t["id"]=="bus":
                        # 원본에 고정된 50분 소요와 각 선택지의 출발 시각으로 근거를 계산한다.
                        hours,mins=int(o["id"][3:5]),int(o["id"][5:])
                        hh,mm=divmod(hours*60+mins+50,60)
                        evidence=f"예상 도착 {hh:02d}:{mm:02d}   /   " + ("정체에 대비한 추천 시간" if j==0 else "오후 1시 전 도착 가능한 마지막 편" if j==1 else "오후 1시를 넘겨 도착")
                    else:
                        evidence=t["tool"]["rows"][j][1].replace(" · 끝"," 완료").replace("지배인이 방을 옮겨 드림 완료","객실 변경 완료")
                        if t["id"]=="minibar":
                            evidence="객실 정비팀 확인표   /   "+evidence
                        if t["id"]=="logbook" and j==3:
                            evidence+="   /   다음 근무자가 방문 여부 확인"
                    line(c,M+30,y+24,evidence,fit(evidence,"Body",13,W-2*M-30),"Body",GREY)
                rule(c,536)
                line(c,M,562,t["guide"],13,"Head",BLACK)
                text_block(c,t["model"],588,638,14)
            footer(c,"%02d / %02d"%(1+len(required),len(tasks)))
            required.append([answer["label"].replace(" ","")])
            c.showPage()
        c.save()
        check(out/filename,len(tasks),required)


def screen(out, branch, task, ix, step, alternate=False):
    reveal=step>=3
    # 한 문제에서 선택한 근거 행과 설명을 드러내는 교사용 화면.
    buf=BytesIO()
    c=canvas.Canvas(buf,pagesize=(960,540),invariant=1)
    def label(x,y,s,sz,maxw,face="Body",color=BLACK):
        if alternate and face in ("Head","Body") and sz>=16:
            face="Head" if face=="Body" else "Body"
            color=BLACK if color==INK else color
        actual=fit(s,face,sz,maxw)
        if actual < 11 or actual < sz*.75:
            raise ValueError("frame overflow")
        c.setFillColor(HexColor(color))
        c.setFont(face,actual)
        c.drawString(x,540-y,s)
    def block(x,y,w,h,col):
        if alternate and col==LIGHT:
            col="#F1F1F1"
        c.setFillColor(HexColor(col))
        c.rect(x,540-y-h,w,h,stroke=0,fill=1)
    c.drawImage(str(MARK/"synk-shift-dark.png"),42,482,158,23,preserveAspectRatio=True,anchor="w",mask="auto")
    label(705,50,branch+"     /     LAB  %02d"%(ix+1),15,214,"Bold")
    block(42,72,876,1,BLACK)
    if step==0:
        label(81,136,"01    /    03",14,220,"Bold",INK)
        label(81,219,task["title"],58,810,"Head")
        for j,s in enumerate(wrap(task["question"],"Body",31,795)):
            label(83,292+j*50,s,31,795)
    if step==5:
        label(76,124,"03    /    03",14,220,"Bold",INK)
        label(76,169,task["title"],24,790,"Head",INK)
        for j,s in enumerate(wrap(task["model"],"Head",29,800)):
            label(76,239+j*45,s,29,800,"Head")
    if step in [0,5]:
        label(42,491,task["task"],16,665,"Body",GREY)
        label(780,491,STAMP,12,138,"Body",GREY)
        c.save()
        with pdf.open(stream=buf.getvalue(),filetype="pdf") as doc:
            doc[0].get_pixmap(matrix=pdf.Matrix(2,2)).save(out/("%02d.png"%(6*ix+step+1)))
        return
    label(42,132,task["title"],40,650,"Head")
    label(42,180,task["question"],21,876,"Body")
    label(42,231,tidy(task["tool"]["title"]),17,510,"Head",GREY)
    ans=next(o for o in task["options"] if o["id"]==task["answer"])
    for j,(a,b) in enumerate(task["tool"]["rows"]):
        y=253+j*45
        active=reveal and j==(1 if step==4 and task["id"]=="minibar" else task["row"])
        block(42,y+42,510,1,INK if active else "#C8C8C8")
        label(55,y+28,a,17,202,"Head" if active else "Body",INK if active else BLACK)
        label(266,y+28,tidy(b),17,270,"Body",INK if active else BLACK)
    if task["tool"].get("note"):
        label(42,416,task["tool"]["note"],15,510,"Body",GREY)
    if step==1:
        label(596,252,"02    /    03",14,230,"Bold",INK)
        for j,s in enumerate(wrap(task["task"],"Head",22,310)):
            label(595,302+j*33,s,22,310,"Head",INK)
    elif step==2:
        for j,o in enumerate(task["options"]):
            y=253+j*45
            label(600,y+29,chr(65+j),17,20,"Bold",INK)
            label(638,y+29,o["label"],19,280,"Head")
    else:
        label(596,275,ans["label"] if step==3 else task["heading"],27,320,"Head",INK)
        lines=wrap(ans["feedback"] if step==3 else task["model"],"Body",17,314)
        if len(lines)>6: raise ValueError("frame lines")
        for j,s in enumerate(lines): label(597,311+j*24,s,17,317)
    if step!=1: label(42,491,task["task"],16,665,"Body",GREY)
    label(780,491,STAMP,12,138,"Body",GREY)
    c.save()
    with pdf.open(stream=buf.getvalue(),filetype="pdf") as doc:
        doc[0].get_pixmap(matrix=pdf.Matrix(2,2)).save(out/("%02d.png"%(6*ix+step+1)))


def main():
    req=json.load(sys.stdin)
    out=Path.cwd()
    register()
    for i,card in enumerate(req.get("cards",[])):
        d=out/("gift-%02d"%(i+1))
        d.mkdir()
        name_proof(d,card)
    if "tasks" in req:
        workbook(out,req)
        frames=out/"정지"
        frames.mkdir()
        alt=out/"대안"
        alt.mkdir()
        for i,t in enumerate(req["tasks"]):
            for r in range(6):
                screen(frames,req["branch"],t,i,r)
                screen(alt,req["branch"],t,i,r,True)


if __name__=="__main__":
    main()

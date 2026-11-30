"""비공개로 보존한 Gmail 영수증 원문에서 공급자가 명시한 결제 한 건을 읽는다."""
from datetime import datetime
from decimal import Decimal
import hashlib
import json
import re
import stat

CURRENCIES = {"₩":"KRW","€":"EUR","£":"GBP","US$":"USD","USD":"USD","KRW":"KRW","EUR":"EUR","GBP":"GBP","CAD":"CAD","AUD":"AUD"}
VALUE=r"(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]{1,4})?"


def money(line):
    line=re.sub(r"^(?:매월|매년|일회성 결제)\s*","",line.strip())
    m=re.fullmatch(r"(US\$|₩|€|£|USD|KRW|EUR|GBP|CAD|AUD)\s*("+VALUE+r")",line)
    if m:
        return CURRENCIES[m[1]],str(Decimal(m[2].replace(",","")))
    m=re.fullmatch(r"\$?\s*("+VALUE+r")\s+(USD|KRW|EUR|GBP|CAD|AUD)",line)
    if m:
        return m[2],str(Decimal(m[1].replace(",","")))
    return None  # $만으로는 USD, CAD, AUD를 구분할 수 없다.


def english_date(value):
    for fmt in ("%B %d, %Y","%b %d, %Y"):
        try:
            return datetime.strptime(value,fmt).date()
        except ValueError:
            continue
    raise ValueError("발행 날짜 재확인")


def labelled_code(text, labels):
    """서로 다른 줄의 다른 항목 이름을 결제 번호로 쓰지 않는다."""
    for label in labels:
        pattern=r"(?im)^"+re.escape(label)+r"[ \t]*:?[ \t]*(?:\r?\n[ \t]*)?([A-Z0-9][A-Z0-9_-]{2,99})[ \t]*$"
        values={s for s in re.findall(pattern,text) if re.search(r"[0-9_-]",s)}
        if len(values)==1:
            return values.pop()
    return ""


def issuer_file(file,limit):
    meta=file.lstat()
    return not file.is_symlink() and not getattr(meta,"st_file_attributes",0) & stat.FILE_ATTRIBUTE_REPARSE_POINT and 0<meta.st_size<=limit


def invoice_currency(folder, source_key, receipt, amount, invoice="", refund=False):
    """한 대화의 결제 영수증과 통화 코드가 적힌 청구서를 발행 번호와 총액으로 맞춘다."""
    try:
        import pymupdf
    except ImportError:
        return None
    docs=[]
    for f in sorted(folder.glob(source_key+"-*.pdf")):
        if not issuer_file(f,20*1024*1024):
            continue
        data=f.read_bytes()
        try:
            with pymupdf.open(stream=data,filetype="pdf") as pdf:
                if pdf.needs_pass:
                    continue
                # 정산 내역이 긴 발급처도 첫 장의 영수증 번호와 끝 장의 통화·합계를 함께 확인한다.
                pages=sorted(set(range(min(128,len(pdf))))|set(range(max(0,len(pdf)-6),len(pdf))))
                text="\n---PAGE---\n".join(pdf[page].get_text() for page in pages).replace("\xa0"," ")
        except (ValueError,RuntimeError):
            continue
        inv=re.search(r"(?im)^Invoice number\s+([A-Z0-9][A-Z0-9_-]+)\s*$",text)
        if inv:
            docs.append((inv[1],text,{"증빙":"메일첨부/"+f.name,"증빙SHA256":hashlib.sha256(data).hexdigest()}))
    verb="refunded" if refund else "paid"
    base=[(inv,proof) for inv,text,proof in docs if re.search(r"(?im)^Receipt number\s+"+re.escape(receipt)+r"\s*$",text)
          and re.search(r"(?im)^\$"+re.escape(amount)+" "+verb+r" on ",text)]
    if invoice and not refund:
        base.append((invoice,None))
    pairs=[]
    for inv,original in base:
        for other,text,proof in docs:
            if inv!=other:
                continue
            printed_amount=VALUE if refund else re.escape(amount)
            match=re.search(r"(?im)^Amount due\s+\$(?:"+printed_amount+r")\s+(USD|CAD|AUD)\s*$",text)
            if match:
                pairs.append((match[1],[original,proof] if original else [proof]))
    return pairs[0] if pairs and len({p[0] for p in pairs})==1 else None


def provider_receipts(doc,folder):
    if folder is None:
        return [],False
    candidates=[]
    broken=False
    for f in sorted(folder.glob(doc["sourceKey"]+"-*.json")):
        if not issuer_file(f,200000):
            broken=True
            continue
        data=f.read_bytes()
        try:
            portal=json.loads(data.decode("utf-8"))
        except (UnicodeError,ValueError):
            broken=True
            continue
        if not isinstance(portal,dict) or portal.get("sourceKey")!=doc["sourceKey"]:
            broken=True
            continue
        if portal.get("provider")!="cashier-my4a.pipopay.com" and not (portal.get("provider")=="f-p.sgsnssdk.com" and portal.get("providerPath")=="/pipo_fe/invoice/preview"):
            continue
        body=portal.get("body")
        if not isinstance(body,str):
            broken=True
            continue
        if "This is a Receipt for your purchase" not in body or "ByteDance Pte. Ltd." not in body:
            continue
        fields=[line.strip() for line in body.splitlines() if line.strip()]
        try:
            receipt=fields[fields.index("Receipt No:")+1]
            date=datetime.strptime(fields[fields.index("Receipt Date:")+1],"%Y-%m-%d").date()
            order=fields[fields.index("Order Number:")+1]
            values=[money(line) for line in fields[:fields.index("Subtotal:")] if money(line)]
        except (IndexError,ValueError):
            continue
        if len(values)!=4 or len({v[0] for v in values})!=1 or "Total:" not in fields or "Amount in ("+values[0][0]+")" not in fields:
            continue
        item,subtotal,tax,total=[Decimal(v[1]) for v in values]
        if not (item==subtotal and subtotal+tax==total and total>0) or not all(re.fullmatch(r"[A-Za-z0-9_-]{6,100}",v) for v in (receipt,order)):
            continue
        candidates.append({"거래일":date.isoformat(),"가맹점명":"ByteDance Pte. Ltd.","서비스":"CapCut" if "capcut" in body.lower() else "","종류":"청구","금액":str(total),"통화":values[0][0],"발급자":"ByteDance Pte. Ltd.","발급거래번호":receipt,"주문번호":order,"상태":"결제완료","증빙위치":"receipt:"+receipt,"보조증빙":[{"증빙":"발급처영수증/"+f.name,"증빙SHA256":hashlib.sha256(data).hexdigest()}]})
    unique={}
    for row in candidates:
        key=row["발급거래번호"]
        if key not in unique:
            unique[key]=row
        elif unique[key] is not None and any(unique[key][field]!=row[field] for field in ("금액","통화","거래일","주문번호")):
            unique[key]=None
            broken=True
    return [row for row in unique.values() if row],broken


def paid_record(doc,body,attachments=None):
    sender=doc.get("sender","").casefold()
    text=body.replace("\u00ad","").replace("\u00a0"," ")
    extra=[]
    refund=False
    if sender=="google.com" and "Google Play" in doc.get("subject","") and "주문 영수증" in doc["subject"]:
        number=re.search(r"(?m)^주문 번호:\s*([A-Z]{3}\.\d{4}-\d{4}-\d{4}-\d{5}(?:\.\.\d+)?)\s*$",text)
        when=re.search(r"(?m)^주문 날짜:\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.",text)
        total=re.search(r"(?m)^합계:\s*\n([^\n]+)",text)
        product=re.search(r"(?m)^상품\s*\n가격\s*\n([^\n]+)",text)
        if not all((number,when,total,product)) or "결제 방법:" not in text or re.search(r"(?m)^(?:주문 상태|결제 상태):\s*(?:취소|실패|대기|무료 체험)|^(?:주문이 취소되었습니다|주문을 취소했습니다|결제가 완료되지 않았습니다)",text):
            return None
        m=money(total[1])
        issuer=merchant="Google Play"
        service=product[1].strip()
        event=order=number[1]
        date=datetime(*(int(i) for i in when.groups())).date()
    elif sender in {"mail.anthropic.com","stripe.com","suno.com","openai.com","mail.openai.com"}:
        merchant_line=re.search(r"(?im)^(Receipt|Refund) from ([^\n#\[]+?)\s*$",text)
        if not merchant_line:
            return None
        refund=merchant_line[1].lower()=="refund"
        number=re.search(r"(?im)^Receipt (?:#|number\s+)([A-Za-z0-9-]+)\s*$",text)
        when=re.search(r"(?im)^"+(r"Refunded on\s+" if refund else r"(?:Paid(?: on)?\s+|Date paid\s+)")+r"([A-Za-z]+ \d{1,2}, \d{4})",text)
        total=re.search(r"(?im)^Refund from [^\n]+\n([^\n]+)\nRefunded on " if refund else r"(?im)^Amount paid\s*\n([^\n]+)",text)
        if not all((merchant_line,number,when,total)):
            return None
        m=money(total[1])
        merchant=issuer=merchant_line[2].strip()
        service=""
        event=number[1]
        order=""
        date=english_date(when[1])
        if not m and attachments is not None and re.fullmatch(r"\$("+VALUE+r")",total[1].strip()):
            shown=total[1].strip()[1:]
            inv=re.search(r"(?im)^Invoice number\s+([A-Z0-9][A-Z0-9_-]+)\s*$",text)
            paired=invoice_currency(attachments,doc["sourceKey"],event,shown,inv[1] if inv else "",refund)
            if paired:
                currency,extra=paired
                m=(currency,shown.replace(",",""))
    elif sender=="github.com" and "payment receipt" in doc.get("subject","").lower():
        total=re.search(r"(?m)^Total:\s*([^\n*]+)",text)
        when=re.search(r"(?m)^Date:\s*(\d{1,2} [A-Za-z]{3} \d{4})",text)
        if not total or not when or "We received payment" not in text:
            return None
        m=money(total[1])
        date=datetime.strptime(when[1],"%d %b %Y").date()
        issuer=merchant="GitHub"
        service="GitHub"
        event=order=""
    elif sender in {"paypal.com","mail.paypal.com","e.paypal.com","intl.paypal.com"}:
        total=re.search(r"(?m)^총계\s*\n([^\n]+)",text)
        number=re.search(r"(?m)^거래 ID\s+([A-Z0-9]+)\s*$",text)
        when=re.search(r"(?m)^거래 날짜\s+(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})",text)
        seller=re.search(r"(?m)^판매자\s*\n([^\n]+)",text)
        if not all((total,number,when,seller)) or not re.search(r"결제하셨습니다|성공적으로 결제대금을 보냈습니다",text):
            return None
        m=money(total[1])
        date=datetime(*(int(i) for i in when.groups())).date()
        issuer="PayPal"
        merchant=seller[1].strip()
        service=order=""
        event=number[1]
    else:
        return None
    if not m or Decimal(m[1])<=0:
        return None
    issued=event if not refund else ""
    labels=("Refund ID","Credit note number") if refund else ("Payment ID","Transaction ID")
    typed={label:code for label in labels if (code:=labelled_code(text,(label,)))}
    aliases=list(dict.fromkeys(typed.values()))
    primary_type="" if issued or not typed else next(iter(typed))
    if not issued and aliases:
        issued=aliases[0]
    processor_order=labelled_code(text,("PayPal order ID","PayPal order number","Processor order ID","Processor order number","결제사 주문 번호","결제사 주문번호"))
    if processor_order and order and processor_order!=order:
        return None
    seller_order=labelled_code(text,("Merchant order number","Merchant order ID","Seller order number","판매자 주문 번호","판매자 주문번호"))
    if not seller_order and issuer!="PayPal":
        seller_order=order or labelled_code(text,("Order number","Order ID","주문 번호","주문번호"))
    order=processor_order or order
    clock_label="Refund time" if refund else "Payment time"
    clocks=set(re.findall(r"(?im)^"+clock_label+r"[ \t]*:?[ \t]*(?:\r?\n[ \t]*)?(\d{1,2}:\d{2}(?::\d{2})?(?:[ \t]+(?:UTC|GMT|[+-]\d{2}:?\d{2}))?)[ \t]*$",text))
    return {"거래일":date.isoformat(),"가맹점명":merchant,"서비스":service,"종류":"환불" if refund else "청구","금액":m[1],"통화":m[0],"발급자":issuer,
            "발급거래번호":issued,"발급번호별칭":aliases,"발급식별표":typed,"발급번호종류":primary_type,"주문번호":order or seller_order,"주문번호근거":"결제사" if order else "판매자","판매자주문번호":seller_order,"판매자주문발급자":merchant if seller_order else "",
            "발급시각":clocks.pop() if len(clocks)==1 else "","상태":"환불완료" if refund else "결제완료","증빙위치":("refund:" if refund else "receipt:")+(issued or event or date.isoformat()),
            "원래증빙위치":("refund:" if refund else "receipt:")+(event or date.isoformat()),"보조증빙":extra}

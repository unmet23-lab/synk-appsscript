"""확인된 업체 영수증을 돈장부의 비공개 입력에 반영한다. 표준 라이브러리만 쓴다."""
import argparse
import csv
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import sys
import tempfile
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from functools import lru_cache

OLD_COLUMNS = ("거래일", "가맹점명", "종류", "금액", "통화", "거래ID", "주문번호", "서비스", "출처", "상태")
PREVIOUS_COLUMNS = (*OLD_COLUMNS,"발급자","등록키")
EARLIER_COLUMNS = (*PREVIOUS_COLUMNS,"발급시각","판매자주문발급자")
COLUMNS = (*EARLIER_COLUMNS,"판매자주문번호","발급번호별칭")
REQUIRED = ("거래일", "가맹점명", "종류", "금액", "통화")
RESERVED = re.compile(r"[\x00-\x1f\x7f]|^\s*[=+@\-\uFF1D\uFF0B\uFF20]")
NUMBER_TYPES = {"Refund ID","Credit note number","Payment ID","Transaction ID"}

@lru_cache(maxsize=128)
def currency_digits(currency):
    helper = Path(__file__).resolve().parents[1] / "lib" / "카드자료읽기.js"
    try:
        result = subprocess.run(["node", "-e", "console.log(JSON.stringify(require(process.argv[1]).currencyDigits(process.argv[2])))",
                                 str(helper), currency], capture_output=True, text=True, check=True, timeout=15)
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError("장부 통화 판독기 재시도") from exc
    return json.loads(result.stdout)


def digest(text):
    return hashlib.sha256(json.dumps(text, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def plain(value, required=False):
    if not isinstance(value, str) or len(value) > 220 or RESERVED.search(value):
        raise ValueError("문자 형식")
    value = value.strip()
    if required and not value:
        raise ValueError("빠진 항목")
    return value


def bounded(root, path):
    root, path = root.absolute(), path.absolute()
    if not path.is_relative_to(root) or ".." in path.parts:
        raise ValueError("비공개 돈장부 밖 경로")
    for item in (path, *path.parents):
        try:
            attrs = getattr(item.lstat(), "st_file_attributes", 0)
        except FileNotFoundError:
            attrs = 0
        if item.is_symlink() or attrs & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError("연결 경로")
        if item == root.parent:
            break
    return path


def evidence_hash(root, relative):
    if not isinstance(relative, str) or not relative or Path(relative).is_absolute() or ":" in relative:
        raise ValueError("증빙 경로")
    parent = root / "근거"
    path = bounded(root, parent / relative)
    if not path.is_relative_to(parent) or not path.is_file():
        raise ValueError("증빙 없음")
    with path.open("rb") as f:
        before = os.fstat(f.fileno())
        if not 0 < before.st_size <= 150 * 1024 * 1024:
            raise ValueError("원본 크기")
        fingerprint = hashlib.file_digest(f, "sha256").hexdigest()
        after = os.fstat(f.fileno())
        if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
            raise ValueError("복사 중인 증빙")
    return fingerprint


def clock_value(day,value):
    match=re.fullmatch(r"(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s+(UTC|GMT|[+-]\d{2}:?\d{2}))?",value or "",re.I)
    if not match:
        return None
    hour,minute,second,zone=match.groups()
    zone=zone.upper() if zone else ""
    try:
        instant=datetime.fromisoformat(f"{day}T{int(hour):02}:{minute}:{second or '00'}"+("+00:00" if zone in {"UTC","GMT"} else zone))
    except ValueError:
        return None
    return ("UTC",instant.astimezone(timezone.utc)) if zone else ("local",instant)


def mail_reference(root,candidate):
    position=candidate.get("메시지")
    name=candidate.get("증빙","")
    if type(position) is not int or position<=0 or not isinstance(name,str) or not re.fullmatch(r"자동수집/[a-f0-9]{64}\.json",name):
        return None
    doc=json.loads(bounded(root,root/"근거"/name).read_text(encoding="utf-8-sig"))
    thread=Path(name).stem
    bodies=doc.get("bodies") if isinstance(doc,dict) else None
    if not isinstance(bodies,list) or doc.get("sourceKey")!=thread or doc.get("source")!="gmail" or position>len(bodies) or not isinstance(bodies[position-1],str):
        raise ValueError("메일 내 메시지 위치 재확인")
    body=bodies[position-1]
    ids=doc.get("messageIds",[])
    mid=ids[position-1] if isinstance(ids,list) and len(ids)==len(bodies) else ""
    content=digest(["gmail-body-v1",thread,body])
    explicit=isinstance(mid,str) and bool(re.fullmatch(r"[a-fA-F0-9]{12,32}",mid))
    message=digest(["gmail-v1",thread,mid.casefold()]) if explicit else content
    return thread,message,content,bodies[:position-1].count(body)


def mail_proof_keys(evidence,index,original,mail,position):
    _,message,body,occurrence=mail
    prefix=f"message:{position}:"
    old_index=original or index.removeprefix(prefix)
    locations=[index,prefix+old_index]
    if position==1:
        locations.append(old_index)
    previous=[digest([evidence,loc]) for loc in dict.fromkeys(locations)]
    return digest(["gmail-proof-v2",evidence,index,message,occurrence if message==body else 0]),previous,digest([evidence,old_index])


def mail_location(candidate):
    return re.sub(r"^message:\d+:","",plain(candidate.get("증빙위치",""))) or "event:"+plain(candidate.get("발급거래번호",""))


def archived_order_hashes(root,candidate,mail,frozen):
    thread,message,content,_=mail
    folder=bounded(root,root/"근거"/"수집원본이력")
    matched=set()
    for path in folder.glob(thread+"-*.json"):
        try:
            data=bounded(root,path).read_bytes()
            doc=json.loads(data.decode("utf-8-sig"))
            bodies=doc.get("bodies")
            mids=doc.get("messageIds")
            if doc.get("source")!="gmail" or doc.get("sourceKey")!=thread or not isinstance(bodies,list) or not isinstance(mids,list) or len(bodies)!=len(mids):
                continue
            for position,(mid,body) in enumerate(zip(mids,bodies),1):
                if not isinstance(mid,str) or not isinstance(body,str) or digest(["gmail-v1",thread,mid.casefold()])!=message or digest(["gmail-body-v1",thread,body])!=content:
                    continue
                index=re.sub(r"^message:\d+:",f"message:{position}:",plain(candidate.get("증빙위치","")))
                source,previous,_=mail_proof_keys(hashlib.sha256(data).hexdigest(),index,mail_location(candidate),mail,position)
                matched.update(frozen.intersection((source,*previous)))
        except (ValueError,TypeError,AttributeError,OSError):
            continue
    return matched


def same_legacy_evidence(root,candidate,held,mail):
    fields=("증빙","거래일","가맹점명","종류","금액","통화")
    if not all(str(candidate.get(f,""))==str(held.get(f,"")) for f in fields):
        return False
    if held.get("발급거래번호") and candidate.get("발급거래번호") and held["발급거래번호"]!=candidate["발급거래번호"]:
        return False
    saved_hash=held.get("증빙SHA256")
    current_hash=candidate.get("증빙SHA256")
    if not saved_hash:
        return False
    def supporting_hashes(evidence):
        items=evidence.get("보조증빙",[])
        if not isinstance(items,list) or not all(isinstance(x,dict) and isinstance(x.get("증빙"),str) and isinstance(x.get("증빙SHA256"),str) for x in items):
            return None
        return {(x["증빙"],x["증빙SHA256"]) for x in items}
    former,current=supporting_hashes(held),supporting_hashes(candidate)
    if former is None or current is None or not former.issubset(current):
        return False
    if current and "보조증빙" not in held and saved_hash!=current_hash:
        return False
    if not mail:
        return saved_hash==current_hash and held.get("증빙위치")==candidate.get("증빙위치")
    thread,_,_,_=mail
    position=held.get("메시지")
    if type(position) is not int or position<=0:
        return False
    oldpos=position-1
    pos=candidate["메시지"]-1
    if saved_hash==current_hash:
        return oldpos==pos

    def gmail_id(view,at):
        ids=view.get("messageIds",[])
        if not isinstance(ids,list) or len(ids)!=len(view.get("bodies",[])) or not 0<=at<len(ids):
            return None
        value=ids[at]
        return value.casefold() if isinstance(value,str) and re.fullmatch(r"[0-9a-fA-F]{12,32}",value) else None

    path=bounded(root,root/"근거"/candidate["증빙"])
    current_id=gmail_id(json.loads(path.read_text(encoding="utf-8-sig")),pos)
    if not current_id:
        return False
    found=False
    archives=bounded(root,root/"근거"/"수집원본이력")
    for old in archives.glob(thread+"-*.json"):
        try:
            data=bounded(root,old).read_bytes()
            if hashlib.sha256(data).hexdigest()!=saved_hash:
                continue
            past=json.loads(data.decode("utf-8-sig"))
            if oldpos>=len(past["bodies"]):
                continue
            old_id=gmail_id(past,oldpos)
            if old_id!=current_id:
                return False
            found=True
        except (OSError,KeyError,ValueError,TypeError):
            return False
    return found



def read_candidate(root, candidate):
    if not isinstance(candidate, dict):
        raise ValueError("행 형식")
    row = {k: plain(candidate.get(k, ""), k in REQUIRED) for k in (*REQUIRED, "주문번호", "서비스")}
    day = date.fromisoformat(row["거래일"])
    if day.isoformat() != row["거래일"] or day > date.today():
        raise ValueError("거래 날짜")
    if not re.fullmatch(r"[A-Z]{3}", row["통화"]) or row["종류"] not in {"청구", "환불"}:
        raise ValueError("통화 또는 종류")
    amount = Decimal(row["금액"])
    if not amount.is_finite() or not re.fullmatch(r"\d{1,15}(?:\.\d{1,4})?", row["금액"]) or amount <= 0:
        raise ValueError("금액")
    places = currency_digits(row["통화"])
    if places is None or amount * 10**places != (amount * 10**places).to_integral_value() or amount * 10**places > 2**53-1:
        raise ValueError("통화 단위")
    row["금액"] = format(amount.normalize(), "f")
    if candidate.get("상태") != ("결제완료" if row["종류"] == "청구" else "환불완료"):
        raise ValueError("결제 또는 환불 완료 증빙 필요")
    evidence = evidence_hash(root, candidate.get("증빙"))
    if evidence != candidate.get("증빙SHA256"):
        raise ValueError("원본 변경")
    supplementary = candidate.get("보조증빙", [])
    if not isinstance(supplementary, list):
        raise ValueError("보조 증빙 목록")
    for extra in supplementary:
        if not isinstance(extra,dict) or evidence_hash(root,extra.get("증빙")) != extra.get("증빙SHA256"):
            raise ValueError("보조 증빙 변경")
    event = plain(candidate.get("발급거래번호",""))
    index = plain(candidate.get("증빙위치",""))
    if not event and not index:
        raise ValueError("증빙 내 거래 위치")
    issuer = plain(candidate.get("발급자",""), True).casefold()
    row["발급자"] = plain(candidate["발급자"])
    row["발급시각"] = plain(candidate.get("발급시각",""))
    row["판매자주문발급자"] = plain(candidate.get("판매자주문발급자","")).casefold()
    row["판매자주문번호"] = plain(candidate.get("판매자주문번호") or (row["주문번호"] if row["판매자주문발급자"] else ""))
    # 환불 고유 번호가 없는 행에 원 주문번호를 거래 번호로 재사용하면 부분환불 두 건이 합쳐진다.
    if row["종류"] == "환불" and event and event == row["주문번호"]:
        event = ""
    row["거래ID"] = event
    other=candidate.get("발급번호별칭",[])
    if not isinstance(other,list) or len(other)>12:
        raise ValueError("발급번호 별칭 형식")
    events=list(dict.fromkeys(x for x in [event,*(plain(x,True) for x in other)] if x and not (row["종류"]=="환불" and x==row["주문번호"])))
    row["발급번호별칭"]=json.dumps(events,ensure_ascii=False) if events else ""
    typed=candidate.get("발급식별표",{})
    if not isinstance(typed,dict) or not set(typed).issubset(NUMBER_TYPES):
        raise ValueError("발급번호 종류 재확인")
    primary=plain(candidate.get("발급번호종류",""))
    if row["종류"]=="환불" and row["주문번호"]:
        typed={kind:value for kind,value in typed.items() if value!=row["주문번호"]}
        if not event and primary not in typed:
            primary=next(iter(typed),"")
            event=typed.get(primary,"")
            row["거래ID"]=event
    if any(value not in events for value in typed.values()):
        raise ValueError("발급번호 종류 재확인")
    if primary and typed.get(primary)!=event:
        raise ValueError("발급번호 종류와 번호 불일치")
    if not event and not index:
        raise ValueError("환불 증빙 내 거래 위치")
    identities=[digest([issuer,row["종류"],event,primary])] if primary and event else ([digest([issuer,row["종류"],event])] if event else [])
    identities+= [digest([issuer,row["종류"],value,kind]) for kind,value in typed.items()]
    identities+= [digest([issuer,row["종류"],x]) for x in events if x not in typed.values()]
    identities=list(dict.fromkeys(identities))
    facts = [row[k] for k in ("거래일","가맹점명","종류","금액","통화")]
    mail=mail_reference(root,candidate)
    source=digest([evidence,index or "event:"+event])
    previous=[]
    unqualified=""
    if mail:
        source,previous,unqualified=mail_proof_keys(evidence,index,plain(candidate.get("원래증빙위치","")),mail,candidate["메시지"])
    return row, identities, source, digest(facts), mail, previous,unqualified


def initialise(con):
    con.executescript("""
        CREATE TABLE IF NOT EXISTS receipt (id TEXT PRIMARY KEY, facts TEXT NOT NULL, row TEXT NOT NULL, strong INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS receipt_facts ON receipt(facts);
        CREATE TABLE IF NOT EXISTS origin (hash TEXT PRIMARY KEY, receipt_id TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS previous_id (id TEXT PRIMARY KEY, receipt_id TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS mail_origin (message TEXT PRIMARY KEY, thread TEXT NOT NULL, receipt_id TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS mail_receipt ON mail_origin(receipt_id);
        CREATE TABLE IF NOT EXISTS event_alias (alias TEXT PRIMARY KEY, receipt_id TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS receipt_number (issuer TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, label TEXT NOT NULL, receipt_id TEXT NOT NULL, PRIMARY KEY (issuer,kind,value,label,receipt_id));
        CREATE INDEX IF NOT EXISTS receipt_number_owner ON receipt_number(receipt_id);
        CREATE TABLE IF NOT EXISTS receipt_order (receipt_id TEXT PRIMARY KEY, role TEXT NOT NULL, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS legacy_order_origin (proof TEXT NOT NULL, receipt_id TEXT NOT NULL, PRIMARY KEY(proof,receipt_id));
        CREATE TABLE IF NOT EXISTS legacy_order_message (message TEXT NOT NULL, body TEXT NOT NULL, receipt_id TEXT NOT NULL, PRIMARY KEY(message,body,receipt_id));
        CREATE TABLE IF NOT EXISTS receipt_message_origin (proof TEXT PRIMARY KEY, receipt_id TEXT NOT NULL, message TEXT NOT NULL, body TEXT NOT NULL, location TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS legacy_order_fact (receipt_id TEXT NOT NULL, role TEXT NOT NULL, value TEXT NOT NULL, proof TEXT NOT NULL, PRIMARY KEY(receipt_id,role,value,proof));
        CREATE TABLE IF NOT EXISTS named_message (message TEXT PRIMARY KEY, receipt_id TEXT NOT NULL, body TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS named_body ON named_message(body);
        CREATE TABLE IF NOT EXISTS pending_evidence (id TEXT PRIMARY KEY, evidence TEXT NOT NULL, reason TEXT NOT NULL);
        INSERT OR IGNORE INTO event_alias SELECT id,id FROM receipt WHERE strong=1 AND NOT EXISTS(SELECT 1 FROM event_alias WHERE receipt_id=receipt.id);
    """)
    if not any(col[1]=="location" for col in con.execute("PRAGMA table_info(receipt_message_origin)")):
        con.execute("ALTER TABLE receipt_message_origin ADD COLUMN location TEXT NOT NULL DEFAULT ''")
    for key,raw in con.execute("SELECT id,row FROM receipt r WHERE strong=1 AND NOT EXISTS(SELECT 1 FROM receipt_number n WHERE n.receipt_id=r.id)").fetchall():
        row=json.loads(raw)
        issuer=(row.get("발급자") or "").casefold()
        if not issuer:
            continue
        for value in set(json.loads(row.get("발급번호별칭") or "[]"))|{row.get("거래ID","")}:
            if not value:
                continue
            labels=[label for label in NUMBER_TYPES if con.execute("SELECT 1 FROM event_alias WHERE alias=? AND receipt_id=?",(digest([issuer,row["종류"],value,label]),key)).fetchone()]
            con.executemany("INSERT OR IGNORE INTO receipt_number VALUES (?,?,?,?,?)",[(issuer,row["종류"],value,label,key) for label in labels or [""]])


def number_claims(row,candidate):
    typed=candidate.get("발급식별표",{})
    return {value:{label for label,code in typed.items() if code==value} for value in json.loads(row.get("발급번호별칭") or "[]")}


def different_typed_numbers(con,key,claims):
    known={}
    for number,label in con.execute("SELECT value,label FROM receipt_number WHERE receipt_id=? AND label<>''",(key,)):
        known.setdefault(label,set()).add(number)
    return any(tag in known and code not in known[tag] for code,tags in claims.items() for tag in tags)


def order_role(candidate,row):
    label=candidate.get("주문번호근거")
    if label=="결제사":
        return "issuer"
    if label=="판매자" and row["판매자주문번호"] and row["판매자주문번호"]!=row["주문번호"]:
        raise ValueError("판매자 주문의 표시값과 원래 번호 재대조")
    if label=="판매자" or (row["주문번호"] and candidate.get("판매자주문번호")==row["주문번호"]):
        return "seller"
    if not label and row["주문번호"] and candidate.get("판매자주문번호") and candidate.get("판매자주문발급자"):
        # 기존 입력 명세에서는 두 발급처의 번호를 별도로 주었을 때 첫 칸이 결제사 번호다.
        return "issuer"
    return "unknown"


def recover_legacy_orders(con,root,candidates):
    missing=con.execute("""SELECT id,json_extract(row,'$.주문번호') FROM receipt r
                           WHERE coalesce(json_extract(row,'$.주문번호'),'')<>''
                           AND NOT EXISTS(SELECT 1 FROM receipt_order o WHERE o.receipt_id=r.id)""").fetchall()
    for key,value in missing:
        con.execute("INSERT INTO receipt_order VALUES (?,'legacy',?)",(key,value))
        con.execute("INSERT OR IGNORE INTO legacy_order_origin SELECT hash,receipt_id FROM origin WHERE receipt_id=?",(key,))
        con.execute("INSERT OR IGNORE INTO legacy_order_message SELECT message,body,receipt_id FROM named_message WHERE receipt_id=?",(key,))
    original=con.execute("""SELECT p.proof,r.id,r.facts,r.row,o.value FROM legacy_order_origin p
                            JOIN receipt r ON r.id=p.receipt_id JOIN receipt_order o ON o.receipt_id=r.id
                            WHERE o.role IN ('legacy','seller')""").fetchall()
    if not original:
        return
    by_hash={proof:(key,facts,json.loads(raw),value) for proof,key,facts,raw,value in original}
    original_hashes={}
    for proof,key,_,_,_ in original:
        original_hashes.setdefault(key,set()).add(proof)
    # 원본은 첫 이관 뒤에 도착할 수도 있다. 개별 파일을 등록하는 회차도 보존 원문을 대조한다.
    archive=collected_mail(root)[0]
    observations=set()
    for candidate in (*archive,*candidates):
        try:
            row,_,source,facts,mail,previous,_=read_candidate(root,candidate)
            role=order_role(candidate,row)
        except (ValueError,InvalidOperation,OSError,TypeError):
            continue
        if mail:
            _,previous,_=mail_proof_keys(candidate["증빙SHA256"],plain(candidate.get("증빙위치","")),mail_location(candidate),mail,candidate["메시지"])
        proofs={p for p in (source,*previous) if p in by_hash}
        owners={by_hash[p][0] for p in proofs}
        if mail and mail[1]!=mail[2]:
            pinned=con.execute("SELECT receipt_id FROM legacy_order_message WHERE message=? AND body=?",(mail[1],mail[2])).fetchall()
            owners.update(owner for owner, in pinned if owner in original_hashes)
        if len(owners)!=1:
            continue
        key=next(iter(owners))
        _,old_facts,prior,old_value=by_hash[next(iter(original_hashes[key]))]
        if mail and mail[1]!=mail[2]:
            known={p for p, in con.execute("SELECT proof FROM receipt_message_origin WHERE receipt_id=? AND message=? AND body=? AND location=?",
                                          (key,mail[1],mail[2],mail_location(candidate)))}
            proofs.update(known & original_hashes[key])
            if original_hashes[key]-proofs:
                proofs.update(archived_order_hashes(root,candidate,mail,original_hashes[key]-proofs))
        if not proofs:
            continue
        if facts!=old_facts or row["발급자"].casefold()!=(prior.get("발급자") or "").casefold():
            continue
        if prior.get("서비스") and row["서비스"] and prior["서비스"]!=row["서비스"]:
            continue
        if prior.get("거래ID") and row["거래ID"] and prior["거래ID"]!=row["거래ID"] and prior["거래ID"] not in json.loads(row["발급번호별칭"] or "[]"):
            continue
        if different_typed_numbers(con,key,number_claims(row,candidate)):
            continue
        if role=="issuer" and row["주문번호"]==old_value:
            observations.update((key,"issuer",old_value,p) for p in proofs)
            continue
        merchant=(prior.get("판매자주문발급자") or prior.get("가맹점명") or "").casefold()
        if row["판매자주문번호"]!=old_value or not row["판매자주문발급자"] or row["판매자주문발급자"].casefold()!=merchant:
            continue
        if role=="issuer" and row["주문번호"] and prior.get("판매자주문번호") in (None,"",old_value):
            observations.update((key,"issuer",row["주문번호"],p) for p in proofs)
        elif candidate.get("주문번호근거")=="판매자":
            # 두 옛 칸에 같은 숫자를 옮긴 일만으로 결제사 주문이 아니었다고 판정할 수 없다.
            observations.update((key,"seller",old_value,p) for p in proofs)
    con.executemany("INSERT OR IGNORE INTO legacy_order_fact VALUES (?,?,?,?)",observations)
    for key,all_proofs in original_hashes.items():
        _,_,prior,old_value=by_hash[next(iter(all_proofs))]
        issuers={}
        seller=set()
        for role,value,proof in con.execute("SELECT role,value,proof FROM legacy_order_fact WHERE receipt_id=?",(key,)):
            if role=="issuer":
                issuers.setdefault(value,set()).add(proof)
            elif value==old_value:
                seller.add(proof)
        if old_value in issuers:
            con.execute("UPDATE receipt_order SET role='issuer' WHERE receipt_id=?",(key,))
            continue
        if len(issuers)==1:
            issuer,proofs=next(iter(issuers.items()))
            if (proofs|seller)>=all_proofs:
                prior.update({"주문번호":issuer,"판매자주문번호":old_value,
                              "판매자주문발급자":prior.get("판매자주문발급자") or prior["가맹점명"].casefold()})
                con.execute("UPDATE receipt SET row=? WHERE id=?",(json.dumps(prior,ensure_ascii=False),key))
                con.execute("UPDATE receipt_order SET role='issuer',value=? WHERE receipt_id=?",(issuer,key))
        elif not issuers and seller>=all_proofs:
            con.execute("UPDATE receipt_order SET role='seller' WHERE receipt_id=? AND role='legacy'",(key,))


def record_order(con,key,role,value):
    if value:
        con.execute("""INSERT INTO receipt_order VALUES (?,?,?) ON CONFLICT(receipt_id) DO UPDATE
                       SET role=excluded.role,value=excluded.value
                       WHERE (receipt_order.role IN ('unknown','seller') AND excluded.role='issuer')
                          OR (receipt_order.role='unknown' AND excluded.role='seller' AND receipt_order.value=excluded.value)
                          OR (receipt_order.role='legacy' AND excluded.role='issuer' AND receipt_order.value=excluded.value)""",
                    (key,role,value))


def compare_orders(con,key,row,role):
    raw,old_role,value=con.execute("""SELECT r.row,o.role,o.value FROM receipt r LEFT JOIN receipt_order o ON o.receipt_id=r.id
                                      WHERE r.id=?""",(key,)).fetchone()
    prior=json.loads(raw)
    issuers={r[0] for r in con.execute("SELECT DISTINCT value FROM legacy_order_fact WHERE receipt_id=? AND role='issuer'",(key,))}
    if old_role=="issuer":
        issuers.add(value)
    processor=row["주문번호"] if role=="issuer" else ""
    merchant=row["판매자주문발급자"]
    seller=row["판매자주문번호"]
    prior_seller=prior.get("판매자주문번호") if merchant and merchant==(prior.get("판매자주문발급자") or "").casefold() else ""
    issuer_matches=bool(processor and ((old_role=="issuer" and processor==value) or issuers=={processor}))
    agrees=issuer_matches or bool(seller and seller==prior_seller)
    if seller and prior_seller and seller!=prior_seller:
        return ("seller",merchant,seller),agrees or processor in issuers
    if processor and issuers and processor not in issuers:
        return ("issuer",row["발급자"].casefold(),processor),agrees
    return None,agrees


def compatible_numbers(con,row,facts,claims,order_role):
    matches=set()
    uncertain=set()
    for value,labels in claims.items():
        by_receipt={}
        query="SELECT r.id,r.facts,r.strong,n.label FROM receipt_number n JOIN receipt r ON r.id=n.receipt_id WHERE n.issuer=? AND n.kind=? AND n.value=?"
        for key,seen,strong,tag in con.execute(query,(row["발급자"].casefold(),row["종류"],value)):
            by_receipt.setdefault((key,seen,strong),set()).add(tag)
        for owner,stored in by_receipt.items():
            if labels and stored-{""} and not labels & stored:
                continue
            if different_typed_numbers(con,owner[0],claims):
                continue
            if not labels & (stored-{""}):
                different,agrees=compare_orders(con,owner[0],row,order_role)
                prior=json.loads(con.execute("SELECT row FROM receipt WHERE id=?",(owner[0],)).fetchone()[0])
                if different:
                    if agrees:
                        uncertain.add(owner)
                    continue
                if not agrees and (value!=row.get("거래ID") or value!=prior.get("거래ID")):
                    uncertain.add(owner)
                    continue
            matches.add(owner)
    return ({owner for owner in matches if owner[1]==facts} or matches),uncertain-matches


def record_numbers(con,key,row,claims):
    con.executemany("INSERT OR IGNORE INTO receipt_number VALUES (?,?,?,?,?)",
                    [(row["발급자"].casefold(),row["종류"],value,tag,key) for value,labels in claims.items() for tag in labels or {""}])


def ingest(con, root, candidate):
    row, identities, source, facts, mail, previous,unqualified = read_candidate(root, candidate)
    identity=identities[0] if identities else ""
    thread,message,content,occurrence=mail or ("","","",0)
    origin = con.execute("SELECT r.id,r.facts,r.strong FROM origin o JOIN receipt r ON r.id=o.receipt_id WHERE o.hash=?", (source,)).fetchone()
    claims=number_claims(row,candidate)
    role=order_role(candidate,row)
    typed_ids={digest([row["발급자"].casefold(),row["종류"],value,label]) for value,labels in claims.items() for label in labels}
    direct=typed_ids or ({digest([row["발급자"].casefold(),row["종류"],row["거래ID"]])} if row["거래ID"] else set())
    verified=set()
    for alias in direct:
        hit=con.execute("SELECT r.id,r.facts,r.strong,json_extract(r.row,'$.거래ID') FROM event_alias a JOIN receipt r ON r.id=a.receipt_id WHERE a.alias=?",(alias,)).fetchone()
        if hit and (typed_ids or hit[3]==row["거래ID"]):
            if not typed_ids:
                different,agrees=compare_orders(con,hit[0],row,role)
                if different and not agrees:
                    continue
            verified.add(hit[:3])
    if len(verified)>1:
        raise ValueError("발급 번호들이 서로 다른 원장 거래를 가리켜 원문 재대조")
    exact=next(iter(verified),None)
    if message:
        lookup="SELECT r.id,r.facts,r.strong FROM mail_origin m JOIN receipt r ON r.id=m.receipt_id WHERE m.message=?"
        named=con.execute(lookup,(message,)).fetchone() if message!=content else None
        body_match=con.execute(lookup,(content,)).fetchone()
        if named and origin and named[0]!=origin[0]:
            raise ValueError("메일의 기존 연결이 서로 달라 원문 재대조")
        origin=named or origin
        # 본문 별칭은 구형 원문의 복원용이다. 다른 메시지의 확인된 발급번호보다 우선하지 않는다.
        other_named=message!=content and con.execute("SELECT 1 FROM named_message WHERE body=? AND message<>?",(content,message)).fetchone()
        if message!=content and body_match and not other_named:
            other_named=con.execute("SELECT 1 FROM mail_origin WHERE receipt_id=? AND thread=? AND message NOT IN (?,?)",(body_match[0],thread,content,message)).fetchone()
        if not origin and body_match and not occurrence and not other_named and (not identity or not body_match[2] or exact==body_match):
            origin=body_match
    if message and not origin and not occurrence:
        # 같은 원문 바이트 안의 구형 위치는 발급번호를 처음 복구하거나 Gmail 키 형식이 바뀌어도 유효하다.
        query="SELECT r.id,r.facts,r.strong FROM origin o JOIN receipt r ON r.id=o.receipt_id WHERE o.hash=? AND r.facts=?"
        legacy={r for key in previous for r in con.execute(query,(key,facts))}
        if len(legacy)>1:
            raise ValueError("구형 증빙 위치가 여러 거래와 겹쳐 원문 재대조")
        origin=next(iter(legacy),None)
        if not origin and unqualified not in previous:
            origin=con.execute(query+" AND NOT EXISTS(SELECT 1 FROM mail_origin m WHERE m.receipt_id=r.id)",(unqualified,facts)).fetchone()
    if occurrence and not identity and not candidate.get("보조증빙"):
        raise ValueError("같은 내용의 추가 메일 증빙 보존 · 개별 결제번호 재조회")
    compatible,uncertain=compatible_numbers(con,row,facts,claims,role)
    if uncertain and not exact and not origin and (not compatible or any(x[1]==facts for x in uncertain)):
        raise ValueError("무유형 보조번호와 주문을 확인할 증빙 재대조")
    if not exact or not candidate.get("발급식별표"):
        possible=compatible|({exact} if exact else set())
        if len(possible)>1 and origin not in possible:
            raise ValueError("발급표의 번호 종류를 특정할 추가 증빙 재조회")
        exact=origin if origin in possible else next(iter(possible),None)
    if origin and exact and origin[0] != exact[0]:
        raise ValueError("서로 다른 거래 번호")
    if origin and identity and origin[2] and (not exact or origin[0]!=exact[0]):
        prior_data=json.loads(con.execute("SELECT row FROM receipt WHERE id=?",(origin[0],)).fetchone()[0])
        if not candidate.get("발급식별표") or not prior_data.get("거래ID") or prior_data["거래ID"] not in json.loads(row["발급번호별칭"] or "[]"):
            raise ValueError("원본과 거래 번호 충돌")
    existing = exact or origin
    if existing:
        if different_typed_numbers(con,existing[0],claims):
            raise ValueError("같은 종류의 발급번호가 달라 원문 재대조")
        if existing[1] != facts:
            raise ValueError("기존 거래와 증빙 값 불일치")
        saved=json.loads(con.execute("SELECT row FROM receipt WHERE id=?",(existing[0],)).fetchone()[0])
        original=saved.copy()
        order=con.execute("SELECT role,value FROM receipt_order WHERE receipt_id=?",(existing[0],)).fetchone()
        if order and order[0]=="issuer" and role=="issuer" and row["주문번호"] and order[1]!=row["주문번호"]:
            raise ValueError("확인된 결제사 주문번호가 달라 원문 재대조")
        seller_copy=order and order[0] in {"seller","unknown"}
        same_seller=(saved.get("판매자주문발급자") or saved["가맹점명"]).casefold()==(row["판매자주문발급자"] or row["가맹점명"]).casefold()
        same_source=(origin and origin[0]==existing[0]) or existing in verified
        if (seller_copy and same_seller and same_source and role=="issuer" and saved.get("주문번호") and saved.get("판매자주문번호") in (None,"",saved["주문번호"]) and saved["주문번호"]==row.get("판매자주문번호")
                and row["주문번호"] and row["주문번호"]!=saved["주문번호"]):
            saved={**saved,"판매자주문번호":saved["주문번호"],"주문번호":row["주문번호"]}
        for name in ("서비스","주문번호","판매자주문발급자","판매자주문번호"):
            if saved.get(name) and row.get(name) and saved[name]!=row[name]:
                if name=="주문번호" and role=="unknown" and same_seller and same_source and row[name]==saved.get("판매자주문번호"):
                    continue
                if name=="주문번호" and role=="seller" and row["판매자주문번호"]==row["주문번호"] and saved.get("판매자주문번호") in (None,"",row["판매자주문번호"]):
                    continue
                raise ValueError("기존 주문 또는 서비스와 불일치")
        enriched={**saved,**{name:value for name,value in row.items() if value and not saved.get(name)}}
        if row["발급시각"] and (mail or candidate.get("보조증빙")):
            enriched["발급시각"]=row["발급시각"]
        all_events=set(json.loads(saved.get("발급번호별칭") or "[]"))|set(json.loads(row["발급번호별칭"] or "[]"))
        if saved.get("거래ID"):
            all_events.add(saved["거래ID"])
        if all_events:
            enriched["발급번호별칭"]=json.dumps(sorted(all_events),ensure_ascii=False)
        if enriched!=original or identity and not existing[2]:
            con.execute("UPDATE receipt SET strong=?,row=? WHERE id=?",(int(bool(identity or existing[2])),json.dumps(enriched,ensure_ascii=False),existing[0]))
        con.executemany("INSERT OR IGNORE INTO event_alias VALUES (?,?)",[(alias,existing[0]) for alias in identities])
        record_numbers(con,existing[0],row,claims)
        if row["주문번호"]==enriched["주문번호"]:
            record_order(con,existing[0],role,row["주문번호"])
        con.execute("INSERT OR IGNORE INTO origin VALUES (?,?)",(source,existing[0]))
        if message:
            con.executemany("INSERT OR IGNORE INTO mail_origin VALUES (?,?,?)",[(alias,thread,existing[0]) for alias in {message,content}])
            if message!=content:
                con.execute("INSERT OR IGNORE INTO named_message VALUES (?,?,?)",(message,existing[0],content))
                con.execute("""INSERT INTO receipt_message_origin VALUES (?,?,?,?,?) ON CONFLICT(proof) DO UPDATE SET location=excluded.location
                               WHERE receipt_message_origin.location='' AND receipt_message_origin.receipt_id=excluded.receipt_id AND receipt_message_origin.message=excluded.message AND receipt_message_origin.body=excluded.body""",
                            (source,existing[0],message,content,mail_location(candidate)))
        return "중복"
    for prior_key,strong,stored in con.execute("SELECT id,strong,row FROM receipt WHERE facts=?", (facts,)):
        prior=json.loads(stored)
        same_seller=prior.get("판매자주문발급자") and prior["판매자주문발급자"]==row["판매자주문발급자"]
        prior_order=prior.get("판매자주문번호") or (prior.get("주문번호") if same_seller else "")
        separate_orders=same_seller and prior_order and row["판매자주문번호"] and prior_order!=row["판매자주문번호"]
        if not identity or not strong:
            other_message=message and con.execute("SELECT 1 FROM mail_origin WHERE receipt_id=? AND thread=? AND message<>?",(prior_key,thread,message)).fetchone()
            a=clock_value(prior["거래일"],prior.get("발급시각"))
            b=clock_value(row["거래일"],row["발급시각"])
            distinct=a and b and a[0]==b[0] and a!=b
            if not separate_orders and (not other_message or not distinct):
                raise ValueError("별도 증빙의 동일 금액 거래를 재확인")
        other=prior.get("발급자","").casefold()
        if other!=row["발급자"].casefold() and "paypal" in {other,row["발급자"].casefold()}:
            if not separate_orders:
                raise ValueError("결제 수단과 판매자 영수증의 주문번호 대조")
    key = identity or source
    if con.execute("SELECT 1 FROM receipt WHERE id=?",(key,)).fetchone():
        different,agrees=compare_orders(con,key,row,role)
        if not identity or typed_ids or not different or agrees:
            raise ValueError("기존 발급번호의 원거래 재대조")
        key=digest(["distinct-receipt",identity,different])
    con.execute("INSERT INTO receipt VALUES (?,?,?,?)", (key,facts,json.dumps(row,ensure_ascii=False),int(bool(identity))))
    con.execute("INSERT INTO origin VALUES (?,?)", (source,key))
    con.executemany("INSERT OR IGNORE INTO event_alias VALUES (?,?)",[(alias,key) for alias in identities])
    record_numbers(con,key,row,claims)
    record_order(con,key,role,row["주문번호"])
    if message:
        con.executemany("INSERT OR IGNORE INTO mail_origin VALUES (?,?,?)",[(alias,thread,key) for alias in {message,content}])
        if message!=content:
            con.execute("INSERT OR IGNORE INTO named_message VALUES (?,?,?)",(message,key,content))
            con.execute("INSERT INTO receipt_message_origin VALUES (?,?,?,?,?)",(source,key,message,content,mail_location(candidate)))
    return "추가"


def run(root, candidates):
    output = bounded(root, root / "영수증" / "자동입력.csv")
    state = bounded(root, root / "근거" / "영수증등록.sqlite")
    if output.exists() and not state.is_file():
        raise ValueError("기존 영수증 표의 등록 원장 복구 필요")
    state.parent.mkdir(parents=True,exist_ok=True)
    output.parent.mkdir(parents=True,exist_ok=True)
    con = sqlite3.connect(state, timeout=30)
    counts = {"추가":0,"중복":0,"보류":[]}
    try:
        initialise(con)
        con.commit()
        con.execute("BEGIN IMMEDIATE")
        recover_legacy_orders(con,root,candidates)
        if output.exists():
            with output.open(encoding="utf-8-sig",newline="") as saved:
                reader=csv.DictReader(saved)
                if tuple(reader.fieldnames or ()) not in (OLD_COLUMNS,PREVIOUS_COLUMNS,EARLIER_COLUMNS,COLUMNS):
                    raise ValueError("기존 영수증 표의 헤더 복구 필요")
                for old in reader:
                    key=old.get("등록키",old["거래ID"])
                    found=con.execute("SELECT 1 FROM receipt WHERE id=? OR id=(SELECT receipt_id FROM previous_id WHERE id=?)",(key,key)).fetchone()
                    if not found:
                        raise ValueError("기존 영수증 표의 등록 원장 복구 필요")
        for i, candidate in enumerate(candidates):
            keys=[]
            if isinstance(candidate,dict):
                try:
                    mail=mail_reference(root,candidate)
                except (OSError,TypeError,ValueError):
                    mail=None
                if mail:
                    thread,message,content,occurrence=mail
                    location=str(candidate.get("원래증빙위치") or candidate.get("증빙위치") or "")
                    location=re.sub(r"^message:\d+:","",location)
                    keys=[digest(["pending-body",thread,content,occurrence,location])]
                    if message!=content:
                        named_key=digest(["pending-message",message,location])
                        old=con.execute("SELECT evidence FROM pending_evidence WHERE id=?",(keys[0],)).fetchone()
                        if not old or json.loads(old[0]).get("증빙SHA256")!=candidate.get("증빙SHA256"):
                            keys=[]
                        keys.insert(0,named_key)
                else:
                    keys=[digest([candidate.get("증빙"),candidate.get("증빙위치") or candidate.get("발급거래번호") or candidate.get("증빙SHA256")])]
            con.execute("SAVEPOINT receipt_input")
            try:
                outcome=ingest(con,root,candidate)
                con.executemany("DELETE FROM pending_evidence WHERE id=?",[(key,) for key in keys])
                old_rows=con.execute("SELECT id,evidence FROM pending_evidence WHERE json_extract(evidence,'$.증빙')=?",(candidate.get("증빙"),)).fetchall()
                for old_id,serialized in old_rows:
                    held=json.loads(serialized)
                    legacy_key=digest([held.get("증빙"),held.get("메시지") or held.get("증빙위치") or held.get("발급거래번호")])
                    if old_id==legacy_key and same_legacy_evidence(root,candidate,held,mail):
                        con.execute("DELETE FROM pending_evidence WHERE id=?",(old_id,))
                con.execute("RELEASE receipt_input")
                counts[outcome]+=1
            except (ValueError,InvalidOperation,OSError,sqlite3.IntegrityError) as exc:
                con.execute("ROLLBACK TO receipt_input")
                con.execute("RELEASE receipt_input")
                reason = str(exc) if isinstance(exc,ValueError) else ("등록 번호 충돌 재대조" if isinstance(exc,sqlite3.IntegrityError) else "읽기 또는 금액 오류")
                held={"행":i+1,"사유":reason}
                if isinstance(candidate,dict):
                    held.update({k:candidate.get(k,"") for k in ("증빙","증빙SHA256","증빙위치","메시지","거래일","가맹점명","종류","금액","통화","발급거래번호")})
                    if isinstance(candidate.get("보조증빙"),list):
                        held["보조증빙"]=[{"증빙":x.get("증빙"),"증빙SHA256":x.get("증빙SHA256")} for x in candidate["보조증빙"] if isinstance(x,dict)]
                    if len(keys)>1:
                        con.execute("DELETE FROM pending_evidence WHERE id=?",(keys[1],))
                    con.execute("INSERT OR REPLACE INTO pending_evidence VALUES (?,?,?)",(keys[0],json.dumps(held,ensure_ascii=False),reason))
                counts["보류"].append(held)
        # 먼저 신뢰 원장에 기록하고, 쓰기 잠금 안에서 최신 원장 전체로 파생 표를 재생성한다.
        con.commit()
        con.execute("BEGIN IMMEDIATE")
        with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8-sig",newline="",dir=output.parent,
                                         suffix=".new",delete=False) as stream:
            tmp = Path(stream.name)
            try:
                wr=csv.DictWriter(stream,fieldnames=COLUMNS)
                wr.writeheader()
                for key,raw in con.execute("SELECT id,row FROM receipt ORDER BY id"):
                    r=json.loads(raw)
                    status="결제완료" if r["종류"]=="청구" else "환불완료"
                    wr.writerow({**r,"등록키":key,"출처":"영수증","상태":status})
                stream.flush()
                os.fsync(stream.fileno())
            except BaseException:
                stream.close()
                tmp.unlink(missing_ok=True)
                raise
        try:
            if not output.exists() or output.read_bytes()!=tmp.read_bytes():
                os.replace(tmp,output)
        finally:
            tmp.unlink(missing_ok=True)
        counts["누적"]=con.execute("SELECT count(*) FROM receipt").fetchone()[0]
        con.commit()
    finally:
        con.close()
    return counts


def collected_mail(root):
    from 메일본문 import paid_record, provider_receipts
    folder=bounded(root,root/"근거"/"자동수집")
    rows, pending=[], []
    for file in sorted(folder.glob("*.json")):
        if not re.fullmatch(r"[a-f0-9]{64}",file.stem):
            continue
        relative=file.relative_to(root/"근거").as_posix()
        try:
            safe=bounded(root,file)
            data=safe.read_bytes()
            fingerprint=hashlib.sha256(data).hexdigest()
            doc=json.loads(data.decode("utf-8-sig"))
            if doc.get("source")!="gmail" or doc.get("sourceKey")!=file.stem or not isinstance(doc.get("bodies"),list):
                raise ValueError("수집 원문 형식")
            if str(doc.get("sender","")).strip().casefold() in {"mail.capcut.com","email.capcut.com"}:
                vendor,broken=provider_receipts(doc,bounded(root,root/"근거"/"발급처영수증"))
                rows.extend({**r,"증빙":relative,"증빙SHA256":fingerprint} for r in vendor)
                subject=str(doc.get("subject",""))
                is_refund=bool(re.search(r"환불 (?:완료|승인)|refund (?:issued|confirmed|approved)|refunded",subject,re.I))
                if broken or len(vendor)<len(doc["bodies"]) or is_refund:
                    pending.append({"원문":file.stem,"사유":"연결한 발급처 영수증과 미확정 안내를 재조회"})
                continue
            for index,body in enumerate(doc["bodies"]):
                try:
                    row=paid_record(doc,body,bounded(root,root/"근거"/"메일첨부"))
                except (OSError,ValueError,TypeError,AttributeError):
                    pending.append({"원문":file.stem,"메시지":index+1,"사유":"메시지별 원문 재조회"})
                    continue
                if row:
                    if not row["발급거래번호"]:
                        row["증빙위치"]=f"message:{index+1}:"+row["증빙위치"]
                    rows.append({**row,"증빙":relative,"증빙SHA256":fingerprint,"메시지":index+1})
                else:
                    pending.append({"원문":file.stem,"메시지":index+1,"사유":"첨부 또는 발행처 원문 대조"})
        except (OSError,ValueError,TypeError,AttributeError):
            pending.append({"원문":file.stem,"사유":"수집 원문 재조회"})
    return rows,pending


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--입력",help="돈장부/근거 아래에 둔 확인된 거래 배열 JSON")
    group.add_argument("--수집메일",action="store_true",help="비공개 보관함에 수집한 공급자 영수증 본문을 등록")
    args=parser.parse_args()
    root=Path.home()/"Documents"/"SYNK-보관함"/"돈장부"
    pending=[]
    if args.수집메일:
        data,pending=collected_mail(root)
    else:
        source=bounded(root,Path(args.입력))
        if not source.is_relative_to(root/"근거"):
            parser.error("돈장부 근거 안의 입력만 사용합니다")
        data=json.loads(source.read_text(encoding="utf-8-sig"))
    if not isinstance(data,list):
        parser.error("거래 배열이 필요합니다")
    result=run(root,data)
    if args.수집메일:
        # 다음 회차가 실제 원문을 다시 찾을 수 있는 번호만 남긴다.
        pending_file=bounded(root,root/"근거"/"자동수집_다시볼원문.json")
        with tempfile.NamedTemporaryFile(mode="w",encoding="utf8",dir=pending_file.parent,delete=False) as f:
            json.dump(pending+result["보류"],f,ensure_ascii=False)
        os.replace(f.name,pending_file)
        result["다시볼원문"]=len(pending)+len(result["보류"])
    print(json.dumps({**result,"보류":len(result["보류"])},ensure_ascii=False))

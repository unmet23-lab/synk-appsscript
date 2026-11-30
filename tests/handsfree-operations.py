import hashlib
from contextlib import closing
import importlib.util
import csv
import json
import datetime as dt
from pathlib import Path
import tempfile
import unittest
import sys

ROOT=Path(__file__).resolve().parents[1]


def module(name,file):
    spec=importlib.util.spec_from_file_location(name,ROOT/file)
    obj=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj


receipts=module("receipt_intake","tools/돈장부예약/영수증등록.py")
sys.path.insert(0,str(ROOT/"tools/돈장부예약"))
import 메일본문 as mail
watch=module("watch","experiences/solo-backup-rust/server/host/offsite-watch.py")
card=module("card","tools/lib/카드자료읽기.py")


class ReceiptTest(unittest.TestCase):
    def setUp(self):
        self.dir=tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.root=Path(self.dir.name)
        (self.root/"근거").mkdir()
        self.base={"거래일":"2026-02-01","가맹점명":"업체","종류":"청구","금액":"1000","통화":"KRW","발급자":"업체","발급거래번호":"pay-1","주문번호":"order-1","상태":"결제완료","증빙위치":"receipt"}
    def source(self,name,**changes):
        (self.root/"근거"/name).write_text(name)
        return {**self.base,"증빙":name,"증빙SHA256":hashlib.sha256(name.encode()).hexdigest(),**changes}
    def test_repeat_and_second_document(self):
        first,second=self.source("a"),self.source("b")
        self.assertEqual(receipts.run(self.root,[first,second])["누적"],1)
        result=receipts.run(self.root,[first,second])
        self.assertEqual((result["추가"],result["중복"]),(0,2))
        with (self.root/"영수증"/"자동입력.csv").open(encoding="utf-8-sig",newline="") as f:
            row,=csv.DictReader(f)
            self.assertEqual((row["금액"],row["출처"]),("1000","영수증"))
    def test_distinct_same_amount_and_partial_refunds(self):
        records=[self.source("a"), self.source("b",발급거래번호="pay-2")]
        records += [self.source(n,종류="환불",상태="환불완료",발급거래번호=n) for n in ("refund-1","refund-2")]
        self.assertEqual(receipts.run(self.root,records)["누적"],4)
    def test_conflict_and_no_id(self):
        first=self.source("a",발급거래번호="")
        second=self.source("b",발급거래번호="")
        self.assertEqual(len(receipts.run(self.root,[first,second])["보류"]),1)
        self.assertEqual(receipts.run(self.root,[{**first,"발급거래번호":"found"},self.source("b",발급거래번호="found")])["누적"],1)
        self.assertEqual(len(receipts.run(self.root,[self.source("b",발급거래번호="found",금액="1100")])["보류"]),1)
    def test_invalid_or_changed_document(self):
        cases=[{"상태":"환불요청"},{"증빙SHA256":"0"*64},{"금액":"0.99"},{"통화":"ZZZ"},{"가맹점명":"=SUM(1)"},{"증빙":"../x"}]
        result=receipts.run(self.root,[self.source("a",**c) for c in cases])
        self.assertEqual((len(result["보류"]),result["누적"]),(len(cases),0))
    def test_empty_registry_never_replaces_an_existing_export(self):
        receipts.run(self.root,[self.source("a")])
        output=self.root/"영수증"/"자동입력.csv"
        expected=output.read_bytes()
        (self.root/"근거"/"영수증등록.sqlite").write_bytes(b"")
        with self.assertRaisesRegex(ValueError,"복구"):
            receipts.run(self.root,[])
        self.assertEqual(expected,output.read_bytes())
    def test_multiple_events_in_one_document_without_positions(self):
        a=self.source("a",증빙위치="")
        b={**a,"발급거래번호":"second"}
        invalid={**a,"종류":"환불","상태":"환불완료","발급거래번호":a["주문번호"]}
        r=receipts.run(self.root,[a,b,invalid])
        self.assertEqual((r["누적"],len(r["보류"])),(2,1))
    def test_preexisting_verified_manual_entry(self):
        row={**self.source("a"),"거래ID":"pay-1"}
        folder=self.root/"영수증"; folder.mkdir()
        with (folder/"수기.csv").open("w",newline="",encoding="utf-8-sig") as stream:
            w=csv.DictWriter(stream,fieldnames=list(row)); w.writeheader();w.writerow(row)
        r=receipts.run(self.root,[row,{**self.source("b"),"종류":"환불","상태":"환불완료","발급거래번호":"r1"}])
        self.assertEqual(r["누적"],2)
        with (folder/"자동입력.csv").open(encoding="utf-8-sig") as stream:
            self.assertEqual(sorted(x["종류"] for x in csv.DictReader(stream)),["청구","환불"])
        parsed=card.read_inputs([self.root])
        self.assertEqual((len(parsed["receipts"]),parsed["coverage"]["linkedManualReceipts"]),(2,1))
    def test_distinct_weak_messages_are_traceable(self):
        folder=self.root/"근거"/"자동수집"; folder.mkdir()
        key="a"*64
        body="We received payment\nDate: 1 Feb 2026\nTotal: 10.00 USD"
        data={"source":"gmail","sourceKey":key,"sender":"github.com","subject":"Payment receipt","bodies":[body,body]}
        (folder/(key+".json")).write_text(json.dumps(data),encoding="utf8")
        candidates,issues=receipts.collected_mail(self.root)
        self.assertEqual(issues,[])
        self.assertNotEqual(candidates[0]["증빙위치"],candidates[1]["증빙위치"])
        result=receipts.run(self.root,candidates)
        self.assertEqual((result["추가"],result["중복"],len(result["보류"])),(1,0,1))
        self.assertEqual(receipts.run(self.root,candidates)["중복"],1)
    def test_manual_cardinality_and_partial_row(self):
        a,b={**self.source("a"),"거래ID":"pay-1 "},self.source("b",발급거래번호="second")
        folder=self.root/"영수증"; folder.mkdir()
        with (folder/"먼저.csv").open("w",newline="",encoding="utf-8-sig") as stream:
            w=csv.DictWriter(stream,fieldnames=list(a)); w.writeheader()
            w.writerow(a);w.writerow({**a,"금액":""})
        r=receipts.run(self.root,[a,b])
        self.assertEqual(r["누적"],2)
        with (folder/"자동입력.csv").open(encoding="utf-8-sig") as stream:
            self.assertEqual([row["상태"] for row in csv.DictReader(stream)],["결제완료"]*2)
        parsed=card.read_inputs([self.root])
        self.assertEqual((len(parsed["receipts"]),parsed["coverage"]["linkedManualReceipts"]),(2,1))
    def test_identity_upgrade_retains_metadata(self):
        weak=self.source("a",발급거래번호="",서비스="기존 서비스")
        receipts.run(self.root,[weak])
        with (self.root/"영수증"/"자동입력.csv").open(encoding="utf-8-sig") as stream:
            fixed_key=next(csv.DictReader(stream))["등록키"]
        receipts.run(self.root,[{**weak,"발급거래번호":"confirmed","서비스":"","주문번호":""}])
        with (self.root/"영수증"/"자동입력.csv").open(encoding="utf-8-sig") as stream:
            row,=list(csv.DictReader(stream))
        self.assertEqual((row["주문번호"],row["서비스"],row["거래ID"]),("order-1","기존 서비스","confirmed"))
        self.assertEqual(row["등록키"],fixed_key)
    def test_second_mail_migrates_once_and_survives_thread_growth(self):
        folder=self.root/"근거"/"자동수집"; folder.mkdir()
        key="f"*64; file=folder/(key+".json")
        body="We received payment\nDate: 1 Feb 2026\nTotal: 10 USD\nPayment time 13:30"
        data={"source":"gmail","sourceKey":key,"sender":"github.com","subject":"Payment receipt","bodies":["안내",body]}
        file.write_text(json.dumps(data),encoding="utf8")
        candidates,_=receipts.collected_mail(self.root)
        old={**candidates[0],"증빙위치":"receipt:2026-02-01"}
        receipts.run(self.root,[old])
        self.assertEqual(receipts.run(self.root,candidates)["중복"],1)
        data["bodies"].append(body.replace("13:30","14:32"));file.write_text(json.dumps(data),encoding="utf8")
        candidates,_=receipts.collected_mail(self.root)
        result=receipts.run(self.root,candidates)
        self.assertEqual((result["추가"],result["중복"],result["누적"]),(1,1,2))
    def test_different_payment_orders_survive(self):
        rows=[self.source("a",발급자="PayPal",판매자주문발급자="판매자"), self.source("b",발급자="판매자",발급거래번호="",주문번호="order-two",판매자주문발급자="판매자")]
        self.assertEqual(receipts.run(self.root,rows)["누적"],2)
    def test_credit_note_alias_in_manual_refund_and_parts(self):
        base={"_issuer":"shop","date":"2026-02-01","reference":"order","kind":"refund","currency":"KRW"}
        rows=[{**base,"_official":True,"id":"refund-1","_issuedAliases":["note-1","refund-1"],"amount":"4000"},
              {**base,"id":"note-1","amount":"4000"},
              {**base,"id":"order","amount":"8000","_issuedParts":["refund-1","note-1"]}]
        kept,linked,unknown=card.reconcile_receipts(rows)
        self.assertEqual((len(kept),linked,unknown),(2,1,1))
    def test_same_number_in_two_issuer_namespaces(self):
        def refund(file,refund_id,credit_id):
            return self.source(file,종류="환불",상태="환불완료",발급거래번호=refund_id,발급번호종류="Refund ID",발급번호별칭=[refund_id,credit_id],발급식별표={"Refund ID":refund_id,"Credit note number":credit_id})
        first,second=refund("a","4101","4102"),refund("b","4102","4103")
        r=receipts.run(self.root,[first,second,first,second])
        self.assertEqual((r["누적"],r["중복"],r["보류"]),(2,2,[]))
        unique=self.source("image",종류="환불",상태="환불완료",발급거래번호="4101")
        ambiguous=self.source("scan",종류="환불",상태="환불완료",발급거래번호="4102")
        again=receipts.run(self.root,[unique,ambiguous])
        self.assertEqual((again["누적"],again["중복"],len(again["보류"])),(2,1,1))
    def test_equivalent_times_and_distinct_messages_with_their_own_proof(self):
        self.assertEqual(receipts.clock_value("2026-02-01","9:00 UTC"),receipts.clock_value("2026-02-01","10:00:00 +0100"))
        folder=self.root/"근거"/"자동수집"; folder.mkdir()
        thread="c"*64
        path=folder/(thread+".json")
        path.write_text(json.dumps({"source":"gmail","sourceKey":thread,"bodies":["같은 안내","같은 안내"],"messageIds":["a"*16,"b"*16]}),encoding="utf8")
        base={**self.base,"증빙":"자동수집/"+path.name,"증빙SHA256":hashlib.sha256(path.read_bytes()).hexdigest()}
        a={**base,"메시지":1,"발급거래번호":"r-100"}
        b={**base,"메시지":2,"발급거래번호":"r-200"}
        self.assertEqual(receipts.run(self.root,[a,b])["추가"],2)
        self.assertEqual(receipts.run(self.root,[a,b])["중복"],2)

    def test_untyped_photo_cannot_override_different_typed_refunds(self):
        def row(file,code,**extra):
            return self.source(file,종류="환불",상태="환불완료",발급거래번호=code,**extra)
        photo=row("image","RF-1000",발급번호별칭=["RF-1000","RF-2000"])
        def typed(file,code):
            return row(file,code,발급번호종류="Refund ID",발급식별표={"Refund ID":code})
        docs=[photo,typed("mail-a","RF-1000"),typed("mail-b","RF-2000")]
        first=receipts.run(self.root,docs)
        self.assertEqual((first["누적"],first["추가"],first["중복"],first["보류"]),(2,2,1,[]))
        self.assertEqual(receipts.run(self.root,docs)["추가"],0)

    def test_legacy_hold_requires_same_immutable_message(self):
        folder=self.root/"근거"/"자동수집"; folder.mkdir()
        archives=self.root/"근거"/"수집원본이력"; archives.mkdir()
        thread="d"*64; path=folder/(thread+".json")
        def write(target,bodies,ids):
            record={"source":"gmail","sourceKey":thread,"bodies":bodies,"messageIds":ids}
            target.write_text(json.dumps(record),encoding="utf8")
            return hashlib.sha256(target.read_bytes()).hexdigest()
        archived=archives/(thread+"-old.json")
        old_hash=write(archived,["첫째","같은 안내"],["a"*16,"b"*16])
        new_hash=write(path,["같은 안내","다른 안내"],["b"*16,"c"*16])
        candidate={**self.base,"증빙":"자동수집/"+path.name,"증빙SHA256":new_hash,"메시지":1}
        held={**candidate,"메시지":2,"증빙SHA256":old_hash}
        lookup=lambda: receipts.same_legacy_evidence(self.root,candidate,held,receipts.mail_reference(self.root,candidate))
        self.assertTrue(lookup())
        held["보조증빙"]=[{"증빙":"a.pdf","증빙SHA256":"1"*64}]
        candidate["보조증빙"]=[{"증빙":"a.pdf","증빙SHA256":"2"*64}]
        self.assertFalse(lookup())
        held.pop("보조증빙")
        candidate.pop("보조증빙")
        held["메시지"]=1
        self.assertFalse(lookup())
        held.update({"메시지":2,"증빙SHA256":""})
        self.assertFalse(lookup(), "보존본에 같은 ID가 있어도 구형 행 자신의 SHA가 없으면 청산하지 않는다")
        write(archived,["첫째","같은 안내"],[])
        self.assertFalse(lookup())

    def test_legacy_seller_order_in_both_columns(self):
        a=self.source("a",주문번호="SHOP-0045",판매자주문번호="SHOP-0045",판매자주문발급자="업체")
        b={**a,"주문번호":"PP-0123"}
        receipts.run(self.root,[a])
        with receipts.sqlite3.connect(self.root/"근거/영수증등록.sqlite") as con:
            con.execute("DELETE FROM receipt_order")
        con.close()
        result=receipts.run(self.root,[b])
        self.assertEqual((result["누적"],result["중복"],result["보류"]),(1,1,[]))

    def test_confirmed_processor_order_is_preserved_even_when_equal_to_seller_order(self):
        body="We received payment\nDate: 1 Feb 2026\nTotal: 10 USD\nProcessor order ID: PP-0045\nMerchant order number: SHOP-0045"
        parsed=mail.paid_record({"sender":"github.com","subject":"payment receipt"},body)
        self.assertEqual((parsed["주문번호"],parsed["판매자주문번호"],parsed["주문번호근거"]),("PP-0045","SHOP-0045","결제사"))
        a=self.source("a",주문번호="ORD-0045",판매자주문번호="ORD-0045",판매자주문발급자="업체",주문번호근거="결제사")
        b=self.source("b",주문번호="PP-0123",판매자주문번호="ORD-0045",판매자주문발급자="업체",주문번호근거="결제사")
        r=receipts.run(self.root,[a,b])
        self.assertEqual((r["누적"],len(r["보류"])),(1,1))
        with (self.root/"영수증/자동입력.csv").open(encoding="utf-8-sig") as f:
            self.assertEqual(next(csv.DictReader(f))["주문번호"],"ORD-0045")

    def test_different_confirmed_orders_do_not_merge_via_an_untyped_alias(self):
        def row(file,code,order,**extra):
            return self.source(file,종류="환불",상태="환불완료",발급거래번호=code,주문번호=order,주문번호근거="결제사",**extra)
        photo=row("photo","RF-1000","PP-0100",발급번호별칭=["RF-1000","RF-2000"])
        a=row("mail-a","RF-1000","PP-0100",발급번호종류="Refund ID",발급식별표={"Refund ID":"RF-1000"})
        b=row("mail-b","RF-2000","PP-0200",금액="1200",발급번호종류="Credit note number",발급식별표={"Credit note number":"RF-2000"})
        r=receipts.run(self.root,[photo,a,b,photo,a,b])
        self.assertEqual((r["누적"],r["중복"],r["보류"]),(2,4,[]))
        unknown=row("unidentified","RF-1000","",발급번호종류="Credit note number",발급식별표={"Credit note number":"RF-1000"})
        unknown["발급번호별칭"]=["RF-1000","RF-2000"]
        ambiguous=receipts.run(self.root,[unknown])
        self.assertEqual((ambiguous["누적"],len(ambiguous["보류"])),(2,1))

    def test_untyped_secondary_number_has_two_owners_and_batch_continues(self):
        def refund(file,code,order,**extra):
            return self.source(file,종류="환불",상태="환불완료",발급거래번호=code,주문번호=order,주문번호근거="결제사",**extra)
        a=refund("a","RF-1000","PP-0100")
        a_extra=refund("extra","RF-1000","PP-0100",발급번호별칭=["RF-2000"])
        b=refund("b","RF-2000","PP-0200")
        c=refund("c","RF-3000","PP-0300")
        for expected in (3,0):
            result=receipts.run(self.root,[a,a_extra,b,c])
            self.assertEqual((result["추가"],result["누적"],result["보류"]),(expected,3,[]))
        with closing(receipts.sqlite3.connect(self.root/"근거/영수증등록.sqlite")) as con, con:
            self.assertEqual(con.execute("SELECT count(DISTINCT receipt_id) FROM receipt_number WHERE value='RF-2000'").fetchone()[0],2)

    def test_failed_row_rolls_back_its_own_writes_and_retries(self):
        bad=self.source("first",발급거래번호="TEMP-1000")
        good=self.source("next",발급거래번호="OK-2000")
        receipts.run(self.root,[])
        db=self.root/"근거/영수증등록.sqlite"
        with closing(receipts.sqlite3.connect(db)) as con, con:
            con.execute("""CREATE TRIGGER test_collision BEFORE INSERT ON origin
                           WHEN EXISTS(SELECT 1 FROM receipt WHERE id=NEW.receipt_id AND json_extract(row,'$.거래ID')='TEMP-1000')
                           BEGIN SELECT RAISE(ABORT,'test collision'); END""")
        result=receipts.run(self.root,[bad,good])
        self.assertEqual((result["누적"],result["추가"],len(result["보류"])),(1,1,1))
        with closing(receipts.sqlite3.connect(db)) as con, con:
            self.assertEqual(con.execute("SELECT count(*) FROM pending_evidence").fetchone()[0],1)
            con.execute("DROP TRIGGER test_collision")
        result=receipts.run(self.root,[good,bad])
        self.assertEqual((result["누적"],result["추가"],result["보류"]),(2,1,[]))

    def test_same_untyped_refund_number_in_two_verified_seller_orders(self):
        def refund(file,order):
            return self.source(file,종류="환불",상태="환불완료",발급거래번호="RF-2000",주문번호=order,
                               판매자주문번호=order,판매자주문발급자="업체",주문번호근거="판매자")
        a,b=refund("one","M-1000"),refund("two","M-2000")
        for batch,number in (([a,b],2),([b,a],0)):
            result=receipts.run(self.root,batch)
            self.assertEqual((result["추가"],result["누적"],result["보류"]),(number,2,[]))

    def test_conflicting_issuer_observations_keep_original_and_separate_third_refund(self):
        def record(file,**extra):
            return self.source(file,종류="환불",상태="환불완료",발급거래번호="RF-1000",발급번호별칭=["RF-2000"],
                               판매자주문발급자="업체",판매자주문번호="PP-0100",**extra)
        a=record("one",주문번호="PP-0100",주문번호근거="판매자")
        second=record("two",주문번호="PP-0100",주문번호근거="판매자")
        receipts.run(self.root,[a,second])
        db=self.root/"근거/영수증등록.sqlite"
        with closing(receipts.sqlite3.connect(db)) as con, con:
            con.execute("DROP TABLE receipt_order")
        b=self.source("other",종류="환불",상태="환불완료",발급거래번호="RF-2000",주문번호="PP-0200",주문번호근거="결제사")
        r=receipts.run(self.root,[{**a,"주문번호근거":"결제사"},{**second,"주문번호":"PP-0199","주문번호근거":"결제사"},b])
        self.assertEqual((r["누적"],r["추가"],len(r["보류"])),(2,1,1))
        self.assertEqual(r["보류"][0]["증빙"],"two")
        with closing(receipts.sqlite3.connect(db)) as con:
            self.assertEqual(con.execute("SELECT json_extract(row,'$.주문번호') FROM receipt WHERE json_extract(row,'$.거래ID')='RF-1000'").fetchone()[0],"PP-0100")
        same_processor={**record("different-seller",주문번호="PP-0100",주문번호근거="결제사"),"판매자주문번호":"M-2000"}
        overlap=receipts.run(self.root,[same_processor])
        self.assertEqual((overlap["추가"],overlap["누적"],len(overlap["보류"])),(0,2,1))

    def test_unlabelled_photo_gets_its_processor_order_from_verified_receipt(self):
        photo=self.source("photo",주문번호="SHOP-0045")
        confirmed=self.source("provider",주문번호="PP-0123",주문번호근거="결제사",판매자주문번호="SHOP-0045",판매자주문발급자="업체")
        receipts.run(self.root,[photo])
        db=self.root/"근거/영수증등록.sqlite"
        with closing(receipts.sqlite3.connect(db)) as con, con:
            self.assertEqual(con.execute("SELECT role FROM receipt_order").fetchone()[0],"unknown")
        first=receipts.run(self.root,[confirmed])
        self.assertEqual((first["누적"],first["중복"],first["보류"]),(1,1,[]))
        self.assertEqual(receipts.run(self.root,[photo,confirmed])["보류"],[])
        with closing(receipts.sqlite3.connect(db)) as con, con:
            self.assertEqual(con.execute("SELECT role,value FROM receipt_order").fetchone(),("issuer","PP-0123"))

    def test_seller_supplement_cannot_downgrade_a_legacy_order(self):
        seller=dict(판매자주문번호="ORD-0045",판매자주문발급자="업체")
        original=self.source("original",주문번호="ORD-0045",주문번호근거="결제사",**seller)
        supplement=self.source("supplement",주문번호="ORD-0045",주문번호근거="판매자",**seller)
        conflicting=self.source("other",주문번호="PP-0123",주문번호근거="결제사",**seller)
        receipts.run(self.root,[original])
        db=self.root/"근거/영수증등록.sqlite"
        with closing(receipts.sqlite3.connect(db)) as con, con:
            con.execute("DROP TABLE receipt_order")
        unmarked={k:v for k,v in original.items() if k!="주문번호근거"}
        receipts.run(self.root,[unmarked])
        for _ in range(2):
            receipts.run(self.root,[supplement])
            result=receipts.run(self.root,[conflicting])
            self.assertEqual((result["누적"],len(result["보류"])),(1,1))
        with closing(receipts.sqlite3.connect(db)) as con, con:
            self.assertEqual(con.execute("SELECT role,value FROM receipt_order").fetchone(),("legacy","ORD-0045"))
            self.assertEqual(con.execute("SELECT json_extract(row,'$.주문번호') FROM receipt").fetchone()[0],"ORD-0045")

    def test_archived_original_resolves_legacy_order_before_another_refund_arrives(self):
        folder=self.root/"근거/자동수집"; folder.mkdir()
        thread="e"*64
        body="Refund from Vendor\n10 USD\nRefunded on February 1, 2026\nReceipt #RC-24\nRefund ID: RF-1000\nProcessor order ID: PP-0100\nMerchant order ID: SHOP-0045"
        path=folder/(thread+".json")
        original=json.dumps({"source":"gmail","sourceKey":thread,"sender":"stripe.com","subject":"refund","bodies":[body],"messageIds":["a"*16]})
        path.write_text(original,encoding="utf8")
        a=receipts.collected_mail(self.root)[0][0]
        a["발급번호별칭"].append("RF-2000")
        old={**a,"주문번호":"SHOP-0045","주문번호근거":"판매자"}
        receipts.run(self.root,[old])
        with closing(receipts.sqlite3.connect(self.root/"근거/영수증등록.sqlite")) as con, con:
            con.execute("DROP TABLE receipt_order")
        path.unlink()
        receipts.run(self.root,[])
        path.write_text(json.dumps(json.loads(original),indent=2),encoding="utf8")
        b=self.source("b",가맹점명="Vendor",발급자="Vendor",종류="환불",상태="환불완료",금액="10",통화="USD",발급거래번호="RF-2000",주문번호="PP-0200",주문번호근거="결제사")
        result=receipts.run(self.root,[b])
        self.assertEqual((result["추가"],result["누적"],result["보류"]),(1,2,[]))
        with closing(receipts.sqlite3.connect(self.root/"근거/영수증등록.sqlite")) as con:
            self.assertEqual(con.execute("SELECT json_extract(row,'$.주문번호'),json_extract(row,'$.판매자주문번호') FROM receipt WHERE json_extract(row,'$.거래ID')='RF-1000'").fetchone(),("PP-0100","SHOP-0045"))
        current=receipts.collected_mail(self.root)[0][0]
        self.assertEqual(receipts.run(self.root,[b,current])["보류"],[])

    def test_archived_message_maps_back_to_its_own_proof_among_multiple_sources(self):
        folder=self.root/"근거/자동수집"; folder.mkdir()
        archive=self.root/"근거/수집원본이력"; archive.mkdir()
        thread="f"*64; path=folder/(thread+".json")
        body="Refund from Vendor\n10 USD\nRefunded on February 1, 2026\nReceipt #RC-24\nRefund ID: RF-1000\nProcessor order ID: PP-0100\nMerchant order ID: SHOP-0045"
        source={"source":"gmail","sourceKey":thread,"sender":"stripe.com","subject":"refund","bodies":[body],"messageIds":["1"*16]}
        path.write_text(json.dumps(source),encoding="utf8")
        confirmed=receipts.collected_mail(self.root)[0][0]
        original={**confirmed,"주문번호":"SHOP-0045","주문번호근거":"판매자"}
        image=self.source("receipt-image")
        photo={**original,"증빙":image["증빙"],"증빙SHA256":image["증빙SHA256"]}
        photo.pop("메시지")
        receipts.run(self.root,[original,photo])
        db=self.root/"근거/영수증등록.sqlite"
        with closing(receipts.sqlite3.connect(db)) as con, con:
            con.execute("DROP TABLE receipt_order")
            con.execute("DROP TABLE receipt_message_origin")
        (archive/(thread+"-original.json")).write_bytes(path.read_bytes())
        path.write_text(json.dumps(source,indent=2),encoding="utf8")
        # 파일 입력에 들어온 사진을 처리하기 전 보관 메일의 예전 바이트도 함께 확인한다.
        result=receipts.run(self.root,[{**photo,"주문번호":"PP-0100","주문번호근거":"결제사"}])
        self.assertEqual((result["누적"],result["보류"]),(1,[]))
        with closing(receipts.sqlite3.connect(db)) as con:
            self.assertEqual(con.execute("SELECT role,value FROM receipt_order").fetchone(),("issuer","PP-0100"))
            self.assertEqual(con.execute("SELECT count(DISTINCT proof) FROM legacy_order_fact WHERE role='issuer'").fetchone()[0],2)

    def test_two_positions_in_one_message_need_their_own_frozen_proof(self):
        folder=self.root/"근거/자동수집"; folder.mkdir()
        archive=self.root/"근거/수집원본이력"; archive.mkdir()
        thread="b"*64; path=folder/(thread+".json")
        doc={"source":"gmail","sourceKey":thread,"sender":"example.com","subject":"vendor receipt",
             "bodies":["요약 및 상세"],"messageIds":["6"*16]}
        path.write_text(json.dumps(doc),encoding="utf8")
        def candidate(location,**changes):
            return {**self.base,"증빙":"자동수집/"+path.name,"증빙SHA256":hashlib.sha256(path.read_bytes()).hexdigest(),
                    "메시지":1,"증빙위치":location,"주문번호":"M-1000","판매자주문번호":"M-1000","판매자주문발급자":"업체",**changes}
        receipts.run(self.root,[candidate("summary"),candidate("detail")])
        db=self.root/"근거/영수증등록.sqlite"
        with closing(receipts.sqlite3.connect(db)) as con, con:
            con.execute("DROP TABLE receipt_order")
        (archive/(thread+"-original.json")).write_bytes(path.read_bytes())
        path.write_text(json.dumps(doc,indent=2),encoding="utf8")
        proof=dict(주문번호="PP-0100",주문번호근거="결제사")
        receipts.run(self.root,[candidate("  detail  ",원래증빙위치="summary",**proof)])
        with closing(receipts.sqlite3.connect(db)) as con:
            self.assertEqual(con.execute("SELECT count(DISTINCT proof) FROM legacy_order_fact WHERE role='issuer'").fetchone()[0],1)
            self.assertEqual(con.execute("SELECT role,value FROM receipt_order").fetchone(),("legacy","M-1000"))
        receipts.run(self.root,[candidate("summary",**proof)])
        with closing(receipts.sqlite3.connect(db)) as con:
            self.assertEqual(con.execute("SELECT role,value FROM receipt_order").fetchone(),("issuer","PP-0100"))

    def test_untyped_document_with_changed_facts_waits_and_keeps_other_pages(self):
        first=self.source("mail",가맹점명="Example Inc.",종류="환불",상태="환불완료",발급거래번호="RF-1234",
                          발급번호종류="Refund ID",발급식별표={"Refund ID":"RF-1234"})
        image=self.source("photo",가맹점명="Example",종류="환불",상태="환불완료",발급거래번호="RF-1234")
        r=receipts.run(self.root,[first,image])
        self.assertEqual((r["누적"],len(r["보류"])),(1,1))
        page_three={**image,"증빙위치":"page:3"}
        page_five={**image,"증빙위치":"page:5"}
        self.assertFalse(receipts.same_legacy_evidence(self.root,page_three,page_five,None))
    def test_original_export_enriched_after_mail_identity_upgrade(self):
        folder=self.root/"근거"/"자동수집"; folder.mkdir()
        thread="d"*64; path=folder/(thread+".json")
        path.write_text(json.dumps({"source":"gmail","sourceKey":thread,"sender":"github.com","subject":"payment receipt","bodies":["We received payment\nDate: 1 Feb 2026\nTotal: 10 USD\nTransaction ID: gh-123"]}),encoding="utf8")
        new=receipts.collected_mail(self.root)[0][0]
        old={**new,"발급거래번호":"","발급번호별칭":[],"발급식별표":{},"발급번호종류":"","증빙위치":"receipt:2026-02-01"}
        old.pop("메시지")
        self.assertEqual(receipts.run(self.root,[old])["추가"],1)
        with receipts.sqlite3.connect(self.root/"근거/영수증등록.sqlite") as con:
            fixed=con.execute("SELECT id FROM receipt").fetchone()[0]
            con.execute("INSERT INTO mail_origin VALUES (?,?,?)",("historical-format",thread,fixed))
        con.close()
        result=receipts.run(self.root,[new])
        self.assertEqual((result["추가"],result["중복"],result["보류"]),(0,1,[]))
        with (self.root/"영수증/자동입력.csv").open(encoding="utf-8-sig") as f:
            row,=csv.DictReader(f)
            self.assertEqual((row["거래ID"],row["등록키"]),("gh-123",fixed))
    def test_documented_split_and_unidentified_separate_payment(self):
        base={"_issuer":"supplier","date":"2026-02-01","kind":"charge","currency":"KRW","reference":"order"}
        rows=[{**base,"_official":True,"id":n,"amount":v} for n,v in [("p1","4000"),("p2","6000"),("p3","3000")]]
        rows += [{**base,"amount":"10000","id":"order","_issuedParts":["p1","p2"]},{**base,"amount":"3000","id":"p3"},{**base,"amount":"4000"}]
        kept,linked,unresolved=card.reconcile_receipts(rows)
        self.assertEqual((sum(int(r["amount"]) for r in kept),linked,unresolved),(17000,2,1))


class MailTest(unittest.TestCase):
    def test_refund_labels_keep_their_meaning_in_any_order(self):
        doc={"sender":"stripe.com"}
        body="Refund from Vendor\n10 USD\nRefunded on February 1, 2026\nReceipt #RC-24\nPayment time 09:00\nRefund time 14:30"
        fields=["Refund ID: re-123","Credit note number: CN-888"]
        a=mail.paid_record(doc,body+"\n"+"\n".join(fields))
        b=mail.paid_record(doc,body+"\n"+"\n".join(reversed(fields)))
        self.assertEqual((a["발급거래번호"],a["발급시각"],a["발급번호별칭"]),("re-123","14:30",["re-123","CN-888"]))
        self.assertEqual(a,b)
        self.assertEqual(mail.labelled_code("Payment ID\nAmount\n10 USD",("Payment ID",)),"")
    def test_google_instructions_are_not_cancellations(self):
        doc={"sender":"google.com","subject":"Google Play 주문 영수증"}
        body="주문 번호: GPA.1234-1234-1234-12345\n주문 날짜: 2026. 2. 1.\n상품\n가격\n시험품\n합계:\n₩1000\n결제 방법:\n카드\n주문을 취소하려면 도움말을 보세요."
        self.assertEqual(mail.paid_record(doc,body)["금액"],"1000")
        self.assertIsNone(mail.paid_record(doc,body+"\n결제 상태: 취소"))
    def test_source_amount_currency_and_short_month(self):
        doc={"sender":"stripe.com","sourceKey":"abc"}
        body="Receipt from Example [#X-11] Amount paid\nReceipt from Example\nReceipt #X-11\nDate paid Nov 2, 2026\nAmount paid\n$10.00"
        self.assertIsNone(mail.paid_record(doc,body))
        self.assertEqual(mail.paid_record(doc,body.replace("$10.00","10.00 CAD"))["가맹점명"],"Example")
    @unittest.skipUnless(importlib.util.find_spec("pymupdf"),"PDF parser missing: PyMuPDF")
    def test_pdf_currency_in_matching_invoice(self):
        import pymupdf
        doc={"sender":"stripe.com","sourceKey":"abc"}
        body="Receipt from Example\nReceipt #X-11\nDate paid Nov 2, 2026\nAmount paid\n$10.00"
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            def pdf(name,body,pages=1):
                with pymupdf.open() as doc:
                    doc.new_page().insert_text((45,50),body)
                    for _ in range(pages-1):
                        doc.new_page()
                    doc.save(folder/name)
            pdf("abc-0.pdf","Invoice number INV-10\nReceipt number X-11\n$10.00 paid on November 2")
            pdf("abc-1.pdf","Invoice number OTHER-1\nAmount due\n$10.00 CAD")
            self.assertIsNone(mail.paid_record(doc,body,folder))
            pdf("abc-2.pdf","Invoice number INV-10\nAmount due\n$10.00 CAD",14)
            row=mail.paid_record(doc,body,folder)
            self.assertEqual((row["통화"],len(row["보조증빙"])),("CAD",2))


class WatchTest(unittest.TestCase):
    now=dt.datetime(2026,11,30,6,15,tzinfo=watch.KST)
    marker={"name":"workbackup-2026-11-30.sqlite.gz","at":"2026-11-30T05:42:00+09:00","result":"created","bytes":123}
    def test_grace(self):
        m={**self.marker,"name":"workbackup-2026-11-29.sqlite.gz","at":"2026-11-29T05:42:00+09:00"}
        self.assertFalse(watch.inspect(self.now.replace(hour=5),m,"SYNK_WB_OFFSITE OK","active")[0])
        self.assertTrue(watch.inspect(self.now,m,"SYNK_WB_OFFSITE ALREADY","active")[0])
    def test_success_and_issues(self):
        self.assertFalse(watch.inspect(self.now,self.marker,"SYNK_WB_OFFSITE OK","active")[0])
        for m,latest,timer in [(self.marker,"SYNK_WB_OFFSITE FAILED {}","active"),(None,"","active"),
                               (self.marker,None,"active"),(self.marker,"","inactive"),({**self.marker,"bytes":0},"","active")]:
            self.assertTrue(watch.inspect(self.now,m,latest,timer)[0])
    def test_retries_and_next_incident(self):
        obs=(watch.COPY_FAILURE,"11월 29일 05시 42분","2026-11-30")
        state=watch.update({},obs,lambda _:False)
        self.assertEqual(state["delivery"],"재시도")
        sent=[]
        def send(text):
            sent.append(text)
            return True
        state=watch.update(state,obs,send)
        state=watch.update(state,obs,send)
        self.assertEqual(len(sent),1)
        state=watch.update(state,(None,"","2026-11-30"),send)
        self.assertTrue(state["notified"])
        state=watch.update(state,("","","2026-11-30",{"time":2,"cursor":"new","object":"new-copy","created":True},3,"new-copy"),send)
        watch.update(state,obs,send)
        self.assertEqual(len(sent),2)
    def test_timeout_survives_reset_until_new_copy_success(self):
        ok={"MESSAGE":"SYNK_WB_OFFSITE OK {}"}
        timeout={"_PID":"1","UNIT":"synk-wb-offsite.service","UNIT_RESULT":"timeout","MESSAGE":"failed"}
        log=lambda records:"\n".join(json.dumps(row) for row in records)
        self.assertIn("FAILED",watch.journal_evidence(log([ok,timeout,{"MESSAGE":"Starting..."}]))[0])
        self.assertEqual(watch.journal_evidence(log([ok,timeout,ok]))[0],ok["MESSAGE"])
        first={"time":10,"cursor":"a","object":"copy-1"}
        before=watch.update({},(watch.COPY_FAILURE,"","today",first,15,"copy-1"),lambda _:True)
        held=watch.update(before,("","","today",first,20,"copy-1"),lambda _:self.fail("중복 통지"))
        self.assertEqual((held["notified"],held["reason"]),(True,watch.COPY_FAILURE))
        repeated=watch.update(held,("","","today",{"time":23,"cursor":"skip","object":"copy-1"},24,"copy-1"),lambda _:False)
        self.assertEqual(repeated["reason"],watch.COPY_FAILURE)
        recovered=watch.update(held,("","","today",{"time":25,"cursor":"b","object":"copy-2","created":True},30,"copy-2"),lambda _:False)
        self.assertEqual(recovered["delivery"],"정상")
        raced=watch.update({**held,"copyFailure":{**held["copyFailure"],"object":"copy-2"}},("","","today",{"time":25,"cursor":"b","object":"copy-2","created":True},30,"copy-2"),lambda _:False)
        self.assertEqual(raced["delivery"],"정상")
        state={"reason":"외부 복사 예약의 작동을 확인할 수 없어요.","delivery":"재시도"}
        self.assertEqual(watch.update(state,(None,"","2026-11-30"),lambda _:self.fail("복구한 예약 알림"))["delivery"],"정상")


if __name__=="__main__":
    unittest.main()

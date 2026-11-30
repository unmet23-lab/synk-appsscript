"""로컬 카드 명세·영수증 판독. Python 3, 신한 XLSX만 openpyxl을 사용한다."""

import csv
from collections import defaultdict
import hashlib
import io
import json
import os
import re
import stat
import sys
import time
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path


STATEMENT_DIRS = {"카드명세", "명세", "statements", "신한이용내역"}
RECEIPT_DIRS = {"영수증", "receipts"}
MANUAL_EXTS = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".bmp", ".gif", ".tif", ".tiff"}
TABLE_EXTS = {".xls", ".xlsx", ".xlsb", ".xlsm", ".ods", ".tsv"}
INCOMPLETE_EXTS = {".crdownload", ".download", ".opdownload", ".filepart", ".part", ".partial", ".tmp"}
CSV_COLUMNS = {"거래일", "가맹점명", "종류", "금액", "통화"}
SHINHAN_COLUMNS = {"거래일", "이용카드", "가맹점명", "승인번호", "금액", "매입구분", "거래통화", "최초결제일자", "해외이용금액", "취소상태"}
ROW_COUNTS = ("pending", "invalid", "summary")
COPY_WINDOW = 10 * 60


def clean(value):
    return "" if value is None else str(value).strip()


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def trade_time(value):
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day)
    found = re.fullmatch(r"(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?", clean(value))
    if not found:
        raise ValueError("거래일")
    return datetime(*(int(n or 0) for n in found.groups()))


def trade_date(value):
    return trade_time(value).date().isoformat()


def money(value):
    value = clean(value)
    if not re.fullmatch(r"-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?", value):
        raise ValueError("금액")
    amount = Decimal(value.replace(",", ""))
    # 통화별 최소단위의 최종 검사는 대조기가 쓰는 Node의 Intl 값에 맞춘다.
    if not amount or abs(amount) > 2**53 - 1:
        raise ValueError("금액")
    return amount


def transaction(row, kind, currency, amount):
    merchant = clean(row["가맹점명"])
    if not merchant or not re.fullmatch(r"[A-Z]{3}", currency):
        raise ValueError("가맹점 또는 통화")
    result = {"date": trade_date(row["거래일"]), "merchant": merchant,
              "kind": kind, "currency": currency, "amount": format(amount.copy_abs(), "f")}
    for column, field in [("주문번호", "reference"), ("거래ID", "id"), ("서비스", "service")]:
        if clean(row.get(column)):
            result[field] = clean(row[column])
    if clean(row.get("원거래일")):
        result["originalDate"] = trade_date(row["원거래일"])
        if result["originalDate"] > result["date"]:
            raise ValueError("원거래일")
    return result


def csv_row(row, role):
    source = clean(row.get("출처"))
    if role == "statement" and source != "카드명세":
        raise ValueError("명세 출처")
    if role == "receipt" and source not in {"", "영수증"}:
        raise ValueError("영수증 출처")
    kind = {"청구": "charge", "환불": "refund"}.get(clean(row["종류"]))
    if not kind:
        return "pending"
    if role == "statement":
        if clean(row["상태"]) != ("청구확정" if kind == "charge" else "환불확정"):
            return "pending"
    elif "상태" in row:
        if clean(row["상태"]) != ("결제완료" if kind == "charge" else "환불완료"):
            return "pending"
    currency = clean(row["통화"]).upper()
    amount = money(row["금액"])
    if amount < 0:
        raise ValueError("정규 CSV 금액은 양수")
    parsed = transaction(row, kind, currency, amount)
    if role == "receipt" and clean(row.get("발급자")) and parsed.get("reference"):
        parsed["_issuer"] = clean(row["발급자"]).casefold()
        parsed["_registration"] = clean(row.get("등록키"))
        for column,key in (("대조발급번호","_issuedParts"),("발급번호별칭","_issuedAliases")):
            encoded=clean(row.get(column))
            if not encoded:
                continue
            try:
                values=json.loads(encoded)
                if isinstance(values,list) and values and all(isinstance(v,str) and v.strip() for v in values):
                    parsed[key]=[v.strip() for v in values]
            except ValueError:
                pass
    if role == "receipt" and clean(row.get("연결근거")):
        parsed["candidateOnly"] = True
    return parsed


def shinhan_row(row):
    if not clean(row["거래일"]) and not clean(row["매입구분"]) and re.fullmatch(
            r"(?:합계|총계|총합계|총\s*[\d,]+\s*건)", clean(row["가맹점명"])):
        return "summary"
    status, cancel = clean(row["매입구분"]), clean(row["취소상태"])
    if status == "결제확정" and not cancel:
        kind = "charge"
    elif status in {"취소매입", "매입취소", "환불확정"} and cancel in {"", "취소", "취소완료"}:
        kind = "refund"
    else:
        return "pending"  # 승인취소·승인 대기·서로 모순되는 상태는 카드 환급 근거가 아니다.
    # 이 내보내기의 금액은 원화다. 해외이용금액과 거래통화는 현지 승인 정보다.
    amount = money(row["금액"])
    if (kind == "refund") != (amount < 0):
        return "pending"
    result = transaction({**row, "원거래일": row["최초결제일자"]}, kind, "KRW", amount)
    card = clean(row["이용카드"])
    result["scope"] = fingerprint(["신한", card]) if card else None
    if clean(row["승인번호"]):
        # 승인번호는 카드끼리 또는 날짜가 달라지면 재사용될 수 있다.
        key = [clean(row["이용카드"]), trade_time(row["거래일"]).isoformat(), clean(row["승인번호"]), kind]
        result["id"] = "shinhan-" + hashlib.sha256(json.dumps(key).encode()).hexdigest()
    return result


def take_row(target, counts, parse, row):
    try:
        parsed = parse(row)
    except (ValueError, ArithmeticError):
        counts["invalid"] += 1
        return
    if isinstance(parsed, str):
        counts[parsed] += 1
    else:
        target.append(parsed)


def read_csv(data, role, counts):
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp949")
    reader = csv.reader(io.StringIO(text, newline=""), strict=True)
    header = [clean(k) for k in next(reader, [])]
    if not CSV_COLUMNS.issubset(header) or len(header) != len(set(header)):
        raise ValueError("지원하지 않는 표 머리")
    if role == "statement" and (not {"출처", "상태"}.issubset(header) or
                                {"영수증번호", "연결근거"}.intersection(header)):
        raise ValueError("카드사의 청구 또는 환급 확정 자료가 필요함")
    rows = []
    canonical = hashlib.sha256() if role == "receipt" else None
    if canonical:
        canonical.update(fingerprint(sorted(header)).encode())
    for values in reader:
        if not any(clean(v) for v in values):
            continue
        if len(values) != len(header):
            if canonical:
                canonical.update(fingerprint(values).encode())
            counts["invalid"] += 1
            continue
        row = dict(zip(header, values))
        if canonical:
            canonical.update(fingerprint(row).encode())
        take_row(rows, counts, lambda r: csv_row(r, role), row)
    return rows, canonical.hexdigest() if canonical else None


def read_shinhan(data, counts):
    from openpyxl import load_workbook

    workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=False, keep_links=False)
    result, unknown_sheets = [], 0
    try:
        for sheet_index, sheet in enumerate(workbook.worksheets):
            header = None
            rows = []
            for index, values in enumerate(sheet.values):
                if header is None:
                    fields = [clean(v) for v in values]
                    if SHINHAN_COLUMNS.issubset(fields) and all(fields.count(f) == 1 for f in SHINHAN_COLUMNS):
                        header = fields
                    elif index >= 29:
                        break
                elif any(clean(v) for v in values):
                    take_row(rows, counts, shinhan_row, dict(zip(header, values)))
            if header is None:
                unknown_sheets += 1
            for row in rows:
                row["sheet"] = str(sheet_index)
            result.extend(rows)
        recognized = unknown_sheets < len(workbook.worksheets)
    finally:
        workbook.close()
    return result, unknown_sheets, recognized


def is_link(path):
    info = path.lstat()
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def folder_role(folder):
    names = {name.lower() for name in folder.parts}
    # 영수증 폴더 안의 파일은 어느 하위 폴더로 옮겨도 명세로 승격하지 않는다.
    if RECEIPT_DIRS.intersection(names):
        return "receipt"
    if STATEMENT_DIRS.intersection(names):
        return "statement"
    return None


def stat_key(info):
    return info.st_ino, info.st_size, info.st_mtime_ns


def plausible_attachment(ext, head, tail, size):
    if not size or not head.strip(b"\x00"):
        return False
    if ext == ".pdf":
        # 증분 저장된 PDF의 이전 %%EOF 뒤에 복사 중인 새 객체가 이어질 수 있다.
        return head.startswith(b"%PDF-") and re.search(rb"(?:^|[\r\n])%%EOF[\x00\t\n\f\r ]*\Z", tail) is not None
    if ext == ".png":
        return head.startswith(b"\x89PNG\r\n\x1a\n") and tail.endswith(b"\0\0\0\0IEND\xaeB\x60\x82")
    if ext in {".jpg", ".jpeg"}:
        return head.startswith(b"\xff\xd8\xff") and b"\xff\xd9" in tail
    if ext == ".gif":
        return head.startswith((b"GIF87a", b"GIF89a")) and tail.endswith(b";")
    if ext == ".webp":
        return head[:4] == b"RIFF" and head[8:12] == b"WEBP" and int.from_bytes(head[4:8], "little") + 8 == size
    if ext == ".bmp":
        return head[:2] == b"BM" and len(head) >= 14 and int.from_bytes(head[2:6], "little") == size
    if ext in {".tif", ".tiff"}:
        return len(head) >= 8 and head.startswith((b"II*\0", b"MM\0*", b"II+\0", b"MM\0+"))
    if ext == ".heic":
        return len(head) >= 12 and head[4:8] == b"ftyp"
    # 지원하지 않는 표도 전송 중인 빈 파일과 구분한다. 실제 판독에는 사용하지 않는다.
    return True


def inspect_attachment(path, before, temporary, offline):
    if temporary:
        return "interrupted"
    if offline:
        return "offline"
    try:
        with path.open("rb") as source:
            head = source.read(32)
            source.seek(max(0, before.st_size - 1024))
            tail = source.read(1024)
            if stat_key(os.fstat(source.fileno())) != stat_key(before):
                return "changed"
        if stat_key(path.stat()) != stat_key(before):
            return "changed"
    except OSError:
        return "locked"
    if not plausible_attachment(path.suffix.lower(), head, tail, before.st_size):
        return "incomplete"
    return None


def count_attachment(path, role, info, coverage, now, temporary, offline):
    ext = path.suffix.lower()
    reason = inspect_attachment(path, info, temporary, offline)
    if role == "statement" and not temporary:
        coverage["manualStatementFiles"] += 1
    if role == "receipt" and ext in TABLE_EXTS and not temporary:
        coverage["unsupportedReceiptTables"] += 1
    if not reason:
        key = "manual" if ext in MANUAL_EXTS else "unsupported"
        coverage["files"][key] += 1
        return
    coverage["files"]["unsupported"] += 1
    coverage["attachmentIssues"][reason] += 1
    newest = max(info.st_mtime, getattr(info, "st_birthtime", info.st_mtime))
    observed = time.time() if now is None else now
    recent = 0 <= observed - newest < COPY_WINDOW
    if role and (reason == "changed" or recent):
        coverage["pendingFiles"] += 1
    else:
        coverage["suspectAttachments"] += 1


def read_folder(root, output, seen_files, seen_folders, now):
    coverage = output["coverage"]
    files = coverage["files"]

    def directory_error(_):
        coverage["directoryIssues"] += 1

    for folder, dirs, names in os.walk(root, onerror=directory_error):
        folder = Path(folder)
        if folder in seen_folders:
            dirs.clear()
            continue
        seen_folders.add(folder)
        role = folder_role(folder)
        for dirname in dirs[:]:
            try:
                if not is_link(folder / dirname):
                    continue
            except OSError:
                pass
            dirs.remove(dirname)
            coverage["directoryIssues"] += 1
        for name in sorted(names):
            path = folder / name
            try:
                before = path.lstat()
                flags = getattr(before, "st_file_attributes", 0)
                offline = bool(flags & (0x1000 | 0x40000 | 0x400000))  # OFFLINE, RECALL_ON_OPEN, RECALL_ON_DATA_ACCESS
                ext = path.suffix.lower()
                temporary = ext in INCOMPLETE_EXTS or name.startswith("~$")
                manual = ext in MANUAL_EXTS or (role and (temporary or (
                    ext in TABLE_EXTS and not (role == "statement" and ext == ".xlsx"))))
                if offline:
                    if manual:
                        count_attachment(path, role, before, coverage, now, temporary, offline)
                    elif role and ext in {".csv", ".xlsx"}:
                        files["failed"] += 1
                        coverage["attachmentIssues"]["offline"] += 1
                    else:
                        files["unsupported"] += 1
                    continue
                if is_link(path) or not path.is_file():
                    files["unsupported"] += 1
                    continue
                if manual:
                    count_attachment(path, role, before, coverage, now, temporary, offline)
                    continue
                if not role or (ext != ".csv" and not (ext == ".xlsx" and role == "statement")):
                    files["unsupported"] += 1
                    continue
                data = path.read_bytes()
                after = path.stat()
                if stat_key(before) != stat_key(after) or len(data) != after.st_size:
                    coverage["pendingFiles"] += 1
                    files["failed"] += 1
                    continue
                file_id = hashlib.sha256(data).hexdigest()
                key = (role, ext, file_id)
                if key in seen_files:
                    files["duplicate"] += 1
                    continue
                counts = dict.fromkeys(ROW_COUNTS, 0)
                if ext == ".csv":
                    rows, canonical = read_csv(data, role, counts)
                    if canonical is not None:
                        same_table = (role, "csv-table", canonical)
                        if same_table in seen_files:
                            files["duplicate"] += 1
                            seen_files.add(key)
                            continue
                        seen_files.add(same_table)
                else:
                    rows, unknown_sheets, recognized = read_shinhan(data, counts)
                    if unknown_sheets or not recognized:
                        coverage["manualStatementFiles"] += 1
                    if not recognized:
                        files["unsupported"] += 1
                        seen_files.add(key)
                        continue
                for row in rows:
                    if "_registration" in row:
                        registration=row.pop("_registration")
                        row["_official"] = folder == root/"영수증" and name == "자동입력.csv" and bool(re.fullmatch(r"[a-f0-9]{64}",registration))
                    row["file"] = file_id
                    if ext == ".csv":
                        row.update(sheet="csv", scope=None)
                seen_files.add(key)
                output[role + "s"].extend(rows)
                files[role] += 1
                for k, n in counts.items():
                    coverage["rows"][k] += n
            except Exception:
                # 손상·암호·의존성·읽기 오류가 난 파일에서는 일부 행만 채택하지 않는다.
                files["failed"] += 1


def reconcile_receipts(rows):
    """한 주문의 발급 거래를 모두 보존하고 중복이 확인된 수기 금액만 집계에서 뺀다."""
    groups=defaultdict(lambda: ([],[]))
    for i,row in enumerate(rows):
        issuer=row.pop("_issuer","")
        official=row.pop("_official",False)
        parts=row.pop("_issuedParts",[])
        aliases=row.pop("_issuedAliases",[])
        if issuer and row.get("reference"):
            g=(issuer,row["reference"].strip(),row["date"],row["currency"],row["kind"])
            if official and not row.get("candidateOnly"):
                groups[g][0].append((i,aliases))
            else:
                groups[g][1].append((i,parts))
    excluded=set()
    possible=0
    for registered,manual in groups.values():
        if not registered or not manual:
            continue
        owners=defaultdict(set)
        for i,aliases in registered:
            row=rows[i]
            for number in {(row.get("id") or "").strip(),*aliases}:
                if number and (row["kind"]!="refund" or number!=row["reference"].strip()):
                    owners[number].add(i)
        confirmed_manual=set()
        for i,parts in sorted(manual,key=lambda item: bool(rows[item[0]].get("candidateOnly"))):
            row=rows[i]
            number=(row.get("id") or "").strip()
            if row["kind"]=="refund" and number==row["reference"].strip():
                number=""
            amount=Decimal(row["amount"])
            proof=None
            if parts:
                if all(len(owners.get(part,()))==1 for part in parts):
                    matched={next(iter(owners[part])) for part in parts}
                    if len(matched)==len(parts) and sum(Decimal(rows[j]["amount"]) for j in matched)==amount:
                        proof=tuple(sorted(matched))
            elif number:
                matched={j for j in owners.get(number,()) if Decimal(rows[j]["amount"])==amount}
                if len(matched)==1:
                    proof=tuple(matched)
            if proof is not None:
                if not row.get("candidateOnly") or proof not in confirmed_manual:
                    excluded.add(i)
                if not row.get("candidateOnly"):
                    confirmed_manual.add(proof)
            elif (parts or not number or number in owners) and not row.get("candidateOnly"):
                # 금액 조합만으로 같은 거래인지 별건인지 결정할 수 없다. 원자료와 기존 판정을 보존한다.
                possible+=1
    return [row for i,row in enumerate(rows) if i not in excluded],len(excluded),possible


def read_inputs(roots, now=None):
    files = dict.fromkeys(("statement", "receipt", "manual", "unsupported", "duplicate", "failed"), 0)
    coverage = {"files": files, "rows": dict.fromkeys(ROW_COUNTS, 0), "sheetIssues": 0,
                "directoryIssues": 0, "pendingFiles": 0, "manualStatementFiles": 0,
                "unsupportedReceiptTables": 0, "suspectAttachments": 0,
                "attachmentIssues": dict.fromkeys(("incomplete", "locked", "interrupted", "offline", "changed"), 0)}
    output = {"statements": [], "receipts": [], "coverage": coverage}
    seen_files, seen_folders = set(), set()
    for root in dict.fromkeys(roots):
        try:
            usable = root.is_dir() and not any(is_link(p) for p in (root, *root.parents))
        except OSError:
            usable = False
        if usable:
            read_folder(root, output, seen_files, seen_folders, now)
        else:
            coverage["directoryIssues"] += 1
    output["receipts"],coverage["linkedManualReceipts"],coverage["unverifiedReceiptOverlap"]=reconcile_receipts(output["receipts"])
    return output


if __name__ == "__main__":
    clock = None if sys.argv[1] == "-" else float(sys.argv[1])
    sys.stdout.write(json.dumps(read_inputs([Path(arg) for arg in sys.argv[2:]], clock)))

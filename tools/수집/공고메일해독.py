"""표준 라이브러리로 로컬 EML의 제목과 표시할 본문 하나만 디코딩한다."""
import codecs
from email import policy
from email.message import Message
from email.parser import BytesParser
import json
import re
import sys


MAX_MAIL = 2 * 1024 * 1024
MAX_BODY = 128 * 1024
CHARSETS = {"ascii", "utf-8", "euc_kr", "cp949", "iso2022_kr", "iso8859-1", "cp1252"}


class Unreadable(ValueError):
    pass


def header(part: Message, name: str) -> str:
    values = part.get_all(name, [])
    if len(values) > 1 or any(value.defects for value in values):
        raise Unreadable()
    return str(values[0]) if values else ""


def body_part(part: Message, depth=0):
    # 첨부한 메일이나 MIME 대안에서 다른 사람의 본문을 끌어오지 않는다.
    if depth > 16 or part.defects:
        raise Unreadable()
    header(part, "Content-Disposition")
    header(part, "Content-Type")
    if part.get_content_disposition() not in (None, "inline") or part.get_filename() is not None:
        return None
    kind = part.get_content_type()
    if kind in ("text/plain", "text/html"):
        return part
    if kind not in ("multipart/mixed", "multipart/alternative", "multipart/related"):
        return None
    if not part.is_multipart():
        raise Unreadable()
    children = list(part.iter_parts())
    if not children or len(children) > 64:
        raise Unreadable()
    if kind == "multipart/related":
        start = part.get_param("start")
        roots = [child for child in children if child.get("Content-ID") == start] if start else children[:1]
        if len(roots) != 1:
            raise Unreadable()
        return body_part(roots[0], depth + 1)
    if kind == "multipart/mixed":
        # mixed의 첫 본문만 읽는다. 뒤에 붙은 텍스트 파일은 disposition이 빠질 수도 있다.
        return body_part(children[0], depth + 1)
    options = [body_part(child, depth + 1) for child in children]
    for preferred in ("text/plain", "text/html"):
        candidates = [child for child in options if child is not None and child.get_content_type() == preferred]
        if len(candidates) > 1:
            raise Unreadable()
        if candidates:
            return candidates[0]
    return None


def decode(raw: bytes) -> dict:
    if not raw or len(raw) > MAX_MAIL:
        raise Unreadable()
    message = BytesParser(policy=policy.default).parsebytes(raw)
    subject = header(message, "Subject").strip()
    if not subject or len(subject) > 2000 or re.search(r"=\?|\ufffd|[\x00-\x1f\x7f]", subject):
        raise Unreadable()
    # 간단한 전달구조로 바뀌더라도 암호화 본문, 첨부 메시지, 보고서는 읽지 않는다.
    part = body_part(message)
    if part is None:
        raise Unreadable()
    transfer = header(part, "Content-Transfer-Encoding").strip().lower()
    if transfer not in ("", "7bit", "8bit", "quoted-printable", "base64"):
        raise Unreadable()
    if transfer == "quoted-printable" and re.search(r"=(?![0-9a-fA-F]{2}|\r?\n)", part.get_payload()):
        raise Unreadable()
    data = part.get_payload(decode=True)
    if not data or part.defects or len(data) > MAX_BODY:
        raise Unreadable()
    charset = codecs.lookup(part.get_content_charset() or "utf-8").name
    if charset not in CHARSETS:
        raise Unreadable()
    text = data.decode(charset, errors="strict")
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]", text):
        raise Unreadable()
    return {"subject": subject, "kind": part.get_content_type(), "text": text}


if __name__ == "__main__":
    try:
        result = decode(sys.stdin.buffer.read(MAX_MAIL + 1))
    except (ValueError, TypeError, LookupError, RecursionError, IndexError):
        sys.exit(2)
    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))

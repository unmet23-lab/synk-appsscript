"""표준 라이브러리로 로컬 EML의 제목과 표시할 본문 하나만 디코딩한다."""
import codecs
from email import policy
from email.errors import MessageError
from email.message import Message
from email.parser import BytesParser
from io import BytesIO
import json
import os
import re
import struct
import sys
import unicodedata


MAX_MAIL = 2 * 1024 * 1024
MAX_BODY = 128 * 1024
MAX_BATCH_MAILS = 32
MAX_BATCH_BYTES = 4 * 1024 * 1024
MAX_REQUEST_FRAME = 4 + 4 * MAX_BATCH_MAILS + MAX_BATCH_BYTES
MAX_RESPONSE_FRAME = MAX_BATCH_MAILS * (1024 * 1024 + 7)
CHARSETS = {"ascii", "utf-8", "euc_kr", "cp949", "iso2022_kr", "iso8859-1", "cp1252"}
DATA_ERRORS = (ValueError, TypeError, LookupError, RecursionError, IndexError, MessageError)


class Unreadable(ValueError):
    pass


def header(part: Message, name: str) -> str:
    values = part.get_all(name, [])
    if len(values) > 1 or any(value.defects for value in values):
        raise Unreadable()
    return str(values[0]) if values else ""


PLAIN_NOTICES = {"H": "HTML 메일입니다", "T": "This is an HTML message"}


def has_body_text(text: str, kind: str) -> bool:
    chars = (c for c in text if unicodedata.category(c) != "Cf" and c not in "\u115f\u1160\u3164")
    first = next((c for c in chars if not c.isspace()), None)
    if first is None:
        return False
    notice = PLAIN_NOTICES.get(first) if kind == "text/plain" else None
    if notice is None or any(next(chars, None) != expected for expected in notice[1:]):
        return True
    # 안내문 바로 뒤에 마침표, 그다음 공백만 있으면 빈 대안이다. 공백 뒤의 마침표는 본문이다.
    for c in chars:
        if c != ".":
            return not c.isspace() or any(not rest.isspace() for rest in chars)
    return False


def body_part(part: Message, preferred: str, depth=0):
    # 첨부한 메일이나 MIME 대안에서 다른 사람의 본문을 끌어오지 않는다.
    if depth > 16 or part.defects:
        raise Unreadable()
    header(part, "Content-Disposition")
    header(part, "Content-Type")
    if part.get_content_disposition() not in (None, "inline") or part.get_filename() is not None:
        return None
    kind = part.get_content_type()
    if kind in ("text/plain", "text/html"):
        transfer = header(part, "Content-Transfer-Encoding").strip().lower()
        if kind != preferred:
            return None
        # 일부 발송기는 alternative의 일반 텍스트 자리를 비워 둔다.
        # 빈 부분만 건너뛰고 손상된 전송 인코딩은 HTML로 우회하지 않는다.
        text = decode_text(part, transfer)
        return (kind, text) if has_body_text(text, kind) else None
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
        return body_part(roots[0], preferred, depth + 1)
    if kind == "multipart/mixed":
        # mixed의 첫 본문만 읽는다. 뒤에 붙은 텍스트 파일은 disposition이 빠질 수도 있다.
        return body_part(children[0], preferred, depth + 1)
    candidates = [value for child in children if (value := body_part(child, preferred, depth + 1)) is not None]
    if len(candidates) > 1:
        raise Unreadable()
    return candidates[0] if candidates else None


def decode_text(part: Message, transfer: str) -> str:
    if transfer not in ("", "7bit", "8bit", "quoted-printable", "base64"):
        raise Unreadable()
    if transfer == "quoted-printable" and re.search(r"=(?![0-9a-fA-F]{2}|\r?\n)", part.get_payload()):
        raise Unreadable()
    data = part.get_payload(decode=True)
    if not isinstance(data, bytes) or part.defects or len(data) > MAX_BODY:
        raise Unreadable()
    charset = codecs.lookup(part.get_content_charset() or "utf-8").name
    if charset not in CHARSETS:
        raise Unreadable()
    # 국내 발송기가 EUC-KR로 표기하는 확장 완성형 글자까지 cp949로 엄격하게 읽는다.
    try:
        text = data.decode(charset, errors="strict")
    except UnicodeDecodeError:
        if charset != "euc_kr":
            raise
        text = data.decode("cp949", errors="strict")
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]", text):
        raise Unreadable()
    return text


def decode(raw: bytes) -> dict:
    if not raw or len(raw) > MAX_MAIL:
        raise Unreadable()
    message = BytesParser(policy=policy.default).parsebytes(raw)
    subject = re.sub(r"[ \t]+", " ", header(message, "Subject")).strip()
    if not subject or len(subject) > 2000 or re.search(r"=\?|\ufffd|[\x00-\x1f\x7f]", subject):
        raise Unreadable()
    selected = body_part(message, "text/plain") or body_part(message, "text/html")
    if selected is None:
        raise Unreadable()
    kind, text = selected
    return {"subject": subject, "kind": kind, "text": text}


def decode_batch(source, destination):
    # 입력은 통 수와 (길이, EML 바이트)의 반복이다. 손상된 EML도 결과 한 자리를 차지한다.
    def read_size():
        encoded = source.read(4)
        if len(encoded) != 4:
            raise ValueError()
        return struct.unpack(">I", encoded)[0]

    count = read_size()
    if not 1 <= count <= MAX_BATCH_MAILS:
        raise ValueError()
    total = 0
    for index in range(count):
        size = read_size()
        total += size
        if not 1 <= size <= MAX_MAIL or total > MAX_BATCH_BYTES:
            raise ValueError()
        raw = source.read(size)
        if len(raw) != size:
            raise ValueError()
        try:
            parsed = decode(raw)
        except DATA_ERRORS:
            parsed = None
        # JSON 문자열 속 줄바꿈은 이스케이프되므로 응답 한 줄에 한 통이 대응한다.
        destination.write(json.dumps([index, parsed], ensure_ascii=False).encode("utf-8") + b"\n")
    if source.read(1):
        raise ValueError()


def respond_to_batch(source, destination, request_id, size):
    if not 0 < size <= MAX_REQUEST_FRAME:
        raise ValueError()
    request = source.read(size)
    if len(request) != size:
        raise ValueError()
    response = BytesIO()
    decode_batch(BytesIO(request), response)
    if response.tell() > MAX_RESPONSE_FRAME:
        raise ValueError()
    destination.write(struct.pack(">II", request_id, response.tell()))
    destination.write(response.getbuffer())
    destination.flush()


def decode_stream(source, destination):
    destination.write(b"R")
    destination.flush()
    while True:
        header = source.read(8)
        if not header:
            return
        if len(header) != 8:
            raise ValueError()
        # 한 요청을 함수 안에서 끝내 다음 프레임 대기 중에는 메일 원문과 결과를 보관하지 않는다.
        request_id, size = struct.unpack(">II", header)
        respond_to_batch(source, destination, request_id, size)


if __name__ == "__main__":
    if sys.argv[1:] == ["--stream"]:
        try:
            decode_stream(sys.stdin.buffer, sys.stdout.buffer)
        except Exception:
            # 끊어진 파이프를 종료 중에 다시 flush하면 다른 종료 코드와 stderr가 생긴다.
            os._exit(70)
        sys.exit(0)
    if sys.argv[1:] == ["--batch"]:
        try:
            decode_batch(sys.stdin.buffer, sys.stdout.buffer)
        except Exception:
            sys.exit(70)  # 프레임 손상·실행기 실패. 부분 결과는 호출자가 쓰지 않는다.
        sys.exit(0)
    try:
        result = decode(sys.stdin.buffer.read(MAX_MAIL + 1))
    except DATA_ERRORS:
        sys.exit(65)  # EX_DATAERR. 실행기 자체의 종료 코드와 구분한다.
    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))

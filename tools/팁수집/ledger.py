"""SYNK 팁 장부(구글 시트 「팁」 탭)에 받은 팁을 쌓고, Claude 적용안을 기록·조회한다.

사용:
  python ledger.py find <게시물ID 또는 링크>     이미 받은 팁인지 확인
  python ledger.py recent [개수]                  최근 받은 팁(기본 30, 최대 50)
  python ledger.py add <JSON 파일 경로>           받은 팁 한 줄 추가
  python ledger.py pending                        Claude 적용안을 기다리는 줄(행 번호 포함)
  python ledger.py review <JSON 파일 경로>        Claude 칸 기록
  python ledger.py cards [대상]                   대상(예: "WORLD 앱")의 적용안 카드. 비우면 전부

add용 JSON 키: 링크, 게시물ID, 작성자, 종류, 요약, 담긴 것, 유호님 메모
  종류는 "디자인 참고" / "AI 작업 팁" / "도구·서비스" / "기타" 중 하나(다르면 장부가 가까운 값으로 맞춘다).
  적용할지 판정하는 칸은 없다.
review용 JSON 키: row, 게시물ID, 종류, 어디에, 가져올 것, 적용안, 언제, 카드
  언제는 "지금" / "그 작업 때" / "안 맞음" 중 하나.
접속 주소와 비밀값은 %LOCALAPPDATA%/synk/tip-ledger.json(없으면 %LOCALAPPDATA%/hermes/synk-tip-ledger.json)에서 읽으며 출력하지 않는다.
"""

import json
import os
import pathlib
import sys
import urllib.error
import urllib.request


def find_config():
    env_cfg = os.environ.get("SYNK_TIP_LEDGER_CONFIG")
    if env_cfg:
        return pathlib.Path(env_cfg)
    local = pathlib.Path(os.environ.get("LOCALAPPDATA", pathlib.Path.home()))
    primary = local / "synk" / "tip-ledger.json"
    if primary.exists():
        return primary
    return local / "hermes" / "synk-tip-ledger.json"


CONFIG = find_config()


def call(payload):
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    body = json.dumps({**payload, "token": cfg["token"]}, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(cfg["url"], data=body, method="POST",
                                 headers={"Content-Type": "application/json"})
    # 앱스스크립트는 POST에 302로 답하고, 결과는 따라간 GET 주소에서 받는다(urllib가 자동 처리).
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            text = res.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return {"ok": False, "error": f"장부 HTTP {e.code}(403이면 스크립트 권한 승인 전)"}
    except (urllib.error.URLError, TimeoutError) as e:
        return {"ok": False, "error": f"장부 연결 실패: {e}"}
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return {"ok": False, "error": "장부가 JSON 대신 다른 응답을 줌(권한 승인 전이거나 배포 문제)"}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 2 or sys.argv[1] not in ("find", "recent", "add", "pending", "review", "cards"):
        print(__doc__)
        sys.exit(2)
    cmd = sys.argv[1]
    arg = sys.argv[2] if len(sys.argv) > 2 else ""
    if cmd == "find":
        result = call({"action": "find", "q": arg})
    elif cmd == "recent":
        result = call({"action": "recent", "n": int(arg) if arg else 30})
    elif cmd == "pending":
        result = call({"action": "pending"})
    elif cmd == "cards":
        result = call({"action": "cards", "q": arg})
    else:
        if not arg:
            print(f"{cmd}에는 JSON 파일 경로가 필요하다")
            sys.exit(2)
        body = json.loads(pathlib.Path(arg).read_text(encoding="utf-8"))
        result = call({"action": "add", "entry": body} if cmd == "add" else {"action": "review", "review": body})
    print(json.dumps(result, ensure_ascii=False))
    sys.exit(0 if result.get("ok") else 1)


if __name__ == "__main__":
    main()

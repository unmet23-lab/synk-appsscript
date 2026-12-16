"""Solio companion for the owner's PC. No installation or uploads on import."""
import argparse
from contextlib import ExitStack
from datetime import datetime
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

from solio_work import HIDDEN, safe_path
from solio_store import scratch_space, Store, RESTIC, atomic, canonical, dpapi, portable_key, setup, key_id

HOME = Path.home()
STATE = Path(os.environ.get("LOCALAPPDATA", HOME)) / "SYNK/SolioWork"
KEYS = HOME / ".synk-backup-key"
BASEBOX = HOME / "Documents/SYNK_원본창고"


def checked_id(kid):
    if not re.fullmatch(r"[0-9a-f]{16}", kid):
        raise ValueError("BAD_KEY_ID")
    return kid


def vault_state(kid):
    # Keep the original repository in place. Never adopt it for a different key.
    checked_id(kid)
    original = STATE / "writer/key-id"
    if original.is_file() and safe_path(original).read_text("ascii") == kid:
        return STATE
    return STATE / "vaults" / kid


def box_path(kid=None):
    return BASEBOX / ("SolioWork-" + checked_id(kid or key_id(KEYS)))


def recovery_id(requested):
    if requested:
        return checked_id(requested)
    if (KEYS / "공개키.pem").is_file():
        return key_id(KEYS)
    choices = {p.stem.split("-")[-1] for p in KEYS.glob("비밀키_잠금-*.json")
               if re.fullmatch(r"비밀키_잠금-[0-9a-f]{16}", p.stem)}
    if len(choices) == 1:
        return choices.pop()
    boxes = [p.name[-16:] for p in BASEBOX.glob("SolioWork-*")
             if re.fullmatch("SolioWork-[0-9a-f]{16}", p.name) and p.is_dir()]
    if not choices and len(boxes) == 1:
        return boxes[0]
    print("창고 열쇠 번호를 --key-id로 지정하거나 받은 백업 폴더를 선택해 주세요.")
    raise RuntimeError("CHOOSE_KEY")


ROOT = Path(__file__).resolve().parent
DAY = 86400
PERIOD = 12 * 3600
BACKUP_LIMIT = PERIOD + 20 * 60
SYNC_LIMIT = PERIOD + 30 * 60


def load(file):
    if not file.exists():
        return {}
    return json.loads(safe_path(file).read_bytes())


def local(writer=False, kid=None):
    kid = kid or key_id(KEYS)
    state = vault_state(kid)
    root = state / "writer" if writer else box_path(kid)
    if not (state / "device.dpapi").is_file() or not (root / "key-id").is_file():
        raise RuntimeError("KEY_CHANGED")
    if safe_path(root / "key-id").read_text("ascii") != kid:
        raise RuntimeError("KEY_CHANGED")
    return Store(root, dpapi(safe_path(state / "device.dpapi").read_bytes(), True))


def protected():
    try:
        conf = load(Path(os.environ["APPDATA"]) / "SynkWorkBackup/cloud-vault/settings.json")
        stamp = conf["lastBackup"]["at"].replace("Z", "+00:00")
        age = time.time() - datetime.fromisoformat(stamp).timestamp()
        return bool(conf.get("automatic") and str(BASEBOX) in conf.get("sources", [])
                    and not conf.get("lastError") and not conf.get("pausedUntil")
                    and not conf.get("massHold") and not conf.get("probeHold") and 0 <= age < 10800)
    except (OSError, AttributeError, ValueError, TypeError, KeyError, OverflowError):
        return False


def notify(name):
    try:
        return send_alert(name)
    except (OSError, ValueError, AttributeError, subprocess.SubprocessError):
        return False


def send_alert(name):
    event = STATE / (name + "-alert.json")
    if event.exists() and time.time() - event.stat().st_mtime < 3600 and load(event).get("accepted"):
        return True
    title = {"backup": "최근 작업 저장", "sync": "클라우드 복사", "check": "복구 시험"}[name]
    event_id = os.urandom(32).hex()
    atomic(event, canonical({"id": event_id, "title": "솔리오 작업 백업",
                             "body": title + " 상태를 확인해 주세요. 마지막으로 확인된 백업은 그대로 있습니다."}))
    try:
        # Only this child process runs the local notification script, with no persistent changes.
        root = os.environ.get("SystemRoot")
        if not root or not Path(root).is_absolute():
            raise OSError("NO_SYSTEM_ROOT")
        shell = Path(root) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        result = subprocess.run([shell, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned", "-File",
                                 ROOT.parent / "backup-notify.ps1", "-EventPath", event],
                                capture_output=True, timeout=30, creationflags=HIDDEN)
        receipt = json.loads(result.stdout) if result.returncode == 0 else {}
        accepted = (receipt.get("accepted") is True and receipt.get("eventId") == event_id
                    and receipt.get("code") == "OS_HISTORY_CONFIRMED")
    except (ValueError, OSError, subprocess.SubprocessError):
        accepted = False
    atomic(event, canonical({"accepted": accepted, "time": time.time()}))
    return accepted


def run(name):
    from 암호묶음 import BundleLock, BundleBusy, state_root, OTHER_PC_MARKER
    safe_path(STATE)
    report = STATE / (name + ".json")
    try:
        with BundleLock(STATE / (name + ".lock")):
            old = load(report)
            try:
                if (state_root(HOME) / OTHER_PC_MARKER).exists():
                    raise RuntimeError("ANOTHER_PC_AHEAD")
                kid = key_id(KEYS)
                store = local(name == "backup", kid)
                if name == "backup":
                    from solio_cloud import stage_copy
                    try:
                        data = store.capture(HOME, STATE)
                    except (OSError, RuntimeError, sqlite3.Error, subprocess.TimeoutExpired):
                        time.sleep(3)
                        data = store.capture(HOME, STATE)
                    stage_copy(store, box_path(kid))
                elif name == "check":
                    rows = store.rounds()
                    if not rows:
                        raise RuntimeError("NO_ROUNDS")
                    with scratch_space(STATE, "drill") as tmp:
                        store.restore(rows[0], tmp)
                    data = dict(time=rows[0]["time"], files=rows[0]["files"])
                else:
                    from solio_cloud import connect, publish
                    cache = vault_state(kid) / "cache.json"
                    drive, parent = connect(HOME, kid, writing=True)
                    data, current = publish(store, drive, parent, load(cache))
                    atomic(cache, canonical(current))
                data.update(completed=time.time(), ok=True, key=kid)
                if name == "sync":
                    data["solioActive"] = bool(protected())
                    data["delayed"] = time.time() - data["time"] / 1e9 >= SYNC_LIMIT
                    if not data["solioActive"] or data["delayed"]:
                        data["notified"] = notify(name)
                atomic(report, canonical(data))
                print(json.dumps(data))
                return 0
            except Exception as exc:
                detail = getattr(exc, "private", None)
                if getattr(exc, "filename", None):
                    detail = str(exc.filename).encode("utf-8")
                if detail:
                    atomic(STATE / (name + "-private.log"), detail)
                label = str(exc)
                code = label if re.fullmatch("[A-Z_0-9]{2,60}", label) else type(exc).__name__
                old.update(ok=False, failed=time.time(), error=code)
                old["notified"] = notify(name)
                atomic(report, canonical(old))
                print(name, code)
                return 1
    except BundleBusy:
        return 2


def scheduled(anchor):
    # The timer, missed runs and logons share the same 12-hour slots.
    now = time.time()
    start = anchor + ((int(now) - anchor) // PERIOD) * PERIOD
    backup = load(STATE / "backup.json")
    if not (backup.get("ok") and start <= backup.get("time", 0) / 1e9 <= now):
        result = run("backup")
        if result:
            return result
        return run("sync")
    # A retry after a network failure must not capture the same slot again.
    sync = load(STATE / "sync.json")
    if sync.get("ok") and sync.get("key") == backup.get("key") and sync.get("time") == backup["time"]:
        return 0
    return run("sync")


def date(ns):
    return datetime.fromtimestamp(ns / 1e9).strftime("%Y-%m-%d %H:%M:%S") if ns else "없음"


def summary():
    bad = False
    for key, label, limit in (("backup", "PC에 저장한 작업", BACKUP_LIMIT), ("sync", "Drive에서 확인한 작업", SYNC_LIMIT),
                              ("check", "전체 복구 시험", 8 * DAY)):
        data = load(STATE / (key + ".json"))
        at = data.get("time", 0)
        t = data.get("completed", 0) if key == "check" else at / 1e9
        good = data.get("ok") and time.time() - t < limit
        print(label, date(at), data.get("files", 0), "개", "확인" if good else "점검 필요", data.get("error", ""))
        if key == "backup" and data.get("filtered"):
            print("이름 또는 위치에 따라 제외된 파일", data.get("excludedFiles", "미집계"),
                  "개. 연결 경로와 하위 폴더까지 합친 제외 경로", data["filtered"],
                  "건. 복원된 solio-work.json의 omitted 목록에서 확인하세요.")
        if data.get("notified") is False:
            print("Windows 알림 전달도 확인되지 않았습니다.")
        bad |= not good
    active = protected()
    print("솔리오 시간별 백업", "작동 중" if active else "점검 필요")
    print("시간별 사본의 개별 파일은 새 PC에서 복구 시험을 마쳐야 확인됩니다.")
    return int(bad or not active)


def recover(args):
    print("이전 파일을 덮어쓰지 않고 별도 폴더에 복원합니다.")
    parent = safe_path((args.target or HOME / "Documents").resolve(strict=True))
    with ExitStack() as stack:
        return restore_work(args, parent, stack)


def restore_work(args, parent, stack):
    if not RESTIC.is_file():
        print("먼저 솔리오 업무 백업을 설치해 주세요.")
        return 1
    store = None
    if args.source:
        box = safe_path(args.source.absolute())
    else:
        kid = recovery_id(args.key_id)
        box = box_path(kid)
        if not args.cloud and box.is_dir():
            try:
                store = local(kid=kid)
            except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
                pass
    if store is None:
        if not shutil.which("node") or not KEYS.is_dir() or not any(KEYS.glob("비밀키_잠금*.json")):
            print("복원 시작.cmd로 Node.js와 해당 창고의 잠금 비밀키를 먼저 준비해 주세요.")
            return 1
        if not args.source and (args.cloud or not box.is_dir()):
            from solio_cloud import connect, fetch
            print("Google Drive에서 솔리오 백업을 내려받고 있습니다.")
            temp = Path(stack.enter_context(tempfile.TemporaryDirectory(dir=parent, prefix="Solio-download-")))
            if safe_path(temp).resolve(strict=True).parent != parent.resolve(strict=True):
                raise ValueError("UNSAFE_TARGET")
            box = temp / "SolioWork-v1"
            fetch(*connect(HOME, kid), box)
            if safe_path(box / "key-id").read_text("ascii") != kid:
                raise ValueError("BAD_KEY_ID")
        store = Store(box, portable_key(box))
    rows = store.rounds(tolerate_damage=True)
    if args.list:
        for i, row in enumerate(rows):
            print(i, date(row["time"]), row["files"], "개", row["snapshot"])
        return 0
    if args.snapshot:
        rows = [r for r in rows if r["snapshot"] == args.snapshot]
    if not rows:
        raise RuntimeError("NO_ROUNDS")
    row = rows[0]
    print(date(row["time"]), "작업을 복구합니다.")
    out = store.restore(row, parent)
    print("복구 완료", row["files"], "개", out)
    print("계정에 다시 로그인하세요. 원래 파일을 교체하거나 삭제 목록을 실행하지 않았습니다.")
    if os.name == "nt":
        os.startfile(out)
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["init", "backup", "sync", "check", "status", "recover", "scheduled"])
    parser.add_argument("--anchor", type=int)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--target", type=Path)
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--cloud", action="store_true")
    parser.add_argument("--snapshot")
    parser.add_argument("--key-id")
    args = parser.parse_args()
    if args.action == "scheduled":
        if args.anchor is None:
            parser.error("scheduled requires --anchor")
        return scheduled(args.anchor)
    if args.action == "status":
        return summary()
    if args.action == "recover":
        return recover(args)
    if args.action == "init":
        if not protected():
            raise RuntimeError("SOLIO_OFF")
        STATE.mkdir(parents=True, exist_ok=True)
        kid = key_id(KEYS)
        state = vault_state(kid)
        if box_path(kid).exists():
            raise FileExistsError("RESTORE_FIRST")
        safe_path(STATE)
        state.mkdir(parents=True, exist_ok=True)
        setup(state / "writer", safe_path(state), KEYS)
        return 0
    return run(args.action)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("완료하지 못했습니다. 원본은 변경하지 않았습니다.", type(exc).__name__)
        sys.exit(1)

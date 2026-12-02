"""일꾼 저장소에서 이번 확인 전에 이미 두 시간 지난 Git 임시 팩만 회수한다."""

import ctypes
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import tempfile
import time

if sys.platform == "linux":
    import fcntl
    renameat2 = getattr(ctypes.CDLL(None, use_errno=True), "renameat2", None)

STAGING = ".synk-worker-pack-"
OWNER = ".synk-worker-pack-v1"


def restore(moved, original):
    # Linux renameat2(AT_FDCWD, ..., RENAME_NOREPLACE). 디렉터리나 링크로 교체됐어도
    # 그대로 되돌리며, 원래 이름에 먼저 생긴 파일은 덮어쓰지 않는다.
    if renameat2(-100, os.fsencode(moved), -100, os.fsencode(original), 1) == 0:
        return True
    err = ctypes.get_errno()
    print(f"[일꾼] 임시 팩 복구 대기. {str(original)!r} ({os.strerror(err)}), 보관 위치 {str(moved)!r}", file=sys.stderr)
    return False


def tidy(stage):
    if any(entry.name != OWNER for entry in stage.iterdir()):
        return
    (stage / OWNER).unlink(missing_ok=True)
    stage.rmdir()


def recover(stage, pack):
    info = stage.lstat()
    if not stat.S_ISDIR(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o700 or info.st_uid != os.geteuid():
        return set()
    entries = list(stage.iterdir())
    marker = stage / OWNER
    if marker not in entries:
        return set()
    info = marker.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_size or info.st_nlink != 1 or info.st_uid != os.geteuid():
        return set()
    blocked = set()
    for moved in entries:
        if moved.name.startswith("tmp_pack_") and not restore(moved, pack / moved.name):
            blocked.add(moved.name)
    tidy(stage)
    return blocked


def remove_checked(path, item, seen, gate_ok):
    stage = Path(tempfile.mkdtemp(prefix=STAGING, dir=path.parent))
    moved = stage / path.name
    try:
        (stage / OWNER).touch(exist_ok=False)
        path.rename(moved)
        try:
            # rename 자체가 ctime을 바꾼다. 열린 원래 inode, 크기, mtime은 그대로여야 한다.
            if (fingerprint(moved.lstat())[:-1] == seen[:-1] and gate_ok()
                    and fcntl.fcntl(item, fcntl.F_GETLEASE) == fcntl.F_WRLCK):
                moved.unlink()
        finally:
            if os.path.lexists(moved):
                restore(moved, path)
    finally:
        tidy(stage)


def fingerprint(info):
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def clean(git_dir, idle):
    if sys.platform != "linux" or renameat2 is None:
        return False
    git_dir = Path(git_dir)
    pack = git_dir / "objects" / "pack"
    cutoff = time.time_ns() - 7200 * 1_000_000_000
    candidates = {}
    pending = []
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    previous = signal.signal(signal.SIGIO, signal.SIG_IGN)
    try:
        if pack.resolve(strict=True) != pack.absolute():
            return False
        with os.scandir(pack) as entries:
            for entry in entries:
                if entry.name.startswith("tmp_pack_"):
                    info = entry.stat(follow_symlinks=False)
                    if stat.S_ISREG(info.st_mode) and info.st_mtime_ns < cutoff:
                        candidates[entry.name] = fingerprint(info)
                elif entry.name.startswith(STAGING) and entry.is_dir(follow_symlinks=False):
                    pending.append(Path(entry.path))
        if not candidates and not pending:
            return True

        # 일반 git fetch도 저장소를 열면서 이 config를 읽는다. 새 접근이 오면 양보한다.
        # 다른 설정으로 객체 폴더를 직접 쓰는 도구를 위해 후보 파일 자체에도 같은 보호를 건다.
        config = git_dir / "config"
        with os.fdopen(os.open(config, flags), "rb") as gate:
            fcntl.fcntl(gate, fcntl.F_SETLEASE, fcntl.F_WRLCK)
            def gate_ok():
                return (os.path.samestat(os.fstat(gate.fileno()), config.lstat())
                        and fcntl.fcntl(gate, fcntl.F_GETLEASE) == fcntl.F_WRLCK)

            if not idle():
                return False
            for stage in pending:
                if not gate_ok():
                    return False
                for name in recover(stage, pack):
                    candidates.pop(name, None)  # 이름이 충돌하면 현재 위치와 보관 위치의 내용을 둘 다 남긴다.
            for name, seen in candidates.items():
                if not gate_ok():
                    return False
                path = pack / name
                try:
                    with os.fdopen(os.open(path, flags), "rb") as item:
                        if fingerprint(os.fstat(item.fileno())) != seen:
                            continue
                        fcntl.fcntl(item, fcntl.F_SETLEASE, fcntl.F_WRLCK)
                        if not gate_ok():
                            return False
                        if (fingerprint(path.lstat()) == seen
                                and fcntl.fcntl(item, fcntl.F_GETLEASE) == fcntl.F_WRLCK):
                            remove_checked(path, item, seen, gate_ok)
                except (FileNotFoundError, BlockingIOError, PermissionError):
                    continue
        return True
    except (OSError, subprocess.TimeoutExpired):
        return False
    finally:
        signal.signal(signal.SIGIO, previous)


if __name__ == "__main__":
    # 부모 셸과 같은 유휴 판정을 임대를 얻은 뒤 다시 실행한다. 파일을 닫으면 임대도 풀린다.
    def idle():
        return subprocess.run(["sh", "-c", sys.argv[2]], timeout=3).returncode == 0

    sys.exit(0 if clean(sys.argv[1], idle) else 1)

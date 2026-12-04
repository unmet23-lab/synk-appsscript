"""일꾼 저장소에서 이번 확인 전에 이미 두 시간 지난 Git 임시 팩만 회수한다."""

import ctypes
import errno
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
# 디스크가 가득 차 보관 폴더를 못 만들 때 쓰는 팩 폴더 안의 보관 이름 접두. mkdtemp 이름은 접두 뒤가
# 줄표 없는 임의 글자라 이 이름과 겹치지 않는다.
INPLACE = STAGING + "full-"
FULL = {errno.ENOSPC, getattr(errno, "EDQUOT", errno.ENOSPC)}


def restore(moved, original):
    # Linux renameat2(AT_FDCWD, ..., RENAME_NOREPLACE). 디렉터리나 링크로 교체됐어도
    # 그대로 되돌리며, 원래 이름에 먼저 생긴 파일은 덮어쓰지 않는다.
    if renameat2(-100, os.fsencode(moved), -100, os.fsencode(original), 1) == 0:
        return True
    err = ctypes.get_errno()
    print(f"[일꾼] 임시 팩 복구 대기. {str(original)!r} ({os.strerror(err)}), 보관 위치 {str(moved)!r}", file=sys.stderr)
    return False


def move_noreplace(src, dst):
    # 팩 폴더 안의 보관 이름으로 옮긴다. 그 이름에 남은 다른 파일은 덮지 않는다(RENAME_NOREPLACE).
    if renameat2(-100, os.fsencode(src), -100, os.fsencode(dst), 1) != 0:
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err), str(dst))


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


def recover_inplace(moved, pack):
    # 디스크가 가득 찬 때 팩 폴더 안에 옮겨 둔 것을 원래 이름으로 되돌린다. 되돌리지 못한 원래 이름을 돌려준다.
    try:
        if moved.lstat().st_uid != os.geteuid():
            return None
    except FileNotFoundError:
        return None
    name = moved.name[len(INPLACE):]
    return None if restore(moved, pack / name) else name


def private_stage(parent):
    # 비공개 보관 폴더를 만든다. 디스크가 가득 차 폴더나 표식 파일을 만들 수 없으면 None이다.
    try:
        stage = Path(tempfile.mkdtemp(prefix=STAGING, dir=parent))
    except OSError as error:
        if error.errno in FULL:
            return None
        raise
    try:
        (stage / OWNER).touch(exist_ok=False)
    except OSError as error:
        tidy(stage)
        if error.errno in FULL:
            return None
        raise
    return stage


def unlink_checked(path, moved, item, seen, gate_ok):
    try:
        # rename 자체가 ctime을 바꾼다. 열린 원래 inode, 크기, mtime은 그대로여야 한다.
        if (fingerprint(moved.lstat())[:-1] == seen[:-1] and gate_ok()
                and fcntl.fcntl(item, fcntl.F_GETLEASE) == fcntl.F_WRLCK):
            moved.unlink()
    finally:
        if os.path.lexists(moved):
            restore(moved, path)


def remove_checked(path, item, seen, gate_ok):
    stage = private_stage(path.parent)
    if stage is None:
        # 12-02처럼 디스크가 가득 차면 새 폴더를 만들 블록이 없다. 같은 폴더 안의 이름 바꾸기는 보통 새 블록이 들지 않는다.
        # 보관 이름에서도 옮긴 inode와 두 임대를 똑같이 확인하고, 맞지 않으면 원래 이름으로 되돌린다.
        moved = path.with_name(INPLACE + path.name)
        try:
            move_noreplace(path, moved)
        except FileExistsError:
            return
        except OSError as error:
            if error.errno not in FULL:
                raise
            # 새 이름 하나를 적을 디렉터리 블록마저 없으면(-b GA3) 옮기지 않고, 이름 · inode · 크기 · 시각이 처음 본 그대로이고
            # 두 임대가 살아 있을 때만 원래 이름을 바로 지운다. git은 tmp_pack_ 이름으로 다른 파일을 옮겨 오지 않는다.
            if (fingerprint(path.lstat()) == seen and gate_ok()
                    and fcntl.fcntl(item, fcntl.F_GETLEASE) == fcntl.F_WRLCK):
                path.unlink()
            return
        unlink_checked(path, moved, item, seen, gate_ok)
        return
    moved = stage / path.name
    try:
        path.rename(moved)
        unlink_checked(path, moved, item, seen, gate_ok)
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
    pending_inplace = []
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
                elif entry.name.startswith(INPLACE + "tmp_pack_"):
                    pending_inplace.append(Path(entry.path))
                elif entry.name.startswith(STAGING) and entry.is_dir(follow_symlinks=False):
                    pending.append(Path(entry.path))
        if not candidates and not pending and not pending_inplace:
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
            for moved in pending_inplace:
                if not gate_ok():
                    return False
                candidates.pop(recover_inplace(moved, pack), None)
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

"""Linux에서 실제 Git과 파일 임대가 충돌하도록 타이밍을 맞춘다."""
import contextlib
import errno
import fcntl
import importlib.util
import io
import os
from pathlib import Path
import select
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch


def leased_config_fd(config):
    info = config.stat()
    # config를 다시 열면 시험 자체가 임대를 깨운다. 정리 함수가 열어 놓은 설명자로만 확인한다.
    with os.scandir("/proc/self/fd") as entries:
        for entry in entries:
            fd = int(entry.name)
            if os.path.samestat(info, os.fstat(fd)) and fcntl.fcntl(fd, fcntl.F_GETLEASE) == fcntl.F_WRLCK:
                return fd
    raise AssertionError("git fetch 전 config에 배타 파일 임대가 없다")


def no_space(*args, **kwargs):
    # 12-02처럼 디스크가 가득 차 새 폴더를 만들 블록이 없다.
    raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))


def exercise(root, clean, module):
    source, dest = root / "source", root / "dest"
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")

    def git(repo, *args):
        return subprocess.check_output(["git", "-C", repo, *args], env=env, timeout=5).strip()

    for repo in (source, dest):
        repo.mkdir()
        git(repo, "init", "-q", "-b", "main")
    git(dest, "config", "fetch.unpackLimit", "1")
    (source / "file").write_text("source commit")
    git(source, "add", "file")
    git(source, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "source")
    git_dir = dest / ".git"
    candidate = git_dir / "objects/pack/tmp_pack_old"
    old = time.time() - 3 * 3600

    def write_old(path, data):
        path.write_bytes(data)
        os.utime(path, (old, old))

    write_old(candidate, b"old")
    fetch = None

    def start_fetch():
        nonlocal fetch
        assert fetch is None, "중복 fetch"
        fd = leased_config_fd(git_dir / "config")
        fetch = subprocess.Popen(["git", "-C", dest, "fetch", "-q", source, "HEAD:refs/heads/fetched"], env=env)
        deadline = time.monotonic() + 5
        while fetch.poll() is None and time.monotonic() < deadline:
            if fcntl.fcntl(fd, fcntl.F_GETLEASE) in (fcntl.F_RDLCK, fcntl.F_UNLCK):
                return True  # 유휴로 판정한 뒤 fetch가 실제로 임대 해제를 요청했다.
            time.sleep(0.01)
        raise AssertionError("git fetch가 config 임대의 해제나 강등을 요청하지 않았다")

    try:
        clean(git_dir, start_fetch)
        assert fetch is not None and fetch.wait(timeout=5) == 0
    finally:
        if fetch is not None and fetch.poll() is None:
            fetch.kill()
            fetch.wait(timeout=5)
    assert candidate.read_bytes() == b"old"
    assert git(dest, "rev-parse", "refs/heads/fetched") == git(source, "rev-parse", "HEAD")
    git(dest, "fsck", "--full")
    assert list(candidate.parent.glob("pack-*.pack")), "실제 fetch가 최종 팩 파일을 만들었다"
    clean(git_dir, lambda: True)
    assert not candidate.exists(), "경합이 끝난 뒤 오래된 임시 팩을 회수한다"

    write_old(candidate, b"open")
    script = 'import sys; f = open(sys.argv[1], "rb"); print("ready", flush=True); sys.stdin.buffer.read(1)'
    with subprocess.Popen([sys.executable, "-c", script, candidate], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as reader:
        assert select.select([reader.stdout], [], [], 5)[0] and reader.stdout.readline() == b"ready\n"
        clean(git_dir, lambda: True)
        assert candidate.read_bytes() == b"open", "열려 있는 후보의 이름을 지우면 안 된다"
        reader.communicate(input=b"x", timeout=5)
        assert reader.returncode == 0

    def replace_candidate():
        replacement = candidate.with_name("replacement")
        write_old(replacement, b"next")
        replacement.replace(candidate)
        return True

    clean(git_dir, replace_candidate)
    assert candidate.read_bytes() == b"next", "같은 이름과 수정 시각을 가진 새 inode는 보존한다"

    # 최종 경로 확인을 이미 통과한 뒤 private 디렉터리로 옮기는 시스템 호출 바로 앞에서 교체한다.
    rename = os.rename
    for occupied in (False, True):
        write_old(candidate, b"checked")
        replacement = candidate.with_name("late-replacement")
        replacement.write_bytes(b"replacement")
        original = candidate.with_name("was-checked")
        called = []

        def swap(src, dst):
            assert Path(src) == candidate
            os.replace(src, original)
            os.replace(replacement, src)
            rename(src, dst)
            if occupied:
                Path(src).write_bytes(b"another writer")
            called.append(Path(dst))

        with patch.object(os, "rename", swap), contextlib.redirect_stderr(io.StringIO()) as errors:
            assert clean(git_dir, lambda: True)
        assert len(called) == 1 and original.read_bytes() == b"checked"
        moved = called[0]
        if occupied:
            assert candidate.read_bytes() == b"another writer" and moved.read_bytes() == b"replacement"
            assert str(moved) in errors.getvalue(), "복구하지 못하면 보관 위치를 알려야 한다"
            with contextlib.redirect_stderr(io.StringIO()):
                clean(git_dir, lambda: True)
            assert candidate.read_bytes() == b"another writer" and moved.read_bytes() == b"replacement"
            candidate.unlink()
            clean(git_dir, lambda: True)
        assert candidate.read_bytes() == b"replacement" and not moved.parent.exists()

    # 부모가 SIGKILL을 받은 것처럼 rename 직후 finally를 건너뛴다.
    write_old(candidate, b"interrupted")
    crash = subprocess.run([sys.executable, "-B", __file__, "--interrupt", git_dir], timeout=5)
    assert crash.returncode == 79 and not os.path.lexists(candidate)
    assert clean(git_dir, lambda: True)
    assert candidate.read_bytes() == b"interrupted", "다음 유휴 회차가 원래 이름으로 되돌려야 한다"
    assert clean(git_dir, lambda: True) and not candidate.exists(), "그다음에는 확인된 오래된 파일을 회수한다"
    assert not list(candidate.parent.glob(".synk-worker-pack-*")), "정상 회수 뒤 비공개 보관 위치까지 치운다"

    # 디스크가 가득 차 보관 폴더(mkdtemp)나 그 표식 파일을 만들지 못해도 같은 확인을 거쳐 회수한다(GA2).
    touch = Path.touch

    def marker_no_space(self, *args, **kwargs):
        if self.name == module.OWNER:
            no_space()
        return touch(self, *args, **kwargs)

    for owner, name, fake in ((tempfile, "mkdtemp", no_space), (Path, "touch", marker_no_space)):
        write_old(candidate, b"full")
        with patch.object(owner, name, fake):
            assert clean(git_dir, lambda: True), f"{name}이 ENOSPC여도 정리를 실패로 끝내면 안 된다"
        assert not candidate.exists(), f"{name}이 ENOSPC여도 확인된 오래된 후보를 회수한다"
        assert not list(candidate.parent.glob(".synk-worker-pack-*")), "가득 찬 디스크의 보관 이름도 남기지 않는다"

    # 같은 폴더 안의 이름 바꾸기마저 ENOSPC면 옮기지 않고 같은 확인 끝에 원래 이름을 지운다(-b GA3).
    def rename_no_space(src, dst):
        raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC), str(dst))

    write_old(candidate, b"no rename")
    with patch.object(tempfile, "mkdtemp", no_space), patch.object(module, "move_noreplace", rename_no_space):
        assert clean(git_dir, lambda: True), "이름 바꾸기가 ENOSPC여도 정리를 실패로 끝내면 안 된다"
    assert not candidate.exists(), "이름 바꾸기가 ENOSPC여도 확인된 오래된 후보를 회수한다"
    assert not list(candidate.parent.glob(".synk-worker-pack-*")), "보관 이름을 남기지 않는다"

    write_old(candidate, b"checked")
    replacement = candidate.with_name("late-replacement")
    replacement.write_bytes(b"replacement")
    original = candidate.with_name("was-checked")

    def swap_then_no_space(src, dst):
        os.replace(src, original)
        os.replace(replacement, src)
        rename_no_space(src, dst)

    with patch.object(tempfile, "mkdtemp", no_space), patch.object(module, "move_noreplace", swap_then_no_space):
        assert clean(git_dir, lambda: True)
    assert candidate.read_bytes() == b"replacement" and original.read_bytes() == b"checked", \
        "이름 바꾸기가 ENOSPC일 때도 확인한 뒤 같은 이름으로 바뀐 파일은 지우지 않는다"
    original.unlink()
    candidate.unlink()

    move = module.move_noreplace
    for occupied in (False, True):
        write_old(candidate, b"checked")
        replacement = candidate.with_name("late-replacement")
        replacement.write_bytes(b"replacement")
        original = candidate.with_name("was-checked")
        called = []

        def swap_full(src, dst):
            assert Path(src) == candidate
            os.replace(src, original)
            os.replace(replacement, src)
            move(src, dst)
            if occupied:
                Path(src).write_bytes(b"another writer")
            called.append(Path(dst))

        with patch.object(tempfile, "mkdtemp", no_space), patch.object(module, "move_noreplace", swap_full), \
                contextlib.redirect_stderr(io.StringIO()) as errors:
            assert clean(git_dir, lambda: True)
        assert len(called) == 1 and original.read_bytes() == b"checked"
        moved = called[0]
        assert moved.parent == candidate.parent and moved.name.startswith(module.INPLACE)
        if occupied:
            assert candidate.read_bytes() == b"another writer" and moved.read_bytes() == b"replacement"
            assert str(moved) in errors.getvalue(), "가득 찬 디스크에서도 복구하지 못하면 보관 위치를 알려야 한다"
            with contextlib.redirect_stderr(io.StringIO()):
                clean(git_dir, lambda: True)
            assert candidate.read_bytes() == b"another writer" and moved.read_bytes() == b"replacement"
            candidate.unlink()
            clean(git_dir, lambda: True)
        assert candidate.read_bytes() == b"replacement" and not os.path.lexists(moved), "같은 이름으로 바뀐 파일은 원래 이름으로 되돌린다"

    write_old(candidate, b"interrupted")
    crash = subprocess.run([sys.executable, "-B", __file__, "--interrupt-full", git_dir], timeout=5)
    staged = candidate.with_name(module.INPLACE + candidate.name)
    assert crash.returncode == 79 and not os.path.lexists(candidate) and staged.read_bytes() == b"interrupted"
    assert clean(git_dir, lambda: True)
    assert candidate.read_bytes() == b"interrupted" and not os.path.lexists(staged), "팩 폴더 안의 보관 이름도 다음 회차가 되돌린다"
    assert clean(git_dir, lambda: True) and not candidate.exists()

    if os.geteuid() != 0:
        write_old(candidate, b"old")
        blocked = candidate.with_name("tmp_pack_unreadable")
        write_old(blocked, b"unreadable")
        blocked.chmod(0)
        assert clean(git_dir, lambda: True), "읽을 수 없는 후보 한 개 때문에 전체 정리가 실패하면 안 된다"
        assert blocked.is_file() and not candidate.exists(), "읽을 수 없는 후보는 보존하고 다른 오래된 파일만 지운다"


if __name__ == "__main__":
    helper = Path(__file__).resolve().parents[2] / "tools/일꾼/임시묶음.py"
    spec = importlib.util.spec_from_file_location("worker_pack_cleanup", helper)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if sys.argv[1:2] in (["--interrupt"], ["--interrupt-full"]):
        rename = os.rename
        move = module.move_noreplace

        def interrupt(src, dst):
            rename(src, dst)
            os._exit(79)

        def interrupt_full(src, dst):
            move(src, dst)
            os._exit(79)

        with contextlib.ExitStack() as stack:
            stack.enter_context(patch.object(os, "rename", interrupt))
            if sys.argv[1] == "--interrupt-full":
                stack.enter_context(patch.object(tempfile, "mkdtemp", no_space))
                stack.enter_context(patch.object(module, "move_noreplace", interrupt_full))
            module.clean(Path(sys.argv[2]), lambda: True)
        sys.exit("보관 위치로 옮기는 단계에 도달하지 않았다")
    with tempfile.TemporaryDirectory(prefix="worker-pack-race-") as folder:
        exercise(Path(folder), module.clean, module)

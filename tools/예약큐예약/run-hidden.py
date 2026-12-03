"""Windows 작업 스케줄러 「SYNK 예약큐」가 창 없이 도는 입구 — pythonw로 부른다(「SYNK 게시 성과 판정」과 같은 방식).

  pythonw.exe -X utf8 -B tools/예약큐예약/run-hidden.py

⓪ node tools/편요약.js --실행
   저장소 편 기록(준비.json·게시결과.json·판정 장부)을 한 장으로 묶어 작업실 SNS·마케팅 간편판(오늘·성과·계정)이 읽게 보낸다
   (10-24 간편판). 1초짜리라 맨 앞에 둔다. 자격이 없으면 종료 코드 3으로 건너뛴다.
① node tools/작업실예약.js --대기열 --실행
   07시 작업이 올리기 전 검사를 마치고 준비.json에 「작업실등록」: true를 단 편을 회사 작업실에 올려 예약한다. 12-04부터 검토 링크 대기 없이
   올리기 전 검사와 대상 편 최종 확인(required final checks)을 통과한 편을 자동 게시 예약한다(유호님 「눈검수는 안 할 거니까 자동으로 게시」
   — 역번역 · 올리기 전 검사 · 대상 편 최종 확인 관문은 그대로).
   검토 링크 승인 요청 텔레그램은 보내지 않는다. 자격이 없으면 종료 코드 3으로 건너뛴다.
② node tools/예약큐.js --서버읽기 --알림
   회사 서버를 읽기 전용으로 읽어 %LOCALAPPDATA%\\synk\\예약큐\\서버.json에 두고(세션들은 이 캐시만 읽는다), 서버 대조 경고
   (「예약됨인데 서버에 없음」·「슬롯이 지났는데 나가지 않음」 등)·검사 「고칠 것」이 있으면 텔레그램 한 통(10-30부터 승인 대기 · 검토 링크 만료는 넣지 않는다)
   (같은 날 같은 내용은 한 번). 10-23부터 비축 목표·비축 부족 알림은 없다(결정 10-23).
③ node tools/작업실예약.js 게시주소 --실행
   ②가 새로 읽은 캐시로, 서버 작업이 「게시됨」인 작업실 판(인스타 · 유튜브)의 공개 주소를 그 편 게시결과.json에 적고 그 파일만 올린다(11-18 —
   인스타 줄이 게시 뒤에도 「승인 대기」 · 주소 없음으로 남아 게시 성과가 편 폴더를 못 찾았다). 서버에 묻지 않는다. 캐시가 없으면 건너뛴다.
회차별 단계 시작과 종료, 출력을 output/예약큐/예약실행.log에 바로 기록한다. 등록·해제는 같은 폴더의 install-task.ps1.
"""
from datetime import datetime
import pathlib
import runpy
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
NODE = pathlib.Path(r"C:\Program Files\nodejs\node.exe")
STEPS = [
    ("편 요약 보내기", 5, ["tools/편요약.js", "--실행"]),
    ("작업실 등록", 65, ["tools/작업실예약.js", "--대기열", "--실행"]),
    ("예약큐 서버 대조·알림", 10, ["tools/예약큐.js", "--서버읽기", "--알림"]),
    # ②가 새로 쓴 캐시로 — 게시가 끝난 작업실 판의 공개 주소를 게시결과에(11-18)
    ("작업실 게시 주소", 25, ["tools/작업실예약.js", "게시주소", "--실행"]),
]


def main():
    log = ROOT / "output" / "예약큐" / "예약실행.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    # Windows Job Object 안에서 자식 git·검사까지 함께 관리하는 백업 실행기의 구현을 공유한다.
    control = runpy.run_path(str(ROOT / "tools" / "backup-command.py"))
    worst = 0
    try:
        stream = log.open("wb", buffering=0)
    except PermissionError:
        # 읽기 전용 공유로 열린 이전 회차의 로그는 남겨 두고 이번 회차는 옆에 쓴다.
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        stream = log.with_name(f"예약실행-{stamp}.log").open("xb", buffering=0)
    with stream as output:
        for name, minutes, args in STEPS:
            output.write(f"=== {name} 시작 {datetime.now().astimezone().isoformat(timespec='seconds')} ===\n".encode())
            cmd = [str(NODE), str(ROOT / args[0]), *args[1:]]
            try:
                job = control["Job"]()
                flags = subprocess.CREATE_NO_WINDOW | control["CREATE_SUSPENDED"]
                with subprocess.Popen(cmd, cwd=ROOT, creationflags=flags, stdin=subprocess.DEVNULL,
                                      stdout=output, stderr=subprocess.STDOUT) as child:
                    active_job = None
                    try:
                        if job.start(child):
                            active_job = job
                        code = child.wait(timeout=minutes * 60)
                    except subprocess.TimeoutExpired:
                        control["stop"](child, active_job)
                        code = 124
                    except BaseException:
                        # 복귀 전에 예외가 나도 멈춰 있는 자식을 Popen.__exit__가 무한히 기다리지 않게 한다.
                        control["stop"](child, active_job)
                        raise
            except Exception as error:
                output.write(f"실행 실패: {error}\n".encode())
                code = 1
            output.write(f"\n=== {name} (종료 {code}) ===\n".encode())
            # 3 = 작업실 자동화 자격이 아직 없음(유호님 차례)
            if not (name in ("편 요약 보내기", "작업실 등록") and code == 3):
                worst = max(worst, code if code >= 0 else 1)
    return worst


if __name__ == "__main__":
    sys.exit(main())

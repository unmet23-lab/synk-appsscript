"""Windows에서 이번에 띄우는 명령과 자식의 CPU 시간만 잰다. 창이나 기존 작업에는 연결하지 않는다."""
import ctypes as c
import json
import subprocess
import sys
import time


def 측정(명령):
    k = c.WinDLL("kernel32", use_last_error=True)
    k.CreateJobObjectW.restype = k.GetCurrentProcess.restype = c.c_void_p
    handle = c.c_void_p(k.CreateJobObjectW(None, None))
    if not handle or not k.AssignProcessToJobObject(handle, c.c_void_p(k.GetCurrentProcess())):
        raise c.WinError(c.get_last_error())

    def cpu():
        # JOBOBJECT_BASIC_ACCOUNTING_INFORMATION의 처음 두 값은 100ns 단위 사용자 및 커널 시간이다.
        info = (c.c_longlong * 6)()
        if not k.QueryInformationJobObject(handle, 1, info, c.sizeof(info), None):
            raise c.WinError(c.get_last_error())
        return (info[0] + info[1]) / 10000

    start = time.perf_counter()
    before = cpu()
    result = subprocess.run(명령, stdout=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW)
    used = cpu() - before
    if result.returncode:
        sys.exit(result.returncode)
    print(json.dumps(dict(ms=(time.perf_counter() - start) * 1000, cpu=used,
                          result=json.loads(result.stdout.decode("utf-8")))))


if __name__ == "__main__":
    측정(sys.argv[1:])

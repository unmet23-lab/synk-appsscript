"""공개 태스크마다 공용 번호표 하나를 유지하며 2분 뒤 후보를 넓힌다."""
import re
import runpy
import sys
import time


def initial(keys, batch):
    if not batch:
        return {keys[0]}
    if not re.fullmatch(r"[1-5]/[2-5]", batch):
        raise ValueError("병렬 업무 순번 확인 필요")
    number, count = map(int, batch.split("/"))
    if number > count:
        raise ValueError("병렬 업무 수 초과")
    # 첫 표가 모든 줄의 맨 앞을 차지하면 브라우저를 확인하는 동안 다음 표는 설 수 없다.
    groups = min(count, len(keys))
    return set(keys[(number - 1) % groups::groups])


def wait_task(queue, name, what, keys, clock=time.monotonic, batch=""):
    if not re.fullmatch(r"argonweb-[0-9a-f]{6}", name):
        raise ValueError("태스크 번호표 이름 확인 필요")
    if len(keys) < 2 or len(set(keys)) != len(keys) or not all(re.fullmatch("[a-z]", k) for k in keys):
        raise ValueError("태스크 줄 확인 필요")
    # 대기열 잠금, 순서, 표 갱신과 획득은 기존 공용 차례가 맡는다.
    # 매분 갱신하는 원래 표의 후보도 함께 바꿔 첫 줄로 되돌아가지 않게 한다.
    assigned = initial(keys, batch)
    pick = (queue["MULTI"], assigned.copy(), keys)

    class TaskQueue(queue["Res"]):
        checking = False

        def spec(self, owner):
            kind, current = super().spec(owner)
            # 후보를 조회할 때만 내 표의 범위를 메모리에서 넓힌다.
            # 실제 획득은 반드시 공용 표를 갱신한 뒤 원래 규칙으로 다시 확인한다.
            return (kind, set(keys)) if self.checking and owner == name else (kind, current)

        def order(self, owner):
            return keys if self.checking and owner == name else super().order(owner)

        def lane_for(self, owner):
            lane = super().lane_for(owner)
            if owner == name and not lane and len(assigned) < len(keys) and clock() - start >= 120:
                # 한 건도 모든 계정 맨 앞에 서지 않는다. 확인 중 자리가 사라지면
                # 처음 고른 줄만 남기고, 새로 가능한 자리가 생겼을 때 그 하나만 더한다.
                self.checking = True
                try:
                    available = super().lane_for(owner)
                finally:
                    self.checking = False
                wanted = assigned.copy()
                if available and available.key in keys:
                    wanted.add(available.key)
                if wanted == pick[1]:
                    return None
                pick[1].clear()
                pick[1].update(wanted)
                queue["mark_pick"](self, name, False, False, pick)
                if available and available.key in wanted:
                    print("태스크가 2분을 기다려 같은 번호표로 다음 빈 줄도 확인한다", flush=True)
                lane = super().lane_for(owner)
            if lane and lane.key not in pick[1]:
                raise RuntimeError("등록된 후보 밖의 줄 배정 중지")
            return lane

    res = TaskQueue("gemini")
    if not set(keys).issubset(res.keys):
        raise ValueError("공용 차례에 없는 태스크 줄")
    start = clock()
    return queue["wait"](res, name, what, pick=pick)


if __name__ == "__main__":
    _, source, ticket, label, lanes, *batch = sys.argv
    sys.exit(wait_task(runpy.run_path(source), ticket, label, lanes.split(","), batch=batch[0] if batch else ""))

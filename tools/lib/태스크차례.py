"""태스크 한 건에 번호표 하나. 빈 계정에 다른 요청이 있으면 2분 동안 양보한다."""
import json
import os
import re
import runpy
import stat
import sys
import time


SPARE_AT = 24
EXPAND_AT = 120
# 다른 대기표에 양보하는 시간은 일반 후보 확장과 한 번의 교대까지만 둔다.
ADMISSION_LIMIT = EXPAND_AT + 60
# 공용 차례는 교대 종료 36초 전부터 사전 확인을 허용한다. 10초 간격으로
# 세 번 확인하고 다섯 실행기가 뜨는 동안 마지막 교대와 겹칠 수 있는 구간.
PREPARE_AT = 32
# 먼저 열린 자리에서 공용 브라우저 확인 세 번(10초 간격)을 하는 동안
# 늦게 반환된 한두 자리의 교대가 더 진행된다. 공용 차례의 검사 자체는 그대로 둔다.
CHECK_SPAN = 20


def resting(directory, keys):
    """앱의 전송 대기만 확인한다. AI Studio와 보낸 대화 읽기에는 쓰지 않는다."""
    if not directory:
        return set()
    now = time.time() * 1000
    result = set()
    for key in keys:
        path = os.path.join(directory, f"gemini-{key}.쉼")
        try:
            info = os.lstat(path)
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 16384:
                continue
            with open(path, encoding="utf8") as handle:
                data = json.loads(handle.read(16385))
            if (isinstance(data, dict) and data.get("꼴") == "화면다름"
                    and data.get("까닭") == "누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함"):
                continue  # 이 어댑터는 첨부가 없는 글 태스크만 사용한다.
            if isinstance(data, dict) and float(data.get("까지", 0)) > now:
                result.add(key)
        except (OSError, ValueError, TypeError, OverflowError, RecursionError):
            pass  # 기록 중이거나 형식이 다르면 배정 후 실행기의 기존 검사로 넘긴다.
    return result


def preparing_handover(res, lane, age, window=PREPARE_AT):
    """아직 배정할 수 없지만 공용 차례가 곧 확인을 시작할 수 있는 반환된 자리."""
    cfg = getattr(res, "cfg", {})
    if not age or cfg.get("clear") != "ego" or lane.held() or res.lane_off(lane):
        return False
    elapsed = age(lane.released)
    return (elapsed is not None and elapsed >= 0
            and 0 < cfg.get("cool", 0) - elapsed <= window)


def group_window(res, lanes, age, free):
    """세 자리가 준비돼도 실제 반납 전이나 다른 표에 양보한 자리가 있으면 기다린다."""
    ready = len(free)
    for lane in lanes:
        if lane.key in free:
            continue
        if res.free_lane(lane):
            return False  # 앞 표에 남겨 둔 빈자리
        if preparing_handover(res, lane, age):
            ready += 1
        elif not preparing_handover(res, lane, age, PREPARE_AT + CHECK_SPAN):
            return False
    return ready >= 3


def wait_for_group(queue, keys, clock=time.monotonic, sleep=time.sleep):
    """다섯 건이 함께 쓸 자리를 관찰한다. 대기표와 잠금은 만들거나 바꾸지 않는다."""
    if len(set(keys)) != 5 or len(keys) != 5 or not all(re.fullmatch("[a-z]", k) for k in keys):
        raise ValueError("동시 출발 계정 확인 필요")
    res = queue["Res"]("gemini")
    lanes = [ln for ln in res.lanes if ln.key in keys]
    if len(lanes) != 5 or {ln.key for ln in lanes} != set(keys):
        raise ValueError("공용 차례 계정 확인 필요")
    start = clock()
    while True:
        if any(res.lane_off(ln) for ln in lanes) or resting(queue.get("HERE"), keys):
            return "unavailable"
        # 단독 요청은 브라우저 전체에서, 병렬 요청은 이번 다섯 계정에서만 양보한다.
        # 먼저 선 요청이 아직 잠금을 잡지 않아도 그 요청의 차례를 보존한다.
        free = {ln.key for ln in lanes if res.free_lane(ln)}
        ready = group_window(res, lanes, queue.get("age"), free)
        # 전부 사용 중이거나 교대 중이면 빈자리를 선점하지 않고도 자기 표로
        # 확인할 수 있다. 앞선 표가 대체 계정을 고르는 동안에는 진입하지 않는다.
        pipeline = not free and all(
            in_handover(res, ln, queue["MULTI"], 0) for ln in lanes)
        remaining = ADMISSION_LIMIT - (clock() - start)
        # 상한에서 일부만 비어도 다섯 표의 관계를 유지한다. 앞선 작업과
        # 교대 외의 잠금이 있으면 일반 배정으로 돌린다. 등록을 늦추지는 않는다.
        # 앞 표가 모두 배정됐고 두 자리 이상 비면 마지막 1분은 표를 들고
        # 확인한다. 한 자리뿐이거나 다른 요청이 남아 있으면 기존 상한까지 양보한다.
        earlier = remaining <= ADMISSION_LIMIT - EXPAND_AT and len(free) >= 2
        partial = (remaining <= 0 or earlier) and 0 < len(free) < len(keys) and all(
            ln.key in free or in_handover(res, ln, queue["MULTI"], 0) for ln in lanes)
        if (ready or pipeline or partial) and not any(
                not ln.ego and ln.held() and ln.holder_kind() != queue["MULTI"]
                for ln in res.lanes):
            for _, owner, _ in res.waiting():
                kind, wanted = res.spec(owner)
                # 상한에서는 앞 표 뒤에 선다. 단독 요청이 있으면 맞추지 않는다.
                if kind != queue["MULTI"] or (wanted.intersection(keys)
                                               and not ((partial or pipeline) and remaining <= 0)):
                    break
            else:
                if ready:
                    return "ready"
                if partial:
                    return "staged" if remaining > 0 else "handover"
                return "precheck"
        if remaining <= 0:
            return "timeout"
        sleep(min(1.0, remaining))


def dispatch_snapshot(queue, keys):
    """후보 순서만 추천한다. 먼저 선 표가 원하는 자리와 단독 요청은 건드리지 않는다."""
    res = queue["Res"]("gemini")
    lanes = {ln.key: ln for ln in res.lanes}
    if not keys or len(set(keys)) != len(keys) or not set(keys) <= lanes.keys():
        raise ValueError("등록 계정 확인 필요")
    paused = resting(queue.get("HERE"), keys)
    claimed = set()
    # 만석일 때도 앞 표 하나당 한 자리만 예상한다. 교대가 먼저 끝날 자리,
    # 사용 중인 자리 순으로 보고 실제 순번과 표는 공용 차례에 맡긴다.
    def readiness(key):
        lane = lanes[key]
        if key in paused or res.lane_off(lane):
            return (4, 0)
        if res.free_lane(lane):
            return (0, 0)
        if not lane.held():
            elapsed = queue["age"](lane.released)
            if elapsed is not None and elapsed >= 0:
                return (1, -elapsed)
        return (2, 0)

    stage = {k: readiness(k) for k in keys}
    usable = {k for k in keys if stage[k][0] < 4}
    reserved = set()
    depth = 0
    for _, owner, _ in res.waiting():
        kind, wanted = res.spec(owner)
        if kind != queue["MULTI"]:
            claimed.update(keys)
            reserved.update(usable)
        elif not wanted.intersection(keys):
            continue
        else:
            claimed.update(wanted)
            available = (usable & wanted) - reserved
            if available:
                order = res.order(owner) if hasattr(res, "order") else None
                choices = (k for k in list(order or []) + list(keys) if k in available)
                reserved.add(min(choices, key=stage.get))
        depth += 1
    if any(not ln.ego and ln.held() and ln.holder_kind() != queue["MULTI"]
           for ln in res.lanes):
        claimed.update(keys)
        reserved.update(usable)

    def rank(key):
        if key in reserved:
            return (3, 0, 0)
        return (*stage[key], int(key in claimed))

    scores = {k: rank(k) for k in keys}
    return dict(order=sorted(keys, key=scores.get), waiting=depth,
                free=sum(v[0] == 0 for v in scores.values()))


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


def in_handover(res, lane, multi, elapsed):
    """잠금 중에는 선행 웹 태스크만, 반환 후에는 공용 교대 시간만 기다린다."""
    cool = min(60, getattr(res, "cfg", {}).get("cool", 0))
    if not cool or elapsed >= EXPAND_AT + 2 * cool or res.lane_off(lane):
        return False
    if not lane.held():
        return not res.free_lane(lane)
    return (elapsed < EXPAND_AT + cool and lane.holder_kind() == multi
            and bool(re.fullmatch(r"argonweb-[0-9a-f]{6}", lane.holder() or "")))


def align_pending(res, peers, keys, multi, elapsed, age=None, select=None):
    """선행 업무가 반환한 줄의 교대 시간도 함께 본다. 실제 배정은 공용 차례만 한다."""
    if len(keys) != 5:
        return False
    lanes = [ln for ln in res.lanes if ln.key in keys]
    if len(lanes) != 5 or any(res.lane_off(ln) or ln.holder() in peers for ln in lanes):
        return False
    if any(not ln.ego and ln.held() and ln.holder_kind() != multi
           for ln in res.lanes if hasattr(ln, "ego")):
        return False
    free = {ln.key for ln in lanes if res.free_lane(ln)}
    here = set()
    for _, other, _ in res.waiting():
        if other in peers:
            here.add(other)
            continue
        kind, wanted = res.spec(other)
        if kind != multi:
            return False
        if here and wanted.intersection(free):
            # 뒤 표가 공용 차례에서 지금 묶음 밖의 자리를 받을 수 있으면
            # 경쟁이 아니다. 조회만 하며 그 표의 후보, 잠금과 순서를 바꾸지 않는다.
            choice = select(other) if select and wanted.difference(keys) else None
            if choice is None or choice.key in keys or choice.key not in wanted:
                return False
            continue
        if not here and elapsed >= EXPAND_AT and wanted.intersection(keys):
            return False
        free.difference_update(wanted)
    if here != peers:
        return elapsed < 3  # 다섯 실행기의 기동 시차만 허용한다.
    # 앞 표에 양보한 줄과 사용 중인 줄은 교대 준비로 치지 않는다. 각자 자기
    # 번호표로 브라우저 확인을 시작하되 실제 배정은 여전히 free_lane을 거친다.
    # 세 자리 이상 열렸으면 나머지도 사전 확인 구간에 들어온 시점부터
    # 보내기 시작한다. 한두 자리만 먼저 열렸을 때는 더 가깝게 맞춘다.
    if age and elapsed >= CHECK_SPAN and getattr(res, "cfg", {}).get("clear") == "ego":
        window = PREPARE_AT if len(free) >= 3 else 18
        if all(ln.key in free or preparing_handover(res, ln, age, window) for ln in lanes):
            return False
        # 두 곳 이상 아직 작업 중이면 반납 후에도 한 번의 교대가 남는다.
        # 두 자리 이상 준비된 상태에서 사전 확인 구간까지 지났다면 비는 대로 보낸다.
        # 한 곳만 남았거나 이미 반납된 경우에는 마지막 교대를 맞출 기회를 보존한다.
        held = [ln for ln in lanes if ln.held()]
        if len(free) >= 2 and len(held) >= 2 and elapsed >= PREPARE_AT:
            return False
        if elapsed >= 60:
            if held:
                # 마지막 한 건만 남고 직전에 다른 업무가 끝났을 때는 확인 한 주기까지만
                # 더 맞춘다. 앞의 단독 작업과 실제 경합 검사는 매번 먼저 실행된다.
                if (len(held) != 1 or elapsed >= 60 + CHECK_SPAN
                        or not re.fullmatch(r"argonweb-[0-9a-f]{6}", held[0].holder() or "")
                        or not any(not ln.held() and ln.key not in free and
                                   (seconds := age(ln.released)) is not None and
                                   0 <= seconds < CHECK_SPAN for ln in lanes)):
                    return False
    elif group_window(res, lanes, age, free):
        return False
    if elapsed < EXPAND_AT:
        return len(free) < 5
    # 일반 후보 확장 시각에 먼저 빈 두 줄만 출발하면, 나머지 세 줄은 교대가
    # 끝나기도 전에 첫 답이 올 수 있다. 앞 표가 남아 있으면 기존 규칙으로 돌린다.
    return len(free) < 5 and all(in_handover(res, ln, multi, elapsed)
                                 for ln in lanes if ln.key not in free)


def foreground_free(upload, slots):
    """읽기 전용. 업로드 중이거나 공유 실행 자리를 확인할 수 없으면 완화하지 않는다."""
    try:
        try:
            os.lstat(upload)
            return False
        except FileNotFoundError:
            pass
        info = os.lstat(slots)
        if not stat.S_ISREG(info.st_mode) or info.st_size > 65536:
            return False
        with open(slots, encoding="utf-8") as stream:
            state = json.load(stream)
        return isinstance(state, dict) and state.get("active") == []
    except (OSError, ValueError):
        return False


class TextBrowserCheck:
    """독립 공간에 글만 보낼 때, 프로세스가 남은 것과 새 활동을 구분한다.

    공용 차례의 실제 3회 검사는 그대로다. 초과 실행기가 있다면 같은 표에서
    CPU와 입출력 누계가 한 번 더 그대로여야 첫 성공이다. 브라우저 서버의
    상태를 단정할 수 없으므로 별도 계정 차례와 실행 자리도 모두 필요하다.
    """
    def __init__(self, res, sample, free, multi, clock=time.monotonic):
        self.res, self.sample, self.free, self.multi, self.clock = res, sample, free, multi, clock
        self.previous = None
        self.busy = []
        self.retry_at = None
        self.stats = dict(samples=0, excess=0, quiet=0, blocked=0, unknown=0, ms=0,
                          retry=0, creditMs=0)

    def __call__(self):
        idle = self.observe()
        now = self.clock()
        if idle is not False:
            self.busy.clear()
        else:
            if self.busy and not 0 <= now - self.busy[-1][0] <= 20:
                self.busy.clear()
            self.busy = (self.busy + [(now, False)])[-20:]
        return idle

    def retry_checks(self):
        """배정 직전에 자리를 잃은 같은 표만 연속 혼잡을 넘긴다. 성공은 넘기지 않는다."""
        tail, self.busy, self.previous = self.busy, [], None
        if len(tail) < 2 or not 0 <= self.clock() - tail[-1][0] <= 20:
            return []
        self.stats["retry"] += 1
        self.retry_at = tail[-1][0]
        return tail

    def allow_credit(self):
        # 새 검사에서 업로드·공용 자리·단독 사용 여부가 불명확하면 이전 시간을 쓰지 않는다.
        if self.retry_at is None:
            return True
        last, self.retry_at = self.retry_at, self.clock()
        return self.previous is not None and 0 <= self.retry_at - last <= 20

    def used_credit(self, seconds):
        if self.retry_at is not None:
            self.stats["creditMs"] += round(seconds * 1000)

    def observe(self):
        start = self.clock()
        self.stats["samples"] += 1
        try:
            sample = self.sample()
        except (OSError, ValueError, ImportError, AttributeError):
            sample = None
        now = self.clock()
        self.stats["ms"] += round(1000 * (now - start))
        previous, self.previous = self.previous, None
        if sample is None:
            self.stats["unknown"] += 1
            return None  # 공용 차례의 원래 검사
        held = [lane for lane in self.res.lanes if lane.held()]
        if len(sample) <= len(held):
            return True
        self.stats["excess"] += 1
        if any(not ln.ego and ln.holder_kind() != self.multi for ln in held) or not self.free():
            self.stats["blocked"] += 1
            return False
        self.previous = (now, sample)
        if not previous or not 10 <= now - previous[0] <= 20 or previous[1] != sample:
            return False
        self.stats["quiet"] += 1
        return True


def sibling_choices(res, name, peers, multi):
    """같은 동시 출발 묶음에서 한 곳만 기다리는 다른 표의 후보."""
    claimed = set()
    for _, owner, _ in res.waiting():
        if owner == name or owner not in peers:
            continue
        kind, wanted = res.spec(owner)
        if kind == multi and len(wanted) == 1:
            claimed.update(wanted)
    return claimed


def wait_task(queue, name, what, keys, clock=time.monotonic, batch="", cohort="", text_guard=None):
    if not re.fullmatch(r"argonweb-[0-9a-f]{6}", name):
        raise ValueError("태스크 번호표 이름 확인 필요")
    if len(keys) < 2 or len(set(keys)) != len(keys) or not all(re.fullmatch("[a-z]", k) for k in keys):
        raise ValueError("태스크 줄 확인 필요")
    # 대기열 잠금, 순서, 표 갱신과 획득은 기존 공용 차례가 맡는다.
    # 매분 갱신하는 원래 표의 후보도 함께 바꿔 첫 줄로 되돌아가지 않게 한다.
    # 다섯 건의 복귀 후보는 실제 휴식 종료 전에는 첫 표에 올리지 않는다.
    # 대기 중 쉬기 시작한 줄과 마찬가지로 매번 재확인한 뒤 기존 확장 규칙으로만 쓴다.
    paused = resting(queue.get("HERE"), keys) if batch.endswith("/5") else set()
    assigned = initial([k for k in keys if k not in paused] or keys, batch)
    peers = set(cohort.split(",")) if cohort else set()
    if peers and (not batch.endswith("/5") or len(peers) != 5 or name not in peers
                  or not all(re.fullmatch(r"argonweb-[0-9a-f]{6}", p) for p in peers)):
        raise ValueError("동시 출발 번호표 확인 필요")
    # 브라우저를 확인하는 동안 원래 계정이 비면 그쪽부터 쓴다.
    # 대체 계정이 목록 앞에 있다는 이유로 다른 태스크의 첫 자리를 차지하지 않는다.
    preferred = sorted(keys, key=lambda key: key not in assigned)
    pick = (queue["MULTI"], assigned.copy(), preferred)

    five_ready = bool(peers and not paused and len(keys) == 5)

    class TaskQueue(queue["Res"]):
        checking = None
        paused = frozenset()
        align = five_ready
        # 공용 차례가 같은 번호표로 미리 확인한 연속 대기 구간을 이어 센다.
        # 계정별 휴식, 단독 사용과 마지막 브라우저 확인은 공용 차례에서 그대로 처리한다.
        task_precheck = True

        def unused(self):
            # 다른 표가 하나라도 원하면 뒤에 선 표라도 먼저 쓸 수 있게 남긴다.
            # 등록 직후에는 같은 일괄 요청의 표들이 모두 도착할 시간을 준다.
            if not hasattr(self, "waiting"):
                return set()
            spare = set(keys) - assigned
            for _, other, _ in self.waiting():
                if other == name:
                    continue
                kind, claimed = self.spec(other)
                if kind != queue["MULTI"]:
                    return set()
                spare.difference_update(claimed)
                if not spare:
                    break
            return spare

        def spec(self, owner):
            kind, current = super().spec(owner)
            # 후보를 조회할 때만 내 표의 범위를 메모리에서 넓힌다.
            # 실제 획득은 반드시 공용 표를 갱신한 뒤 원래 규칙으로 다시 확인한다.
            if owner != name:
                return kind, current
            candidates = self.checking if self.checking is not None else current
            return kind, candidates - self.paused

        def order(self, owner):
            return preferred if self.checking is not None and owner == name else super().order(owner)

        def can_prepare(self, owner, *, upcoming=False, occupied=False):
            if super().can_prepare(owner, upcoming=upcoming, occupied=occupied):
                return True
            # 24초 뒤에도 경쟁 없는 대체 계정의 교대 중 브라우저를 확인한다.
            # 후보 등록과 실제 획득은 lane_for가 매번 다시 판정한다.
            if (owner != name or occupied or not upcoming or not self.task_precheck
                    or (batch and (five_ready or clock() - start < SPARE_AT))):
                return False
            spare = self.unused() - self.paused
            if not spare:
                return False
            try:
                self.checking = spare
                return super().can_prepare(owner, upcoming=True)
            finally:
                self.checking = None

        def lane_for(self, owner):
            if owner == name:
                blocked = resting(queue.get("HERE"), keys)
                # 전부 쉬면 계정 전부가 막힌 경우의 기존 종료 처리를 그대로 둔다.
                # 한 자리라도 남았으면 쉬는 줄을 쥐었다가 다시 맨 뒤에 서지 않는다.
                self.paused = blocked if len(blocked) < len(keys) else frozenset()
            lane = super().lane_for(owner)
            elapsed = clock() - start
            if owner == name and self.align:
                # 실제 배정·휴식·브라우저 검사는 공용 wait가 한다. 이때도 can_prepare가
                # 대기 중 관측을 수행한다. 배정 검사를 시작한 표는 다시 맞추지 않는다.
                self.align = not blocked and align_pending(
                    self, peers, keys, queue["MULTI"], elapsed, queue.get("age"),
                    select=super().lane_for)
                if self.align:
                    return None
            # 동시 출발 대기가 먼저 풀려도 내 줄이 정상 교대 중이면 동료의
            # 자리를 빌리지 않는다. 일반 병렬, 오류 복귀와 장시간 대기는 원래대로 둔다.
            if (owner == name and five_ready and not blocked and not lane
                    and elapsed >= SPARE_AT and pick[1] == assigned
                    and any(ln.key in assigned and in_handover(self, ln, queue["MULTI"], elapsed)
                            for ln in self.lanes)):
                return None
            if (owner == name and len(assigned) < len(keys) and elapsed >= SPARE_AT
                    and (not lane or (elapsed < EXPAND_AT and lane.key not in assigned))):
                # 한 건도 모든 계정 맨 앞에 서지 않는다. 확인 중 자리가 사라지면
                # 처음 고른 줄만 남기고, 새로 가능한 자리가 생겼을 때 그 하나만 더한다.
                expanded = elapsed >= EXPAND_AT
                allowed = set(keys) if expanded and not batch else assigned | self.unused()
                if not expanded and allowed == assigned and pick[1] == assigned:
                    return None
                try:
                    self.checking = allowed
                    available = super().lane_for(owner)
                    # 2분 뒤에도 아무도 원하지 않는 빈자리를 먼저 보고, 없을 때만 기존 순서로 넓힌다.
                    if not available and expanded and allowed != set(keys):
                        allowed = set(keys)
                        # 같은 묶음의 두 표가 한 자리에서 동시에 확인을 마쳐도
                        # 하나만 배정된다. 동료의 단독 후보는 대체 자리로 쓰지 않는다.
                        if five_ready and not blocked:
                            allowed -= sibling_choices(self, name, peers, queue["MULTI"]) - assigned
                        self.checking = allowed
                        available = super().lane_for(owner)
                finally:
                    self.checking = None
                wanted = assigned.copy()
                if available and available.key in allowed:
                    wanted.difference_update(self.paused)
                    wanted.add(available.key)
                if wanted == pick[1]:
                    return lane if lane and lane.key in wanted else None
                pick[1].clear()
                pick[1].update(wanted)
                queue["mark_pick"](self, name, False, False, pick)
                if wanted - assigned:
                    print("태스크가 같은 번호표로 다음 빈 줄도 확인한다", flush=True)
                lane = super().lane_for(owner)
            if lane and lane.key not in pick[1]:
                raise RuntimeError("등록된 후보 밖의 줄 배정 중지")
            return lane

    res = TaskQueue("gemini")
    if not set(keys).issubset(res.keys):
        raise ValueError("공용 차례에 없는 태스크 줄")
    check = None
    if text_guard and callable(queue.get("task_ego_activity")):
        check = TextBrowserCheck(res, queue["task_ego_activity"],
                                 lambda: foreground_free(*text_guard), queue["MULTI"], clock)
        res.task_ego_idle = check
    start = clock()
    result = queue["wait"](res, name, what, pick=pick)
    if check:
        print("TEXT_CHECK " + json.dumps(check.stats, separators=(",", ":")), flush=True)
    return result


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[2] == "--snapshot":
        print(json.dumps(dispatch_snapshot(runpy.run_path(sys.argv[1]), sys.argv[3].split(","))))
        sys.exit(0)
    if len(sys.argv) == 4 and sys.argv[2] == "--group-ready":
        print(wait_for_group(runpy.run_path(sys.argv[1]), sys.argv[3].split(",")))
        sys.exit(0)
    _, source, ticket, label, lanes, *batch = sys.argv
    guard = None
    if len(batch) >= 3 and batch[-3] == "--text-guard":
        guard, batch = batch[-2:], batch[:-3]
    sys.exit(wait_task(runpy.run_path(source), ticket, label, lanes.split(","),
                       batch=batch[0] if batch else "", cohort=batch[1] if len(batch) > 1 else "",
                       text_guard=guard))

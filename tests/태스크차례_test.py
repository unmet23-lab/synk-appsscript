"""독립 시계와 가짜 대기열로 실제 잠금을 건드리지 않고 번호표 확장을 확인한다."""
import json
import runpy
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace

adapter = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/lib/태스크차례.py"))
wait_task = adapter["wait_task"]


class TicketTest(unittest.TestCase):
    def test_only_stable_uncontested_processes_can_pass_text_checks(self):
        t, snapshot, free, held, kind = 0, {(17, 1): (11, 2)}, True, False, 'multi'
        lane = SimpleNamespace(held=lambda: held, ego='', holder_kind=lambda: kind)
        probe = adapter['TextBrowserCheck'](SimpleNamespace(lanes=[lane]),
                                            lambda: snapshot, lambda: free, 'multi', lambda: t)
        self.assertFalse(probe())
        for t in (10, 20, 30):
            self.assertTrue(probe())
        self.assertEqual(probe.stats["quiet"], 3)
        t, snapshot = 40, {(17, 1): (11, 3)}
        self.assertFalse(probe(), "I/O changed")
        t, snapshot = 50, {(17, 2): (11, 3)}
        self.assertFalse(probe(), "reused PID")
        t, snapshot = 60, {(17, 2): (12, 3)}
        self.assertFalse(probe(), "CPU changed")
        t, free = 70, False
        self.assertFalse(probe(), "upload or shared slot in use")
        t, free = 80, True
        self.assertFalse(probe(), "start from a fresh observation")
        t = 101
        self.assertFalse(probe(), "observation gap")
        t, snapshot = 111, None
        self.assertIsNone(probe(), "unknown falls back to the shared check")
        t, snapshot = 121, {(17, 2): (12, 3)}
        self.assertFalse(probe())
        t, held, kind = 131, True, 'plain'
        self.assertTrue(probe(), "same count as occupied lanes uses original policy")
        t, snapshot = 141, {(17, 2): (12, 3), (18, 3): (1, 2)}
        self.assertFalse(probe())
        t = 151
        self.assertFalse(probe(), "exclusive owner")
        self.assertEqual(probe.stats["unknown"], 1)
        self.assertEqual(probe.stats["quiet"], 3)

    def test_same_ticket_retry_retains_only_unbroken_busy_checks(self):
        t, active, readable = 0, False, True
        probe = adapter["TextBrowserCheck"](
            SimpleNamespace(lanes=[]), lambda: {(1, 1): (0, t)} if readable else None,
            lambda: not active, "multi", lambda: t)
        for t in range(0, 240, 10):
            self.assertFalse(probe())
        self.assertEqual(probe.retry_checks(), [(i, False) for i in range(40, 240, 10)])
        self.assertEqual(probe.retry_checks(), [])
        self.assertFalse(probe.allow_credit())
        t = 240
        self.assertFalse(probe())
        self.assertTrue(probe.allow_credit())
        t, active = 250, True
        self.assertFalse(probe())
        self.assertFalse(probe.allow_credit())
        t = 271
        self.assertEqual(probe.retry_checks(), [])
        for t in (280, 290):
            self.assertFalse(probe())
        t, readable = 300, False
        self.assertIsNone(probe())
        self.assertEqual(probe.retry_checks(), [])
        t, active, readable = 310, False, True
        probe.sample = lambda: {}
        self.assertTrue(probe())
        self.assertEqual(probe.retry_checks(), [])
        self.assertEqual(probe.stats['retry'], 1)

    def test_foreground_check_rejects_missing_and_uncertain_state(self):
        with tempfile.TemporaryDirectory() as folder:
            lock, slots = Path(folder) / 'upload', Path(folder) / 'state.json'
            check = adapter["foreground_free"]
            self.assertFalse(check(lock, slots))
            for value in ('{', 'null', '{}', '{"active":[{}]}', '{"active":false}'):
                slots.write_text(value, encoding='utf-8')
                self.assertFalse(check(lock, slots))
            slots.write_text('{"active":[]}', encoding='utf-8')
            self.assertTrue(check(lock, slots))
            lock.mkdir()
            self.assertFalse(check(lock, slots))

    def test_ignore_only_exact_upload_menu_failure_for_text(self):
        with tempfile.TemporaryDirectory() as d:
            reason = "누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함"
            for k, kind, why in [("a","화면다름",reason), ("d","권한창",reason),
                                 ("e","화면다름","입력창을 못 찾음"),
                                 ("g","서버오류",""), ("h","화면다름",reason+" 추가")]:
                Path(d, "gemini-"+k+".쉼").write_text(json.dumps({
                    "꼴":kind, "까닭":why, "까지":time.time()*1000+60000}),encoding="utf8")
            self.assertEqual(adapter["resting"](d, list("adegh")), set("degh"))
            self.assertTrue(Path(d,"gemini-a.쉼").exists())

    def test_snapshot_free_then_cooling_with_no_claims_or_mutation(self):
        keys = list("adegh")
        ages, claims = {"d": 10, "e": 43}, [("multi", {"a"})]
        lanes = [SimpleNamespace(key=k, released=k, held=lambda k=k: k == "g",
                                 ego=False, holder_kind=lambda: "multi") for k in keys]
        res = SimpleNamespace(lanes=lanes, waiting=lambda: [(0,i,"") for i in range(len(claims))],
                              spec=lambda i: claims[i], lane_off=lambda l: False,
                              free_lane=lambda l: l.key in "ah")
        queue = dict(Res=lambda _: res, MULTI="multi", age=ages.get)
        snapshot = lambda: adapter["dispatch_snapshot"](queue, keys)
        self.assertEqual(snapshot(), dict(order=list("hedga"), free=1, waiting=1))
        self.assertEqual(keys, list("adegh"))
        claims.append(("plain", {"z"}))
        self.assertEqual(snapshot(), dict(order=keys, free=0, waiting=2))
        claims.clear()
        res.lane_off = lambda l: l.key == "h"
        self.assertEqual(snapshot(), dict(order=list("aedgh"), free=1, waiting=0))
        with tempfile.TemporaryDirectory() as d:
            queue["HERE"] = d
            Path(d,"gemini-a.쉼").write_text(json.dumps({"까지": time.time()*1000+60000}),encoding="utf8")
            self.assertEqual(snapshot(), dict(order=list("edgah"), free=0, waiting=0))
        with self.assertRaises(ValueError):
            adapter["dispatch_snapshot"](queue, ["a","x"])

    def test_snapshot_projects_one_free_choice_per_earlier_request(self):
        keys = list("adegh")
        orders = [list("ag"), list("dh"), ["e"]]
        lanes = [SimpleNamespace(key=k, ego=False, held=lambda: False) for k in keys]
        res = SimpleNamespace(lanes=lanes, free_lane=lambda ln: True, lane_off=lambda ln: False,
                              waiting=lambda: [(0,i,"") for i in range(len(orders))],
                              order=lambda i: orders[i], spec=lambda i: ("multi", set(orders[i])))
        snapshot = lambda: adapter["dispatch_snapshot"](dict(Res=lambda _: res, MULTI="multi"), keys)
        self.assertEqual(snapshot(), dict(order=list("ghade"), free=2, waiting=3))
        orders.append(["g"])
        self.assertEqual(snapshot()["order"][0], "h")
        orders[1].reverse()
        self.assertEqual(snapshot()["order"][0], "d")
        self.assertEqual(orders[0], ["a", "g"])

    def test_busy_forecast_does_not_count_all_fallbacks_as_separate_jobs(self):
        keys = list("adegh")
        orders = [list("aeh"), list("dg")]
        ages = {}
        lanes = [SimpleNamespace(key=k, released=k, ego=False, held=lambda k=k: k not in ages,
                                 holder_kind=lambda: "multi") for k in keys]
        res = SimpleNamespace(lanes=lanes, free_lane=lambda ln: False, lane_off=lambda ln: False,
                              waiting=lambda: [(0,i,"") for i in range(len(orders))],
                              order=lambda i: orders[i], spec=lambda i: ("multi", set(orders[i])))
        snapshot = lambda: adapter["dispatch_snapshot"](
            dict(Res=lambda _: res, MULTI="multi", age=ages.get), keys)
        self.assertEqual(snapshot(), dict(order=list("eghad"), free=0, waiting=2))
        ages.update(a=5, e=36, h=14, d=8, g=45)
        self.assertEqual(snapshot()["order"], list("hdaeg"))
        # 남은 후보가 아무리 빨리 열려도 앞 표의 첫 선택을 선점하지 않는다.
        orders.append(["h"])
        self.assertEqual(snapshot()["order"][0], "d")
        self.assertEqual(orders[:2], [list("aeh"), list("dg")])

    def test_preparation_never_borrows_a_held_or_requested_lane(self):
        keys = list("adegh")
        now = [0]
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        # 마지막 반납은 117초. 세 번째 자리가 준비되는 135초에 함께 진입한다.
        released = dict(a=107, d=110, e=75, g=117, h=-100)
        rows = []
        res = SimpleNamespace(
            cfg=dict(clear="ego", cool=60),
            lanes=[SimpleNamespace(key=k, ego="", released=k, holder=lambda: None,
                                   held=lambda k=k: now[0] < released[k]) for k in keys],
            lane_off=lambda ln: False, free_lane=lambda ln: now[0] >= released[ln.key]+60,
            waiting=lambda: [(i, x, "") for i, x in enumerate(rows)],
            spec=lambda x: ("multi", {"h"}))
        age = lambda k: now[0] - released[k]
        queue = dict(Res=lambda _: res, MULTI="multi", age=age)
        def advance(sec):
            now[0] += sec
            if now[0] == 150:
                rows.clear()
        def run():
            self.assertEqual(adapter["wait_for_group"](
                queue, keys, clock=lambda: now[0], sleep=advance), "ready")
        run()
        self.assertEqual(now[0], 135)
        rows.extend(peers)
        self.assertFalse(adapter["align_pending"](res, set(peers), keys, "multi", 1, age))
        self.assertFalse(res.free_lane(res.lanes[3]))
        rows[:] = ["outside"]
        run()
        self.assertEqual(now[0], 150)
        lane = res.lanes[3]
        for bad in [None, -1, 27, 60]:
            self.assertFalse(adapter["preparing_handover"](res, lane, lambda _: bad))
        lane.held = lambda: True
        self.assertFalse(adapter["preparing_handover"](res, lane, age))

    def test_group_starts_checks_with_two_late_returns_but_never_skips_cooldown(self):
        lanes = [SimpleNamespace(key=k, released=k, held=lambda: False) for k in 'adegh']
        res = SimpleNamespace(cfg=dict(clear="ego", cool=60), free_lane=lambda ln: ln.key in "aeh",
                              lane_off=lambda ln: False)
        ages = dict(a=61, d=8, e=78, g=24, h=90)
        def ready():
            return adapter["group_window"](res, lanes, ages.get, set("aeh"))
        self.assertTrue(ready())
        self.assertFalse(res.free_lane(lanes[1]))
        ages['d'] = 7.99
        self.assertFalse(ready())
        ages['d'] = 8
        self.assertFalse(adapter["group_window"](res, lanes, ages.get, set("ae")))
        # 세 자리가 아직 32초보다 많이 남았으면 두 자리만 먼저 출발하지 않는다.
        res.free_lane = lambda ln: ln.key in "ah"
        ages['e'] = 27
        self.assertFalse(adapter["group_window"](res, lanes, ages.get, set("ah")))
        ages['e'] = 28
        self.assertTrue(adapter["group_window"](res, lanes, ages.get, set("ah")))
        lanes[1].held = lambda: True
        self.assertFalse(adapter["group_window"](res, lanes, ages.get, set("ah")))

    def test_single_checks_only_unclaimed_spare_without_registering_it(self):
        keys = ["a", "d", "e"]
        rows = {"first": ("multi", {"a"}), "other": ("multi", {"d"})}
        name = "argonweb-abcdef"
        now = [0]
        class Fake:
            def __init__(self, _):
                self.keys = keys
            def waiting(self):
                return [(i, x, "") for i, x in enumerate([*rows, name])]
            def spec(self, x):
                return rows.get(x, ("multi", {"a"}))
            def can_prepare(self, owner, *, upcoming=False, occupied=False):
                return "e" in self.spec(owner)[1] and (now[0] == 0 or upcoming)
        def wait(res, owner, what, pick):
            self.assertTrue(res.can_prepare(owner, upcoming=True))
            now[0] = 80
            self.assertTrue(res.can_prepare(owner, upcoming=True))
            self.assertEqual(pick[1], {"a"})
            self.assertEqual(res.spec(owner)[1], {"a"})
            self.assertFalse(res.can_prepare(owner, upcoming=True, occupied=True))
            for claim in [("multi", {"e"}), ("plain", {"d"})]:
                rows["later"] = claim
                self.assertFalse(res.can_prepare(owner, upcoming=True))
        wait_task(dict(Res=Fake, MULTI="multi", wait=wait, mark_pick=self.fail),
                  name, "test", keys, lambda: now[0])

    def admission(self, state, disabled=None, directory=None):
        keys = list("adegh")
        now = 0

        def advance(seconds):
            nonlocal now
            now += seconds

        # 관찰 중 잠금, 표를 건드리는 메서드는 제공하지 않는다.
        res = SimpleNamespace(
            lanes=[SimpleNamespace(key=k, ego="", held=lambda k=k: k in state(now)[0],
                                   holder_kind=lambda: "multi") for k in keys],
            free_lane=lambda ln: ln.key not in state(now)[0],
            lane_off=lambda ln: bool(disabled and disabled(now, ln.key)),
            waiting=lambda: [(0, i, "") for i in range(len(state(now)[1]))],
            spec=lambda owner: state(now)[1][owner])
        queue = dict(Res=lambda _: res, MULTI="multi", HERE=directory)
        status = adapter["wait_for_group"](queue, keys, clock=lambda: now, sleep=advance)
        return status, now

    def test_independent_batch_can_check_only_an_uncontested_spare(self):
        now = [0]
        name = "argonweb-012345"
        other = {"d"}
        class Fake:
            def __init__(self, _):
                self.keys = list("ade")
            def waiting(self):
                return [(0, name, ""), (1, "other", "")]
            def spec(self, owner):
                return ("multi", {"a"} if owner == name else other)
            def can_prepare(self, owner, **_):
                return "e" in self.spec(owner)[1]
        def wait(res, owner, what, pick):
            self.assertFalse(res.can_prepare(owner, upcoming=True))
            now[0] = 24
            self.assertTrue(res.can_prepare(owner, upcoming=True))
            self.assertEqual(pick[1], {"a"})
            self.assertFalse(res.can_prepare(owner, upcoming=True, occupied=True))
            other.add("e")
            self.assertFalse(res.can_prepare(owner, upcoming=True))
            self.assertEqual(res.spec(owner)[1], {"a"})
        wait_task(dict(Res=Fake, MULTI="multi", wait=wait, mark_pick=self.fail),
                  name, "test", list("ade"), lambda: now[0], batch="1/3")

    def test_group_yields_to_arrivals_and_their_handover(self):
        def traffic(t):
            occupied = set("ade") if t < 158 else set()
            requests = []
            if 8 <= t < 40:
                requests.append(("multi", {"g"}))
            if 40 <= t < 181:
                occupied.add("g")
            if 169 <= t < 184:
                requests.append(("multi", {"h"}))
            if 184 <= t < 225:
                occupied.add("h")
            return occupied, requests
        self.assertEqual(self.admission(traffic), ("timeout", 180))
        self.assertEqual(self.admission(lambda t: (set(), [])), ("ready", 0))
        self.assertEqual(self.admission(lambda t: (set(), [("multi", {"b"})])), ("ready", 0))
        self.assertEqual(self.admission(lambda t: (set(), [("plain", {"b"})])), ("timeout", 180))

    def test_group_stops_waiting_for_continuous_load_or_disabled_accounts(self):
        busy = lambda t: ({"a"}, [])
        self.assertEqual(self.admission(busy), ("timeout", 180))
        self.assertEqual(self.admission(busy, lambda t, k: t >= 12 and k == "e"), ("unavailable", 12))
        with tempfile.TemporaryDirectory() as d:
            Path(d, "gemini-h.쉼").write_text(json.dumps({"까지": time.time()*1000 + 60000}), encoding="utf8")
            self.assertEqual(self.admission(busy, directory=d), ("unavailable", 0))

    def test_busy_five_prechecks_without_taking_a_free_lane(self):
        keys = list("adegh")
        now = [0]
        rows = [("multi", {"d"})]
        lanes = [SimpleNamespace(key=k, ego=False, held=lambda: True,
                                 holder=lambda: "argonweb-123abc", holder_kind=lambda: "multi")
                 for k in keys]
        res = SimpleNamespace(cfg={"cool": 60}, lanes=lanes, lane_off=lambda ln: False,
                              free_lane=lambda ln: False, waiting=lambda: [(0, i, "") for i in range(len(rows))],
                              spec=lambda owner: rows[owner])
        def run(clear=None):
            now[0] = 0
            def advance(dt):
                now[0] += dt
                if now[0] == clear:
                    rows.clear()
            status = adapter["wait_for_group"](dict(Res=lambda _: res, MULTI="multi"),
                                               keys, lambda: now[0], advance)
            return status, now[0]
        self.assertEqual(run(), ("precheck", 180))
        self.assertEqual(run(159), ("precheck", 159))
        rows.append(("plain", {"a"}))
        self.assertEqual(run(), ("timeout", 180))
        rows.clear()
        res.free_lane = lambda ln: ln.key == "a"
        lanes[0].held = lambda: False
        self.assertEqual(run(), ("handover", 180))
        rows.append(("multi", {"d"}))
        self.assertEqual(run(), ("handover", 180))
        rows.append(("plain", {"b"}))
        self.assertEqual(run(), ("timeout", 180))
        rows.clear()
        lanes[1].holder = lambda: "another-worker"
        self.assertEqual(run(), ("timeout", 180))
        res.free_lane = lambda ln: ln.key in "ag"
        lanes[3].held = lambda: False
        self.assertEqual(run(), ("timeout", 180))
        lanes[1].holder = lambda: "argonweb-abcdef"
        self.assertEqual(run(), ("staged", 120))
        rows.append(("multi", {"g"}))
        self.assertEqual(run(157), ("staged", 157))
        rows.append(("multi", {"d"}))
        self.assertEqual(run(), ("handover", 180))
        rows.append(("plain", {"x"}))
        self.assertEqual(run(), ("timeout", 180))

    def test_same_five_after_cap_follow_last_release_or_yield_to_a_live_competitor(self):
        keys = list("adegh")
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        rows = peers.copy()
        release = dict(a=218.7, d=234.5, e=195.5, g=122.6, h=146.9)
        now = [180]
        lanes = [SimpleNamespace(key=k, released=k, ego=False, holder=lambda: None,
                                 held=lambda k=k: now[0] < release[k], holder_kind=lambda: "multi")
                 for k in keys]
        res = SimpleNamespace(cfg=dict(clear="ego", cool=60), lanes=lanes,
                              free_lane=lambda ln: now[0] >= release[ln.key]+60,
                              lane_off=lambda ln: False, spec=lambda owner: ("multi", {"a", "e"}),
                              waiting=lambda: [(0, x, "") for x in rows])
        def pending(t):
            now[0] = t
            return adapter["align_pending"](res, set(peers), keys, "multi", t-180, lambda k: t-release[k])
        self.assertTrue(pending(208))
        self.assertTrue(pending(262))
        self.assertFalse(pending(263))
        rows.append("other")
        self.assertTrue(pending(208))
        self.assertFalse(pending(256))
        rows.pop()
        lanes[1].holder_kind = lambda: "plain"
        self.assertFalse(pending(208))

    def test_busy_handover_releases_for_competition_and_limits_skew(self):
        keys = list("adegh")
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        rows = peers.copy()
        releases = dict(a=214.7, d=230.5, e=189, g=226.9, h=149.4)
        now = [0]
        lanes = [SimpleNamespace(key=k, released=k, held=lambda k=k: now[0] < releases[k],
                                 holder=lambda: None) for k in keys]
        res = SimpleNamespace(cfg=dict(clear="ego", cool=60), lanes=lanes,
                              free_lane=lambda ln: now[0] >= releases[ln.key]+60,
                              lane_off=lambda ln: False, spec=lambda owner: ("multi", {"h"}),
                              waiting=lambda: [(0, x, "") for x in rows])
        def pending(t):
            now[0] = t
            return adapter["align_pending"](res, set(peers), keys, "multi", t-180, lambda k: t-releases[k])
        self.assertTrue(pending(210))
        rows.append("late")
        self.assertFalse(pending(210))
        rows.pop()
        # 두 자리뿐이면 마지막 교대가 18초 이내일 때부터 보낸다.
        self.assertTrue(pending(272))
        self.assertFalse(pending(273))
        releases["d"] = 900
        self.assertFalse(pending(240))

    def test_handover_with_a_real_alternative_for_an_arriving_request(self):
        keys = list("adegh")
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        rows = peers.copy()
        now = [0]
        release = dict(a=248.84, d=232.67, e=187.09, g=86.95, h=98.75)
        lanes = [SimpleNamespace(key=k, ego=False, released=k, held=lambda k=k: now[0]<release[k],
                                 holder=lambda k=k: "argonweb-abcdef" if now[0]<release[k] else None,
                                 holder_kind=lambda: "multi") for k in keys]
        claims = {"later": ("multi", {"g","c"})}
        res = SimpleNamespace(cfg=dict(clear="ego",cool=60), lanes=lanes,
                              free_lane=lambda ln: now[0] >= release[ln.key]+60,
                              lane_off=lambda ln: False, spec=claims.get,
                              waiting=lambda: [(0, x, "") for x in rows])
        def pending(t, selected=None):
            now[0] = t
            return adapter["align_pending"](res, set(peers), keys, "multi", t-181,
                                             lambda k: t-release[k],
                                             lambda x: SimpleNamespace(key=selected) if selected else None)
        rows.append("later")
        self.assertTrue(pending(200, "c"))
        self.assertFalse(pending(200, "g"))
        self.assertFalse(pending(200, "f"))
        self.assertFalse(pending(200))
        rows.pop()
        self.assertTrue(pending(208))
        self.assertTrue(pending(212.99))
        self.assertFalse(pending(213))
        # 앞 단계에서 시작한 배정은 되돌리지 않는다. 아래는 늦게 표를 낸 별도 경우다.
        self.assertTrue(pending(242))
        self.assertTrue(pending(276))
        self.assertFalse(pending(277))
        release["a"] = 500
        release["d"] = 252
        self.assertFalse(pending(262))
        self.assertFalse(pending(242))

    def test_align_only_while_uncontested(self):
        keys = list("adegh")
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        rows, busy, held, disabled = peers.copy(), set(), {}, set()
        claims = {"first": ("multi", {"a"}), "later": ("multi", {"e"}),
                  "exclusive": ("plain", {"b"}), "outside": ("multi", {"b"})}
        res = SimpleNamespace(
            lanes=[SimpleNamespace(key=k, holder=lambda k=k: held.get(k)) for k in keys],
            waiting=lambda: [(i, x, "") for i, x in enumerate(rows)],
            spec=lambda name: claims[name], free_lane=lambda ln: ln.key not in busy,
            lane_off=lambda ln: ln.key in disabled)
        def pending(elapsed=10):
            return adapter["align_pending"](res, set(peers), keys, "multi", elapsed)
        self.assertFalse(pending())
        rows.insert(0, "first")
        self.assertTrue(pending())
        rows.remove("first")
        busy.add("a")
        self.assertTrue(pending())
        self.assertFalse(pending(120))
        rows.append("outside")
        self.assertTrue(pending())
        for guest in ("later", "exclusive"):
            rows.append(guest)
            self.assertFalse(pending())
            rows.pop()
        disabled.add("h")
        self.assertFalse(pending())
        disabled.clear()
        held["a"] = peers[0]
        self.assertFalse(pending())
        held.clear()
        rows.remove(peers[0])
        self.assertTrue(pending(1))
        self.assertFalse(pending(3))

    def test_align_through_actual_handover(self):
        # 12월 20일 실측. 선행 세 건이 95~98초에 끝났고 교대는 60초다.
        keys = list("adegh")
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        rows = peers.copy()
        release = dict(a=98, d=95, e=97, g=-100, h=-100)
        owners = {k: "argonweb-abcdef" for k in keys}
        now = 0
        res = SimpleNamespace(
            cfg={"cool": 60},
            lanes=[SimpleNamespace(key=k, held=lambda k=k: now < release[k],
                                   holder=lambda k=k: owners[k] if now < release[k] else None,
                                   holder_kind=lambda: "multi") for k in keys],
            waiting=lambda: [(i, x, "") for i, x in enumerate(rows)],
            spec=lambda other: ("multi", {"d"}),
            free_lane=lambda lane: now >= release[lane.key] + 60, lane_off=lambda lane: False)

        def pending(t):
            nonlocal now
            now = t
            return adapter["align_pending"](res, set(peers), keys, "multi", t)

        self.assertEqual(next(t for t in range(300) if not pending(t)), 158)
        rows.append("later")
        self.assertTrue(pending(120))
        self.assertFalse(pending(155))
        rows.pop()
        rows.insert(0, "earlier")
        self.assertFalse(pending(120))
        rows.pop(0)
        release["a"] = 170
        self.assertTrue(pending(125))
        self.assertTrue(pending(229))
        self.assertFalse(pending(230))
        release["a"] = 600
        self.assertFalse(pending(180))
        owners["a"] = "outside"
        self.assertFalse(pending(120))
        release["a"] = 230
        self.assertFalse(pending(240))

    def test_late_request_needs_an_actual_opening(self):
        keys = list("adegh")
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        rows = ["lead", *peers, "late"]
        claimed = {"lead": {"a"}, "late": {"a"}}
        blocked = {"d", "e"}
        res = SimpleNamespace(
            lanes=[SimpleNamespace(key=k, holder=lambda: None) for k in keys],
            waiting=lambda: [(i, x, "") for i, x in enumerate(rows)],
            spec=lambda name: ("multi", claimed[name]),
            free_lane=lambda ln: ln.key not in blocked,
            lane_off=lambda ln: False)

        def pending():
            return adapter["align_pending"](res, set(peers), keys, "multi", 30)

        self.assertTrue(pending())            # 앞 표가 a를 기다림
        rows.remove("lead")
        blocked.add("a")
        self.assertTrue(pending())            # a가 사용 중
        claimed["late"].add("h")
        self.assertFalse(pending())           # 빈 h까지 요청
        claimed["late"].remove("h")
        blocked.remove("a")
        self.assertFalse(pending())           # a 교대 종료

    def test_five_tickets_keep_their_lanes_until_handover_or_contention(self):
        keys = list("adegh")
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        release = dict(a=98, d=95, e=97, g=-100, h=-100)
        now, rows = [0], peers.copy()

        class Fake:
            def __init__(self, name):
                self.keys, self.cfg = keys, {"cool": 60}
                self.lanes = [SimpleNamespace(
                    key=k, held=lambda k=k: now[0] < release[k],
                    holder=lambda k=k: "argonweb-abcdef" if now[0] < release[k] else None,
                    holder_kind=lambda: "multi") for k in keys]

            def spec(self, owner):
                return ("multi", {keys[peers.index(owner)]}) if owner in peers else ("plain", {"g"})

            def lane_off(self, lane):
                return False

            def free_lane(self, lane):
                return now[0] >= release[lane.key] + self.cfg["cool"]

            def lane_for(self, name):
                return next((ln for ln in self.lanes
                             if ln.key in self.spec(name)[1] and self.free_lane(ln)), None)

            def waiting(self):
                return [(i, x, "") for i, x in enumerate(rows)]

        def wait(res, name, what, pick):
            for now[0] in [0, 95, 98, 119, 120, 130, 155, 157, 158]:
                lane = res.lane_for(name)
                if lane:
                    return now[0], lane.key

        def run(i):
            now[0] = 0
            queue = dict(Res=Fake, MULTI="multi", wait=wait, mark_pick=self.fail)
            return wait_task(queue, peers[i], "test", keys, lambda: now[0],
                             batch=f"{i+1}/5", cohort=",".join(peers))

        self.assertEqual([run(i) for i in range(5)], [(158, k) for k in keys])
        rows.append("exclusive")
        self.assertEqual(run(3), (0, "g"))
        # 동시 대기가 해제돼도 d의 교대가 끝나기 전에 a나 h를 빌리지 않는다.
        self.assertEqual(run(1), (155, "d"))
        rows.remove(peers[4])
        rows.remove("exclusive")
        self.assertEqual(run(1), (155, "d"))

    def test_late_expansion_leaves_sole_candidate_of_sibling_ticket(self):
        peers = [f"argonweb-{i:06d}" for i in range(5)]
        names = [peers[3], peers[2]]
        clock, free, wanted = [0], {"e"}, {"e"}

        class Fake:
            def __init__(self, name):
                self.keys = list("adegh")
                self.lanes = [SimpleNamespace(key=k) for k in self.keys]

            def spec(self, owner):
                return "multi", self.pick[1] if owner == names[0] else wanted

            def waiting(self):
                return [(i, x, "") for i, x in enumerate(names)]

            def lane_for(self, owner):
                return next((x for x in self.lanes if x.key in free & self.spec(owner)[1]), None)

        def wait(res, name, what, pick):
            res.pick, res.align = pick, False
            clock[0] = 340
            # g를 원한 표가, 뒤의 동료가 확인 중인 유일한 후보 e에 겹쳐 서지 않는다.
            self.assertIsNone(res.lane_for(name))
            self.assertEqual(pick[1], {"g"})
            free.add("h")
            self.assertEqual(res.lane_for(name).key, "h")
            free.remove("h")
            names.pop()
            self.assertEqual(res.lane_for(name).key, "e")
            names.append("argonweb-888888")
            # 같은 묶음 밖의 차례와 대체 후보 규칙은 바꾸지 않는다.
            pick[1].discard("e")
            self.assertEqual(res.lane_for(name).key, "e")
            names[1] = peers[2]
            wanted.add("h")
            pick[1].discard("e")
            self.assertEqual(res.lane_for(name).key, "e")

        queue = dict(Res=Fake, MULTI="multi", wait=wait, mark_pick=lambda *args: None)
        wait_task(queue, peers[3], "test", list("adegh"), lambda: clock[0],
                  batch="4/5", cohort=",".join(peers))

    def test_invalid_group_does_not_wait(self):
        with self.assertRaises(ValueError):
            wait_task({}, "argonweb-123abc", "test", list("adegh"), batch="1/5", cohort="bad")

    def simulate(self, free, order=("a", "d", "e"), batch="", history=None, others=None, directory=None, step=None):
        times = [0, 23.999, 24, 36, 119.999, 120, 132, 180]
        now, writes, owners = [0], [], []

        class Fake:
            def __init__(self, name):
                self.keys = ["a", "e", "d", "z"]

            def spec(self, name):
                if name == "other":
                    return others(now[0])
                return self.pick[:2]

            def order(self, name):
                return [k for k in self.pick[2] if k in self.pick[1]]

            def lane_for(self, name):
                return next((SimpleNamespace(key=k) for k in self.order(name)
                             if k in self.spec(name)[1] and k in free(now[0])), None)

        if others is not None:
            Fake.waiting = lambda self: [(1, owners[0], ""), (2, "other", "")]

        def wait(res, name, what, pick):
            self.assertTrue(res.task_precheck)
            owners.append(name)
            res.pick = pick
            for t in times:
                now[0] = t
                if step:
                    step(t)
                lane = res.lane_for(name)
                if lane:
                    return t, lane.key

        def changed(res, name, two, only_b, pick):
            self.assertIs(res.pick, pick)
            self.assertEqual(owners, [name])
            writes.append(now[0])
            if history is not None:
                history.append(set(pick[1]))

        queue = dict(Res=Fake, MULTI="multi", wait=wait, mark_pick=changed)
        if directory:
            queue["HERE"] = directory
        result = wait_task(queue, "argonweb-123abc", "test", list(order), lambda: now[0], batch)
        self.assertEqual(len(owners), 1)
        return result, writes

    def test_two_minute_boundary(self):
        self.assertEqual(self.simulate(lambda t: ["e", "d", "z"]), ((120, "d"), [120]))
        self.assertEqual(self.simulate(lambda t: ["a", "d"] if t >= 120 else ["d"]), ((120, "a"), []))
        self.assertEqual(self.simulate(lambda t: ["a", "d"] if t >= 119.999 else ["d"]), ((119.999, "a"), []))

    def test_unused_only_and_exclusive(self):
        free = lambda t: ["d", "e"]
        self.assertEqual(self.simulate(free, others=lambda _: ("multi", {"d"})), ((24, "e"), [24]))
        self.assertEqual(self.simulate(free, others=lambda _: ("multi", {"d", "e"})), ((120, "d"), [120]))
        self.assertEqual(self.simulate(free, others=lambda _: ("plain", {"z"})), ((120, "d"), [120]))
        self.assertEqual(self.simulate(free, others=lambda _: ("multi", {"a"}), batch="1/3"), ((24, "d"), [24]))
        self.assertEqual(self.simulate(lambda _: ["a", "d"], others=lambda _: ("multi", {"z"})), ((0, "a"), []))

    def test_spare_lost_during_browser_check(self):
        previous = []
        def free(t):
            if t == 24 and len(previous) == 1:
                return []
            return ["d"]
        self.assertEqual(self.simulate(free, history=previous,
                         others=lambda t: ("multi", {"e"} if t < 36 else {"d"})),
                         ((120, "d"), [24, 36, 120]))
        self.assertEqual(previous, [{"a", "d"}, {"a"}, {"a", "d"}])

    def test_five_use_active_first_and_recheck_returning_lane(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "gemini-a.쉼"
            path.write_text('{"까지":9999999999999}', encoding="utf8")
            for i, expected in enumerate("deded", 1):
                self.assertEqual(self.simulate(lambda _: ["a", "d", "e"], directory=folder,
                                               batch=f"{i}/5"), ((0, expected), []))
            self.assertEqual(self.simulate(lambda _: ["a"], directory=folder, batch="1/5"), (None, []))
            def release(t):
                if t == 36:
                    path.write_text('{"까지":1}', encoding="utf8")
            self.assertEqual(self.simulate(lambda _: ["a"], directory=folder, batch="1/5",
                                           others=lambda _: ("multi", {"e"}), step=release), ((36, "a"), [36]))

    def test_rest_after_joining(self):
        with tempfile.TemporaryDirectory() as folder:
            def step(t):
                if t == 24:
                    for k in "ad":
                        (Path(folder) / f"gemini-{k}.쉼").write_text(
                            json.dumps({"까지": time.time() * 1000 + 60000}), encoding="utf8")
            history = []
            self.assertEqual(self.simulate(lambda t: [] if t < 120 else ["a", "d", "e"],
                                           directory=folder, step=step, batch="1/3", history=history),
                             ((120, "e"), [120]))
            self.assertEqual(history, [{"e"}])

    def test_rest_after_reserving_an_alternative(self):
        with tempfile.TemporaryDirectory() as folder:
            def step(t):
                if t == 119.999:
                    (Path(folder) / "gemini-d.쉼").write_text('{"까지":9999999999999}', encoding="utf8")
            self.assertEqual(self.simulate(lambda t: [] if t < 120 else ["d", "e"],
                                           directory=folder, step=step, batch="1/3"), ((120, "e"), [120]))

    def test_expired_rest_and_studio_rest_do_not_block(self):
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "gemini-a.쉼").write_text('{"까지":1}', encoding="utf8")
            (Path(folder) / "gemini-a.스튜디오쉼").write_text('{"까지":9999999999999}', encoding="utf8")
            self.assertEqual(self.simulate(lambda _: ["a"], directory=folder), ((0, "a"), []))

    def test_parallel(self):
        for size in range(2, 6):
            for n in range(2, 6):
                keys = list("adegh"[:size])
                groups = [adapter["initial"](keys, f"{i+1}/{n}") for i in range(n)]
                self.assertTrue(all(groups))
                self.assertEqual(set.union(*groups), set(keys))
                if size >= n:
                    self.assertEqual(sum(map(len, groups)), size)
        self.assertEqual(self.simulate(lambda t: ["d"], batch="2/2"), ((0, "d"), []))
        self.assertEqual(self.simulate(lambda t: ["a"], batch="2/2"), ((120, "a"), [120]))
        self.assertEqual(self.simulate(lambda t: [] if t < 180 else ["d"], batch="2/2"), ((180, "d"), []))
        self.assertEqual(self.simulate(lambda t: [] if t < 180 else ["a"], batch="2/2"), ((180, "a"), [180]))

    def test_parallel_free_after_two_minutes(self):
        # 세 번째 표의 원래 자리는 e. 늦게 빈 후보 가운데 앞 표가 원하는 a보다 남는 d부터 본다.
        other = lambda _: ("multi", {"a"})
        self.assertEqual(self.simulate(lambda t: [] if t < 120 else ["a", "d"], batch="3/3", others=other),
                         ((120, "d"), [120]))
        self.assertEqual(self.simulate(lambda t: [] if t < 120 else ["a"], batch="3/3", others=other),
                         ((120, "a"), [120]))
        # 첫 후보를 고른 직후 e가 비면 같은 표로 e를 쓴다.
        history = []
        def reopen(t):
            return [] if t < 120 else ["d", "e"] if history else ["d"]
        self.assertEqual(self.simulate(reopen, batch="3/3", history=history), ((120, "e"), [120]))

    def test_still_waiting(self):
        self.assertEqual(self.simulate(lambda t: ["z"] if t < 180 else ["e"]), ((180, "e"), [180]))
        self.assertEqual(self.simulate(lambda t: ["z"]), (None, []))
        for invalid in [("a", "z", "x"), ("a", "a"), ("a", ""), ("a",)]:
            with self.assertRaises(ValueError):
                self.simulate(lambda t: ["a"], invalid)

    def test_single_claims_just_one_extra_in_registered_order(self):
        history = []
        got = self.simulate(lambda t: ["d", "e"], order=("a", "e", "d"), history=history)
        self.assertEqual(got, ((120, "e"), [120]))
        self.assertEqual(history, [{"a", "e"}])

    def test_delayed_single_and_batch_release_lost_candidate(self):
        # 조회 때 보였던 d가 표를 쓰는 사이 사라진다. 다음 차례에는 e만 비었다.
        for batch in ("", "1/3"):
            history = []
            def free(t):
                if t == 120 and not history:
                    return ["d"]
                return ["e"] if t == 180 else []
            got = self.simulate(free, batch=batch, history=history)
            self.assertEqual(got, ((180, "e"), [120, 132, 180]))
            self.assertEqual(history, [{"a", "d"}, {"a"}, {"a", "e"}])


if __name__ == "__main__":
    unittest.main()

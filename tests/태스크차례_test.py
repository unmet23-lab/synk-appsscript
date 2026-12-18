"""독립 시계와 가짜 대기열로 실제 잠금을 건드리지 않고 번호표 확장을 확인한다."""
import runpy
import unittest
from pathlib import Path
from types import SimpleNamespace

adapter = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/lib/태스크차례.py"))
wait_task = adapter["wait_task"]


class TicketTest(unittest.TestCase):
    def simulate(self, free, order=("a", "d", "e"), batch="", history=None):
        times = [0, 119.999, 120, 132, 180]
        now, writes, owners = [0], [], []

        class Fake:
            def __init__(self, name):
                self.keys = ["a", "e", "d", "z"]

            def spec(self, name):
                return self.pick[:2]

            def order(self, name):
                return [k for k in self.pick[2] if k in self.pick[1]]

            def lane_for(self, name):
                return next((SimpleNamespace(key=k) for k in self.order(name)
                             if k in self.spec(name)[1] and k in free(now[0])), None)

        def wait(res, name, what, pick):
            owners.append(name)
            res.pick = pick
            for t in times:
                now[0] = t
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
        result = wait_task(queue, "argonweb-123abc", "test", list(order), lambda: now[0], batch)
        self.assertEqual(len(owners), 1)
        return result, writes

    def test_two_minute_boundary(self):
        self.assertEqual(self.simulate(lambda t: ["e", "d", "z"]), ((120, "d"), [120]))
        self.assertEqual(self.simulate(lambda t: ["a", "d"] if t >= 120 else ["d"]), ((120, "a"), []))
        self.assertEqual(self.simulate(lambda t: ["a", "d"] if t > 0 else ["d"]), ((119.999, "a"), []))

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

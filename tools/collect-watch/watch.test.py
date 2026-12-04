# -*- coding: utf-8 -*-
"""수집 서버 감시(watch.py) 시험 — 임시 폴더 · 임시 SQLite · 가짜 docker · 가짜 텔레그램만 쓴다.

  python3 -B tools/collect-watch/watch.test.py      (tests/collect-watch.test.js가 부른다)
"""
import importlib.util
import io
import json
import os
import pathlib
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('synk_collect_watch', HERE / 'watch.py')
W = importlib.util.module_from_spec(spec)
spec.loader.exec_module(W)

# 12-03 08:00 KST — 아침 모음(09:00) 전이라 바로 알림 시험에 모음이 끼지 않는다.
NOW = datetime(2026, 12, 2, 23, 0, tzinfo=timezone.utc)
TOKEN = '1234567890:' + 'A' * 35
MIN = timedelta(minutes=1)


def at(minutes_ago, base=NOW):
    return W.iso(base - timedelta(minutes=minutes_ago))


def kst(day, hour, minute=0):
    return datetime(2026, 12, day, hour, minute, tzinfo=W.KST).astimezone(timezone.utc)


def lane(state='idle', stop=None, since=None, job=None):
    return {'state': state, 'job': job, 'since': since, 'stopReason': stop}


def box(failures=0, pending=None):
    return {'pendingSince': pending, 'lastOkAt': at(3), 'failures': failures}


def doc(base=NOW, **more):
    value = {'version': 1, 'generatedAt': at(2, base), 'lanes': {name: lane() for name in ('gpt', 'grok', 'docs')}, 'jobs': [],
             'quotas': {'gpt': {'weeklyUsedPct': 40, 'at': at(5, base)}, 'grok': {'billedUsd': None, 'at': None}},
             'screen': {'pendingJudge': 3, 'lastRunAt': at(4, base)},
             'outbox': {name: box() for name in ('contest', 'content', 'info', 'benchmark')}, 'alerts': [], 'receivedAt': at(1, base)}
    value.update(more)
    return value


def with_lane(name, **fields):
    lanes = {key: lane() for key in ('gpt', 'grok', 'docs')}
    lanes[name] = lane(**fields)
    return lanes


def read(value):
    return {'ok': True, 'body': json.dumps(value, ensure_ascii=False)}


def telegram_width(text):
    return len(text.encode('utf-16-le')) // 2  # 텔레그램은 한 통을 UTF-16 단위로 센다


class Sender:
    """가짜 텔레그램 — answers를 차례로 돌려주고, 실제처럼 4,096자를 넘는 글은 거절한다."""
    def __init__(self, answers=None):
        self.sent, self.answers = [], list(answers or [])

    def __call__(self, text):
        self.sent.append(text)
        answer = self.answers.pop(0) if self.answers else (True, 'OK')
        return (False, 'HTTP_400') if telegram_width(text) > 4096 else answer


def tick(state, value, now, send):
    return W.tick(state, value if 'ok' in value else read(value), now, send)


class Feed(unittest.TestCase):
    def test_stale_news_is_told_once_then_back_once(self):
        send, state = Sender(), W.empty_state()
        state, summary = tick(state, doc(generatedAt=at(40)), NOW, send)
        self.assertEqual((summary['sent'], len(send.sent)), (['feed'], 1))
        self.assertIn('40분째 끊겼어요', send.sent[0])
        self.assertIn('STATUS_STALE', send.sent[0])
        self.assertIn('12-03 07:20', send.sent[0], '마지막 소식 시각은 KST')
        state, summary = tick(state, doc(generatedAt=at(41)), NOW + MIN, send)
        self.assertEqual((summary['sent'], len(send.sent)), ([], 1), '같은 까닭은 풀릴 때까지 한 번')
        state, summary = tick(state, doc(base=NOW + 2 * MIN), NOW + 2 * MIN, send)
        self.assertEqual((summary['recovered'], send.sent[-1]), (['feed'], '수집 서버 소식이 다시 와요.'))
        state, summary = tick(state, doc(base=NOW + 3 * MIN), NOW + 3 * MIN, send)
        self.assertEqual(len(send.sent), 2, '다시 돎도 한 번')
        self.assertEqual(state['active'], {})

    def test_missing_document_waits_thirty_minutes_then_once(self):
        send, state = Sender(), W.empty_state()
        for step in (0, 10, 29):
            state, summary = tick(state, {'ok': True, 'body': None}, NOW + step * MIN, send)
            self.assertEqual((summary['read'], send.sent), ('STATUS_MISSING', []))
        state, summary = tick(state, {'ok': True, 'body': None}, NOW + 30 * MIN, send)
        self.assertEqual(send.sent, ['수집 서버 소식이 30분째 없어요(까닭 STATUS_MISSING).'])
        state, summary = tick(state, {'ok': True, 'body': None}, NOW + 31 * MIN, send)
        self.assertEqual(len(send.sent), 1)
        state, summary = tick(state, doc(base=NOW + 32 * MIN), NOW + 32 * MIN, send)
        self.assertEqual(send.sent[-1], '수집 서버 소식이 다시 와요.')

    def test_short_missing_spell_clears_quietly(self):
        send, state = Sender(), W.empty_state()
        state, _ = tick(state, {'ok': True, 'body': None}, NOW, send)
        state, _ = tick(state, doc(base=NOW + 5 * MIN), NOW + 5 * MIN, send)
        self.assertEqual((send.sent, state['active']), ([], {}))

    def test_db_trouble_waits_thirty_minutes_and_freezes_the_other_reasons(self):
        send, state = Sender(), W.empty_state()
        state, _ = tick(state, doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED')), NOW, send)
        self.assertEqual(len(send.sent), 1)
        for step in (1, 20, 30):
            state, summary = tick(state, {'ok': False, 'code': 'APP_NOT_RUNNING'}, NOW + step * MIN, send)
        self.assertEqual(len(send.sent), 1, '30분 전에는 알리지 않는다')
        state, summary = tick(state, {'ok': False, 'code': 'APP_NOT_RUNNING'}, NOW + 31 * MIN, send)
        self.assertEqual(send.sent[-1], '수집 감시가 회사 DB에서 수집 상태를 30분째 읽지 못해요(까닭 APP_NOT_RUNNING).')
        self.assertIn('lane:gpt:LOGIN_EXPIRED', state['active'], 'DB를 못 읽는 동안 줄 까닭은 풀린 것으로 보지 않는다')
        state, summary = tick(state, doc(base=NOW + 40 * MIN, lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED')), NOW + 40 * MIN, send)
        self.assertEqual(send.sent[-1], '수집 감시가 회사 DB에서 수집 상태를 다시 읽어요.')
        self.assertEqual(len(send.sent), 3, '줄 까닭은 다시 보내지 않는다')
        state, summary = tick(state, doc(base=NOW + 41 * MIN), NOW + 41 * MIN, send)
        self.assertEqual(send.sent[-1], '수집 서버 GPT 줄이 다시 돌아요.')


class Lanes(unittest.TestCase):
    def test_login_expired_is_told_once_and_back_once(self):
        send, state = Sender(), W.empty_state()
        stopped = doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED bake1@example.com 계정', since=at(5), job='https://x.example/y'))
        state, summary = tick(state, stopped, NOW, send)
        self.assertEqual(summary['sent'], ['lane:gpt:LOGIN_EXPIRED'])
        self.assertEqual(send.sent[0], '수집 서버 GPT 줄이 로그인이 풀려 멈췄어요(12-03 07:55부터, 까닭 LOGIN_EXPIRED). 서버에서 다시 로그인해 주세요.')
        state, _ = tick(state, stopped, NOW + MIN, send)
        state, _ = tick(state, stopped, NOW + 2 * MIN, send)
        self.assertEqual(len(send.sent), 1)
        state, summary = tick(state, doc(base=NOW + 3 * MIN), NOW + 3 * MIN, send)
        self.assertEqual((summary['recovered'], send.sent[-1]), (['lane:gpt:LOGIN_EXPIRED'], '수집 서버 GPT 줄이 다시 돌아요.'))
        state, _ = tick(state, doc(base=NOW + 4 * MIN), NOW + 4 * MIN, send)
        self.assertEqual(len(send.sent), 2)

    def test_quota_rest_is_told_once_without_a_back_message(self):
        send, state = Sender(), W.empty_state()
        resting = doc(lanes=with_lane('gpt', state='stopped', stop='QUOTA', since=at(1)))
        state, _ = tick(state, resting, NOW, send)
        self.assertEqual(send.sent, ['수집 서버 GPT 줄이 몫을 다 써서 쉬어요(12-03 07:59부터, 까닭 QUOTA). 몫이 풀리면 저절로 다시 돌아요.'])
        for step in range(1, 5):
            state, _ = tick(state, resting, NOW + step * MIN, send)
        state, summary = tick(state, doc(base=NOW + 6 * MIN), NOW + 6 * MIN, send)
        self.assertEqual((len(send.sent), summary['recovered'], state['active']), (1, [], {}), '풀리는 시각이 있어 풀린 소식은 보내지 않는다')
        state, _ = tick(state, doc(base=NOW + 9 * MIN, lanes=with_lane('gpt', state='stopped', stop='QUOTA_ALL_ACCOUNTS')), NOW + 9 * MIN, send)
        self.assertEqual(len(send.sent), 2, '다시 멈추면 다시 한 번')

    def test_billing_on_grok_needs_a_person(self):
        send = Sender()
        tick(W.empty_state(), doc(lanes=with_lane('grok', state='stopped', stop='BILLING')), NOW, send)
        self.assertEqual(send.sent, ['수집 서버 그록 줄이 한도나 결제 오류로 멈췄어요(까닭 BILLING). 계정의 결제 상태를 봐 주세요.'])

    def test_muse_lane_model_and_config_stops_need_a_person(self):
        # muse 줄(12-04): 모델 막힘 · 설정 틀림은 사람이 설정을 고쳐야 풀린다. 화면용 바깥 코드로 와도 같게 읽고, 풀리면 한 번 알린다.
        send, state = Sender(), W.empty_state()
        state, summary = tick(state, doc(lanes=with_lane('muse', state='stopped', stop='model-unavailable', since=at(3))), NOW, send)
        self.assertEqual(summary['sent'], ['lane:muse:MODEL_UNAVAILABLE'])
        self.assertEqual(send.sent[-1], '수집 서버 Muse 줄이 이 계정으로 쓸 수 없는 모델이라 멈췄어요(12-03 07:57부터, 까닭 MODEL_UNAVAILABLE). 서버 설정에서 쓸 모델을 바꿔 주세요.')
        state, summary = tick(state, doc(base=NOW + MIN, lanes=with_lane('muse', state='stopped', stop='CONFIG_INVALID')), NOW + MIN, send)
        self.assertEqual(summary['sent'], ['lane:muse:CONFIG_INVALID'])
        self.assertEqual(send.sent[-1], '수집 서버 Muse 줄이 설정이 맞지 않아 멈췄어요(까닭 CONFIG_INVALID). 설치 도구로 설정을 고쳐 다시 올려 주세요.')
        state, summary = tick(state, doc(base=NOW + 2 * MIN, lanes=with_lane('muse')), NOW + 2 * MIN, send)
        self.assertEqual((summary['recovered'], send.sent[-1], state['active']), (['lane:muse:CONFIG_INVALID'], '수집 서버 Muse 줄이 다시 돌아요.', {}))
        self.assertTrue(W.KEY.match('lane:muse:MODEL_UNAVAILABLE') and not W.KEY.match('lane:meta:QUOTA'))

    def test_screen_codes_from_status_doc_are_read_like_server_codes(self):
        # 수집 서버 상태 문서는 화면용 바깥 코드(login-expired · quota-low · billing)를 싣는다.
        send = Sender()
        lanes = {'gpt': lane('stopped', 'login-expired'), 'grok': lane('stopped', 'billing'), 'docs': lane('stopped', 'quota-low')}
        state, summary = tick(W.empty_state(), doc(lanes=lanes, alerts=[{'code': 'login-expired', 'at': at(2), 'detail': 'x'}]), NOW, send)
        self.assertEqual(sorted(summary['sent']), ['lane:docs:QUOTA', 'lane:gpt:LOGIN_EXPIRED', 'lane:grok:BILLING'])

    def test_other_reasons_and_running_lanes_stay_quiet(self):
        send = Sender()
        lanes = {'gpt': lane('stopped', 'MANUAL_STOP'), 'grok': lane('running', 'LOGIN_EXPIRED'), 'docs': lane('stopped', 'QUOTAX')}
        state, summary = tick(W.empty_state(), doc(lanes=lanes), NOW, send)
        self.assertEqual((send.sent, state['active']), ([], {}))

    def test_a_changed_stop_reason_is_not_a_restart(self):
        # GPT 줄이 멈춘 채 까닭만 LOGIN_EXPIRED에서 BILLING으로 바뀌면 새 까닭만 알리고 「다시 돌아요」는 보내지 않는다.
        # 다시 돎은 줄이 stopped에서 벗어난 것을 본 뒤에만 보낸다(GPT collect-server-backend GE2)
        send, state = Sender(), W.empty_state()
        state, _ = tick(state, doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED')), NOW, send)
        state, summary = tick(state, doc(base=NOW + MIN, lanes=with_lane('gpt', state='stopped', stop='BILLING')), NOW + MIN, send)
        self.assertEqual((summary['sent'], summary['recovered']), (['lane:gpt:BILLING'], []))
        self.assertEqual(send.sent[-1], '수집 서버 GPT 줄이 한도나 결제 오류로 멈췄어요(까닭 BILLING). 계정의 결제 상태를 봐 주세요.')
        self.assertEqual(sorted(state['active']), ['lane:gpt:BILLING'], '옛 까닭의 장부 줄은 조용히 지운다')
        # 알리지 않는 까닭으로 바뀌거나 문서에서 그 줄이 빠져도, 멈춤에서 벗어난 것을 보지 못했으니 다시 돎이 아니다
        for step, lanes in ((2, with_lane('gpt', state='stopped', stop='MANUAL_STOP')), (3, {'grok': lane(), 'docs': lane()})):
            state, summary = tick(state, doc(base=NOW + step * MIN, lanes=lanes), NOW + step * MIN, send)
            self.assertEqual((len(send.sent), summary['recovered'], sorted(state['active'])), (2, [], ['lane:gpt:BILLING']), step)
        state, summary = tick(state, doc(base=NOW + 4 * MIN), NOW + 4 * MIN, send)
        self.assertEqual((summary['recovered'], send.sent[-1], state['active']), (['lane:gpt:BILLING'], '수집 서버 GPT 줄이 다시 돌아요.', {}))
        self.assertEqual(len(send.sent), 3)

    def test_the_old_stop_reason_stays_until_the_new_one_is_told(self):
        # LOGIN_EXPIRED를 알린 뒤 BILLING으로 바뀌고 그 알림이 한 번 나가지 못한 채 줄이 다시 돌면, 옛 까닭이 장부에 남아 있어
        # 「다시 돌아요」가 간다. 옛 까닭은 새 까닭의 알림이 나간 것을 확인한 뒤에야 지운다(GPT collect-server-backend 3회차 GC2)
        send, state = Sender([(True, 'OK'), (False, 'HTTP_502')]), W.empty_state()
        state, _ = tick(state, doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED')), NOW, send)
        state, summary = tick(state, doc(base=NOW + MIN, lanes=with_lane('gpt', state='stopped', stop='BILLING')), NOW + MIN, send)
        self.assertEqual((summary['failed'], summary['sent']), ('HTTP_502', []))
        self.assertEqual(sorted(state['active']), ['lane:gpt:BILLING', 'lane:gpt:LOGIN_EXPIRED'], '새 알림이 나가지 못했으니 옛 까닭을 지우지 않는다')
        self.assertIsNotNone(state['active']['lane:gpt:LOGIN_EXPIRED']['notified'])
        self.assertIsNone(state['active']['lane:gpt:BILLING']['notified'])
        state, summary = tick(state, doc(base=NOW + 2 * MIN), NOW + 2 * MIN, send)
        self.assertEqual((summary['recovered'], send.sent[-1], state['active']), (['lane:gpt:LOGIN_EXPIRED'], '수집 서버 GPT 줄이 다시 돌아요.', {}))
        self.assertEqual(len(send.sent), 3, '멈춤 알림 · 나가지 못한 결제 알림 · 다시 돌아요')
        # 새 까닭을 다시 보내 나가면 그제야 옛 까닭을 지우고, 다시 돎은 새 까닭으로 한 번 간다
        send, state = Sender([(True, 'OK'), (False, 'HTTP_502')]), W.empty_state()
        state, _ = tick(state, doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED')), NOW, send)
        state, _ = tick(state, doc(base=NOW + MIN, lanes=with_lane('gpt', state='stopped', stop='BILLING')), NOW + MIN, send)
        state, summary = tick(state, doc(base=NOW + 2 * MIN, lanes=with_lane('gpt', state='stopped', stop='BILLING')), NOW + 2 * MIN, send)
        self.assertEqual((summary['sent'], sorted(state['active'])), (['lane:gpt:BILLING'], ['lane:gpt:BILLING']))
        state, summary = tick(state, doc(base=NOW + 3 * MIN), NOW + 3 * MIN, send)
        self.assertEqual((summary['recovered'], send.sent[-1], state['active']), (['lane:gpt:BILLING'], '수집 서버 GPT 줄이 다시 돌아요.', {}))
        self.assertEqual(len(send.sent), 4)
        # 문서를 못 읽는 회차에는 새 까닭도 판단하지 못하니 옛 까닭을 그대로 둔다
        send, state = Sender(), W.empty_state()
        state, _ = tick(state, doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED')), NOW, send)
        state, _ = tick(state, {'ok': True, 'body': '{깨짐'}, NOW + MIN, send)
        self.assertIn('lane:gpt:LOGIN_EXPIRED', state['active'])


class Outbox(unittest.TestCase):
    def test_three_failures_or_thirty_minutes_waiting_once_then_back(self):
        send, state = Sender(), W.empty_state()
        outbox = {'contest': box(), 'info': box(failures=2), 'content': box(pending=at(29))}
        state, _ = tick(state, doc(outbox=outbox), NOW, send)
        self.assertEqual(send.sent, [])
        outbox = {'contest': box(), 'info': box(failures=3), 'content': box(pending=at(31))}
        state, summary = tick(state, doc(outbox=outbox), NOW + MIN, send)
        self.assertEqual(sorted(summary['sent']), ['outbox:content', 'outbox:info'])
        self.assertEqual(len(send.sent), 1, '한 회차의 알림은 한 통으로 묶는다')
        self.assertIn('워크스페이스 정보 칸에 판을 올리지 못하고 있어요(실패 3번, 까닭 OUTBOX_FAILING)', send.sent[0])
        self.assertIn('워크스페이스 콘텐츠 소재 칸에 판을 올리지 못하고 있어요(실패 0번, 12-03 07:29부터 밀림, 까닭 OUTBOX_WAITING)', send.sent[0])
        state, _ = tick(state, doc(outbox={'info': box(failures=4), 'content': box(pending=at(40))}), NOW + 2 * MIN, send)
        self.assertEqual(len(send.sent), 1)
        state, summary = tick(state, doc(outbox={'info': box(), 'content': box(failures=3, pending=at(41))}), NOW + 3 * MIN, send)
        self.assertEqual((summary['sent'], summary['recovered']), ([], ['outbox:info']))
        self.assertEqual(send.sent[-1], '수집 서버가 워크스페이스 정보 칸에 판을 다시 올려요.')


class DocAlerts(unittest.TestCase):
    def alert(self, code, minutes_ago=2, detail='https://secret.example/card?id=1 김민지 kim@example.com'):
        return {'code': code, 'at': at(minutes_ago), 'detail': detail}

    def test_new_code_once_and_detail_never_sent(self):
        send, state = Sender(), W.empty_state()
        state, _ = tick(state, doc(alerts=[self.alert('GEMINI_DOC_UNREADABLE')]), NOW, send)
        self.assertEqual(send.sent, ['수집 서버가 알린 까닭 GEMINI_DOC_UNREADABLE(12-03 07:58).'])
        state, _ = tick(state, doc(alerts=[self.alert('GEMINI_DOC_UNREADABLE', 0), self.alert('GEMINI_DOC_UNREADABLE')]), NOW + MIN, send)
        self.assertEqual(len(send.sent), 1, '같은 코드는 목록에 있는 동안 한 번')
        state, summary = tick(state, doc(alerts=[]), NOW + 2 * MIN, send)
        self.assertEqual((len(send.sent), summary['recovered'], state['active']), (1, [], {}), '코드가 목록에서 빠지면 조용히 지운다')
        state, _ = tick(state, doc(alerts=[self.alert('GEMINI_DOC_UNREADABLE', -3)]), NOW + 3 * MIN, send)
        self.assertEqual(len(send.sent), 2, '다시 생기면 다시 한 번')

    def test_first_run_marks_codes_already_listed(self):
        send, state = Sender(), W.opened_state(NOW)
        state, summary = tick(state, doc(alerts=[self.alert('OLD_ONE', 30)]), NOW, send)
        self.assertEqual((send.sent, state['reopen']), ([], None))
        state, _ = tick(state, doc(alerts=[self.alert('OLD_ONE', 30), self.alert('NEW_ONE', 0)]), NOW + MIN, send)
        self.assertEqual(send.sent, ['수집 서버가 알린 까닭 NEW_ONE(12-03 08:00).'])

    def test_codes_born_after_a_start_without_a_document_are_still_sent(self):
        # 08:00에 문서 없이 켜고 08:05에 첫 문서가 오면, 켠 뒤(08:04)에 생긴 까닭은 보내고 켜기 전부터 있던 까닭만 조용히 적는다(GPT collect-server-backend GC4)
        send, state = Sender(), W.opened_state(NOW)
        state, summary = tick(state, {'ok': True, 'body': None}, NOW, send)
        self.assertEqual((send.sent, summary['read'], state['reopen']), ([], 'STATUS_MISSING', W.iso(NOW)), '문서가 없으면 첫 문서까지 기다린다')
        later = NOW + 5 * MIN
        value = doc(base=later, alerts=[self.alert('OLD_BEFORE_START', 30), {'code': 'NEW_AFTER_START', 'at': W.iso(NOW + 4 * MIN), 'detail': 'x'}])
        state, summary = tick(state, value, later, send)
        self.assertEqual(summary['sent'], ['alert:NEW_AFTER_START'])
        self.assertEqual(send.sent, ['수집 서버가 알린 까닭 NEW_AFTER_START(12-03 08:04).'])
        self.assertIsNone(state['reopen'])
        self.assertIsNotNone(state['active']['alert:OLD_BEFORE_START']['notified'], '켜기 전부터 있던 까닭은 알린 것으로 적어 둔다')

    def test_old_alerts_are_skipped_and_odd_codes_are_masked(self):
        send = Sender()
        tick(W.empty_state(), doc(alerts=[self.alert('YESTERDAY', 60 * 25), self.alert('see https://x.example/a b@c.d')]), NOW, send)
        self.assertEqual(send.sent, ['수집 서버가 알린 까닭 CODE_UNREADABLE(12-03 07:58).'])

    def test_a_stopped_lane_reason_is_not_sent_twice(self):
        # 수집 서버는 줄을 멈출 때 그 줄의 since를 at으로 단 알림을 함께 싣는다
        send = Sender()
        state, summary = tick(W.empty_state(), doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED', since=at(2)),
                                                   alerts=[self.alert('LOGIN_EXPIRED'), self.alert('PUSH_401')]), NOW, send)
        self.assertEqual(sorted(summary['sent']), ['alert:PUSH_401', 'lane:gpt:LOGIN_EXPIRED'])
        # since가 없는 멈춤은 코드만으로 견준다
        state, summary = tick(W.empty_state(), doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED'),
                                                   alerts=[self.alert('LOGIN_EXPIRED')]), NOW, Sender())
        self.assertEqual(summary['sent'], ['lane:gpt:LOGIN_EXPIRED'])

    def test_the_same_reason_from_another_lane_is_still_sent(self):
        # GPT 줄이 login-expired로 멈춰 있는 동안 Gemini 문서 읽기 줄은 idle인 채 login-expired를 alerts에 올린다 — 다른 장애라 따로 알린다(GPT collect-server-backend GC3)
        send = Sender()
        value = doc(lanes=with_lane('gpt', state='stopped', stop='login-expired', since=at(30)),
                    alerts=[self.alert('login-expired', 30), self.alert('login-expired', 2)])
        state, summary = tick(W.empty_state(), value, NOW, send)
        self.assertEqual(sorted(summary['sent']), ['alert:login-expired', 'lane:gpt:LOGIN_EXPIRED'])
        self.assertIn('수집 서버가 알린 까닭 login-expired(12-03 07:58).', send.sent[0])

    def test_a_stop_already_told_is_not_sent_again_when_the_lane_runs(self):
        # 수집 서버는 줄을 멈출 때 적은 알림을 줄이 다시 돈 뒤에도 문서에 남긴다. 그 멈춤은 이미 알렸으니 「다시 돌아요」만 간다(5회차 GM4)
        send, state = Sender(), W.empty_state()
        left = [self.alert('model-unavailable', 3)]
        state, _ = tick(state, doc(lanes=with_lane('muse', state='stopped', stop='model-unavailable', since=at(3)), alerts=left), NOW, send)
        state = json.loads(json.dumps(state))  # 회차 사이에는 장부 파일을 거친다
        state, summary = tick(state, doc(base=NOW + MIN, lanes=with_lane('muse'), alerts=left), NOW + MIN, send)
        self.assertEqual((summary['sent'], send.sent[1:]), ([], ['수집 서버 Muse 줄이 다시 돌아요.']))
        # 같은 코드라도 때가 다른 알림은 다른 장애라 그대로 보낸다(GC3)
        state, summary = tick(state, doc(base=NOW + 2 * MIN, alerts=[self.alert('model-unavailable', -1), *left]), NOW + 2 * MIN, send)
        self.assertEqual(send.sent[2:], ['수집 서버가 알린 까닭 model-unavailable(12-03 08:01).'])
        # 멈춤 알림이 나가지 못했으면 보낸 것으로 적지 않는다 — 줄이 다시 돌아도 문서 알림으로 간다
        send, state = Sender([(False, 'HTTP_502')]), W.empty_state()
        state, _ = tick(state, doc(lanes=with_lane('muse', state='stopped', stop='model-unavailable', since=at(3)), alerts=left), NOW, send)
        state, summary = tick(state, doc(base=NOW + MIN, lanes=with_lane('muse'), alerts=left), NOW + MIN, send)
        self.assertEqual(send.sent[1:], ['수집 서버가 알린 까닭 model-unavailable(12-03 07:57).'])


class Shape(unittest.TestCase):
    def test_broken_document_is_unreadable_once_and_freezes_the_rest(self):
        send, state = Sender(), W.empty_state()
        state, _ = tick(state, doc(lanes=with_lane('grok', state='stopped', stop='LOGIN_EXPIRED')), NOW, send)
        state, summary = tick(state, {'ok': True, 'body': '{깨짐'}, NOW + MIN, send)
        self.assertEqual(summary['read'], 'STATUS_JSON')
        self.assertEqual(send.sent[-1], '수집 상태 문서를 읽지 못했어요(까닭 STATUS_JSON). 다시 읽힐 때까지 수집 서버의 다른 알림은 판단하지 못해요.')
        state, summary = tick(state, read(doc(version=2)), NOW + 2 * MIN, send)
        self.assertEqual((summary['read'], len(send.sent)), ('STATUS_SHAPE', 2), '꼴이 틀린 동안 「못 읽음」은 한 번')
        self.assertIn('lane:grok:LOGIN_EXPIRED', state['active'])
        state, summary = tick(state, doc(base=NOW + 3 * MIN, lanes=with_lane('grok', state='stopped', stop='LOGIN_EXPIRED')), NOW + 3 * MIN, send)
        self.assertEqual((send.sent[-1], summary['sent']), ('수집 상태 문서를 다시 읽어요.', []))

    def test_shapes(self):
        good = doc()
        self.assertIsNotNone(W.parse_status(json.dumps({**good, 'later': {'x': 1}}))[0], '모르는 칸이 더 있는 것은 괜찮다')
        broken = []
        for change in ({'lanes': {'claude': lane()}}, {'lanes': {'gpt': {'state': 'paused', 'job': None, 'since': None, 'stopReason': None}}},
                       {'lanes': {'gpt': {'state': 'idle'}}}, {'generatedAt': '어제'}, {'generatedAt': '2026-12-03T08:00:00'},
                       {'alerts': {}}, {'alerts': [{'code': 'X', 'at': at(1)}]}, {'outbox': {'info': box(failures=-1)}},
                       {'outbox': {'mail': box()}}, {'screen': {'pendingJudge': '3', 'lastRunAt': None}}, {'quotas': []},
                       {'jobs': [{'id': 'a'}]}):
            broken.append({**good, **change})
        broken.append({key: value for key, value in good.items() if key != 'jobs'})
        broken.append([good])
        job = {'id': 'contest-gpt', 'section': 'contest', 'who': 'gpt', 'scheduledAt': at(60), 'deadlineAt': at(10), 'startedAt': None,
               'finishedAt': None, 'result': 'pending', 'newCards': 0, 'code': None}
        self.assertIsNotNone(W.parse_status(json.dumps({**good, 'jobs': [job]}))[0])
        # section이 배열 · 객체여도 회차가 죽지 않고 「못 읽음」이다(GPT collect-server-backend GC6)
        for change in ({'result': 'done'}, {'who': 'claude'}, {'section': 'mail'}, {'section': ['contest']}, {'section': {'contest': 1}},
                       {'newCards': -1}, {'newCards': True}, {'deadlineAt': None}, {'id': ''}):
            broken.append({**good, 'jobs': [{**job, **change}]})
        for value in broken:
            self.assertEqual(W.parse_status(json.dumps(value)), (None, 'STATUS_SHAPE'), json.dumps(value, ensure_ascii=False)[:160])
        self.assertEqual(W.parse_status(None), (None, 'STATUS_MISSING'))
        self.assertEqual(W.parse_status('{x'), (None, 'STATUS_JSON'))
        self.assertEqual(W.parse_status(' ' * (W.MAX_BODY + 1)), (None, 'STATUS_TOO_LARGE'))

    def test_times_that_cannot_become_utc_or_kst_are_unreadable_not_a_crash(self):
        # 0001-01-01T00:00:00+09:00은 UTC로, 9999-12-31T23:00:00Z는 KST로 바꿀 수 없다. 꼴은 맞아도 틀린 시각이라 회차가 죽지 않고
        # 「못 읽음」 한 번이 되고, 장부에 그런 시각이 남아 있어도 지운다(GPT collect-server-backend GE4)
        good = doc()
        for value in ('0001-01-01T00:00:00+09:00', '9999-12-31T23:00:00Z', '9999-12-31T23:59:59-09:00'):
            self.assertIsNone(W.parse_time(value), value)
            self.assertEqual(W.parse_status(json.dumps({**good, 'generatedAt': value})), (None, 'STATUS_SHAPE'), value)
        send = Sender()
        stopped = doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED', since='9999-12-31T23:00:00Z'))
        state, summary = tick(W.empty_state(), stopped, NOW, send)
        self.assertEqual(summary['read'], 'STATUS_SHAPE')
        self.assertEqual(send.sent, ['수집 상태 문서를 읽지 못했어요(까닭 STATUS_SHAPE). 다시 읽힐 때까지 수집 서버의 다른 알림은 판단하지 못해요.'])
        got = W.normalize({'version': 1, 'active': {'feed': {'since': '0001-01-01T00:00:00+09:00', 'cat': 'feed'}}, 'reopen': '9999-12-31T23:00:00Z'})
        self.assertEqual((got['active'], got['reopen']), ({}, None))


def job(ident, who='gpt', scheduled=None, deadline=None, started=True, finished=None, result='pending', code=None):
    return {'id': ident, 'section': 'contest', 'who': who, 'scheduledAt': W.iso(scheduled), 'deadlineAt': W.iso(deadline),
            'startedAt': W.iso(scheduled + MIN) if started else None, 'finishedAt': W.iso(finished) if finished else None,
            'result': result, 'newCards': 0, 'code': code}


class Digest(unittest.TestCase):
    def morning(self, judge=63, base=None):
        jobs = [
            job('contest-gpt', scheduled=kst(2, 10, 30), deadline=kst(2, 12, 30)),
            job('path-gpt', scheduled=kst(3, 2), deadline=kst(3, 3, 25), finished=kst(3, 2, 40), result='failed', code='TIMEOUT'),
            job('contest-gemini', who='gemini', scheduled=kst(2, 13), deadline=kst(2, 15, 25), started=False),
            job('content-grok', who='grok', scheduled=kst(3, 6, 30), deadline=kst(3, 7, 25), finished=kst(3, 6, 50), result='skipped'),
            job('ok-gpt', scheduled=kst(3, 1), deadline=kst(3, 3, 25), finished=kst(3, 1, 50), result='ok'),
            job('old-gpt', scheduled=kst(1, 10, 30), deadline=kst(1, 12, 30)),
            job('later-gpt', scheduled=kst(3, 8, 50), deadline=kst(3, 12, 30), finished=kst(3, 8, 55), result='failed'),
        ]
        # 기본 문서는 09:00 정각에 만들어진 것(base − 2분) — 아침 모음은 그날 09:00 뒤에 만들어진 문서로 마감한다
        return doc(base=base or kst(3, 9, 2), jobs=jobs, screen={'pendingJudge': judge, 'lastRunAt': None})

    def test_nine_oclock_one_message_with_ids_times_and_codes_only(self):
        send, state = Sender(), W.empty_state()
        state, summary = tick(state, self.morning(base=kst(3, 8, 59)), kst(3, 8, 59), send)
        self.assertEqual((send.sent, summary['digest']), ([], None), '09시 전에는 보내지 않는다')
        state, summary = tick(state, self.morning(), kst(3, 9, 2), send)
        self.assertEqual(summary['digest'], 'sent')
        self.assertEqual(send.sent, ['수집 서버 아침 점검(12월 3일)\n'
                                     '마감을 넘기거나 실패한 회차 3개: contest-gpt 12-02 10:30 NOT_FINISHED, path-gpt 12-03 02:00 TIMEOUT, '
                                     'content-grok 12-03 06:30 SKIPPED\n'
                                     'Gemini 태스크가 돌지 않은 회차 1개: contest-gemini 12-02 13:00 NOT_RUN\n'
                                     '판정을 기다리는 카드가 63장 쌓였어요.'])
        state, summary = tick(state, self.morning(), kst(3, 9, 3), send)
        self.assertEqual((len(send.sent), summary['digest']), (1, None), '하루 한 통')
        state, summary = tick(state, doc(base=kst(4, 9, 2)), kst(4, 9, 2), send)
        self.assertEqual((len(send.sent), summary['digest'], state['lastDigestDay']), (1, 'quiet', '2026-12-04'), '문제가 없으면 보내지 않는다')

    def test_the_digest_closes_on_a_document_made_after_nine(self):
        # 08:55 문서에는 문제가 없고 09:01 문서에 08:58 마감 회차의 실패가 처음 실린다. 09:00에 08:55 문서로 「조용함」을 적어 버리면
        # 그 실패가 아침 모음에서 빠진다 — 그날 09:00 뒤에 만들어진 문서를 읽은 뒤에 마감한다(GPT collect-server-backend GE1)
        quiet = {'pendingJudge': 0, 'lastRunAt': None}
        early = doc(base=kst(3, 8, 57), screen=quiet)
        edge = job('edge-gpt', scheduled=kst(3, 8, 30), deadline=kst(3, 8, 58), finished=kst(3, 8, 58), result='failed', code='TIMEOUT')
        late = doc(base=kst(3, 9, 3), jobs=[edge], screen=quiet)
        send, state = Sender(), W.empty_state()
        for minute in (0, 1):
            state, summary = tick(state, early, kst(3, 9, minute), send)
            self.assertEqual((summary['digest'], state['lastDigestDay'], send.sent), ('waiting', None, []), '09:00 전 문서뿐이면 기다린다')
        state, summary = tick(state, late, kst(3, 9, 2), send)
        self.assertEqual((summary['digest'], state['lastDigestDay']), ('sent', '2026-12-03'))
        self.assertEqual(send.sent, ['수집 서버 아침 점검(12월 3일)\n마감을 넘기거나 실패한 회차 1개: edge-gpt 12-03 08:30 TIMEOUT'])

    def test_without_a_document_after_nine_the_digest_goes_at_half_past_and_says_how_far_it_saw(self):
        # 수집 서버가 08:55 뒤로 소식을 올리지 않으면 09:30까지 기다렸다가 가진 문서로 보내고, 어느 소식까지 봤는지 첫 줄에 적는다.
        # 그 문서가 만들어진 뒤에 마감된 회차는 그 문서가 모르니 판단하지 않는다. 문제가 없어 보여도 점검을 다 하지 못했으니 보낸다
        quiet = {'pendingJudge': 0, 'lastRunAt': None}
        jobs = [job('seen-gpt', scheduled=kst(3, 2), deadline=kst(3, 3, 25), finished=kst(3, 2, 40), result='failed', code='TIMEOUT'),
                job('unseen-gpt', scheduled=kst(3, 8, 30), deadline=kst(3, 8, 58))]
        stuck = doc(base=kst(3, 8, 57), jobs=jobs, screen=quiet)
        send, state = Sender(), W.empty_state()
        for minute in (0, 10, 29):
            state, summary = tick(state, stuck, kst(3, 9, minute), send)
            self.assertEqual((summary['digest'], state['lastDigestDay']), ('waiting', None), minute)
        state, summary = tick(state, stuck, kst(3, 9, 30), send)
        self.assertEqual((summary['digest'], state['lastDigestDay']), ('sent', '2026-12-03'))
        self.assertEqual(send.sent[-1], '수집 서버 아침 점검(12월 3일)\n'
                                        '09:00 뒤 수집 상태 소식이 오지 않아 12-03 08:55 소식까지만 봤어요.\n'
                                        '마감을 넘기거나 실패한 회차 1개: seen-gpt 12-03 02:00 TIMEOUT')
        send = Sender()
        state, summary = tick(W.empty_state(), doc(base=kst(3, 8, 57), screen=quiet), kst(3, 9, 30), send)
        self.assertEqual((summary['digest'], send.sent[-1]),
                         ('sent', '수집 서버 아침 점검(12월 3일)\n09:00 뒤 수집 상태 소식이 오지 않아 12-03 08:55 소식까지만 봤어요.'))

    def test_quiet_morning_sends_nothing(self):
        value = doc(base=kst(3, 9, 2), jobs=[job('ok-gpt', scheduled=kst(3, 1), deadline=kst(3, 3, 25), finished=kst(3, 1, 50), result='ok')],
                    screen={'pendingJudge': 50, 'lastRunAt': None})
        send = Sender()
        state, summary = tick(W.empty_state(), value, kst(3, 9, 2), send)
        self.assertEqual((send.sent, summary['digest'], state['lastDigestDay']), ([], 'quiet', '2026-12-03'))

    def test_failed_digest_is_retried_and_odd_ids_are_masked(self):
        value = self.morning()
        value['jobs'][0]['id'] = 'https://evil.example/x'
        value['jobs'][1]['code'] = 'timeout at bake1@example.com'
        send, state = Sender([(False, 'URLERROR')]), W.empty_state()
        state, summary = tick(state, value, kst(3, 9, 2), send)
        self.assertEqual((summary['digest'], summary['failed'], state['lastDigestDay']), ('failed', 'URLERROR', None))
        state, summary = tick(state, value, kst(3, 9, 3), send)
        self.assertEqual(summary['digest'], 'sent')
        self.assertIn('(이름 꼴 다름) 12-02 10:30 NOT_FINISHED', send.sent[-1])
        self.assertIn('path-gpt 12-03 02:00 CODE_UNREADABLE', send.sent[-1])
        self.assertNotRegex(send.sent[-1], r'https?:|@|bake1|evil')

    def test_a_late_retry_keeps_the_window_ending_at_nine(self):
        # 전날 09:05 마감 회차가 실패했고 09:00 발송이 실패해 09:10에 다시 보내도 그 회차가 빠지지 않는다.
        # 그날 09:00 뒤에 마감된 회차는 다음 날 아침 모음에 들어간다(GPT collect-server-backend GC5)
        jobs = [job('early-gpt', scheduled=kst(2, 8), deadline=kst(2, 9, 5), finished=kst(2, 8, 50), result='failed', code='TIMEOUT'),
                job('after-nine', scheduled=kst(3, 8, 30), deadline=kst(3, 9, 5), finished=kst(3, 8, 40), result='failed', code='FORMAT')]
        quiet = {'pendingJudge': 0, 'lastRunAt': None}
        send, state = Sender([(False, 'URLERROR')]), W.empty_state()
        state, summary = tick(state, doc(base=kst(3, 9, 2), jobs=jobs, screen=quiet), kst(3, 9, 2), send)
        self.assertEqual((summary['digest'], state['lastDigestDay']), ('failed', None))
        state, summary = tick(state, doc(base=kst(3, 9, 10), jobs=jobs, screen=quiet), kst(3, 9, 10), send)
        self.assertEqual((summary['digest'], state['lastDigestDay']), ('sent', '2026-12-03'))
        self.assertEqual(send.sent[-1], '수집 서버 아침 점검(12월 3일)\n마감을 넘기거나 실패한 회차 1개: early-gpt 12-02 08:00 TIMEOUT')
        state, summary = tick(state, doc(base=kst(4, 9, 2), jobs=jobs, screen=quiet), kst(4, 9, 2), send)
        self.assertEqual(summary['digest'], 'sent')
        self.assertEqual(send.sent[-1], '수집 서버 아침 점검(12월 4일)\n마감을 넘기거나 실패한 회차 1개: after-nine 12-03 08:30 FORMAT')

    def test_install_day_afternoon_skips_that_days_digest(self):
        send, state = Sender(), W.opened_state(kst(3, 15))
        state, summary = tick(state, self.morning(base=kst(3, 15)), kst(3, 15), send)
        self.assertEqual((send.sent, summary['digest']), ([], None))
        state, summary = tick(state, doc(base=kst(4, 9, 2), jobs=self.morning()['jobs'][:1]), kst(4, 9, 2), send)
        self.assertEqual(summary['digest'], 'quiet', '하루가 지나 마감 넘긴 회차가 24시간 밖이면 조용하다')
        self.assertEqual(W.opened_state(kst(3, 8))['lastDigestDay'], None, '09시 전에 켜면 그날 아침 모음이 간다')


class Sending(unittest.TestCase):
    def test_failed_send_is_not_recorded_and_retried(self):
        send, state = Sender([(False, 'HTTP_502')]), W.empty_state()
        stopped = doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED'))
        state, summary = tick(state, stopped, NOW, send)
        self.assertEqual((summary['failed'], summary['sent'], state['active']['lane:gpt:LOGIN_EXPIRED']['notified']), ('HTTP_502', [], None))
        self.assertEqual(state['lastFailure']['code'], 'HTTP_502')
        state, summary = tick(state, stopped, NOW + MIN, send)
        self.assertEqual((summary['sent'], len(send.sent), state['lastFailure']), (['lane:gpt:LOGIN_EXPIRED'], 2, None))

    def many_codes(self):
        codes = [f'C{i:03d}_' + 'X' * 43 for i in range(100)]
        self.assertEqual({len(code) for code in codes}, {48})
        value = doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED'), alerts=[{'code': code, 'at': at(2), 'detail': ''} for code in codes])
        return value, {'lane:gpt:LOGIN_EXPIRED', *('alert:' + code for code in codes)}

    def test_long_alerts_are_split_by_line_under_the_telegram_limit(self):
        # 48자 코드 100개가 한 회차에 새로 생기면 묶은 글이 7,000자를 넘는다. 텔레그램은 4,096자를 넘는 글을 거절하니
        # 줄을 자르지 않고 줄 단위로 나눠 보내고, 모두 장부에 적는다(GPT collect-server-backend GE3)
        value, keys = self.many_codes()
        send, state = Sender(), W.empty_state()
        state, summary = tick(state, value, NOW, send)
        self.assertIsNone(summary['failed'])
        self.assertGreater(len(send.sent), 1)
        self.assertTrue(all(telegram_width(text) <= 4096 for text in send.sent), [telegram_width(text) for text in send.sent])
        lines = '\n'.join(send.sent).split('\n')
        self.assertEqual(len(lines), 101, '줄은 자르거나 겹치지 않는다')
        self.assertTrue(lines[0].startswith('수집 서버 GPT 줄이 로그인이 풀려 멈췄어요'), '줄 멈춤이 맨 앞 통에 든다')
        self.assertEqual(set(summary['sent']), keys)
        self.assertTrue(all(entry['notified'] for entry in state['active'].values()))

    def test_only_the_batches_that_went_out_are_recorded(self):
        # 둘째 통이 실패하면 첫 통에 든 것만 알린 것으로 적고, 남은 것만 다음 회차에 다시 보낸다
        value, keys = self.many_codes()
        send, state = Sender([(True, 'OK'), (False, 'HTTP_502')]), W.empty_state()
        state, summary = tick(state, value, NOW, send)
        first = set(summary['sent'])
        self.assertEqual(summary['failed'], 'HTTP_502')
        self.assertIn('lane:gpt:LOGIN_EXPIRED', first)
        self.assertTrue(0 < len(first) < len(keys))
        self.assertEqual({key for key, entry in state['active'].items() if entry['notified']}, first)
        state, summary = tick(state, value, NOW + MIN, send)
        self.assertEqual((summary['failed'], set(summary['sent']), len(send.sent)), (None, keys - first, 3))

    def test_a_send_that_raises_is_a_failure_not_a_crash(self):
        def boom(text):
            raise ConnectionResetError('x')
        state, summary = tick(W.empty_state(), doc(lanes=with_lane('gpt', state='stopped', stop='BILLING')), NOW, boom)
        self.assertEqual(summary['failed'], 'CONNECTIONRESETERROR')

    def test_ledger_holds_keys_codes_and_times_only(self):
        state, _ = tick(W.empty_state(), doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED bake1@example.com'),
                                             alerts=[{'code': 'X1', 'at': at(1), 'detail': '비밀 https://x.example'}]), NOW, Sender())
        text = json.dumps(state, ensure_ascii=False)
        self.assertNotRegex(text, r'bake1|https?:|비밀')
        self.assertEqual(sorted(state['active']), ['alert:X1', 'lane:gpt:LOGIN_EXPIRED'])

    def test_normalize_drops_odd_rows(self):
        got = W.normalize({'version': 1, 'active': {'lane:gpt:LOGIN_EXPIRED': {'since': at(1), 'notified': at(1), 'code': 'LOGIN_EXPIRED', 'cat': 'lane', 'recover': True},
                                                    '../x': {'since': at(1), 'cat': 'lane'}, 'feed': {'since': '어제', 'cat': 'feed'},
                                                    'db': {'since': at(1), 'cat': 'nope'}}, 'toldAlerts': 'x', 'lastDigestDay': '12월'})
        self.assertEqual((list(got['active']), got['toldAlerts']), (['lane:gpt:LOGIN_EXPIRED'], []))
        self.assertIsNone(got['lastDigestDay'])
        self.assertEqual(W.normalize('x'), W.empty_state())
        # 열쇠와 cat이 맞지 않는 항목은 걸러 낸다 — 남겨 두면 정상 문서에서도 회차가 죽고, 장부가 그대로라 다음 회차도 죽는다(5회차 GM5)
        odd = {'version': 1, 'active': {'feed': {'since': at(1), 'notified': at(1), 'cat': 'lane'}, 'lane:gpt:QUOTA': {'since': at(1), 'cat': 'feed'}}}
        self.assertEqual(W.normalize(odd)['active'], {})
        self.assertEqual(tick(odd, doc(), NOW, Sender())[1]['read'], 'ok')


def make_db(folder, docs):
    db = os.path.join(folder, 'company.sqlite')
    writer = sqlite3.connect(db)
    writer.execute('PRAGMA journal_mode=WAL')
    writer.execute('CREATE TABLE documents (kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id))')
    writer.execute('CREATE TABLE credentials (id TEXT PRIMARY KEY, ciphertext TEXT NOT NULL)')
    writer.execute("INSERT INTO credentials VALUES ('x','비밀')")
    for kind, ident, body in docs:
        writer.execute('INSERT INTO documents VALUES (?,?,?)', (kind, ident, json.dumps(body, ensure_ascii=False)))
    writer.commit()
    return db, writer


def docker(mount, running=True):
    payload = json.dumps([{'State': {'Running': running}, 'Mounts': [{'Destination': '/other', 'Source': '/x'}, {'Destination': '/data', 'Source': mount}]}])
    return lambda args, **kw: subprocess.CompletedProcess(args, 0, payload, '')


def temp_folder(case, prefix):
    """시험이 끝나면 지우는 임시 폴더(tearDown 뒤에 돈다 — DB 연결을 닫은 다음). GPT collect-server-backend GD10"""
    folder = tempfile.mkdtemp(prefix=prefix)
    case.addCleanup(shutil.rmtree, folder)
    return folder


class ReadStatus(unittest.TestCase):
    def setUp(self):
        self.folder = temp_folder(self, 'collect-watch-db-')
        self.db, self.writer = make_db(self.folder, [
            ('collectedStatus', 'server', doc()),
            ('collectedStatus', 'other', {'x': 1}),
            ('collectedItems', 'contest', {'rows': [{'url': 'https://secret.example/card'}]}),
            ('clientProjects', 'a', {'contact': 'kim@example.com'}),
        ])

    def tearDown(self):
        self.writer.close()

    def test_reads_only_the_status_document(self):
        got = W.read_status(run=docker(self.folder))
        self.assertTrue(got['ok'], got)
        self.assertEqual(json.loads(got['body']), doc())
        self.assertNotRegex(json.dumps(got, ensure_ascii=False), r'secret|kim@|비밀')

    def test_missing_document_is_none_and_app_or_db_trouble_is_a_code(self):
        self.writer.execute("DELETE FROM documents WHERE kind='collectedStatus' AND id='server'")
        self.writer.commit()
        self.assertEqual(W.read_status(run=docker(self.folder)), {'ok': True, 'body': None})
        self.assertEqual(W.read_status(run=docker(self.folder, running=False)), {'ok': False, 'code': 'APP_NOT_RUNNING'})
        self.assertEqual(W.read_status(run=lambda a, **k: subprocess.CompletedProcess(a, 0, '{깨짐', '')), {'ok': False, 'code': 'DOCKER_INSPECT_INVALID'})
        self.assertEqual(W.read_status(run=docker('relative/path')), {'ok': False, 'code': 'DATA_MOUNT_MISSING'})
        self.assertEqual(W.read_status(run=docker(self.folder), exists=lambda p: not p.endswith('-wal')), {'ok': False, 'code': 'DB_NOT_OPEN_BY_APP'})

        def boom(args, **kw):
            raise subprocess.TimeoutExpired(args, 20)
        self.assertEqual(W.read_status(run=boom), {'ok': False, 'code': 'DOCKER_INSPECT_FAILED'})

    def test_read_does_not_write(self):
        before = os.path.getmtime(self.db), os.path.getsize(self.db)
        W.read_status(run=docker(self.folder))
        self.assertEqual(before, (os.path.getmtime(self.db), os.path.getsize(self.db)))
        self.assertEqual(self.writer.execute('SELECT COUNT(*) FROM documents').fetchone()[0], 4)

    def test_schema_drift_is_a_read_failure(self):
        folder = temp_folder(self, 'collect-watch-db2-')
        writer = sqlite3.connect(os.path.join(folder, 'company.sqlite'))
        writer.execute('PRAGMA journal_mode=WAL')
        writer.execute('CREATE TABLE other (x TEXT)')
        writer.commit()
        try:
            self.assertEqual(W.read_status(run=docker(folder)), {'ok': False, 'code': 'DB_READ_FAILED'})
        finally:
            writer.close()


class FakeResponse:
    def __init__(self, body):
        self.body = body

    def read(self, n=-1):
        return self.body

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class SendTelegram(unittest.TestCase):
    def test_silent_without_preview_and_codes_hide_the_token(self):
        seen = []

        def ok(request, timeout):
            seen.append((request.full_url, json.loads(request.data.decode('utf-8')), timeout))
            return FakeResponse(b'{"ok": true}')
        config = {'token': TOKEN, 'chat': '6017495834'}
        self.assertEqual(W.send_telegram(config, '글', opener=ok), (True, 'OK'))
        url, body, timeout = seen[0]
        self.assertEqual(body, {'chat_id': '6017495834', 'text': '글', 'disable_notification': True, 'link_preview_options': {'is_disabled': True}})
        self.assertTrue(url.endswith('/sendMessage'))

        def http_error(request, timeout):
            raise urllib.error.HTTPError(request.full_url, 401, 'no', {}, io.BytesIO(b''))

        def network(request, timeout):
            raise urllib.error.URLError('down ' + TOKEN)
        self.assertEqual(W.send_telegram(config, '글', opener=http_error), (False, 'HTTP_401'))
        ok_flag, code = W.send_telegram(config, '글', opener=network)
        self.assertEqual((ok_flag, code), (False, 'URLERROR'))
        self.assertEqual(W.send_telegram(config, '글', opener=lambda r, timeout: FakeResponse(b'{"ok": false}')), (False, 'TELEGRAM_NOT_OK'))

    def test_redirects_are_refused(self):
        self.assertIsNone(W._NoRedirect().redirect_request(None, None, 302, 'x', {}, 'https://elsewhere.example'))

    def test_config_is_the_pulse_alert_file_read_only(self):
        folder = temp_folder(self, 'collect-watch-cfg-')
        path = os.path.join(folder, 'telegram.env')
        with open(path, 'w', encoding='utf-8') as handle:
            handle.write(f'# 주석\nTELEGRAM_BOT_TOKEN={TOKEN}\nTELEGRAM_CHAT_ID=6017495834\n')
        self.assertEqual(W.read_config(path), {'token': TOKEN, 'chat': '6017495834'})
        with open(path, 'w', encoding='utf-8') as handle:
            handle.write('TELEGRAM_BOT_TOKEN=abc\nTELEGRAM_CHAT_ID=6017495834\n')
        with self.assertRaises(ValueError) as caught:
            W.read_config(path)
        self.assertEqual(str(caught.exception), 'CONFIG_TOKEN_INVALID')
        with self.assertRaises(ValueError) as caught:
            W.read_config(os.path.join(folder, 'none.env'))
        self.assertEqual(str(caught.exception), 'CONFIG_MISSING')


class Main(unittest.TestCase):
    def setUp(self):
        self.dir = temp_folder(self, 'collect-watch-state-')
        self.state_dir = os.path.join(self.dir, 'state')
        self.config = os.path.join(self.dir, 'telegram.env')
        with open(self.config, 'w', encoding='utf-8') as handle:
            handle.write(f'TELEGRAM_BOT_TOKEN={TOKEN}\nTELEGRAM_CHAT_ID=6017495834\n')
        self.sent = []
        self.value = doc(lanes=with_lane('gpt', state='stopped', stop='LOGIN_EXPIRED'), alerts=[{'code': 'OLD_ONE', 'at': at(30), 'detail': ''}])

    def run_main(self, argv, value=None, now=NOW):
        def sender(config, text):
            self.assertEqual(config['token'], TOKEN)
            self.sent.append(text)
            return True, 'OK'
        out = io.StringIO()
        old = sys.stdout
        sys.stdout = out
        try:
            code = W.main(argv, state_dir=self.state_dir, config_path=self.config, reader=lambda: read(value if value is not None else self.value),
                          sender=sender, clock=lambda: now)
        finally:
            sys.stdout = old
        return code, [json.loads(line) for line in out.getvalue().splitlines() if line.strip()]

    def test_first_run_reopens_then_quiet_runs_print_nothing(self):
        code, lines = self.run_main([])
        self.assertEqual((code, lines[0]['event'], lines[0]['was']), (0, 'SYNK_COLLECT_WATCH_STATE_REOPENING', 'none'))
        self.assertEqual(lines[-1]['sent'], ['lane:gpt:LOGIN_EXPIRED'])
        self.assertEqual(len(self.sent), 1, '처음 켤 때 문서에 이미 있던 alerts 코드는 보내지 않는다')
        code, lines = self.run_main([], now=NOW + MIN)
        self.assertEqual((code, lines, len(self.sent)), (0, [], 1))
        with open(os.path.join(self.state_dir, 'latest.json'), encoding='utf-8') as handle:
            latest = json.load(handle)
        self.assertEqual(sorted(latest['active']), ['alert:OLD_ONE', 'lane:gpt:LOGIN_EXPIRED'])
        if os.name != 'nt':
            self.assertEqual(os.stat(os.path.join(self.state_dir, 'state.json')).st_mode & 0o777, 0o600)
            self.assertEqual(os.stat(self.state_dir).st_mode & 0o777, 0o700)

    def test_broken_ledger_reopens(self):
        self.run_main([])
        for shape in ('{깨짐', '[]', '{"version": 1, "active": []}', 'null'):
            with open(os.path.join(self.state_dir, 'state.json'), 'w', encoding='utf-8') as handle:
                handle.write(shape)
            code, lines = self.run_main([], now=NOW + MIN)
            self.assertEqual((lines[0]['event'], lines[0]['was']), ('SYNK_COLLECT_WATCH_STATE_REOPENING', 'BROKEN'), shape)

    def test_dry_run_and_status_do_not_write(self):
        code, lines = self.run_main(['--dry-run'])
        self.assertEqual((code, lines[-1]['event'], lines[-1]['state']), (0, 'SYNK_COLLECT_WATCH_DRY_RUN', 'none'))
        self.assertEqual(len(lines[-1]['wouldSend']), 1)
        self.assertIn('LOGIN_EXPIRED', lines[-1]['wouldSend'][0])
        self.assertEqual(self.sent, [])
        self.assertFalse(os.path.exists(self.state_dir))
        code, lines = self.run_main(['--status'])
        self.assertEqual(lines[-1], {'event': 'SYNK_COLLECT_WATCH_STATUS', 'state': 'none'})
        self.assertFalse(os.path.exists(self.state_dir))

    def test_test_message_missing_config_and_usage(self):
        code, lines = self.run_main(['--test'])
        self.assertEqual((code, self.sent, lines[-1]['ok']), (0, [W.TEST_TEXT], True))
        os.remove(self.config)
        self.sent.clear()
        code, lines = self.run_main([])
        self.assertEqual((code, lines[-1], self.sent), (1, {'event': 'SYNK_COLLECT_WATCH_CONFIG', 'code': 'CONFIG_MISSING'}, []))
        for argv in (['--모름'], ['--dry-run', '--test']):
            self.assertEqual(self.run_main(argv)[0], 2)


class UnitFiles(unittest.TestCase):
    def test_service_runs_the_installed_script_and_timer_every_minute(self):
        service = (HERE / 'synk-collect-watch.service').read_text(encoding='utf-8')
        timer = (HERE / 'synk-collect-watch.timer').read_text(encoding='utf-8')
        self.assertIn('ExecStart=/usr/bin/python3 -I /opt/synk-collect-watch/watch.py\n', service)
        self.assertIn('Type=oneshot', service)
        self.assertIn('StateDirectory=synk-collect-watch', service)
        self.assertNotRegex(service, r'(?i)backup|restore|deploy|release|rearm|disarm|maintenance', '여유 공간 도구 · 배포 관문의 「바쁜 서비스」 이름과 겹치지 않게')
        self.assertIn('OnCalendar=*-*-* *:*:40', timer)
        self.assertIn('Unit=synk-collect-watch.service', timer)
        self.assertEqual(W.CONFIG, '/etc/synk-pulse-request-alert/telegram.env')
        self.assertEqual(W.STATE_DIR, '/var/lib/synk-collect-watch')

    def test_status_names_match_the_workspace(self):
        source = (HERE.parent.parent / 'docs' / '마케팅' / '온라인마케팅지도' / 'engagement' / 'company' / 'collected.mjs').read_text(encoding='utf-8')

        def listed(name):
            found = __import__('re').search(r'export const ' + name + r"=Object\.freeze\(\[([^\]]*)\]\)", source)
            self.assertIsNotNone(found, name)
            return tuple(__import__('re').findall(r"'([a-z]+)'", found.group(1)))
        self.assertEqual(listed('COLLECTED_LANES'), W.LANES)
        self.assertEqual(listed('COLLECTED_LANE_STATES'), W.LANE_STATES)
        self.assertEqual(listed('COLLECTED_WHO'), W.WHO)
        self.assertEqual(listed('COLLECTED_RESULTS'), W.RESULTS)
        self.assertEqual(listed('COLLECTED_SECTIONS'), tuple(W.SECTIONS))
        self.assertIn("status:'collectedStatus'", source)
        self.assertIn("const STATUS_ID='server'", source)


if __name__ == '__main__':
    unittest.main(verbosity=1)

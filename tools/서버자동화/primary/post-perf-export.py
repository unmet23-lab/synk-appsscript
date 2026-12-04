#!/usr/bin/env python3
# 주 노드(synk-company-1)에서 게시 성과 스냅샷을 만들어 예비 노드(synk-company-2)의 synk-ops-ingest로 한 방향으로 보낸다.
# 꼴은 tools/lib/게시성과읽기.cjs의 파이썬과 같다(같은 칸 · 같은 자르기 · 인증값 표 안 읽음). 게시성과.js가 쓰는 범위(45일 · 채널마다 80편).
# 회사 DB는 mode=ro · PRAGMA query_only=ON으로만 연다. 운영 쓰기 · 서비스 조작 0. 표준 라이브러리만 쓴다.
#
#   python3 /opt/synk-ops-primary/post-perf-export.py            만들고 보낸다(systemd synk-ops-post-perf-export.service)
#   python3 /opt/synk-ops-primary/post-perf-export.py --출력만     만든 JSON을 표준 출력으로만 낸다(보내지 않음, 점검용)
#
# 보내기: /etc/synk-ops-primary/standby_ingest_key(0600) + 고정 호스트 키(/etc/synk-ops-primary/known_hosts)로 synk-ops-ingest@34.47.95.47(자동화 노드 synk-auto-1 고정 공인 주소, SYNK_OPS_STANDBY로 바꿀 수 있다).
# 받는 쪽은 forced-command(스냅샷받기.sh)라 명령을 고를 수 없다.
import datetime
import json
import os
import sqlite3
import subprocess
import sys
import urllib.request

DAYS = 45
PER = 80
TITLE_MAX = 200
POST_TITLE_MAX = 1000
PLATS = ["youtube", "instagram", "facebook", "tiktok", "telegram", "xiaohongshu", "threads", "rutube", "douyin", "linkedin", "tistory", "vk", "naver-blog"]
CONTAINER = "synk-company-company-1"
ETC = os.environ.get("SYNK_OPS_PRIMARY_ETC", "/etc/synk-ops-primary")
STANDBY = os.environ.get("SYNK_OPS_STANDBY", "34.47.95.47")
MAX_BYTES = 20 * 1024 * 1024


def meta(p):
    try:
        req = urllib.request.Request("http://metadata.google.internal/computeMetadata/v1/" + p, headers={"Metadata-Flavor": "Google"})
        return urllib.request.urlopen(req, timeout=3).read(200).decode()
    except Exception:
        return None


def code(v, n=80):
    return v if isinstance(v, str) and 0 < len(v) <= n and all(c.isalnum() or c in "_.:-" for c in v) else None


def when(v):
    try:
        d = datetime.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        return d.astimezone(datetime.timezone.utc).isoformat().replace("+00:00", "Z") if d.tzinfo else None
    except Exception:
        return None


def ms(v):
    w = when(v)
    return int(datetime.datetime.fromisoformat(w.replace("Z", "+00:00")).timestamp() * 1000) if w else None


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and v >= 0 else None


def text(v, n):
    return str(v)[:n].encode("utf-8", "replace").decode("utf-8") if isinstance(v, str) else None


def plain(d):
    if not isinstance(d, dict):
        return None
    return {k: v for k, v in d.items() if isinstance(k, str) and len(k) <= 40 and (v is None or isinstance(v, (bool, int, float)) or (isinstance(v, str) and len(v) <= 120))}


def build():
    now = datetime.datetime.now(datetime.timezone.utc)
    out = {"checkedAt": now.isoformat().replace("+00:00", "Z"), "instanceId": meta("instance/id"), "project": meta("project/project-id"), "appRunning": False}
    try:
        info = json.loads(subprocess.run(["docker", "inspect", CONTAINER], capture_output=True, text=True, timeout=15).stdout or "[]")
    except Exception:
        info = []
    app = info[0] if info else None
    mount = next((m.get("Source") for m in (app or {}).get("Mounts", []) if m.get("Destination") == "/data"), None)
    if not (app and app.get("State", {}).get("Running") is True and mount):
        return out
    db = sqlite3.connect("file:" + mount + "/company.sqlite?mode=ro", uri=True, timeout=5)
    try:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")

        def rows(kind):
            return [dict(json.loads(body), _id=key) for key, body in db.execute("SELECT id,body FROM documents WHERE kind=?", (kind,))]

        chans = [c for c in rows("channels") if c.get("active") is not False and not c.get("hidden") and c.get("platform") in PLATS]
        ids = {c["_id"] for c in chans}
        out["channels"] = [{
            "id": c["_id"], "platform": c["platform"], "name": text(c.get("displayName"), 80), "handle": text(c.get("handle"), 80),
            "url": text(c.get("canonicalUrl"), 200), "externalId": code(c.get("externalId"), 80), "status": code(c.get("status")),
            "lastSuccessAt": when(c.get("lastSuccessAt")), "ownerAuthorized": (c.get("coverage") or {}).get("ownerAuthorized") is True,
            "warnings": [w[:200] for w in (c.get("warnings") or []) if isinstance(w, str)][:6],
        } for c in chans]
        entries = []
        for e in rows("postPerformanceEntries"):
            if e.get("channelId") not in ids or e.get("active") is False or not when(e.get("publishedAt")):
                continue
            points = []
            for p in (e.get("checkpoints") or [])[:6]:
                if not isinstance(p, dict):
                    continue
                point = {k: p.get(k) for k in ("hours", "status", "dueAt", "closesAt", "observedAt", "recordedAt", "source", "timing", "measurementWindowMissed")}
                point["metrics"] = {k: num(v) for k, v in (p.get("metrics") or {}).items() if code(k, 40)}
                point["metricProvenance"] = {k: plain(v) for k, v in (p.get("metricProvenance") or {}).items() if code(k, 40) and isinstance(v, dict)}
                if isinstance(p.get("window"), dict):
                    point["window"] = {k: p["window"].get(k) for k in ("status", "dueAt", "fetchedAt", "lastErrorCode")}
                points.append(point)
            entries.append({
                "id": e["_id"], "channelId": e["channelId"], "platform": code(e.get("platform")), "url": text(e.get("url"), 300),
                "postIdentity": text(e.get("postIdentity"), 200), "publishedAt": when(e["publishedAt"]), "publicationFormat": code(e.get("publicationFormat")),
                "origin": code(e.get("origin")), "createdAt": when(e.get("createdAt")), "title": text(e.get("title"), TITLE_MAX), "checkpoints": points,
            })
        out["entries"] = entries
        posts = [p for p in rows("posts") if p.get("channelId") in ids and not p.get("unavailableAt") and when(p.get("publishedAt"))]
        posts.sort(key=lambda p: ms(p["publishedAt"]), reverse=True)
        kept, count = [], {}
        for p in posts:
            n = count.get(p["channelId"], 0)
            if n >= PER:
                continue
            count[p["channelId"]] = n + 1
            kept.append({
                "id": p["_id"], "channelId": p["channelId"], "externalId": text(p.get("externalId"), 120), "url": text(p.get("url"), 300),
                "publishedAt": when(p["publishedAt"]), "publicationFormat": code(p.get("publicationFormat")), "title": text(p.get("title"), POST_TITLE_MAX),
                "urlFromAttachment": p.get("urlFromAttachment") is True,
            })
        out["posts"] = kept
        post_ids = {p["id"] for p in kept}
        since = (now - datetime.timedelta(days=DAYS)).isoformat().replace("+00:00", "Z")
        snaps = []
        for _key, body in db.execute("SELECT id,body FROM documents WHERE kind='snapshots' AND julianday(json_extract(body,'$.checkedAt'))>=julianday(?)", (since,)):
            s = json.loads(body)
            if s.get("postId") not in post_ids:
                continue
            t = ms(s.get("checkedAt"))
            if t is None:
                continue
            snaps.append([s["postId"], t] + [num(s.get(k)) for k in ("views", "likes", "comments", "shares", "saves", "reach")])
        out["snapshots"] = snaps
        out["appRunning"] = True
    finally:
        db.rollback()
        db.close()
    return out


def push(body):
    key = os.path.join(ETC, "standby_ingest_key")
    known = os.path.join(ETC, "known_hosts")
    for f in (key, known):
        if not os.path.isfile(f):
            raise SystemExit("ERROR MISSING " + os.path.basename(f))
    cmd = ["ssh", "-i", key, "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "UserKnownHostsFile=" + known,
           # 전역 호스트 키 파일(/etc/ssh/ssh_known_hosts)은 보지 않는다 — 고정한 known_hosts 하나만 믿는다(GPT GB5).
           "-o", "GlobalKnownHostsFile=/dev/null",
           "-o", "IdentitiesOnly=yes", "-o", "CheckHostIP=no", "-o", "ConnectTimeout=15", "-T", "synk-ops-ingest@" + STANDBY, "snapshot"]
    r = subprocess.run(cmd, input=body, capture_output=True, timeout=120)
    tail = (r.stdout or b"").decode("utf-8", "replace").strip().splitlines()[-1:] + (r.stderr or b"").decode("utf-8", "replace").strip().splitlines()[-1:]
    # 받는 쪽 출력은 OK/ERROR 코드뿐이다. 그래도 짧게 자른다.
    print(("sent " if r.returncode == 0 else "push failed %s " % r.returncode) + " | ".join(t[:200] for t in tail))
    return r.returncode


def main(argv):
    out = build()
    if out.get("appRunning") is not True:
        print("ERROR APP_NOT_RUNNING", file=sys.stderr)
        return 2
    body = json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8", "replace")
    if len(body) > MAX_BYTES:
        print("ERROR TOO_LARGE", file=sys.stderr)
        return 4
    if "--출력만" in argv:
        sys.stdout.buffer.write(body + b"\n")
        return 0
    print("snapshot channels=%d entries=%d posts=%d snapshots=%d bytes=%d" % (len(out["channels"]), len(out["entries"]), len(out["posts"]), len(out["snapshots"]), len(body)))
    return 0 if push(body) == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

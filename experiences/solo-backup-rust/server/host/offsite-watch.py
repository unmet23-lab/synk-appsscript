"""업무 백업 사본의 날짜와 마지막 복사 결과를 읽어 기존 운영자에게 장애를 알린다."""
import argparse
import datetime as dt
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

KST = dt.timezone(dt.timedelta(hours=9))
MARKER = Path("/var/lib/synk-wb-offsite/last.json")
STATE = Path("/var/lib/synk-wb-offsite-watch/status.json")
UNIT = "synk-wb-offsite"
NOTIFY = Path("/opt/synk-pulse-request-alert/alert.py")
COPY_FAILURE = "외부 복사가 실패했어요."


def expected_day(now):
    local = now.astimezone(KST)
    return (local.date() if local.time() >= dt.time(6,10) else local.date()-dt.timedelta(days=1))


def inspect(now, marker, latest, timer):
    due = expected_day(now)
    verified, copied = None, ""
    if isinstance(marker, dict) and marker.get("result") == "created" and type(marker.get("bytes")) is int and marker["bytes"] > 0:
        match = re.fullmatch(r"workbackup-(\d{4}-\d{2}-\d{2})\.sqlite\.gz", str(marker.get("name")))
        try:
            at = dt.datetime.fromisoformat(marker.get("at",""))
            day = dt.date.fromisoformat(match[1]) if match else None
            if day and at.tzinfo and day <= at.astimezone(KST).date() and at <= now + dt.timedelta(minutes=2):
                verified, copied = day, at.astimezone(KST).strftime("%m월 %d일 %H시 %M분")
        except (TypeError, ValueError):
            pass
    if timer != "active":
        reason = "외부 복사 예약의 작동을 확인할 수 없어요."
    elif latest is None:
        reason = "외부 복사 실행 기록을 읽을 수 없어요."
    elif latest.startswith("SYNK_WB_OFFSITE FAILED"):
        reason = COPY_FAILURE
    elif verified is None or verified < due:
        reason = f"{due.month}월 {due.day}일 사본의 외부 복사를 확인할 수 없어요."
    else:
        reason = ""
    return reason, copied, due.isoformat()


def command(args):
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=15,check=False)
    except (OSError, subprocess.TimeoutExpired):
        return 1, ""
    return result.returncode, result.stdout.strip()


def journal_evidence(log):
    """reset-failed가 유닛 상태를 지워도 저널의 마지막 복사 실패는 남는다."""
    latest=None
    success=None
    for line in reversed(log.splitlines()):
        try:
            record=json.loads(line)
        except ValueError:
            continue
        if not isinstance(record,dict):
            continue
        message=record.get("MESSAGE","")
        if not isinstance(message,str):
            continue
        if re.match(r"^SYNK_WB_OFFSITE (?:OK|ALREADY)(?:\s|$)",message):
            latest=latest or message
            if message.startswith("SYNK_WB_OFFSITE ALREADY"):
                continue
            cursor=record.get("__CURSOR")
            try:
                timestamp=int(record.get("__REALTIME_TIMESTAMP",""))
            except (TypeError,ValueError):
                timestamp=0
            if success is None and isinstance(cursor,str) and cursor and timestamp>0:
                try:
                    detail=json.loads(message.split(" ",2)[2])
                except (IndexError,ValueError):
                    detail={}
                success={"cursor":cursor,"time":timestamp,"created":True,"detail":detail if isinstance(detail,dict) else {}}
            break
        if message.startswith("SYNK_WB_OFFSITE FAILED"):
            latest=latest or message
        manager=record.get("_PID")=="1" or record.get("SYSLOG_IDENTIFIER")=="systemd"
        if manager and ((record.get("UNIT")==UNIT+".service" and record.get("UNIT_RESULT") not in (None,"","success","done")) or
                        message.startswith(UNIT+".service:") and re.search(r"failed with result|timed out|watchdog timeout",message,re.I)):
            latest=latest or "SYNK_WB_OFFSITE FAILED systemd"
    return latest,success


def observe(now):
    start=dt.datetime.combine(now.astimezone(KST).date(),dt.time.min,KST)
    # 오늘 심야에는 어제 마지막 성공을 사용한다. 가장 최근의 명시 실패는 성공할 때까지 유지한다.
    code,log=command(["journalctl","-u",UNIT+".service","--since","@"+str(int((start-dt.timedelta(days=1)).timestamp())),
                      "-o","json","--no-pager","-q"])
    latest,success=journal_evidence(log)
    service_code,details=command(["systemctl","show","-p","ActiveState","-p","Result",UNIT+".service"])
    service=dict(line.split("=",1) for line in details.splitlines() if "=" in line)
    running=service.get("ActiveState") in {"activating","active","deactivating","reloading"}
    if service_code==0 and service.get("Result") not in (None,"","success"):
        latest="SYNK_WB_OFFSITE FAILED systemd"
    timer_code,timer=command(["systemctl","is-active",UNIT+".timer"])
    try:
        marker=json.loads(MARKER.read_text())
    except (OSError,ValueError):
        marker=None
    reason,last,due=inspect(now,marker,latest if code==0 and service_code==0 else None,timer if timer_code==0 else "unknown")
    marker_id=""
    if isinstance(marker,dict) and marker.get("result")=="created" and re.fullmatch(r"[0-9a-f]{64}",str(marker.get("sourceSha256"))):
        marker_id="|".join(str(marker.get(k,"")) for k in ("name","sourceSha256","bytes","at"))
    if success:
        detail=success["detail"]
        match=bool(marker_id and detail.get("name")==marker.get("name") and detail.get("bytes",marker.get("bytes"))==marker.get("bytes"))
        success["object"]=marker_id if match else ""
    # 재시도 시 systemd는 작업이 끝나기 전에 Result를 success로 바꾼다.
    return (None if running and not reason else reason),last,due,success,int(now.timestamp()*1000000),marker_id


def update(state, observation, send):
    reason,last,due=observation[:3]
    success,observed,marker_id=observation[3:] if len(observation)>3 else (None,0,"")
    fence=state.get("copyFailure")
    if reason==COPY_FAILURE:
        cursor=success["cursor"] if success else ""
        if not fence or cursor and cursor!=fence.get("cursor"):
            fence={"at":max(observed,success["time"] if success else 0),"cursor":cursor,"object":marker_id}
    elif (fence and reason=="" and success and success.get("created") and success["time"]>fence["at"]
          and success["cursor"]!=fence["cursor"] and success.get("object")):
        fence=None
    elif fence and not reason:
        reason=COPY_FAILURE
    if reason is None:
        reason=COPY_FAILURE if state.get("reason")==COPY_FAILURE else ""
    state={**state,"copyFailure":fence}
    if reason and not state.get("notified"):
        text=f"업무 백업 외부 사본을 확인해 주세요. {reason}\n마지막 성공은 {last}입니다." if last else f"업무 백업 외부 사본을 확인해 주세요. {reason}\n마지막 성공 시각도 확인되지 않았어요."
        if not send(text):
            return {**state,"reason":reason,"expected":due,"delivery":"재시도"}
        return {**state,"notified":True,"reason":reason,"expected":due,"delivery":"전달"}
    if not reason:
        return {**state,"notified":False,"reason":"","expected":due,"delivery":"정상"}
    return {**state,"reason":reason,"expected":due}


def telegram(text):
    try:
        spec=importlib.util.spec_from_file_location("synk_operator_alert",NOTIFY)
        module=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        ok,_=module.send_telegram(module.read_config(),text)
        return ok
    except Exception as exc:
        print("SYNK_WB_WATCH_NOTIFY "+type(exc).__name__,file=sys.stderr)
        return False


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check",action="store_true")
    args=parser.parse_args()
    now=dt.datetime.now(dt.timezone.utc)
    observation=observe(now)
    if args.check:
        print(json.dumps({"expected":observation[2],"issue":observation[0],"lastSuccess":observation[1]},ensure_ascii=False))
        return
    try:
        state=json.loads(STATE.read_text())
        if not isinstance(state,dict):
            raise ValueError("invalid observer status")
    except FileNotFoundError:
        state={}
    result=update(state,observation,telegram)
    result["checkedAt"]=now.isoformat()
    result["observerVersion"]=Path(__file__).stem.removeprefix("watch-")
    tmp=STATE.with_suffix(".tmp")
    with tmp.open("w") as f:
        json.dump(result,f,ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(STATE)
    if result.get("delivery")=="재시도":
        raise SystemExit(1)


if __name__=="__main__":
    main()

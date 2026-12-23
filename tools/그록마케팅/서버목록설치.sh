#!/bin/bash
set -euo pipefail
# 기존 수집 서버 프로세스와 계정, 로그인 파일은 변경하지 않는다.
test -x /opt/synk-collect/bin/node
id synk >/dev/null
install -d -m 0755 /opt/synk-public-leads
cd /opt/synk-public-leads
work=$(mktemp -d)
trap 'rm -f "$work/collector.cjs" "$work/synk-public-leads.service" "$work/synk-public-leads.timer"; rmdir "$work"' EXIT
base64 -d > "$work/collector.cjs" <<'B64'
__PAYLOAD__
B64
echo "__HASH__  $work/collector.cjs" | sha256sum -c -
/opt/synk-collect/bin/node --check "$work/collector.cjs"
cat > "$work/synk-public-leads.service" <<'UNIT'
[Unit]
Description=SYNK domestic video outsourcing public listings
After=network-online.target
[Service]
Type=oneshot
User=synk
UMask=0077
StateDirectory=synk-public-leads
StateDirectoryMode=0700
WorkingDirectory=/var/lib/synk-public-leads
ExecStart=/opt/synk-collect/bin/node /opt/synk-public-leads/collector.cjs
TimeoutStartSec=80
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
MemoryMax=384M
UNIT
cat > "$work/synk-public-leads.timer" <<'UNIT'
[Unit]
Description=Korean public video listings at minutes 03 and 33
[Timer]
OnCalendar=*-*-* 08..22:03,33:00 Asia/Seoul
Persistent=true
AccuracySec=20
[Install]
WantedBy=timers.target
UNIT
for unit in synk-public-leads.service synk-public-leads.timer; do
  if test -f "/etc/systemd/system/$unit"; then cp -p "/etc/systemd/system/$unit" "$unit.previous"; fi
  install -m 0644 "$work/$unit" "/etc/systemd/system/$unit"
done
if test -f collector.cjs; then cp -p collector.cjs collector.previous; fi
install -m 0644 "$work/collector.cjs" collector.cjs
systemctl daemon-reload
systemctl enable --now synk-public-leads.timer
systemctl start synk-public-leads.service
systemctl show synk-public-leads.timer -p NextElapseUSecRealtime -p ActiveState
systemctl show synk-public-leads.service -p Result
sha256sum collector.cjs


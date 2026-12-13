#!/bin/bash
# 기존 일꾼 서비스와 독립적으로, 실행 중인 작업은 정리하지 않는다.
set -euo pipefail
export PATH=/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
base=/opt/synk-worker
install -d -m 755 -o root -g root "$base" /run/sshd
install -d -m 711 -o root -g root "$base/gpt-jobs"
install -d -m 700 -o root -g root "$base/gpt-lock"
exec 9>"$base/gpt-lock/setup"
flock -w 60 9
if ! /usr/local/bin/codex --version >/dev/null 2>&1; then
  npm install -g --no-audit --no-fund --prefix /usr/local @openai/codex@latest
fi
for n in 1 2 3 4; do
  u=gpt-worker-$n
  if ! id "$u" >/dev/null 2>&1; then
    useradd -M -U -d /nonexistent -s /usr/sbin/nologin "$u"
  fi
  test "$(id -Gn "$u")" = "$u"
  test "$(getent passwd "$u" | cut -d: -f6-)" = '/nonexistent:/usr/sbin/nologin'
  test "$(passwd -S "$u" | cut -d' ' -f2)" = L
  iptables -C OUTPUT -m owner --uid-owner "$u" -d 169.254.169.254 -j REJECT 2>/dev/null ||
    iptables -I OUTPUT 1 -m owner --uid-owner "$u" -d 169.254.169.254 -j REJECT
  ip6tables -C OUTPUT -m owner --uid-owner "$u" -d fd20:ce::254 -j REJECT 2>/dev/null ||
    ip6tables -I OUTPUT 1 -m owner --uid-owner "$u" -d fd20:ce::254 -j REJECT
done
conf=/etc/ssh/sshd_config.d/50-synk-gpt.conf
printf 'DenyUsers gpt-worker-1 gpt-worker-2 gpt-worker-3 gpt-worker-4\n' > "$conf.new"
mv -f "$conf.new" "$conf"
sshd -t
if systemctl is-active --quiet ssh; then systemctl reload ssh; fi
ram=/dev/shm/synk-gpt
test ! -L "$ram"
install -d -o root -g root -m 711 "$ram"
test "$(stat -f -c %T "$ram")" = tmpfs
test -z "$(swapon --noheadings)"
mirror=$base/gpt-repo.git
if [ ! -d "$mirror/objects" ]; then
  install -d -o runner -g runner -m 755 "$mirror"
  if [ -d "$base/claude-repo.git/objects" ]; then
    runuser -u runner -- git clone --quiet --bare --no-hardlinks "$base/claude-repo.git" "$mirror"
  else
    runuser -u runner -- git clone --quiet --bare https://github.com/unmet23-lab/synk-appsscript.git "$mirror"
  fi
fi
runuser -u runner -- git -C "$mirror" remote set-url origin https://github.com/unmet23-lab/synk-appsscript.git
runuser -u runner -- chmod -R a+rX "$mirror/objects"
install -d -o root -g root -m 700 /run/synk-gpt-lock
printf '4\n' > /run/synk-gpt.ready
/usr/local/bin/codex --version

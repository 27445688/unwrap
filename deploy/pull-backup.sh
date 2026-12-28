#!/bin/sh
# 把服务器上的数据库和密钥拉一份到本机：deploy/pull-backup.sh root@服务器地址 [存到哪里]
# 服务器每天自己备份，但备份和数据库在同一台机器上：机器没了就全没了。而且备份里没有 secret.key，没有它胶囊打不开。
# 默认存到 ~/unwrap-backups。拉下来以后会核对一遍：数据库是完整的，密钥打得开里面的胶囊。
set -e
host="${1:?用法：deploy/pull-backup.sh root@服务器地址 [存到哪里]}"
to="${2:-$HOME/unwrap-backups}"
here=$(cd "$(dirname "$0")/.." && pwd)

# 密钥和数据放在一起，只让自己读得到
umask 077
day=$(date +%Y-%m-%d)
mkdir -p "$to/$day"

ssh "$host" '
  set -e
  cd /opt/unwrap
  runuser -u unwrap -- env DATA_DIR=/var/lib/unwrap /opt/node/bin/node server/backup.ts >&2
  cd /var/lib/unwrap
  tar czf - secret.key "backups/$(ls backups | tail -n 1)"
' | tar xzf - -C "$to/$day"

mv "$to/$day"/backups/*.db "$to/$day/unwrap.db"
rmdir "$to/$day/backups"
DATA_DIR="$to/$day" node "$here/server/check-backup.ts"
echo "存在 $to/$day"

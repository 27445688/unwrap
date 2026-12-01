#!/bin/sh
# 把当前代码发布到服务器：deploy/deploy.sh root@服务器地址
# 在本机构建前端，再把 dist/ 和后端代码传过去并重启服务。服务器上不需要 npm install。
# 前提：服务器上已经装好 Node、建好 /opt/unwrap 和 unwrap 服务（见 AGENTS.md 的“部署”）。
set -e
host="${1:?用法：deploy/deploy.sh root@服务器地址}"

npm run build
tar czf - dist server src/lib/holidays.ts package.json | ssh "$host" '
  set -e
  cd /opt/unwrap
  rm -rf dist server src
  tar xzf -
  systemctl restart unwrap
  sleep 2
  systemctl is-active unwrap
  curl -fsS http://127.0.0.1:8787/api/me
  echo
'

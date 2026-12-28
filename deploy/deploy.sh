#!/bin/sh
# 把当前代码发布到服务器：deploy/deploy.sh root@服务器地址
# 在本机检查、构建前端，再把 dist/ 和后端代码传过去并重启服务。服务器上不需要 npm install。
# 前提：服务器上已经装好 Node、建好 /opt/unwrap 和 unwrap 服务（见 AGENTS.md 的“部署”）。
set -e
host="${1:?用法：deploy/deploy.sh root@服务器地址}"

npm run lint
npm test
npm run build
tar czf - dist server src/lib/holidays.ts package.json | ssh "$host" '
  set -e
  cd /opt/unwrap
  parts="dist server src package.json"

  # 先完整地收到旁边。传到一半断了线，这里就停住，线上的一点没动
  rm -rf next
  mkdir next
  tar xzf - -C next
  for each in $parts; do test -e "next/$each"; done

  # 换上新的，旧的留在 previous 里
  rm -rf previous
  mkdir previous
  for each in $parts; do
    if [ -e "$each" ]; then mv "$each" previous/; fi
    mv "next/$each" .
  done
  rmdir next

  # 起不来就换回旧的
  systemctl restart unwrap
  tries=0
  until curl -fsS -o /dev/null http://127.0.0.1:8787/ && curl -fsS http://127.0.0.1:8787/api/me; do
    tries=$((tries + 1))
    if [ $tries -ge 10 ]; then
      echo "新的一版没有起来，换回上一版。最后的日志：" >&2
      journalctl -u unwrap -n 20 --no-pager >&2 || true
      for each in $parts; do
        rm -rf "$each"
        if [ -e "previous/$each" ]; then mv "previous/$each" .; fi
      done
      systemctl restart unwrap
      exit 1
    fi
    sleep 1
  done
  echo
'
echo "发布好了"

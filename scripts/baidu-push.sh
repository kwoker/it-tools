#!/bin/bash
# 码得清百度普通收录 API 推送：从 sitemap.xml 取 URL，只推未推过的，当日配额用完自动停
# 部署在阿里云：/root/baidu-push/it-push.sh，crontab 每天 10 点执行
# token 存 /root/baidu-push/it-token（不进 git），从百度站长平台「普通收录 → 推送接口」获取
TOKEN_FILE="${BAIDU_TOKEN_FILE:-/root/baidu-push/it-token}"
SITEMAP="${BAIDU_SITEMAP:-/var/www/it-tools/sitemap-0.xml}" # Astro sitemap 集成产物（sitemap.xml 是 law-tools 自造文件，别搞混）
SITE="${BAIDU_SITE:-https://it.kwoker.com}"
LOG="${BAIDU_LOG:-/root/baidu-push/it-pushed.log}"

[ -f "$TOKEN_FILE" ] || { echo "缺少 token 文件 $TOKEN_FILE"; exit 1; }
TOKEN=$(cat "$TOKEN_FILE")
touch "$LOG"

pushed_today=0
for u in $(grep -o '<loc>[^<]*</loc>' "$SITEMAP" | sed 's/<[^>]*>//g'); do
  grep -qx "$u" "$LOG" && continue
  resp=$(curl -s -m 15 -H 'Content-Type:text/plain;charset=utf-8' --data-binary "$u" \
    "http://data.zz.baidu.com/urls?site=$SITE&token=$TOKEN")
  if echo "$resp" | grep -q '"success":1'; then
    echo "$u" >> "$LOG"; pushed_today=$((pushed_today+1)); echo "✅ $u"
  elif echo "$resp" | grep -q 'over quota'; then
    echo "⚠️ 当日配额用完（今日已推 $pushed_today 条），明天继续"; exit 0
  else
    echo "❌ $u → $resp"
  fi
  sleep 2
done
echo "本轮全部推完（今日新推 $pushed_today 条）"

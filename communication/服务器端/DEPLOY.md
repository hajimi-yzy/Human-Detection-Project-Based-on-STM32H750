# 后端部署

不要删除现有的 `/root/video_server/events.json`，该文件保存跨登录同步的事件记录，
同时用于第三方定位服务不可达时恢复最近一次基站位置。

将 `video_server_v7_5_20260725.zip` 上传到 `/root/` 后执行：

```bash
(
set -e

PKG=/root/video_server_v7_5_20260725.zip
APP=/root/video_server
BACKUP="/root/video_server.backup_$(date +%Y%m%d_%H%M%S)"

test -f "$PKG"
test -d "$APP"

cp -a "$APP" "$BACKUP"
unzip -o "$PKG" -d "$APP"

cd "$APP"
python3.8 -m compileall -q .
python3.8 -m unittest discover -v

sudo fuser -k -TERM \
  8765/tcp 9091/udp 9092/tcp 9093/udp || true
sleep 2

nohup env \
  CELL_GEOLOCATION_PROVIDER='unwired' \
  UNWIRED_LOCATION_API_TOKEN='<set-in-private-environment>' \
  python3.8 -u server.py \
  > "$APP/server.log" 2>&1 &

PID=$!
sleep 3
kill -0 "$PID"

echo "后端更新完成，PID=$PID，备份：$BACKUP"
curl -fsS http://127.0.0.1:8765/api/health
echo
ss -lntup | grep -E ':8765|:9091|:9092|:9093'
)

tail -n 50 /root/video_server/server.log
```

后端监听 `8765/tcp`、`9091/udp`、`9092/tcp` 和 `9093/udp`。基站定位服务暂时不可达时，
接口会使用有明确 `stale` 标识的最近结果；新小区仍需第三方服务至少成功返回一次。
GPS 无有效定位时，疑似幸存者事件也使用该基站定位结果作为兜底，因此服务器必须配置有效 Token。

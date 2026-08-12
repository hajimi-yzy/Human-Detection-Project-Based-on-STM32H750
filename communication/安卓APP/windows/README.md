# 智巡精灵 Windows 客户端

该桌面端复用 Android App 的 Vue 业务代码以及现有云端鉴权协议，后端无需修改。

- 登录：`/api/auth/login`
- 普通 API：Bearer Token
- WebSocket/MJPEG：短期实时票据
- 系统 Wi-Fi：调用 Windows 设置页
- 现场配置：仍只允许机器人配置地址 `192.168.4.1`

桌面容器启用上下文隔离、沙箱和 Web 安全，不向页面开放 Node.js。

构建：

```powershell
cd communication\安卓APP\windows
npm ci
npm run build:portable
```

输出位于 `communication/安卓APP/windows/release-v1.2.9-final/`。

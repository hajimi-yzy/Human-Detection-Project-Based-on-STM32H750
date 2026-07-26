# 基于 STM32H750 的 AI 视觉六足救援机器人

面向建筑坍塌、地下管廊、矿井和危险区域巡检场景的六足救援机器人。系统由六足运动主控、端侧 AI 视觉板、ESP32-S3 通信与视频模块、L610 Cat.1 蜂窝网络模块及云端平台组成，可完成复杂地形运动、360° 激光避障、环境感知、卫星定位、人员检测、视频回传和远程控制。

![六足救援机器人样机](docs/images/robot-prototype.jpg)

完整硬件、算法、软件和测试说明见 [《基于 STM32H750 的 AI 视觉六足救援机器人技术文档》](docs/基于STM32H750的AI视觉六足救援机器人技术文档.pdf)。

## 系统特点

- **双 H750 分工**：运动主控负责实时运动、传感器和安全仲裁，AI 板独立完成图像采集与人员检测。
- **六足运动系统**：18 路总线舵机、三自由度腿部逆运动学、三角步态、越野高抬腿模式和三档速度限制。
- **姿态感知**：BMI088 通过 SPI 接入，结合陀螺仪、加速度计、四元数 EKF 和姿态闭环数据处理。
- **快速避障**：D6 360° 激光雷达构建角度距离数组，采用扇区统计、阈值分级、方向约束和自主脱困策略。
- **多源环境感知**：AHT20、BMP280、MQ-2、GPS/北斗和 AI 人员检测状态统一进入 FreeRTOS 数据链路。
- **端侧人员检测**：OV5640 图像输入，NanoV4 96×96 INT8 模型由 X-CUBE-AI 部署在 STM32H750。
- **复杂照明适应**：双 IR-cut 镜头与 3×3 红外矩阵补光灯适配正常照度、低照度和低能见度环境。
- **公网通信**：ESP32-S3 处理视频、现场配置和主控数据，L610 提供 Cat.1 网络接入。
- **多端协同**：云端网页、手机浏览器和现场配置端提供视频、地图、遥控、传感器状态与事件记录。
- **多重安全保护**：实体 PS2 优先接管、控制序号去重、500 ms 运动看门狗、通信失联停车和传感器故障隔离。

## 系统架构

```mermaid
flowchart LR
    Camera["OV5640 + 双 IR-cut + 红外补光"] --> Vision["STM32H750 AI 视觉板"]
    Vision -->|"人员检测状态"| Main["STM32H750 六足主控"]
    IMU["BMI088"] --> Main
    Sensors["温湿度 / 气压 / 气体 / GPS"] --> Main
    Radar["D6 360° 激光雷达"] --> Main
    PS2["PS2 手柄"] --> Main
    Main --> Servo["6 足 18 舵机"]
    Main <--> ESP["ESP32-S3 通信与视频模块"]
    ESP <--> L610["L610 Cat.1"]
    L610 <--> Server["云端服务"]
    Server <--> Clients["网页 / 手机 / 现场配置端"]
```

## 功能与性能

| 项目 | 当前实现 |
| --- | --- |
| 主控 | STM32H750VBT6 + FreeRTOS |
| 腿部执行 | 6 足、18 路总线舵机、每腿 3 自由度 |
| 运动模式 | 常规三角步态、高抬腿越野模式、自动前进与自主脱困 |
| 速度设置 | 正常、慢速、低速三档最大速度限制 |
| 姿态器件 | BMI088，SPI 接口 |
| 激光雷达 | D6 360° 扫描，230400 8N1 |
| 环境传感 | 温度、湿度、气压、海拔估算、可燃气体报警 |
| 定位 | GPS/北斗 NMEA，RMC/GGA 解析 |
| AI 输入 | `int8(1×96×96×3)` |
| AI 输出 | `int8(1×24×24×5)`，person 单类别 |
| AI 模型 | NanoV4 INT8，约 48.38 KiB 权重、87.43 KiB 激活 RAM |
| AI 速度 | 板端实测约 8 FPS |
| 远程控制 | 前进、后退、左转、右转；移动轴与转向轴可组合 |
| 视频与网络 | ESP32-S3 摄像头链路 + L610 Cat.1 |

## 控制与安全逻辑

### 六足运动

运动输入先进入统一控制层，再由步态生成器计算各腿足端轨迹，逆运动学将足端坐标转换为三关节目标角，最后按既有舵机顺序和周期发送。越野模式提高摆动腿抬升高度，速度档位只限制输入最大幅值，不改变逆解、舵机映射和步态时序。

实体 PS2 遥控保持最高优先级。云端四方向控制映射为原运动摇杆和转向摇杆输入，不直接操作舵机：

| 云端命令 | 等效输入 | 动作 |
| --- | --- | --- |
| `PAD_UP` | 运动摇杆向前 | 前进 |
| `PAD_DOWN` | 运动摇杆向后 | 后退 |
| `PAD_LEFT` | 转向摇杆向左 | 左转 |
| `PAD_RIGHT` | 转向摇杆向右 | 右转 |

ESP32-S3 和 H750 分别校验递增控制序号。500 ms 内未收到有效运动刷新时，主控撤销云端运动输入；实体摇杆动作可立即接管。

### 360° 激光避障

雷达解析器维护一圈角度距离数据，避障层将数据划分为前方、左右前、左右侧和后方扇区，对无效点、突变点和过期帧进行过滤。根据最近有效距离执行分级处理：

1. 安全距离内保持目标速度。
2. 接近障碍时按距离比例限速。
3. 危险方向被阻挡时禁止继续向障碍方向运动。
4. 自动模式遇到近障碍后停车、比较两侧空间并执行转向脱困。
5. 雷达离线、数据过期或解析异常时退出自主推进，保留实体遥控。

### 人员与报警事件

AI 视觉板输出人员检测状态，主控将检测结果与 GPS、环境和气体数据一并上报。幸存者事件每 10 秒最多写入一次事件记录，弹窗每 30 秒最多显示一次；冷却期内的新检测仍可按记录限流规则入库。发现时优先记录同一上报帧中的 GPS 坐标，卫星定位无效时使用通信模块获取的基站定位结果并标注精度范围。

MQ-2 使用数字输出，主控侧按低电平报警解释，不使用 ADC。报警数据在协议中统一表示为 `gas=1`。

## 硬件接口

| 功能 | 主控接口 | 说明 |
| --- | --- | --- |
| BMI088 | SPI1 | 加速度计与陀螺仪片选独立 |
| AHT20 + BMP280 | I2C1 PB8/PB9 | PA8 为环境传感器模块 GPIO 供电 |
| GPS/北斗 | SC16IS752 CH-A | 38400 8N1 |
| ESP32-S3 | SC16IS752 CH-B | 115200 8N1，全双工 |
| D6 激光雷达 | UART7 PB4/PB3 | 230400 8N1 |
| AI 人员检测 | PA11 | AI 板 PB0 输出，高电平有效 |
| MQ-2 数字报警 | PC9 | 低电平有效，不接 AO |
| 调试串口 | UART8 PE1/PE0 | 115200 8N1，经板载 CH340N/Type-C |
| 六足舵机 | USART1/2/3/6、UART4/5 | 6 组半双工总线 |

外部模块必须与主控共地。I2C 总线使用 3.3 V 上拉，雷达和通信模块按各自额定电压独立供电。

## 软件结构

```text
.
├─ Core/、Drivers/、Middlewares/       STM32H750 AI 视觉固件
├─ X-CUBE-AI/、models/                 NanoV4 模型与生成网络代码
├─ MDK-ARM/shiyan002.uvprojx           AI 视觉 Keil 工程
├─ shiyan002.ioc                       AI 视觉 CubeMX 配置
├─ H7_onboard/                         六足运动主控固件
│  ├─ MDK-ARM/Hexapod.uvprojx          主控 Keil 工程
│  ├─ MDK-ARM/USER/APP/                步态、避障、通信与传感器驱动
│  ├─ MDK-ARM/USER/TASK/               FreeRTOS 任务
│  └─ docs/                            步态、IMU、Leg5 与避障说明
├─ communication/
│  ├─ 固件/                            ESP32-S3 ESP-IDF 工程
│  ├─ 服务器端/                        aiohttp、UDP/TCP、WebSocket、MJPEG
│  └─ 前端/                            Vue 3 控制平台源码
├─ tests/、tools/                      AI 后处理测试和辅助工具
└─ docs/                               技术文档与项目图片
```

## 编译与运行

### AI 视觉板

1. 使用 Keil MDK-ARM 打开 `MDK-ARM/shiyan002.uvprojx`。
2. 选择 `shiyan002` 目标并执行 Rebuild。
3. 通过 ST-Link/J-Link 下载，复位后检查摄像头、LCD 和 AI 状态。

### 六足运动主控

1. 使用 Keil MDK-ARM 打开 `H7_onboard/MDK-ARM/Hexapod.uvprojx`。
2. 选择 `hexapod` 目标并执行 Rebuild。
3. 通过 ST-Link 下载，使用 UART8 查看启动、IMU、环境、GPS 和雷达状态。

### ESP32-S3 固件

项目使用 ESP-IDF 5.5.x：

```bash
cd communication/固件
idf.py set-target esp32s3
idf.py menuconfig
idf.py build
idf.py flash monitor
```

`sdkconfig.defaults` 中的 `192.0.2.10` 是公开文档示例地址，烧录前应在 `menuconfig` 中设置实际视频与遥测服务器。Wi-Fi、AP 密码和网络参数不得提交到 Git。

### 云端后端

```bash
cd communication/服务器端
python -m pip install -r requirements.txt
export ROBOT_ADMIN_USER=admin
export ROBOT_ADMIN_PASSWORD='set-a-strong-password'
python server.py
```

Windows PowerShell 使用 `$env:ROBOT_ADMIN_USER` 和 `$env:ROBOT_ADMIN_PASSWORD`。后端默认提供 HTTP、WebSocket、MJPEG、视频接收、传感器接收和事件记录服务。

### 云端前端

```bash
cd communication/前端
npm install
npm run dev
npm run build
```

部署前将 `src/config/config.js` 中的 `example.com` 替换为实际服务域名。生产环境建议通过 HTTPS/WSS 反向代理访问。

## 验证

最近一次集成构建记录：

- H750 六足主控 Keil 全量构建：`0 Error(s), 0 Warning(s)`。
- ESP32-S3 ESP-IDF 5.5.1 构建通过，目标芯片为 `esp32s3`。
- 云端后端：85 项测试及 34 项子测试通过。
- 云端前端：报警/定位状态机测试和生产构建通过。
- 技术文档：32 页，包含系统硬件、算法、通信、平台和实测记录。

## 配置与安全

- 仓库不包含实际服务器地址、访问令牌、管理员密码、`.env`、前端构建产物或 ESP-IDF/Keil 中间文件。
- 公网部署应启用 HTTPS/WSS、强口令、反向代理、访问控制和日志轮转。
- 真实服务器地址、令牌和密码仅通过本地环境变量、私有配置或设备烧录配置管理。
- 第三方 HAL、CMSIS、FreeRTOS、X-CUBE-AI 和模型工具链分别受其原始许可约束。

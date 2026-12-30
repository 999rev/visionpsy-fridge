# 冰箱管家 Fridge Manager

拍一张冰箱照片，**在本地**认出食材，按保质期排「先吃顺序」，并给出消灭最急食材的菜谱建议。照片不出设备，不上传任何服务器。

VisionPsy Hackathon · Everyday apps 赛道作品。

## 快速开始

1. 准备 VisionPsy2 490M 模型文件，放到 `models/model.gguf` 与 `models/mmproj.gguf`（GGUF，约 234MB + 109MB）。
2. `npm install`
3. `node server.mjs`，打开 http://127.0.0.1:8787
4. 上传/拍摄冰箱照片 → 本地识别（CPU 约 30 秒）→ 食材标「待确认」加入清单 → 按剩余天数排先吃顺序 + 今日菜谱建议。

也可以只用命令行：`node recognize.mjs 照片.jpg`，输出食材 JSON（含保质天数估算与先吃顺序）。

## 架构

```
照片 → 本地服务 server.mjs（127.0.0.1）
     → VisionPsy2 490M 本地视觉模型（QVAC SDK，CPU 推理）
     → 英文食材列表 → 本地词表映射中文（lib.mjs）
     → 规则保质期表 → 先吃顺序排序 → 规则菜谱匹配（index.html）
```

关键实测经验（详见 RESULTS.md）：
- 小模型用英文列食材更稳，中文名由本地词表映射；直接让它输出中文会中英错位。
- 模型常输出 JSON 对象（键为食材名）而非数组，解析器两种格式都收。
- 识别结果一律标「待确认」，人工核对后再吃——小模型会漏认/误认。

## 文件

- `server.mjs` — 本地服务：页面 + `POST /api/recognize`（base64 图片，模型常驻内存）
- `lib.mjs` — 共享逻辑：词表、保质期表、输出解析、识别
- `recognize.mjs` — 命令行识别
- `index.html` — 演示页面：清单、先吃顺序、菜谱建议、手动加食材
- `fridge-test.jpg` — 测试冰箱图（AI 生成，非真实冰箱）
- `RESULTS.md` — 实测记录与困难案例

## 局限

- 测试图为 AI 生成，真实冰箱照片效果待测（遮挡、包装、光线都会影响）。
- 会漏认/误认（见 RESULTS.md 困难案例），必须人工确认。
- 保质期是常见估算，不代替包装日期；吃之前请确认状态。

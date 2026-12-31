# 抖音本地回复

为创作者自有账号设计的本地评论工作台。支持 macOS 和 Windows，自动回复使用 Ollama。程序运行时无需打开 Codex。首次使用默认**关闭自动回复**。

[下载 Windows 2.0.0](https://github.com/Eita19/douyin-local-reply/releases/download/v2.0.0/DouyinLocalReply-2.0.0-Windows.zip) · [下载 Intel Mac 2.0.0](https://github.com/Eita19/douyin-local-reply/releases/download/v2.0.0/DouyinLocalReply-2.0.0-macOS-x86_64.zip) · [Windows 测试记录](../../actions/workflows/windows.yml)

## 2.0.0 更新

- 在“回复留言”点击红色 **修改 AI 署名** 按钮。每个账号单独保存，只影响后续自动回复。
- 首次使用点击 **登录抖音**，在专用窗口登录后自动识别主账号，无需填写抖音号。之后点击左上角“＋”，在专用窗口登录即可自动识别新增账号。改号时会核对本人作品 ID 摘要和创作者中心，无法确认时停止发送。

## 评论回复功能

- 同一位观众在同一串里的追问，最多参考最近四条通过检查的公开对话。模型根据语境决定接梗、解答、澄清或婉拒。
- 识别纯表情和没有文字的贴纸。没有图片说明时只按表情互动处理，不把图片传给模型。
- 普通回复未通过复核时改为简短接话。疑似隐私、联系方式、明确交易和可疑指令会隔离原文，仅请求本地模型生成礼貌婉拒。
- 账号核验、作品加载和模型生成并行。连续发送的间隔从发送页回显开始计算，保留重开核验和防重发检查。

## 选择安装包

| 系统 | 下载 | 入口 | 后台运行 |
| --- | --- | --- | --- |
| Windows 10/11 x64 | 文件名含 Windows 的 ZIP | 完整解压后双击 `Start.cmd` | 关闭控制页面仍会运行，保留终端窗口 |
| Intel Mac，macOS 14 及以上 | 文件名含 macOS 的 ZIP | 解压后运行 `Install.command` | 登录时由 launchd 运行，退出窗口不影响后台 |
| Apple 芯片 Mac | 源码 | 使用本机 Swift 工具链构建 | 同上，未在 Apple 芯片真机验证 |

两个发行包都包含 Playwright Core。另需安装 Node.js 22 或更新版本、Google Chrome 和 Ollama。使用本机已有的兼容模型即可。若没有模型，可在终端执行 `ollama pull gemma4` 或 `ollama pull qwen3.5:4b-q4_K_M`。模型权重不随包分发。

### 首次使用

1. 启动 Ollama，运行系统对应的入口。首次安装无需输入账号。系统可能提示未公证或未签名，请先核对来源与校验值。
2. 点击“登录抖音”，在专用 Chrome 窗口扫码或使用官方登录方式。识别成功后自动进入“回复留言”。升级已有账号时保留原设置。每个账号需要单独登录。视频发布入口另需创作者中心登录。
3. 在“回复留言”选择已安装的本地模型。建议先使用草稿审核，再按需要打开左侧“评论自动回复”。开启后会以账号身份直接公开发送，默认署名为“阿柒”。“其他任务审核”单独控制手动任务。
4. 用左上角的加号添加其他账号。每个账号独立保存模型、任务、登录会话和开关。不要在两份安装里同时监听同一账号。

### 工作流程

- 从互动通知发现本人新旧作品的新增一级评论以及直接回复作者的楼中楼。不处理私信，不参与其他观众间的对话。
- 按账号、作品、留言人主页标识、原文和评论编号核对，楼中楼还要核对评论串和接收者。不能唯一核实目标时不会发送。
- 本地模型先生成候选，再用独立请求复核。可用模型取决于安装时记录的本机权重和程序支持的型号。通用版没有绑定个人作品，作品专属的示例问答只用于隔离测试。
- 仅向匹配的原留言提交。重开作品核对新编号、作者标记和正文。只有发送页回显时单独标记为未核实。发送后结果不明确时停止重发，避免重复。
- 网页布局、平台通知和登录状态会影响可用性。不能保证所有留言都能收到、秒回或所有人均可见。遇安全验证或账号不符时暂停，需在官方页面处理。请遵守平台规则，不做批量营销。

## 运行和停止

Windows 版用 Chrome 显示本机控制页面。关闭页面后，在原终端按回车可重新打开。输入 `stop` 并回车停止服务。重新开机后需再次启动。若安装了新模型，停止后执行 `Start.cmd --configure` 重新核对模型版本。Windows 暂无视频缩略图预览。

macOS 版安装在 `~/Applications/DouyinLocalReply.app`。关闭侧栏开关可停止对应账号的自动回复。`./Install.command --check` 只检查依赖。`./Install.command --stop` 停止本次会话的后台进程，登录启动项仍保留。更新模型后重新运行安装入口。安装包在本机临时签名，没有 Apple 开发者公证。

电脑需要保持唤醒、联网，Ollama 和 Chrome 需要可用。实际时延还包括网页加载、账号核验、模型推理与发送间隔。

## 数据边界

| 系统 | 运行数据目录 |
| --- | --- |
| Windows | `%LOCALAPPDATA%\DouyinLocalReply` |
| macOS | `~/Library/Application Support/DouyinLocalReply` |

目录可能包含浏览器会话、昵称、原留言、任务记录和核验截图。新版隔离的自动回复任务会在界面和任务文件中隐藏原文与昵称，并停用该任务截图。旧记录不会自动清除。不要上传、共享或提交进版本库。推理使用本机回环接口。抖音网页仍需联网，发出的内容为公开回复。读取通知可能改变已读状态。隐私过滤与模型判断可能误判。

## 从源码构建和自测

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
node scripts/windows.cjs --self-test
```

测试使用临时账号目录和模拟评论页面，不需要真实抖音登录，也不会向抖音提交评论。模拟结果不代表线上账号的发送回执。Windows 测试可直接通过 `Start.cmd --self-test` 执行。

Mac 构建另需 Xcode 命令行工具。运行 `npm run build` 后执行 `./Install.command`。使用 `npm run package` 在 Mac 上生成发行包及校验文件。Windows 从源码运行可在安装依赖后直接双击 `Start.cmd`。

## 主要模块

| 文件 | 用途 |
| --- | --- |
| `src/inbox.cjs` | 通知识别与楼中楼定位 |
| `src/continuous.cjs` | 账号级监听、去重、重试及任务状态 |
| `src/reply-policy.cjs` | 本地模型选择、生成、隐私过滤及复核 |
| `src/site.cjs` | 专用浏览器、目标核对、提交和重开验证 |
| `src/accounts.cjs`、`src/engine.cjs` | 多账号隔离与任务执行 |
| `src/App.swift`、`src/worker-ipc.cjs` | Mac 客户端与独立后台 |
| `src/desktop.cjs`、`scripts/windows.cjs` | Windows 控制页面和启动器 |

发行版包含 Playwright Core，许可及第三方声明保留在对应 `node_modules/playwright-core` 目录中。

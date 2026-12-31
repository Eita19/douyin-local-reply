# 抖音本地回复

在 Windows 或 Mac 上用 Ollama 生成评论回复，无需打开 Codex。**首次使用默认关闭自动回复。** 2.1.0 支持按账号选择「使用署名」或「不署名」。

[下载 Windows 2.1.0](https://github.com/Eita19/douyin-local-reply/releases/download/v2.1.0/DouyinLocalReply-2.1.0-Windows.zip) · [下载 Mac 通用版 2.1.0（M 系列和 Intel）](https://github.com/Eita19/douyin-local-reply/releases/download/v2.1.0/DouyinLocalReply-2.1.0-macOS-Universal.zip) · [版本说明与校验值](https://github.com/Eita19/douyin-local-reply/releases/tag/v2.1.0)

## 从旧版升级

等正在发送的任务结束，核对状态不明的任务。保留本机数据目录，完整解压新版 ZIP。

- **Windows**　在原终端输入 `stop` 并回车，然后双击新目录中的 `Start.cmd`。
- **Mac 通用版**　退出旧版窗口，运行新目录中的 `Install.command`。只关窗口不会停止后台，安装程序会更新后台。

原账号的署名和自动回复开关会保留。想取消署名可直接跳到第 3 步。请勿用两份安装同时监听同一个账号。

## 1. 安装和启动

安装 [Node.js 22 或更新版](https://nodejs.org/)、[Google Chrome](https://www.google.com/chrome/) 和 [Ollama](https://ollama.com/)。启动 Ollama，已有兼容模型可直接使用。没有模型时，在终端或 PowerShell 中执行以下命令，等下载结束。

```sh
ollama pull qwen3.5:4b-q4_K_M
```

| 系统 | 完整解压后如何启动 | 后台怎么运行 |
| --- | --- | --- |
| Windows 10/11 x64 | 双击 `Start.cmd` | 保持终端打开，重启电脑后重新启动 |
| M 系列和 Intel Mac，macOS 14 及以上 | 运行 `Install.command` | 登录系统时启动后台，退出窗口后继续运行 |

ZIP 包含 Playwright Core，不含模型权重。Mac 包未经 Apple 公证，请先核对下载来源及校验值。

### Mac 通用版安装步骤

1. 在苹果菜单的「关于本机」查看系统版本。macOS 14 及以上的 M 系列和 Intel Mac 共用同一个 `macOS-Universal.zip`，无需自行编译。发行页保留旧的 `x86_64.zip`，供之前的 Intel 下载链接继续使用。
2. 安装上面的依赖，选择与芯片对应的版本。启动 Ollama 并准备好模型。
3. 下载 [Mac 通用版 ZIP](https://github.com/Eita19/douyin-local-reply/releases/download/v2.1.0/DouyinLocalReply-2.1.0-macOS-Universal.zip)。如果文件保存在「下载」目录，可在终端执行 `shasum -a 256 ~/Downloads/DouyinLocalReply-2.1.0-macOS-Universal.zip`，与发行页的 `SHA256SUMS-macOS-Universal.txt` 对照。
4. 双击 ZIP 解压，保持文件夹内容完整。双击文件夹中的 **Install.command**，等待安装完成并自动打开应用。以后可从 Finder 按 `Command + Shift + G`，输入 `~/Applications/DouyinLocalReply.app` 打开。
5. 如果安装提示找不到依赖，在终端切换到解压后的目录，执行 `./Install.command --check` 查看缺少的项目，补齐后重新安装。

通用包的主程序包含 arm64 和 x86_64。已在 Intel Mac 上验证双架构、签名与隔离安装，尚未在 M 系列真机上验证运行。

## 2. 登录和添加账号

1. 首次打开点 **登录抖音**，在专用 Chrome 窗口扫码或按官方提示登录。无需输入抖音号。
2. 识别成功后自动进入 **回复留言**。核对左上角账号，选择 **本地回复模型**。
3. 添加其他账号点左上角 **＋**，在新窗口登录。每个账号独立保存登录会话、模型、署名、任务和开关。切换页面不会停止其他账号的监听。

改号后会核对本人作品 ID 摘要和创作者中心，无法确认身份时停止发送。视频发布需另外登录创作者中心。

## 3. 选择是否署名

在左上角选好账号，进入 **回复留言 → 修改 AI 署名**。选一种方式，核对预览后点 **保存**。

| 选项 | 设置方法 | 观众看到的回复示例 |
| --- | --- | --- |
| 使用署名 | 输入 1 到 12 个汉字、英文字母或数字，不能全是数字 | 阿柒：谢谢鼓励！ |
| 不署名 | 直接选中，无需清空名字 | 谢谢鼓励！ |

不署名时只发送正文。原名字会保留，切回「使用署名」即可恢复。保存后只影响当前账号后续生成的自动回复，已发评论不会改动。正在发送时请等发送结束再切换。

![测试账号选中不署名后的预览和保存按钮](docs/signature.png)

## 4. 开启、核对和停止回复

1. 确认账号和署名后，打开左侧 **评论自动回复**。开启后助手会以该账号公开回复，无需逐条确认。「其他任务审核」只控制手动任务。
2. 在 **回复留言 → 最近回复** 查看记录。显示「重开已核实」表示重新打开作品后，已在原评论下找到对应作者回复。只看到发送页回显时，请先核实再决定是否补发。
3. 要暂停某个账号，切换到该账号并关闭 **评论自动回复**。需要逐条确认时可点 **改为逐条审核**。

## 回复范围与限制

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

Mac 构建另需 Xcode 命令行工具。运行 `npm run build` 后执行 `./Install.command`。使用 `npm run package` 在 Mac 上生成双架构通用包、Windows 包及校验文件。Windows 从源码运行可在安装依赖后直接双击 `Start.cmd`。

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

# tts.electron

一个用 **Electron + Vue 3 + TypeScript** 构建的本地文字转语音（TTS）桌面应用模板，底层通过子进程调用 [audio.cpp](https://github.com/0xShug0/audio.cpp) 的 `audiocpp_cli` 完成推理。

- 纯本地运行，文本不会上传
- 默认示例使用中文优先的 `qwen3_tts` 模型 family
- 支持任意 audio.cpp 支持的 TTS family / 模型文件或目录 / 后端（CPU / CUDA / Vulkan / Metal / HIP）
- 生成 WAV、波形可视化、会话历史、参数配置、实时日志一应俱全

> 这个仓库是“模板 + 可运行应用”：把 `resources/audiocpp/` 和 `resources/models/` 替换成你自己的二进制和模型即可使用。

![TTS Electron 界面](docs/screenshot.png)

## 技术栈

| 层       | 选型                            |
| -------- | ------------------------------- |
| 桌面容器 | Electron 44                     |
| 前端     | Vue 3.5 + TypeScript            |
| 构建     | electron-vite 6 / Vite 8        |
| 打包     | electron-builder                |
| TTS 引擎 | audio.cpp CLI（ggml，本地推理） |

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 准备 audio.cpp

从 [audio.cpp Releases](https://github.com/0xShug0/audio.cpp/releases) 下载对应平台的预编译包：

- Windows x64：CPU / Vulkan / CUDA
- Linux：CPU / Vulkan
- macOS：Apple Silicon (Metal) / Intel (CPU)

解压后把 `audiocpp_cli.exe`（Linux/macOS 为 `audiocpp_cli`）**以及同目录的所有 DLL / dylib / so** 放进：

```
resources/audiocpp/
```

Windows CUDA 版本还需要把单独的 `cudart` 包解压到同一目录，否则 `ggml-cuda.dll` 无法加载。

也可以在设置里手动选择 `audiocpp_cli` 的路径，或通过环境变量指定：

```bash
# 直接指定二进制
AUDIOCPP_CLI=/path/to/audiocpp_cli

# 或指定所在目录
AUDIOCPP_DIR=/path/to/audiocpp
```

macOS 也可以使用 Homebrew：

```bash
brew tap 0xShug0/audio-cpp
brew trust 0xShug0/audio-cpp
brew install audio-cpp
```

### 3. 准备模型

从 [audio.cpp GGUF 模型仓库（ModelScope）](https://modelscope.cn/models/audio-cpp/audio.cpp-gguf)（[Hugging Face 镜像](https://huggingface.co/audio-cpp/audio.cpp-gguf)）下载一个 TTS 模型包，例如中文优先的 **Qwen3-TTS**。

把模型文件放到：

```
resources/models/qwen3_tts/
```

也可以在应用「设置 → 模型文件 / 目录」里直接选择一个 `.gguf` 文件，或指向任意目录。目录中只能包含一个 GGUF 文件（audio.cpp 会拒绝包含多个 GGUF 的目录）；多个模型请分别放在不同目录中，或直接选择单个文件。

Qwen3-TTS 有两种变体：

- **CustomVoice**：内置 9 个音色，用「设置 → 内置音色 ID」选择：`aiden`、`dylan`、`eric`、`ono_anna`、`ryan`、`serena`、`sohee`、`uncle_fu`、`vivian`（默认 `vivian`）
- **Base**：声音克隆模型，必须提供「参考音频（WAV）」，必要时还可填写参考文本

### 4. 启动

```bash
npm run dev
```

首次运行时会自动检测 `resources/audiocpp/audiocpp_cli(.exe)`；检测成功后，输入文字即可生成语音。

> 已验证环境：Windows 11 + audio.cpp 0.9.2（CPU）+ Qwen3-TTS 1.7B CustomVoice Q8_0，4 线程下一次约 100 秒。较旧版本的 `--list-devices` 不返回 JSON 时，应用会自动解析文本设备列表。

## 应用如何使用 audio.cpp

每次生成时，主进程会执行与下面等价的命令：

```bash
audiocpp_cli \
  --task tts \
  --family qwen3_tts \
  --model <模型文件或目录> \
  --text "要合成的文字" \
  --out <输出目录>/tts-xxx.wav \
  --backend best
```

需要声音克隆 / 指定音色时，会追加：

```bash
--voice-ref <参考音频.wav>
--reference-text "参考音频对应的文字"   # 可选，Qwen3 Base 等模型需要
--voice-id <内置音色 id>
```

「高级选项」中的额外参数会原样追加，例如：

```bash
--request-option temperature=0.7
```

生成的 WAV 会通过自定义协议 `tts-media://audio/<id>` 流式交给渲染进程播放；音频文件本身保存在：

- 默认：`<userData>/outputs/`（可在设置中修改）
- 打包应用同理，不会写进安装目录

### 进程与安全边界

```
渲染进程 (Vue)
    │  contextBridge: window.api
    ▼
preload (IPC 白名单)
    │  ipcRenderer.invoke / on
    ▼
主进程
    ├─ SettingsStore        持久化到 userData/settings.json
    ├─ AudioCppService      spawn audiocpp_cli，收集日志，超时/取消
    └─ tts-media: protocol  仅按内存注册的 id 提供已生成文件
```

- `nodeIntegration` 关闭、`contextIsolation` 开启
- 渲染进程只能调用 preload 暴露的固定方法，不能传任意二进制路径
- 媒体协议只接受主进程登记过的文件 id，避免路径穿越

## 项目结构

```
src/
├─ main/                 Electron 主进程
│  ├─ index.ts           窗口、生命周期、tts-media 协议
│  ├─ ipc.ts             所有 IPC handler
│  ├─ settings.ts        配置读写、默认路径解析
│  ├─ audiocpp.ts        CLI 检测 / 合成 / 取消 / 日志
│  └─ wav.ts             WAV 时长解析
├─ preload/              contextBridge API
├─ renderer/             Vue 3 界面
│  └─ src/
│     ├─ components/     输入、播放器、设置抽屉、日志
│     ├─ composables/    全局 TTS 状态
│     └─ assets/         设计系统样式
└─ shared/               主进程 / preload / 渲染进程共享类型与通道名
```

## 常用脚本

| 命令                   | 说明                       |
| ---------------------- | -------------------------- |
| `npm run dev`          | 开发模式（HMR）            |
| `npm run typecheck`    | 主进程 + 渲染进程类型检查  |
| `npm run lint`         | ESLint                     |
| `npm run build`        | 类型检查并构建到 `out/`    |
| `npm run build:win`    | 构建 Windows 安装包        |
| `npm run build:mac`    | 构建 macOS 安装包          |
| `npm run build:linux`  | 构建 Linux 安装包          |
| `npm run build:unpack` | 只生成未打包目录，便于调试 |

## 打包说明

`electron-builder.yml` 已把本地运行时通过 `extraResources` 放进安装包：

- `resources/audiocpp/` → `resources/audiocpp/`
- `resources/models/` → `resources/models/`

模型通常有数百 MB 到数 GB，如果不想把模型打进安装包，可以在打包前清空 `resources/models/`，安装后再在设置里指向外部目录。audio.cpp 的二进制/DLL 也可以采用同样的策略。

## 换成其他 TTS 模型

在「设置 → 模型 family」中填写 audio.cpp 支持的 family 名称即可，例如：

| family       | 语言               | 说明                                              |
| ------------ | ------------------ | ------------------------------------------------- |
| `qwen3_tts`  | 中 / 英 / 多语     | 默认示例；CustomVoice 有内置音色，Base 需参考音频 |
| `cosyvoice3` | 中 / 英 / 日 / 韩… | Fun-CosyVoice3                                    |
| `index_tts2` | 中 / 英 / 日…      | IndexTTS-2                                        |
| `pocket_tts` | 英 / 法 / 德…      | 轻量、启动快                                      |
| `chatterbox` | 多语               | 0.5B 声音克隆                                     |
| `kokoro_tts` | 多语               | 82M 轻量模型                                      |

完整列表与各模型参数请参考 [audio.cpp 模型文档](https://github.com/0xShug0/audio.cpp#supported-models) 和对应的 `docs/models/*.md`。

## 已知限制

- 文字通过命令行参数传入，建议单次不超过 12000 字（应用已限制）；Windows 命令行本身也有长度上限。
- `--task tts` 为离线生成，点“生成语音”后需等待整段合成完成才播放。若需要流式输出，可把 `AudioCppService` 改为调用 `audiocpp_server` 的 HTTP/WebSocket 接口。
- 模型和 audio.cpp 的许可证由各自项目决定，分发安装包前请确认合规。

## 参考

- [audio.cpp](https://github.com/0xShug0/audio.cpp)
- [audio.cpp CLI 使用文档](https://github.com/0xShug0/audio.cpp/blob/main/docs/usage.md)
- [audio.cpp GGUF 模型（ModelScope）](https://modelscope.cn/models/audio-cpp/audio.cpp-gguf)
- [electron-vite](https://electron-vite.org)

## License

[MIT](./LICENSE)

# TTS models

把 audio.cpp 的 GGUF 模型放到这里，例如：

```
resources/models/qwen3_tts/qwen3-tts-12hz-1.7b-customvoice-q8_0.gguf
```

然后在应用的「设置 → 模型 family / 模型文件或目录」中选择对应文件或目录。

目录中只能包含一个 GGUF 文件；多个模型请分目录存放，或直接选择单个文件。

模型下载：

- Hugging Face: https://huggingface.co/audio-cpp/audio.cpp-gguf
- ModelScope: https://www.modelscope.cn/models/HereIsMark/audio.cpp-gguf

模型文件体积较大，默认不提交到 git（见 `.gitignore`）。

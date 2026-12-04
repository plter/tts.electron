# audio.cpp runtime

把 audio.cpp 的 CLI 运行文件放在这里：

- Windows：`audiocpp_cli.exe` + 同目录的所有 `.dll`
- Linux：`audiocpp_cli` + 同目录的 `.so`
- macOS：`audiocpp_cli` + 同目录的 `.dylib`

下载地址：https://github.com/0xShug0/audio.cpp/releases

Windows CUDA 版本还需要把单独的 `cudart` 包解压到同一目录。

这些文件体积较大，默认不提交到 git（见 `.gitignore`）。也可以在应用的「设置」中指定其他路径。

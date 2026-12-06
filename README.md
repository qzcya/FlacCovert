# FLAC Batch Converter — Local Dependencies Edition

网页运行时的 FFmpeg、WASM、Worker 和 JSZip 均从项目自身目录加载，不再从 unpkg 或 jsDelivr 下载。

## 第一次准备（Windows）

1. 安装 Node.js LTS（只用于准备本地依赖，不参与网页转换）。
2. 双击 `prepare-vendor.bat`。
3. 等待脚本从 npm 下载固定版本依赖，并复制到 `vendor/`。
4. 双击 `start-local-server.bat`，浏览器打开 `http://localhost:8000`。

如果已经准备好 `vendor/`，以后使用网页不需要再运行准备脚本。

## 文件结构

```text
flac_mp3_batch_project/
├── index.html
├── styles.css
├── app.js
├── package.json
├── prepare-vendor.bat
├── start-local-server.bat
├── vendor/
│   ├── jszip.min.js              # 由准备脚本生成
│   └── ffmpeg/
│       ├── esm/                  # @ffmpeg/ffmpeg ESM 模块和 worker
│       └── core/                 # ffmpeg-core.js 和 ffmpeg-core.wasm
└── README.md
```

## GitHub Pages 部署

运行 `prepare-vendor.bat` 成功后，将整个项目（包括生成的 `vendor/` 目录）上传到 GitHub 仓库，再启用 GitHub Pages。不要只上传 HTML/CSS/JS，否则本地依赖资源会缺失。

## 注意

- 本项目采用本地自托管依赖；准备依赖时需要联网一次。
- 网页应通过 localhost 或 HTTPS 访问，不建议直接双击 `index.html`，因为浏览器可能限制 `file://` 下的 ES Module 和 Worker。
- 转换在浏览器本地执行。超大批量文件可能消耗较多内存。
- 源 FLAC 没有封面或歌词时，程序不会自动生成。

# FLAC Batch Converter

一个在浏览器本地运行的 FLAC 批量转 MP3 工具。转换后的 MP3 会写入 ZIP 文件。

## 文件结构

- `index.html`：页面结构
- `styles.css`：页面样式
- `app.js`：转换、元数据读取和 ZIP 打包逻辑

## 使用方法

1. 将整个文件夹下载并解压。
2. 推荐通过本地 HTTP 服务打开（避免浏览器对 `file://` 页面的模块/Worker 限制）：
   - 在项目目录地址栏输入 `cmd` 并回车；
   - 执行 `python -m http.server 8000`；
   - 浏览器访问 `http://localhost:8000`。
3. 也可部署到 GitHub Pages 后访问。
4. 首次使用需要联网加载 FFmpeg 转码核心及 JSZip。
5. 添加 FLAC 文件，选择码率，点击“开始转换并打包 ZIP”。

本版本同时将 FFmpeg 的 `worker.js` 转为 Blob URL 加载，以降低直接通过 `file://` 打开时出现跨域 Worker 错误的概率；若浏览器仍限制本地文件访问，请使用上述 localhost 方式。

## 元数据说明

程序读取 FLAC Vorbis Comments 和 FLAC 内嵌图片，并尝试写入 MP3 ID3 标签，包括歌名、歌手、专辑、专辑封面、歌词、曲目号、年份、流派等。源文件中不存在的信息不会自动生成。外置 `.lrc` 歌词目前尚未自动匹配导入。

## 注意事项

- 音频在本机浏览器内处理，不会上传到本项目的服务器。
- 首次加载 FFmpeg 核心需要网络连接。
- 建议大批量文件分批转换，以避免浏览器内存不足。
- 不同播放器对内嵌歌词标签的支持可能不同。

# 离线 EXE 公告发布流程

系统公告保存在 `src/system-announcements/releases.json`，会随前端构建产物一起嵌入 EXE。正式版不会从网络获取公告，也不会把单台电脑的运行时公告记录当作发布内容。

## 每次发布

1. 先更新 `package.json` 中的 `version`。
2. 为当前版本登记一项或多项公告：

   ```powershell
   npm run announcement:add -- --kind feature --area 画布 --title "新增功能" --summary "面向用户的更新说明" --tags "画布,新增功能"
   ```

3. 如果是新版本，可以同时指定发布批次标题和摘要：

   ```powershell
   npm run announcement:add -- --version 0.2.0 --release-title "AI 牛肉丸画布 0.2.0 更新" --release-summary "本版本的主要变化。" --kind feature --area 画布 --title "新增功能" --summary "面向用户的更新说明" --tags "画布,新增功能"
   ```

4. 执行校验：

   ```powershell
   npm run announcement:verify
   ```

5. 打包桌面 EXE：

   ```powershell
   npm run package:desktop-exe
   ```

`npm run build` 已包含公告校验，因此公告版本与 `package.json` 不一致、字段缺失、ID 重复或日期错误时会阻止打包。

## 用户端行为

- 新安装：首次启动自动显示当前版本公告。
- 升级安装：公告内容指纹变化后自动显示一次。
- 同一版本再次启动：用户已确认后不重复自动显示。
- 顶部公告入口：始终可以手动打开当前版本公告。

已读状态继续使用 `dark-ai-system-announcement-seen-v1`，不会删除旧数据。项目数据、图片资源和其他 IndexedDB 内容不参与公告迁移。

开发环境修改 `releases.json` 后，Vite 热更新会重新读取当前发布批次。正式公告必须进入该清单，运行时不会在单台电脑上另行生成公告。

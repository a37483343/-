# 离线 EXE 公告发布流程

系统公告保存在 `src/system-announcements/releases.json`，会随前端构建产物一起嵌入 EXE。正式版不会从网络获取公告，也不会把单台电脑的运行时公告记录当作发布内容。Vite 会同时写入当前 Git 提交和本地源码指纹，避免代码已更新但公告仍沿用旧的已读版本。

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

登记命令会把批次日期更新为当天。`npm run build` 已包含公告校验，因此公告版本与 `package.json` 不一致、字段缺失、ID 重复或日期错误时会阻止打包。

开发版和打包版会自动在公告顶部增加一条“版本同步”记录，并把当前提交与源码状态写入公告指纹。这样代码变化后会重新判定公告是否已读，但正式对外发布前仍应登记面向用户的更新说明。

## 用户端行为

- 新安装：首次启动自动显示当前版本公告。
- 升级安装：公告内容或随包源码指纹变化后自动显示一次。
- 同一版本再次启动：用户已确认后不重复自动显示。
- 顶部公告入口：始终可以手动打开当前版本公告。

已读状态继续使用 `dark-ai-system-announcement-seen-v1`，不会删除旧数据。项目数据、图片资源和其他 IndexedDB 内容不参与公告迁移。

开发环境修改 `releases.json` 或应用源码后，Vite 热更新会重新读取公告和本地源码指纹；产生新的 Git 提交后会自动刷新页面。正式公告必须进入清单，运行时不会从网络生成公告。

完全离线的已发布 EXE 不可能在不安装新文件的情况下收到后续公告。这里的“实时更新”指开发时立即刷新，以及每次构建自动绑定当前代码版本；终端用户仍需安装新的 EXE 才能看到下一批公告。

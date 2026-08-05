# 离线 EXE 公告发布流程

系统公告保存在 `src/system-announcements/releases.json`，会随前端构建产物一起嵌入 EXE。正式版不会从网络获取公告，也不会把单台电脑的运行时记录当作发布内容。公告未读版本只由正式公告清单生成，普通代码改动不会导致公告重复弹出。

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

开发版和打包版只展示公告清单中的正式更新，不再自动增加构建号或“版本同步”卡。正式对外发布前应登记面向用户的更新说明。

## 用户端行为

- 新安装：首次启动自动显示当前版本公告。
- 升级安装：正式公告内容发生变化后自动显示一次。
- 同一版本再次启动：用户已确认后不重复自动显示。
- 顶部公告入口：始终可以手动打开当前版本公告。

已读状态继续使用 `dark-ai-system-announcement-seen-v1`，不会删除旧数据。项目数据、图片资源和其他 IndexedDB 内容不参与公告迁移。

开发环境修改 `releases.json` 后，Vite 热更新会重新读取公告；普通应用源码或 Git 提交变化不会改变已读状态。正式公告必须进入清单，运行时不会从网络生成公告。

完全离线的已发布 EXE 不可能在不安装新文件的情况下收到后续公告。这里的“实时更新”指开发时修改公告清单后立即刷新；终端用户仍需安装包含新公告的 EXE 才能看到下一批公告。

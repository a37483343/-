# 暗色 AI 节点画布

这是一个 React + TypeScript + Vite 项目，用于在本地运行暗色节点式 AI 工作台。

固定访问地址：

```text
http://127.0.0.1:5175/
```

## 启动

日常使用推荐后台启动，不会弹出 PowerShell 窗口：

```bash
npm.cmd run dev:background
```

如果需要查看 Vite 实时日志，再使用前台调试命令。这个命令会占用当前终端窗口：

```bash
npm.cmd run dev
```

如果需要开机或登录后自动保活本地服务：

```bash
npm.cmd run dev:autostart
```

移除自动保活任务：

```bash
npm.cmd run dev:autostart:remove
```

也可以双击 `start-site-hidden.vbs` 隐藏启动本地服务。

## 构建

```bash
npm.cmd run build
```

## 主要目录

- `src/main.tsx`：唯一入口。
- `src/App.tsx`：唯一主组件。
- `src/store/apiStore.ts`：文本大模型 Provider、Model、API Key 和连接状态。
- `src/store/workflowStore.ts`：画布节点、连线、图片 Provider、日志和本地状态。
- `src/services/llm/*`：统一文本模型调用封装。
- `src/services/imageGeneration.ts`：统一图片生成调用入口。
- `scripts/dev-server.cjs`：固定 5175 端口的 Vite supervisor。
- `scripts/start-dev-server.cjs`：纯 Node 后台启动器，不再经过 PowerShell。

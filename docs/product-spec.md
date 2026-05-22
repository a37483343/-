# Product Spec

本文档是当前项目的产品上下文基线。后续不要再依赖历史对话来判断产品方向；除非用户明确更新，本文件只以当前代码、现有文档和最新要求为准。

## 1. 当前产品定位

当前产品是一个本地运行的 AI 节点画布应用，技术栈为 React、TypeScript、Vite、Zustand、localStorage 和 IndexedDB。

产品主线是自由画布，而不是旧的导演/分镜固定工作流。用户先在项目工作台创建或选择本地项目，再进入项目内的无限画布。每个项目有独立的画布节点、连线、视口、运行日志、知识库和图片资产。

当前主页面由 `src/components/WorkflowCanvas.tsx` 实现，画布状态由 `src/store/workflowStore.ts` 的 `canvasNodes`、`canvasEdges`、`viewport`、`canvasPrefs` 等字段驱动。文本模型 Provider 由 `src/store/apiStore.ts` 管理；图片 Provider 由 `workflowStore.imageProviders` 管理。两套 Provider 目前不要混为一谈，除非单独规划迁移。

核心使用场景：

- 在画布上自由创建、摆放、选择、移动和连接节点。
- 用 Prompt、文本、图片预览、模型调用、结果、Agent 等节点组织 AI 创作流程。
- 配置文本大模型和图片生成服务。
- 运行模型调用节点，生成文本或图片，并把结果沉淀回画布节点。
- 把本地图片、剪贴板图片和 AI 助手图片放入画布，作为预览或参考图。
- 在同一项目内维护知识库和 AI 助手上下文。

## 2. 无限画布核心交互

画布是当前产品的第一工作区。默认项目画布包含 API 设置、Prompt、模型调用、结果节点。

核心交互规则：

- 画布节点使用世界坐标 `position` 和 `size` 持久化。
- 视口使用 `viewport.x`、`viewport.y`、`viewport.zoom` 持久化。
- 缩放范围为 `0.25` 到 `1.8`。
- 鼠标滚轮在画布空白区域缩放，并以鼠标位置为缩放中心。
- 按住鼠标中键拖动画布平移。
- 左键拖拽空白区域框选节点。
- 点击节点单选；按住 Shift、Ctrl 或 Meta 点击可追加/切换多选。
- 拖动已选节点时，多选节点一起移动。
- 节点拖动时会按 32px 网格和附近节点边界吸附，并显示吸附参考线。
- 当前只允许文本节点在 UI 上用拖拽手柄调整尺寸；其他节点的尺寸主要由默认值或导入/生成流程决定。
- 小地图可开关，点击小地图可以把对应世界位置移动到视口中心。
- 选中多个节点时，浮动工具支持左/中/右、上/中/下对齐，横向/纵向等距分布，以及吸附到网格。
- Delete 或 Backspace 删除当前选中节点或连线；输入框、文本域、选择器等可编辑区域内不触发画布删除。
- 支持拖入 PNG、JPG、WebP 图片生成图片节点。
- 支持粘贴剪贴板图片生成图片节点；右键菜单也提供粘贴入口。
- 支持导入 JSON 画布文件，格式必须包含 `nodes` 和 `edges`，可选 `viewport`。

## 3. 节点系统规则

当前画布节点类型由 `CanvasNodeType` 定义：

- `api`：API 设置节点。
- `prompt`：Prompt 节点，输出文本。
- `model-call`：模型调用节点，是当前生成流程的核心可执行节点。
- `result`：结果节点，接收和输出图片。
- `text`：文本节点，接收和输出文本。
- `image`：图片预览节点，接收和输出图片。
- `video`：视频占位节点，当前只提供可连接输出，占位真实生成能力。
- `audio`：音频占位节点，当前只提供可连接输出，占位真实生成能力。
- `agent`：Agent 节点，可执行文本模型调用并结合知识库上下文。
- `generator`：历史兼容类型，加载时归一化为 `model-call`，不要作为新产品方案继续扩展。

节点端口由 `src/canvas/nodeRegistry.ts` 定义。连线必须从输出端口连到输入端口，并且端口类型必须一致。端口类型包括 `text`、`image`、`video`、`audio`、`json`。

当前主要端口规则：

- Prompt 节点输出 `text`。
- Text 节点输入 `sourceText`，输出 `text`。
- Image/Result 节点输入 `source`，输出 `image`。
- Model-call 节点输入 `prompt` 文本、`references` 图片，输出 `generatedImages` 图片和 `generatedText` 文本。
- Agent 节点输入 `input` 文本，输出 `output` 文本。

连线语义类型：

- `prompt`：文本作为模型提示词输入。
- `reference`：图片作为模型参考图输入。
- `result`：生成图片输出到图片/结果节点。
- `text-result`：生成文本输出到文本节点。

执行规则：

- 只有注册为 executable 的节点可以被 `runCanvasNode` 执行；当前主要是 `model-call`、兼容的 `generator`、`agent`。
- 执行前由 `graphCompiler` 校验目标节点、端口存在性、端口类型匹配、依赖环和必填输入。
- 编译计划只包含目标节点的上游依赖路径。
- 非可执行上游节点只作为数据来源，不会被执行。
- 节点运行状态写入 `status` 和 `error`，成功结果写入 `textOutput`、`outputAssetIds`、`generationHistory`。

## 4. 图片节点规则

图片资产存储在 IndexedDB，数据库名为 `dark-ai-canvas-assets`，对象仓库为 `assets`。画布节点只保存图片资产 id，不直接把大图数据塞进节点状态。

图片节点来源：

- 上传图片文件。
- 拖拽图片到画布。
- 粘贴剪贴板图片。
- 从 AI 助手图片池拖入或插入。
- 图片生成流程自动创建结果节点。
- 从模型调用节点的生成历史创建图片结果节点。

图片节点与结果节点规则：

- `image` 是图片预览节点，适合放本地素材、参考图或助手图片。
- `result` 是结果节点，适合承接生成输出。
- 两者都可作为图片输出源连接到模型调用节点的 `references` 输入。
- 连接到模型调用节点后，节点中的 `assetId` 和 `outputAssetIds` 都可以进入参考图预览集合。
- 双击图片可打开大图预览。
- 图片预览弹窗支持下载。
- 删除节点时，只删除不再被任何剩余节点引用的孤立图片资产。
- 删除项目时，会扫描项目 workflow 中的图片资产 id，并清理对应 IndexedDB 图片资产。

图片预览尺寸规则：

- 上传/插入图片会读取真实宽高。
- 图片预览节点会按原图比例计算尺寸，并限制在最小 `260x180`、最大 `900x720` 范围内。
- 生成图片创建的结果节点默认尺寸为 `560x315`。

## 5. 生图流程规则

当前真实接入的生成主线是 `model-call` 节点的图片生成模式。

生图输入：

- 模型调用节点自身的 `prompt`。
- 连接到 `prompt` 输入端口的上游文本节点内容。
- 连接到 `references` 输入端口的上游图片节点资产。

生图配置字段：

- `mode`：当前图片生成使用 `image`。
- `providerId`：图片 Provider id。
- `model`：图片模型。
- `aspectRatio`：支持 `1:1`、`2:3`、`3:2`、`4:5`、`5:4`、`9:16`、`16:9`。
- `imageSize`：支持 `1K`、`2K`、`4K`，仅 Gemini 图片 Provider 在 UI 中显示分辨率选择。
- `count`：支持 1 到 4 张。
- `strength`：当前存储字段存在，但当前 UI/执行流程没有实质使用。

Provider 规则：

- 默认图片 Provider 包括 OpenAI Image 和 Gemini Image。
- OpenAI Image 默认模型为 `gpt-image-2`。
- Gemini Image 默认模型为 `gemini-3-pro-image-preview`，模型列表还包含 `gemini-2.5-flash-image`。
- 图片 API 配置必须有 Base URL、API Key 和模型。
- OpenAI 图片生成当前不允许参考图输入；如果模型调用节点有图片参考，应断开参考图或切换 Gemini Image。
- Gemini 4K 请求会降级为 2K 请求以提高浏览器流程稳定性，然后按目标规格做尺寸归一。

生图输出：

- 调用 `generateImage` 后，每张返回图片保存为 IndexedDB 图片资产。
- 每张图片生成一个 `result` 节点，位置在模型调用节点右侧，纵向排列。
- 自动创建从模型调用节点到结果节点的 `result` 连线。
- 模型调用节点保存 `outputAssetIds` 和最多 30 条 `generationHistory`。
- 生成历史支持设为当前输出、创建结果节点、删除历史项。
- 运行日志记录开始、成功、失败、耗时、Provider 和模型。

文本/Agent 相关生成规则：

- `model-call` 切换为 `text` 模式时，会调用文本 Provider，成功后自动创建文本节点并用 `text-result` 连线连接。
- `model-call` 切换为 `agent` 模式时，会转交 Agent 执行逻辑。
- 独立 `agent` 节点会结合知识库上下文调用文本模型，并把输出写入新文本节点和知识库。
- `video`、`audio` 模式目前是占位，UI 可选择但真实生成能力尚未接入。

## 6. 工具栏、右键菜单、快捷操作规则

顶部工具栏当前提供：

- 添加 API 设置节点。
- 添加 Prompt 节点。
- 添加模型调用节点。
- 添加图片预览节点。
- 添加结果节点。
- 运行当前选中节点；如果未选中，则运行画布中的第一个模型调用节点。
- 停止运行节点；当前实现是把运行中的节点标记为 error，并写入“已手动停止”。
- 导入 JSON 画布。
- 清空画布。
- 开关小地图。
- 开关知识库面板。
- 查看系统公告。
- 切换日间/夜间主题。
- 开关运行日志抽屉。

右键菜单当前提供：

- 上传图片。
- 添加文本节点。
- 添加图片预览节点。
- 添加图片生成节点。
- 添加视频节点。
- 添加音频节点。
- 添加 Agent 节点。
- 适应屏幕。
- 粘贴图片。

连接快捷操作：

- 选中有输出端口的节点后，节点左右两侧显示连接手柄。
- 从连接手柄拖到兼容节点时自动创建连线。
- 从连接手柄拖到空白区域时，弹出下一步动作菜单，可创建文本、图片、视频、音频或 Agent 后续节点。
- 如果新节点与起点输出兼容，会自动连线；不兼容则只创建节点。
- 拖到不兼容节点或自身节点时不创建连线，并提示原因。
- 悬停连线时出现剪刀按钮，可断开连线。
- 选中连线后可按 Delete 删除。

节点内快捷操作：

- 文本和 Prompt 节点支持复制、编辑、下载文本。
- 文本和 Prompt 节点可直接选择文本模型并生成文本，结果覆盖节点文本。
- 模型调用节点内可切换图片、视频、音频、文本、Agent 模式。
- 图片生成模式可选模型、比例、数量，以及 Gemini 分辨率。
- Agent 节点可选择工作流模板，并运行 Agent。
- 图片节点支持双击预览和下载。

## 7. 已废弃或不要再实现的方案

不要把旧导演/分镜固定工作流当作当前产品源头。相关旧代码仍存在，但不是当前渲染产品主线。

不要继续扩展这些旧方案作为新功能方向：

- 固定的 director/storyboard 工作流。
- 旧 `WorkflowNodeType` 的 `api -> script -> split -> polish -> output` 管线。
- 旧 `nodes`、`edges`、`selectedNodeId`、`director`、`modelCall`、`shots`、`selectedShotIds` 作为新功能主状态。
- 旧 NodeLibrary、NodeConfigPanel、TaskQueuePanel、OutputPanel、RunLogPanel、TopToolbar、WorkflowNode 作为当前 UI 主架构。
- 把 `generator` 当成新的节点类型继续设计；它只应作为历史兼容输入，被归一化到 `model-call`。
- 在没有迁移方案的情况下删除旧持久化字段。
- 把文本 Provider 和图片 Provider 直接合并进同一个状态模型；这需要单独架构规划和数据迁移。
- 在 `WorkflowCanvas.tsx` 里继续堆大块新逻辑；该文件已经过大，新功能应优先拆到 focused module 或 hook。

当前不要实现为真实能力的占位：

- 视频生成节点的真实生成链路。
- 音频生成节点的真实生成链路。
- 复杂自动编排/工具调用能力，如果会改变数据模型，应先规划。

## 8. 未来开发优先级

优先级应围绕当前自由画布主线推进。

P0：稳定当前画布核心

- 保持 `canvasNodes`、`canvasEdges`、端口、`generationConfig` 和项目级持久化兼容。
- 修复画布交互、节点连接、删除图片资产、导入 JSON、运行日志等当前路径中的明显问题。
- 保证 TypeScript 检查通过。

P1：完善图片生成工作流

- 强化模型调用节点的图片输入/输出体验。
- 继续完善生成历史、设为输出、从历史创建节点、参考图预览。
- 明确 OpenAI 与 Gemini 图片能力差异，避免在 UI 中暴露不可运行组合。
- 改进图片尺寸、下载、资产清理和错误提示。

P2：拆分 `WorkflowCanvas.tsx`

- 优先抽离顶部工具栏、边渲染层、节点渲染、右键菜单、日志抽屉、导入逻辑、API 节点 UI、模型调用节点 UI。
- 拆分时保持行为不变，避免把重构和新功能混在一起。

P3：Provider 和 API 配置体验

- 保持文本 Provider 在 `apiStore`、图片 Provider 在 `workflowStore.imageProviders` 的边界。
- 如果要合并 Provider 模型，先写迁移方案，再改存储结构。
- 增强 Provider 测试、状态反馈和模型列表维护。

P4：Agent 与知识库

- 在不破坏画布数据模型的前提下，完善 Agent 节点与知识库上下文的关系。
- 让 Agent 输出更容易插入画布、连接后续节点、沉淀为项目知识。

P5：清理旧工作流

- 清理必须独立进行，不和功能开发混在同一改动。
- 先移除无引用旧 UI，再处理旧 hook/service，再处理 CSS 和旧 store 字段。
- 涉及 localStorage 或 IndexedDB 的变更必须有迁移或兼容策略。

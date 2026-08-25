# 运营工作台商业平台部署手册

## 当前业务流程

1. 无限画布和本地项目免费使用，运营工作台需要永久版权益。
2. 用户一次性支付 `299 元`后，系统永久开通运营工作台并发放 `500 运营积分`。
3. 永久版到账的 500 运营积分不设有效期，仅用于运营工作台内已启用的平台托管语言、图片、视频和音频任务。
4. 管理员在“AI 服务”中设置总开关、能力开关、中转 URL、加密 Key、模型成本、销售价和积分。
5. 模型调用先冻结积分；成功后结算，失败或上游非 2xx 响应自动退款。
6. 未配置微信支付时使用人工确认；启用微信 Native 支付后自动到账和发放权益。
7. 一个 Skill 可先获得整单报价并统一预扣，子调用分别结算；失败子项自动退款。运营报价只接受平台模型，自定义服务只在无限画布中使用且不进入运营积分账本。

默认积分汇率为 `100 运营积分 = ¥1`。永久版和充值商品的到账积分都可以在“套餐配置”中修改。积分批次保留来源，永久版到账积分与充值积分均不设有效期。

## 本地启动

需要 Node.js 24。开两个终端：

```powershell
npm run dev:business-server
npm run dev
```

打开 `http://127.0.0.1:5175/?business=account`。本地管理员仅用于开发：

```text
邮箱: admin@canvas.local
密码: ChangeMe123!
```

本地数据库位于 `server/data/business.sqlite`。管理后台可使用“模拟支付回调”API测试自动发放，不需要真实付款。

## AI 服务配置

当前运行链已覆盖平台托管语言、图片生成、图片编辑、视频和音频接口。浏览器只保存平台占位凭据，真实 Key 始终由服务端解密后转发。前端会从 `/api/ai/catalog` 同步已启用模型，管理员可新增、编辑、关闭或删除没有历史任务的服务商与模型。

计费支持请求、图片、视频秒数、Token 和字符五种单位。Token 模型分别配置输入/输出每百万 Token 积分：请求前按最大输出量预扣，上游返回 `usage` 后按实际输入/输出结算并退还差额；图片按返回张数、视频按秒数、音频按字符数结算。服务商并发上限已在任务入队时强制执行，异步上游返回等待状态时任务保持运行中，不会提前确认消费。

进入“管理后台 > AI 服务”：

1. 设置平台总开关和语言、图片、视频、音频能力开关。
2. 填写 OpenAI 兼容中转站 Base URL 和平台共享 Key。
3. 设置超时时间与并发限制。
4. 为每个模型设置上游成本、用户售价和每单位积分。
5. 开启服务商与需要使用的模型。

管理员自己的运营调用还可以在同一页面配置“管理员专属运营中转”：新增一个或多个专属服务商，点击“同步模型”读取上游模型目录，也可以手动添加模型 ID，再按语言、图片、视频、音频类型绑定默认路由。每条能力路由和每个运营模型都可以设置主中转、备用中转及各自的上游模型 ID；默认只请求主中转，遇到网络超时、408、425、429 或 5xx 等可重试故障才切换备用中转。主备切换沿用同一个 AI 任务和积分预扣，只结算一次，并在任务快照中记录最终中转和失败尝试。模型与价格列表还支持把每个运营模型精确绑定到指定专属中转和上游模型，例如分别绑定 GPT Image 2、Nano Banana 2 和 Nano Banana Pro。专属中转只对当前管理员账号生效，不进入普通用户模型目录；未绑定的类型自动使用平台共享中转。管理员专属 Key 仍由服务端加密保存，异步任务不会因后台修改而丢失路由。

平台真实 Key 使用 AES 加密后保存在服务器数据库，读取接口只返回“是否已经配置”。运营工作台仅请求本站 `/api/managed/v1`；普通用户只能使用后台配置的平台共享 Key，管理员可按路由使用自己的专属 Key，但不会回退到无限画布用户 Key。无限画布的“云端加密”服务独立保存用户配置，并通过 `/api/canvas/custom/v1` 转发，不扣运营积分。

上游成本使用百万分之一货币单位保存，销售价使用人民币分保存，积分使用整数保存。修改价格不会修改历史 AI 任务的价格快照。

后台还会按“成本缓冲 + 固定开销 + 目标毛利率”计算动态最低售价，并与每个模型的手工最低售价取较高值。未达到底线的模型不能启用或调用，避免上游调价后继续亏损。

## 运营工作台与 PSD 导出

运营板块已从自由画布拆成稳定路由：`/operations`、`/operations/skills`、`/operations/history`、`/operations/image` 和 `/operations/video`。页面仍复用同一用户、项目和资产数据，但登录、永久版权益、任务历史与计费由服务端统一控制。

Skill 管理中的“发布到运营工作台”只更新当前浏览器的本地快照，适合先本地预览；点击“同步到网站/部署包”后，已发布 Skill 会写入服务端 `published_image_skills` 表，并同步生成 `config/published-image-skills.json` seed。客户运营工作台启动时会读取服务端已同步 Skill，并与系统内置 Skill、本地临时 Skill 合并展示；重新部署到云服务器时，这个 seed 会随代码包上传，线上服务启动后自动导入，不需要在网站后台重新新增。同一个 Skill ID 再次同步会覆盖网站版本。

图片编辑结果按当前编辑状态和原始画布尺寸导出，并在下载前回读文件，验证尺寸和结果完整性。图片放大功能已经移除，上线验收不再包含 2×/4× 放大流程。

## 雨云香港服务器部署

### 1. 服务器准备

- Ubuntu 24.04 LTS，建议至少 2 核 4 GB。
- 安装 Docker Engine、Docker Compose 插件和 Nginx。
- 将域名 A 记录指向服务器独立 IP。
- 对外只开放 `22`、`80` 和 `443`，`8788` 只监听本机回环地址。

### 2. 环境变量

```bash
cp .env.example .env
openssl rand -hex 32
```

替换管理员邮箱、强密码、加密密钥、客服微信、中转站和正式域名。生产环境保留默认管理员密码或默认加密密钥时，服务会拒绝启动。

### 3. 微信 Native 支付

没有微信支付商户资料时保持：

```env
WECHAT_PAY_ENABLED=false
```

启用自动支付需要商户号、绑定的 APPID、APIv3 密钥、商户证书序列号、商户私钥、微信支付公钥及其 ID，并配置公网 HTTPS 回调：

```env
WECHAT_PAY_ENABLED=true
WECHAT_PAY_NOTIFY_URL=https://your-domain.example.com/api/payments/wechat/notify
WECHAT_PAY_REFUND_NOTIFY_URL=https://your-domain.example.com/api/payments/wechat/refund-notify
```

将证书文件放在服务器项目目录的 `deploy/secrets/`：

```text
deploy/secrets/apiclient_key.pem
deploy/secrets/wechatpay_public_key.pem
```

该目录已被 Git 和 Docker 构建上下文忽略，通过 Compose 只读挂载到 `/run/secrets/wechat`。不要把私钥粘贴进前端、提交到 Git 或写入日志。

支付回调会验证公钥序列号、SHA256-RSA 签名、5 分钟时间窗、商户号、APPID、订单号、金额和币种，再在单个数据库事务中发放永久权益和积分。重复回调不会重复发放。

支付闭环同时包括主动查单、安全关单、订单超时自动关闭、切换人工付款、管理员全额退款、退款回调和定时状态同步。微信订单只有在确认未支付并关单成功后，才会创建关联的人工付款订单；状态无法确认时不会引导用户转账。后台“收款订单”包含退款管理中心，可主动同步或重试异常退款；“任务与支付事件”保留支付与退款回调记录。正式上线前必须使用真实商户号与测试订单完成一次 Native 下单、主动查单、支付回调、关单、切换人工付款、退款、退款回调和退款查询的全链路联调。

## 账户与运营安全

- 未登录用户第一次操作画布、生成、账户或项目功能时，会打开统一登录窗口；登录成功后恢复原点击操作。
- 支持邮箱密码、邮箱验证码登录注册；手机号登录和手机号注册由后端能力开关控制。默认仅展示可用的邮箱方式，只有同时配置短信通道并显式开启 `AUTH_PHONE_REGISTRATION_ENABLED=true` 时，前端才展示手机号注册。
- 登录和注册接口按 IP 限流；验证码同时按 IP、目标地址、60 秒冷却和每小时上限控制，错误验证码限制尝试次数。
- 验证码只保存带服务端密钥的摘要，生产环境禁止在 API 响应中返回明文验证码。
- 登录成功、失败、风控拦截、验证码发送和身份绑定都会写入“管理后台 > 登录安全”；IP 仅保存不可逆摘要。
- 已属于其他用户的邮箱或手机号不会自动合并。系统会拦截并记录事件，由客服核验订单、永久权益和积分后处理，避免错误合并资金账户。
- 用户可修改密码；修改后旧会话全部失效并重新签发当前会话。
- 管理员可冻结或解冻客户账户，冻结后现有会话无法继续访问业务接口。
- 到账与退款会生成站内通知；账户页展示 AI 任务实扣积分和最近通知。
- 后台任务中心可查看任务用户、服务商、模型、预扣/实扣积分、错误和状态，并可取消运行中的异常任务后自动退还预扣积分。

### 邮件与短信验证码发送器

服务端通过两个私有 HTTPS Webhook 对接任意邮件和短信供应商：

```env
AUTH_EXPOSE_DEVELOPMENT_CODES=false
AUTH_EMAIL_WEBHOOK_URL=https://auth-delivery.example.com/email
AUTH_SMS_WEBHOOK_URL=https://auth-delivery.example.com/sms
# 默认关闭手机号注册；开启前请确认短信通道、风控和合规流程已就绪
AUTH_PHONE_REGISTRATION_ENABLED=false
AUTH_DELIVERY_BEARER_TOKEN=replace-with-a-long-random-token
```

Webhook 接收 `POST application/json`，请求体固定为：

```json
{
  "channel": "email",
  "target": "user@example.com",
  "code": "123456",
  "purpose": "login",
  "expiresInMinutes": 10
}
```

`channel` 为 `email` 或 `phone`，`purpose` 为 `login`、`register` 或 `bind`。手机号登录需要短信通道可用；手机号注册还必须设置 `AUTH_PHONE_REGISTRATION_ENABLED=true`，否则 `/api/public/config` 会返回不可用且 `/api/auth/code/request` 会直接拒绝，避免前端隐藏后仍可被直接调用。发送服务返回任意 `2xx` 即视为成功；超时或非 `2xx` 时验证码挑战会删除，用户可重试。国内短信上线前需要完成短信签名、模板和服务商实名审核。

### 4. 构建并启动

```bash
docker compose -f docker-compose.production.yml up -d --build
docker compose -f docker-compose.production.yml logs -f --tail=100
curl http://127.0.0.1:8788/api/health
```

数据库保存在 Docker 持久卷 `canvas-business-data`，重建容器不会清空用户、订单、积分和价格历史。

### 4.1 从本地一键发布到雨云

Windows 本地开发机可直接运行：

```text
双击项目根目录的 一键部署到雨云.cmd
```

也可以在 PowerShell 中运行：

```powershell
.\scripts\deploy-rainyun.ps1
```

脚本会先执行本地生产构建和业务服务测试，然后打包当前工作区代码，上传到雨云服务器，创建新的 `/opt/canvas/releases/<时间戳>` 版本，切换 `/opt/canvas/current`，重建 `canvasprod` Docker 服务，并验证 `https://anzanz.top/api/health`。

生产数据库、SMTP 密钥、管理员密码和备份目录保留在服务器 `/opt/canvas/shared`、`/opt/canvas/backups` 和 Docker 数据卷中，不会从本地覆盖。

常用参数：

```powershell
.\scripts\deploy-rainyun.ps1 -SkipTests
.\scripts\deploy-rainyun.ps1 -DryRun
.\scripts\deploy-rainyun.ps1 -Help
```

上线失败时脚本会把 `/opt/canvas/current` 切回上一个 release 并尝试恢复旧容器。

### 5. Nginx 与 HTTPS

1. 复制 `deploy/nginx/canvas-business.conf` 到 `/etc/nginx/sites-available/canvas-business`。
2. 将 `server_name` 替换为真实域名并建立 `sites-enabled` 软链接。
3. 运行 `nginx -t` 后重载 Nginx。
4. 使用 Certbot 或雨云证书服务开启 HTTPS。

生产 Cookie 带 `Secure` 标记，微信支付回调也要求公网可访问地址，正式站必须使用 HTTPS。

## 日常运营与对账

- 每日核对支付交易、订单、永久权益和积分发放数量。
- 查看 AI 任务成功率、积分消费、上游成本、模型销售额和预计毛利。
- 设置上游余额、异常并发、用户单日消耗和高价视频任务告警。
- 每日备份 SQLite 持久卷，定期做恢复演练。
- 调价前确认币种和汇率；历史任务保留原价格快照。
- 微信支付未启用或暂时故障时，保留人工确认到账作为恢复通道。

## 上线验收

- 未登录点击任意工作区操作时只出现一个登录窗口，关闭后再次操作可重新打开。
- 后端关闭手机号注册时，客户登录窗口不展示手机号注册入口，直接调用手机号注册接口也会被拒绝；开启后再验收手机验证码注册、登录、退出和会话恢复。
- 验证码过期、错误次数超限、重复请求和已使用验证码重放均被拒绝。
- 邮箱与手机号绑定到同一 `user_id`，身份冲突不会自动合并订单或积分。
- 管理后台能查看用户登录方式、最后登录时间和登录安全事件。
- 重复人工确认和重复支付回调只发放一次权益。
- 付款金额或商户身份不匹配时拒绝发放。
- 299 永久版只允许开通一次，到账后永久权益立即生效，并发放 500 个永久有效的运营积分批次。
- 平台或模型开关关闭后不调用上游、不扣积分。
- AI 请求成功扣分，失败和超时退款。
- 多步骤 Skill 只预扣一次总额，部分失败时只扣成功子项；提交自定义模式的运营报价必须被服务端拒绝。
- 无限画布云端加密服务可以调用用户自己的中转站，且运营积分余额和流水保持不变。
- PSD 原尺寸可回读，尺寸正确且文字仍是可编辑文字层。
- 浏览器网络与服务日志中看不到真实 API Key。
- 桌面和手机端账户页、支付弹窗、AI 服务配置页无横向溢出。

# 生产部署清单（Docker Compose）

这套配置适用于一台 Ubuntu 服务器：Nginx 只接收公网流量，应用容器仅监听本机 `127.0.0.1:8788`。应用以 UID `10001` 的非 root 用户运行，SQLite 数据和备份分别持久化。

## 1. 首次准备

安装 Docker Engine、Compose 插件、Nginx 和 Certbot，然后把项目放到例如 `/opt/canvas`。不要上传本地的 `server/data/business.sqlite`；生产库应由服务首次启动自动创建。

```bash
cd /opt/canvas
cp .env.example .env
mkdir -p backups deploy/secrets
sudo chown -R 10001:10001 backups
chmod 700 backups deploy/secrets
```

在 `.env` 中至少完成以下配置：

- `BUSINESS_ADMIN_EMAIL`、强管理员密码、至少 32 字符的随机 `BUSINESS_ENCRYPTION_SECRET`。
- 至少一个真实验证码通道：`AUTH_EMAIL_WEBHOOK_URL` 或 `AUTH_SMS_WEBHOOK_URL`，并配置其 Bearer Token。
- 客服微信使用 `Anz3748`；项目会随构建发布 `public/assets/customer-service-wechat.png`，二维码可使用默认 `/assets/customer-service-wechat.png`，也可在环境变量中改成 HTTPS 图片地址。
- 中转站地址只是初始值；每个托管模型的上游成本、用户售价和积分可在后台继续维护。
- 管理员如需使用自己的运营中转，请在“后台管理 > AI 服务 > 管理员专属运营中转”新增服务商，先同步或手动添加上游模型，再按能力和运营模型绑定主中转、备用中转；主站遇到可重试故障时自动切换备用站，普通用户不会看到或调用该配置。
- 微信支付材料未准备好时保持 `WECHAT_PAY_ENABLED=false`。

可用下面的命令产生 48 字节随机密钥：

```bash
openssl rand -base64 48
```

## 2. 验证码 Webhook 约定

应用会向所填 HTTPS 地址发送 JSON，请邮件/短信供应商的适配服务读取 `target`、`code`、`purpose` 和 `expiresInMinutes` 并完成投递。请求头包含 `.env` 中配置的 Bearer Token。正式环境不会把验证码返回给浏览器。

上线前分别测试：注册、验证码登录、错误验证码、过期验证码、验证码会话重设密码。若短信暂未开通，只配置邮件通道即可；前端会自动隐藏不可用方式。

## 3. 启动并检查

```bash
docker compose -f docker-compose.production.yml config
docker compose -f docker-compose.production.yml up -d --build
docker compose -f docker-compose.production.yml ps
curl http://127.0.0.1:8788/api/health
```

`canvas-business` 和 `canvas-backup` 都应为运行状态，主服务稍后会变为 healthy。备份容器会立即备份一次，此后每 24 小时备份，保留 14 天；数据库尚未创建时每 5 分钟重试。

## 4. 域名与 HTTPS

把 `deploy/nginx/canvas-business.conf` 复制到 `/etc/nginx/sites-available/canvas-business`，替换域名后启用：

```bash
sudo ln -s /etc/nginx/sites-available/canvas-business /etc/nginx/sites-enabled/canvas-business
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d your-domain.example.com
```

证书签发后确认 HTTP 自动跳转 HTTPS，并把微信回调地址改成真实域名的 `/api/payments/wechat/notify`。

## 5. 微信支付材料

把商户私钥和微信支付公钥放入 `deploy/secrets`。文件必须能被容器 UID `10001` 读取，且不能提交到 Git：

```bash
sudo chown 10001:10001 deploy/secrets/*.pem
sudo chmod 400 deploy/secrets/*.pem
```

填完 `.env` 后再启用微信支付并重启。先完成一笔真实小额支付，逐项验证：支付到账 500 运营积分、重复回调不重复到账、过期订单关闭、未消费订单退款。已消费到账积分的订单会进入人工财务审核，不允许系统自动全额退款。

## 6. 备份与异机副本

本机备份位于 `.env` 的 `CANVAS_BACKUP_DIRECTORY`。每天确认新文件存在，并定期做恢复演练。生产环境还应使用 rclone、对象存储客户端或服务器商家的备份服务，将此目录同步到另一台机器/对象存储；只有同机备份不能防磁盘损坏。

升级前手动执行一次备份：

```bash
docker compose -f docker-compose.production.yml exec canvas-backup node scripts/backup-sqlite.mjs
```

## 7. 上线验收

依次验证邮箱/手机注册与登录、299 元永久版、500 运营积分永久有效、统一报价与父任务历史、运营文字/图片/视频实际扣分、运营接口拒绝自定义模式、无限画布云端加密服务零运营积分扣费、余额不足阻断、失败任务退款、后台毛利底线、后台改价后新任务使用新快照、PSD 原尺寸导出回读、管理员审计、退出登录、手机端弹窗与横向滚动。最后检查容器日志中没有密钥、上游响应正文或内部堆栈泄漏。

# 甲骨文云（Oracle Cloud VPS）一键部署指南

本指南适用于甲骨文云免费 ARM/AMD Ubuntu 服务器，**全程约 5 分钟**即可拿到手机微信可直接打开的公网体验链接。

---

## 一、 甲骨文云必做：放行端口（避坑关键）

甲骨文云默认有**两层防火墙**，必须同时放行 `80 / 443 / 3000` 端口：

1. **Oracle Cloud 网页控制台**：
   进入实例详情 → 点击子网（Subnet） → 默认安全列表（Default Security List） → 添加入站规则（Ingress Rules）：
   - 源 CIDR：`0.0.0.0/0`，目标端口：`80,443,3000`（TCP）。
2. **SSH 登录服务器后放行 Ubuntu iptables**：
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 3000 -j ACCEPT
   sudo netfilter-persistent save
   ```

---

## 二、 上传代码并启动服务（Docker 方式，最稳）

在你的本地 Mac 终端，把项目同步到甲骨文云（替换 `<服务器IP>` 与密钥路径）：

```bash
rsync -avz --exclude node_modules --exclude dist \
  /Users/ventutis/.gemini/antigravity/scratch/qingteng-ai/ \
  ubuntu@<服务器IP>:~/qingteng-ai/
```

SSH 登录甲骨文云后执行：

```bash
cd ~/qingteng-ai
cp .env.example .env
nano .env
# 填入你的 OPENAI_API_KEY（推荐通义千问 qwen-vl-max / gpt-4o-mini / gemini-2.5-flash，拍照识别中文手写体很准）
# 以及自定义的 ADMIN_SECRET

# 启动服务（如未安装 Docker，先执行 curl -fsSL https://get.docker.com | sudo sh）
docker compose up -d --build
```

启动完成后，浏览器打开 `http://<服务器IP>:3000` 即可直接使用！

---

## 三、 （强烈推荐）30 秒配好免费 HTTPS 域名

手机微信里打开 HTTP 链接有时会提示“不安全”且无法直接调用摄像头，建议绑定一个域名并用 Caddy 自动申请 SSL 证书：

```bash
sudo apt update && sudo apt install -y caddy
sudo tee /etc/caddy/Caddyfile > /dev/null <<'EOF'
你的域名.com {
    reverse_proxy 127.0.0.1:3000
}
EOF
sudo systemctl reload caddy
```

---

## 四、 收到老师微信转账后，如何 3 秒发激活码？

SSH 登录服务器执行（支持 `trial` 首月19.9 / `pro` 个体年费599 / `studio` 工作室1999 / `pack` 加油包49）：

```bash
# 生成 5 个 ¥19.9 首月体验卡激活码（每个含 60 次 AI 额度）
docker compose exec qingteng-ai node server/gen-codes.mjs trial 5 "小红书首批体验"

# 生成 1 个 ¥599 个体老师年费版激活码
docker compose exec qingteng-ai node server/gen-codes.mjs pro 1 "张老师微信转账"
```

把终端输出的 `QT-TRIAL-XXXX-XXXX` 直接发给老师，老师在页面右上角点击套餐弹窗输入激活码，立即生效！

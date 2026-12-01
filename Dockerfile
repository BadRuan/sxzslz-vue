# 阶段一：构建 Vue 项目
FROM docker.1ms.run/library/node:26-alpine AS builder
# 构建期屏蔽宿主代理：podman/buildah 会把宿主 http(s)_proxy 传进构建步骤，
# 容器内 127.0.0.1:<port> 无代理服务会导致 npm ci Connection refused。
# 与后端 Dockerfile 同款处理；npmmirror 直连即可，无需代理。
ENV http_proxy= https_proxy= all_proxy= no_proxy= \
    HTTP_PROXY= HTTPS_PROXY= ALL_PROXY= NO_PROXY=
WORKDIR /app
COPY package*.json ./
RUN npm config set registry https://registry.npmmirror.com && npm ci
COPY . .
RUN npm run build

# 阶段二：生成最终 Nginx 镜像
FROM docker.1ms.run/library/nginx:alpine
# 将构建产物拷贝到 Nginx 默认目录
COPY --from=builder /app/dist /usr/share/nginx/html
# 拷贝自定义 Nginx 配置（如果需要 SPA 路由回退）
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
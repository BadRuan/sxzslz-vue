# 阶段一：构建 Vue 项目
FROM docker.1ms.run/library/node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS builder
# 构建期屏蔽宿主代理：podman/buildah 会把宿主 http(s)_proxy 传进构建步骤，
# 容器内 127.0.0.1:<port> 无代理服务会导致 npm ci Connection refused。
# 与后端 Dockerfile 同款处理；npmmirror 直连即可，无需代理。
ENV http_proxy= https_proxy= all_proxy= no_proxy= \
    HTTP_PROXY= HTTPS_PROXY= ALL_PROXY= NO_PROXY=
WORKDIR /app
COPY package*.json ./
RUN npm config set registry https://registry.npmmirror.com && npm config set allow-remote root && npm ci
COPY . .
RUN npm run build

# 阶段二：生成最终 Nginx 镜像（以非 root 运行，监听 8080）
# 基础镜像锁 digest（docker.1ms.run OCI index digest，2026-12-10 解析），与后端 FROM 同款做法
FROM docker.1ms.run/library/nginx:alpine@sha256:15306c4d74667b1bc983f3683fd35331b2eceb1325c860df6905b568b3a0ebbb
# 静态产物；COPY 直接给最终属主，避免运行期再 chown
COPY --from=builder --chown=nginx:nginx /app/dist /usr/share/nginx/html
# nginx.conf 是完整主配置（含 pid / 临时目录改到 /tmp、listen 8080）
COPY nginx.conf /etc/nginx/nginx.conf
# 移除镜像自带的 80 端口 server，否则非 root 启动时绑定 80 失败
RUN rm -f /etc/nginx/conf.d/default.conf

# 运行期唯一可写目录是 /tmp；配置是静态的，跳过入口脚本（它们需要 root 改文件）
ENV NGINX_ENTRYPOINT_QUIET_LOGS=1

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

USER nginx
# 直接启动 nginx，跳过 /docker-entrypoint.sh 的模板改写
ENTRYPOINT ["nginx", "-g", "daemon off;"]

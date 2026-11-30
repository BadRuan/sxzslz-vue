# 芜湖市鸠江区沈巷镇水利泵站信息管理系统

一个用于展示和管理水利泵站信息的 Web 应用，基于 Vue 3 + TypeScript 构建。

## 功能特性

- **泵站信息展示** - 展示辖区内各泵站的详细信息，包括设备参数、地理位置、工程规模等
- **新闻资讯** - 按分类（泵站动态/区级通知/人事通知/财务通知等，分类可在后台维护）展示文章列表与详情
- **文章封面** - 列表卡片与首页轮播以完整高度展示（适配红头文件等竖版公文，宽度按比例收窄，浅灰衬底）
- **文章详情** - 支持 Markdown 渲染，带 XSS 安全防护与匿名点赞；正文内相对路径图片/附件自动补全前缀；附件链接在文件名前显示**类型图标**（Word/Excel/PPT/PDF 等，映射见 `src/utils/docIcon.ts`）；正文支持**大/中/小三档字号切换**
- **文档类型图标** - 前台正文附件与后台文档管理「类型」列共用 `public/icon/doc-*.svg` 图标（`src/utils/docIcon.ts` 按扩展名映射，未知类型回退通用图标）
- **个人主页** - 按作者聚合文章与阅读统计
- **后台管理** - 登录鉴权（JWT）、修改密码、数据概览、文章管理（回收站/批量分类/推荐/按作者筛选/**搜索：标题模糊 / 粘贴 slug 或文章链接精确定位**/**排序：ID 倒序 ↔ 发布时间倒序**）、分类管理（两级树，仅超管）、账户管理（仅超管）、照片/文档上传管理；照片与文档均支持**多文件批量上传**（一次最多 20 个，单次请求整批生效）、**上传进度条（含「服务器处理中」阶段）**、**随时取消上传**、**改名/删除**（上传者本人或超管）与一键复制 Markdown 片段（HTTP 局域网下也可一键复制，无弹窗）
- **上传限制** - 图片单张 ≤ 30MB、文档单个 ≤ 50MB、单次最多 20 个（与后端 `MAX_IMAGE_SIZE_MB` / `MAX_DOCUMENT_SIZE_MB` / `MAX_BATCH_FILES` 一致）；选择文件后立即用 `file.size` 预检并提示超限文件与当前体积，避免大文件白传
- **角色权限差异** - 超级管理员可查看/编辑全站文章、指定发布主体与发布时间、管理分类与批量分类、创建/停用账户并重置密码；普通账号后台仅显示并管理本人文章，分类字段只读、分类管理与账户管理入口不可见（详见「账户与权限」）
- **积分体系** - 发布/被赞/被阅读/上传/每日登录实时计分（质量系数 Q 与日上限由后端控制），等级 Lv1–Lv6 用 daisyUI 语义色区分深浅；登录后页头右上角（头像/昵称旁）实时显示本人总积分与等级，前台用户菜单下拉展示积分明细（总分/等级/今日得分/连续登录），后台页头同步显示积分徽章；`/ranking` 公开积分榜支持日榜/月榜/总榜、前三奖牌与逐行入场动效，页内折叠展示完整积分规则（行为分、里程碑、等级门槛、Q 公式）；作者主页显示等级徽章与总积分
- **后台积分管理** - `/admin/points`（登录可见）：「明细」页签普通用户看本人流水、超管可筛选任一用户或全站；「规则」页签复用同一套规则组件；账户管理额外提供「调分」与「停用/启用」
- **公开数据不受登录态影响** - 前台文章列表/详情、站内搜索、首页栏目、作者主页均以匿名身份读取，普通账号登录后台后浏览前台仍可看到全站公开文章
- **站内搜索** - `/search` 支持**标题 / 正文 / 标题+正文**三种范围，多关键词用空格分隔（AND，需同时命中）；结果按发布时间倒序，标题与正文片段由前端按 `matched_terms` 高亮（`<mark>`，不拼 HTML），并标注「标题命中 / 正文命中」；关键词、范围、页码写入 URL，可刷新/分享；导航栏（≥1280 全框 / 1024~1279 图标入口）与页脚「站内搜索」为入口
- **统一错误提示** - 各接口失败时解析后端 `detail` 并展示可读原因（如「原密码错误」「无权修改他人文章」「仅超级管理员可管理文章分类」）；非 JSON 错误响应（网关 HTML 413/502）按 HTTP 状态码兜底，超时/断网/取消均有明确文案，不再出现「失败但无提示」
- **骨架屏加载** - 前台（文章列表/详情、首页栏目、搜索、个人主页）与后台（概览/文章/日志/分类/照片/文档）内容加载位统一用 `SkeletonBlock` / `ArticleCardSkeleton` 展示，形状与真实内容一致（无加载完成跳动）；行内操作型按钮仍用 spinner，路由级 Suspense 仍用 `PageLoading`
- **克制动效** - 列表卡片依次浮现（`card-stagger`，260ms、逐项 40ms 错峰封顶 240ms）、空状态淡入（`fade-in`，200ms），单次过渡 ≤300ms；全局 `prefers-reduced-motion` 降级时长与延迟归零
- **统一空状态** - 全站空数据（无文章/无分类/无搜索结果/无图片/无文档/无账户/无日志等）统一走 `EmptyState` 组件（虚线框+图标+说明+可选操作按钮，表格内用 `compact` 单行变体）；**失败永远渲染为「错误+重试」，绝不显示为空状态**；文章列表在「无任何分类」时侧栏与正文分别给出占位，不渲染空骨架网格
- **PC 多分辨率适配** - 针对 1024×768、1366×768、1920×1080 等桌面分辨率统一布局体验（不做移动端专项适配）

## 技术栈

- **前端框架**: Vue 3.5 + TypeScript
- **构建工具**: Vite 8
- **状态管理**: Pinia 3
- **路由**: Vue Router 5
- **CSS 框架**: TailwindCSS 4 + daisyUI 5 + @tailwindcss/typography
- **HTTP 客户端**: Axios
- **Markdown 渲染**: markdown-it + DOMPurify（XSS 防护）
- **轮播**: Splide
- **日期处理**: Day.js

## 项目结构

```
src/
├── common/               # 公共组件
│   ├── Header.vue        # 前台页头导航
│   ├── Footer.vue        # 前台页脚
│   └── levels.ts         # 等级徽章配色 / Lv 标签统一映射（Lv1–Lv6）
├── components/           # 通用组件
│   ├── AppModal.vue      # 弹窗
│   ├── AppPagination.vue # 分页
│   ├── ArticleCover.vue  # 文章封面（contain 展示 + 灰底衬托 + 懒加载）
│   ├── CopyButton.vue    # 一键复制按钮（slug / Markdown）
│   ├── EmptyState.vue    # 统一空状态（虚线框/图标/操作按钮，compact 表格变体）
│   ├── PageLoading.vue   # 路由 Suspense fallback
│   ├── SkeletonBlock.vue # 骨架原子（行/块占位，全站骨架位复用）
│   ├── ArticleCardSkeleton.vue # 文章卡片骨架（与真实卡等高）
│   ├── PointRules.vue    # 积分规则说明（榜单页折叠 / 后台规则页签复用）
│   └── TitleComponent.vue
├── composables/          # 组合式函数
│   ├── usePermissions.ts # 角色权限统一判定（超管/普通账号能力边界）
│   └── useUpload.ts      # 上传进度/阶段/取消/错误处理（照片与文档共用）
├── pages/
│   ├── Home/             # 首页（动态轮播、分类资讯、泵站信息/风光、特色）
│   ├── About/            # 关于我们（机构职能、管理团队）
│   ├── Station/          # 泵站详情（数据为前端内置 store/station.ts）
│   ├── Article/          # 文章列表（分类侧栏+分页）/ 详情（Markdown）
│   ├── Search/           # 站内搜索（标题/正文范围、关键词高亮、分页）
│   ├── Profile/          # 作者个人页（文章/统计/等级徽章/总积分）
│   ├── Ranking/          # 积分榜（日/月/总榜、等级配色、入场动效、规则折叠）
│   ├── Changelog/        # 更新日志（版本时间线，静态数据渲染）
│   ├── Admin/            # 后台（登录/修改密码/概览/文章/分类/账户/积分/照片/文档）
│   └── NotFound.vue      # 404
├── data/                 # 静态数据（changelog.ts：更新日志，发版改这里）
├── store/                # Pinia：base（分类/用户）、article、station、auth
├── types/                # 全局类型增强（axios.skip_auth、路由 meta）
├── utils/                # request、apiService、apiError（detail 统一解析）、upload（大小/格式预检）、docIcon（文档类型图标映射）、baseInfo、category、clipboard、formatters
├── MainLayout.vue        # 前台主布局
└── router.ts             # 路由与后台鉴权守卫
```

## 快速开始

### 环境要求

- Node.js ^20.19.0 或 >=22.12.0（或 Bun）
- 需要能访问后端服务（本地开发默认经 vite 代理，见下）

### 安装依赖

```bash
npm install   # 或 bun install
```

### 开发服务器

```bash
npm run dev   # 或 bun run dev
```

启动后访问 http://localhost:5173；开发服务监听 `0.0.0.0`，局域网设备可用本机 IP 访问（终端会打印 Network 地址，如 `http://192.168.x.x:5173`）。

开发环境 API 经 vite 代理转发：`/api/*` → `http://127.0.0.1:8088/*`（见 `vite.config.ts`；后端地址变更时同步修改 `server.proxy.target`）。如需跳过代理直连后端，可设置环境变量 `VITE_API_BASE`（如 `VITE_API_BASE=http://127.0.0.1:8088/`），接口/图片/文档前缀会统一跟随。

### 构建生产版本

```bash
npm run build
```

### 预览生产构建

```bash
npm run preview
```

## 页面路由

| 路径 | 页面 | 说明 |
|------|------|------|
| `/home` | 首页 | 泵站概况、动态轮播与分类资讯 |
| `/about` | 关于我们 | 机构职能与管理团队 |
| `/station?index=:i` | 泵站详情 | 按序号展示内置泵站数据 |
| `/article/list?category=:id&page=:n` | 文章列表 | 按二级分类筛选，支持分页 |
| `/article/detail/:slug` | 文章详情 | Markdown 渲染 + 点赞 |
| `/profile/:id` | 个人主页 | 作者文章列表与统计、等级徽章与总积分 |
| `/ranking` | 积分榜 | **公开**；日榜/月榜/总榜切换，前三奖牌动效，页内折叠展示积分规则 |
| `/changelog` | 更新日志 | **公开**；时间线按版本展示 1.0.0 起的更新历史，可按新增/优化/修复筛选（数据在 `src/data/changelog.ts`） |
| `/admin/login` | 后台登录 | JWT 登录 |
| `/search?keyword=…&scope=…&page=…` | 站内搜索 | 标题 / 正文 / 标题+正文；多词 AND；结果按发布时间倒序并高亮 |
| `/admin/password` | 修改密码 | 新密码至少 6 位，成功后引导重新登录 |
| `/admin/overview` 等 | 后台管理 | 概览/文章/照片/文档（顶栏统一显示页名） |
| `/admin/category` | 分类管理 | **仅超级管理员**；普通账号访问会被重定向到概览并提示 |
| `/admin/users` | 账户管理 | **仅超级管理员**；创建/停用普通账户、重置密码（缺省 `abc123`）、手动调分 |
| `/admin/points` | 积分管理 | 登录可见；普通用户看本人流水，超管可按用户筛选或看全站；另含「规则」页签 |
| `*` | 404 | 页面未找到 |

## 环境配置

- API 与资源统一走 `/api/` 前缀（`src/utils/baseInfo.ts`）：
  - 接口：`/api/` + 路径（如 `/api/articles/`）
  - 图片：`/api/image/<slug>`
  - 文档：`/api/document/<slug>`
- 开发环境由 vite 代理转发到后端（`vite.config.ts` 的 `server.proxy`）；生产环境由部署层（nginx 等）将 `/api/` 反向代理到后端。

### 后端接口约定

后端为 FastAPI 服务，联调时可直接访问其 `/docs`（Swagger）查看接口字段与示例；前端各接口封装见 `src/store`、`src/utils/apiService.ts`。接口字段、错误与权限约定以本节及下方各章节为准：

- 集合路径**必须带尾斜杠**（`/articles/`、`/image/` 等），否则 307
- 分页参数 `page` / `page_size`，响应统一为 `{ data, total, page, page_size, has_next }`
- 错误响应统一为 `detail`：400/401/403/404/500 为字符串，422 为数组（取 `detail[0].msg`）
- 鉴权使用 `Authorization: Bearer <token>`；`is_superuser` 区分超级管理员与普通用户（权限边界见「账户与权限」）
- 文章列表排序：`GET /articles/?sort=id|create_at`（两个字段**均为倒序**，非法值 422）；
  不传时后端按调用者取默认——匿名 `create_at`、登录态 `id`。前端一律**显式传参**：
  后台列表默认 `id`（可在界面切换为 `create_at`），前台列表/首页栏目/作者主页固定 `create_at`
- 文章列表关键词：`GET /articles/?keyword=…` 仅匹配**标题**的模糊搜索（1~50 字、空白分隔多词
  AND、大小写不敏感、`%`/`_` 按字面量；可与 `user_id`/`category_id`/`is_deleted`/`sort` 组合；
  纯空白或超 50 字 422）。**不匹配 slug**——后台按 slug 定位走前端翻页扫描，见「后台文章搜索」
- 站内搜索：`GET /articles/search?keyword=…&scope=all|title|content&page=…&page_size=…`
  （公开全量、仅排除已删文章；关键词 1~50 字、空白分隔且 **AND** 命中；结果按发布时间倒序；
  422 = 关键词为空/超长或 `scope` 非法；接口不返回高亮 HTML，前端按 `matched_terms` 高亮）
- 上传接口为 `multipart/form-data`：单文件字段名 `file`，批量接口 `POST /image/batch/`、
  `POST /document/batch/` 字段名 `files`（同名重复出现），单次最多 20 个、整批原子；
  图片 ≤ 30MB、文档 ≤ 50MB

### 上传限制与失败提示

限制同时在前端与后端各校验一次（前端预检见 `src/utils/upload.ts`，后端见 `app/settings.py`）：

| 项目 | 限制 | 前端行为 |
|------|------|----------|
| 图片单张 | 30MB（`MAX_IMAGE_SIZE_MB`） | 选择后 `file.size` 预检，超限提示文件名与当前体积，不发请求 |
| 文档单个 | 50MB（`MAX_DOCUMENT_SIZE_MB`） | 同上 |
| 单次批量 | 20 个（`MAX_BATCH_FILES`） | 超出提示分批上传 |
| 格式 | 图片 JPG/PNG/GIF/WebP/BMP/TIFF/ICO；文档见 `src/utils/upload.ts` 白名单 | 按 `File.type` 与后端 MIME 白名单逐项对齐，避免 400 白传 |

上传失败时页面按以下顺序展示原因，保证「不会失败却无提示」：

1. 后端 JSON `detail` 原样展示（超限、格式不支持、内容损坏、磁盘满、存储目录无权限等业务错误）
2. 非 JSON 响应（反向代理/网关 HTML）按 HTTP 状态码兜底，如 413「上传内容超过服务器允许的大小」
3. 网络中断、「上传超时（等待服务器响应超过 300 秒）」、「已取消上传」分别给出独立文案
4. 进度条区分「上传中」与「服务器处理中」（图片生成 WebP / 文档落盘写库），并提供**取消**按钮；
   整请求 5 分钟看门狗，服务端无响应时主动超时提示而不是一直卡在上传中

> 若线上经由 nginx 等反向代理，请确认 `client_max_body_size` ≥ 50MB（默认仅 1MB，
> 会导致「小图能传、稍大就失败」，且返回的是代理的 HTML 413 而不是后端 JSON）。

### 正文 Markdown 约定

详情页渲染时会对相对路径自动补全前缀，后台照片/文档列表的「复制 md」生成的片段可直接粘贴进正文：

| 类型 | 粘贴格式 | 渲染结果 |
|------|----------|----------|
| 图片 | `![原文件名](slug)` | `/api/image/slug` |
| 附件 | `[原文件名](slug)` | `/api/document/slug` |

`http(s)://` 开头的绝对地址保持原样，不会被改写。

附件链接按扩展名（`doc/xls/ppt/pdf/txt/zip/rar` 及其新格式）在文件名前显示类型图标，
图标资源在 `public/icon/doc-*.svg`，映射与判断逻辑统一在 `src/utils/docIcon.ts`；
详情页顶部提供「字号 小/中/大」切换（`prose-sm` / `prose-base` / `prose-lg`）。

## 数据说明

### 泵站数据

泵站数据为前端内置（`src/store/station.ts`，暂无后端接口），包含：

- **基本信息**: 站名、位置、建成年份、所在流域/水系/圩口
- **工程参数**: 装机数量、设计排涝扬程/水位、排涝最高出水位
- **设备信息**: 变压器、电机、水泵型号
- **建筑信息**: 主厂房/管理房类型面积、压力箱参数
- **关联图片**: 泵站远景、主厂房、控制柜、进/出水闸等

### 文章分类

分类存储在后端，后台可维护（严格两级：文章只挂二级分类）。首页栏目与导航按**分类名称**
匹配（见 `src/utils/categoryConfig.ts`），名称未命中时对应栏目为空——重命名分类时请同步
调整该配置。首页「最新文章」栏是例外：不按分类过滤，固定取全站最新发布（显式
`sort=create_at` 发布时间倒序）。

### 文章列表排序

`GET /articles/` 支持 `sort` 参数，两个可选值**都是倒序**：`id`（最新创建在前）与
`create_at`（发布时间最新在前）。超管可指定发布时间，所以两种顺序可能不同。

- 后台 `src/pages/Admin/ArticleList.vue`：默认显式传 `sort=id`（与后端登录态默认一致），
  顶部「排序」下拉可切换为 `sort=create_at`；切换后回到第 1 页并清空勾选（原页码/勾选
  对应的是另一批文章），回收站视图同样生效
- 前台列表、首页栏目、作者主页：显式传 `sort=create_at`，不依赖后端「匿名默认 create_at」
  的隐式行为

### 后台文章搜索

后台文章列表（`src/pages/Admin/ArticleList.vue`）工具栏搜索框支持两种输入，防抖 300ms 生效，
与作者筛选、回收站视图、排序自由组合：

- **标题模糊搜索**：普通文本走列表接口 `keyword`（见「后端接口约定」，仅匹配标题）。输入规整
  与站内搜索一致（去首尾空白、连续空白折叠为单个空格），清空按钮立即生效；超过 50 字不发请求，
  提示改用 slug 或文章链接
- **slug 精确定位**：输入为 16 位 hex 裸 slug 或文章链接（前台 `/article/detail/{slug}`、
  后端 `/articles/{slug}`，大小写不敏感）时，**纯前端翻页扫描**同一列表接口
  （`page_size=100`，全量数据最多 8 页扫完），命中后只展示该条。不改后端的原因：
  列表接口没有 slug 过滤参数；详情接口 `GET /articles/{slug}` 每次成功访问 +1 `view_count`
  （污染公开浏览量），且已删文章 404（回收站里查不到），都不能当查找手段
- 扫描自动继承当前视图（正常/回收站）、作者筛选、排序与可见范围（超管全量、普通账号仅本人）；
  连续输入用请求序号丢弃过期响应，避免旧结果覆盖新结果；未命中显示「未找到 slug 为「…」的文章」

### 站内搜索

入口：`/search`（路由 name `Search`），页面 `src/pages/Search/Index.vue`；导航栏搜索框
（≥1280 完整输入框，1024~1279 收缩为图标按钮）与页脚「站内搜索」均跳转到这里。

- **接口**：`GET /articles/search`（公开全量，仅排除已删文章，不随登录态收敛；匿名请求
  `skip_auth`，携带失效 token 也不会 401）。参数 `keyword`（必填，1~50 字）、
  `scope`（`all` / `title` / `content`，默认 `all`）、`page`、`page_size`（默认 10，上限 100）
- **匹配规则**：关键词按空白拆分为多个词，**词之间 AND**（每个词都要在所选范围内命中）；
  同一词可在标题或正文命中；`%` / `_` 按字面量匹配，不是通配符
- **排序**：统一按发布时间倒序，不按相关度加权；页码/关键词/范围全部写入 URL，
  刷新、分享、浏览器前进后退都能还原（`src/router.ts` + 页面内 `watch(() => route.query)`）
- **高亮**：后端只返回纯文本 `title` / `content_snippet` 与 `matched_terms`，不返回
  `<mark>`。前端 `src/utils/highlight.ts` 把文本切成命中/非命中分段，
  `src/pages/Search/components/HighlightText.vue` 用文本节点 + `<mark>` 渲染，
  **不拼接 HTML**（从机制上避免把标题/正文当 HTML 注入）
- **结果项**：`matched_fields` → 「标题命中 / 正文命中」标签；`content_snippet` 为 null 时
  显示「仅标题命中，正文未包含关键词」；另有封面、分类标签、作者、发布时间与阅读数
- **分页**：每页 10 条，分页条（`src/components/AppPagination.vue`）显示
  「共 N 条，共 M 页，第 X 页」，`M = ceil(total / page_size)`；传入 `pageSize` 才显示总页数，
  前台文章列表、个人主页与后台各列表也已传入各自的每页条数
- **边界处理**：空关键词/超 50 字在前端先拦（后端同样 422）；接口失败展示后端 `detail`
  并可重试；无结果给出可操作建议；连续搜索/翻页用请求序号丢弃过期响应，避免旧结果覆盖新结果

### 文章封面

封面多为红头文件扫描件（竖版）。前台统一使用 `ArticleCover`：

- `object-contain`：高度撑满容器、完整展示（含红头），宽度按比例收窄
- 衬底 `bg-base-300`：两侧/上下留白不突兀
- 覆盖场景：首页新闻轮播、文章列表卡片

### 账户与权限

登录用户分两种角色（`is_superuser`，由后端 `/auth/me`、`/base/` 下发）。角色判定集中在
`src/composables/usePermissions.ts`，最终权限由后端 403 兜底：

| 能力 | 超级管理员 | 普通用户 |
|------|-----------|---------|
| 顶栏标识 | 昵称旁「超级管理员」徽章 | 「普通账号」徽章 |
| 后台文章列表 | 全站文章，可按作者筛选、切换排序 | 仅本人文章（服务端强制收敛），可切换排序 |
| 文章 编辑/删除/恢复/推荐 | 全部文章 | 仅本人（`user_id` 匹配），他人文章操作列显示「—」 |
| 新增文章 | 可指定发布主体（作者）与发布时间 | 默认本人、服务器当前时间 |
| 编辑已有文章的分类 | 可调整 | **只读**（提交时不带 `category_ids`，保持原分类） |
| 分类管理入口/页面 | 可见、可增删改 | 不可见；直接访问 `/admin/category` 会重定向概览并提示 |
| 批量分类（加入/移出） | 可用 | 入口不渲染，接口本身也返回 403 |
| 账户管理（创建/停用/重置密码） | 可见、可操作 | 不可见；直接访问 `/admin/users` 会重定向概览并提示 |
| 积分管理（`/admin/points`） | 全站流水，可按用户筛选 | 仅本人流水 |
| 照片/文档列表 | 全部，多一列「上传者」 | 仅自己上传的 |
| 照片/文档 改名/删除 | 全部 | 仅本人上传的 |
| 文档下载 | 全部 | 仅本人上传的（下载走 Blob 请求携带 JWT） |

### 账户管理说明（仅超管）

- 路由 `/admin/users`，创建的账户**密码缺省为 `abc123`**（可自定义，至少 6 位）。
- **账户不再物理删除**：停用（`PATCH /users/{id}/status`）后该账户无法登录（`403 账号已停用`），
  停用前签发的 token 也会被鉴权层拒绝（`401 账号已停用`）；其文章/图片/文档与作者关联全部保留，可随时启用。
- 超级管理员账户受后端保护：不能停用、不能重置密码，页面也不展示其操作按钮。
- **登录名无法在列表中查看**：后端 `UserOut` 不返回 `username`（接口约定见「后端接口约定」），
  列表仅展示 `slug`——旧账户的 slug 即登录名，通过本页新建的账户 slug 为随机标识，
  登录名只在**创建成功的提示**中给出，请及时记录。

> 前台（首页/文章列表/详情/作者主页）固定以**匿名身份**读取公开数据：后端对普通账号
> token 会强制只返回本人文章，若前台沿用登录态，普通账号登录后前台将只剩自己的文章。

## 性能优化

- **路由懒加载 + Suspense**：路由组件均为动态 import，`MainLayout` / 后台 `Layout` 用
  `<Suspense>` 包裹 `RouterView`，异步阶段展示 `PageLoading` fallback。
- **首屏骨架**：`index.html` 内联加载动画，JS 加载/挂载前不白屏（Vue mount 时自动替换）。
- **数据骨架屏**：接口加载阶段以 `SkeletonBlock` / `ArticleCardSkeleton` 占位（前台与后台内容级加载位），尺寸对齐真实内容，消除 spinner→内容的布局跳动。
- **封面懒加载**：`ArticleCover` 默认 `loading="lazy"` + `decoding="async"`，首屏外封面不阻塞 LCP。
- **构建分块**（`vite.config.ts` 的 `build.rollupOptions.output.manualChunks`）：`vue-core` /
  `markdown` / `http` / `date` / `carousel` / `animation` / `vendor` 独立 chunk，便于长期缓存与按需并行加载。

## 安全特性

- **XSS 防护**: Markdown 渲染使用 DOMPurify 进行 HTML 消毒
- **HTML 禁用**: markdown-it 配置 `html: false`，阻止原始 HTML 注入
- **鉴权**: 后台写接口需 JWT（`Authorization: Bearer`）；401 自动清理本地 token 并跳转登录页
- **统一错误解析**: `src/utils/apiError.ts` 将后端 `detail`（含 422 数组）解析为用户可读文案；非 JSON 错误响应按 HTTP 状态码兜底（413/502 等）、超时/断网/取消单独提示，登录/改密/各管理页/上传共用

## 开发规范

### 代码组织

- 组件使用 `<script setup lang="ts">` 语法
- 状态管理使用 Pinia Composition API
- 页面主容器统一使用 `page-container` 工具类（`src/style.css`），**不要写死 `w-7xl` 等固定宽度**，避免低分辨率下横向溢出
- 后台页面标题只保留顶栏（`route.meta.title`），内容区不要再写同名 `h2`

### 命名规范

- 组件文件: PascalCase（如 `ArticleCover.vue`）
- Store / 工具文件: camelCase（如 `article.ts`、`clipboard.ts`）
- 工具函数: camelCase（如 `date_text`、`copy_text`）

## License

MIT

import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { get_token } from '@/utils/token';
import { useAuthStore } from '@/store/auth';

const routes: RouteRecordRaw[] = [
    {
        path: '/',
        component: () => import('@/MainLayout.vue'),
        redirect: '/home',
        children: [
            {
                path: '/home',
                name: 'Home',
                component: () => import('@/pages/Home/Index.vue'),
                meta: { title: '首页' }
            },
            {
                path: '/about',
                name: 'About',
                component: () => import("@/pages/About/Index.vue")
            },
            {
                path: '/station',
                name: 'Station',
                component: () => import("@/pages/Station/Index.vue")
            },
            {
                path: '/records',
                name: 'StationRecords',
                component: () => import('@/pages/Records/Index.vue'),
                meta: { title: '运行记录' }
            },
            {
                path: '/article',
                name: 'Article',
                children: [
                    {
                        path: 'list',
                        name: 'ArticleList',
                        component: () => import('@/pages/Article/List.vue'),
                        meta: { title: '文章列表' }
                    },
                    {
                        path: 'detail/:slug',
                        name: 'ArticleDetail',
                        component: () => import('@/pages/Article/Detail.vue'),
                        meta: { title: '文章详情' }
                    }
                ]
            },
            {
                path: '/search',
                name: 'Search',
                component: () => import('@/pages/Search/Index.vue'),
                meta: { title: '站内搜索' }
            },
            {
                path: '/ranking',
                name: 'Ranking',
                component: () => import('@/pages/Ranking/Index.vue'),
                meta: { title: '积分榜' }
            },
            {
                path: '/changelog',
                name: 'Changelog',
                component: () => import('@/pages/Changelog/Index.vue'),
                meta: { title: '更新日志' }
            },
            {
                path: '/profile/:id',
                name: 'Profile',
                component: () => import("@/pages/Profile/Index.vue"),
            }
        ]
    },
    {
        path: '/admin/login',
        name: 'AdminLogin',
        component: () => import('@/pages/Admin/Login.vue'),
        meta: { title: '登录' }
    },
    {
        path: '/admin',
        name: 'Admin',
        component: () => import("@/pages/Admin/Layout.vue"),
        redirect: '/admin/overview',
        children: [
            {
                path: 'overview',
                name: 'AdminOverview',
                component: () => import("@/pages/Admin/Overview.vue"),
                meta: { title: '后台概览' }
            },
            {
                path: 'category',
                name: 'AdminCategory',
                component: () => import("@/pages/Admin/CategoryEdit.vue"),
                // 分类管理仅超级管理员：普通账号侧边栏不展示，直接访问也会被重定向
                meta: { title: '分类管理', requires_superuser: true }
            },
            {
                path: 'users',
                name: 'AdminUsers',
                component: () => import("@/pages/Admin/UserAdmin.vue"),
                // 账户管理仅超级管理员：普通账号侧边栏不展示，直接访问也会被重定向
                meta: { title: '账户管理', requires_superuser: true }
            },
            {
                path: 'points',
                name: 'AdminPoints',
                component: () => import('@/pages/Admin/Points.vue'),
                // 积分管理登录可见：超管看全站明细并可筛选用户，普通用户只看本人
                meta: { title: '积分管理' }
            },
            {
                path: 'logs',
                name: 'AdminLogs',
                component: () => import("@/pages/Admin/Logs.vue"),
                // 操作日志登录可见：超管看全量，普通用户只看本人（后端 /logs/ 收敛）
                meta: { title: '操作日志' }
            },
            {
                path: 'list',
                name: 'AdminArticleList',
                component: () => import("@/pages/Admin/ArticleList.vue"),
                meta: { title: '文章管理' }
            },
            {
                path: 'photo',
                name: 'AdminPhoto',
                component: () => import('@/pages/Admin/Photo.vue'),
                meta: { title: '照片管理' }
            },
            {
                path: 'records',
                name: 'AdminRecords',
                component: () => import('@/pages/Admin/Records.vue'),
                // 运行记录登录可见：超管看全量可增删改，普通账号只看本人记录（后端强制过滤）
                meta: { title: '运行记录' }
            },
            {
                path: 'document',
                name: 'AdminDocument',
                component: () => import('@/pages/Admin/Document.vue'),
                meta: { title: '文档管理' }
            },
            {
                path: 'password',
                name: 'AdminPassword',
                component: () => import('@/pages/Admin/Password.vue'),
                meta: { title: '修改密码' }
            }
        ]
    },
    {
        path: '/:pathMatch(.*)*',
        name: 'NotFound',
        component: () => import('@/pages/NotFound.vue')
    }
]

export const router = createRouter({
    history: createWebHistory(),
    routes,
    scrollBehavior(to, from, savedPosition) {
        return { top: 0 }
    }
})

/**
 * 后台路由守卫：
 * 1. 未登录 → 登录页（记录 redirect，登录后回跳）；
 * 2. 已登录但用户信息未加载 → 先拉 /auth/me 判断角色；
 * 3. requires_superuser 路由（分类管理）→ 普通账号重定向到概览并提示无权访问。
 * 注意：账号信息因网络/服务端异常拉不到时放行，由页面展示错误与重试，避免误判角色或静默登出。
 */
router.beforeEach(async (to) => {
    if (!to.path.startsWith('/admin') || to.path === '/admin/login') {
        return true
    }

    if (!get_token()) {
        return { name: 'AdminLogin', query: { redirect: to.fullPath } }
    }

    const auth_store = useAuthStore()
    const user = await auth_store.ensure_user()

    // token 无效：fetchMe 已清空本地 token，重新走登录页
    if (!get_token()) {
        return { name: 'AdminLogin', query: { redirect: to.fullPath } }
    }

    // 网络抖动/服务端异常导致角色暂不可知：放行，页面自身提示重试（不按普通账号误判）
    if (user === null) {
        return true
    }

    if (to.meta.requires_superuser && !auth_store.is_superuser) {
        return { name: 'AdminOverview', query: { denied: 'superuser' } }
    }

    return true
})

router.afterEach((to) => {
    document.title = to.meta.title ? `${to.meta.title} - 沈巷镇水利站` : '沈巷镇水利站'
})

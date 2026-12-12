import { ref, computed } from 'vue';
import { defineStore } from 'pinia';
import apiService from '@/utils/apiService';
import { api_error_detail, api_error_status } from '@/utils/apiError';
import { get_token, set_token, clear_token } from '@/utils/token';
import type { PointAdjustInput, PointRecord, PointSummary } from '@/types/point';
import { fetchMyPoints } from '@/api/point';

/** TokenOut */
export interface TokenModel {
    access_token: string,
    token_type: string,
}

/** UserOut */
export interface AuthUserModel {
    id: number,
    slug: string,
    nickname: string,
    is_superuser: boolean,
    /** 停用/启用；后端未上线该字段时缺省视为启用 */
    is_active?: boolean,
    /** 头像 URL；未设置（或后端未上线该字段）时为 null，前端渲染默认 SVG */
    avatar_url?: string | null,
}

/** PUT/DELETE /users/me/avatar 的响应体：设置后返回新头像 URL，清除后为 null */
export interface AvatarResult {
    avatar_url: string | null,
}

/** PUT /auth/password 请求体：new_password 服务端要求至少 6 位 */
export interface PasswordChangeInput {
    old_password: string,
    new_password: string,
}

/** POST /users/ 请求体：password 可省略，服务端缺省取 DEFAULT_USER_PASSWORD（abc123，对接文档 §2.5） */
export interface UserCreateInput {
    username: string,
    nickname: string,
    password?: string,
}

/** POST /users/{id}/reset-password 的响应体 */
export interface DetailResponse {
    detail: string,
}

/** PATCH /users/{id}/status 的响应体 */
export interface UserStatusModel {
    id: number,
    is_active: boolean,
}

/** 登录是公开接口：匿名请求，避免历史失效 token 干扰登录 */
const request_login = (data: { username: string, password: string }) =>
    apiService.post<TokenModel>('/auth/login', data, { skip_auth: true });

const request_me = () => apiService.get<AuthUserModel>('/auth/me');

const request_change_password = (data: PasswordChangeInput) =>
    apiService.put<DetailResponse>('/auth/password', data);

/** 设置本人头像：关联已上传的 image slug，成功后返回新的头像 URL */
const request_set_avatar = (avatar_slug: string) =>
    apiService.put<AvatarResult>('/users/me/avatar', { avatar_slug });

/** 清除本人头像：仅解除关联（不删除原图），返回 avatar_url=null */
const request_clear_avatar = () =>
    apiService.delete<AvatarResult>('/users/me/avatar');

// —— 用户账户管理（仅超管；POST/PATCH/DELETE 均带 JWT） ——

const request_create_user = (data: UserCreateInput) =>
    apiService.post<AuthUserModel>('/users/', data);

const request_reset_password = (id: number) =>
    apiService.post<DetailResponse>(`/users/${id}/reset-password`);

const request_set_user_status = (id: number, is_active: boolean) =>
    apiService.patch<UserStatusModel>(`/users/${id}/status`, { is_active });

const request_adjust_points = (data: PointAdjustInput) =>
    apiService.post<PointRecord>('/points/adjust', data);

export const useAuthStore = defineStore('auth', () => {
    const user = ref<AuthUserModel | null>(null);
    const loading = ref(false);
    const points = ref<PointSummary | null>(null);

    /** 是否超级管理员：控制后台差异展示（全站文章、作者/发布时间指定、分类管理） */
    const is_superuser = computed(() => user.value?.is_superuser === true);

    /** 是否普通账号（已登录且非超管）：仅本人文章与本人上传可见/可管理 */
    const is_normal_user = computed(() => user.value !== null && !user.value.is_superuser);

    /** 是否已有积分数据 */
    const hasPoints = computed(() => points.value !== null);

    const is_logged_in = () => get_token() !== null;

    const login = async (username: string, password: string) => {
        loading.value = true
        try {
            const res = await request_login({ username, password });
            set_token(res.access_token);
            // 立即拉取用户信息（含 is_superuser），避免各页面各自等待 fetchMe
            await fetchMe();
            // 拉取积分信息
            await fetchPoints();
            return true
        } catch (error: any) {
            throw new Error(api_error_detail(error, '登录失败，请稍后重试'))
        } finally {
            loading.value = false
        }
    }

    /** 拉取当前用户；仅 401（token 失效）才清空登录态，网络抖动/5xx 保留缓存用户可重试 */
    const fetchMe = async (): Promise<AuthUserModel | null> => {
        if (!is_logged_in()) return null
        try {
            user.value = await request_me()
            return user.value
        } catch (error) {
            if (api_error_status(error) === 401) {
                // token 无效或过期：清掉避免后续写接口持续 401
                clear_token()
                user.value = null
                return null
            }
            // 断网/超时/服务端 5xx：不清 token、不清 user，保留已登录状态
            return user.value
        }
    }

    /** 确保用户信息已加载（路由守卫 / 权限判断前调用），无可用 token 时返回 null */
    const ensure_user = async (): Promise<AuthUserModel | null> => {
        if (user.value === null) {
            const me = await fetchMe()
            // 登录态下补齐积分（刷新页面后 points 为空）
            if (me !== null && points.value === null) await fetchPoints()
            return me
        }
        // 命中用户缓存但积分缺失（刷新页面）时静默补齐，不阻塞导航
        if (points.value === null) void fetchPoints()
        return user.value
    }

    /** 拉取当前用户积分摘要 */
    const fetchPoints = async (): Promise<PointSummary | null> => {
        if (!is_logged_in()) return null
        try {
            points.value = await fetchMyPoints()
            return points.value
        } catch (error) {
            console.warn('[Auth] fetch points failed', error)
            points.value = null
            return null
        }
    }

    const logout = () => {
        clear_token()
        user.value = null
        points.value = null
    }

    /** 修改密码：400 原密码错误 / 422 新密码不足 6 位，detail 统一抛出给页面展示 */
    const changePassword = async (old_password: string, new_password: string) => {
        loading.value = true
        try {
            await request_change_password({ old_password, new_password })
            return true
        } catch (error: any) {
            throw new Error(api_error_detail(error, '密码修改失败，请稍后重试'))
        } finally {
            loading.value = false
        }
    }

    // —— 用户账户管理（仅超管；非超管后端 403） ——

    /**
     * 创建普通账户。成功返回新账户 UserOut（is_superuser 恒为 false）。
     * 失败：400 用户名已存在 / 昵称已存在，422 字段缺失或密码不足 6 位。
     */
    const create_user = async (data: UserCreateInput): Promise<AuthUserModel> => {
        try {
            return await request_create_user(data)
        } catch (error: any) {
            throw new Error(api_error_detail(error, '创建账户失败，请稍后重试'))
        }
    }

    /**
     * 重置普通账户密码：旧密码立即失效，新密码重置为 DEFAULT_USER_PASSWORD（abc123，对接文档 §2.5）。
     * 失败：403 不能重置超级管理员密码 / 404 用户不存在。
     */
    const reset_user_password = async (id: number) => {
        try {
            const res = await request_reset_password(id)
            return res.detail
        } catch (error: any) {
            throw new Error(api_error_detail(error, '重置密码失败，请稍后重试'))
        }
    }

    /**
     * 停用/启用账户（软停用，替代原删除）：停用后登录 403「账号已停用」，已签发 token 随即 401。
     * 失败：403 不能停用超级管理员账户 / 404 用户不存在。
     */
    const set_user_active = async (id: number, is_active: boolean): Promise<UserStatusModel> => {
        try {
            return await request_set_user_status(id, is_active)
        } catch (error: any) {
            throw new Error(api_error_detail(error, is_active ? '启用账户失败，请稍后重试' : '停用账户失败，请稍后重试'))
        }
    }

    /**
     * 手动调分（超管）：points 非 0、reason 1–200 字，返回本次写入的积分流水。
     * 失败：400 / 403 非超管 / 404 用户不存在 / 422 参数不合法。
     */
    const adjust_points = async (data: PointAdjustInput): Promise<PointRecord> => {
        try {
            const record = await request_adjust_points(data)
            // 给自己调分后刷新头部积分缓存
            if (data.user_id === user.value?.id) void fetchPoints()
            return record
        } catch (error: any) {
            throw new Error(api_error_detail(error, '调分失败，请稍后重试'))
        }
    }

    /**
     * 设置本人头像：先经 POST /image/ 上传得到 slug，再关联到本人账户。
     * 成功返回新的头像 URL（已同步进 user.avatar_url，顶栏/个人页即时更新）。
     * 失败：404 slug 对应图片不存在 / 403 非本人（本接口恒为本人）。
     */
    const set_avatar = async (avatar_slug: string): Promise<string | null> => {
        try {
            const res = await request_set_avatar(avatar_slug)
            if (user.value) user.value.avatar_url = res.avatar_url
            return res.avatar_url
        } catch (error: any) {
            throw new Error(api_error_detail(error, '头像设置失败，请稍后重试'))
        }
    }

    /** 清除本人头像（恢复默认 SVG）：仅解除 image 关联，原图不删除；无头像时幂等返回 null */
    const clear_avatar = async (): Promise<string | null> => {
        try {
            const res = await request_clear_avatar()
            if (user.value) user.value.avatar_url = res.avatar_url
            return res.avatar_url
        } catch (error: any) {
            throw new Error(api_error_detail(error, '头像删除失败，请稍后重试'))
        }
    }

    return {
        user,
        loading,
        points,
        is_superuser,
        is_normal_user,
        hasPoints,
        is_logged_in,
        login,
        fetchMe,
        fetchPoints,
        ensure_user,
        logout,
        changePassword,
        create_user,
        reset_user_password,
        set_user_active,
        adjust_points,
        set_avatar,
        clear_avatar,
    }
})

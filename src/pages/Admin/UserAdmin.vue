<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useRouter } from 'vue-router';
import dayjs from 'dayjs';
import AppModal from '@/components/AppModal.vue';
import EmptyState from '@/components/EmptyState.vue';
import { useBaseinfoStore, type UserModel } from '@/store/base';
import { useAuthStore } from '@/store/auth';
import { api_error_detail } from '@/utils/apiError';
import UserAvatar from '@/components/UserAvatar.vue';

const auth_store = useAuthStore();
const baseinfo_store = useBaseinfoStore();
const router = useRouter();
const { users } = storeToRefs(baseinfo_store);

/** 前台个人页地址：路由表的 href 由 vue-router 计算，避免手拼路径与路由配置漂移 */
const profile_href = (id: number): string => router.resolve({ name: 'Profile', params: { id } }).href;

/** 默认密码提示文案：对接文档 §2.5，缺省/重置均为 abc123（DEFAULT_USER_PASSWORD） */
const DEFAULT_PASSWORD_NOTICE = 'abc123';

const list_error = ref('');
const action_error = ref('');
const action_success = ref('');
/** 正在提交（重置/停用/调分）操作的用户 id，用于禁用按钮 */
const action_id = ref<number | null>(null);

/** 后端未上线 is_active 时 undefined 视为启用，避免整张表误显示「停用」 */
const is_active_of = (item: UserModel) => item.is_active !== false;

/** 表格行序号：跨页无分页，顺序展示 */
const row_index = (index: number) => index + 1;

// —— 创建账户（POST /users/）——
const show_create_modal = ref(false);
const form = ref({ username: '', nickname: '', password: '' });
const create_error = ref('');
const creating = ref(false);

const open_create = () => {
    form.value = { username: '', nickname: '', password: '' };
    create_error.value = '';
    show_create_modal.value = true;
};

const submit_create = async () => {
    create_error.value = '';
    const username = form.value.username.trim();
    const nickname = form.value.nickname.trim();
    if (!username || !nickname) {
        create_error.value = '登录名与昵称均不能为空';
        return;
    }
    // 密码留空时由服务端取默认 abc123（≥6 位）；填了则须 ≥6 位
    const password = form.value.password.trim();
    if (password && password.length < 6) {
        create_error.value = '密码至少 6 位，或留空使用默认密码';
        return;
    }
    creating.value = true;
    try {
        const created = await auth_store.create_user({
            username,
            nickname,
            ...(password ? { password } : {}),
        });
        show_create_modal.value = false;
        // 账户已创建成功：刷新失败只影响列表滞后，不能误报成「创建失败」
        let refresh_note = '';
        try {
            await baseinfo_store.fetchBaseInfo();
        } catch {
            refresh_note = '（列表刷新失败，可刷新页面查看）';
        }
        flash_success(`已创建账户「${created.nickname}」，登录名 ${created.slug}，初始密码 ${DEFAULT_PASSWORD_NOTICE}${refresh_note}`);
    } catch (error: any) {
        create_error.value = error?.message || '创建账户失败，请稍后重试';
    } finally {
        creating.value = false;
    }
};

// —— 自定义确认弹窗（替代 window.confirm/alert）——
const confirm_dialog = ref<{ show: boolean, title: string, message: string, on_ok: (() => void) | null }>({
    show: false, title: '', message: '', on_ok: null,
});
const ask_confirm = (title: string, message: string, on_ok: () => void) => {
    confirm_dialog.value = { show: true, title, message, on_ok };
};
const run_confirm = () => {
    const fn = confirm_dialog.value.on_ok;
    confirm_dialog.value.show = false;
    fn?.();
};

/** 成功提示的定时器：连续操作时需清掉上一个，避免旧定时器提前清掉新提示 */
let flash_timer: ReturnType<typeof setTimeout> | null = null;
const flash_success = (message: string) => {
    action_success.value = message;
    if (flash_timer) clearTimeout(flash_timer);
    flash_timer = setTimeout(() => {
        action_success.value = '';
        flash_timer = null;
    }, 5000);
};

// —— 重置密码（POST /users/{id}/reset-password）——
const reset_password = (id: number, nickname: string) => {
    ask_confirm(
        '重置密码',
        `确认将账户「${nickname}」的密码重置吗？重置后旧密码立即失效，新密码重置为 ${DEFAULT_PASSWORD_NOTICE}。`,
        async () => {
            action_id.value = id;
            action_error.value = '';
            try {
                const detail = await auth_store.reset_user_password(id);
                flash_success(detail || `已重置「${nickname}」的密码，${DEFAULT_PASSWORD_NOTICE}`);
            } catch (error: any) {
                action_error.value = error?.message || '重置密码失败，请稍后重试';
            } finally {
                action_id.value = null;
            }
        },
    );
};

// —— 停用 / 启用账户（PATCH /users/{id}/status）——
const toggle_user_active = (item: UserModel) => {
    const next_active = !is_active_of(item);
    ask_confirm(
        next_active ? '启用账户' : '停用账户',
        next_active
            ? `确认启用账户「${item.nickname}」吗？启用后可正常登录。`
            : `确认停用账户「${item.nickname}」吗？停用后该账户无法登录，已登录会话随即失效；可随时重新启用。`,
        async () => {
            action_id.value = item.id;
            action_error.value = '';
            try {
                const res = await auth_store.set_user_active(item.id, next_active);
                // 先用接口返回值落本行，列表刷新失败也能看到状态变化
                const row = users.value.find(u => u.id === item.id);
                if (row) row.is_active = res.is_active;
                // 账户状态已变更成功：刷新失败只影响列表滞后，不能误报成「操作失败」
                let refresh_note = '';
                try {
                    await baseinfo_store.fetchBaseInfo();
                } catch {
                    refresh_note = '（列表刷新失败，可刷新页面查看）';
                }
                flash_success(`已${res.is_active ? '启用' : '停用'}账户「${item.nickname}」${refresh_note}`);
            } catch (error: any) {
                action_error.value = error?.message || '操作失败，请稍后重试';
            } finally {
                action_id.value = null;
            }
        },
    );
};

// —— 手动调分（POST /points/adjust）——
const show_adjust_modal = ref(false);
const adjust_target = ref<UserModel | null>(null);
const adjust_form = ref({ points: '', reason: '' });
const adjust_error = ref('');
const adjusting = ref(false);

const open_adjust = (item: UserModel) => {
    adjust_target.value = item;
    adjust_form.value = { points: '', reason: '' };
    adjust_error.value = '';
    show_adjust_modal.value = true;
};

const submit_adjust = async () => {
    const target = adjust_target.value;
    if (target === null) return;
    const points = Number(adjust_form.value.points);
    if (adjust_form.value.points.trim() === '' || !Number.isInteger(points) || points === 0) {
        adjust_error.value = '请填写非 0 的整数分值（可为负，表示扣分）';
        return;
    }
    const reason = adjust_form.value.reason.trim();
    if (reason.length === 0 || reason.length > 200) {
        adjust_error.value = '请填写 1–200 字的原因';
        return;
    }
    adjusting.value = true;
    adjust_error.value = '';
    try {
        await auth_store.adjust_points({ user_id: target.id, points, reason });
        show_adjust_modal.value = false;
        flash_success(`已为「${target.nickname}」${points > 0 ? '增加' : '扣减'} ${Math.abs(points)} 积分`);
    } catch (error: any) {
        adjust_error.value = error?.message || '调分失败，请稍后重试';
    } finally {
        adjusting.value = false;
    }
};

/** 账户列表统计：普通账户数 / 超管数 */
const normal_count = computed(() => users.value.filter(u => !u.is_superuser).length);
const super_count = computed(() => users.value.filter(u => u.is_superuser).length);

const load_users = async () => {
    list_error.value = '';
    try {
        await baseinfo_store.fetchBaseInfo();
    } catch (error) {
        // 透传后端 detail（如 401 登录失效），而不是笼统的「获取账户列表失败」
        list_error.value = api_error_detail(error, '获取账户列表失败');
    }
};

onMounted(load_users);
</script>

<template>
    <main class="flex-1 overflow-y-auto p-6">
        <div class="flex items-center justify-between mb-4 gap-4">
            <div class="text-sm text-base-content/60">
                共 <span class="font-medium text-base-content/80">{{ users.length }}</span> 个账户
                <span class="mx-2 text-base-content/45">·</span>
                普通账户 <span class="font-medium text-base-content/80">{{ normal_count }}</span>
                <span class="mx-2 text-base-content/45">·</span>
                超级管理员 <span class="font-medium text-base-content/80">{{ super_count }}</span>
            </div>
            <button class="btn btn-main btn-primary" @click="open_create">
                + 新增账户
            </button>
        </div>

        <p v-if="action_error" role="alert" class="alert alert-error mb-4 text-sm">{{ action_error }}</p>
        <p v-if="action_success" role="alert" class="alert alert-success mb-4 text-sm">{{ action_success }}</p>
        <p v-if="list_error" role="alert" class="alert alert-error mb-4 text-sm">{{ list_error }}</p>

        <p class="mb-4 text-xs text-base-content/55">
            注：后端账户接口不返回登录名，此处仅展示 slug —— 旧账户的 slug 即登录名，
            通过本页新建的账户 slug 为随机标识（登录名在创建成功的提示中给出，请及时记录）。
            比对账户请以昵称为准。
        </p>

        <div class="card rounded-box overflow-x-auto">
            <table class="table text-sm">
                <thead class="border-b border-base-300 text-base-content/60">
                    <tr class="text-center">
                        <th class="px-4 py-4 font-medium">序号</th>
                        <th class="px-4 py-4 font-medium">头像</th>
                        <th class="px-4 py-4 font-medium">昵称</th>
                        <!-- 后端 UserOut 不返回 username（见对接文档 §10），只能展示 slug -->
                        <th class="px-4 py-4 font-medium">slug</th>
                        <th class="px-4 py-4 font-medium">角色</th>
                        <th class="px-4 py-4 font-medium">状态</th>
                        <th class="px-4 py-4 font-medium">操作</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-base-300 divide-dashed">
                    <tr v-if="!list_error && users.length === 0">
                        <td colspan="7" class="px-6 py-8 text-center">
                            <EmptyState compact icon="user" title="暂无账户" />
                        </td>
                    </tr>
                    <tr v-for="(item, index) in users" :key="item.id"
                        class="text-center hover:bg-base-200 link-transition"
                        :class="{ 'opacity-60': !is_active_of(item) }">
                        <td class="px-4 py-3.5 text-base-content/60">{{ row_index(index) }}</td>
                        <td class="px-4 py-3">
                            <div class="flex justify-center">
                                <UserAvatar :url="item.avatar_url ?? null" :nickname="item.nickname"
                                    size-class="h-8 w-8" />
                            </div>
                        </td>
                        <td class="px-4 py-3 text-base-content/80">
                            <!-- 原生 a + target=_blank：新标签打开前台个人页（RouterLink 在浏览器里会被 SPA 拦截，开不出新标签） -->
                            <a :href="profile_href(item.id)" target="_blank" rel="noopener"
                                class="link link-hover block max-w-[10rem] truncate mx-auto"
                                :title="`查看「${item.nickname}」的个人主页`">
                                {{ item.nickname }}
                            </a>
                        </td>
                        <td class="px-4 py-3 text-base-content/70 whitespace-nowrap">{{ item.slug }}</td>
                        <td class="px-4 py-3">
                            <span class="badge badge-sm whitespace-nowrap"
                                :class="item.is_superuser ? 'badge-primary' : 'badge-ghost'">
                                {{ item.is_superuser ? '超级管理员' : '普通账户' }}
                            </span>
                        </td>
                        <td class="px-4 py-3">
                            <span class="badge badge-sm whitespace-nowrap"
                                :class="is_active_of(item) ? 'badge-success' : 'badge-ghost'">
                                {{ is_active_of(item) ? '启用' : '停用' }}
                            </span>
                        </td>
                        <td class="px-4 py-3">
                            <div class="flex items-center justify-center gap-1">
                                <!-- 超级管理员账户受保护：后端返回 403，此处也不展示操作入口 -->
                                <template v-if="!item.is_superuser">
                                    <button class="btn btn-ghost btn-xs text-primary whitespace-nowrap"
                                        :disabled="action_id === item.id"
                                        @click="reset_password(item.id, item.nickname)">
                                        重置密码
                                    </button>
                                    <button class="btn btn-ghost btn-xs text-secondary whitespace-nowrap"
                                        :disabled="action_id === item.id"
                                        @click="open_adjust(item)">
                                        调分
                                    </button>
                                    <button class="btn btn-ghost btn-xs whitespace-nowrap"
                                        :class="is_active_of(item) ? 'text-error' : 'text-success'"
                                        :disabled="action_id === item.id"
                                        @click="toggle_user_active(item)">
                                        {{ is_active_of(item) ? '停用' : '启用' }}
                                    </button>
                                </template>
                                <span v-else class="text-xs text-base-content/45">—</span>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <!-- 新增账户弹窗 -->
        <AppModal v-model="show_create_modal" max-width="max-w-md" title="新增普通账户">
            <div class="flex flex-col gap-4">
                <label class="text-sm text-base-content/70">登录名
                    <input v-model="form.username" placeholder="登录用，唯一，如 zhangsan"
                        class="input w-full mt-1" />
                </label>
                <label class="text-sm text-base-content/70">昵称
                    <input v-model="form.nickname" placeholder="展示名，唯一，如 张三"
                        class="input w-full mt-1" />
                </label>
                <label class="text-sm text-base-content/70">密码
                    <input v-model="form.password" type="password" autocomplete="new-password"
                        placeholder="留空则初始密码为 abc123"
                        class="input w-full mt-1" />
                    <span class="block mt-1 text-xs text-base-content/55">
                        最少 6 位；留空则 {{ DEFAULT_PASSWORD_NOTICE }}
                    </span>
                </label>
                <p v-if="create_error" class="text-sm text-error">{{ create_error }}</p>
            </div>
            <template #footer>
                <button class="btn" @click="show_create_modal = false">取消</button>
                <button class="btn btn-main btn-primary" :disabled="creating"
                    :class="{ 'btn-disabled': creating }"
                    @click="submit_create">
                    {{ creating ? '创建中...' : '创建' }}
                </button>
            </template>
        </AppModal>

        <!-- 调分弹窗（POST /points/adjust） -->
        <AppModal v-model="show_adjust_modal" max-width="max-w-md" title="手动调分">
            <div class="flex flex-col gap-4">
                <p class="text-sm text-base-content/60">
                    账户：<span class="font-medium text-base-content/85">{{ adjust_target?.nickname }}</span>
                </p>
                <label class="text-sm text-base-content/70">分值
                    <input v-model="adjust_form.points" type="number" step="1" inputmode="numeric"
                        placeholder="正数加分，负数扣分，不能为 0" class="input w-full mt-1" />
                    <span class="mt-1 block text-xs text-base-content/55">须为非 0 整数，如 20 或 -10</span>
                </label>
                <label class="text-sm text-base-content/70">原因
                    <textarea v-model="adjust_form.reason" rows="3" maxlength="200"
                        placeholder="必填，1–200 字，将写入积分流水与操作日志"
                        class="textarea w-full mt-1"></textarea>
                    <span class="mt-1 block text-right text-xs text-base-content/55">
                        {{ adjust_form.reason.length }}/200
                    </span>
                </label>
                <p v-if="adjust_error" class="text-sm text-error">{{ adjust_error }}</p>
            </div>
            <template #footer>
                <button class="btn" @click="show_adjust_modal = false">取消</button>
                <button class="btn btn-main btn-primary" :disabled="adjusting"
                    :class="{ 'btn-disabled': adjusting }" @click="submit_adjust">
                    {{ adjusting ? '提交中...' : '确认调分' }}
                </button>
            </template>
        </AppModal>

        <!-- 确认弹窗（重置密码 / 停用/启用账户） -->
        <AppModal v-model="confirm_dialog.show" :title="confirm_dialog.title">
            <p class="text-sm text-base-content/70">{{ confirm_dialog.message }}</p>
            <template #footer>
                <button class="btn" @click="confirm_dialog.show = false">取消</button>
                <button class="btn btn-main btn-primary" @click="run_confirm">确认</button>
            </template>
        </AppModal>
    </main>
</template>

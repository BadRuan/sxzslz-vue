import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import { url_prefix } from '@/utils/baseInfo';
import { get_token, clear_token } from '@/utils/token';
import { redirect_to_login } from '@/utils/authRedirect';
import { getKnownClientIp } from '@/utils/clientIp';

const service: AxiosInstance = axios.create({
    baseURL: url_prefix.api_prefix,
    timeout: 10000,
    headers: { 'Content-Type': 'application/json;charset=UTF-8' },
});

service.interceptors.request.use((config) => {
    // 仅同步读缓存值，绝不在此等待 IP 查询（零附加延迟）；放在 skip_auth 早退之前，公开请求也带该头
    const client_ip = getKnownClientIp();
    if (client_ip) config.headers['X-Client-IP'] = client_ip;
    // 公开接口显式跳过 token（见 src/types/axios.d.ts 的 skip_auth 说明）
    if (config.skip_auth) return config;
    const token = get_token();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

service.interceptors.response.use(
    (response: AxiosResponse) => {
        // 直接返回响应数据，不做额外处理
        return response.data;
    },
    (error) => {
        // token 过期/无效：清除本地 token 并跳转登录页（文档约定：捕获 401 → 清 token → 登录页）。
        // 匿名请求（skip_auth）不参与该跳转，避免公开页面因历史失效 token 被强制登出。
        if (error.response?.status === 401 && !error.config?.skip_auth) {
            clear_token();
            redirect_to_login();
        }
        console.error('请求失败:', error.message);
        return Promise.reject(error);
    },
);

export default service;

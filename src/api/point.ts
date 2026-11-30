import apiService from '@/utils/apiService';
import type { PointSummary } from '@/types/point';

/**
 * 获取当前登录用户的积分摘要
 * 对应后端 GET /points/me
 */
export function fetchMyPoints(): Promise<PointSummary> {
    return apiService.get('/points/me');
}
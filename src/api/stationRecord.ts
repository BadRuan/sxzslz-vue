import apiService from '@/utils/apiService';
import type { PageResponse } from '@/store/article';

/** 运行情况三值，与后端 service/station_record.py 的 RUN_STATUSES 一致 */
export const RUN_STATUSES = ['正常', '异常', '停机'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** 一条泵站运行记录（对应后端 StationRecordOut；时间为字符串 YYYY-MM-DD HH:MM:SS） */
export interface StationRecord {
    id: number;
    station_name: string;
    started_at: string;
    ended_at: string;
    /** 运行小时，只由后端按起讫时间计算，前端传值会被忽略 */
    run_hours: number;
    inflow_level: number | null;
    outflow_level: number | null;
    net_head: number | null;
    voltage: number;
    current: number;
    machine_temp: number | null;
    flow_rate: number | null;
    run_status: RunStatus;
    /** 收益单位（表单里取 12 站名） */
    operator: string;
    created_by: number | null;
    created_at: string;
}

/** 单站汇总（对应后端 StationOverviewOut；固定 12 条，按电机站常量顺序） */
export interface StationOverview {
    station_name: string;
    latest_record: StationRecord | null;
    /** 本月 1 日 00:00 起累计运行小时 */
    month_run_hours: number;
    total_run_hours: number;
    record_count: number;
}

/** 列表查询：空串不传（后端 Optional = None） */
export interface StationRecordQuery {
    station_name?: string;
    run_status?: RunStatus | '';
    page?: number;
    page_size?: number;
}

/** 创建入参（必填 6 项；其余可选） */
export interface StationRecordCreate {
    station_name: string;
    started_at: string;
    ended_at: string;
    voltage: number;
    current: number;
    operator: string;
    inflow_level?: number | null;
    outflow_level?: number | null;
    net_head?: number | null;
    machine_temp?: number | null;
    flow_rate?: number | null;
    run_status?: RunStatus;
}

/** 更新入参：全部可选；可选数值显式传 null 表示清空，必填字段传 null 后端 400 */
export type StationRecordUpdate = Partial<StationRecordCreate>;

const BASE = '/station-records';

/** 公开汇总（匿名可读，不按账号收敛） */
export function getPublicOverview(): Promise<StationOverview[]> {
    return apiService.get(`${BASE}/public/overview/`, undefined, { skip_auth: true });
}

/** 公开明细分页（匿名可读） */
export function getPublicRecords(params: StationRecordQuery = {}): Promise<PageResponse<StationRecord>> {
    return apiService.get(`${BASE}/public/`, { ...params }, { skip_auth: true });
}

/** 登录态明细分页：超管看全量，普通账号后端强制只看本人 */
export function getRecords(params: StationRecordQuery = {}): Promise<PageResponse<StationRecord>> {
    return apiService.get(`${BASE}/`, { ...params });
}

export function createRecord(data: StationRecordCreate): Promise<StationRecord> {
    return apiService.post(`${BASE}/`, data);
}

export function updateRecord(id: number, data: StationRecordUpdate): Promise<StationRecord> {
    return apiService.patch(`${BASE}/${id}`, data);
}

export function deleteRecord(id: number): Promise<void> {
    return apiService.delete(`${BASE}/${id}`);
}

/**
 * 积分系统接口类型：字段与设计文档 §6 / 后端 app/schema/point.py 契约一一对应，
 * 后端字段名变更时须同步修改此处。
 */

/** 榜单周期：日榜 / 月榜 / 总榜 */
export type RankingPeriod = 'day' | 'month' | 'total';

/** 积分来源：行为 / 里程碑 / 管理员调分 */
export type PointSource = 'behavior' | 'milestone' | 'admin';

/** GET /points/me：当前登录用户的积分数与等级 */
export interface PointSummary {
    total_points: number,
    day_points: number,
    month_points: number,
    /** 等级 1–6 */
    level: number,
    level_name: string,
    /** 下一等级所需总积分；已满级为 null */
    next_level_points: number | null,
    /** 连续登录天数 */
    login_streak: number,
    /** 今日得分 */
    today_points: number,
}

/** GET /points/users/{user_id}：公开的作者积分卡片 */
export interface UserProfilePoints {
    user_id: number,
    nickname: string,
    slug: string,
    total_points: number,
    level: number,
    level_name: string,
}

/** GET /points/records 的流水条目（只增不改） */
export interface PointRecord {
    id: number,
    user_id: number,
    /** publish_article / receive_like / ... / admin_adjust */
    action: string,
    source: PointSource,
    base_points: number,
    /** 质量系数 Q（无 Q 的行为为 1） */
    quality: number,
    /** 实际入账分（Q 后，可为负） */
    points: number,
    article_id: number | null,
    operator_id: number | null,
    reason: string | null,
    dedup_key: string | null,
    create_at: string,
}

/** GET /points/ranking 的榜单条目 */
export interface RankingItem {
    rank: number,
    user_id: number,
    nickname: string,
    slug: string,
    points: number,
    level: number,
    level_name: string,
}

/** GET /points/ranking 响应 */
export interface RankingResponse {
    period: RankingPeriod,
    items: RankingItem[],
}

/** POST /points/adjust 请求体：points 非 0，reason 1–200 字 */
export interface PointAdjustInput {
    user_id: number,
    points: number,
    reason: string,
}

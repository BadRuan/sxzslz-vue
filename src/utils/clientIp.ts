/**
 * 客户端公网 IP 获取（供操作日志 X-Client-IP 头使用）。
 *
 * - 纯浏览器 API（fetch + AbortController + localStorage），无第三方依赖。
 * - 所有失败路径一律静默返回 null，绝不抛出、绝不阻塞调用方。
 * - X-Client-IP 由客户端提供、可伪造，信任级与 X-Forwarded-For 相同，仅用于审计记录。
 */

const CACHE_KEY = 'client_ip';
const TTL_MS = 24 * 60 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 4000;
// IPv4 / IPv6 粗校验，最终以能否通过后端解析为准
const IP_RE = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-fA-F:]+$/;

interface IpSource {
    url: string;
    /** 从响应体解析 IP；返回 null 表示该源解析失败 */
    parse: (body: string) => string | null;
}

const SOURCES: IpSource[] = [
    {
        url: 'https://api.ipify.org?format=json',
        parse: (body) => {
            try {
                const data = JSON.parse(body) as { ip?: unknown };
                return typeof data.ip === 'string' ? data.ip : null;
            } catch {
                return null;
            }
        },
    },
    {
        url: 'https://ipwho.is/',
        parse: (body) => {
            try {
                const data = JSON.parse(body) as { ip?: unknown; success?: unknown };
                if (data.success === false) return null;
                return typeof data.ip === 'string' ? data.ip : null;
            } catch {
                return null;
            }
        },
    },
    { url: 'https://icanhazip.com', parse: (body) => body.trim() || null },
    { url: 'https://api.ip.sb/ip', parse: (body) => body.trim() || null },
];

interface CacheEntry {
    ip: string;
    ts: number;
}

/** 内存中的已知值：getKnownClientIp 同步读取，永无网络 */
let knownIp: string | null = null;
/** 模块级 in-flight Promise：并发调用共享同一次查询 */
let inflight: Promise<string | null> | null = null;

function readCache(): string | null {
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const entry = JSON.parse(raw) as Partial<CacheEntry> | null;
        if (!entry || typeof entry.ip !== 'string' || typeof entry.ts !== 'number') return null;
        if (!IP_RE.test(entry.ip)) return null;
        if (Date.now() - entry.ts > TTL_MS) return null;
        return entry.ip;
    } catch {
        // 隐私模式 / 损坏数据：丢弃缓存
        return null;
    }
}

function writeCache(ip: string): void {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ ip, ts: Date.now() } satisfies CacheEntry));
    } catch {
        // 隐私模式 / 配额满：静默忽略，内存值仍可用
    }
}

/** 单源查询：4s 超时，任何失败返回 null */
async function fetchFromSource(source: IpSource): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SOURCE_TIMEOUT_MS);
    try {
        const response = await fetch(source.url, { signal: controller.signal });
        if (!response.ok) return null;
        const body = await response.text();
        const ip = source.parse(body);
        if (!ip || !IP_RE.test(ip)) return null;
        return ip;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/** 逐源轮询，全失败返回 null（静默） */
async function querySources(): Promise<string | null> {
    for (const source of SOURCES) {
        const ip = await fetchFromSource(source);
        if (ip !== null) return ip;
    }
    return null;
}

/** 同步读内存已知值，绝不发起请求 */
export function getKnownClientIp(): string | null {
    return knownIp;
}

/** 缓存优先 → 并发去重 → 逐源轮询；全失败返回 null（静默） */
export async function ensureClientIp(): Promise<string | null> {
    if (knownIp !== null) return knownIp;
    const cached = readCache();
    if (cached !== null) {
        knownIp = cached;
        return knownIp;
    }
    if (inflight === null) {
        inflight = querySources().then((ip) => {
            inflight = null;
            if (ip !== null) {
                knownIp = ip;
                writeCache(ip);
            }
            return ip;
        });
    }
    return inflight;
}

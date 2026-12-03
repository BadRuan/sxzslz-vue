/** 页码窗口项：数字为可点击页码，字符串为省略号占位 */
export type PageItem = number | 'left-ellipsis' | 'right-ellipsis';

/**
 * 生成带省略号的页码窗口：页数不超过 7 时全部展开；
 * 否则固定显示首尾页与当前页相邻页，中间用省略号收起。
 *
 * @param current 当前页码（从 1 开始）
 * @param total_pages 总页数（小于 1 时返回空数组）
 * @param sibling_count 当前页左右各保留几页，默认 1
 */
export function build_page_items(
    current: number,
    total_pages: number,
    sibling_count: number = 1,
): PageItem[] {
    if (total_pages < 1) return [];
    if (total_pages <= 7) return Array.from({ length: total_pages }, (_, i) => i + 1);

    const first = Math.max(2, current - sibling_count);
    const last = Math.min(total_pages - 1, current + sibling_count);
    const items: PageItem[] = [1];
    if (first > 2) items.push('left-ellipsis');
    for (let page = first; page <= last; page++) items.push(page);
    if (last < total_pages - 1) items.push('right-ellipsis');
    items.push(total_pages);
    return items;
}

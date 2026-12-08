/**
 * 表单数值归一化。
 *
 * `<input type="number">` 的 Vue v-model 会把值自动转成 number，
 * 而 picker/回显/手填场景是 string，因此统一先转文本再解析，
 * 避免对数字调用 `.trim()`（历史上曾导致后台“保存”无响应）。
 */
export const number_text = (value: string | number | null | undefined): string =>
    String(value ?? '').trim();

/** 可选数值：空串/空白 → null；非法数字 → NaN，交由调用方校验报错 */
export const optional_number = (value: string | number | null | undefined): number | null =>
    number_text(value) === '' ? null : Number(number_text(value));

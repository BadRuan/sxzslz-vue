/**
 * 回归检查：`<input type="number">` 经 Vue v-model 自动转为 number 后，
 * 表单归一化工具必须同时接受字符串与数字（历史缺陷：对数字调用 .trim() 抛 TypeError，
 * 导致「保存」在发请求前失败）。
 *
 * 运行：node --experimental-strip-types scripts/check-form-value.ts
 */
import assert from 'node:assert/strict';
import { number_text, optional_number } from '../src/utils/formValue.ts';

// 数字形态（浏览器 number 输入的真实取值）
assert.equal(number_text(220), '220', '电压输入为 number 时应可归一化');
assert.equal(optional_number(220), 220);
assert.equal(optional_number(0), 0, '0 是有效数值，不得被当成空');
assert.equal(number_text(0), '0');

// 字符串形态（select/手填/回显）
assert.equal(number_text(' 220 '), '220');
assert.equal(optional_number(' 220 '), 220);

// 空值与非法值
assert.equal(number_text(''), '');
assert.equal(number_text('   '), '');
assert.equal(number_text(null), '');
assert.equal(number_text(undefined), '');
assert.equal(optional_number(''), null);
assert.equal(optional_number('   '), null);
assert.equal(optional_number(null), null);
assert.equal(Number.isFinite(optional_number('abc')), false, '非法数字交给上层校验报错');
assert.equal(optional_number(22.5), 22.5);

console.log('check-form-value: 9 类输入全部通过');

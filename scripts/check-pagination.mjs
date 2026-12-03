/**
 * 分页页码窗口的轻量自检（无需引入测试框架）。
 * 直接编译 src/utils/pagination.ts 的源码执行，确保测的就是组件真正调用的实现。
 * 运行：npm run test:pagination
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'src/utils/pagination.ts'), 'utf8');
const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { build_page_items } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

assert.deepEqual(build_page_items(1, 1), [1], '只有一页时只显示第 1 页');
assert.deepEqual(build_page_items(3, 5), [1, 2, 3, 4, 5], '页数小于等于 7 时全部展开');
assert.deepEqual(build_page_items(1, 10), [1, 2, 'right-ellipsis', 10], '首页：右侧省略中间页');
assert.deepEqual(build_page_items(10, 10), [1, 'left-ellipsis', 9, 10], '末页：左侧省略中间页');
assert.deepEqual(build_page_items(5, 10), [1, 'left-ellipsis', 4, 5, 6, 'right-ellipsis', 10], '中间页：两侧各保留一个相邻页');
assert.deepEqual(build_page_items(2, 10), [1, 2, 3, 'right-ellipsis', 10], '靠前页不产生无意义的左侧省略号');
assert.deepEqual(build_page_items(9, 10), [1, 'left-ellipsis', 8, 9, 10], '靠后页不产生无意义的右侧省略号');

console.log('分页页码窗口自检通过（7 项）');

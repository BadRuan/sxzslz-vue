import { EditorState, type Extension } from '@codemirror/state';
import {
    EditorView, type ViewUpdate, crosshairCursor, drawSelection, dropCursor,
    highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars,
    keymap, lineNumbers, placeholder, rectangularSelection,
} from '@codemirror/view';
import {
    HighlightStyle, bracketMatching, foldGutter, foldKeymap,
    indentOnInput, indentUnit, syntaxHighlighting,
} from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { lintKeymap } from '@codemirror/lint';
import {
    autocompletion, closeBrackets, closeBracketsKeymap, snippetCompletion,
    type Completion, type CompletionContext, type CompletionResult, type CompletionSource,
} from '@codemirror/autocomplete';
import { markdown, markdownKeymap } from '@codemirror/lang-markdown';
import { tags } from '@lezer/highlight';
import type { DelimiterType, InlineContext, MarkdownConfig } from '@lezer/markdown';

export interface EditorEvents {
    /** 文档变化回调（含程序化修改），doc 为全文 */
    on_doc_change: (doc: string) => void;
    /** 光标/选区变化回调，line/column 均为 1-based */
    on_cursor_change: (line: number, column: number) => void;
}

// —— ==高亮== 行内扩展（仿 @lezer/markdown 的 Strikethrough 解析）——

/** `==` 定界符：成对解析为 Mark 节点，定界符本身标为 MarkPunctuation */
const mark_delim: DelimiterType = { resolve: 'Mark', mark: 'MarkPunctuation' };

/** Unicode 标点类（与 @lezer/markdown 的 Punctuation 同源），用于定界符 flanking 判定 */
const PUNCTUATION = /[!-/:-@[-`{-~]/;

/** `==高亮==` 行内解析扩展：把 `==...==` 解析为 Mark 节点 */
const mark_inline_extension: MarkdownConfig = {
    defineNodes: [
        { name: 'Mark', style: tags.special(tags.content) },
        { name: 'MarkPunctuation', style: tags.processingInstruction },
    ],
    parseInline: [{
        name: 'Mark',
        parse(cx: InlineContext, next: number, pos: number): number {
            if (next !== 61 /* '=' */ || cx.char(pos + 1) !== 61 || cx.char(pos + 2) === 61) return -1;
            const before = cx.slice(pos - 1, pos);
            const after = cx.slice(pos + 2, pos + 3);
            const s_before = /^\s|^$/.test(before), s_after = /^\s|^$/.test(after);
            const p_before = PUNCTUATION.test(before), p_after = PUNCTUATION.test(after);
            return cx.addDelimiter(mark_delim, pos, pos + 2,
                !s_after && (!p_after || s_before || p_before),
                !s_before && (!p_before || s_after || p_after));
        },
        after: 'Emphasis',
    }],
};

// —— 高亮样式与主题（颜色只引用 CSS 变量，随 daisyUI 主题切换）——

/** 语法高亮样式：标题/链接/行内代码/代码块/strong/em/引用/==高亮== */
const editor_highlight_style = HighlightStyle.define([
    { tag: tags.heading, fontWeight: 'bold', color: 'var(--color-primary)' },
    { tag: tags.link, color: 'var(--color-primary)', textDecoration: 'underline' },
    { tag: tags.monospace, backgroundColor: 'var(--color-base-200)' },
    { tag: tags.strong, fontWeight: 'bold' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.quote, backgroundColor: 'var(--color-base-200)' },
    { tag: tags.special(tags.content), backgroundColor: 'color-mix(in srgb, var(--color-primary) 30%, transparent)' },
]);

/** 编辑器主题：自适应高度 + 等宽字体 + primary 光标/选区 + base 系补全弹层 */
const editor_theme = EditorView.theme({
    '&': {
        height: 'auto',
        backgroundColor: 'var(--color-base-100)',
        color: 'var(--color-base-content)',
    },
    '.cm-scroller': {
        fontFamily: 'var(--font-mono, monospace)',
        fontSize: '0.875rem',
        lineHeight: '1.5rem',
        overflow: 'auto',
    },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-primary)' },
    '&.cm-focused': { outline: 'none' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
        backgroundColor: 'color-mix(in srgb, var(--color-primary) 22%, transparent)',
    },
    '.cm-tooltip.cm-tooltip-autocomplete': {
        backgroundColor: 'var(--color-base-100)',
        border: '1px solid var(--color-base-300)',
        color: 'var(--color-base-content)',
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: 'color-mix(in srgb, var(--color-primary) 25%, transparent)',
        color: 'var(--color-base-content)',
    },
});

// —— Markdown 片段补全目录（14 项）——

/** 补全目录：label 为触发前缀，detail 为中文说明，插入内容由 snippet 模板给出 */
const markdown_snippets: readonly Completion[] = [
    snippetCompletion('# ${}', { label: '#', detail: '标题1' }),
    snippetCompletion('## ${}', { label: '##', detail: '标题2' }),
    snippetCompletion('### ${}', { label: '###', detail: '标题3' }),
    snippetCompletion('- ${}', { label: '-', detail: '无序列表' }),
    snippetCompletion('1. ${}', { label: '1.', detail: '有序列表' }),
    snippetCompletion('- [ ] ${}', { label: '-[', detail: '任务列表' }),
    snippetCompletion('> ${}', { label: '>', detail: '引用' }),
    snippetCompletion('`${}`', { label: '`', detail: '行内代码' }),
    snippetCompletion('```\n${}\n```', { label: '```', detail: '代码块' }),
    snippetCompletion('==${}==', { label: '==', detail: '高亮' }),
    snippetCompletion('[${文字}](https://)', { label: '[', detail: '链接' }),
    snippetCompletion('![${alt}](slug)', { label: '![', detail: '图片' }),
    snippetCompletion('---', { label: '---', detail: '分割线' }),
    snippetCompletion('| ${} | ${} |\n| --- | --- |\n| ${} | ${} |', { label: '|', detail: '表格' }),
];

/** 括号闭合红线配置：只闭合 ( [ { `（绝不闭合 > * ' "），经 languageData 下发给 closeBrackets() */
const close_brackets_config: Extension = EditorState.languageData.of((): readonly { [name: string]: unknown }[] => [{
    closeBrackets: { brackets: ['(', '[', '{', '`'] },
}]);

/** Markdown 补全源：光标前非空白前缀触发片段补全，由输入前缀（#/-/1/>/`/[/=/| 等）过滤 */
const markdown_completions: CompletionSource = (context: CompletionContext): CompletionResult | null => {
    const token = context.matchBefore(/[^\s]*$/);
    if (!token || (token.from === token.to && !context.explicit)) return null;
    return { from: token.from, options: markdown_snippets, validFor: /^[^\s]*$/ };
};

/** 装配编辑器扩展：主题、Markdown 语言与高亮（含 ==高亮==）、补全、按键智能；placeholder_text 为空文档时显示 */
export function build_editor_extensions(events: EditorEvents, placeholder_text?: string): Extension[] {
    return [
        ...(placeholder_text ? [placeholder(placeholder_text)] : []),
        // 基础件（按 codemirror 元包 basicSetup 的清单装配；
        // closeBrackets/autocompletion 改为下方自定义配置，故不引入 basicSetup 本体）
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        bracketMatching(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),

        // 语言与高亮
        markdown({ extensions: [mark_inline_extension] }),
        syntaxHighlighting(editor_highlight_style),

        // 输入行为：只闭合 ( [ { `（红线：> * ' " 绝不闭合）；
        // closeBrackets() 的括号表经 languageData 下发（新版 API 无参数）
        close_brackets_config,
        closeBrackets(),
        autocompletion({ override: [markdown_completions] }),
        indentUnit.of('  '),
        EditorView.lineWrapping,

        // 按键：markdownKeymap（回车续列表等）优先于默认键位；indentWithTab 保底 Tab 缩进。
        // completionKeymap 由 autocompletion() 自带（Prec.highest），此处不重复注册
        keymap.of([
            ...markdownKeymap, indentWithTab,
            ...closeBracketsKeymap, ...defaultKeymap,
            ...searchKeymap, ...historyKeymap, ...foldKeymap, ...lintKeymap,
        ]),

        // 事件回传
        EditorView.updateListener.of((update: ViewUpdate): void => {
            if (update.docChanged) {
                events.on_doc_change(update.state.doc.toString());
            }
            if (update.selectionSet || update.docChanged) {
                const head = update.state.selection.main.head;
                const line = update.state.doc.lineAt(head);
                events.on_cursor_change(line.number, head - line.from + 1);
            }
        }),

        editor_theme,
    ];
}

/** 在 pos（缺省=选区/光标）插入文本并替换选区，光标移至插入内容末尾 */
export function insert_text(view: EditorView, text: string, pos?: number): void {
    const sel = view.state.selection.main;
    const from = pos ?? sel.from;
    const to = pos === undefined ? sel.to : pos;
    view.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: from + text.length },
    });
}

/** 用 before/after 包裹选区；无选区时插入 placeholder 并选中它 */
export function wrap_selection(view: EditorView, before: string, after: string, placeholder: string): void {
    const { from, to } = view.state.selection.main;
    const selected = view.state.sliceDoc(from, to) || placeholder;
    view.dispatch({
        changes: { from, to, insert: before + selected + after },
        selection: { anchor: from + before.length, head: from + before.length + selected.length },
    });
}

/** 给光标所在行加前缀（标题/列表/引用） */
export function prefix_line(view: EditorView, prefix: string): void {
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    view.dispatch({
        changes: { from: line.from, insert: prefix },
        selection: { anchor: head + prefix.length },
    });
}

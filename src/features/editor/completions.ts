import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete';

/**
 * Tracer API 自动补全。
 *
 * 在编辑器里输入 `arrayTracer.` 或直接输入 `Tracer` 时给出提示，
 * 让用户不需要记 API，也不需要 import。
 */

interface ApiEntry {
  label: string;
  type: 'class' | 'method';
  detail?: string;
  info: string;
}

const TRACER_CLASSES: ApiEntry[] = [
  { label: 'Array1DTracer', type: 'class', info: '一维数组可视化。new Array1DTracer(title)' },
  { label: 'Array2DTracer', type: 'class', info: '二维数组 / 矩阵可视化。new Array2DTracer(title)' },
  { label: 'LogTracer', type: 'class', info: '控制台输出。new LogTracer(title)' },
  { label: 'MarkdownTracer', type: 'class', info: 'Markdown 文本。new MarkdownTracer(title)' },
  { label: 'HorizontalLayout', type: 'class', info: '横向布局。new HorizontalLayout([...])' },
  { label: 'VerticalLayout', type: 'class', info: '纵向布局。new VerticalLayout([...])' },
  { label: 'Layout', type: 'class', info: 'Layout.setRoot(layout) 设置根布局' },
  { label: 'Tracer', type: 'class', info: 'Tracer.delay() 暂停一帧' },
  { label: 'Randomize', type: 'class', info: 'Randomize.array(length, [min, max]) 生成随机数组' },
];

const METHODS: Record<string, ApiEntry[]> = {
  Array1DTracer: [
    { label: 'set', type: 'method', detail: '(array)', info: '设置数组内容' },
    { label: 'patch', type: 'method', detail: '(x, value?)', info: '高亮并可选改写第 x 个元素' },
    { label: 'depatch', type: 'method', detail: '(x)', info: '取消第 x 个元素的高亮' },
    { label: 'select', type: 'method', detail: '(sx, ex?)', info: '选中区间 [sx, ex]' },
    { label: 'deselect', type: 'method', detail: '(sx, ex?)', info: '取消选中区间' },
    { label: 'chart', type: 'method', detail: '(chartTracer)', info: '把数据同步到 ChartTracer' },
    { label: 'destroy', type: 'method', detail: '()', info: '移除该 tracer' },
  ],
  Array2DTracer: [
    { label: 'set', type: 'method', detail: '(array2d)', info: '设置二维数组内容' },
    { label: 'patch', type: 'method', detail: '(x, y, value?)', info: '高亮并可选改写元素' },
    { label: 'depatch', type: 'method', detail: '(x, y)', info: '取消高亮' },
    { label: 'select', type: 'method', detail: '(sx, sy, ex?, ey?)', info: '选中矩形区域' },
    { label: 'deselect', type: 'method', detail: '(sx, sy, ex?, ey?)', info: '取消选中' },
    { label: 'selectRow', type: 'method', detail: '(x, sy, ey)', info: '选中一行' },
    { label: 'selectCol', type: 'method', detail: '(y, sx, ex)', info: '选中一列' },
    { label: 'deselectRow', type: 'method', detail: '(x, sy, ey)', info: '取消选中一行' },
    { label: 'deselectCol', type: 'method', detail: '(y, sx, ex)', info: '取消选中一列' },
    { label: 'destroy', type: 'method', detail: '()', info: '移除该 tracer' },
  ],
  LogTracer: [
    { label: 'println', type: 'method', detail: '(message)', info: '输出一行' },
    { label: 'print', type: 'method', detail: '(message)', info: '追加文本到当前行' },
    { label: 'printf', type: 'method', detail: '(format, ...args)', info: '格式化输出' },
    { label: 'destroy', type: 'method', detail: '()', info: '移除该 tracer' },
  ],
  Layout: [
    { label: 'setRoot', type: 'method', detail: '(layout)', info: '设置根布局' },
  ],
  Tracer: [
    { label: 'delay', type: 'method', detail: '(lineNumber?)', info: '暂停一帧（可视化的心跳）' },
  ],
};

const toCompletion = (entry: ApiEntry) => ({
  label: entry.label,
  type: entry.type,
  detail: entry.detail,
  info: entry.info,
});

/** 方法补全：检测 `xxx.` 之前最近一次赋值的类名。 */
const methodCompletions = (context: CompletionContext): CompletionResult | null => {
  const word = context.matchBefore(/[\w$]*\.\w*/);
  if (!word) return null;
  const dot = word.from + word.text.indexOf('.');
  const receiver = context.state.sliceDoc(Math.max(0, dot - 64), dot).match(/([\w$]+)\s*$/)?.[1];
  if (!receiver) return null;

  const doc = context.state.doc.toString();
  // 找 `const xxx = new SomeClass(` 的声明
  const declared = new RegExp(`(?:const|let|var)\\s+${receiver}\\s*=\\s*new\\s+(\\w+)`).exec(doc);
  const className = declared?.[1] ?? '';

  const methods = METHODS[className] ?? [];
  if (methods.length === 0) return null;
  return {
    from: dot + 1,
    options: methods.map(toCompletion),
    validFor: /^[\w$]*$/,
  };
};

/** 顶层补全：输入类名或 Tracer/Layout 时提示。 */
const topLevelCompletions = (context: CompletionContext): CompletionResult | null => {
  const word = context.matchBefore(/[\w$]{1,}/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  return {
    from: word.from,
    options: TRACER_CLASSES.map(toCompletion),
    validFor: /^[\w$]*$/,
  };
};

export const tracerCompletions = (context: CompletionContext): CompletionResult | null =>
  methodCompletions(context) ?? topLevelCompletions(context);
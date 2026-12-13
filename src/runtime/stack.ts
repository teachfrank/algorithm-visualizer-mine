/**
 * 行号推断：从调用栈里找到「用户代码 usercode.js」那一帧。
 *
 * 为什么以字符串解析为主：很多运行时（含 Vitest、部分打包器）
 * 会覆盖或链式包装 `Error.prepareStackTrace`，
 * 让我们拿到的帧数组变成空数组；而 `error.stack` 的字符串形式始终可靠。
 *
 * 用户代码由 runner.worker 用 `//# sourceURL=usercode.js` 命名，
 * 所以栈里会出现 `at eval (usercode.js:12:8)` 这样的行。
 */

export const USER_CODE_MARKER = 'usercode.js';

const STACK_LINE = /\(\s*([^)]*?)(\d+):(\d+)\s*\)|(?:at\s+|^)\s*(\S*?):(\d+):(\d+)$/;

/**
 * 解析 V8 风格栈字符串，返回用户代码第一个匹配帧的 0-based 行号。
 * 支持三种常见形态：
 *   at fn (usercode.js:12:8)
 *   at usercode.js:12:8
 *   at eval (blob:http://localhost/uuid:12:8)   ← Worker/Function 场景
 */
export const parseV8Stack = (stack: string): number | undefined => {
  for (const rawLine of stack.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('at ')) continue;
    if (!line.includes(USER_CODE_MARKER)) continue;

    const match = STACK_LINE.exec(line);
    if (!match) continue;
    const lineNo = Number(match[2] ?? match[5]);
    if (Number.isFinite(lineNo) && lineNo > 0) return lineNo - 1;
  }
  return undefined;
};

/** 返回 0-based 行号；无法推断时返回 undefined（绝不抛错）。 */
export const inferCallerLine = (): number | undefined => {
  try {
    // 栈深度有限即可，避免用户代码很深时拖慢每帧
    const ErrorCtor = Error as unknown as { stackTraceLimit?: number };
    if (typeof ErrorCtor.stackTraceLimit === 'number') {
      ErrorCtor.stackTraceLimit = Math.max(ErrorCtor.stackTraceLimit, 50);
    }
    const stack = new Error().stack;
    if (typeof stack !== 'string') return undefined;
    return parseV8Stack(stack);
  } catch {
    return undefined;
  }
};
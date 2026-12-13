/**
 * 行号推断：利用 V8 Stack Trace API 找到用户代码的当前执行行。
 *
 * 用户代码会被编译器包装进 `usercode.js`（行号一一对应），
 * 所以只要在调用栈里找到文件名含该标记的帧，就是调用 delay 的那一行。
 * 非 V8 环境会走字符串解析兜底，再不行就不显示行高亮。
 */

export const USER_CODE_MARKER = 'usercode.js';

interface V8StackFrame {
  getFileName(): string | null;
  getLineNumber(): number | null;
}

type V8ErrorConstructor = ErrorConstructor & {
  prepareStackTrace?: (error: Error, frames: V8StackFrame[]) => unknown;
  stackTraceLimit: number;
  captureStackTrace?: (target: object, constructorOpt?: unknown) => void;
};

const V8Error = Error as V8ErrorConstructor;

const firstUserLine = (stack: string): number | undefined => {
  for (const line of stack.split('\n')) {
    const idx = line.indexOf(USER_CODE_MARKER);
    if (idx === -1) continue;
    const match = /:(\d+):(\d+)/.exec(line.slice(idx + USER_CODE_MARKER.length));
    if (!match) continue;
    const lineNo = Number(match[1]);
    if (Number.isFinite(lineNo)) return Math.max(0, lineNo - 1);
  }
  return undefined;
};

/** 返回 0-based 行号；无法推断时返回 undefined。 */
export const inferCallerLine = (): number | undefined => {
  const original = V8Error.prepareStackTrace;
  let result: number | undefined;
  try {
    V8Error.stackTraceLimit = Math.max(V8Error.stackTraceLimit ?? 0, 20);
    V8Error.prepareStackTrace = (_error: Error, frames: V8StackFrame[]) => {
      for (const frame of frames) {
        const fileName = frame.getFileName();
        if (typeof fileName === 'string' && fileName.includes(USER_CODE_MARKER)) {
          const line = frame.getLineNumber();
          if (typeof line === 'number') result = Math.max(0, line - 1);
          break;
        }
      }
      return frames;
    };

    if (typeof V8Error.captureStackTrace !== 'function') return undefined;
    const holder: { stack?: unknown } = {};
    V8Error.captureStackTrace(holder, inferCallerLine);
    // 访问 .stack 才会触发 prepareStackTrace
    if (result === undefined && typeof holder.stack === 'string') {
      result = firstUserLine(holder.stack);
    }
  } catch {
    result = undefined;
  } finally {
    if (original === undefined) {
      delete V8Error.prepareStackTrace;
    } else {
      V8Error.prepareStackTrace = original;
    }
  }
  return result;
};
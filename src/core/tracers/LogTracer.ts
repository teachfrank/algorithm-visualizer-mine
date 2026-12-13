import { Tracer } from './Tracer';

/**
 * LogTracer：控制台。
 *
 * 注意「帧」语义：delay 之前的输出属于当前帧，所以日志是**累积**的，
 * 而不是每帧清空。reset() 才清空。
 */
export class LogTracer extends Tracer {
  lines: string[] = [];

  println(message: string): void {
    this.lines.push(message);
    this.touch();
  }

  /** 追加到当前最后一行（没有则新建一行）。 */
  print(message: string): void {
    if (this.lines.length === 0) this.lines.push(message);
    else this.lines[this.lines.length - 1] += message;
    this.touch();
  }

  reset(): void {
    this.lines = [];
    this.touch();
  }
}
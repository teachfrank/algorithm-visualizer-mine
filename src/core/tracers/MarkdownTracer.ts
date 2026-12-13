import { Tracer } from './Tracer';

/** MarkdownTracer：显示一段 markdown 文本（用来放题目描述、说明等）。 */
export class MarkdownTracer extends Tracer {
  content = '';

  set(markdown: string): void {
    this.content = markdown;
    this.touch();
  }

  reset(): void {
    this.content = '';
    this.touch();
  }
}
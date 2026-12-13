import type { TraceObject } from '@/core/interpreter/types';

export interface RendererProps {
  object: TraceObject;
}

export type RendererComponent = React.ComponentType<RendererProps>;
export interface ToolEvent {
  tool: string;
  outcome: 'success' | 'error';
  durationMs: number;
}

/** Only names, durations and outcomes; never arguments, results or credentials. */
export function emitToolEvent(
  observer: ((event: ToolEvent) => void) | undefined,
  event: ToolEvent,
) {
  try {
    observer?.(event);
  } catch {
    // Observability must not change tool outcomes.
  }
}

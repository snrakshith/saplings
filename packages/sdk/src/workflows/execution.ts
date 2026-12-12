/** Use the SDK automation/worker runtime instead of a second in-memory job queue. */
export { Automation } from './automation.js';
export { JobService } from './jobs.js';
export { WorkerRuntime } from './worker.js';
export type { JobHandler, WorkerSettings } from './worker.js';
/** Admission gate for a host that is draining; existing jobs must be drained by its worker. */
export class ExecutionAdmission {
  private accepting = true;
  drain() {
    this.accepting = false;
  }
  get isAccepting() {
    return this.accepting;
  }
  assertAccepting() {
    if (!this.accepting) throw new Error('Queue draining');
  }
}

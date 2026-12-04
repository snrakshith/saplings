import {
  deploymentKey,
  type DeploymentActor,
  type DeploymentTarget,
} from './lifecycle.js';
import { inspectDeploymentInventory, type DriftObservation } from './operations.js';

type Inspector = Parameters<typeof inspectDeploymentInventory>[0];

export interface DriftMonitorOptions {
  controller: Inspector;
  actor: DeploymentActor;
  targets: readonly DeploymentTarget[];
  intervalMs: number;
  record(observation: DriftObservation, observedAt: string): void | Promise<void>;
  onError?: () => void;
}

/** Single-host read-only monitor. Each sweep completes before another can start. */
export function createDriftMonitor(options: DriftMonitorOptions) {
  const targets = options.targets.map((target) => ({ ...target }));
  const keys = targets.map(deploymentKey);
  if (
    !keys.length ||
    keys.length > 100 ||
    new Set(keys).size !== keys.length ||
    !Number.isSafeInteger(options.intervalMs) ||
    options.intervalMs < 60_000 ||
    options.intervalMs > 86_400_000
  )
    throw Error('Invalid drift monitor configuration');
  let active: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  function runOnce() {
    if (!active) {
      active = (async () => {
        const observations = await inspectDeploymentInventory(
          options.controller,
          options.actor,
          targets,
        );
        const observedAt = new Date().toISOString();
        for (const observation of observations) await options.record(observation, observedAt);
      })().finally(() => {
        active = undefined;
      });
    }
    return active;
  }
  async function tick() {
    try {
      await runOnce();
    } catch {
      try {
        options.onError?.();
      } catch {
        // Never break scheduling because an error callback failed.
      }
    } finally {
      if (running) timer = setTimeout(() => void tick(), options.intervalMs);
    }
  }
  return {
    runOnce,
    start() {
      if (running) return;
      running = true;
      timer = setTimeout(() => void tick(), 0);
    },
    async stop() {
      running = false;
      clearTimeout(timer);
      await active?.catch(() => undefined);
    },
  };
}

import type { IncomingMessage, ServerResponse } from 'node:http';
import { boundedInteger } from '../reliability/budget.js';
import { disableCompression } from '../response/compression.js';
import type { Request } from '../core/contracts.js';

export type SseEndReason = 'closed' | 'backpressure' | 'cancelled' | 'delivery';
export interface SseOptions {
  heartbeatMs?: number;
  maxFrameBytes?: number;
  maxBufferedBytes?: number;
  signal?: AbortSignal;
  onEnd?: (reason: SseEndReason) => void;
}
/** Transport only: callers own verified identity, channel, replay cursor and subscription cleanup. */
export function createSseTransport(
  req: IncomingMessage,
  res: ServerResponse,
  options: SseOptions = {},
) {
  const heartbeatMs = boundedInteger(options.heartbeatMs ?? 15000, 300000, 'SSE heartbeat');
  const maxFrame = boundedInteger(
    options.maxFrameBytes ?? 131072,
    4 * 1024 * 1024,
    'SSE frame size',
  );
  const maxBuffered = boundedInteger(
    options.maxBufferedBytes ?? 1024 * 1024,
    16 * 1024 * 1024,
    'SSE buffer',
  );
  if (maxFrame > maxBuffered) throw new TypeError('SSE frame exceeds buffer');
  const signal = options.signal,
    onEnd = options.onEnd;
  let started = false,
    closed = false,
    timer: ReturnType<typeof setInterval> | undefined;
  disableCompression(req as Request, res, () => {});
  const close = (reason: SseEndReason = 'closed', endResponse = true) => {
    if (closed) return;
    closed = true;
    if (timer) clearInterval(timer);
    res.removeListener('finish', disconnect);
    res.removeListener('close', disconnect);
    res.removeListener('error', disconnect);
    req.removeListener('aborted', disconnect);
    signal?.removeEventListener('abort', cancel);
    if (endResponse && !res.writableEnded && !res.destroyed) {
      if (reason === 'backpressure' || reason === 'delivery') res.destroy();
      else res.end();
    }
    try {
      onEnd?.(reason);
    } catch {}
  };
  const disconnect = () => close('closed', false),
    cancel = () => close('cancelled');
  res.once('finish', disconnect);
  res.once('close', disconnect);
  res.once('error', disconnect);
  req.once('aborted', disconnect);
  signal?.addEventListener('abort', cancel, { once: true });
  if (req.aborted || res.destroyed || res.writableEnded) disconnect();
  else if (signal?.aborted) cancel();
  const write = (frame: string) => {
    if (closed || !started) return false;
    const bytes = Buffer.byteLength(frame);
    if (bytes > maxFrame || res.writableLength + bytes > maxBuffered) {
      close('backpressure');
      return false;
    }
    try {
      res.write(frame);
      return true;
    } catch {
      close('delivery');
      return false;
    }
  };
  return Object.freeze({
    get closed() {
      return closed;
    },
    start() {
      if (closed || started || res.headersSent) return false;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
        Connection: 'keep-alive',
      });
      res.flushHeaders();
      started = true;
      if (!write(': connected\n\n')) return false;
      timer = setInterval(() => write(': heartbeat\n\n'), heartbeatMs);
      timer.unref();
      return true;
    },
    send(event: { id: string; event?: string; data: unknown }) {
      if (
        !/^[A-Za-z0-9._:-]{1,128}$/.test(event.id) ||
        (event.event !== undefined && !/^[A-Za-z0-9._:-]{1,64}$/.test(event.event))
      ) {
        close('delivery');
        return false;
      }
      let data: string | undefined;
      try {
        data = JSON.stringify(event.data);
      } catch {
        close('delivery');
        return false;
      }
      if (data === undefined) {
        close('delivery');
        return false;
      }
      return write(
        'id: ' + event.id + '\nevent: ' + (event.event ?? 'message') + '\ndata: ' + data + '\n\n',
      );
    },
    close,
  });
}

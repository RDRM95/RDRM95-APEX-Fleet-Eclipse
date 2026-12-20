/// <reference lib="webworker" />
import { SimWorkerCore, transferables, type FromWorker, type ToWorker } from './simWorkerCore';
import { TickStream, type StreamMessage } from './tickStream';

const core = new SimWorkerCore();
let stream: TickStream | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

// A nested zero-delay timer is clamped to several milliseconds. Post one
// task when already behind so the worker can catch up and still yield for
// orders, pause and visibility changes between ticks.
const continuation = new MessageChannel();
let queued = false;
continuation.port1.onmessage = () => {
  if (!queued) return;
  queued = false;
  wake();
};

function send(answer?: FromWorker): void {
  if (answer) (self as DedicatedWorkerGlobalScope).postMessage(answer, transferables(answer));
}

function wake(): void {
  if (!stream) return;
  send(stream.poll(performance.now()));
  const delay = stream.delay(performance.now());
  timer = undefined;
  if (delay === 0) {
    if (!queued) continuation.port2.postMessage(0);
    queued = true;
  } else {
    queued = false;
    if (delay !== undefined) timer = setTimeout(wake, delay);
  }
}

self.onmessage = (event: MessageEvent<ToWorker | StreamMessage>) => {
  const message = event.data;
  if (message.type === 'stream') stream ??= new TickStream(core, performance.now());
  if (stream) {
    if (timer !== undefined) clearTimeout(timer);
    stream.receive(message, performance.now());
    wake();
  } else if (message.type !== 'consumed' && message.type !== 'stream') {
    send(core.handle(message));
  }
};

# BullMQ adapter

Use BullMQ with an application-managed Redis or Valkey connection. The adapter provides a publisher and a processor helper; it does not replace the Saplings SDK worker.

```bash
npm install @saplings/adapters bullmq
```

```ts
import { Queue, Worker } from 'bullmq';
import { createBullMqPublisher, createBullMqProcessor } from '@saplings/adapters/queues/bullmq';
const connection = { host: 'localhost', port: 6379 };
const queue = new Queue('reports', { connection });
const worker = new Worker('reports', createBullMqProcessor(async (message) => {
  console.log(message.type, message.payload);
}), { connection });
await createBullMqPublisher(queue).publish({ id: 'report_123', type: 'report.generate', payload: { id: '123' } });
// At shutdown: await worker.close(); await queue.close();
```

IDs and types are validated. BullMQ job ID deduplication depends on retained jobs, and successful publishing is not a transactional outbox. Define retry, idempotency, tenant isolation, credentials and shutdown policy for your application.

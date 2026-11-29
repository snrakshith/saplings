# RabbitMQ adapter

Publish using an amqplib confirm channel and consume with manual acknowledgements. The host owns connection setup, durable queues, access policies and lifecycle.

```bash
npm install @saplings/adapters amqplib
npm install --save-dev @types/amqplib
```

```ts
import amqp from 'amqplib';
import { createRabbitMqPublisher, startRabbitMqConsumer } from '@saplings/adapters/queues/rabbitmq';
const connection = await amqp.connect('amqp://localhost');
const channel = await connection.createConfirmChannel();
await channel.assertQueue('reports', { durable: true });
const stop = await startRabbitMqConsumer(channel, 'reports', async (message) => {
  console.log(message.type, message.payload);
}, (error) => console.error('Queue error', error));
await createRabbitMqPublisher(channel, 'reports').publish({ id: 'report_123', type: 'report.generate', payload: { id: '123' } });
// At shutdown: await stop(); drain in-flight handlers; await channel.close(); await connection.close();
```

Successful handlers are acknowledged. Failed and malformed messages are rejected without requeue; configure a dead-letter exchange. Publisher confirms do not guarantee exactly-once delivery; `messageId` does not deduplicate. Use idempotent consumers, a transactional outbox where required, TLS, access controls and monitoring.

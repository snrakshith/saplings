import { loadConfig } from '../app/config.ts';
import { connectMongo } from '../db/mongo.ts';
const config = loadConfig(process.env);
const command = process.argv[2];
if (command !== 'provision' && command !== 'resume') throw new Error('Use provision or resume; set tenant via environment');
const { client, repositories } = await connectMongo(config.uri, config.database);
try {
  await repositories.transaction(async () => {
    if (command === 'provision') await repositories.identity.bootstrap(config.tenantId, config.email, config.password);
    else await repositories.identity.resume(config.tenantId);
  });
  console.log('Tenant operation complete:', command, config.tenantId);
} finally { await client.close(); }

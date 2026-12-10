import 'dotenv/config';
import http from 'http';

import app from './app.js';
import connectDB from './config/db.js';

const PORT = Number(process.env.PORT || 5000);

const startServer = async () => {
  // Never expose the original fallback signing secret through the shared gateway.
  if (process.env.LOKI_INTERNAL === '1' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
    throw new Error('Web Builder requires a dedicated JWT_SECRET of at least 32 characters when run through Loki');
  }
  await connectDB();

  const server = http.createServer(app);

  server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});

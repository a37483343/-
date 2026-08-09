import { buildBusinessApp } from './app.js';
import { loadBusinessServerConfig } from './config.js';

const config = loadBusinessServerConfig();
const app = await buildBusinessApp({ config });

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}

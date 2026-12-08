import { createApp } from './app.js';
import { getConfig } from './config.js';

const config = getConfig();
const { app, geminiService } = createApp();

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `[Lost & Found Detective] Listening on http://0.0.0.0:${config.port} ` +
      `(AI mode: ${geminiService.isLiveEnabled() ? 'Gemini 2.5 Flash' : 'Heuristic Fallback'})`,
  );
});

function shutdown(signal) {
  console.log(`[Lost & Found Detective] Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

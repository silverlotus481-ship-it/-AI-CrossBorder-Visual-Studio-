import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { GENERATED_DIR, MASKS_DIR, UPLOADS_DIR } from './db.js';
import { apiRouter } from './routes/api.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '35mb' }));
app.use(express.urlencoded({ extended: true, limit: '35mb' }));

// Static media storage
app.use('/storage/uploads', express.static(UPLOADS_DIR));
app.use('/storage/generated', express.static(GENERATED_DIR));
app.use('/storage/masks', express.static(MASKS_DIR));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// REST API
app.use('/api', apiRouter);

// Production frontend serving
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/storage/')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Global error handler
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('[Server Error]', err);
    res.status(500).json({ error: err.message || '服务器内部错误' });
  }
);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 CrossBorder Visual Studio API running at http://localhost:${PORT}`);
});

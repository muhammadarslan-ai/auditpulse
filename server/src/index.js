require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const AppDataSource = require('./config/data-source');

// Validate required env vars (fail fast for core DB & JWT; require APP_URL in production)
const isProd = process.env.NODE_ENV === 'production';
const required = isProd ? ['DATABASE_URL', 'JWT_SECRET', 'APP_URL'] : ['DATABASE_URL', 'JWT_SECRET'];
const missing = required.filter(k => !process.env[k]);
if (missing.length > 0) {
  console.error('❌ Missing required environment variables:', missing.join(', '));
  process.exit(1);
}
if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
  console.warn('⚠️  JWT_SECRET is shorter than 32 characters; use a strong random secret in production.');
}
const optionalIntegrations = [
  { key: 'GEMINI_API_KEY', feature: 'Gemini AI features' },
  { key: 'EMAIL_USER', feature: 'Email notifications' },
  { key: 'EMAIL_PASS', feature: 'Email notifications' },
];
const missingOptional = optionalIntegrations.filter(i => !process.env[i.key]);
if (missingOptional.length > 0) {
  console.warn(
    '⚠️  Optional environment variables not set:',
    missingOptional.map(i => `${i.key} (${i.feature})`).join(', ')
  );
}

const app = express();

// Trust first reverse proxy (Render, Railway, Nginx, Fly.io) so rate limits use real client IPs
app.set('trust proxy', 1);

// Parse & normalize allowed CORS origins (strip trailing slashes; support comma-separated list)
const parseOrigins = (raw) =>
  String(raw || '')
    .split(',')
    .map(s => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const allowedOrigins = parseOrigins(process.env.APP_URL || (isProd ? '' : 'http://localhost:5173'));

// Security
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser requests (health checks, curl, server-to-server) with no Origin header
    if (!origin) return callback(null, true);
    const normalized = origin.replace(/\/+$/, '');
    if (allowedOrigins.includes(normalized)) return callback(null, true);
    return callback(new Error(`CORS origin not allowed: ${origin}`));
  },
  credentials: true,
  exposedHeaders: ['Content-Disposition'],
}));

// Auth rate limiter
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: { success: false, error: { code: 'RATE_LIMIT', message: 'Too many requests' } } });

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Authenticated, authorized download handler for uploaded files (replaces public static hosting)
const fs = require('fs');
const { requireAuth } = require('./middleware/auth');

const ALLOWED_UPLOAD_FOLDERS = new Set(['audit-documents', 'capa-evidence']);

const resolveUploadsBase = () => {
  const configured = process.env.UPLOAD_DIR;
  if (!configured) return path.resolve(__dirname, '../uploads');
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(__dirname, '..', configured);
};

app.get('/uploads/:folder/:filename', requireAuth, async (req, res, next) => {
  try {
    const { folder, filename } = req.params;
    if (!ALLOWED_UPLOAD_FOLDERS.has(folder)) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'File not found' } });
    }
    const safeName = path.basename(filename);
    if (safeName.startsWith('.')) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'File not found' } });
    }
    const uploadsRoot = path.resolve(resolveUploadsBase(), folder);
    const resolved = path.resolve(uploadsRoot, safeName);
    if (!resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'File not found' } });
    }

    const suffix = `/${folder}/${safeName}`;
    let downloadName = safeName;

    if (folder === 'audit-documents') {
      const rec = await AppDataSource.query(
        `SELECT ad.file_name, a.auditor_id, a.department_id
         FROM audit_documents ad JOIN audits a ON ad.audit_id = a.id
         WHERE RIGHT(REPLACE(ad.file_path, '\\', '/'), LENGTH($1)) = $1 LIMIT 1`,
        [suffix]
      );
      if (!rec[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'File not found' } });
      const row = rec[0];
      const allowed =
        req.user.role === 'admin' ||
        (req.user.role === 'auditor' && row.auditor_id === req.user.id) ||
        (req.user.role === 'manager' && row.department_id === req.user.department_id);
      if (!allowed) return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
      downloadName = row.file_name;
    } else {
      const rec = await AppDataSource.query(
        `SELECT ce.file_name, c.assigned_to, c.created_by, c.finding_id, a.department_id, a.auditor_id
         FROM capa_evidence ce
         JOIN capas c ON ce.capa_id = c.id
         LEFT JOIN findings f ON c.finding_id = f.id
         LEFT JOIN audits a ON f.audit_id = a.id
         WHERE RIGHT(REPLACE(ce.file_path, '\\', '/'), LENGTH($1)) = $1 LIMIT 1`,
        [suffix]
      );
      if (!rec[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'File not found' } });
      const row = rec[0];
      const allowed =
        req.user.role === 'admin' ||
        (req.user.role === 'employee' && row.assigned_to === req.user.id) ||
        (req.user.role === 'manager' && (row.department_id === req.user.department_id || (!row.finding_id && row.created_by === req.user.id))) ||
        (req.user.role === 'auditor' && row.auditor_id === req.user.id);
      if (!allowed) return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied' } });
      downloadName = row.file_name;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Allow dot-segments in parent app path (e.g. .gemini); safeName already rejects dotfiles
    res.download(resolved, downloadName, { dotfiles: 'allow' });
  } catch (err) {
    next(err);
  }
});

// Health check
app.get('/api/v1/health', (req, res) => {
  res.json({ success: true, message: 'Audit CAPA System API is running', timestamp: new Date().toISOString() });
});

// Routes
app.use('/api/v1/auth', authLimiter, require('./routes/auth.routes'));
app.use('/api/v1/users', require('./routes/users.routes'));
app.use('/api/v1/departments', require('./routes/departments.routes'));
app.use('/api/v1/templates', require('./routes/templates.routes'));
app.use('/api/v1/audits', require('./routes/audits.routes'));
app.use('/api/v1/findings', require('./routes/findings.routes'));
app.use('/api/v1/capas', require('./routes/capas.routes'));
app.use('/api/v1/ai', require('./routes/ai.routes'));
app.use('/api/v1/dashboard', require('./routes/dashboard.routes'));
app.use('/api/v1/notifications', require('./routes/notifications.routes'));
app.use('/api/v1/export', require('./routes/export.routes'));

// 404
app.use((req, res) => {
  res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` } });
});

// Global error handler
app.use(require('./middleware/errorHandler'));

const PORT = process.env.PORT || 3001;
const HOST = '0.0.0.0';

async function start() {
  try {
    await AppDataSource.initialize();
    console.log('✅ TypeORM DataSource initialized');
  } catch (err) {
    console.error('❌ TypeORM initialization failed:', err.message);
    process.exit(1);
  }

  app.listen(PORT, HOST, () => {
    console.log(`🚀 Server listening on ${HOST}:${PORT} (${process.env.NODE_ENV || 'development'})`);
    console.log(`📡 API base path: /api/v1`);
    console.log(`🔒 Allowed CORS origins: ${allowedOrigins.join(', ') || '(none)'}`);

    // Start cron jobs
    try {
      require('./services/cron.service').startCronJobs();
    } catch (e) {
      console.error('Cron startup error:', e.message);
    }
  });
}

start();

module.exports = app;

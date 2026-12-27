/**
 * BizAI — AI Business Assistant Backend
 * Express API Server
 */
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const migrations = require('./db/migrate');

// Import routes
const authRoutes = require('./routes/auth');
const businessRoutes = require('./routes/business');
const productsRoutes = require('./routes/products');
const faqsRoutes = require('./routes/faqs');
const policiesRoutes = require('./routes/policies');
const knowledgeRoutes = require('./routes/knowledge');
const conversationsRoutes = require('./routes/conversations');
const customersRoutes = require('./routes/customers');
const leadsRoutes = require('./routes/leads');
const appointmentsRoutes = require('./routes/appointments');
const analyticsRoutes = require('./routes/analytics');
const aiRoutes = require('./routes/ai');
const publicRoutes = require('./routes/public');
const integrationsRoutes = require('./routes/integrations');

const app = express();

// Decides whose address req.ip is, which the rate and AI limits rely on.
app.set('trust proxy', config.trustProxyHops);

// Ensure uploads folder exists
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// ── Middlewares ──────────────────────────────────
app.use(cors({
  origin: true, // Allow frontend dev & prod
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Business-Id'],
}));

app.use(express.json({
  limit: '10mb',
  // Meta signs the raw bytes, so keep them for signature verification.
  verify: (req, res, buf) => {
    if (req.originalUrl.startsWith('/api/integrations/whatsapp/webhook')) req.rawBody = buf;
  },
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static uploads serving
app.use('/uploads', express.static(uploadsDir));

// Request logger for development
if (config.nodeEnv === 'development') {
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      if (!req.path.startsWith('/uploads')) {
        console.log(`[${req.method}] ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`);
      }
    });
    next();
  });
}

// ── Health Check ─────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'BizAI API (Express)',
    version: '1.0.0',
    environment: config.nodeEnv,
  });
});

// ── API Routes ───────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/business', businessRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/faqs', faqsRoutes);
app.use('/api/policies', policiesRoutes);
app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/appointments', appointmentsRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/integrations', integrationsRoutes);

// Static frontend assets (Vite build output)
const frontendDir = config.frontendDist;
app.use(express.static(frontendDir));

// ── 404 Handler for API ───────────────────────────
app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Fallback for SPA routing (e.g. /c/:slug, /chat, etc.)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  const indexPath = path.join(frontendDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  next();
});

// ── Error Handling Middleware ────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);

  // Payload too large
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'File or payload too large' });
  }

  // Multer errors
  if (err.name === 'MulterError') {
    return res.status(400).json({ success: false, error: `Upload error: ${err.message}` });
  }

  const statusCode = err.status || err.statusCode || 500;
  const message = config.nodeEnv === 'production' && statusCode === 500
    ? 'Internal server error. Please try again later.'
    : err.message || 'An unexpected error occurred';

  res.status(statusCode).json({
    success: false,
    error: message,
    ...(config.nodeEnv === 'development' && { stack: err.stack }),
  });
});

// ── Start Server ─────────────────────────────────
let server;
if (require.main === module) {
  server = app.listen(config.port, () => {
    console.log(`\n🚀 BizAI Backend (Express) running on http://localhost:${config.port}`);
    console.log(`📡 Health check: http://localhost:${config.port}/api/health`);
    console.log(`🌍 Environment: ${config.nodeEnv}`);
    migrations.status()
      .then(({ pending }) => {
        if (pending.length) console.warn(`⚠️  ${pending.length} database migration(s) pending. Run: npm run migrate`);
      })
      .catch(() => console.warn('⚠️  Could not check database migrations'));
    console.log(config.llmApiKey
      ? `🤖 AI: enabled (${config.llmModel})`
      : '🤖 AI: disabled. Set LLM_API_KEY to enable replies.');
  });

  // Graceful shutdown
  const shutdown = (signal) => {
    console.log(`\n🛑 Received ${signal}. Shutting down gracefully...`);
    server.close(() => {
      console.log('✅ HTTP server closed.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;

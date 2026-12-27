require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  // Database
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:root@localhost:5432/bizai',

  // JWT
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  jwtExpirationHours: 24,

  // LLM
  llmApiKey: process.env.LLM_API_KEY || '',
  llmModel: process.env.LLM_MODEL || 'gemini-2.0-flash',

  // CORS
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',

  // Rate limiting
  aiRateLimitPerMinute: parseInt(process.env.AI_RATE_LIMIT_PER_MINUTE || '20', 10),

  // File uploads
  maxFileSize: 16 * 1024 * 1024, // 16MB
  allowedFileTypes: ['pdf', 'txt', 'docx', 'png', 'jpg', 'jpeg'],
  uploadDir: require('path').join(__dirname, '..', 'uploads'),
};

module.exports = config;

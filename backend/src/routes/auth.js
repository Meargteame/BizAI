const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const config = require('../config');
const db = require('../db/connection');
const { authenticate } = require('../middleware/auth');
const { handleValidation } = require('../middleware/validate');

const router = express.Router();

// Slows password guessing. Only failed attempts count, per account and address.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${req.ip}|${String(req.body.email).toLowerCase()}`,
  message: { success: false, error: 'Too many failed login attempts. Please try again in 15 minutes.' },
});

// ── POST /api/auth/register ──────────────────────
router.post('/register', [
  body('name')
    .trim()
    .notEmpty().withMessage('Name is required')
    .isLength({ min: 2, max: 100 }).withMessage('Name must be between 2 and 100 characters'),
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please enter a valid email address')
    .normalizeEmail(),
  body('password')
    .notEmpty().withMessage('Password is required')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  handleValidation,
], async (req, res) => {
  try {
    const { name, email, password } = req.body;

    const existing = await db('users').where({ email: email.toLowerCase() }).first();
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const [user] = await db('users')
      .insert({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        password_hash: passwordHash,
      })
      .returning(['id', 'name', 'email', 'created_at']);

    const token = jwt.sign({ userId: user.id }, config.jwtSecret, {
      expiresIn: `${config.jwtExpirationHours}h`,
    });

    return res.status(201).json({
      success: true,
      data: { user: { id: user.id, name: user.name, email: user.email, created_at: user.created_at }, token },
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
  }
});

// ── POST /api/auth/login ─────────────────────────
router.post('/login', [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Please enter a valid email address')
    .normalizeEmail(), // must match registration, or some owners can never sign back in
  body('password')
    .notEmpty().withMessage('Password is required'),
  handleValidation,
], loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await db('users').where({ email: email.toLowerCase().trim() }).first();
    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid email or password' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ success: false, error: 'Invalid email or password' });
    }

    const token = jwt.sign({ userId: user.id }, config.jwtSecret, {
      expiresIn: `${config.jwtExpirationHours}h`,
    });

    // Check if user has a business
    const membership = await db('business_members').where({ user_id: user.id }).first();

    return res.json({
      success: true,
      data: {
        user: { id: user.id, name: user.name, email: user.email, created_at: user.created_at },
        token,
        hasBusiness: !!membership,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
  }
});

// ── GET /api/auth/me ─────────────────────────────
router.get('/me', authenticate, async (req, res) => {
  try {
    const membership = await db('business_members').where({ user_id: req.userId }).first();
    let business = null;
    if (membership) {
      business = await db('businesses').where({ id: membership.business_id }).first();
    }

    return res.json({
      success: true,
      data: {
        user: { id: req.user.id, name: req.user.name, email: req.user.email, created_at: req.user.created_at },
        business: business || null,
        hasBusiness: !!business,
      },
    });
  } catch (err) {
    console.error('Me error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/auth/account ────────────────────────
router.put('/account', authenticate, [
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 100 }).withMessage('Name must be between 2 and 100 characters'),
  body('email')
    .optional()
    .trim()
    .isEmail().withMessage('Please enter a valid email address')
    .normalizeEmail(),
  body('newPassword')
    .optional()
    .isLength({ min: 8 }).withMessage('New password must be at least 8 characters'),
  handleValidation,
], async (req, res) => {
  try {
    const { name, email, currentPassword, newPassword } = req.body;
    const updates = {};

    if (name) updates.name = name.trim();
    if (email) {
      const existing = await db('users').where({ email: email.toLowerCase() }).whereNot({ id: req.userId }).first();
      if (existing) {
        return res.status(409).json({ success: false, error: 'Email already in use' });
      }
      updates.email = email.toLowerCase().trim();
    }

    if (newPassword) {
      if (!currentPassword) {
        return res.status(422).json({ success: false, error: 'Current password is required to change password' });
      }
      const valid = await bcrypt.compare(currentPassword, req.user.password_hash);
      if (!valid) {
        return res.status(401).json({ success: false, error: 'Current password is incorrect' });
      }
      updates.password_hash = await bcrypt.hash(newPassword, 12);
    }

    if (Object.keys(updates).length > 0) {
      updates.updated_at = new Date();
      await db('users').where({ id: req.userId }).update(updates);
    }

    const user = await db('users').where({ id: req.userId }).first();
    return res.json({
      success: true,
      data: { id: user.id, name: user.name, email: user.email },
    });
  } catch (err) {
    console.error('Account update error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;

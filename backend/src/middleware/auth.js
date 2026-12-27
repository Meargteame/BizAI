const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db/connection');

/**
 * Authenticate JWT token from Authorization header.
 * Attaches req.user (user row) and req.userId.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });

    const user = await db('users').where({ id: decoded.userId }).first();
    if (!user) {
      return res.status(401).json({ success: false, error: 'User not found' });
    }

    // A password reset signs out every session that was open before it
    if (user.sessions_valid_from && decoded.iat < Math.floor(user.sessions_valid_from / 1000)) {
      return res.status(401).json({ success: false, error: 'Please sign in again' });
    }

    req.user = user;
    req.userId = user.id;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, error: 'Token expired' });
    }
    return res.status(401).json({ success: false, error: 'Invalid token' });
  }
}

/**
 * Resolve the current user's business.
 * Must be used AFTER authenticate.
 * Attaches req.business and req.businessId.
 */
async function resolveBusiness(req, res, next) {
  try {
    const membership = await db('business_members')
      .where({ user_id: req.userId })
      .first();

    if (!membership) {
      return res.status(404).json({ success: false, error: 'No business found. Please complete onboarding.' });
    }

    const business = await db('businesses').where({ id: membership.business_id }).first();
    if (!business) {
      return res.status(404).json({ success: false, error: 'Business not found' });
    }

    req.business = business;
    req.businessId = business.id;
    req.memberRole = membership.role;
    next();
  } catch (err) {
    console.error('resolveBusiness error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
}

module.exports = { authenticate, resolveBusiness };

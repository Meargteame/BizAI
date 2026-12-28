/** What the owner's AI routes share. */
import config from '../config.js';
import db from '../db/connection.js';
import { fail } from '../http.js';
import { activeConversations } from '../lib/activity.js';
import { rateLimit } from '../rateLimit.js';

/** Step: comes before signing in, so that wrong tokens count too. */
export const aiLimit = rateLimit({
  name: 'ai',
  windowMs: 60 * 1000,
  max: config.aiRateLimitPerMinute,
  message: 'Too many AI requests. Please wait a moment.',
});

/** Tells the owner plainly that no AI text was produced, and why. */
export function aiFailure({ status }) {
  if (status === 'disabled') {
    return fail(503, 'The AI assistant is turned off because no API key is configured on the server.', { code: 'ai_disabled' });
  }
  if (status === 'limited') {
    return fail(429, 'Your business has reached its AI limit for today. It resets at midnight.', { code: 'ai_limit' });
  }
  return fail(502, 'The AI service did not respond. Nothing was generated. Please try again in a moment.', { code: 'ai_error' });
}

/**
 * Build data context for analytics-type questions.
 * Avoids calling LLM for questions that can be answered with SQL.
 */
export async function buildDataContext(businessId, message) {
  const lower = message.toLowerCase();
  let context = '';

  // Keywords that suggest data questions
  const dataKeywords = ['how many', 'lead', 'appointment', 'customer', 'today', 'this week', 'follow', 'conversation'];
  const isDataQuestion = dataKeywords.some(k => lower.includes(k));
  if (!isDataQuestion) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  if (lower.includes('lead')) {
    const [{ count: todayLeads }] = await db('leads').where({ business_id: businessId }).where('created_at', '>=', today).count('id as count');
    const [{ count: totalLeads }] = await db('leads').where({ business_id: businessId }).count('id as count');
    const newLeads = await db('leads').where({ business_id: businessId, status: 'new' }).count('id as count');
    context += `Leads today: ${todayLeads}\nTotal leads: ${totalLeads}\nLeads needing follow-up (status: new): ${newLeads[0].count}\n`;
  }

  if (lower.includes('appointment')) {
    const [{ count: upcomingApts }] = await db('appointments')
      .where({ business_id: businessId })
      .where('date', '>=', today.toISOString().split('T')[0])
      .count('id as count');
    context += `Upcoming appointments: ${upcomingApts}\n`;
  }

  if (lower.includes('conversation')) {
    const [{ count: todayConvs }] = await activeConversations(businessId, today).countDistinct('c.id as count');
    context += `Conversations today: ${todayConvs}\n`;
  }

  if (lower.includes('customer')) {
    const [{ count: totalCustomers }] = await db('customers').where({ business_id: businessId }).count('id as count');
    context += `Total customers: ${totalCustomers}\n`;
  }

  return context || null;
}

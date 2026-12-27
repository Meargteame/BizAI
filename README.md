# BizAI — AI Business Assistant SaaS

> **Tagline:** Your AI Business Assistant  
> Tailored for small and medium-sized businesses in Ethiopia and emerging markets.

---

## 🚀 Overview

**BizAI** empowers business owners to give their business information—products, services, prices in Ethiopian Birr (ETB), policies, opening hours, and FAQs—to an AI business assistant. The assistant answers customer inquiries across **Web, Telegram, and WhatsApp**, captures high-intent leads, automates follow-up messages in **Amharic and English**, and schedules appointments.

---

## 🛠️ Tech Stack & Architecture

- **Backend:** Node.js & Express.js (100% pure Express, PostgreSQL with Knex.js)
- **Frontend:** Vanilla CSS & modern ES6 JavaScript Single Page Application (Glassmorphic dark design system, responsive, zero bundler latency)
- **AI Engine:** Google Gemini LLM API integration with automatic context-grounded fallback (answers accurately even before adding an external API key)
- **Database:** PostgreSQL (15 relational tables with UUID keys and cascading relations)

---

## 🌟 Key Features

1. **Business Knowledge Hub**:
   - Business Profile & Hours (Addis Ababa sub-cities, support phone, opening hours)
   - Products & Services Catalog with prices in ETB and stock availability
   - Frequently Asked Questions (delivery zones, Telebirr payment instructions)
   - Business Policies (Same-day delivery in Addis Ababa, return guarantee)
   - Document chunks for grounding the AI

2. **AI Business Assistant Co-Pilot**:
   - Owner interactive chat grounded in live business data
   - Automatic Amharic (አማርኛ) and English language detection and responses
   - 1-Click follow-up message composer with customized tone (Friendly, Professional, Special Offer)
   - Social media & Telegram promo post generator
   - Conversation summarizer

3. **Customer Inquiries & Leads Inbox**:
   - Multi-channel inquiry tracking (Web Widget, Telegram, WhatsApp)
   - Pipeline statuses: `New` 🟡, `Contacted` 🔵, `Converted` 🟢, `Lost` ⚪
   - 1-Click AI follow-up message generator ready to copy and paste to customers

4. **Appointments & Bookings**:
   - Schedule and manage customer tastings, consultations, and visits
   - Status updates: `Pending`, `Confirmed`, `Completed`, `Cancelled`

5. **Live Customer Widget Simulator & Public Link**:
   - Standalone customer view: `http://localhost:3000/c/lucy-coffee`
   - Real-time customer chat in English & Amharic
   - Lead capture form & direct appointment booking

---

## 🏃 Quick Start Guide

### 1. Database Setup & Migration
Make sure PostgreSQL is running on `localhost:5432`, then run:

```bash
cd backend
npm run migrate
```

### 2. Seed Realistic Sample Data
Populate realistic Ethiopian SME demo data (*Lucy Specialty Coffee & Roastery* in Bole Medhanialem):

```bash
npm run seed
```

**Default Demo Credentials:**
- **Email:** `demo@bizai.et`
- **Password:** `Password123!`

### 3. Run Backend & Frontend Server
The Express server serves both the API and the SPA frontend:

```bash
npm start
```

Access the platform:
- **Owner Dashboard & AI Suite:** [http://localhost:3000](http://localhost:3000)
- **Public Customer Assistant Page:** [http://localhost:3000/c/lucy-coffee](http://localhost:3000/c/lucy-coffee)
- **Health Check Endpoint:** [http://localhost:3000/api/health](http://localhost:3000/api/health)

### 4. Run Test Suite
Run the automated end-to-end integration test suite:

```bash
npm test
```

---

## 📡 API Reference Summary

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Service health status |
| `/api/auth/register` | `POST` | Create owner account |
| `/api/auth/login` | `POST` | Authenticate & get JWT |
| `/api/business` | `GET`, `PUT` | Manage business profile & hours |
| `/api/products` | `GET`, `POST`, `PUT`, `DELETE` | Product & service catalog management |
| `/api/faqs` | `GET`, `POST`, `PUT`, `DELETE` | FAQ knowledge management |
| `/api/policies` | `GET`, `POST` | Payment, delivery, & return policies |
| `/api/leads` | `GET`, `POST`, `PUT`, `DELETE` | Leads pipeline management |
| `/api/appointments` | `GET`, `POST`, `PUT`, `DELETE` | Booking & appointment scheduling |
| `/api/ai/chat` | `POST` | Owner AI co-pilot chat |
| `/api/ai/follow-up` | `POST` | Generate grounded follow-up message |
| `/api/ai/generate-promotion`| `POST` | Generate Telegram/Instagram promo |
| `/api/public/business/:slug` | `GET` | Public business profile for customers |
| `/api/public/chat/:slug` | `POST` | Public AI chat & inquiry interaction |
| `/api/public/appointments/:slug`| `POST` | Public customer appointment booking |

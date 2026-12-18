# 🛒 Shiv Samarth Shop

A full-stack MERN online grocery store featuring a customer-facing storefront, an admin management panel, and an integrated **AI layer**.

---

## ✨ Key Features

- **Customer Storefront:** Browse grocery products, manage cart, and place orders seamlessly.
- **Admin Panel:** Manage inventory, products, categories, and customer orders.
- **AI Layer:** Smart AI-powered features integrated via Google Gemini API *(see [AI_FEATURES.md](./AI_FEATURES.md) for full details)*.

---

## 🛠️ Tech Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB (Mongoose)
- **AI Integration:** Google Gemini API

---

## 📂 Project Structure

```text
├── frontend/          # React + Vite + Tailwind client & admin UI
├── backend/           # Node.js, Express & MongoDB REST API
├── AI_FEATURES.md     # AI features, setup, and API documentation
└── README.md          # Project overview and setup guide
```

---

## 🚀 Quick Start

### 1. Prerequisites
Make sure you have the following installed:
- [Node.js](https://nodejs.org/) (v18+ recommended)
- MongoDB (local instance or a MongoDB Atlas connection string)
- A Google Gemini API key

### 2. Environment Configuration
Copy the example environment file inside the `backend` folder and fill in your credentials:

```bash
cp backend/.env.example backend/.env
```

Update `backend/.env` with your MongoDB URI, JWT secret (if applicable), and **`GEMINI_API_KEY`**.

### 3. Install Dependencies & Run
Open two separate terminal windows—one for the backend and one for the frontend.

**Terminal 1 — Backend:**
```bash
cd backend
npm install
npm run dev
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm install
npm run dev
```

---

## 🤖 AI Features & API Documentation

For detailed documentation on the AI features, configuration, prompts, and available API endpoints, check out **[AI_FEATURES.md](./AI_FEATURES.md)**.

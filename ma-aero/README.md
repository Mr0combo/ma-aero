# MA AERO — Aviation Parts & Quote Management System

A full-stack web application for **MA AERO CO.** featuring a public marketing & aviation parts catalog website, optional customer/admin authentication, quote request submission with email notifications, and an Admin Data Dashboard backed by SQLite (`quotes.db`).

---

## Features

- **Public Website (No Login Required):**
  - **Home (`index.html`), About (`about.html`), Services (`services.html`):** Company overview, service capabilities slider, and airline trust showcase.
  - **Live Parts Catalog (`parts.html`):** Searches and filters aviation spare parts loaded dynamically from the SQLite `parts` table, with one-click **"Request Quote"** pre-fill.
  - **Quote Request (`contact.html`):** Guests or signed-in users can submit quote requests stored directly in `quotes.db` (and optionally emailed via Nodemailer SMTP).
- **Optional Account Portal (`login.html`):**
  - Users can browse and submit quotes as guests, or optionally sign in / register.
  - **Customer View (`my-quotes.html`):** Logged-in customers can view their submitted quote history and current status (`new`, `quoted`, `approved`, `closed`).
- **Admin Dashboard (`admin.html`):**
  - View summary KPIs (Total Quotes, Pending Quotes, Parts Count, Registered Users).
  - Manage all quote requests (filter by status, update status, delete).
  - Manage aviation parts inventory (add new parts, delete parts).
  - View registered accounts.

---

## Tech Stack

- **Front-End:** HTML5, CSS3, Vanilla JavaScript
- **Back-End:** Node.js, Express 5, Nodemailer, Dotenv
- **Database:** SQLite (`node:sqlite` built-in `DatabaseSync`) stored in `quotes.db`

---

## Database Schema (`quotes.db`)

1. **`users`** — Stores registered customers and admin accounts (`id`, `name`, `email`, `password_hash`, `company`, `role`, `created_at`).
2. **`parts`** — Stores aviation parts inventory (`id`, `part_number`, `description`, `category`, `condition`, `stock_qty`, `unit_price`, `created_at`).
3. **`quotes`** — Stores quote requests linked via foreign keys to `users(id)` and `parts(id)` (`id`, `user_id`, `part_id`, `name`, `email`, `company`, `phone`, `request_type`, `part_number`, `quantity`, `part_description`, `notes`, `status`, `created_at`).

Sample records for `users`, `parts`, and `quotes` are automatically seeded if the tables are empty.

---

## How to Run the Project

### Prerequisites
- **Node.js v22.5 or newer** (uses built-in `node:sqlite`)

### Setup Steps
1. Open a terminal inside the project folder:
   ```powershell
   cd "d:\web project\ma-aero"
   ```
2. Install dependencies:
   ```powershell
   npm install
   ```
3. Configure environment variables:
   - Copy `.env.example` to `.env` (if `.env` does not already exist) and update values if you want email notifications enabled.
   - *(Even without SMTP configured, all database features, login, catalog, quote submission, and admin dashboard work out of the box.)*
4. Start the server:
   ```powershell
   npm start
   ```
   *(Or `node server.js`)*
5. Open your browser at:
   - **Website:** `http://localhost:3001/`
   - **Parts Catalog:** `http://localhost:3001/parts.html`
   - **Login Portal:** `http://localhost:3001/login.html`
   - **Admin Dashboard:** `http://localhost:3001/admin.html`

---

## Test Account Login Details

| Role | Email | Password | Access |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@ma-aero.com` | `Admin@123` | Full access to `admin.html` (view/update/delete quotes, add/delete parts, view users) |
| **Customer** | `customer@ma-aero.com` | `Customer@123` | Access to `my-quotes.html` and auto-filled quote requests |

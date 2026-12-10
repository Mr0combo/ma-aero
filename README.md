# MA AERO

Company website for MA AERO CO., an aviation spare parts supplier.
Visitors can browse services and submit quote requests, which are stored
in SQLite and emailed to the sales team.

## Tech stack
Node.js · Express · SQLite · Nodemailer · HTML/CSS/JS

## Run locally
1. npm install
2. Create a .env file (PORT, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS,
   QUOTE_TO_EMAIL, ADMIN_KEY)
3. npm start
4. Open http://localhost:3001

## API
- POST /api/quote       Submit a quote request
- GET  /api/quotes      List quotes (requires admin key)

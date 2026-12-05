const path = require('path');
const express = require('express');
const nodemailer = require('nodemailer');
const { DatabaseSync } = require('node:sqlite');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- SQLite Database Setup ---
const db = new DatabaseSync(path.join(__dirname, 'quotes.db'));
db.exec(`
    CREATE TABLE IF NOT EXISTS quotes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        company TEXT NOT NULL,
        phone TEXT DEFAULT '',
        request_type TEXT DEFAULT '',
        part_number TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        part_description TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        status TEXT DEFAULT 'new',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`);

const insertQuote = db.prepare(`
    INSERT INTO quotes (
        name, email, company, phone, request_type,
        part_number, quantity, part_description, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const listQuotes = db.prepare(`
    SELECT * FROM quotes ORDER BY created_at DESC, id DESC
`);

// --- Email Setup ---
const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 465,
    secure: Number(process.env.SMTP_PORT) !== 587,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    },
});

// --- Submit Quote ---
app.post('/api/quote', async (req, res) => {
    const {
        name,
        email,
        company,
        phone = '',
        request_type = '',
        part_number,
        quantity,
        part_description = '',
        notes = '',
    } = req.body || {};

    const qty = Number(quantity);
    if (!name || !email || !company || !part_number || !Number.isInteger(qty) || qty < 1) {
        return res.status(400).json({ error: 'Please complete all required fields.' });
    }

    // 1. Save to SQLite database
    const result = insertQuote.run(
        name.trim(),
        email.trim(),
        company.trim(),
        String(phone).trim(),
        String(request_type).trim(),
        part_number.trim(),
        qty,
        String(part_description).trim(),
        String(notes).trim()
    );
    const quoteId = result.lastInsertRowid;

    // 2. Send notification email
    try {
        await transporter.sendMail({
            from: `"MA AERO Website" <${process.env.SMTP_USER}>`,
            to: process.env.QUOTE_TO_EMAIL,
            replyTo: email,
            subject: `Quote Request #${quoteId}: ${part_number} (${company})`,
            text: [
                `Quote ID: #${quoteId}`,
                `Name: ${name}`,
                `Email: ${email}`,
                `Company: ${company}`,
                `Phone: ${phone || 'N/A'}`,
                `Request Type: ${request_type}`,
                `Part Number: ${part_number}`,
                `Quantity: ${qty}`,
                `Description: ${part_description || 'N/A'}`,
                `Notes:\n${notes || 'N/A'}`,
            ].join('\n'),
        });

        return res.status(200).json({ ok: true, id: quoteId });
    } catch (err) {
        console.error('Quote saved to DB (#' + quoteId + '), email failed:', err);
        return res.status(500).json({
            error: 'Your quote was saved, but email notification failed. Please call +1 786 708 0783.',
        });
    }
});

// --- View Saved Quotes (Admin Only) ---
app.get('/api/quotes', (req, res) => {
    const key = req.headers['x-admin-key'] || req.query.key;
    if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    res.json(listQuotes.all());
});

app.listen(PORT, (err) => {
    if (err) {
        console.error('Server failed to start:', err.message);
        process.exit(1);
    }
    console.log(`MA AERO server running at http://localhost:${PORT}`);
});
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const nodemailer = require('nodemailer');
const { DatabaseSync } = require('node:sqlite');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;
const SESSION_COOKIE = 'ma_aero_session';
const SESSION_SECRET =
    process.env.SESSION_SECRET || process.env.ADMIN_KEY || 'ma-aero-local-session-secret';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ============================================================================
// Password & Signed Cookie Helpers (built-in Node crypto, zero extra packages)
// ============================================================================
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(':')) return false;
    const [salt, keyHex] = storedHash.split(':');
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signSession(payload) {
    const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
    return `${data}.${sig}`;
}

function verifySession(token) {
    if (!token || !token.includes('.')) return null;
    const [data, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }
    try {
        const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
        if (parsed.exp && Date.now() > parsed.exp) return null;
        return parsed;
    } catch {
        return null;
    }
}

function parseCookies(req) {
    const header = req.headers.cookie || '';
    const cookies = {};
    for (const part of header.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        cookies[k] = decodeURIComponent(v);
    }
    return cookies;
}

function setSessionCookie(res, user) {
    const token = signSession({
        id: user.id,
        role: user.role,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`
    );
}

function clearSessionCookie(res) {
    res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
    );
}

// ============================================================================
// SQLite Database Schema & Migrations
// ============================================================================
const db = new DatabaseSync(path.join(__dirname, 'quotes.db'));
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        company TEXT DEFAULT '',
        role TEXT NOT NULL DEFAULT 'customer',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS parts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        part_number TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        condition TEXT NOT NULL DEFAULT 'OH',
        stock_qty INTEGER NOT NULL DEFAULT 1,
        unit_price REAL NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS quotes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        part_id INTEGER REFERENCES parts(id) ON DELETE SET NULL,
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
    );
`);

// Safely add foreign key columns if quotes table was created before this update
const quoteCols = db.prepare('PRAGMA table_info(quotes)').all().map((c) => c.name);
if (!quoteCols.includes('user_id')) {
    db.exec('ALTER TABLE quotes ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
}
if (!quoteCols.includes('part_id')) {
    db.exec('ALTER TABLE quotes ADD COLUMN part_id INTEGER REFERENCES parts(id) ON DELETE SET NULL');
}

// ============================================================================
// Seed Sample Data (runs only when tables are empty)
// ============================================================================
function seedDatabase() {
    const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    if (userCount === 0) {
        const insertUser = db.prepare(
            'INSERT INTO users (name, email, password_hash, company, role) VALUES (?, ?, ?, ?, ?)'
        );
        insertUser.run('MA AERO Admin', 'admin@ma-aero.com', hashPassword('Admin@123'), 'MA AERO CO.', 'admin');
        insertUser.run(
            'Sarah Johnson',
            'customer@ma-aero.com',
            hashPassword('Customer@123'),
            'SkyLine Aviation',
            'customer'
        );
    }

    const partCount = db.prepare('SELECT COUNT(*) AS count FROM parts').get().count;
    if (partCount === 0) {
        const insertPart = db.prepare(
            'INSERT INTO parts (part_number, description, category, condition, stock_qty, unit_price) VALUES (?, ?, ?, ?, ?, ?)'
        );
        const sampleParts = [
            ['3800702-1', 'GTCP131-9B Auxiliary Power Unit (APU)', 'APU', 'OH', 2, 185000],
            ['3800298-1', 'GTCP36-300A APU Assembly', 'APU', 'SV', 1, 142000],
            ['CFM56-7B-LPT', 'Low Pressure Turbine Blade Set', 'Engine', 'NEW', 6, 24500],
            ['3291238-2', 'Main Engine Fuel Control Unit', 'Engine', 'OH', 3, 18900],
            ['822-1468-001', 'Multi-Mode Receiver (MMR) Nav Unit', 'Avionics', 'SV', 4, 15400],
            ['622-9738-001', 'TCAS II Processor Computer', 'Avionics', 'OH', 2, 21200],
            ['161A1100-5', 'Main Landing Gear Actuator Assembly', 'Landing Gear', 'OH', 3, 12750],
            ['4100850-3', 'Hydraulic EDP Variable Displacement Pump', 'Hydraulics', 'NEW', 5, 8600],
        ];
        for (const p of sampleParts) {
            insertPart.run(...p);
        }
    }

    const quoteCount = db.prepare('SELECT COUNT(*) AS count FROM quotes').get().count;
    if (quoteCount === 0) {
        const customer = db.prepare('SELECT id, name, email, company FROM users WHERE role = ? LIMIT 1').get('customer');
        const apu = db.prepare('SELECT id, part_number, description FROM parts WHERE part_number = ?').get('3800702-1');
        const avionics = db
            .prepare('SELECT id, part_number, description FROM parts WHERE part_number = ?')
            .get('822-1468-001');

        const insertSampleQuote = db.prepare(`
            INSERT INTO quotes (
                user_id, part_id, name, email, company, phone,
                request_type, part_number, quantity, part_description, notes, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        insertSampleQuote.run(
            customer ? customer.id : null,
            apu ? apu.id : null,
            customer ? customer.name : 'Sarah Johnson',
            customer ? customer.email : 'customer@ma-aero.com',
            customer ? customer.company : 'SkyLine Aviation',
            '+1 305 555 0142',
            'Exchange',
            '3800702-1',
            1,
            apu ? apu.description : 'GTCP131-9B Auxiliary Power Unit (APU)',
            'Need FAA 8130-3 dual release tag. Delivery to MIA.',
            'quoted'
        );

        insertSampleQuote.run(
            customer ? customer.id : null,
            avionics ? avionics.id : null,
            customer ? customer.name : 'Sarah Johnson',
            customer ? customer.email : 'customer@ma-aero.com',
            customer ? customer.company : 'SkyLine Aviation',
            '+1 305 555 0142',
            'Outright purchase',
            '822-1468-001',
            2,
            avionics ? avionics.description : 'Multi-Mode Receiver (MMR) Nav Unit',
            'AOG priority shipping quote requested.',
            'new'
        );
    }
}

seedDatabase();

// ============================================================================
// Prepared Statements
// ============================================================================
const findUserByEmail = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)');
const findUserPublicById = db.prepare('SELECT id, name, email, company, role, created_at FROM users WHERE id = ?');
const findPartByNumber = db.prepare('SELECT id, part_number, description FROM parts WHERE LOWER(part_number) = LOWER(?)');

const insertQuote = db.prepare(`
    INSERT INTO quotes (
        user_id, part_id, name, email, company, phone, request_type,
        part_number, quantity, part_description, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

// ============================================================================
// Auth Middleware
// ============================================================================
app.use((req, res, next) => {
    const cookies = parseCookies(req);
    const session = verifySession(cookies[SESSION_COOKIE]);
    if (session && session.id) {
        req.user = findUserPublicById.get(session.id) || null;
    } else {
        req.user = null;
    }
    next();
});

function requireAuth(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: 'Please log in first.' });
    }
    next();
}

function requireAdmin(req, res, next) {
    const key = req.headers['x-admin-key'] || req.query.key;
    const validKey = process.env.ADMIN_KEY && key === process.env.ADMIN_KEY;
    const validAdminUser = req.user && req.user.role === 'admin';
    if (!validAdminUser && !validKey) {
        return res.status(403).json({ error: 'Admin access required.' });
    }
    next();
}

// ============================================================================
// Email Setup
// ============================================================================
const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const transporter = hasSmtp
    ? nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 465,
          secure: Number(process.env.SMTP_PORT) !== 587,
          auth: {
              user: process.env.SMTP_USER,
              pass: process.env.SMTP_PASS,
          },
      })
    : null;

// ============================================================================
// Auth Routes (Optional for browsing; enables user accounts & admin access)
// ============================================================================
app.get('/api/auth/me', (req, res) => {
    res.json({ user: req.user });
});

app.post('/api/auth/register', (req, res) => {
    const { name, email, password, company = '' } = req.body || {};
    if (!name || !email || !password || String(password).length < 6) {
        return res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required.' });
    }
    const existing = findUserByEmail.get(email.trim());
    if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const result = db
        .prepare('INSERT INTO users (name, email, password_hash, company, role) VALUES (?, ?, ?, ?, ?)')
        .run(name.trim(), email.trim().toLowerCase(), hashPassword(String(password)), String(company).trim(), 'customer');

    const user = findUserPublicById.get(result.lastInsertRowid);
    setSessionCookie(res, user);
    res.status(201).json({ user });
});

app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
    }
    const record = findUserByEmail.get(String(email).trim());
    if (!record || !verifyPassword(String(password), record.password_hash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = findUserPublicById.get(record.id);
    setSessionCookie(res, user);
    res.json({ user });
});

app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
});

// ============================================================================
// Parts Catalog Routes (Stored & Retrieved from SQLite)
// ============================================================================
app.get('/api/parts', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();

    let sql = 'SELECT * FROM parts WHERE 1=1';
    const params = [];
    if (q) {
        sql += ' AND (LOWER(part_number) LIKE ? OR LOWER(description) LIKE ?)';
        params.push(`%${q}%`, `%${q}%`);
    }
    if (category && category !== 'All') {
        sql += ' AND category = ?';
        params.push(category);
    }
    sql += ' ORDER BY id DESC';

    res.json(db.prepare(sql).all(...params));
});

app.post('/api/parts', requireAdmin, (req, res) => {
    const { part_number, description, category, condition = 'OH', stock_qty = 1, unit_price = 0 } = req.body || {};
    if (!part_number || !description || !category) {
        return res.status(400).json({ error: 'Part number, description, and category are required.' });
    }
    try {
        const result = db
            .prepare(
                'INSERT INTO parts (part_number, description, category, condition, stock_qty, unit_price) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(
                String(part_number).trim(),
                String(description).trim(),
                String(category).trim(),
                String(condition).trim(),
                Math.max(0, Number(stock_qty) || 0),
                Math.max(0, Number(unit_price) || 0)
            );
        const created = db.prepare('SELECT * FROM parts WHERE id = ?').get(result.lastInsertRowid);
        res.status(201).json(created);
    } catch (err) {
        if (String(err.message).includes('UNIQUE')) {
            return res.status(409).json({ error: 'Part number already exists.' });
        }
        res.status(500).json({ error: 'Could not add part.' });
    }
});

app.patch('/api/parts/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM parts WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Part not found.' });

    const {
        description = existing.description,
        category = existing.category,
        condition = existing.condition,
        stock_qty = existing.stock_qty,
        unit_price = existing.unit_price,
    } = req.body || {};

    db.prepare(
        'UPDATE parts SET description = ?, category = ?, condition = ?, stock_qty = ?, unit_price = ? WHERE id = ?'
    ).run(
        String(description).trim(),
        String(category).trim(),
        String(condition).trim(),
        Math.max(0, Number(stock_qty) || 0),
        Math.max(0, Number(unit_price) || 0),
        id
    );

    res.json(db.prepare('SELECT * FROM parts WHERE id = ?').get(id));
});

app.delete('/api/parts/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM parts WHERE id = ?').run(id);
    res.json({ ok: true });
});

// ============================================================================
// Quote Routes (Guest + Logged-in Submissions, Customer History, Admin CRUD)
// ============================================================================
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

    const matchedPart = findPartByNumber.get(String(part_number).trim());
    const userId = req.user ? req.user.id : null;
    const partId = matchedPart ? matchedPart.id : null;
    const resolvedDesc = String(part_description).trim() || (matchedPart ? matchedPart.description : '');

    // 1. Always store quote in SQLite
    const result = insertQuote.run(
        userId,
        partId,
        name.trim(),
        email.trim(),
        company.trim(),
        String(phone).trim(),
        String(request_type).trim(),
        part_number.trim(),
        qty,
        resolvedDesc,
        String(notes).trim()
    );
    const quoteId = Number(result.lastInsertRowid);

    // 2. Send notification email if SMTP is configured
    let emailSent = false;
    if (transporter && process.env.QUOTE_TO_EMAIL) {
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
                    `Description: ${resolvedDesc || 'N/A'}`,
                    `Notes:\n${notes || 'N/A'}`,
                ].join('\n'),
            });
            emailSent = true;
        } catch (err) {
            console.error(`Quote #${quoteId} saved to DB, but email failed:`, err.message);
        }
    }

    return res.status(200).json({ ok: true, id: quoteId, emailSent });
});

app.get('/api/my-quotes', requireAuth, (req, res) => {
    const rows = db
        .prepare(
            `SELECT q.*, p.category AS part_category, p.condition AS part_condition
             FROM quotes q
             LEFT JOIN parts p ON q.part_id = p.id
             WHERE q.user_id = ? OR LOWER(q.email) = LOWER(?)
             ORDER BY q.created_at DESC, q.id DESC`
        )
        .all(req.user.id, req.user.email);
    res.json(rows);
});

app.get('/api/quotes', requireAdmin, (req, res) => {
    const rows = db
        .prepare(
            `SELECT q.*, u.name AS account_name, u.role AS account_role, p.category AS part_category
             FROM quotes q
             LEFT JOIN users u ON q.user_id = u.id
             LEFT JOIN parts p ON q.part_id = p.id
             ORDER BY q.created_at DESC, q.id DESC`
        )
        .all();
    res.json(rows);
});

app.patch('/api/quotes/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    const allowed = ['new', 'quoted', 'approved', 'closed'];
    if (!allowed.includes(status)) {
        return res.status(400).json({ error: 'Invalid status.' });
    }
    const result = db.prepare('UPDATE quotes SET status = ? WHERE id = ?').run(status, id);
    if (result.changes === 0) {
        return res.status(404).json({ error: 'Quote not found.' });
    }
    res.json({ ok: true, id, status });
});

app.delete('/api/quotes/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM quotes WHERE id = ?').run(id);
    res.json({ ok: true });
});

app.get('/api/admin/overview', requireAdmin, (req, res) => {
    const totalQuotes = db.prepare('SELECT COUNT(*) AS c FROM quotes').get().c;
    const newQuotes = db.prepare("SELECT COUNT(*) AS c FROM quotes WHERE status = 'new'").get().c;
    const totalParts = db.prepare('SELECT COUNT(*) AS c FROM parts').get().c;
    const totalUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const users = db
        .prepare('SELECT id, name, email, company, role, created_at FROM users ORDER BY id DESC')
        .all();

    res.json({
        stats: { totalQuotes, newQuotes, totalParts, totalUsers },
        users,
    });
});

app.listen(PORT, (err) => {
    if (err) {
        console.error('Server failed to start:', err.message);
        process.exit(1);
    }
    console.log(`MA AERO server running at http://localhost:${PORT}`);
});

/**
 * ══════════════════════════════════════════════════════
 *  LaborAr — auth-service/src/auth.js
 *  Servidor de autenticación: JWT + PostgreSQL + Google OAuth
 *  Puerto: 3001  |  Schema: imb_auth
 * ══════════════════════════════════════════════════════
 */

require('dotenv').config();
const express      = require('express');
const cors         = require('cors');
const cookieParser = require('cookie-parser');
const bcrypt       = require('bcryptjs');
const jwt          = require('jsonwebtoken');
const nodemailer   = require('nodemailer');
const crypto       = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const pool         = require('./db');

const app  = express();
const PORT = process.env.PORT || 3001;

// ── MIDDLEWARE ───────────────────────────────────────
const FRONTEND = process.env.FRONTEND_URL || 'http://localhost';

app.use(cors({
  origin: [FRONTEND, 'http://localhost', 'http://127.0.0.1', /^http:\/\/localhost:\d+$/],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
}));
app.use(express.json());
app.use(cookieParser());

// ── JWT HELPERS ──────────────────────────────────────
const JWT_SECRET         = process.env.JWT_SECRET         || 'dev_secret_CHANGE_ME';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'dev_refresh_CHANGE_ME';

function signAccess(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
}

function signRefresh(user, remember) {
  return jwt.sign({ id: user.id }, JWT_REFRESH_SECRET, { expiresIn: remember ? '30d' : '7d' });
}

function setRefreshCookie(res, token, remember) {
  const maxAge = remember ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  res.cookie('refresh_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge,
    path: '/auth',
  });
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token  = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autorizado' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido o expirado' });
  }
}

// ── EMAIL ────────────────────────────────────────────
let transporter = null;
if (process.env.SMTP_USER) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: false,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

async function sendResetEmail(email, name, resetUrl) {
  if (!transporter) {
    console.log('[DEV] Reset URL:', resetUrl);
    return;
  }
  await transporter.sendMail({
    from: process.env.SMTP_FROM || '"LaborAr" <no-reply@laborar.com>',
    to: email,
    subject: 'Recuperá tu contraseña — LaborAr',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;background:#07090f;color:#dde1ed;padding:2rem;border-radius:12px">
        <h1 style="font-size:1.4rem;margin-bottom:0.5rem">Hola, ${name} 👋</h1>
        <p style="color:#5a6478;margin-bottom:1.5rem">Recibimos una solicitud para restablecer tu contraseña en LaborAr.</p>
        <a href="${resetUrl}" style="display:inline-block;background:#00e5a0;color:#000;font-weight:700;padding:0.75rem 1.5rem;border-radius:8px;text-decoration:none">
          Restablecer contraseña →
        </a>
        <p style="margin-top:1.5rem;font-size:0.8rem;color:#5a6478">
          Este enlace expira en 1 hora. Si no solicitaste esto, ignorá este email.
        </p>
      </div>
    `,
  });
}

// ── GOOGLE OAUTH ─────────────────────────────────────
const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/auth/google/callback`
);

// ── DB HELPER ────────────────────────────────────────
// Fija el search_path a imb_auth por conexión (ADR-002)
async function query(text, params) {
  const client = await pool.connect();
  try {
    await client.query('SET search_path TO imb_auth');
    return await client.query(text, params);
  } finally {
    client.release();
  }
}

// ════════════════════════════════════════════════════
//  RUTAS
// ════════════════════════════════════════════════════

// POST /auth/register
app.post('/auth/register', async (req, res) => {
  try {
    const { name, email, password, company } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: 'Nombre, email y contraseña son requeridos' });

    const existing = await query(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    if (existing.rows[0])
      return res.status(409).json({ error: 'Ya existe una cuenta con ese email' });

    if (password.length < 8)
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });

    const hash       = await bcrypt.hash(password, 12);
    const insertUser = await query(
      'INSERT INTO users (name, email, password_hash, company, verified) VALUES ($1, $2, $3, $4, TRUE) RETURNING *',
      [name.trim(), email.toLowerCase().trim(), hash, company || null]
    );
    const user    = insertUser.rows[0];
    const access  = signAccess(user);
    const refresh = signRefresh(user, false);
    const rHash   = crypto.createHash('sha256').update(refresh).digest('hex');
    const exp     = new Date(Date.now() + 7 * 86400000).toISOString();

    await query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, rHash, exp]
    );
    await query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);

    setRefreshCookie(res, refresh, false);
    res.json({
      access_token: access,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, company: user.company },
    });
  } catch (e) {
    console.error('Register error:', e);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /auth/login
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password, remember } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: 'Email y contraseña requeridos' });

    const result = await query(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    const user = result.rows[0];
    if (!user || !user.password_hash)
      return res.status(401).json({ error: 'Email o contraseña incorrectos' });

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok)
      return res.status(401).json({ error: 'Email o contraseña incorrectos' });

    const access  = signAccess(user);
    const refresh = signRefresh(user, !!remember);
    const rHash   = crypto.createHash('sha256').update(refresh).digest('hex');
    const days    = remember ? 30 : 7;
    const exp     = new Date(Date.now() + days * 86400000).toISOString();

    await query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at, remember) VALUES ($1, $2, $3, $4)',
      [user.id, rHash, exp, !!remember]
    );
    await query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);

    setRefreshCookie(res, refresh, !!remember);
    res.json({
      access_token: access,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, company: user.company },
    });
  } catch (e) {
    console.error('Login error:', e);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /auth/refresh  — renovar access token
app.post('/auth/refresh', async (req, res) => {
  const token = req.cookies.refresh_token;
  if (!token)
    return res.status(401).json({ error: 'Sin refresh token' });
  try {
    const payload  = jwt.verify(token, JWT_REFRESH_SECRET);
    const hash     = crypto.createHash('sha256').update(token).digest('hex');
    const rtResult = await query(
      'SELECT * FROM refresh_tokens WHERE token_hash = $1 AND expires_at > NOW()',
      [hash]
    );
    if (!rtResult.rows[0])
      return res.status(401).json({ error: 'Refresh token inválido o expirado' });

    const userResult = await query('SELECT * FROM users WHERE id = $1', [payload.id]);
    const user       = userResult.rows[0];
    if (!user) return res.status(401).json({ error: 'Usuario no encontrado' });

    res.json({ access_token: signAccess(user) });
  } catch {
    res.status(401).json({ error: 'Refresh token inválido' });
  }
});

// POST /auth/logout
app.post('/auth/logout', async (req, res) => {
  const token = req.cookies.refresh_token;
  if (token) {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    await query('DELETE FROM refresh_tokens WHERE token_hash = $1', [hash]).catch(() => {});
  }
  res.clearCookie('refresh_token', { path: '/auth' });
  res.json({ ok: true });
});

// GET /auth/me
app.get('/auth/me', authMiddleware, async (req, res) => {
  try {
    const result = await query(
      'SELECT id, name, email, role, company, avatar, created_at FROM users WHERE id = $1',
      [req.user.id]
    );
    const user = result.rows[0];
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ user });
  } catch (e) {
    console.error('Me error:', e);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// POST /auth/forgot-password
app.post('/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email requerido' });

    const result = await query(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    const user = result.rows[0];
    if (!user) return res.json({ ok: true }); // no revelar si el email existe

    const rawToken = crypto.randomBytes(32).toString('hex');
    const hash     = crypto.createHash('sha256').update(rawToken).digest('hex');
    const exp      = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    await query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
    await query(
      'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, hash, exp]
    );

    const resetUrl = `${FRONTEND}#reset-password?token=${rawToken}&id=${user.id}`;
    await sendResetEmail(user.email, user.name, resetUrl);

    res.json({ ok: true });
  } catch (e) {
    console.error('Forgot password error:', e);
    res.status(500).json({ error: 'Error enviando email' });
  }
});

// POST /auth/reset-password
app.post('/auth/reset-password', async (req, res) => {
  try {
    const { user_id, token, password } = req.body;
    if (!user_id || !token || !password)
      return res.status(400).json({ error: 'Datos incompletos' });

    if (password.length < 8)
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });

    const hash   = crypto.createHash('sha256').update(token).digest('hex');
    const result = await query(
      'SELECT * FROM password_resets WHERE user_id = $1 AND token_hash = $2 AND expires_at > NOW() AND used = FALSE',
      [user_id, hash]
    );
    const row = result.rows[0];
    if (!row) return res.status(400).json({ error: 'Token inválido o expirado' });

    const newHash = await bcrypt.hash(password, 12);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, user_id]);
    await query('UPDATE password_resets SET used = TRUE WHERE id = $1', [row.id]);
    await query('DELETE FROM refresh_tokens WHERE user_id = $1', [user_id]);

    res.json({ ok: true });
  } catch (e) {
    console.error('Reset password error:', e);
    res.status(500).json({ error: 'Error restableciendo contraseña' });
  }
});

// ── GOOGLE OAUTH ─────────────────────────────────────

// GET /auth/google  — redirige a Google
app.get('/auth/google', (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID)
    return res.status(501).json({ error: 'Google OAuth no configurado. Completá GOOGLE_CLIENT_ID en .env' });

  const url = googleClient.generateAuthUrl({
    access_type: 'offline',
    scope: ['profile', 'email'],
    prompt: 'select_account',
    state: req.query.remember || '0',
  });
  res.redirect(url);
});

// GET /auth/google/callback
app.get('/auth/google/callback', async (req, res) => {
  const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost';
  try {
    const { code, state } = req.query;
    const { tokens }      = await googleClient.getToken(code);
    googleClient.setCredentials(tokens);

    const ticket  = await googleClient.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID });
    const { sub: googleId, email, name, picture } = ticket.getPayload();

    let userResult = await query(
      'SELECT * FROM users WHERE google_id = $1 OR email = $2',
      [googleId, email.toLowerCase()]
    );
    let user = userResult.rows[0];

    if (!user) {
      const ins = await query(
        'INSERT INTO users (name, email, google_id, avatar, verified) VALUES ($1, $2, $3, $4, TRUE) RETURNING *',
        [name, email.toLowerCase(), googleId, picture || null]
      );
      user = ins.rows[0];
    } else if (!user.google_id) {
      await query(
        'UPDATE users SET google_id = $1, avatar = $2 WHERE id = $3',
        [googleId, picture || user.avatar, user.id]
      );
      userResult = await query('SELECT * FROM users WHERE id = $1', [user.id]);
      user = userResult.rows[0];
    }

    const remember = state === '1';
    const access   = signAccess(user);
    const refresh  = signRefresh(user, remember);
    const rHash    = crypto.createHash('sha256').update(refresh).digest('hex');
    const days     = remember ? 30 : 7;
    const exp      = new Date(Date.now() + days * 86400000).toISOString();

    await query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at, remember) VALUES ($1, $2, $3, $4)',
      [user.id, rHash, exp, remember]
    );
    await query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);

    setRefreshCookie(res, refresh, remember);
    // El access token NO va en la URL — el frontend lo obtiene via /auth/refresh con la cookie httpOnly
    res.redirect(`${FRONTEND_URL}#auth-callback`);
  } catch (e) {
    console.error('Google OAuth error:', e);
    res.redirect(`${process.env.FRONTEND_URL || 'http://localhost'}#login?error=google`);
  }
});

// ── HEALTH ───────────────────────────────────────────
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'postgres', time: new Date().toISOString() });
  } catch {
    res.status(503).json({ ok: false, error: 'DB unreachable' });
  }
});

// ── START ─────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n╔══════════════════════════════════════╗`);
  console.log(`║  LaborAr Auth Service — Puerto ${PORT} ║`);
  console.log(`╠══════════════════════════════════════╣`);
  console.log(`║  POST /auth/register                 ║`);
  console.log(`║  POST /auth/login                    ║`);
  console.log(`║  POST /auth/refresh                  ║`);
  console.log(`║  POST /auth/logout                   ║`);
  console.log(`║  POST /auth/forgot-password          ║`);
  console.log(`║  POST /auth/reset-password           ║`);
  console.log(`║  GET  /auth/google                   ║`);
  console.log(`║  GET  /auth/me                       ║`);
  console.log(`║  GET  /health                        ║`);
  console.log(`╚══════════════════════════════════════╝\n`);

  if (JWT_SECRET === 'dev_secret_CHANGE_ME')
    console.warn('⚠️  ADVERTENCIA: Usando JWT_SECRET de desarrollo. Configurá el .env en producción.\n');
});

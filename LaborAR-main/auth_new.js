/**
 * ══════════════════════════════════════════════════════════════════
 *  IMB — auth.js  (versión completa)
 *  Backend Express + SQLite
 *  · JWT con roles reales (empleado | supervisor | rrhh | admin)
 *  · Horarios editables por área (persistentes)
 *  · Tareas con estados y seguimiento por supervisor
 *  · Notificaciones en tiempo real
 *  · Asistente virtual (proxy Anthropic)
 *  Puerto: 3002
 * ══════════════════════════════════════════════════════════════════
 */

require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const cookieParser = require('cookie-parser');
const bcrypt     = require('bcryptjs');
const jwt        = require('jsonwebtoken');
const Database   = require('better-sqlite3');
const nodemailer = require('nodemailer');
const crypto     = require('crypto');
const { OAuth2Client } = require('google-auth-library');

const app  = express();
const PORT = process.env.PORT || 3002;
const DB_PATH = process.env.DB_PATH || './imb.db';

/* ── BASE DE DATOS ──────────────────────────────────── */
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  /* ── USUARIOS con rol extendido ── */
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT,
    google_id     TEXT    UNIQUE,
    avatar        TEXT,
    role          TEXT    NOT NULL DEFAULT 'empleado',
    area          TEXT,
    company       TEXT,
    verified      INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
    last_login    TEXT
  );

  /* ── TOKENS ── */
  CREATE TABLE IF NOT EXISTS refresh_tokens (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT    NOT NULL UNIQUE,
    expires_at TEXT    NOT NULL,
    remember   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT    NOT NULL UNIQUE,
    expires_at TEXT    NOT NULL,
    used       INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  /* ── HORARIOS por área ── */
  CREATE TABLE IF NOT EXISTS horarios (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    area_key    TEXT    NOT NULL UNIQUE,
    area_nombre TEXT    NOT NULL,
    horario     TEXT    NOT NULL DEFAULT '09:00 - 18:00',
    descripcion TEXT,
    responsable TEXT,
    color       TEXT    DEFAULT '#6366f1',
    bg          TEXT    DEFAULT 'rgba(99,102,241,.12)',
    updated_by  INTEGER REFERENCES users(id),
    updated_at  TEXT    DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS horarios_empleados (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    area_key TEXT    NOT NULL,
    nombre   TEXT    NOT NULL,
    rol      TEXT,
    hora     TEXT    DEFAULT '09:00-18:00',
    iniciales TEXT,
    avatar_class TEXT DEFAULT 'c1',
    UNIQUE(area_key, nombre)
  );

  /* ── TAREAS ── */
  CREATE TABLE IF NOT EXISTS tareas (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    texto        TEXT    NOT NULL,
    estado       TEXT    NOT NULL DEFAULT 'pendiente',
    prioridad    TEXT    NOT NULL DEFAULT 'media',
    area         TEXT,
    asignado_a   TEXT    NOT NULL,
    asignado_por TEXT,
    vencimiento  TEXT,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  /* ── ASISTENCIA ── */
  CREATE TABLE IF NOT EXISTS asistencia (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fecha      TEXT    NOT NULL,
    entrada    TEXT,
    salida     TEXT,
    modalidad  TEXT    DEFAULT 'presencial', -- presencial, remoto, ausente
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, fecha)
  );

  /* ── NOTIFICACIONES ── */
  CREATE TABLE IF NOT EXISTS notificaciones (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tipo       TEXT    NOT NULL,
    titulo     TEXT    NOT NULL,
    cuerpo     TEXT,
    leida      INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  /* ── ASISTENTE — historial de sesión (opcional) ── */
  CREATE TABLE IF NOT EXISTS chat_logs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    pregunta   TEXT    NOT NULL,
    respuesta  TEXT,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  /* ── GAMIFICACIÓN — puntos, niveles, logros ── */
  CREATE TABLE IF NOT EXISTS gamificacion (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre       TEXT    NOT NULL UNIQUE,
    total_puntos INTEGER NOT NULL DEFAULT 0,
    nivel        INTEGER NOT NULL DEFAULT 1,
    racha_dias   INTEGER NOT NULL DEFAULT 0,
    tareas_completadas INTEGER NOT NULL DEFAULT 0,
    puntualidad  INTEGER NOT NULL DEFAULT 0,
    logros       TEXT,
    updated_at   TEXT    DEFAULT (datetime('now'))
  );

  /* ── ORGANIGRAMA — estructura de reportes ── */
  CREATE TABLE IF NOT EXISTS organigrama (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre       TEXT    NOT NULL UNIQUE,
    rol          TEXT    NOT NULL,
    supervisor   TEXT,
    area         TEXT,
    iniciales    TEXT,
    color        TEXT    DEFAULT '#6366f1',
    updated_at   TEXT    DEFAULT (datetime('now'))
  );
`);

/* Datos semilla de horarios (solo si no existen) */
const seedHorarios = [
  { area_key:'rrhh',      area_nombre:'RRHH',             horario:'09:00 — 18:00', descripcion:'Gestión de incorporaciones, legajos y bienestar. Atención empleados 09:00–17:00.', responsable:'Laura Méndez',   color:'#6366f1', bg:'rgba(99,102,241,.12)' },
  { area_key:'ventas',    area_nombre:'Ventas',            horario:'08:00 — 17:00', descripcion:'Prospección, demos y cierre de cuentas enterprise LATAM. Reuniones con clientes 09:00–14:00.', responsable:'Carlos Flores',   color:'#16a34a', bg:'rgba(22,163,74,.12)'  },
  { area_key:'marketing', area_nombre:'Marketing',         horario:'09:00 — 18:00', descripcion:'Campañas digitales, branding y comunicación externa. Sprints de contenido los martes y jueves.', responsable:'Sofía López',    color:'#be185d', bg:'rgba(236,72,153,.12)'  },
  { area_key:'producto',  area_nombre:'Producto',          horario:'09:00 — 18:30', descripcion:'Desarrollo de features, sprints quincenales. Daily stand-up a las 09:30.',            responsable:'Matías Ruiz',    color:'#7c3aed', bg:'rgba(139,92,246,.12)'  },
  { area_key:'legal',     area_nombre:'Legal y Finanzas',  horario:'09:00 — 17:30', descripcion:'Contratos, compliance y gestión financiera. Cierre contable últimos 3 días hábiles.', responsable:'Romina Castro',  color:'#dc2626', bg:'rgba(220,38,38,.12)'   },
];

const seedEmpleados = [
  { area_key:'rrhh',      nombre:'Laura Méndez',  rol:'HR Manager',       hora:'09:00–18:00', iniciales:'LM', avatar_class:'c1' },
  { area_key:'rrhh',      nombre:'Javier Romero', rol:'HRBP',             hora:'09:00–18:00', iniciales:'JR', avatar_class:'c2' },
  { area_key:'ventas',    nombre:'Carlos Flores', rol:'Sales Executive',  hora:'08:00–17:00', iniciales:'CF', avatar_class:'c4' },
  { area_key:'ventas',    nombre:'Marcos Luna',   rol:'Account Manager',  hora:'09:00–18:00', iniciales:'ML', avatar_class:'c6' },
  { area_key:'marketing', nombre:'Sofía López',   rol:'Marketing Lead',   hora:'09:00–18:00', iniciales:'SL', avatar_class:'c3' },
  { area_key:'producto',  nombre:'Matías Ruiz',   rol:'Backend Dev',      hora:'09:00–18:30', iniciales:'MR', avatar_class:'c2' },
  { area_key:'producto',  nombre:'Ana García',    rol:'UX Designer',      hora:'09:00–18:00', iniciales:'AG', avatar_class:'c1' },
  { area_key:'legal',     nombre:'Romina Castro', rol:'Legal Counsel',    hora:'09:00–17:30', iniciales:'RC', avatar_class:'c8' },
  { area_key:'legal',     nombre:'Paula Vera',    rol:'Finance Analyst',  hora:'09:00–17:30', iniciales:'PV', avatar_class:'c5' },
];

const seedTareas = [
  { texto:'Completar brief de rediseño de onboarding', estado:'en-proceso', prioridad:'alta', area:'Diseño UX', asignado_a:'Ana García',    asignado_por:'Laura Méndez', vencimiento:'2026-04-10' },
  { texto:'Revisar wireframes módulo empleados',        estado:'pendiente',  prioridad:'media',area:'Diseño UX', asignado_a:'Ana García',    asignado_por:'Laura Méndez', vencimiento:'2026-04-12' },
  { texto:'Entrega de assets para Marketing',           estado:'realizado',  prioridad:'alta', area:'Diseño UX', asignado_a:'Ana García',    asignado_por:'Laura Méndez', vencimiento:'2026-04-05' },
  { texto:'Integrar API de asistencia con RRHH',        estado:'en-proceso', prioridad:'alta', area:'Backend',  asignado_a:'Matías Ruiz',   asignado_por:'Laura Méndez', vencimiento:'2026-04-11' },
  { texto:'Documentar endpoints nuevos',                estado:'pendiente',  prioridad:'media',area:'Backend',  asignado_a:'Matías Ruiz',   asignado_por:'Laura Méndez', vencimiento:'2026-04-15' },
  { texto:'Contactar leads pendientes del Q1',          estado:'pendiente',  prioridad:'alta', area:'Ventas',   asignado_a:'Carlos Flores', asignado_por:'Laura Méndez', vencimiento:'2026-04-08' },
  { texto:'Actualizar CRM con demos realizadas',        estado:'pendiente',  prioridad:'media',area:'Ventas',   asignado_a:'Carlos Flores', asignado_por:'Laura Méndez', vencimiento:'2026-04-09' },
  { texto:'Publicar newsletter mensual',                estado:'en-proceso', prioridad:'alta', area:'Marketing',asignado_a:'Sofía López',   asignado_por:'Laura Méndez', vencimiento:'2026-04-07' },
];

const seedGamificacion = [
  { nombre:'Laura Méndez',   total_puntos:1240, nivel:5, racha_dias:12, tareas_completadas:28, puntualidad:95, logros:'🌟⚡🎯🏆' },
  { nombre:'Ana García',     total_puntos:980,  nivel:3, racha_dias:8,  tareas_completadas:22, puntualidad:90, logros:'🌟⚡🎨' },
  { nombre:'Matías Ruiz',    total_puntos:870,  nivel:3, racha_dias:5,  tareas_completadas:19, puntualidad:85, logros:'⚡💻' },
  { nombre:'Sofía López',    total_puntos:740,  nivel:3, racha_dias:3,  tareas_completadas:15, puntualidad:78, logros:'🌟' },
  { nombre:'Carlos Flores',  total_puntos:610,  nivel:2, racha_dias:2,  tareas_completadas:12, puntualidad:65, logros:'' },
  { nombre:'Paula Vera',     total_puntos:920,  nivel:3, racha_dias:9,  tareas_completadas:20, puntualidad:92, logros:'🌟💰' },
  { nombre:'Romina Castro',  total_puntos:850,  nivel:3, racha_dias:6,  tareas_completadas:18, puntualidad:88, logros:'⚖️🌟' },
  { nombre:'Valentina Cruz', total_puntos:1050, nivel:4, racha_dias:10, tareas_completadas:25, puntualidad:93, logros:'🌱⚡🎯' },
  { nombre:'Hernán Vidal',   total_puntos:770,  nivel:3, racha_dias:4,  tareas_completadas:16, puntualidad:82, logros:'🔧' },
  { nombre:'Javier Romero',  total_puntos:680,  nivel:2, racha_dias:3,  tareas_completadas:14, puntualidad:75, logros:'' },
  { nombre:'Marcos Luna',    total_puntos:720,  nivel:3, racha_dias:5,  tareas_completadas:16, puntualidad:80, logros:'💼' },
  { nombre:'Diego Paredes',  total_puntos:640,  nivel:2, racha_dias:2,  tareas_completadas:13, puntualidad:70, logros:'' },
  { nombre:'Luciana Mora',   total_puntos:590,  nivel:2, racha_dias:1,  tareas_completadas:11, puntualidad:72, logros:'' },
];

const seedOrganigrama = [
  { nombre:'Dirección General', rol:'CEO', supervisor:null, area:'Dirección', iniciales:'DG', color:'#6366f1' },
  { nombre:'Laura Méndez',      rol:'RRHH', supervisor:'Dirección General', area:'RRHH', iniciales:'LM', color:'#6366f1' },
  { nombre:'Javier Romero',     rol:'HRBP', supervisor:'Laura Méndez', area:'RRHH', iniciales:'JR', color:'#6366f1' },
  { nombre:'Carlos Flores',     rol:'Ventas', supervisor:'Dirección General', area:'Ventas', iniciales:'CF', color:'#16a34a' },
  { nombre:'Marcos Luna',       rol:'Account Manager', supervisor:'Carlos Flores', area:'Ventas', iniciales:'ML', color:'#16a34a' },
  { nombre:'Matías Ruiz',       rol:'Producto', supervisor:'Dirección General', area:'Producto', iniciales:'MR', color:'#7c3aed' },
  { nombre:'Ana García',        rol:'UX Designer', supervisor:'Matías Ruiz', area:'Producto', iniciales:'AG', color:'#7c3aed' },
  { nombre:'Hernán Vidal',      rol:'Sistemas', supervisor:'Matías Ruiz', area:'Sistemas', iniciales:'HV', color:'#64748b' },
  { nombre:'Luciana Mora',      rol:'IT Support', supervisor:'Hernán Vidal', area:'Sistemas', iniciales:'LM', color:'#64748b' },
  { nombre:'Sofía López',       rol:'Marketing', supervisor:'Dirección General', area:'Marketing', iniciales:'SL', color:'#be185d' },
  { nombre:'Valentina Cruz',    rol:'Growth Lead', supervisor:'Sofía López', area:'Marketing', iniciales:'VC', color:'#0891b2' },
  { nombre:'Diego Paredes',     rol:'Growth Analyst', supervisor:'Valentina Cruz', area:'Marketing', iniciales:'DP', color:'#0891b2' },
  { nombre:'Romina Castro',     rol:'Legal', supervisor:'Dirección General', area:'Legal', iniciales:'RC', color:'#dc2626' },
  { nombre:'Paula Vera',        rol:'Finance Analyst', supervisor:'Romina Castro', area:'Legal', iniciales:'PV', color:'#dc2626' },
];

// Insertar semillas si las tablas están vacías
const hCount = db.prepare('SELECT COUNT(*) as c FROM horarios').get();
if (hCount.c === 0) {
  const insH = db.prepare('INSERT OR IGNORE INTO horarios (area_key,area_nombre,horario,descripcion,responsable,color,bg) VALUES (?,?,?,?,?,?,?)');
  seedHorarios.forEach(h => insH.run(h.area_key,h.area_nombre,h.horario,h.descripcion,h.responsable,h.color,h.bg));
  const insE = db.prepare('INSERT OR IGNORE INTO horarios_empleados (area_key,nombre,rol,hora,iniciales,avatar_class) VALUES (?,?,?,?,?,?)');
  seedEmpleados.forEach(e => insE.run(e.area_key,e.nombre,e.rol,e.hora,e.iniciales,e.avatar_class));
}
const tCount = db.prepare('SELECT COUNT(*) as c FROM tareas').get();
if (tCount.c === 0) {
  const insT = db.prepare('INSERT INTO tareas (texto,estado,prioridad,area,asignado_a,asignado_por,vencimiento) VALUES (?,?,?,?,?,?,?)');
  seedTareas.forEach(t => insT.run(t.texto,t.estado,t.prioridad,t.area,t.asignado_a,t.asignado_por,t.vencimiento));
}

// Seed gamificación
const gCount = db.prepare('SELECT COUNT(*) as c FROM gamificacion').get();
if (gCount.c === 0) {
  const insG = db.prepare('INSERT INTO gamificacion (nombre,total_puntos,nivel,racha_dias,tareas_completadas,puntualidad,logros) VALUES (?,?,?,?,?,?,?)');
  seedGamificacion.forEach(g => insG.run(g.nombre,g.total_puntos,g.nivel,g.racha_dias,g.tareas_completadas,g.puntualidad,g.logros));
}

// Seed organigrama
const oCount = db.prepare('SELECT COUNT(*) as c FROM organigrama').get();
if (oCount.c === 0) {
  const insO = db.prepare('INSERT INTO organigrama (nombre,rol,supervisor,area,iniciales,color) VALUES (?,?,?,?,?,?)');
  seedOrganigrama.forEach(o => insO.run(o.nombre,o.rol,o.supervisor,o.area,o.iniciales,o.color));
}

/* ── MIDDLEWARE ─────────────────────────────────────── */
const FRONTEND = process.env.FRONTEND_URL || 'http://localhost';
app.use(cors({
  origin: [FRONTEND, 'http://localhost', 'http://127.0.0.1', /^http:\/\/localhost:\d+$/],
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
}));
app.use(express.json());
app.use(cookieParser());

/* ── JWT ────────────────────────────────────────────── */
const JWT_SECRET         = process.env.JWT_SECRET         || 'dev_secret_CHANGE_ME';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'dev_refresh_CHANGE_ME';

function signAccess(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role, area: user.area },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
}
function signRefresh(user, remember) {
  return jwt.sign({ id: user.id }, JWT_REFRESH_SECRET, { expiresIn: remember ? '30d' : '7d' });
}
function setRefreshCookie(res, token, remember) {
  res.cookie('refresh_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: (remember ? 30 : 7) * 24 * 60 * 60 * 1000,
    path: '/auth',
  });
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token  = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No autorizado' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch (e) { res.status(401).json({ error: 'Token inválido o expirado' }); }
}

function requireRole(...roles) {
  return (req, res, next) => {
    const jerarquia = { empleado:0, supervisor:1, rrhh:2, admin:3 };
    const userLevel  = jerarquia[req.user.role] ?? 0;
    const minLevel   = Math.min(...roles.map(r => jerarquia[r] ?? 99));
    if (userLevel >= minLevel) return next();
    res.status(403).json({ error: 'Acceso denegado: rol insuficiente' });
  };
}

/* ── EMAIL ──────────────────────────────────────────── */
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
  if (!transporter) { console.log('[DEV] Reset URL:', resetUrl); return; }
  await transporter.sendMail({
    from: process.env.SMTP_FROM || '"IMB" <no-reply@imb.com>',
    to: email,
    subject: 'Recuperá tu contraseña — IMB',
    html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;background:#07090f;color:#dde1ed;padding:2rem;border-radius:12px">
      <h1 style="font-size:1.4rem;margin-bottom:.5rem">Hola, ${name} 👋</h1>
      <p style="color:#5a6478;margin-bottom:1.5rem">Recibimos una solicitud para restablecer tu contraseña.</p>
      <a href="${resetUrl}" style="display:inline-block;background:#6366f1;color:#fff;font-weight:700;padding:.75rem 1.5rem;border-radius:8px;text-decoration:none">Restablecer contraseña →</a>
      <p style="margin-top:1.5rem;font-size:.8rem;color:#5a6478">Este enlace expira en 1 hora. Si no lo pediste, ignorá este email.</p>
    </div>`,
  });
}

/* ── GOOGLE OAUTH ───────────────────────────────────── */
const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/auth/google/callback`
);

/* ════════════════════════════════════════════════════════
   AUTH ROUTES
   ════════════════════════════════════════════════════════ */

// POST /auth/register
app.post('/auth/register', async (req, res) => {
  try {
    const { name, email, password, company, role, area } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: 'Nombre, email y contraseña son requeridos' });
    if (db.prepare('SELECT id FROM users WHERE email=?').get(email))
      return res.status(409).json({ error: 'Ya existe una cuenta con ese email' });
    if (password.length < 8)
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });

    // Primer usuario registrado → admin
    const countRow = db.prepare('SELECT COUNT(*) as c FROM users').get();
    const assignedRole = countRow.c === 0 ? 'admin' : (role || 'empleado');

    const hash   = await bcrypt.hash(password, 12);
    const result = db.prepare(
      'INSERT INTO users (name,email,password_hash,company,role,area,verified) VALUES (?,?,?,?,?,?,1)'
    ).run(name.trim(), email.toLowerCase().trim(), hash, company||null, assignedRole, area||null);

    const user   = db.prepare('SELECT * FROM users WHERE id=?').get(result.lastInsertRowid);
    const access = signAccess(user);
    const refresh= signRefresh(user, false);
    const rHash  = crypto.createHash('sha256').update(refresh).digest('hex');
    db.prepare('INSERT INTO refresh_tokens (user_id,token_hash,expires_at) VALUES (?,?,?)')
      .run(user.id, rHash, new Date(Date.now()+7*86400000).toISOString());
    setRefreshCookie(res, refresh, false);
    db.prepare("UPDATE users SET last_login=datetime('now') WHERE id=?").run(user.id);

    // Notificación de bienvenida
    db.prepare("INSERT INTO notificaciones (user_id,tipo,titulo,cuerpo) VALUES (?,?,?,?)")
      .run(user.id, 'bienvenida', '¡Bienvenido/a a IMB!', 'Tu cuenta fue creada correctamente. Explorá el portal y consultá cualquier duda al Asistente IMB.');

    res.json({ access_token:access, user:_safeUser(user) });
  } catch(e) {
    console.error('Register:', e);
    res.status(500).json({ error:'Error interno del servidor' });
  }
});

// POST /auth/login
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password, remember } = req.body;
    if (!email||!password) return res.status(400).json({ error:'Email y contraseña requeridos' });
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase().trim());
    if (!user||!user.password_hash) return res.status(401).json({ error:'Email o contraseña incorrectos' });
    if (!await bcrypt.compare(password, user.password_hash))
      return res.status(401).json({ error:'Email o contraseña incorrectos' });

    const access = signAccess(user);
    const refresh= signRefresh(user, !!remember);
    const rHash  = crypto.createHash('sha256').update(refresh).digest('hex');
    const days   = remember ? 30 : 7;
    db.prepare('INSERT INTO refresh_tokens (user_id,token_hash,expires_at,remember) VALUES (?,?,?,?)')
      .run(user.id, rHash, new Date(Date.now()+days*86400000).toISOString(), remember?1:0);
    setRefreshCookie(res, refresh, !!remember);
    db.prepare("UPDATE users SET last_login=datetime('now') WHERE id=?").run(user.id);
    res.json({ access_token:access, user:_safeUser(user) });
  } catch(e) {
    console.error('Login:', e);
    res.status(500).json({ error:'Error interno del servidor' });
  }
});

// POST /auth/refresh
app.post('/auth/refresh', (req, res) => {
  const token = req.cookies.refresh_token;
  if (!token) return res.status(401).json({ error:'Sin refresh token' });
  try {
    const payload = jwt.verify(token, JWT_REFRESH_SECRET);
    const hash    = crypto.createHash('sha256').update(token).digest('hex');
    const row     = db.prepare("SELECT * FROM refresh_tokens WHERE token_hash=? AND expires_at>datetime('now')").get(hash);
    if (!row) return res.status(401).json({ error:'Refresh token inválido o expirado' });
    const user = db.prepare('SELECT * FROM users WHERE id=?').get(payload.id);
    if (!user) return res.status(401).json({ error:'Usuario no encontrado' });
    res.json({ access_token: signAccess(user) });
  } catch(e) { res.status(401).json({ error:'Refresh token inválido' }); }
});

// POST /auth/logout
app.post('/auth/logout', (req, res) => {
  const token = req.cookies.refresh_token;
  if (token) {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    db.prepare('DELETE FROM refresh_tokens WHERE token_hash=?').run(hash);
  }
  res.clearCookie('refresh_token', { path:'/auth' });
  res.json({ ok:true });
});

// GET /auth/me
app.get('/auth/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT id,name,email,role,area,company,avatar,created_at FROM users WHERE id=?').get(req.user.id);
  if (!user) return res.status(404).json({ error:'Usuario no encontrado' });
  res.json({ user });
});

// POST /auth/forgot-password
app.post('/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error:'Email requerido' });
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase().trim());
    if (!user) return res.json({ ok:true });
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hash     = crypto.createHash('sha256').update(rawToken).digest('hex');
    db.prepare('DELETE FROM password_resets WHERE user_id=?').run(user.id);
    db.prepare('INSERT INTO password_resets (user_id,token_hash,expires_at) VALUES (?,?,?)')
      .run(user.id, hash, new Date(Date.now()+3600000).toISOString());
    const resetUrl = `${process.env.FRONTEND_URL||'http://localhost'}#reset-password?token=${rawToken}&id=${user.id}`;
    await sendResetEmail(user.email, user.name, resetUrl);
    res.json({ ok:true });
  } catch(e) {
    console.error('Forgot password:', e);
    res.status(500).json({ error:'Error enviando email' });
  }
});

// POST /auth/reset-password
app.post('/auth/reset-password', async (req, res) => {
  try {
    const { user_id, token, password } = req.body;
    if (!user_id||!token||!password) return res.status(400).json({ error:'Datos incompletos' });
    if (password.length<8) return res.status(400).json({ error:'Contraseña muy corta (mín 8 caracteres)' });
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const row  = db.prepare("SELECT * FROM password_resets WHERE user_id=? AND token_hash=? AND expires_at>datetime('now') AND used=0").get(user_id, hash);
    if (!row) return res.status(400).json({ error:'Token inválido o expirado' });
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await bcrypt.hash(password,12), user_id);
    db.prepare('UPDATE password_resets SET used=1 WHERE id=?').run(row.id);
    db.prepare('DELETE FROM refresh_tokens WHERE user_id=?').run(user_id);
    res.json({ ok:true });
  } catch(e) {
    console.error('Reset password:', e);
    res.status(500).json({ error:'Error restableciendo contraseña' });
  }
});

// GET /auth/users  — listar usuarios (solo admin/rrhh)
app.get('/auth/users', authMiddleware, requireRole('rrhh','admin'), (req, res) => {
  const users = db.prepare('SELECT id,name,email,role,area,company,created_at,last_login FROM users ORDER BY name').all();
  res.json({ users });
});

// PATCH /auth/users/:id/role  — cambiar rol de usuario
app.patch('/auth/users/:id/role', authMiddleware, requireRole('admin'), (req, res) => {
  const { role, area } = req.body;
  const validRoles = ['empleado','supervisor','rrhh','admin'];
  if (!validRoles.includes(role)) return res.status(400).json({ error:'Rol inválido' });
  db.prepare('UPDATE users SET role=?,area=? WHERE id=?').run(role, area||null, req.params.id);
  res.json({ ok:true });
});

/* GOOGLE OAUTH ─────────────────────────────────────── */
app.get('/auth/google', (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID)
    return res.status(501).json({ error:'Google OAuth no configurado' });
  const url = googleClient.generateAuthUrl({
    access_type:'offline', scope:['profile','email'], prompt:'select_account', state: req.query.remember||'0'
  });
  res.redirect(url);
});

app.get('/auth/google/callback', async (req, res) => {
  const FURL = process.env.FRONTEND_URL || 'http://localhost';
  try {
    const { code, state } = req.query;
    const { tokens } = await googleClient.getToken(code);
    googleClient.setCredentials(tokens);
    const ticket  = await googleClient.verifyIdToken({ idToken:tokens.id_token, audience:process.env.GOOGLE_CLIENT_ID });
    const { sub:googleId, email, name, picture } = ticket.getPayload();
    let user = db.prepare('SELECT * FROM users WHERE google_id=? OR email=?').get(googleId, email.toLowerCase());
    if (!user) {
      const countRow = db.prepare('SELECT COUNT(*) as c FROM users').get();
      const assignedRole = countRow.c === 0 ? 'admin' : 'empleado';
      const r = db.prepare('INSERT INTO users (name,email,google_id,avatar,role,verified) VALUES (?,?,?,?,?,1)')
        .run(name, email.toLowerCase(), googleId, picture||null, assignedRole);
      user = db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid);
    } else if (!user.google_id) {
      db.prepare('UPDATE users SET google_id=?,avatar=? WHERE id=?').run(googleId, picture||user.avatar, user.id);
      user = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    }
    const remember = state==='1';
    const access   = signAccess(user);
    const refresh  = signRefresh(user, remember);
    const rHash    = crypto.createHash('sha256').update(refresh).digest('hex');
    db.prepare('INSERT INTO refresh_tokens (user_id,token_hash,expires_at,remember) VALUES (?,?,?,?)')
      .run(user.id, rHash, new Date(Date.now()+(remember?30:7)*86400000).toISOString(), remember?1:0);
    setRefreshCookie(res, refresh, remember);
    db.prepare("UPDATE users SET last_login=datetime('now') WHERE id=?").run(user.id);
    res.redirect(`${FURL}#auth-callback?token=${access}`);
  } catch(e) {
    console.error('Google OAuth:', e);
    res.redirect(`${process.env.FRONTEND_URL||'http://localhost'}#login?error=google`);
  }
});

/* ════════════════════════════════════════════════════════
   HORARIOS ROUTES
   ════════════════════════════════════════════════════════ */

// GET /api/horarios — traer todos los horarios con empleados
app.get('/api/horarios', authMiddleware, (req, res) => {
  const areas = db.prepare('SELECT * FROM horarios ORDER BY area_key').all();
  const emps  = db.prepare('SELECT * FROM horarios_empleados ORDER BY area_key, nombre').all();
  const result = areas.map(a => ({
    ...a,
    empleados: emps.filter(e => e.area_key === a.area_key)
  }));
  res.json({ horarios: result });
});

// PUT /api/horarios/:area_key — actualizar horario (supervisor del área o rrhh+)
app.put('/api/horarios/:area_key', authMiddleware, (req, res) => {
  const { area_key } = req.params;
  const { horario, descripcion, responsable, empleados } = req.body;
  const jerarquia = { empleado:0, supervisor:1, rrhh:2, admin:3 };
  const userLevel = jerarquia[req.user.role] ?? 0;

  // Verificar permiso: rrhh+ puede editar todo, supervisor solo su área
  const areaRow = db.prepare('SELECT * FROM horarios WHERE area_key=?').get(area_key);
  if (!areaRow) return res.status(404).json({ error:'Área no encontrada' });
  if (userLevel < 2 && areaRow.responsable !== req.user.name)
    return res.status(403).json({ error:'Solo podés editar el horario de tu propia área' });

  db.prepare('UPDATE horarios SET horario=?,descripcion=?,responsable=?,updated_by=?,updated_at=datetime("now") WHERE area_key=?')
    .run(horario||areaRow.horario, descripcion||areaRow.descripcion, responsable||areaRow.responsable, req.user.id, area_key);

  // Actualizar empleados si se enviaron
  if (Array.isArray(empleados)) {
    empleados.forEach(e => {
      db.prepare('UPDATE horarios_empleados SET hora=? WHERE area_key=? AND nombre=?')
        .run(e.hora, area_key, e.nombre);
    });
  }

  res.json({ ok: true });
});

/* ════════════════════════════════════════════════════════
   TAREAS ROUTES
   ════════════════════════════════════════════════════════ */

// GET /api/tareas — mis tareas o las de mi área (supervisor) o todas (rrhh+)
app.get('/api/tareas', authMiddleware, (req, res) => {
  const jerarquia = { empleado:0, supervisor:1, rrhh:2, admin:3 };
  const userLevel = jerarquia[req.user.role] ?? 0;

  let tareas;
  if (userLevel >= 2) {
    // rrhh+ ve todas
    tareas = db.prepare('SELECT * FROM tareas ORDER BY vencimiento ASC, created_at DESC').all();
  } else if (userLevel >= 1) {
    // supervisor ve las de su área
    tareas = db.prepare('SELECT * FROM tareas WHERE area=? OR asignado_por=? ORDER BY vencimiento ASC, created_at DESC')
      .all(req.user.area || '', req.user.name || '');
  } else {
    // empleado solo las propias
    tareas = db.prepare('SELECT * FROM tareas WHERE asignado_a=? ORDER BY vencimiento ASC, created_at DESC')
      .all(req.user.name || '');
  }
  res.json({ tareas });
});

// POST /api/tareas — crear tarea (supervisor+)
app.post('/api/tareas', authMiddleware, requireRole('supervisor','rrhh','admin'), (req, res) => {
  const { texto, estado, prioridad, area, asignado_a, vencimiento } = req.body;
  if (!texto || !asignado_a) return res.status(400).json({ error:'texto y asignado_a son requeridos' });
  const result = db.prepare(
    'INSERT INTO tareas (texto,estado,prioridad,area,asignado_a,asignado_por,vencimiento) VALUES (?,?,?,?,?,?,?)'
  ).run(texto, estado||'pendiente', prioridad||'media', area||null, asignado_a, req.user.name||'', vencimiento||null);

  // Notificar al empleado
  const emp = db.prepare('SELECT id FROM users WHERE name=?').get(asignado_a);
  if (emp) {
    db.prepare("INSERT INTO notificaciones (user_id,tipo,titulo,cuerpo) VALUES (?,?,?,?)")
      .run(emp.id, 'tarea', 'Nueva tarea asignada', `${req.user.name} te asignó: "${texto}"`);
  }

  res.json({ ok:true, id: result.lastInsertRowid });
});

// PATCH /api/tareas/:id — actualizar estado
app.patch('/api/tareas/:id', authMiddleware, (req, res) => {
  const { estado, prioridad, vencimiento, texto } = req.body;
  const tarea = db.prepare('SELECT * FROM tareas WHERE id=?').get(req.params.id);
  if (!tarea) return res.status(404).json({ error:'Tarea no encontrada' });

  const jerarquia = { empleado:0, supervisor:1, rrhh:2, admin:3 };
  const userLevel = jerarquia[req.user.role] ?? 0;
  // Empleado solo puede actualizar el estado de sus propias tareas
  if (userLevel < 1 && tarea.asignado_a !== req.user.name)
    return res.status(403).json({ error:'No podés modificar tareas de otros empleados' });

  db.prepare(`UPDATE tareas SET 
    estado=COALESCE(?,estado),
    prioridad=COALESCE(?,prioridad),
    vencimiento=COALESCE(?,vencimiento),
    texto=COALESCE(?,texto),
    updated_at=datetime('now')
    WHERE id=?`
  ).run(estado||null, prioridad||null, vencimiento||null, texto||null, req.params.id);

  res.json({ ok:true });
});

// DELETE /api/tareas/:id — eliminar (supervisor+)
app.delete('/api/tareas/:id', authMiddleware, requireRole('supervisor','rrhh','admin'), (req, res) => {
  db.prepare('DELETE FROM tareas WHERE id=?').run(req.params.id);
  res.json({ ok:true });
});

/* ════════════════════════════════════════════════════════
   ASISTENCIA ROUTES
   ════════════════════════════════════════════════════════ */

// GET /api/asistencia — obtener asistencia del usuario o de todos (rrhh+)
app.get('/api/asistencia', authMiddleware, (req, res) => {
  const { fecha } = req.query;
  let query = 'SELECT a.*, u.name, u.area FROM asistencia a JOIN users u ON a.user_id = u.id';
  let params = [];
  
  if (!tieneAcceso('rrhh')) {
    query += ' WHERE a.user_id = ?';
    params.push(req.user.id);
  }
  
  if (fecha) {
    query += (params.length ? ' AND' : ' WHERE') + ' a.fecha = ?';
    params.push(fecha);
  }
  
  query += ' ORDER BY a.fecha DESC, u.name ASC';
  
  const registros = db.prepare(query).all(...params);
  res.json({ asistencia: registros });
});

// POST /api/asistencia — marcar entrada o salida
app.post('/api/asistencia', authMiddleware, (req, res) => {
  const { tipo, modalidad } = req.body; // tipo: 'entrada' o 'salida'
  const hoy = new Date().toISOString().slice(0, 10);
  const ahora = new Date().toTimeString().slice(0, 5);
  
  if (!['entrada', 'salida'].includes(tipo)) return res.status(400).json({ error: 'tipo debe ser entrada o salida' });
  
  // Verificar si ya existe registro para hoy
  const existente = db.prepare('SELECT * FROM asistencia WHERE user_id=? AND fecha=?').get(req.user.id, hoy);
  
  if (tipo === 'entrada') {
    if (existente && existente.entrada) return res.status(400).json({ error: 'Ya marcaste entrada hoy' });
    
    if (existente) {
      db.prepare('UPDATE asistencia SET entrada=?, modalidad=?, updated_at=datetime("now") WHERE id=?')
        .run(ahora, modalidad || 'presencial', existente.id);
    } else {
      db.prepare('INSERT INTO asistencia (user_id, fecha, entrada, modalidad) VALUES (?, ?, ?, ?)')
        .run(req.user.id, hoy, ahora, modalidad || 'presencial');
    }
  } else { // salida
    if (!existente || !existente.entrada) return res.status(400).json({ error: 'Primero debes marcar entrada' });
    if (existente.salida) return res.status(400).json({ error: 'Ya marcaste salida hoy' });
    
    db.prepare('UPDATE asistencia SET salida=?, updated_at=datetime("now") WHERE id=?')
      .run(ahora, existente.id);
  }
  
  res.json({ ok: true, tipo, hora: ahora });
});

/* ════════════════════════════════════════════════════════
   NOTIFICACIONES ROUTES
   ════════════════════════════════════════════════════════ */

// GET /api/notificaciones
app.get('/api/notificaciones', authMiddleware, (req, res) => {
  const notifs = db.prepare('SELECT * FROM notificaciones WHERE user_id=? ORDER BY created_at DESC LIMIT 30').all(req.user.id);
  const unread = db.prepare('SELECT COUNT(*) as c FROM notificaciones WHERE user_id=? AND leida=0').get(req.user.id);
  res.json({ notificaciones: notifs, unread: unread.c });
});

// PATCH /api/notificaciones/leer — marcar todas como leídas
app.patch('/api/notificaciones/leer', authMiddleware, (req, res) => {
  db.prepare('UPDATE notificaciones SET leida=1 WHERE user_id=?').run(req.user.id);
  res.json({ ok:true });
});

// POST /api/notificaciones  — crear (solo admin/rrhh para broadcast)
app.post('/api/notificaciones', authMiddleware, requireRole('rrhh','admin'), (req, res) => {
  const { user_ids, tipo, titulo, cuerpo } = req.body;
  if (!titulo) return res.status(400).json({ error:'titulo requerido' });
  const ins = db.prepare("INSERT INTO notificaciones (user_id,tipo,titulo,cuerpo) VALUES (?,?,?,?)");
  if (Array.isArray(user_ids) && user_ids.length > 0) {
    user_ids.forEach(uid => ins.run(uid, tipo||'info', titulo, cuerpo||''));
  } else {
    // Broadcast a todos
    const all = db.prepare('SELECT id FROM users').all();
    all.forEach(u => ins.run(u.id, tipo||'info', titulo, cuerpo||''));
  }
  res.json({ ok:true });
});

/* ════════════════════════════════════════════════════════
   ASISTENTE VIRTUAL — PROXY ANTHROPIC
   ════════════════════════════════════════════════════════ */

const SYSTEM_ASISTENTE = `Sos el asistente virtual de IMB (empresa argentina). Tu rol es ayudar a los empleados con preguntas sobre:

VACACIONES Y LICENCIAS:
- Mínimo 6 meses de antigüedad para solicitar vacaciones
- Días según antigüedad: 1-5 años → 14 días, 5-10 años → 21 días, 10-20 años → 28 días, más de 20 → 35 días
- Solicitar con al menos 30 días de anticipación a RRHH
- Fecha la aprueba RRHH considerando necesidades del área

PERMISOS:
- Permiso de hasta 2 días: aprobado por tu supervisor directo
- Permiso de más de 2 días o permisos especiales: RRHH directamente
- Permisos especiales: enfermedad (con certificado), duelo, matrimonio, paternidad/maternidad
- Avisar ANTES del inicio del turno por cualquier ausencia

AUSENCIAS:
- Toda ausencia sin aviso previo queda como FALTA INJUSTIFICADA
- Las faltas injustificadas pueden generar descuento proporcional en el sueldo
- 3 o más faltas injustificadas en el mes generan un apercibimiento formal

CONTACTOS INTERNOS:
- Sueldo, liquidación, ART, licencias → RRHH: Laura Méndez
- Permisos cortos (hasta 2 días) → Tu supervisor de área
- Legal, contratos → Legal y Finanzas: Romina Castro
- IT, sistemas, accesos → Departamento de Producto (Matías Ruiz)
- Ventas y comisiones → Supervisor de Ventas: Carlos Flores

HORARIOS:
- Cada área define su horario. Ver sección "Horarios" en el portal
- Los horarios los actualiza el responsable de cada área

RECURSOS:
- Los documentos y políticas están en la sección "Recursos" del portal
- Código de conducta, política de gastos, guías de beneficios: disponibles allí

Respondé siempre en español, de manera cordial, clara y concisa. Si no tenés información específica de la empresa, indicá que el empleado consulte en Recursos o contacte a RRHH.`;

app.post('/api/chat', authMiddleware, async (req, res) => {
  const { messages } = req.body;
  if (!Array.isArray(messages) || messages.length === 0)
    return res.status(400).json({ error:'messages requerido' });

  const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_KEY)
    return res.status(501).json({ error:'Anthropic API key no configurada en .env (ANTHROPIC_API_KEY)' });

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type':         'application/json',
        'x-api-key':            ANTHROPIC_KEY,
        'anthropic-version':    '2023-06-01',
      },
      body: JSON.stringify({
        model:      'claude-sonnet-4-20250514',
        max_tokens: 600,
        system:     SYSTEM_ASISTENTE,
        messages:   messages.slice(-10),
      })
    });

    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || 'Error API' });

    const reply = data.content?.[0]?.text || '';

    // Log opcional
    const lastMsg = messages[messages.length-1]?.content || '';
    db.prepare('INSERT INTO chat_logs (user_id,pregunta,respuesta) VALUES (?,?,?)').run(req.user.id, lastMsg, reply);

    res.json({ reply });
  } catch(e) {
    console.error('Chat proxy:', e);
    res.status(500).json({ error:'Error conectando con el asistente' });
  }
});

/* ════════════════════════════════════════════════════════
   GAMIFICACIÓN ROUTES
   ════════════════════════════════════════════════════════ */

// GET /api/gamificacion — obtener ranking y puntos
app.get('/api/gamificacion', authMiddleware, (req, res) => {
  const ranking = db.prepare('SELECT * FROM gamificacion ORDER BY total_puntos DESC').all();
  const miData = db.prepare('SELECT * FROM gamificacion WHERE nombre=?').get(req.user.name || '');
  res.json({ ranking, miData: miData || null });
});

// POST /api/gamificacion/:nombre/puntos — sumar puntos
app.post('/api/gamificacion/:nombre/puntos', authMiddleware, requireRole('supervisor','rrhh','admin'), (req, res) => {
  const { puntos, motivo } = req.body;
  if (!puntos || isNaN(puntos)) return res.status(400).json({ error:'puntos requerido y debe ser un número' });
  
  const data = db.prepare('SELECT * FROM gamificacion WHERE nombre=?').get(req.params.nombre);
  if (!data) return res.status(404).json({ error:'Usuario no encontrado en gamificación' });
  
  const nuevoTotal = data.total_puntos + parseInt(puntos);
  db.prepare('UPDATE gamificacion SET total_puntos=?, updated_at=datetime(\'now\') WHERE nombre=?')
    .run(nuevoTotal, req.params.nombre);
  
  // Notificar al usuario
  const user = db.prepare('SELECT id FROM users WHERE name=?').get(req.params.nombre);
  if (user) {
    db.prepare("INSERT INTO notificaciones (user_id,tipo,titulo,cuerpo) VALUES (?,?,?,?)")
      .run(user.id, 'gamificacion', '🏆 +' + puntos + ' puntos', motivo || 'Por tu desempeño');
  }
  
  res.json({ ok:true, total: nuevoTotal });
});

// GET /api/gamificacion/preguntas — obtener preguntas del día
app.get('/api/gamificacion/preguntas', authMiddleware, (req, res) => {
  const preguntas = [
    { preg:'¿Cuántos días de vacaciones corresponden al primer año de trabajo?', ops:['7 días','14 días','21 días','30 días'], resp:1, exp:'Según la LCT Argentina, los trabajadores con menos de 5 años de antigüedad tienen derecho a 14 días hábiles de vacaciones.' },
    { preg:'¿Con qué anticipación mínima se deben solicitar las vacaciones en IMB?', ops:['1 semana','2 semanas','30 días','60 días'], resp:2, exp:'La política de IMB requiere solicitar vacaciones con al menos 30 días de anticipación a RRHH.' },
    { preg:'¿Quién aprueba permisos de hasta 2 días?', ops:['RRHH','El CEO','El supervisor directo','Legal'], resp:2, exp:'Los permisos cortos (hasta 2 días) son aprobados por el supervisor directo del área.' },
    { preg:'¿Qué ocurre con 3 o más faltas injustificadas en el mes?', ops:['Descuento proporcional','Apercibimiento formal','Suspensión','Ninguna consecuencia'], resp:1, exp:'Tres o más faltas injustificadas generan un apercibimiento formal según la política de IMB.' },
    { preg:'¿Cuál es el horario de atención al empleado del área RRHH?', ops:['08:00–17:00','09:00–17:00','10:00–18:00','09:00–20:00'], resp:1, exp:'RRHH atiende a empleados de 09:00 a 17:00, aunque el horario del área es hasta las 18:00.' },
  ];
  const idx = new Date().getDate() % preguntas.length;
  res.json({ pregunta: preguntas[idx], dia: new Date().toISOString().slice(0,10) });
});

/* ════════════════════════════════════════════════════════
   ORGANIGRAMA ROUTES
   ════════════════════════════════════════════════════════ */

// GET /api/organigrama — obtener estructura completa
app.get('/api/organigrama', authMiddleware, (req, res) => {
  const todos = db.prepare('SELECT * FROM organigrama ORDER BY supervisor ASC, nombre ASC').all();
  
  // Construir árbol
  function buildTree(nombre = null) {
    const items = todos.filter(o => o.supervisor === nombre);
    return {
      data: todos.find(o => o.nombre === nombre),
      hijos: items.map(item => buildTree(item.nombre))
    };
  }
  
  const arbol = buildTree('Dirección General');
  const plano = todos;
  res.json({ arbol, plano });
});

// PUT /api/organigrama/:nombre — actualizar posición
app.put('/api/organigrama/:nombre', authMiddleware, requireRole('supervisor','rrhh','admin'), (req, res) => {
  const { rol, supervisor, area, color } = req.body;
  const data = db.prepare('SELECT * FROM organigrama WHERE nombre=?').get(req.params.nombre);
  if (!data) return res.status(404).json({ error:'Persona no encontrada en organigrama' });
  
  db.prepare(`UPDATE organigrama SET 
    rol=COALESCE(?,rol),
    supervisor=COALESCE(?,supervisor),
    area=COALESCE(?,area),
    color=COALESCE(?,color),
    updated_at=datetime('now')
    WHERE nombre=?`
  ).run(rol||null, supervisor||null, area||null, color||null, req.params.nombre);
  
  res.json({ ok:true });
});

// POST /api/organigrama — agregar persona
app.post('/api/organigrama', authMiddleware, requireRole('rrhh','admin'), (req, res) => {
  const { nombre, rol, supervisor, area, iniciales, color } = req.body;
  if (!nombre || !rol) return res.status(400).json({ error:'nombre y rol requeridos' });
  
  const ini = iniciales || nombre.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
  const result = db.prepare(
    'INSERT INTO organigrama (nombre,rol,supervisor,area,iniciales,color) VALUES (?,?,?,?,?,?)'
  ).run(nombre, rol, supervisor||null, area||null, ini, color||'#6366f1');
  
  res.json({ ok:true, id: result.lastInsertRowid });
});

// DELETE /api/organigrama/:nombre — eliminar persona
app.delete('/api/organigrama/:nombre', authMiddleware, requireRole('rrhh','admin'), (req, res) => {
  db.prepare('DELETE FROM organigrama WHERE nombre=?').run(req.params.nombre);
  res.json({ ok:true });
});

/* ── HEALTH ─────────────────────────────────────────── */
app.get('/health', (req, res) => res.json({ ok:true, time:new Date().toISOString(), db:'imb.db' }));

/* ── HELPER ─────────────────────────────────────────── */
function _safeUser(u) {
  return { id:u.id, name:u.name, email:u.email, role:u.role, area:u.area, company:u.company };
}

/* ── ARRANQUE ───────────────────────────────────────── */
app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════╗
║  IMB Backend — Puerto ${PORT}                     ║
╠══════════════════════════════════════════════╣
║  AUTH                                        ║
║  POST   /auth/login                          ║
║  POST   /auth/register                       ║
║  POST   /auth/refresh                        ║
║  POST   /auth/logout                         ║
║  GET    /auth/me                             ║
║  GET    /auth/users         (rrhh+)          ║
║                                              ║
║  HORARIOS                                    ║
║  GET    /api/horarios                        ║
║  PUT    /api/horarios/:key  (supervisor+)    ║
║                                              ║
║  TAREAS                                      ║
║  GET    /api/tareas                          ║
║  POST   /api/tareas         (supervisor+)    ║
║  PATCH  /api/tareas/:id                      ║
║  DELETE /api/tareas/:id     (supervisor+)    ║
║                                              ║
║  ASISTENCIA                                 ║
║  GET    /api/asistencia                      ║
║  POST   /api/asistencia                      ║
║                                              ║
║  GAMIFICACIÓN                                ║
║  GET    /api/gamificacion                    ║
║  POST   /api/gamificacion/:nombre/puntos     ║
║  GET    /api/gamificacion/preguntas          ║
║                                              ║
║  ORGANIGRAMA                                 ║
║  GET    /api/organigrama                     ║
║  POST   /api/organigrama    (rrhh+)          ║
║  PUT    /api/organigrama/:nombre (supervisor+)║
║  DELETE /api/organigrama/:nombre (rrhh+)     ║
║                                              ║
║  NOTIFICACIONES                              ║
║  GET    /api/notificaciones                  ║
║  PATCH  /api/notificaciones/leer             ║
║  POST   /api/notificaciones (rrhh+)          ║
║                                              ║
║  ASISTENTE                                   ║
║  POST   /api/chat           (asistente IA)   ║
║                                              ║
║  HEALTH                                      ║
║  GET    /health                              ║
╚══════════════════════════════════════════════╝
`);
  if (process.env.JWT_SECRET === 'dev_secret_CHANGE_ME')
    console.warn('⚠️  Usando JWT_SECRET de desarrollo. Configurá .env en producción.\n');
  if (!process.env.ANTHROPIC_API_KEY)
    console.warn('⚠️  ANTHROPIC_API_KEY no definida. El asistente usará la API directamente desde el cliente.\n');
});
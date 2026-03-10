// ============================================================
//  Cuaderno Pedagógico Digital — Servidor Backend
//  Node.js + Express + SQLite (better-sqlite3)
// ============================================================

const express  = require('express');
const Database = require('better-sqlite3');
const bcrypt   = require('bcryptjs');
const crypto   = require('crypto');
const path     = require('path');
const { exec } = require('child_process');

const app  = express();
const PORT = process.env.PORT || 3000;
const AUTO_OPEN = process.env.NO_BROWSER !== '1'; // set NO_BROWSER=1 to disable

function openBrowser(url) {
  const platform = process.platform;
  const cmd = platform === 'win32'  ? `start "" "${url}"` :
              platform === 'darwin' ? `open "${url}"` :
              `xdg-open "${url}" 2>/dev/null || sensible-browser "${url}" 2>/dev/null || true`;
  setTimeout(() => exec(cmd), 1500);
}

// ── Base de datos ─────────────────────────────────────────
const db = new Database(path.join(__dirname, 'cuaderno.db'), {
  // WAL mode: mejor rendimiento en lecturas/escrituras concurrentes
  pragma: { journal_mode: 'WAL', foreign_keys: 'ON' }
});

// Esquema inicial
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    username     TEXT    UNIQUE NOT NULL,
    password_hash TEXT   NOT NULL,
    role         TEXT    DEFAULT 'teacher',
    data         TEXT    DEFAULT '{}',
    created_at   TEXT    DEFAULT (datetime('now')),
    updated_at   TEXT    DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    expires_at TEXT    NOT NULL,
    created_at TEXT    DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
`);

// ── Usuario por defecto ───────────────────────────────────
(function seedDefaultUser() {
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get('docente');
  if (!existing) {
    const hash = bcrypt.hashSync('1234', 10);
    db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)').run('docente', hash, 'admin');
    console.log('✓ Usuario por defecto creado: docente / 1234');
  }
})();

// ── Middlewares ───────────────────────────────────────────
app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── Auth middleware ────────────────────────────────────────
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token  = header.replace(/^Bearer\s+/, '').trim();
  if (!token) return res.status(401).json({ error: 'No autenticado' });

  const session = db.prepare(`
    SELECT s.*, u.id as uid, u.username, u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now')
  `).get(token);

  if (!session) return res.status(401).json({ error: 'Sesión expirada. Inicia sesión de nuevo.' });

  req.userId   = session.uid;
  req.username = session.username;
  req.role     = session.role;
  next();
}

// ── Limpiar sesiones expiradas (cada hora) ─────────────────
setInterval(() => {
  const deleted = db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  if (deleted.changes > 0) console.log(`🧹 ${deleted.changes} sesiones expiradas eliminadas`);
}, 60 * 60 * 1000);

// ═══════════════════════════════════════════════════════════
//  RUTAS DE AUTENTICACIÓN
// ═══════════════════════════════════════════════════════════

// POST /api/login
app.post('/api/login', (req, res) => {
  const { username, password, keepSession } = req.body;

  if (!username || !password)
    return res.status(400).json({ error: 'Faltan credenciales' });

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

  if (!user || !bcrypt.compareSync(String(password), user.password_hash))
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });

  // Crear token seguro
  const token    = crypto.randomBytes(40).toString('hex');
  const days     = keepSession ? 30 : 1;
  const expires  = new Date(Date.now() + days * 86400 * 1000)
    .toISOString().replace('T', ' ').slice(0, 19);

  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, user.id, expires);

  // Devolver token + datos del usuario
  let data = {};
  try { data = JSON.parse(user.data || '{}'); } catch (e) {}

  res.json({ token, username: user.username, role: user.role, data });
});

// POST /api/logout
app.post('/api/logout', requireAuth, (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/, '');
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.json({ ok: true });
});

// GET /api/session  — verifica si el token sigue válido
app.get('/api/session', requireAuth, (req, res) => {
  const user = db.prepare('SELECT username, role, updated_at FROM users WHERE id = ?').get(req.userId);
  res.json({ valid: true, username: user.username, role: user.role, updatedAt: user.updated_at });
});

// ═══════════════════════════════════════════════════════════
//  RUTAS DE DATOS
// ═══════════════════════════════════════════════════════════

// GET /api/state  — carga todo el estado del docente
app.get('/api/state', requireAuth, (req, res) => {
  const user = db.prepare('SELECT data, username, updated_at FROM users WHERE id = ?').get(req.userId);
  let data = {};
  try { data = JSON.parse(user.data || '{}'); } catch (e) {}
  res.json({ data, username: user.username, updatedAt: user.updated_at });
});

// PUT /api/state  — guarda todo el estado del docente
app.put('/api/state', requireAuth, (req, res) => {
  // req.body es el objeto state completo
  const serialized = JSON.stringify(req.body);
  db.prepare(`
    UPDATE users SET data = ?, updated_at = datetime('now') WHERE id = ?
  `).run(serialized, req.userId);
  res.json({ ok: true, savedAt: new Date().toISOString() });
});

// ═══════════════════════════════════════════════════════════
//  RUTAS DE GESTIÓN DE USUARIOS (solo admin)
// ═══════════════════════════════════════════════════════════

// GET /api/users  — lista de usuarios
app.get('/api/users', requireAuth, (req, res) => {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Acceso denegado' });
  const users = db.prepare('SELECT id, username, role, created_at, updated_at FROM users').all();
  res.json(users);
});

// POST /api/users  — crear nuevo docente
app.post('/api/users', requireAuth, (req, res) => {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Acceso denegado' });
  const { username, password, role } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Faltan campos' });

  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (exists) return res.status(409).json({ error: 'El usuario ya existe' });

  const hash = bcrypt.hashSync(String(password), 10);
  const result = db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)').run(username, hash, role || 'teacher');
  res.json({ ok: true, id: result.lastInsertRowid });
});

// PUT /api/users/:id/password  — cambiar contraseña
app.put('/api/users/:id/password', requireAuth, (req, res) => {
  const targetId = parseInt(req.params.id);
  // Sólo el propio usuario o un admin puede cambiar la contraseña
  if (req.userId !== targetId && req.role !== 'admin')
    return res.status(403).json({ error: 'Acceso denegado' });

  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 4)
    return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 4 caracteres' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });

  // Si no es admin, verificar contraseña actual
  if (req.role !== 'admin') {
    if (!bcrypt.compareSync(String(currentPassword || ''), user.password_hash))
      return res.status(401).json({ error: 'Contraseña actual incorrecta' });
  }

  const hash = bcrypt.hashSync(String(newPassword), 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, targetId);
  // Invalidar otras sesiones del usuario
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(targetId, (req.headers.authorization || '').replace(/^Bearer\s+/, ''));
  res.json({ ok: true });
});

// DELETE /api/users/:id
app.delete('/api/users/:id', requireAuth, (req, res) => {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Acceso denegado' });
  const targetId = parseInt(req.params.id);
  if (targetId === req.userId) return res.status(400).json({ error: 'No puedes eliminarte a ti mismo' });
  db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════
//  BACKUP / RESTORE (admin)
// ═══════════════════════════════════════════════════════════

// GET /api/backup  — descarga JSON completo de todos los docentes
app.get('/api/backup', requireAuth, (req, res) => {
  if (req.role !== 'admin') return res.status(403).json({ error: 'Acceso denegado' });
  const users = db.prepare('SELECT id, username, role, data, created_at, updated_at FROM users').all();
  const backup = {
    exportedAt: new Date().toISOString(),
    version: '1.0',
    users: users.map(u => ({ ...u, data: JSON.parse(u.data || '{}') }))
  };
  res.setHeader('Content-Disposition', `attachment; filename="backup_cuaderno_${Date.now()}.json"`);
  res.json(backup);
});

// ── Fallback SPA ───────────────────────────────────────────
// GET /api/time  — devuelve la hora exacta del servidor (sin auth, para sincronizar)
app.get('/api/time', (req, res) => {
  res.json({ serverTime: Date.now(), iso: new Date().toISOString() });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Arrancar ───────────────────────────────────────────────
app.listen(PORT, () => {
  const url = `http://localhost:${PORT}`;
  console.log('');
  console.log('╔══════════════════════════════════════════╗');
  console.log('║   Cuaderno Pedagógico Digital v1.0       ║');
  console.log(`║   ${url}                   ║`);
  console.log('╚══════════════════════════════════════════╝');
  console.log('');
  console.log('  Usuario: docente');
  console.log('  Clave:   1234');
  console.log('');
  console.log('  Para detener: Ctrl+C');
  console.log('');
  if (AUTO_OPEN) openBrowser(url);
});

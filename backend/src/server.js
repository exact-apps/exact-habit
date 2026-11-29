import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import rateLimit from 'express-rate-limit';

const { Pool } = pg;
const required = ['DATABASE_URL', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}
if (process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be at least 32 characters.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: Number(process.env.DB_POOL_SIZE || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
const origins = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    if (!origin || origins.includes('*') || origins.includes(origin)) return cb(null, true);
    return cb(new Error('Origin not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '256kb' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }));

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const appKeyPattern = /^[a-z0-9][a-z0-9-]{1,48}$/;
const signToken = user => jwt.sign({ sub: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '7d', issuer: 'exact-apps-api', audience: 'exact-apps-clients' });

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    if (!token) throw new Error('Missing token');
    const payload = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'exact-apps-api', audience: 'exact-apps-clients' });
    req.userId = payload.sub;
    req.userEmail = payload.email;
    next();
  } catch {
    res.status(401).json({ error: 'Please sign in again.' });
  }
}

app.get('/health', async (_req, res) => {
  try {
    await pool.query('select 1');
    res.json({ status: 'ok', service: 'exact-apps-api', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!emailPattern.test(email) || email.length > 254) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 10 || password.length > 128) return res.status(400).json({ error: 'Password must be between 10 and 128 characters.' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query('insert into users (email, password_hash) values ($1, $2) returning id, email, created_at', [email, hash]);
    const user = result.rows[0];
    res.status(201).json({ user, token: signToken(user) });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'An account with that email already exists.' });
    console.error('Register failed:', error.message);
    res.status(500).json({ error: 'Could not create your account.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  try {
    const result = await pool.query('select id, email, password_hash, created_at from users where email = $1', [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
    res.json({ user: { id: user.id, email: user.email, created_at: user.created_at }, token: signToken(user) });
  } catch (error) {
    console.error('Login failed:', error.message);
    res.status(500).json({ error: 'Could not sign in.' });
  }
});

app.get('/api/auth/me', auth, async (req, res) => {
  const result = await pool.query('select id, email, created_at from users where id = $1', [req.userId]);
  if (!result.rowCount) return res.status(401).json({ error: 'Account no longer exists.' });
  res.json({ user: result.rows[0] });
});

// Each app uses a stable key, e.g. "exact-habit". A user can only access their own record.
app.get('/api/apps/:appKey/data', auth, async (req, res) => {
  const { appKey } = req.params;
  if (!appKeyPattern.test(appKey)) return res.status(400).json({ error: 'Invalid app key.' });
  try {
    const result = await pool.query('select data, updated_at from app_data where user_id = $1 and app_key = $2', [req.userId, appKey]);
    res.json({ data: result.rows[0]?.data ?? null, updated_at: result.rows[0]?.updated_at ?? null });
  } catch (error) {
    console.error('Read data failed:', error.message);
    res.status(500).json({ error: 'Could not load app data.' });
  }
});

app.put('/api/apps/:appKey/data', auth, async (req, res) => {
  const { appKey } = req.params;
  if (!appKeyPattern.test(appKey)) return res.status(400).json({ error: 'Invalid app key.' });
  if (req.body?.data === undefined) return res.status(400).json({ error: 'A data field is required.' });
  const data = JSON.stringify(req.body.data);
  if (Buffer.byteLength(data, 'utf8') > 200_000) return res.status(413).json({ error: 'App data is too large (200 KB maximum).' });
  try {
    const result = await pool.query(
      `insert into app_data (user_id, app_key, data) values ($1, $2, $3::jsonb)
       on conflict (user_id, app_key) do update set data = excluded.data, updated_at = now()
       returning updated_at`,
      [req.userId, appKey, data]
    );
    res.json({ saved: true, updated_at: result.rows[0].updated_at });
  } catch (error) {
    console.error('Save data failed:', error.message);
    res.status(500).json({ error: 'Could not save app data.' });
  }
});

app.delete('/api/apps/:appKey/data', auth, async (req, res) => {
  const { appKey } = req.params;
  if (!appKeyPattern.test(appKey)) return res.status(400).json({ error: 'Invalid app key.' });
  await pool.query('delete from app_data where user_id = $1 and app_key = $2', [req.userId, appKey]);
  res.json({ deleted: true });
});

app.use((err, _req, res, _next) => {
  if (err.message === 'Origin not allowed by CORS') return res.status(403).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error.' });
});

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, '0.0.0.0', () => console.log(`Exact Apps API listening on port ${port}`));
async function shutdown() {
  server.close(async () => { await pool.end(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

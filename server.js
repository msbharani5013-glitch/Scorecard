require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');

const app = express();
app.use(express.json({ limit: '2mb' }));

// index.html lives right next to server.js — no subfolder needed.
const indexPath = path.join(__dirname, 'index.html');

app.get('/', (req, res) => {
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(500).send('index.html not found next to server.js — check your uploaded files.');
  }
});

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL environment variable. Set it to your Postgres connection string.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

async function ensureSchemaAndSeed() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schema);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS c FROM subjects');
  if (rows[0].c === 0) {
    const physics = uid();
    const mechanics = uid();
    const optics = uid();
    const chemistry = uid();
    const organic = uid();
    await pool.query('INSERT INTO subjects (id, name) VALUES ($1,$2), ($3,$4)', [physics, 'Physics', chemistry, 'Chemistry']);
    await pool.query('INSERT INTO topics (id, subject_id, name) VALUES ($1,$2,$3), ($4,$2,$5)', [mechanics, physics, 'Mechanics', optics, 'Optics']);
    await pool.query('INSERT INTO topics (id, subject_id, name) VALUES ($1,$2,$3)', [organic, chemistry, 'Organic']);
    await pool.query(
      'INSERT INTO chapters (id, topic_id, name) VALUES ($1,$2,$3), ($4,$2,$5), ($6,$7,$8), ($9,$7,$10), ($11,$12,$13)',
      [uid(), mechanics, 'Kinematics', uid(), "Newton's Laws", uid(), optics, 'Reflection', uid(), 'Refraction', uid(), organic, 'Hydrocarbons']
    );
    console.log('Seeded starter subjects/topics/chapters.');
  }
}

/* ---------- READ everything the frontend needs in one call ---------- */
app.get('/api/data', async (req, res) => {
  try {
    const subs = (await pool.query('SELECT id, name FROM subjects ORDER BY name')).rows;
    const topics = (await pool.query('SELECT id, subject_id, name FROM topics ORDER BY name')).rows;
    const chapters = (await pool.query('SELECT id, topic_id, name FROM chapters ORDER BY name')).rows;
    const testsRaw = (await pool.query(
      `SELECT id, to_char(test_date,'YYYY-MM-DD') AS date, subject_id AS subject,
              topic_id AS topic, chapter_id AS chapter, total, correct, wrong
       FROM tests ORDER BY test_date ASC`
    )).rows;
    const mistakes = (await pool.query('SELECT id, test_id, question, remark FROM mistakes')).rows;

    const subjects = subs.map(s => ({
      id: s.id,
      name: s.name,
      topics: topics.filter(t => t.subject_id === s.id).map(t => ({
        id: t.id,
        name: t.name,
        chapters: chapters.filter(c => c.topic_id === t.id).map(c => ({ id: c.id, name: c.name }))
      }))
    }));

    const tests = testsRaw.map(t => ({
      ...t,
      mistakes: mistakes.filter(m => m.test_id === t.id).map(m => ({ question: m.question, remark: m.remark }))
    }));

    res.json({ subjects, tests });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

/* ---------- SUBJECTS ---------- */
app.post('/api/subjects', async (req, res) => {
  try {
    const id = uid();
    const { name } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Name required' });
    await pool.query('INSERT INTO subjects (id, name) VALUES ($1,$2)', [id, name.trim()]);
    res.json({ id, name: name.trim() });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

app.delete('/api/subjects/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM subjects WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

/* ---------- TOPICS ---------- */
app.post('/api/topics', async (req, res) => {
  try {
    const id = uid();
    const { subject_id, name } = req.body;
    if (!subject_id || !name || !name.trim()) return res.status(400).json({ error: 'subject_id and name required' });
    await pool.query('INSERT INTO topics (id, subject_id, name) VALUES ($1,$2,$3)', [id, subject_id, name.trim()]);
    res.json({ id, subject_id, name: name.trim() });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

app.delete('/api/topics/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM topics WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

/* ---------- CHAPTERS ---------- */
app.post('/api/chapters', async (req, res) => {
  try {
    const id = uid();
    const { topic_id, name } = req.body;
    if (!topic_id || !name || !name.trim()) return res.status(400).json({ error: 'topic_id and name required' });
    await pool.query('INSERT INTO chapters (id, topic_id, name) VALUES ($1,$2,$3)', [id, topic_id, name.trim()]);
    res.json({ id, topic_id, name: name.trim() });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

app.delete('/api/chapters/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM chapters WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

/* ---------- TESTS ---------- */
app.post('/api/tests', async (req, res) => {
  const client = await pool.connect();
  try {
    const id = uid();
    const { date, subject, topic, chapter, total, correct, wrong, mistakes } = req.body;
    if (!date || !subject || !topic || !chapter) return res.status(400).json({ error: 'Missing required fields' });
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO tests (id, test_date, subject_id, topic_id, chapter_id, total, correct, wrong) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, date, subject, topic, chapter, total || 0, correct || 0, wrong || 0]
    );
    for (const m of (mistakes || [])) {
      await client.query('INSERT INTO mistakes (id, test_id, question, remark) VALUES ($1,$2,$3,$4)', [uid(), id, m.question || '', (m.remark || '').slice(0, 1000)]);
    }
    await client.query('COMMIT');
    res.json({ id });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(e);
    res.status(500).json({ error: e.message });
  } finally { client.release(); }
});

app.put('/api/tests/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const { date, subject, topic, chapter, total, correct, wrong, mistakes } = req.body;
    await client.query('BEGIN');
    await client.query(
      'UPDATE tests SET test_date=$1, subject_id=$2, topic_id=$3, chapter_id=$4, total=$5, correct=$6, wrong=$7 WHERE id=$8',
      [date, subject, topic, chapter, total || 0, correct || 0, wrong || 0, req.params.id]
    );
    await client.query('DELETE FROM mistakes WHERE test_id=$1', [req.params.id]);
    for (const m of (mistakes || [])) {
      await client.query('INSERT INTO mistakes (id, test_id, question, remark) VALUES ($1,$2,$3,$4)', [uid(), req.params.id, m.question || '', (m.remark || '').slice(0, 1000)]);
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(e);
    res.status(500).json({ error: e.message });
  } finally { client.release(); }
});

app.delete('/api/tests/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM tests WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

app.get('/health', (req, res) => res.send('ok'));

// Catch-all: any other GET request that isn't an API route
// still gets the app shell, instead of Express's bare "Cannot GET" page.
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(500).send('index.html not found next to server.js — check your uploaded files.');
  }
});

const port = process.env.PORT || 3000;
ensureSchemaAndSeed()
  .then(() => { app.listen(port, () => console.log('Scorecard server listening on port ' + port)); })
  .catch(e => { console.error('Failed to initialize database:', e); process.exit(1); });

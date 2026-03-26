const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// ── Database ─────────────────────────────────
if (!fs.existsSync('./database')) fs.mkdirSync('./database', { recursive: true });

const db = new sqlite3.Database('./database/scaleforce.db', (err) => {
  if (err) console.error('DB Error:', err);
  else { console.log('Database connected'); initDB(); }
});

function initDB() {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT, company TEXT, type TEXT, phone TEXT, email TEXT,
      source TEXT, status TEXT DEFAULT 'new',
      notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT, company TEXT, type TEXT, phone TEXT, email TEXT,
      service TEXT, value REAL, status TEXT DEFAULT 'active',
      start_date TEXT, notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS content (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER, platform TEXT, type TEXT,
      topic TEXT, caption TEXT, hashtags TEXT,
      status TEXT DEFAULT 'draft', scheduled_date TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER, month TEXT,
      reach INTEGER, engagement REAL, followers_gained INTEGER,
      leads_count INTEGER, posts_count INTEGER, notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
  });
}

// ── AI Helper ─────────────────────────────────
async function callClaude(prompt, systemPrompt) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1000,
      system: systemPrompt || 'You are an AI assistant for ScaleForce marketing agency. Always respond in Arabic. Be professional and concise.',
      messages: [{ role: 'user', content: prompt }]
    })
  });
  const data = await response.json();
  return data.content?.[0]?.text || '';
}

// ── LEADS ─────────────────────────────────────
app.get('/api/leads', (req, res) => {
  db.all('SELECT * FROM leads ORDER BY created_at DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});
app.post('/api/leads', (req, res) => {
  const { name, company, type, phone, email, source, notes } = req.body;
  db.run('INSERT INTO leads (name,company,type,phone,email,source,notes) VALUES (?,?,?,?,?,?,?)',
    [name, company, type, phone, email, source, notes],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});
app.put('/api/leads/:id', (req, res) => {
  const { status, notes } = req.body;
  db.run('UPDATE leads SET status=?,notes=? WHERE id=?', [status, notes, req.params.id],
    (err) => res.json(err ? { error: err.message } : { ok: true }));
});
app.delete('/api/leads/:id', (req, res) => {
  db.run('DELETE FROM leads WHERE id=?', [req.params.id],
    (err) => res.json(err ? { error: err.message } : { ok: true }));
});

// ── CLIENTS ───────────────────────────────────
app.get('/api/clients', (req, res) => {
  db.all('SELECT * FROM clients ORDER BY created_at DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});
app.post('/api/clients', (req, res) => {
  const { name, company, type, phone, email, service, value, start_date, notes } = req.body;
  db.run('INSERT INTO clients (name,company,type,phone,email,service,value,start_date,notes) VALUES (?,?,?,?,?,?,?,?,?)',
    [name, company, type, phone, email, service, value, start_date, notes],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});
app.delete('/api/clients/:id', (req, res) => {
  db.run('DELETE FROM clients WHERE id=?', [req.params.id],
    (err) => res.json(err ? { error: err.message } : { ok: true }));
});

// ── CONTENT ───────────────────────────────────
app.get('/api/content', (req, res) => {
  db.all('SELECT * FROM content ORDER BY created_at DESC LIMIT 50', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});
app.post('/api/content', (req, res) => {
  const { client_id, platform, type, topic, caption, hashtags, scheduled_date } = req.body;
  db.run('INSERT INTO content (client_id,platform,type,topic,caption,hashtags,scheduled_date) VALUES (?,?,?,?,?,?,?)',
    [client_id, platform, type, topic, caption, hashtags, scheduled_date],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID });
    });
});

// ── AI ENDPOINTS ──────────────────────────────

app.post('/api/ai/analyze-lead', async (req, res) => {
  const { company, type, problems, platform } = req.body;
  try {
    const text = await callClaude(
      `اكتب رسالة واتساب احترافية ومخصصة لعميل محتمل:
- اسم الشركة: ${company}
- نوع النشاط: ${type}
- المشاكل الملاحظة: ${problems}
- منصة التواصل: ${platform}

الرسالة يجب أن:
1. تبدأ بالسلام والتعريف بـ ScaleForce
2. تذكر مشكلة محددة لاحظتها في صفحتهم
3. تعرض الحل المناسب من خدماتنا
4. تنتهي بطلب ميتينج 15 دقيقة
5. تكون بين 100-150 كلمة

خدماتنا: سوشيال ميديا (7,500 ج/شهر)، استراتيجية تسويق (4,500 ج)، إدارة أعمال (6,600 ج/شهر)`,
      'أنت خبير مبيعات في ScaleForce. اكتب رسائل واتساب احترافية ومقنعة باللغة العربية.'
    );
    res.json({ message: text });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/ai/content-plan', async (req, res) => {
  const { client, industry, platforms, month } = req.body;
  try {
    const text = await callClaude(
      `اعمل خطة محتوى شهرية لـ:
- العميل: ${client}
- المجال: ${industry}
- المنصات: ${platforms}
- الشهر: ${month}

اعمل 20 فكرة منشور:
- 6 تعليمية (نصائح)
- 5 ترويجية (خدمات وعروض)
- 5 تفاعلية (أسئلة وpolls)
- 4 قصص نجاح / Before&After

لكل منشور: النوع | الموضوع | Hook قوي | CTA`,
      'أنت خبير محتوى رقمي متخصص في السوشيال ميديا للشركات العربية الصغيرة.'
    );
    res.json({ plan: text });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/ai/generate-caption', async (req, res) => {
  const { client, industry, type, topic, platform } = req.body;
  try {
    const text = await callClaude(
      `اكتب كابشن احترافي لـ ${platform}:
العميل: ${client} | المجال: ${industry}
نوع المنشور: ${type} | الموضوع: ${topic}

المطلوب:
- Hook قوي في أول جملة
- محتوى يقدم قيمة حقيقية
- CTA واضح في النهاية
- 5-8 هاشتاجات مناسبة
- بين 80-120 كلمة`,
      'أنت كاتب محتوى عربي محترف متخصص في السوشيال ميديا.'
    );
    res.json({ caption: text });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/ai/generate-report', async (req, res) => {
  const { client, month, reach, engagement, followers, leads, posts } = req.body;
  try {
    const text = await callClaude(
      `اكتب تقرير أداء شهري من ScaleForce:
العميل: ${client} | الشهر: ${month}
الأرقام: Reach=${reach} | Engagement=${engagement}% | متابعين جدد=${followers} | ليدز=${leads} | منشورات=${posts}

التقرير يشمل:
1. ملخص تنفيذي (3 جمل)
2. تحليل الأرقام (إيجابيات وسلبيات)
3. أهم 3 إنجازات
4. أهم 3 توصيات للشهر القادم
5. الأهداف القادمة`,
      'أنت محلل بيانات ومدير أعمال محترف في ScaleForce.'
    );
    res.json({ report: text });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/ai/generate-proposal', async (req, res) => {
  const { client, company, industry, problems, service } = req.body;
  const prices = { social:'7,500 ج/شهر', marketing:'4,500 ج', business:'6,600 ج/شهر', website:'12,000 ج', bundle:'26,600 ج' };
  try {
    const text = await callClaude(
      `اكتب عرض سعر احترافي من ScaleForce:
العميل: ${client} (${company}) | المجال: ${industry}
المشاكل: ${problems} | الخدمة: ${service} | السعر: ${prices[service] || 'حسب الاتفاق'}

العرض يشمل:
1. مقدمة تذكر مشكلة محددة للعميل
2. الحل المقترح بالتفصيل
3. ما يشمله العرض (5 نقاط)
4. السعر وطريقة الدفع (50% مقدم + 50% تسليم)
5. المدة الزمنية للتنفيذ
6. ضمان الجودة
7. الخطوة التالية`,
      'أنت خبير مبيعات محترف في ScaleForce. اكتب عروض أسعار مقنعة.'
    );
    res.json({ proposal: text });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/ai/chat', async (req, res) => {
  const { message, context } = req.body;
  try {
    const text = await callClaude(message,
      `أنت مساعد AI ذكي لمونجي، مؤسس ScaleForce للتسويق الرقمي.
خدمات ScaleForce: سوشيال ميديا (7,500ج)، استراتيجية تسويق (4,500ج)، إدارة أعمال (6,600ج)، مواقع (12,000ج)، باكدج كامل (26,600ج).
السياق: ${context || 'عام'}
أجب بالعربية. كن مباشراً وعملياً ومفيداً.`
    );
    res.json({ response: text });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── STATS ─────────────────────────────────────
app.get('/api/stats', (req, res) => {
  const stats = {};
  db.get('SELECT COUNT(*) as c FROM leads', [], (e, r) => {
    stats.total_leads = r?.c || 0;
    db.get('SELECT COUNT(*) as c FROM clients', [], (e, r) => {
      stats.total_clients = r?.c || 0;
      db.get('SELECT COALESCE(SUM(value),0) as t FROM clients WHERE status="active"', [], (e, r) => {
        stats.monthly_revenue = r?.t || 0;
        db.get('SELECT COUNT(*) as c FROM content WHERE status="draft"', [], (e, r) => {
          stats.pending_content = r?.c || 0;
          db.get('SELECT COUNT(*) as c FROM leads WHERE status="new"', [], (e, r) => {
            stats.new_leads = r?.c || 0;
            res.json(stats);
          });
        });
      });
    });
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`ScaleForce AI running on http://localhost:${PORT}`));

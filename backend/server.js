const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config');
const { db, initDatabase } = require('./database');

const app = express();

app.use(cors());
app.use(express.json());

// Init DB
initDatabase();

// ── AUTH MIDDLEWARE ──────────────────────────────────────────
const jwt = require('jsonwebtoken');

function authMiddleware(req, res, next) {
  const header = req.headers['authorization'];
  if (!header) return res.status(401).json({ error: 'No token' });
  const token = header.split(' ')[1];
  try {
    req.user = jwt.verify(token, config.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role))
      return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}

// ── BUSINESS LOGIC ───────────────────────────────────────────
function calcApprovalLevel(modeCode, estimateUsd) {
  if (!estimateUsd) return null;
  if (modeCode === 'SS') {
    if (estimateUsd <= 50000)  return 'COGD';
    if (estimateUsd <= 150000) return 'TC';
    return 'MC';
  } else {
    if (estimateUsd <= 100000)  return 'COGD';
    if (estimateUsd <= 2000000) return 'TC';
    return 'MC';
  }
}

function addDays(dateStr, days) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function createTenderSteps(tenderId, modeCode, approvalLevel) {
  const steps = db.prepare('SELECT * FROM process_steps ORDER BY sort_order').all();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO tender_steps (tender_id, step_code, status)
    VALUES (?, ?, ?)
  `);

  const insertMany = db.transaction((steps) => {
    for (const step of steps) {
      let status = null;
      if (modeCode === 'SS' && step.applies_ss === 0) status = 'N/A';
      else if (modeCode !== 'SS' && step.applies_comp === 0) status = 'N/A';
      else if (step.requires_baosem && !['ONT','ONIT'].includes(modeCode)) status = 'N/A';
      else if (step.requires_cogd && approvalLevel !== 'COGD') status = 'N/A';
      else if (step.requires_tc && !['TC','MC'].includes(approvalLevel)) status = 'N/A';
      else if (step.requires_mc && approvalLevel !== 'MC') status = 'N/A';
      insert.run(tenderId, step.code, status);
    }
  });
  insertMany(steps);
}

function updateTenderSteps(tenderId, modeCode, approvalLevel) {
  const steps = db.prepare('SELECT * FROM process_steps ORDER BY sort_order').all();
  const getOldStep = db.prepare('SELECT status FROM tender_steps WHERE tender_id=? AND step_code=?');
  const insertStep = db.prepare('INSERT INTO tender_steps (tender_id, step_code, status) VALUES (?, ?, ?)');
  const updateStepStatus = db.prepare('UPDATE tender_steps SET status=? WHERE tender_id=? AND step_code=?');

  const runSync = db.transaction((steps) => {
    for (const step of steps) {
      let isNA = false;
      if (modeCode === 'SS' && step.applies_ss === 0) isNA = true;
      else if (modeCode !== 'SS' && step.applies_comp === 0) isNA = true;
      else if (step.requires_baosem && !['ONT','ONIT'].includes(modeCode)) isNA = true;
      else if (step.requires_cogd && approvalLevel !== 'COGD') isNA = true;
      else if (step.requires_tc && !['TC','MC'].includes(approvalLevel)) isNA = true;
      else if (step.requires_mc && approvalLevel !== 'MC') isNA = true;

      const old = getOldStep.get(tenderId, step.code);
      if (!old) {
        insertStep.run(tenderId, step.code, isNA ? 'N/A' : null);
      } else {
        let newStatus = old.status;
        if (isNA) {
          newStatus = 'N/A';
        } else if (old.status === 'N/A') {
          newStatus = null;
        }
        if (newStatus !== old.status) {
          updateStepStatus.run(newStatus, tenderId, step.code);
        }
      }
    }
  });
  runSync(steps);
}

function checkDynamicMcSteps(tenderId) {
  const tender = db.prepare('SELECT * FROM tenders WHERE id=?').get(tenderId);
  if (!tender) return;

  const lowestBidder = db.prepare(`
    SELECT commercial_offer_amount
    FROM tender_bidders
    WHERE tender_id=?
      AND offer_submitted = 1
      AND (technical_score IS NULL OR technical_score >= 70)
      AND (financial_score IS NULL OR financial_score >= 5)
      AND commercial_offer_amount IS NOT NULL
    ORDER BY commercial_offer_amount ASC
    LIMIT 1
  `).get(tenderId);

  const hasHighBid = lowestBidder && lowestBidder.commercial_offer_amount >= 2000000;
  const isInitiallyMc = tender.approval_level_code === 'MC';

  const mcSteps = ['CET_09', 'CET_10', 'CET_11', 'CET_12'];
  const getStep = db.prepare('SELECT status FROM tender_steps WHERE tender_id=? AND step_code=?');
  const updateStatus = db.prepare('UPDATE tender_steps SET status=? WHERE tender_id=? AND step_code=?');

  for (const code of mcSteps) {
    const old = getStep.get(tenderId, code);
    if (!old) continue;

    if (hasHighBid || isInitiallyMc) {
      if (old.status === 'N/A') {
        updateStatus.run(null, tenderId, code);
      }
    } else {
      if (old.status === null || old.status === 'O') {
        updateStatus.run('N/A', tenderId, code);
      }
    }
  }
}

// ── AUTH ROUTES ──────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const bcrypt = require('bcryptjs');
  const { username, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE username=? AND is_active=1').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash))
    return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, full_name: user.full_name },
    config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES }
  );
  res.json({ token, user: { id: user.id, username: user.username,
    role: user.role, full_name: user.full_name,
    must_change_password: user.must_change_password } });
});

app.put('/api/auth/change-password', authMiddleware, (req, res) => {
  const bcrypt = require('bcryptjs');
  const { new_password } = req.body;
  if (!new_password || new_password.length < 6)
    return res.status(400).json({ error: 'Password too short (min 6 chars)' });
  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?')
    .run(hash, req.user.id);
  res.json({ success: true });
});

// ── USER ROUTES (ADMIN only) ─────────────────────────────────
app.get('/api/users', authMiddleware, requireRole('ADMIN'), (req, res) => {
  const users = db.prepare('SELECT id,username,full_name,role,is_active,created_at FROM users').all();
  res.json(users);
});

app.post('/api/users', authMiddleware, requireRole('ADMIN'), (req, res) => {
  const bcrypt = require('bcryptjs');
  const { username, full_name, password, role } = req.body;
  const hash = bcrypt.hashSync(password, 10);
  try {
    const result = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, must_change_password)
      VALUES (?, ?, ?, ?, 1)
    `).run(username, hash, full_name, role);
    res.json({ id: result.lastInsertRowid });
  } catch (e) {
    res.status(400).json({ error: 'Username already exists' });
  }
});

app.put('/api/users/:id', authMiddleware, requireRole('ADMIN'), (req, res) => {
  const bcrypt = require('bcryptjs');
  const { full_name, role, is_active, password } = req.body;
  if (password) {
    const hash = bcrypt.hashSync(password, 10);
    db.prepare('UPDATE users SET password_hash=?, must_change_password=1 WHERE id=?')
      .run(hash, req.params.id);
  }
  db.prepare('UPDATE users SET full_name=?, role=?, is_active=? WHERE id=?')
    .run(full_name, role, is_active, req.params.id);
  res.json({ success: true });
});

// ── TENDER ROUTES ────────────────────────────────────────────
app.get('/api/tenders', authMiddleware, (req, res) => {
  const { dept, mode, stage, level, search, status } = req.query;
  let where = [];
  let params = [];

  // Filtre par rôle
  if (req.user.role === 'CONTRACT_ENGINEER') {
    where.push('t.assigned_to = ?');
    params.push(req.user.id);
  } else if (req.user.role === 'END_USER') {
    where.push('t.assigned_to = ?');
    params.push(req.user.id);
  }

  if (dept)   { where.push('t.department = ?'); params.push(dept); }
  if (mode)   { where.push('t.tender_mode_code = ?'); params.push(mode); }
  if (stage)  { where.push('t.tender_stage = ?'); params.push(stage); }
  if (level)  { where.push('t.approval_level_code = ?'); params.push(level); }
  if (status === 'cancelled') { where.push('t.is_cancelled = 1'); }
  else if (status === 'infructueux') { where.push('t.infructueux = 1'); }
  else if (status === 'active') { where.push('t.is_cancelled = 0'); }
  if (search) {
    where.push('(t.tender_ref LIKE ? OR t.title LIKE ? OR t.contractor_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereStr = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const tenders = db.prepare(`
    SELECT t.*,
      u.full_name as assigned_name,
      m.label as mode_label,
      ROUND(100.0 * (
        SELECT COUNT(*) FROM tender_steps ts WHERE ts.tender_id=t.id AND ts.status='F'
      ) / NULLIF((
        SELECT COUNT(*) FROM tender_steps ts WHERE ts.tender_id=t.id AND ts.status != 'N/A'
      ),0), 1) as pct_complete,
      CASE WHEN t.bid_bond_expiry_date IS NOT NULL
        AND DATE(t.bid_bond_expiry_date) <= DATE('now','+14 days')
        AND t.is_cancelled=0 THEN 1 ELSE 0 END as bid_bond_alert,
      CASE WHEN t.contract_expiry_date IS NOT NULL
        AND DATE(t.contract_expiry_date) <= DATE('now','+30 days')
        AND t.is_cancelled=0 THEN 1 ELSE 0 END as contract_alert
    FROM tenders t
    LEFT JOIN users u ON u.id = t.assigned_to
    LEFT JOIN tender_modes m ON m.code = t.tender_mode_code
    ${whereStr}
    ORDER BY t.no
  `).all(...params);

  res.json(tenders);
});

app.post('/api/tenders', authMiddleware, requireRole('ADMIN','CPD_MANAGER'), (req, res) => {
  const data = req.body;
  const approvalLevel = calcApprovalLevel(data.tender_mode_code, data.cost_estimate_usd);

  // Auto-calculate bid closing if BAOSEM method
  let bidClosingDate = data.bid_closing_date;
  if (data.bid_closing_method === 'BAOSEM_CALC' && data.baosem_pub_date) {
    bidClosingDate = addDays(data.baosem_pub_date, data.baosem_delay_days || 45);
  }

  // Auto-calculate bid bond expiry
  let bidBondExpiry = data.bid_bond_expiry_date;
  if (!bidBondExpiry && bidClosingDate) {
    bidBondExpiry = addDays(bidClosingDate, 210);
  }

  const result = db.prepare(`
    INSERT INTO tenders (
      no, tender_ref, title, department, tender_mode_code, approval_level_code,
      cost_estimate_dzd, cost_estimate_usd, assigned_to, is_renewal, previous_tender_id,
      tender_stage, manual_status, next_step_notes,
      bid_closing_date, bid_closing_method, baosem_pub_date, baosem_delay_days,
      bid_bond_expiry_date, created_by
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    data.no, data.tender_ref, data.title, data.department,
    data.tender_mode_code, approvalLevel,
    data.cost_estimate_dzd, data.cost_estimate_usd,
    data.assigned_to, data.is_renewal || 0, data.previous_tender_id || null,
    data.tender_stage || '1 Tender preparation',
    data.manual_status, data.next_step_notes,
    bidClosingDate, data.bid_closing_method, data.baosem_pub_date,
    data.baosem_delay_days || 45,
    bidBondExpiry, req.user.id
  );

  const tenderId = result.lastInsertRowid;
  createTenderSteps(tenderId, data.tender_mode_code, approvalLevel);

  res.json({ id: tenderId, approval_level_code: approvalLevel });
});

app.get('/api/tenders/:id', authMiddleware, (req, res) => {
  const tender = db.prepare(`
    SELECT t.*, u.full_name as assigned_name, m.label as mode_label,
      ROUND(100.0 * (
        SELECT COUNT(*) FROM tender_steps ts WHERE ts.tender_id=t.id AND ts.status='F'
      ) / NULLIF((
        SELECT COUNT(*) FROM tender_steps ts WHERE ts.tender_id=t.id AND ts.status != 'N/A'
      ),0), 1) as pct_complete
    FROM tenders t
    LEFT JOIN users u ON u.id = t.assigned_to
    LEFT JOIN tender_modes m ON m.code = t.tender_mode_code
    WHERE t.id=?
  `).get(req.params.id);
  if (!tender) return res.status(404).json({ error: 'Not found' });
  res.json(tender);
});

app.post('/api/tenders/:id/relance-bis', authMiddleware, (req, res) => {
  const oldTender = db.prepare('SELECT * FROM tenders WHERE id=?').get(req.params.id);
  if (!oldTender) return res.status(404).json({ error: 'Tender not found' });

  // Generate new reference
  const newRef = oldTender.tender_ref + 'Bis';

  // Check if reference already exists
  const refExists = db.prepare('SELECT COUNT(*) as c FROM tenders WHERE tender_ref=?').get(newRef).c;
  if (refExists > 0) {
    return res.status(400).json({ error: `Tender reference "${newRef}" already exists.` });
  }

  // Insert new tender
  const insertResult = db.prepare(`
    INSERT INTO tenders (
      no, tender_ref, title, department, tender_mode_code, approval_level_code,
      cost_estimate_dzd, cost_estimate_usd, assigned_to, is_renewal, previous_tender_id,
      tender_stage, manual_status, created_by
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    oldTender.no,
    newRef,
    oldTender.title + ' (Bis)',
    oldTender.department,
    oldTender.tender_mode_code,
    oldTender.approval_level_code,
    oldTender.cost_estimate_dzd,
    oldTender.cost_estimate_usd,
    oldTender.assigned_to,
    0, // is_renewal
    oldTender.id, // previous_tender_id
    '1 Tender preparation',
    'Relaunched',
    req.user.id
  );

  const newTenderId = insertResult.lastInsertRowid;

  // Create steps for the new tender
  createTenderSteps(newTenderId, oldTender.tender_mode_code, oldTender.approval_level_code);

  // Update the old tender
  db.prepare(`
    UPDATE tenders SET
      infructueux = 1,
      infructueux_outcome = 'RELANCE',
      relance_tender_id = ?,
      manual_status = 'Relaunched (Infructueux)',
      tender_stage = '6 SIGNED',
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(newTenderId, oldTender.id);

  res.json({ success: true, new_tender_id: newTenderId });
});

app.put('/api/tenders/:id', authMiddleware, (req, res) => {
  const data = req.body;
  const tender = db.prepare('SELECT * FROM tenders WHERE id=?').get(req.params.id);
  if (!tender) return res.status(404).json({ error: 'Not found' });

  // Permission check
  if (req.user.role === 'CPD_MANAGER')
    return res.status(403).json({ error: 'CPD Manager cannot edit tender data' });
  if (req.user.role === 'CONTRACT_ENGINEER' && tender.assigned_to !== req.user.id)
    return res.status(403).json({ error: 'Not your tender' });

  let bidClosingDate = data.bid_closing_date;
  if (data.bid_closing_method === 'BAOSEM_CALC' && data.baosem_pub_date) {
    bidClosingDate = addDays(data.baosem_pub_date, data.baosem_delay_days || 45);
  }
  let bidBondExpiry = data.bid_bond_expiry_date;
  if (!bidBondExpiry && bidClosingDate) {
    bidBondExpiry = addDays(bidClosingDate, 210);
  }

  const modeCode = data.tender_mode_code || tender.tender_mode_code;
  const costEstimateUsd = data.cost_estimate_usd !== undefined ? parseFloat(data.cost_estimate_usd) : tender.cost_estimate_usd;
  const approvalLevel = calcApprovalLevel(modeCode, costEstimateUsd);

  db.prepare(`
    UPDATE tenders SET
      title=?, department=?, manual_status=?, next_step_notes=?,
      tender_stage=?, assigned_to=?,
      cost_estimate_dzd=?, cost_estimate_usd=?,
      is_cancelled=?, cancel_reason=?,
      infructueux=?, infructueux_outcome=?,
      bid_closing_date=?, bid_closing_method=?, baosem_pub_date=?, baosem_delay_days=?,
      bid_bond_expiry_date=?, bid_bond_extended=?, bid_bond_new_expiry=?,
      offers_received_count=?, itb_requests_count=?, itb_sent_count=?,
      contractor_name=?, contract_ref=?,
      contract_amount_dzd=?, contract_amount_usd=?,
      contract_effective_date=?, contract_expiry_date=?,
      
      -- New / modified fields
      tender_mode_code=?,
      approval_level_code=?,
      baosem_number=?,
      tech_bid_opening_minute=?,
      ter_validation_status=?,
      discount_rate=?,
      discount_letter_sent=?,
      discount_letter_sent_date=?,
      loa_sent=?,
      loa_date=?,

      updated_at=CURRENT_TIMESTAMP
    WHERE id=?
  `).run(
    data.title, data.department, data.manual_status, data.next_step_notes,
    data.tender_stage, data.assigned_to,
    data.cost_estimate_dzd, data.cost_estimate_usd,
    data.is_cancelled || 0, data.cancel_reason,
    data.infructueux || 0, data.infructueux_outcome,
    bidClosingDate, data.bid_closing_method, data.baosem_pub_date, data.baosem_delay_days || 45,
    bidBondExpiry, data.bid_bond_extended || 0, data.bid_bond_new_expiry,
    data.offers_received_count || 0, data.itb_requests_count || 0, data.itb_sent_count || 0,
    data.contractor_name, data.contract_ref,
    data.contract_amount_dzd, data.contract_amount_usd,
    data.contract_effective_date, data.contract_expiry_date,
    
    // New fields
    modeCode,
    approvalLevel,
    data.baosem_number,
    data.tech_bid_opening_minute,
    data.ter_validation_status || 'PREPARATION',
    data.discount_rate || 0,
    data.discount_letter_sent || 0,
    data.discount_letter_sent_date,
    data.loa_sent || 0,
    data.loa_date,

    req.params.id
  );

  // Sync process steps
  updateTenderSteps(req.params.id, modeCode, approvalLevel);
  // Sync dynamic MC steps based on commercial bids
  checkDynamicMcSteps(req.params.id);

  res.json({ success: true });
});

// ── STEPS ROUTES ─────────────────────────────────────────────
app.get('/api/tenders/:id/steps', authMiddleware, (req, res) => {
  const steps = db.prepare(`
    SELECT ts.*, ps.phase, ps.phase_label, ps.label, ps.short_label,
           ps.actor, ps.sort_order, u.full_name as updated_by_name
    FROM tender_steps ts
    JOIN process_steps ps ON ps.code = ts.step_code
    LEFT JOIN users u ON u.id = ts.updated_by
    WHERE ts.tender_id=?
    ORDER BY ps.sort_order
  `).all(req.params.id);
  res.json(steps);
});

app.put('/api/tenders/:id/steps/:code', authMiddleware, (req, res) => {
  const { status, notes } = req.body;
  const tender = db.prepare('SELECT * FROM tenders WHERE id=?').get(req.params.id);
  if (req.user.role === 'CONTRACT_ENGINEER' && tender.assigned_to !== req.user.id)
    return res.status(403).json({ error: 'Not your tender' });
  db.prepare(`
    UPDATE tender_steps SET status=?, notes=?, updated_at=CURRENT_TIMESTAMP, updated_by=?
    WHERE tender_id=? AND step_code=?
  `).run(status, notes, req.user.id, req.params.id, req.params.code);
  res.json({ success: true });
});

// ── COMMENTS ROUTES ──────────────────────────────────────────
app.get('/api/tenders/:id/comments', authMiddleware, (req, res) => {
  const comments = db.prepare(`
    SELECT tc.*, u.full_name, u.role
    FROM tender_comments tc
    JOIN users u ON u.id = tc.user_id
    WHERE tc.tender_id=?
    ORDER BY tc.created_at DESC
  `).all(req.params.id);
  res.json(comments);
});

app.post('/api/tenders/:id/comments', authMiddleware, (req, res) => {
  const { comment } = req.body;
  const is_instruction = req.user.role === 'CPD_MANAGER' ? 1 : 0;
  db.prepare(`
    INSERT INTO tender_comments (tender_id, user_id, comment, is_instruction)
    VALUES (?,?,?,?)
  `).run(req.params.id, req.user.id, comment, is_instruction);
  res.json({ success: true });
});

// ── BIDDERS ROUTES ───────────────────────────────────────────
app.get('/api/tenders/:id/bidders', authMiddleware, (req, res) => {
  const bidders = db.prepare('SELECT * FROM tender_bidders WHERE tender_id=?').all(req.params.id);
  res.json(bidders);
});

app.post('/api/tenders/:id/bidders', authMiddleware, (req, res) => {
  const d = req.body;
  let tech_qualified = null;
  if (d.technical_score !== undefined && d.technical_score !== null && d.technical_score !== '') {
    tech_qualified = parseFloat(d.technical_score) >= 70 ? 1 : 0;
  }
  const result = db.prepare(`
    INSERT INTO tender_bidders (tender_id, company_name, rc_number, rc_valid,
      itb_requested, itb_sent, offer_submitted, offer_date, tech_qualified, notes,
      confirmed_participation, bid_bond_status, financial_score, technical_score,
      tech_evaluation_notes, commercial_offer_amount)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(req.params.id, d.company_name, d.rc_number, d.rc_valid,
    d.itb_requested, d.itb_sent, d.offer_submitted||0,
    d.offer_date, tech_qualified, d.notes,
    d.confirmed_participation||0, d.bid_bond_status||'Not Submitted',
    d.financial_score, d.technical_score,
    d.tech_evaluation_notes, d.commercial_offer_amount);

  checkDynamicMcSteps(req.params.id);

  res.json({ id: result.lastInsertRowid });
});

app.put('/api/tenders/:id/bidders/:bid_id', authMiddleware, (req, res) => {
  const d = req.body;
  let tech_qualified = null;
  if (d.technical_score !== undefined && d.technical_score !== null && d.technical_score !== '') {
    tech_qualified = parseFloat(d.technical_score) >= 70 ? 1 : 0;
  }

  db.prepare(`
    UPDATE tender_bidders SET company_name=?, rc_number=?, rc_valid=?,
      itb_requested=?, itb_sent=?, offer_submitted=?, offer_date=?,
      tech_qualified=?, notes=?,
      confirmed_participation=?, bid_bond_status=?, financial_score=?, technical_score=?,
      tech_evaluation_notes=?, commercial_offer_amount=?
    WHERE id=? AND tender_id=?
  `).run(d.company_name, d.rc_number, d.rc_valid,
    d.itb_requested, d.itb_sent, d.offer_submitted||0,
    d.offer_date, tech_qualified, d.notes,
    d.confirmed_participation||0, d.bid_bond_status||'Not Submitted',
    d.financial_score, d.technical_score,
    d.tech_evaluation_notes, d.commercial_offer_amount,
    req.params.bid_id, req.params.id);

  checkDynamicMcSteps(req.params.id);

  res.json({ success: true });
});

app.delete('/api/tenders/:id/bidders/:bid_id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM tender_bidders WHERE id=? AND tender_id=?').run(req.params.bid_id, req.params.id);
  checkDynamicMcSteps(req.params.id);
  res.json({ success: true });
});

// ── CLARIFICATIONS ROUTES ────────────────────────────────────
app.get('/api/tenders/:id/clarifications', authMiddleware, (req, res) => {
  const clars = db.prepare(`
    SELECT c.*, b.company_name as bidder_name
    FROM clarifications c
    LEFT JOIN tender_bidders b ON b.id = c.bidder_id
    WHERE c.tender_id=?
    ORDER BY c.received_date
  `).all(req.params.id);
  res.json(clars);
});

app.post('/api/tenders/:id/clarifications', authMiddleware, (req, res) => {
  const d = req.body;
  const result = db.prepare(`
    INSERT INTO clarifications (tender_id, phase, bidder_id, received_date,
      question, forwarded_to_ud, ud_response, ud_response_date,
      bulletin_sent, deadline, closed)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
  `).run(req.params.id, d.phase, d.bidder_id, d.received_date,
    d.question, d.forwarded_to_ud, d.ud_response, d.ud_response_date,
    d.bulletin_sent, d.deadline, d.closed||0);
  res.json({ id: result.lastInsertRowid });
});

app.put('/api/tenders/:id/clarifications/:clar_id', authMiddleware, (req, res) => {
  const d = req.body;
  db.prepare(`
    UPDATE clarifications SET phase=?, bidder_id=?, received_date=?,
      question=?, forwarded_to_ud=?, ud_response=?, ud_response_date=?,
      bulletin_sent=?, deadline=?, closed=?
    WHERE id=? AND tender_id=?
  `).run(d.phase, d.bidder_id, d.received_date, d.question,
    d.forwarded_to_ud, d.ud_response, d.ud_response_date,
    d.bulletin_sent, d.deadline, d.closed||0,
    req.params.clar_id, req.params.id);
  res.json({ success: true });
});

// ── DASHBOARD ROUTES ─────────────────────────────────────────
app.get('/api/dashboard/stats', authMiddleware, (req, res) => {
  const stats = {
    total_active:    db.prepare("SELECT COUNT(*) as c FROM tenders WHERE is_cancelled=0").get().c,
    preparation:     db.prepare("SELECT COUNT(*) as c FROM tenders WHERE tender_stage='1 Tender preparation' AND is_cancelled=0").get().c,
    in_evaluation:   db.prepare("SELECT COUNT(*) as c FROM tenders WHERE tender_stage IN ('3 Technical evaluation','4 Commercial evaluation') AND is_cancelled=0").get().c,
    contract_phase:  db.prepare("SELECT COUNT(*) as c FROM tenders WHERE tender_stage='5 Contract Finalization' AND is_cancelled=0").get().c,
    signed:          db.prepare("SELECT COUNT(*) as c FROM tenders WHERE tender_stage='6 SIGNED'").get().c,
    cancelled:       db.prepare("SELECT COUNT(*) as c FROM tenders WHERE is_cancelled=1").get().c,
    bid_bond_alerts: db.prepare("SELECT COUNT(*) as c FROM tenders WHERE bid_bond_expiry_date IS NOT NULL AND DATE(bid_bond_expiry_date) <= DATE('now','+14 days') AND is_cancelled=0 AND tender_stage != '6 SIGNED'").get().c,
    contract_alerts: db.prepare("SELECT COUNT(*) as c FROM tenders WHERE contract_expiry_date IS NOT NULL AND DATE(contract_expiry_date) <= DATE('now','+30 days') AND is_cancelled=0").get().c,
  };
  res.json(stats);
});

app.get('/api/dashboard/alerts', authMiddleware, (req, res) => {
  const alerts = db.prepare(`
    SELECT t.id, t.tender_ref, t.title, t.department,
      t.bid_bond_expiry_date, t.contract_expiry_date,
      u.full_name as assigned_name,
      CASE WHEN DATE(t.bid_bond_expiry_date) <= DATE('now','+14 days') THEN 'BID_BOND_CRITICAL'
           WHEN DATE(t.bid_bond_expiry_date) <= DATE('now','+30 days') THEN 'BID_BOND_WARNING'
           ELSE NULL END as bid_bond_alert_type,
      CASE WHEN DATE(t.contract_expiry_date) <= DATE('now','+30 days') THEN 'CONTRACT_EXPIRY'
           ELSE NULL END as contract_alert_type
    FROM tenders t
    LEFT JOIN users u ON u.id = t.assigned_to
    WHERE t.is_cancelled=0
      AND (
        (t.bid_bond_expiry_date IS NOT NULL AND DATE(t.bid_bond_expiry_date) <= DATE('now','+30 days'))
        OR
        (t.contract_expiry_date IS NOT NULL AND DATE(t.contract_expiry_date) <= DATE('now','+30 days'))
      )
    ORDER BY t.bid_bond_expiry_date
  `).all();
  res.json(alerts);
});

// ── REFERENCE DATA ───────────────────────────────────────────
app.get('/api/ref/modes', (req, res) => {
  res.json(db.prepare('SELECT * FROM tender_modes').all());
});

app.get('/api/ref/levels', (req, res) => {
  res.json(db.prepare('SELECT * FROM approval_levels').all());
});

// ── BID EXTENSIONS ROUTES ────────────────────────────────────
app.get('/api/tenders/:id/extensions', authMiddleware, (req, res) => {
  const extensions = db.prepare(
    'SELECT * FROM bid_extensions WHERE tender_id=? ORDER BY extension_no'
  ).all(req.params.id);
  res.json(extensions);
});

app.post('/api/tenders/:id/extensions', authMiddleware, (req, res) => {
  const d = req.body;
  const tender = db.prepare('SELECT * FROM tenders WHERE id=?').get(req.params.id);
  if (!tender) return res.status(404).json({ error: 'Not found' });

  // Compter les extensions existantes
  const count = db.prepare(
    'SELECT COUNT(*) as c FROM bid_extensions WHERE tender_id=?'
  ).get(req.params.id).c;

  if (count >= 3) return res.status(400).json({ error: 'Maximum 3 extensions allowed' });

  const extensionNo = count + 1;
  const previousClosing = tender.bid_closing_date;

  const result = db.prepare(`
    INSERT INTO bid_extensions (
      tender_id, extension_no, request_date, nb_bidders_requesting,
      days_requested, previous_closing_date, status, notes
    ) VALUES (?,?,?,?,?,?,?,?)
  `).run(
    req.params.id, extensionNo, d.request_date,
    d.nb_bidders_requesting || 0, d.days_requested,
    previousClosing, 'PENDING', d.notes
  );

  res.json({ id: result.lastInsertRowid, extension_no: extensionNo });
});

app.put('/api/tenders/:id/extensions/:ext_id', authMiddleware, (req, res) => {
  const d = req.body;
  const tender = db.prepare('SELECT * FROM tenders WHERE id=?').get(req.params.id);
  if (!tender) return res.status(404).json({ error: 'Not found' });

  let newClosingDate = null;
  let newBidBondExpiry = null;

  // Si approuvée, calculer les nouvelles dates
  if (d.status === 'APPROVED' && d.days_granted && tender.bid_closing_date) {
    const closing = new Date(tender.bid_closing_date);
    closing.setDate(closing.getDate() + parseInt(d.days_granted));
    newClosingDate = closing.toISOString().split('T')[0];

    const bondExpiry = new Date(newClosingDate);
    bondExpiry.setDate(bondExpiry.getDate() + 210);
    newBidBondExpiry = bondExpiry.toISOString().split('T')[0];

    // Mettre à jour le tender avec les nouvelles dates
    db.prepare(`
      UPDATE tenders SET
        bid_closing_date=?,
        bid_bond_expiry_date=?,
        updated_at=CURRENT_TIMESTAMP
      WHERE id=?
    `).run(newClosingDate, newBidBondExpiry, req.params.id);
  }

  db.prepare(`
    UPDATE bid_extensions SET
      days_granted=?, status=?, ud_informed=?, cogd_approved=?,
      new_closing_date=?, new_bid_bond_expiry=?, notes=?
    WHERE id=? AND tender_id=?
  `).run(
    d.days_granted, d.status, d.ud_informed || 0, d.cogd_approved || 0,
    newClosingDate, newBidBondExpiry, d.notes,
    req.params.ext_id, req.params.id
  );

  res.json({ success: true, new_closing_date: newClosingDate, new_bid_bond_expiry: newBidBondExpiry });
});

// ── START ────────────────────────────────────────────────────
app.listen(config.PORT, () => {
  console.log(`GBRS Server running on http://localhost:${config.PORT}`);
  console.log(`DB: ${config.DB_PATH}`);
});
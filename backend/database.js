const Database = require('better-sqlite3');
const path = require('path');
const config = require('./config');

const db = new Database(config.DB_PATH);

// WAL mode pour accès multi-utilisateurs
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initDatabase() {
  db.exec(`
    -- USERS
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN','CPD_MANAGER','HEAD','CONTRACT_ENGINEER','END_USER')),
      must_change_password INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- TENDER MODES
    CREATE TABLE IF NOT EXISTS tender_modes (
      code TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      uses_baosem INTEGER DEFAULT 0,
      preselected INTEGER DEFAULT 0,
      cogd_max_usd REAL NOT NULL,
      tc_max_usd REAL NOT NULL
    );

    -- APPROVAL LEVELS
    CREATE TABLE IF NOT EXISTS approval_levels (
      code TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      rank INTEGER NOT NULL,
      member1 TEXT, member2 TEXT, member3 TEXT
    );

    -- PROCESS STEPS
    CREATE TABLE IF NOT EXISTS process_steps (
      code TEXT PRIMARY KEY,
      phase TEXT NOT NULL,
      phase_label TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      label TEXT NOT NULL,
      short_label TEXT NOT NULL,
      actor TEXT,
      applies_ss INTEGER DEFAULT 1,
      applies_comp INTEGER DEFAULT 1,
      requires_baosem INTEGER DEFAULT 0,
      requires_cogd INTEGER DEFAULT 0,
      requires_tc INTEGER DEFAULT 0,
      requires_mc INTEGER DEFAULT 0
    );

    -- TENDERS
    CREATE TABLE IF NOT EXISTS tenders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      no INTEGER NOT NULL,
      tender_ref TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      department TEXT NOT NULL,
      tender_mode_code TEXT NOT NULL REFERENCES tender_modes(code),
      approval_level_code TEXT REFERENCES approval_levels(code),
      cost_estimate_dzd REAL,
      cost_estimate_usd REAL,
      assigned_to INTEGER REFERENCES users(id),
      is_renewal INTEGER DEFAULT 0,
      previous_tender_id INTEGER REFERENCES tenders(id),
      is_cancelled INTEGER DEFAULT 0,
      cancel_reason TEXT,
      infructueux INTEGER DEFAULT 0,
      infructueux_outcome TEXT,
      relance_tender_id INTEGER REFERENCES tenders(id),
      tender_stage TEXT,
      current_step_code TEXT,
      manual_status TEXT,
      next_step_notes TEXT,
      bid_closing_date DATE,
      bid_closing_method TEXT,
      baosem_pub_date DATE,
      baosem_delay_days INTEGER DEFAULT 45,
      bid_bond_expiry_date DATE,
      bid_bond_extended INTEGER DEFAULT 0,
      bid_bond_new_expiry DATE,
      itb_requests_count INTEGER DEFAULT 0,
      itb_sent_count INTEGER DEFAULT 0,
      offers_received_count INTEGER DEFAULT 0,
      contractor_name TEXT,
      contract_ref TEXT,
      contract_amount_dzd REAL,
      contract_amount_usd REAL,
      contract_effective_date DATE,
      contract_expiry_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_by INTEGER REFERENCES users(id)
    );

    -- TENDER STEPS
    CREATE TABLE IF NOT EXISTS tender_steps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tender_id INTEGER NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
      step_code TEXT NOT NULL REFERENCES process_steps(code),
      status TEXT CHECK(status IN ('F','O','N/A',NULL)),
      updated_at DATETIME,
      updated_by INTEGER REFERENCES users(id),
      notes TEXT,
      UNIQUE(tender_id, step_code)
    );

    -- TENDER COMMENTS
    CREATE TABLE IF NOT EXISTS tender_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tender_id INTEGER NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      comment TEXT NOT NULL,
      is_instruction INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- TENDER BIDDERS
    CREATE TABLE IF NOT EXISTS tender_bidders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tender_id INTEGER NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
      company_name TEXT NOT NULL,
      rc_number TEXT,
      rc_valid INTEGER,
      itb_requested DATE,
      itb_sent DATE,
      offer_submitted INTEGER DEFAULT 0,
      offer_date DATE,
      tech_qualified INTEGER,
      notes TEXT
    );

    -- BID CLOSING EXTENSIONS
    CREATE TABLE IF NOT EXISTS bid_extensions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tender_id INTEGER NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
      extension_no INTEGER NOT NULL,
      request_date DATE NOT NULL,
      nb_bidders_requesting INTEGER DEFAULT 0,
      days_requested INTEGER NOT NULL,
      days_granted INTEGER,
      previous_closing_date DATE,
      new_closing_date DATE,
      new_bid_bond_expiry DATE,
      status TEXT CHECK(status IN ('PENDING','APPROVED','REJECTED')) DEFAULT 'PENDING',
      ud_informed INTEGER DEFAULT 0,
      cogd_approved INTEGER DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- CLARIFICATIONS
    CREATE TABLE IF NOT EXISTS clarifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tender_id INTEGER NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
      phase TEXT CHECK(phase IN ('BIDDING','TET','CET')),
      bidder_id INTEGER REFERENCES tender_bidders(id),
      received_date DATE NOT NULL,
      question TEXT NOT NULL,
      forwarded_to_ud DATE,
      ud_response TEXT,
      ud_response_date DATE,
      bulletin_sent DATE,
      deadline DATE,
      closed INTEGER DEFAULT 0
    );
  `);

  upgradeDatabaseSchema();
  seedReferenceData();
  seedAdminUser();
}

function upgradeDatabaseSchema() {
  const tableAlterations = [
    // Columns for tender_bidders
    { table: 'tender_bidders', col: 'confirmed_participation', type: 'INTEGER DEFAULT 0' },
    { table: 'tender_bidders', col: 'bid_bond_status', type: 'TEXT DEFAULT \'Not Submitted\'' },
    { table: 'tender_bidders', col: 'financial_score', type: 'REAL' },
    { table: 'tender_bidders', col: 'technical_score', type: 'REAL' },
    { table: 'tender_bidders', col: 'tech_evaluation_notes', type: 'TEXT' },
    { table: 'tender_bidders', col: 'commercial_offer_amount', type: 'REAL' },
    // Columns for tenders
    { table: 'tenders', col: 'baosem_number', type: 'TEXT' },
    { table: 'tenders', col: 'tech_bid_opening_minute', type: 'TEXT' },
    { table: 'tenders', col: 'ter_validation_status', type: 'TEXT DEFAULT \'PREPARATION\'' },
    { table: 'tenders', col: 'discount_rate', type: 'REAL DEFAULT 0' },
    { table: 'tenders', col: 'discount_letter_sent', type: 'INTEGER DEFAULT 0' },
    { table: 'tenders', col: 'discount_letter_sent_date', type: 'DATE' },
    { table: 'tenders', col: 'loa_sent', type: 'INTEGER DEFAULT 0' },
    { table: 'tenders', col: 'loa_date', type: 'DATE' }
  ];

  for (const alt of tableAlterations) {
    try {
      db.prepare(`ALTER TABLE ${alt.table} ADD COLUMN ${alt.col} ${alt.type}`).run();
      console.log(`Schema migration: Added column [${alt.col}] to [${alt.table}]`);
    } catch (e) {
      // Column probably already exists, ignore
    }
  }
}

function seedReferenceData() {
  // Tender modes
  const modeCount = db.prepare('SELECT COUNT(*) as c FROM tender_modes').get().c;
  if (modeCount === 0) {
    db.exec(`
      INSERT INTO tender_modes VALUES ('SS','Single Source',0,1,50000,150000);
      INSERT INTO tender_modes VALUES ('LCT','Limited Competitive Tender',0,1,100000,2000000);
      INSERT INTO tender_modes VALUES ('ONT','Open National Tender',1,0,100000,2000000);
      INSERT INTO tender_modes VALUES ('ONIT','Open National & International Tender',1,0,100000,2000000);
    `);
  }

  // Approval levels
  const levelCount = db.prepare('SELECT COUNT(*) as c FROM approval_levels').get().c;
  if (levelCount === 0) {
    db.exec(`
      INSERT INTO approval_levels VALUES ('COGD','Co-General Directors',1,'SH','PVEP',NULL);
      INSERT INTO approval_levels VALUES ('TC','Tender Committee',2,'SH','PVEP','PTTEP');
      INSERT INTO approval_levels VALUES ('MC','Management Committee',3,'SH','PVEP','PTTEP');
    `);
  }

  // Process steps
  const stepCount = db.prepare('SELECT COUNT(*) as c FROM process_steps').get().c;
  if (stepCount === 0) {
    db.exec(`
      -- IR Phase (Single Source only)
      INSERT INTO process_steps VALUES ('IR_01','IR','Internal Recommendation',1,'IR preparation by UD','IR prep','UD',1,0,0,0,0,0);
      INSERT INTO process_steps VALUES ('IR_02','IR','Internal Recommendation',2,'IR endorsement by CPD Manager','IR endorsement','CPD_MGR',1,0,0,0,0,0);
      INSERT INTO process_steps VALUES ('IR_03','IR','Internal Recommendation',3,'IR signing by Co-GD','Co-GD signing','COGD',1,0,0,1,0,0);
      INSERT INTO process_steps VALUES ('IR_04','IR','Internal Recommendation',4,'IR signing by TC1 (SH)','TC1 signing','TC1_SH',1,0,0,0,1,0);
      INSERT INTO process_steps VALUES ('IR_05','IR','Internal Recommendation',5,'IR signing by TC2 (PVEP)','TC2 signing','TC2_PVEP',1,0,0,0,1,0);
      INSERT INTO process_steps VALUES ('IR_06','IR','Internal Recommendation',6,'IR signing by TC3 (PTTEP)','TC3 signing','TC3_PTTEP',1,0,0,0,1,0);
      INSERT INTO process_steps VALUES ('IR_07','IR','Internal Recommendation',7,'Cover letter to MC by CPD','Cover letter MC','CPD',1,0,0,0,0,1);
      INSERT INTO process_steps VALUES ('IR_08','IR','Internal Recommendation',8,'MC approval MC1 (SH)','MC1 approval','MC1_SH',1,0,0,0,0,1);
      INSERT INTO process_steps VALUES ('IR_09','IR','Internal Recommendation',9,'MC approval MC2 (PVEP)','MC2 approval','MC2_PVEP',1,0,0,0,0,1);
      INSERT INTO process_steps VALUES ('IR_10','IR','Internal Recommendation',10,'MC approval MC3 (PTTEP)','MC3 approval','MC3_PTTEP',1,0,0,0,0,1);

      -- CS_ITB Phase (competitive only)
      INSERT INTO process_steps VALUES ('CS_01','CS_ITB','CS & ITB Preparation',11,'CS from UD to CPD','CS from UD','UD',0,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CS_02','CS_ITB','CS & ITB Preparation',12,'Annex A/B and Technical forms','Annex A/B/Tech','UD',0,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CS_03','CS_ITB','CS & ITB Preparation',13,'Preparation of CS & ITB by CPD','CS&ITB prep','CPD',0,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CS_04','CS_ITB','CS & ITB Preparation',14,'CS endorsement by CPD Manager','CPD Mgr endorse','CPD_MGR',0,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CS_05','CS_ITB','CS & ITB Preparation',15,'Submit CS to TC by CPD','Submit to TC','CPD',0,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CS_06','CS_ITB','CS & ITB Preparation',16,'CS approval by TC1 (SH)','TC1 approval','TC1_SH',0,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CS_07','CS_ITB','CS & ITB Preparation',17,'CS approval by TC2 (PVEP)','TC2 approval','TC2_PVEP',0,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CS_08','CS_ITB','CS & ITB Preparation',18,'CS approval by TC3 (PTTEP)','TC3 approval','TC3_PTTEP',0,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CS_09','CS_ITB','CS & ITB Preparation',19,'Submit CS to MC by CPD','Submit to MC','CPD',0,1,0,0,0,1);
      INSERT INTO process_steps VALUES ('CS_10','CS_ITB','CS & ITB Preparation',20,'CS approval by MC1 (SH)','MC1 approval','MC1_SH',0,1,0,0,0,1);
      INSERT INTO process_steps VALUES ('CS_11','CS_ITB','CS & ITB Preparation',21,'CS approval by MC2 (PVEP)','MC2 approval','MC2_PVEP',0,1,0,0,0,1);
      INSERT INTO process_steps VALUES ('CS_12','CS_ITB','CS & ITB Preparation',22,'CS approval by MC3 (PTTEP)','MC3 approval','MC3_PTTEP',0,1,0,0,0,1);

      -- ISSUANCE
      INSERT INTO process_steps VALUES ('IS_01','ISSUANCE','Issuance',23,'SO to BAOSEM by CPD','SO BAOSEM','CPD',0,1,1,0,0,0);
      INSERT INTO process_steps VALUES ('IS_02','ISSUANCE','Issuance',24,'ITB Issuance by CPD','ITB Issuance','CPD',1,1,0,0,0,0);

      -- BIDDING
      INSERT INTO process_steps VALUES ('BID_01','BIDDING','Bidding Period',25,'ITB requests received & RC verification','RC verification','CPD',0,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('BID_02','BIDDING','Bidding Period',26,'Clarification(s) received from bidders','Clarif. received','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('BID_03','BIDDING','Bidding Period',27,'Clarification(s) forwarded to UD','Clarif. to UD','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('BID_04','BIDDING','Bidding Period',28,'UD response to clarification(s)','UD response','UD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('BID_05','BIDDING','Bidding Period',29,'Tender Bulletin prepared & sent by CPD','Tender Bulletin','CPD',0,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('BID_06','BIDDING','Bidding Period',30,'Bid closing - offers received','Bid Closing','CPD',1,1,0,0,0,0);

      -- TET
      INSERT INTO process_steps VALUES ('TET_01','TET','Technical Evaluation',31,'Technical opening by CPD','Tech. Opening','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_02','TET','Technical Evaluation',32,'Dispatch to TET / FIN / HSE by CPD','Dispatch TET','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_03','TET','Technical Evaluation',33,'FIN evaluation','FIN eval','FIN',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_04','TET','Technical Evaluation',34,'HSE evaluation','HSE eval','HSE',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_05','TET','Technical Evaluation',35,'Exceptions & clarifications to bidders','Exceptions','CPD/UD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_06','TET','Technical Evaluation',36,'Bidder(s) response to exceptions','Bidder response','CONTRACTOR',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_07','TET','Technical Evaluation',37,'TER finalization by TET','TER final.','TET',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_08','TET','Technical Evaluation',38,'TER signing by TET and CPD','TER signing','TET/CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('TET_09','TET','Technical Evaluation',39,'Submit TER to TC by CPD','Submit TER','CPD',1,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('TET_10','TET','Technical Evaluation',40,'TER approval by TC1 (SH)','TC1 TER approv.','TC1_SH',1,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('TET_11','TET','Technical Evaluation',41,'TER approval by TC2 (PVEP)','TC2 TER approv.','TC2_PVEP',1,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('TET_12','TET','Technical Evaluation',42,'TER approval by TC3 (PTTEP)','TC3 TER approv.','TC3_PTTEP',1,1,0,0,1,0);

      -- CET
      INSERT INTO process_steps VALUES ('CET_01','CET','Commercial Evaluation',43,'Commercial opening by CPD','Comm. Opening','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CET_02','CET','Commercial Evaluation',44,'Dispatch commercial proposals to CET','Dispatch CET','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CET_03','CET','Commercial Evaluation',45,'TCEARR preparation by CET','TCEARR prep','CET',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CET_04','CET','Commercial Evaluation',46,'TCEARR signing by CET and CPD','TCEARR signing','CET/CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CET_05','CET','Commercial Evaluation',47,'Submit TCEARR to TC by CPD','Submit to TC','CPD',1,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CET_06','CET','Commercial Evaluation',48,'TCEARR approval TC1 (SH)','TC1 approval','TC1_SH',1,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CET_07','CET','Commercial Evaluation',49,'TCEARR approval TC2 (PVEP)','TC2 approval','TC2_PVEP',1,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CET_08','CET','Commercial Evaluation',50,'TCEARR approval TC3 (PTTEP)','TC3 approval','TC3_PTTEP',1,1,0,0,1,0);
      INSERT INTO process_steps VALUES ('CET_09','CET','Commercial Evaluation',51,'Submit TCEARR to MC by CPD','Submit to MC','CPD',1,1,0,0,0,1);
      INSERT INTO process_steps VALUES ('CET_10','CET','Commercial Evaluation',52,'TCEARR approval MC1 (SH)','MC1 approval','MC1_SH',1,1,0,0,0,1);
      INSERT INTO process_steps VALUES ('CET_11','CET','Commercial Evaluation',53,'TCEARR approval MC2 (PVEP)','MC2 approval','MC2_PVEP',1,1,0,0,0,1);
      INSERT INTO process_steps VALUES ('CET_12','CET','Commercial Evaluation',54,'TCEARR approval MC3 (PTTEP)','MC3 approval','MC3_PTTEP',1,1,0,0,0,1);

      -- CONTRACT
      INSERT INTO process_steps VALUES ('CON_01','CONTRACT','Contract Finalization',55,'Discount request sent to Contractor','Discount req.','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_02','CONTRACT','Contract Finalization',56,'Discount response by Contractor','Discount resp.','CONTRACTOR',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_03','CONTRACT','Contract Finalization',57,'LOA sent to Contractor by CPD','LOA sent','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_04','CONTRACT','Contract Finalization',58,'LOA confirmation by Contractor','LOA confirmed','CONTRACTOR',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_05','CONTRACT','Contract Finalization',59,'Contract preparation by UD/CPD/Legal','Contract prep.','UD/CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_06','CONTRACT','Contract Finalization',60,'Contract sent to Contractor by CPD','Contract sent','CPD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_07','CONTRACT','Contract Finalization',61,'Contract signing by Contractor','Contractor signs','CONTRACTOR',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_08','CONTRACT','Contract Finalization',62,'05 sets sent to GBRS by Contractor','5 sets to GBRS','CONTRACTOR',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_09','CONTRACT','Contract Finalization',63,'CoGD signing by GBRS','CoGD signing','COGD',1,1,0,0,0,0);
      INSERT INTO process_steps VALUES ('CON_10','CONTRACT','Contract Finalization',64,'Bid Bond / Performance Bond release','Bond release','CPD',1,1,0,0,0,0);

      -- SIGNED
      INSERT INTO process_steps VALUES ('SGN_01','SIGNED','Signed',65,'Upload contract in ERP by CPD','Upload ERP','CPD',1,1,0,0,0,0);
    `);
  }
}

function seedAdminUser() {
  const bcrypt = require('bcryptjs');
  const adminExists = db.prepare("SELECT COUNT(*) as c FROM users WHERE username='admin'").get().c;
  if (adminExists === 0) {
    const hash = bcrypt.hashSync('Admin@2026', 10);
    db.prepare(`
      INSERT INTO users (username, password_hash, full_name, role, must_change_password)
      VALUES ('admin', ?, 'Administrator', 'ADMIN', 1)
    `).run(hash);
    console.log('Admin user created: admin / Admin@2026');
  }
}

module.exports = { db, initDatabase };
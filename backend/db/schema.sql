-- Hostel Management System schema (portable SQL; see README for PostgreSQL notes)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('ADMIN','WARDEN','FINANCE','STUDENT')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Resident profile (1:1 with a STUDENT user)
CREATE TABLE IF NOT EXISTS students (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  admission_no    TEXT NOT NULL UNIQUE,
  phone           TEXT,
  guardian_name   TEXT,
  guardian_phone  TEXT,
  status          TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CHECKED_OUT'))
);

-- Hierarchy: Block -> Floor -> Room -> Bed
CREATE TABLE IF NOT EXISTS blocks (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS rooms (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  block_id    INTEGER NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  floor       INTEGER NOT NULL,
  room_number TEXT NOT NULL,
  capacity    INTEGER NOT NULL CHECK (capacity > 0),
  monthly_rent REAL NOT NULL DEFAULT 0,
  maintenance INTEGER NOT NULL DEFAULT 0,       -- 1 = under maintenance (not allocatable)
  UNIQUE (block_id, room_number)
);

CREATE TABLE IF NOT EXISTS beds (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id    INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  bed_no     INTEGER NOT NULL,
  student_id INTEGER UNIQUE REFERENCES students(id),  -- UNIQUE => a student holds at most one bed
  UNIQUE (room_id, bed_no)
);

CREATE TABLE IF NOT EXISTS room_applications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id    INTEGER NOT NULL REFERENCES students(id),
  preferred_block_id INTEGER REFERENCES blocks(id),
  note          TEXT,
  status        TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reason        TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at    TEXT
);

CREATE TABLE IF NOT EXISTS allocations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id    INTEGER NOT NULL REFERENCES students(id),
  bed_id        INTEGER NOT NULL REFERENCES beds(id),
  pass_code     TEXT NOT NULL UNIQUE,
  allocated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  vacated_at    TEXT,
  status        TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','VACATED'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES students(id),
  category    TEXT NOT NULL CHECK (category IN ('RENT','MESS','DEPOSIT','UTILITY','FINE')),
  description TEXT,
  amount      REAL NOT NULL CHECK (amount > 0),
  late_fee    REAL NOT NULL DEFAULT 0,
  due_date    TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID','PAID')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id),
  amount      REAL NOT NULL,
  method      TEXT NOT NULL CHECK (method IN ('CARD','UPI','BANK_TRANSFER')),
  receipt_no  TEXT NOT NULL UNIQUE,
  paid_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tickets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  tracking_id  TEXT NOT NULL UNIQUE,
  student_id   INTEGER NOT NULL REFERENCES students(id),
  category     TEXT NOT NULL CHECK (category IN ('ELECTRICAL','PLUMBING','CARPENTER','WIFI','CLEANLINESS','OTHER')),
  description  TEXT NOT NULL,
  priority     TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status       TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  sla_due_at   TEXT NOT NULL,
  rating       INTEGER CHECK (rating BETWEEN 1 AND 5),
  feedback     TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at  TEXT
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id      INTEGER NOT NULL REFERENCES students(id),
  destination     TEXT NOT NULL,
  reason          TEXT,
  depart_at       TEXT NOT NULL,
  return_at       TEXT NOT NULL,
  parent_consent  INTEGER NOT NULL DEFAULT 0,
  fee_clear       INTEGER NOT NULL DEFAULT 0,   -- snapshot of C1 at submit time
  before_curfew   INTEGER NOT NULL DEFAULT 0,   -- snapshot of C3 at submit time
  status          TEXT NOT NULL CHECK (status IN ('AUTO_APPROVED','PENDING_REVIEW','APPROVED','REJECTED')),
  decision_note   TEXT,
  gate_pass       TEXT UNIQUE,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  author_id  INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Append-only trail of financial, leave, allocation and privilege events
CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id   INTEGER REFERENCES users(id),
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  INTEGER,
  detail     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is immutable'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is immutable'); END;

CREATE INDEX IF NOT EXISTS idx_beds_room ON beds(room_id);
CREATE INDEX IF NOT EXISTS idx_invoices_student ON invoices(student_id, status);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status, priority);
CREATE INDEX IF NOT EXISTS idx_leave_status ON leave_requests(status);

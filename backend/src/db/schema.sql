PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  token_jti TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  revoked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS businesses (
  id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  owner_uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  business_type TEXT NOT NULL CHECK (business_type IN ('kirana', 'clothing', 'stationery', 'gym')),
  features_json TEXT NOT NULL DEFAULT '{}',
  default_template_id TEXT NOT NULL DEFAULT '',
  phone_number_id TEXT UNIQUE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency TEXT NOT NULL DEFAULT 'INR',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_businesses_owner ON businesses(owner_uid);
CREATE INDEX IF NOT EXISTS idx_businesses_type ON businesses(business_type);

CREATE TABLE IF NOT EXISTS business_members (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'staff', 'viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_members_user ON business_members(user_id);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'dashboard',
  consent INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (business_id, phone_e164)
);

CREATE INDEX IF NOT EXISTS idx_customers_business ON customers(business_id);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  brand TEXT DEFAULT '',
  sku TEXT DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'pcs',
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 10 CHECK (reorder_level >= 0),
  emoji TEXT DEFAULT '📦',
  search_aliases_json TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_business_active ON products(business_id, active, name);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(business_id, category);

CREATE TABLE IF NOT EXISTS clothing_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  size TEXT NOT NULL,
  colour TEXT NOT NULL,
  colour_hex TEXT NOT NULL DEFAULT '#0f172a',
  sku TEXT DEFAULT '',
  price_paise INTEGER,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_variants_product ON clothing_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_variants_business ON clothing_variants(business_id);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  items_json TEXT NOT NULL,
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  clarifications_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'committed', 'expired')),
  valid_until TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quotes_business ON quotes(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  bill_no TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  customer_phone TEXT NOT NULL DEFAULT '-',
  channel TEXT NOT NULL DEFAULT 'pos',
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  status TEXT NOT NULL DEFAULT 'completed',
  items_json TEXT NOT NULL,
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  gst_paise INTEGER NOT NULL DEFAULT 0 CHECK (gst_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
  balance_paise INTEGER NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  fulfilment_method TEXT DEFAULT 'counter',
  fulfilment_address TEXT,
  idempotency_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_business_created ON orders(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_business_status ON orders(business_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS udhaar_customers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  balance_paise INTEGER NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  last_payment_date TEXT NOT NULL DEFAULT '',
  last_payment_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (last_payment_amount_paise >= 0),
  due_date TEXT NOT NULL DEFAULT '',
  overdue INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_udhaar_business ON udhaar_customers(business_id, overdue);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_no TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  date TEXT NOT NULL,
  items_count INTEGER NOT NULL DEFAULT 0,
  total_amount_paise INTEGER NOT NULL CHECK (total_amount_paise >= 0),
  status TEXT NOT NULL DEFAULT 'Received' CHECK (status IN ('Received', 'Pending')),
  items_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_purchases_business ON purchases(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_orders (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  items_summary TEXT NOT NULL,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  delivery_type TEXT NOT NULL CHECK (delivery_type IN ('Home Delivery', 'Store Pickup')),
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Confirmed', 'Delivered', 'Rejected')),
  time TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wa_orders_business ON whatsapp_orders(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES whatsapp_orders(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('customer', 'shop')),
  text TEXT NOT NULL,
  time TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wa_messages_order ON whatsapp_messages(order_id, created_at ASC);

CREATE TABLE IF NOT EXISTS clothing_customers (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  total_spend_paise INTEGER NOT NULL DEFAULT 0 CHECK (total_spend_paise >= 0),
  visits INTEGER NOT NULL DEFAULT 1,
  last_visit TEXT NOT NULL DEFAULT '',
  preferred_size TEXT NOT NULL DEFAULT 'M',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clothing_customers_business ON clothing_customers(business_id);

CREATE TABLE IF NOT EXISTS bulk_orders (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  org_name TEXT NOT NULL,
  contact_person TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  item_count INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  total_value_paise INTEGER NOT NULL DEFAULT 0 CHECK (total_value_paise >= 0),
  due_date TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'Pending' CHECK (stage IN ('Pending', 'Ready', 'Delivered')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bulk_orders_business ON bulk_orders(business_id, stage);

CREATE TABLE IF NOT EXISTS gym_plans (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  duration_label TEXT NOT NULL,
  duration_months INTEGER NOT NULL DEFAULT 1,
  duration_unit TEXT NOT NULL DEFAULT 'month',
  duration_value INTEGER NOT NULL DEFAULT 1,
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  active_members INTEGER NOT NULL DEFAULT 0,
  features_json TEXT NOT NULL DEFAULT '[]',
  popular INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gym_plans_business ON gym_plans(business_id);

CREATE TABLE IF NOT EXISTS gym_members (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  plan_id TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  days_remaining INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL CHECK (status IN ('Active', 'Expiring Soon', 'Expired')),
  checked_in_today INTEGER NOT NULL DEFAULT 0,
  check_in_time TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gym_members_business ON gym_members(business_id, status);

CREATE TABLE IF NOT EXISTS gym_attendance (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES gym_members(id) ON DELETE CASCADE,
  check_in_date TEXT NOT NULL,
  check_in_time TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'staff',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gym_attendance_business_date ON gym_attendance(business_id, check_in_date);

CREATE TABLE IF NOT EXISTS gym_payments (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  receipt_no TEXT NOT NULL,
  member_id TEXT NOT NULL,
  member_name TEXT NOT NULL,
  member_phone TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL,
  validity TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  method TEXT NOT NULL CHECK (method IN ('UPI', 'Cash', 'Card')),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Paid', 'Pending')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gym_payments_business ON gym_payments(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS gym_leads (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  customer_phone TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS receipt_templates (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  business_type TEXT NOT NULL CHECK (business_type IN ('kirana', 'clothing', 'stationery', 'gym')),
  name TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('built-in', 'scanned')),
  paper_size TEXT NOT NULL CHECK (paper_size IN ('58mm', '80mm', 'A5', 'A4')),
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_templates_business ON receipt_templates(business_id, business_type);

CREATE TABLE IF NOT EXISTS ai_messages (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  text TEXT NOT NULL,
  time TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_business ON ai_messages(business_id, created_at ASC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  business_type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  time TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_business ON notifications(business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS conversations (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  customer_phone TEXT NOT NULL,
  conversation_state TEXT NOT NULL DEFAULT 'IDLE',
  intent TEXT,
  draft_quote_id TEXT,
  collected_items_json TEXT NOT NULL DEFAULT '[]',
  missing_information_json TEXT NOT NULL DEFAULT '[]',
  last_processed_message_id TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (business_id, customer_phone)
);

CREATE TABLE IF NOT EXISTS processed_webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  business_id TEXT,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_business ON audit_events(business_id, created_at DESC);

import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from '../utils/password';
import { withTransaction } from './sqlite';
import {
  DEMO_BUSINESSES,
  DEMO_CLOTHING_PRODUCTS,
  DEMO_KIRANA_PRODUCTS,
  DEMO_STATIONERY_PRODUCTS,
  getBuiltinTemplatesForType,
} from './seedData';
import type { BusinessType } from '../types/domain';

export const DEMO_USER_ID = 'user-demo-owner';
export const DEMO_USER_EMAIL = 'demo@businessos.in';
export const DEMO_USER_PASSWORD = process.env.DEMO_USER_PASSWORD || 'Demo@1234';

export function seedBuiltinTemplatesForBusiness(
  db: DatabaseSync,
  businessId: string,
  businessType: BusinessType,
  now: string
): string {
  const templates = getBuiltinTemplatesForType(businessType);
  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO receipt_templates (
      id, business_id, business_type, name, source, paper_size, config_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'built-in', ?, ?, ?, ?)
  `);
  for (const tpl of templates) {
    const id = `${businessId}__${tpl.idSuffix}`;
    insertStmt.run(
      id,
      businessId,
      businessType,
      tpl.name,
      tpl.paperSize,
      JSON.stringify(tpl.configJson),
      now,
      now
    );
  }
  return `${businessId}__${templates[0].idSuffix}`;
}

export function seedDemoDatabase(db: DatabaseSync): void {
  const existingDemo = db
    .prepare('SELECT id FROM users WHERE id = ?')
    .get(DEMO_USER_ID) as { id: string } | undefined;

  if (existingDemo) return;

  const now = new Date().toISOString();
  const demoPasswordHash = hashPassword(DEMO_USER_PASSWORD);

  withTransaction(db, () => {
    db.prepare(`
      INSERT INTO users (id, email, name, phone, password_hash, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(DEMO_USER_ID, DEMO_USER_EMAIL, 'Ramesh Sharma', '+91 98220 45120', demoPasswordHash, now, now);

    const insertBiz = db.prepare(`
      INSERT INTO businesses (
        id, business_name, owner_name, owner_uid, phone, city, address, gstin, upi_id,
        business_type, features_json, default_template_id, phone_number_id, timezone, currency, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Asia/Kolkata', 'INR', 1, ?, ?)
    `);

    const insertMember = db.prepare(`
      INSERT INTO business_members (business_id, user_id, role, status, created_at)
      VALUES (?, ?, 'owner', 'active', ?)
    `);

    for (const biz of DEMO_BUSINESSES) {
      const defaultTplId = `${biz.id}__${biz.defaultTemplateId}`;
      insertBiz.run(
        biz.id,
        biz.businessName,
        biz.ownerName,
        DEMO_USER_ID,
        biz.phone,
        biz.city,
        biz.address,
        biz.gstin,
        biz.upiId,
        biz.businessType,
        JSON.stringify(biz.features),
        defaultTplId,
        biz.phoneNumberId,
        now,
        now
      );
      insertMember.run(biz.id, DEMO_USER_ID, now);
      seedBuiltinTemplatesForBusiness(db, biz.id, biz.businessType, now);
    }

    const insertProduct = db.prepare(`
      INSERT INTO products (
        id, business_id, name, category, brand, sku, unit, price_paise, stock, reorder_level, emoji, search_aliases_json, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    for (const p of DEMO_KIRANA_PRODUCTS) {
      insertProduct.run(
        `biz-demo-kirana__${p.id}`,
        'biz-demo-kirana',
        p.name,
        p.category,
        '',
        p.unit,
        p.price * 100,
        p.stock,
        p.reorderLevel,
        p.emoji,
        JSON.stringify(p.aliases || []),
        now,
        now
      );
    }

    const insertVariant = db.prepare(`
      INSERT INTO clothing_variants (
        id, product_id, business_id, size, colour, colour_hex, sku, price_paise, stock, active
      ) VALUES (?, ?, 'biz-demo-clothing', ?, ?, ?, '', NULL, ?, 1)
    `);

    for (const p of DEMO_CLOTHING_PRODUCTS) {
      const prodId = `biz-demo-clothing__${p.id}`;
      insertProduct.run(
        prodId,
        'biz-demo-clothing',
        p.name,
        p.category,
        p.sku || '',
        p.unit,
        p.price * 100,
        p.stock,
        p.reorderLevel,
        p.emoji,
        '[]',
        now,
        now
      );
      for (const v of p.variants || []) {
        insertVariant.run(
          `biz-demo-clothing__${v.id}`,
          prodId,
          v.size,
          v.colour,
          v.colourHex,
          v.stock
        );
      }
    }

    for (const p of DEMO_STATIONERY_PRODUCTS) {
      insertProduct.run(
        `biz-demo-stationery__${p.id}`,
        'biz-demo-stationery',
        p.name,
        p.category,
        '',
        p.unit,
        p.price * 100,
        p.stock,
        p.reorderLevel,
        p.emoji,
        JSON.stringify(p.aliases || []),
        now,
        now
      );
    }

    // Clothing recent orders
    const clothingOrders = [
      { id: 'co-1', billNo: 'VST-4082', customerName: 'Ananya Deshmukh', itemsCount: 2, total: 3449, paymentMethod: 'UPI', time: '11:20 AM', status: 'Paid' },
      { id: 'co-2', billNo: 'VST-4083', customerName: 'Rohan Kulkarni', itemsCount: 3, total: 4997, paymentMethod: 'Card', time: '12:45 PM', status: 'Paid' },
      { id: 'co-3', billNo: 'VST-4084', customerName: 'Meera Joshi', itemsCount: 1, total: 4490, paymentMethod: 'UPI', time: '02:15 PM', status: 'Paid' },
      { id: 'co-4', billNo: 'VST-4085', customerName: 'Siddharth Patwardhan', itemsCount: 2, total: 2498, paymentMethod: 'Cash', time: '04:05 PM', status: 'Paid' },
      { id: 'co-5', billNo: 'VST-4086', customerName: 'Priya Gokhale', itemsCount: 1, total: 2150, paymentMethod: 'UPI', time: '05:30 PM', status: 'Pending' },
    ];
    const insertOrder = db.prepare(`
      INSERT INTO orders (
        id, business_id, bill_no, customer_id, customer_name, customer_phone, channel, payment_method, status,
        items_json, subtotal_paise, discount_paise, gst_paise, total_paise, paid_paise, balance_paise,
        fulfilment_method, idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, NULL, ?, '-', 'pos', ?, ?, ?, ?, 0, 0, ?, ?, 0, 'counter', NULL, ?, ?)
    `);
    for (const o of clothingOrders) {
      const itemsJson = JSON.stringify([
        { productId: 'demo', nameSnapshot: `${o.itemsCount} boutique item(s)`, unit: 'pcs', qty: o.itemsCount, unitPricePaise: Math.round((o.total * 100) / o.itemsCount), lineTotalPaise: o.total * 100 },
      ]);
      insertOrder.run(
        `biz-demo-clothing__${o.id}`,
        'biz-demo-clothing',
        o.billNo,
        o.customerName,
        o.paymentMethod,
        o.status,
        itemsJson,
        o.total * 100,
        o.total * 100,
        o.status === 'Paid' ? o.total * 100 : 0,
        now,
        now
      );
    }

    // Udhaar customers
    const udhaar = [
      { id: 'ud-1', name: 'Rajeshwari Kulkarni', phone: '+91 98224 11890', area: 'Rambaug Colony, Kothrud', balance: 4850, lastPaymentDate: '18 Nov 2026', lastPaymentAmount: 1500, dueDate: '01 Dec 2026', overdue: 1 },
      { id: 'ud-2', name: 'Suresh Bhosale', phone: '+91 97641 22904', area: 'Dahanukar Colony', balance: 2340, lastPaymentDate: '29 Nov 2026', lastPaymentAmount: 2000, dueDate: '10 Dec 2026', overdue: 0 },
      { id: 'ud-3', name: 'Sunita Sathe', phone: '+91 99218 65432', area: 'Ideal Colony, Paud Rd', balance: 6120, lastPaymentDate: '05 Nov 2026', lastPaymentAmount: 1000, dueDate: '25 Nov 2026', overdue: 1 },
      { id: 'ud-4', name: 'Mahesh Chavan', phone: '+91 94230 78115', area: 'Karve Nagar', balance: 1480, lastPaymentDate: '02 Dec 2026', lastPaymentAmount: 1200, dueDate: '15 Dec 2026', overdue: 0 },
      { id: 'ud-5', name: 'Kavita Phadke', phone: '+91 98501 44210', area: 'Bavdhan Budruk', balance: 3790, lastPaymentDate: '12 Nov 2026', lastPaymentAmount: 2500, dueDate: '02 Dec 2026', overdue: 1 },
      { id: 'ud-6', name: 'Prakash Jadhav', phone: '+91 98812 50321', area: 'Kothrud Stand', balance: 920, lastPaymentDate: '03 Dec 2026', lastPaymentAmount: 800, dueDate: '18 Dec 2026', overdue: 0 },
    ];
    const insertUdhaar = db.prepare(`
      INSERT INTO udhaar_customers (
        id, business_id, name, phone, area, balance_paise, last_payment_date, last_payment_amount_paise, due_date, overdue, created_at, updated_at
      ) VALUES (?, 'biz-demo-kirana', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const u of udhaar) {
      insertUdhaar.run(`biz-demo-kirana__${u.id}`, u.name, u.phone, u.area, u.balance * 100, u.lastPaymentDate, u.lastPaymentAmount * 100, u.dueDate, u.overdue, now, now);
    }

    // Purchases
    const purchases = [
      { id: 'pur-k1', biz: 'biz-demo-kirana', invoiceNo: 'MKD-2026-884', supplierName: 'Mahalaxmi Wholesale Traders, Market Yard', date: '03 Dec 2026', itemsCount: 14, totalAmount: 28450, status: 'Received' },
      { id: 'pur-k2', biz: 'biz-demo-kirana', invoiceNo: 'AMU-PU-4102', supplierName: 'Pune Sahyadri Dairy Distributors', date: '02 Dec 2026', itemsCount: 6, totalAmount: 9640, status: 'Received' },
      { id: 'pur-k3', biz: 'biz-demo-kirana', invoiceNo: 'ITC-DIST-901', supplierName: 'Deccan FMCG Agencies', date: '29 Nov 2026', itemsCount: 22, totalAmount: 41200, status: 'Received' },
      { id: 'pur-k4', biz: 'biz-demo-kirana', invoiceNo: 'SHV-OIL-318', supplierName: 'Shivneri Oils & Pulses', date: '26 Nov 2026', itemsCount: 9, totalAmount: 19800, status: 'Pending' },
      { id: 'pur-s1', biz: 'biz-demo-stationery', invoiceNo: 'NAV-26-512', supplierName: 'Navneet Education Depot, Pune', date: '02 Dec 2026', itemsCount: 12, totalAmount: 36400, status: 'Received' },
      { id: 'pur-s2', biz: 'biz-demo-stationery', invoiceNo: 'JKP-W-1094', supplierName: 'Sahyadri Paper Mart, Budhwar Peth', date: '30 Nov 2026', itemsCount: 5, totalAmount: 24800, status: 'Received' },
      { id: 'pur-s3', biz: 'biz-demo-stationery', invoiceNo: 'CAM-ART-771', supplierName: 'Kokuyo Camlin Regional Stockist', date: '27 Nov 2026', itemsCount: 18, totalAmount: 18250, status: 'Received' },
    ];
    const insertPurchase = db.prepare(`
      INSERT INTO purchases (id, business_id, invoice_no, supplier_name, date, items_count, total_amount_paise, status, items_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)
    `);
    for (const p of purchases) {
      insertPurchase.run(`${p.biz}__${p.id}`, p.biz, p.invoiceNo, p.supplierName, p.date, p.itemsCount, p.totalAmount * 100, p.status, now);
    }

    // WhatsApp Orders & Messages
    const waOrders = [
      {
        id: 'wa-k1', biz: 'biz-demo-kirana', customerName: 'Sneha Gokhale', phone: '+91 98230 19402',
        itemsSummary: '2x Aashirvaad Atta 5kg, 2x Amul Milk 500ml, 1x Tata Salt 1kg', total: 672, deliveryType: 'Home Delivery', status: 'Pending', time: '10:42 AM',
        messages: [
          { id: 'm1', sender: 'customer', text: 'Namaste Sharma ji, please send 2 Aashirvaad Atta 5kg, 2 Amul Taaza milk and 1 Tata Salt to Flat 402, Yashwant Residency.', time: '10:41 AM' },
          { id: 'm2', sender: 'shop', text: 'Namaste Sneha tai! Order total is ₹672. Would you prefer Home Delivery or Store Pickup?', time: '10:42 AM' },
          { id: 'm3', sender: 'customer', text: 'Home Delivery please, UPI on delivery works!', time: '10:42 AM' },
        ],
      },
      {
        id: 'wa-k2', biz: 'biz-demo-kirana', customerName: 'Amitabh Ranade', phone: '+91 97650 88321',
        itemsSummary: '1x India Gate Basmati 5kg, 2x Fortune Oil 1L, 1x Red Label 500g', total: 1046, deliveryType: 'Store Pickup', status: 'Confirmed', time: '09:55 AM',
        messages: [
          { id: 'm1', sender: 'customer', text: 'Hi, keeping 5kg Basmati, 2L Fortune oil and 500g Red Label ready? I will pick up in 20 mins.', time: '09:50 AM' },
          { id: 'm2', sender: 'shop', text: 'Ji sir, packed and ready at counter 1! Total ₹1,046.', time: '09:55 AM' },
        ],
      },
      {
        id: 'wa-k3', biz: 'biz-demo-kirana', customerName: 'Pallavi Kale', phone: '+91 99220 44180',
        itemsSummary: '3x Maggi 4-pack, 2x Haldiram Bhujia, 4x Paper Boat Aamras', total: 418, deliveryType: 'Home Delivery', status: 'Delivered', time: '08:30 AM',
        messages: [
          { id: 'm1', sender: 'customer', text: 'Morning! Need snacks for kids picnic - 3 Maggi 4-packs, 2 Aloo Bhujia, 4 Paper Boat Aamras.', time: '08:22 AM' },
          { id: 'm2', sender: 'shop', text: 'Dispatched with Raju! Delivered at 8:45 AM.', time: '08:30 AM' },
        ],
      },
      {
        id: 'wa-c1', biz: 'biz-demo-clothing', customerName: 'Aditi Patki', phone: '+91 98221 76310',
        itemsSummary: 'FabCotton Lucknowi Kurta (M - Ivory White), Handloom Dupatta', total: 1948, deliveryType: 'Store Pickup', status: 'Pending', time: '11:15 AM',
        messages: [
          { id: 'm1', sender: 'customer', text: 'Hi Vastra Boutique! Is the Ivory White Lucknowi Kurta available in size M?', time: '11:12 AM' },
          { id: 'm2', sender: 'shop', text: 'Yes Aditi! We have 7 pieces in M (₹1,299). Want us to hold one with a matching coral dupatta?', time: '11:14 AM' },
          { id: 'm3', sender: 'customer', text: 'Yes please! Reserve both for Store Pickup around 5 PM.', time: '11:15 AM' },
        ],
      },
      {
        id: 'wa-c2', biz: 'biz-demo-clothing', customerName: 'Vikramaditya More', phone: '+91 98810 29384',
        itemsSummary: '2x Linen Mandarin Shirt (L - Powder Blue), 1x Stretch Chino (L)', total: 4597, deliveryType: 'Home Delivery', status: 'Confirmed', time: '10:05 AM',
        messages: [
          { id: 'm1', sender: 'customer', text: 'Need 2 Powder Blue Linen shirts in L and Khaki Chinos size L delivered to Baner.', time: '10:02 AM' },
          { id: 'm2', sender: 'shop', text: 'Confirmed! Packing your order now. Same-day courier reaches Baner by 4 PM.', time: '10:05 AM' },
        ],
      },
      {
        id: 'wa-s1', biz: 'biz-demo-stationery', customerName: 'Abhinav Vidyalaya Coordinator', phone: '+91 94223 55102',
        itemsSummary: '40x Classmate Long Notebook, 20x Camlin Geometry Box', total: 5500, deliveryType: 'Home Delivery', status: 'Pending', time: '10:20 AM',
        messages: [
          { id: 'm1', sender: 'customer', text: 'Namaskar Vidya Pustak Kendra, urgent requirement for 40 Classmate notebooks & 20 geometry boxes today.', time: '10:18 AM' },
          { id: 'm2', sender: 'shop', text: 'Namaskar! Checking stock for geometry boxes and preparing institutional GST quote.', time: '10:20 AM' },
        ],
      },
      {
        id: 'wa-s2', biz: 'biz-demo-stationery', customerName: 'Rutuja Pendse', phone: '+91 98235 61209',
        itemsSummary: '2x JK Copier A4 Ream, 1x Whiteboard Marker Set', total: 740, deliveryType: 'Store Pickup', status: 'Confirmed', time: '09:30 AM',
        messages: [
          { id: 'm1', sender: 'customer', text: 'Keep 2 A4 JK Copier reams and 1 marker pack aside, picking up on way to office.', time: '09:28 AM' },
          { id: 'm2', sender: 'shop', text: 'Done madam! Bill ₹740 ready at pickup desk.', time: '09:30 AM' },
        ],
      },
    ];
    const insertWaOrder = db.prepare(`
      INSERT INTO whatsapp_orders (id, business_id, customer_name, phone, items_summary, total_paise, delivery_type, status, time, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertWaMsg = db.prepare(`
      INSERT INTO whatsapp_messages (id, order_id, business_id, sender, text, time, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const wo of waOrders) {
      const woId = `${wo.biz}__${wo.id}`;
      insertWaOrder.run(woId, wo.biz, wo.customerName, wo.phone, wo.itemsSummary, wo.total * 100, wo.deliveryType, wo.status, wo.time, now, now);
      for (const m of wo.messages) {
        insertWaMsg.run(`${woId}__${m.id}`, woId, wo.biz, m.sender, m.text, m.time, now);
      }
    }

    // Clothing customers
    const clothingCustomers = [
      { id: 'cc-1', name: 'Ananya Deshmukh', phone: '+91 98220 31456', totalSpend: 18450, visits: 7, lastVisit: '04 Dec 2026', preferredSize: 'M' },
      { id: 'cc-2', name: 'Rohan Kulkarni', phone: '+91 97654 19823', totalSpend: 12990, visits: 4, lastVisit: '04 Dec 2026', preferredSize: 'L' },
      { id: 'cc-3', name: 'Meera Joshi', phone: '+91 99210 87412', totalSpend: 26400, visits: 9, lastVisit: '03 Dec 2026', preferredSize: 'Free / S' },
      { id: 'cc-4', name: 'Siddharth Patwardhan', phone: '+91 98500 66218', totalSpend: 9840, visits: 3, lastVisit: '01 Dec 2026', preferredSize: 'XL' },
      { id: 'cc-5', name: 'Priya Gokhale', phone: '+91 98234 55109', totalSpend: 15200, visits: 5, lastVisit: '28 Nov 2026', preferredSize: 'M' },
      { id: 'cc-6', name: 'Nikhil Apte', phone: '+91 94220 90123', totalSpend: 7650, visits: 2, lastVisit: '22 Nov 2026', preferredSize: 'L' },
    ];
    const insertClothingCustomer = db.prepare(`
      INSERT INTO clothing_customers (id, business_id, name, phone, total_spend_paise, visits, last_visit, preferred_size, created_at, updated_at)
      VALUES (?, 'biz-demo-clothing', ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of clothingCustomers) {
      insertClothingCustomer.run(`biz-demo-clothing__${c.id}`, c.name, c.phone, c.totalSpend * 100, c.visits, c.lastVisit, c.preferredSize, now, now);
    }

    // Bulk Orders (Stationery)
    const bulkOrders = [
      { id: 'bo-1', orgName: 'Fergusson Junior College', contactPerson: 'Prof. S. Chitale', phone: '+91 98221 40501', itemCount: 320, summary: '250x Spiral Registers, 50x JK A4 Reams, 20x Marker Sets', totalValue: 52900, dueDate: '07 Dec 2026', stage: 'Pending' },
      { id: 'bo-2', orgName: 'Symbiosis Primary School', contactPerson: 'Mrs. Aparna Lele', phone: '+91 97651 88920', itemCount: 180, summary: '120x Classmate Notebooks, 60x Camlin Geometry Boxes', totalValue: 16500, dueDate: '06 Dec 2026', stage: 'Pending' },
      { id: 'bo-3', orgName: 'Bharati Vidyapeeth Admin', contactPerson: 'Mr. Ganesh Shinde', phone: '+91 94225 33910', itemCount: 95, summary: '60x A4 Paper Reams, 25x Stapler Sets, 10x Sticky Note Packs', totalValue: 22075, dueDate: '05 Dec 2026', stage: 'Ready' },
      { id: 'bo-4', orgName: 'Persistent Systems Baner Office', contactPerson: 'Ms. Tanvi Oak', phone: '+91 98502 12094', itemCount: 140, summary: '80x Spiral Registers, 40x Reynolds Trimax, 20x Whiteboard Markers', totalValue: 15600, dueDate: '05 Dec 2026', stage: 'Ready' },
      { id: 'bo-5', orgName: 'Millennium National School', contactPerson: 'Mrs. Deepa Karve', phone: '+91 99224 77611', itemCount: 240, summary: '150x NCERT Maths Books, 90x Faber-Castell Colour Packs', totalValue: 46350, dueDate: '02 Dec 2026', stage: 'Delivered' },
    ];
    const insertBulk = db.prepare(`
      INSERT INTO bulk_orders (id, business_id, org_name, contact_person, phone, item_count, summary, total_value_paise, due_date, stage, created_at, updated_at)
      VALUES (?, 'biz-demo-stationery', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const b of bulkOrders) {
      insertBulk.run(`biz-demo-stationery__${b.id}`, b.orgName, b.contactPerson, b.phone, b.itemCount, b.summary, b.totalValue * 100, b.dueDate, b.stage, now, now);
    }

    // Gym Plans
    const gymPlans = [
      { id: 'plan-monthly', name: 'Monthly Flex', durationLabel: '1 Month', durationMonths: 1, durationUnit: 'month', durationValue: 1, price: 1500, activeMembers: 64, popular: 0, features: ['Full gym floor access', 'Locker & shower facility', 'Basic fitness assessment'] },
      { id: 'plan-quarterly', name: 'Quarterly Transform', durationLabel: '3 Months', durationMonths: 3, durationUnit: 'month', durationValue: 3, price: 4000, activeMembers: 78, popular: 1, features: ['Full gym + cardio zone', '2 group classes/week (HIIT/Zumba)', 'Monthly InBody composition scan', 'Custom workout split'] },
      { id: 'plan-yearly', name: 'Yearly Pro', durationLabel: '12 Months', durationMonths: 12, durationUnit: 'year', durationValue: 1, price: 12000, activeMembers: 44, popular: 0, features: ['Unlimited gym & all group classes', 'Bi-weekly nutritionist check-in', '15-day freeze flexibility', '2 complimentary guest passes/month'] },
    ];
    const insertPlan = db.prepare(`
      INSERT INTO gym_plans (id, business_id, name, duration_label, duration_months, duration_unit, duration_value, price_paise, active_members, features_json, popular, active, updated_at)
      VALUES (?, 'biz-demo-gym', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const p of gymPlans) {
      insertPlan.run(`biz-demo-gym__${p.id}`, p.name, p.durationLabel, p.durationMonths, p.durationUnit, p.durationValue, p.price * 100, p.activeMembers, JSON.stringify(p.features), p.popular, now);
    }

    // Gym Members
    const gymMembers = [
      { id: 'gm-01', name: 'Aarav Deshpande', phone: '+91 98230 11201', planId: 'biz-demo-gym__plan-quarterly', planName: 'Quarterly Transform', startDate: '10 Sep 2026', expiryDate: '09 Dec 2026', daysRemaining: 5, status: 'Expiring Soon', checkedInToday: 1, checkInTime: '06:45 AM' },
      { id: 'gm-02', name: 'Neha Marathe', phone: '+91 97642 33018', planId: 'biz-demo-gym__plan-yearly', planName: 'Yearly Pro', startDate: '15 Mar 2026', expiryDate: '14 Mar 2027', daysRemaining: 100, status: 'Active', checkedInToday: 1, checkInTime: '07:10 AM' },
      { id: 'gm-03', name: 'Omkar Sawant', phone: '+91 98501 77429', planId: 'biz-demo-gym__plan-monthly', planName: 'Monthly Flex', startDate: '08 Nov 2026', expiryDate: '07 Dec 2026', daysRemaining: 3, status: 'Expiring Soon', checkedInToday: 0, checkInTime: null },
      { id: 'gm-04', name: 'Riya Bhave', phone: '+91 99214 66201', planId: 'biz-demo-gym__plan-quarterly', planName: 'Quarterly Transform', startDate: '20 Oct 2026', expiryDate: '19 Jan 2027', daysRemaining: 46, status: 'Active', checkedInToday: 1, checkInTime: '07:45 AM' },
      { id: 'gm-05', name: 'Karanveer Singh', phone: '+91 98811 40293', planId: 'biz-demo-gym__plan-monthly', planName: 'Monthly Flex', startDate: '01 Nov 2026', expiryDate: '30 Nov 2026', daysRemaining: -4, status: 'Expired', checkedInToday: 0, checkInTime: null },
      { id: 'gm-06', name: 'Shruti Kulkarni', phone: '+91 94220 51908', planId: 'biz-demo-gym__plan-yearly', planName: 'Yearly Pro', startDate: '01 Aug 2026', expiryDate: '31 Jul 2027', daysRemaining: 239, status: 'Active', checkedInToday: 0, checkInTime: null },
      { id: 'gm-07', name: 'Pranav Gokhale', phone: '+91 98225 89412', planId: 'biz-demo-gym__plan-monthly', planName: 'Monthly Flex', startDate: '11 Nov 2026', expiryDate: '10 Dec 2026', daysRemaining: 6, status: 'Expiring Soon', checkedInToday: 1, checkInTime: '08:15 AM' },
      { id: 'gm-08', name: 'Tanaya Joshi', phone: '+91 97655 12844', planId: 'biz-demo-gym__plan-quarterly', planName: 'Quarterly Transform', startDate: '12 Sep 2026', expiryDate: '11 Dec 2026', daysRemaining: 7, status: 'Expiring Soon', checkedInToday: 0, checkInTime: null },
      { id: 'gm-09', name: 'Devendra Patil', phone: '+91 98231 99801', planId: 'biz-demo-gym__plan-yearly', planName: 'Yearly Pro', startDate: '05 Jan 2026', expiryDate: '04 Jan 2027', daysRemaining: 31, status: 'Active', checkedInToday: 0, checkInTime: null },
      { id: 'gm-10', name: 'Manasi Sathe', phone: '+91 99220 14789', planId: 'biz-demo-gym__plan-monthly', planName: 'Monthly Flex', startDate: '03 Nov 2026', expiryDate: '02 Dec 2026', daysRemaining: -2, status: 'Expired', checkedInToday: 0, checkInTime: null },
    ];
    const insertMemberGym = db.prepare(`
      INSERT INTO gym_members (id, business_id, name, phone, plan_id, plan_name, start_date, expiry_date, days_remaining, status, checked_in_today, check_in_time, created_at, updated_at)
      VALUES (?, 'biz-demo-gym', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of gymMembers) {
      insertMemberGym.run(`biz-demo-gym__${m.id}`, m.name, m.phone, m.planId, m.planName, m.startDate, m.expiryDate, m.daysRemaining, m.status, m.checkedInToday, m.checkInTime, now, now);
    }

    // Gym Payments
    const gymPayments = [
      { id: 'gp-1', receiptNo: 'ICF-2026-910', memberId: 'biz-demo-gym__gm-02', memberName: 'Neha Marathe', memberPhone: '+91 97642 33018', planName: 'Yearly Pro', validity: '15 Mar 2026 – 14 Mar 2027', amount: 12000, method: 'UPI', date: '04 Dec 2026', status: 'Paid' },
      { id: 'gp-2', receiptNo: 'ICF-2026-909', memberId: 'biz-demo-gym__gm-04', memberName: 'Riya Bhave', memberPhone: '+91 99214 66201', planName: 'Quarterly Transform', validity: '20 Oct 2026 – 19 Jan 2027', amount: 4000, method: 'UPI', date: '03 Dec 2026', status: 'Paid' },
      { id: 'gp-3', receiptNo: 'ICF-2026-908', memberId: 'biz-demo-gym__gm-07', memberName: 'Pranav Gokhale', memberPhone: '+91 98225 89412', planName: 'Monthly Flex', validity: '11 Nov 2026 – 10 Dec 2026', amount: 1500, method: 'Cash', date: '02 Dec 2026', status: 'Paid' },
      { id: 'gp-4', receiptNo: 'ICF-2026-907', memberId: 'biz-demo-gym__gm-09', memberName: 'Devendra Patil', memberPhone: '+91 98231 99801', planName: 'Yearly Pro', validity: '05 Jan 2026 – 04 Jan 2027', amount: 12000, method: 'Card', date: '30 Nov 2026', status: 'Paid' },
      { id: 'gp-5', receiptNo: 'ICF-2026-906', memberId: 'biz-demo-gym__gm-03', memberName: 'Omkar Sawant', memberPhone: '+91 98501 77429', planName: 'Monthly Flex', validity: '08 Nov 2026 – 07 Dec 2026', amount: 1500, method: 'UPI', date: '28 Nov 2026', status: 'Pending' },
    ];
    const insertGymPayment = db.prepare(`
      INSERT INTO gym_payments (id, business_id, receipt_no, member_id, member_name, member_phone, plan_name, validity, amount_paise, method, date, status, created_at)
      VALUES (?, 'biz-demo-gym', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const gp of gymPayments) {
      insertGymPayment.run(`biz-demo-gym__${gp.id}`, gp.receiptNo, gp.memberId, gp.memberName, gp.memberPhone, gp.planName, gp.validity, gp.amount * 100, gp.method, gp.date, gp.status, now);
    }

    // AI Messages
    const aiMsgs = [
      { id: 'ai-k1', biz: 'biz-demo-kirana', role: 'assistant', text: 'Namaste! I have synced your DukaanOS stock, Udhaar khata, and WhatsApp orders. Ask me anything about today’s store performance or restocking.', time: '09:00 AM' },
      { id: 'ai-k2', biz: 'biz-demo-kirana', role: 'user', text: 'Which items need urgent restocking today?', time: '09:02 AM' },
      { id: 'ai-k3', biz: 'biz-demo-kirana', role: 'assistant', text: '6 items are below reorder threshold right now: Paper Boat Aamras (3 left), Amul Butter 100g (4 left), Red Label Tea 500g (5 left), Toor Dal 1kg (6 left), Everest Garam Masala (7 left), and Amul Taaza Milk (8 left). Shall I prepare a PO for Mahalaxmi Wholesale Traders?', time: '09:02 AM' },
      { id: 'ai-c1', biz: 'biz-demo-clothing', role: 'assistant', text: 'Welcome to ClothingOS Insights! Ask about size-wise stock gaps, top variants, or customer spend trends.', time: '10:00 AM' },
      { id: 'ai-s1', biz: 'biz-demo-stationery', role: 'assistant', text: 'StationeryOS Assistant is ready. Ask about pending institutional bulk orders, low-stock school kits, or supplier invoices.', time: '09:30 AM' },
      { id: 'ai-g1', biz: 'biz-demo-gym', role: 'assistant', text: 'GymOS Coach Assistant ready! Ask about expiring memberships, peak floor hours, or renewal reminders.', time: '08:00 AM' },
    ];
    const insertAi = db.prepare(`
      INSERT INTO ai_messages (id, business_id, role, text, time, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const m of aiMsgs) {
      insertAi.run(`${m.biz}__${m.id}`, m.biz, m.role, m.text, m.time, now);
    }

    // Notifications
    const notifs = [
      { id: 'n-1', biz: 'biz-demo-kirana', bt: 'kirana', title: 'Low stock alert: Amul Butter 100g', detail: 'Only 4 packs remaining (reorder level: 15)', time: '12m ago' },
      { id: 'n-2', biz: 'biz-demo-kirana', bt: 'kirana', title: 'New WhatsApp order from Sneha Gokhale', detail: '₹672 · Home Delivery requested', time: '25m ago' },
      { id: 'n-3', biz: 'biz-demo-clothing', bt: 'clothing', title: 'Size S low on Anarkali Kurti Set', detail: '1 piece remaining in Mustard Ochre', time: '18m ago' },
      { id: 'n-4', biz: 'biz-demo-clothing', bt: 'clothing', title: 'WhatsApp outfit hold: Aditi Patki', detail: 'Requested M Ivory White Kurta for 5 PM pickup', time: '34m ago' },
      { id: 'n-5', biz: 'biz-demo-stationery', bt: 'stationery', title: 'Bulk order due in 2 days', detail: 'Symbiosis Primary School (180 items)', time: '1h ago' },
      { id: 'n-6', biz: 'biz-demo-gym', bt: 'gym', title: '4 memberships expiring this week', detail: 'Aarav Deshpande, Omkar Sawant + 2 more', time: '20m ago' },
    ];
    const insertNotif = db.prepare(`
      INSERT INTO notifications (id, business_id, business_type, title, detail, time, read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    `);
    for (const n of notifs) {
      insertNotif.run(`${n.biz}__${n.id}`, n.biz, n.bt, n.title, n.detail, n.time, now);
    }
  });
}

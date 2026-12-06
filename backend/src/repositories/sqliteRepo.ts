import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db/sqlite';
import { seedBuiltinTemplatesForBusiness } from '../db/seed';
import { AppError } from '../utils/errors';
import type { CreateBusinessInput, DataStore } from './interfaces';
import type {
  AIChatMessageRecord,
  AuditEventRecord,
  BulkOrderRecord,
  BusinessMembership,
  BusinessRecord,
  BusinessType,
  ClothingCustomerRecord,
  ClothingVariantRecord,
  ConversationStateRecord,
  GymLeadRecord,
  GymMemberRecord,
  GymPaymentRecord,
  GymPlanRecord,
  MemberRole,
  NotificationRecord,
  ProductRecord,
  PurchaseInvoiceRecord,
  QuoteRecord,
  ReceiptTemplateRecord,
  SaleOrderItemRecord,
  SaleOrderRecord,
  UdhaarCustomerRecord,
  UserRecord,
  WhatsAppMessageRecord,
  WhatsAppOrderRecord,
} from '../types/domain';

type SqlRow = Record<string, unknown>;

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapUser(row: SqlRow): UserRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    phone: String(row.phone || ''),
    passwordHash: String(row.password_hash),
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapBusiness(row: SqlRow): BusinessRecord {
  return {
    id: String(row.id),
    businessName: String(row.business_name),
    ownerName: String(row.owner_name),
    ownerUid: String(row.owner_uid),
    phone: String(row.phone || ''),
    city: String(row.city || ''),
    address: String(row.address || ''),
    gstin: String(row.gstin || ''),
    upiId: String(row.upi_id || ''),
    businessType: String(row.business_type) as BusinessType,
    features: parseJson<Record<string, boolean>>(row.features_json, {}),
    defaultTemplateId: String(row.default_template_id || ''),
    phoneNumberId: row.phone_number_id ? String(row.phone_number_id) : null,
    timezone: String(row.timezone || 'Asia/Kolkata'),
    currency: String(row.currency || 'INR'),
    active: Boolean(row.active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapVariant(row: SqlRow): ClothingVariantRecord {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    businessId: String(row.business_id),
    size: String(row.size) as ClothingVariantRecord['size'],
    colour: String(row.colour),
    colourHex: String(row.colour_hex || '#0f172a'),
    sku: row.sku ? String(row.sku) : '',
    pricePaise: typeof row.price_paise === 'number' ? row.price_paise : null,
    stock: Number(row.stock || 0),
    active: Boolean(row.active),
  };
}

function mapProduct(row: SqlRow, variants: ClothingVariantRecord[] = []): ProductRecord {
  return {
    id: String(row.id),
    businessId: String(row.business_id),
    name: String(row.name),
    category: String(row.category || 'General'),
    brand: String(row.brand || ''),
    sku: String(row.sku || ''),
    unit: String(row.unit || 'pcs'),
    pricePaise: Number(row.price_paise),
    stock: Number(row.stock || 0),
    reorderLevel: Number(row.reorder_level || 10),
    emoji: String(row.emoji || '📦'),
    searchAliases: parseJson<string[]>(row.search_aliases_json, []),
    active: Boolean(row.active),
    variants: variants.length > 0 ? variants : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapOrder(row: SqlRow): SaleOrderRecord {
  return {
    id: String(row.id),
    businessId: String(row.business_id),
    billNo: String(row.bill_no),
    customerId: row.customer_id ? String(row.customer_id) : null,
    customerName: String(row.customer_name || 'Walk-in Customer'),
    customerPhone: String(row.customer_phone || '-'),
    channel: String(row.channel || 'pos') as SaleOrderRecord['channel'],
    paymentMethod: String(row.payment_method || 'UPI') as SaleOrderRecord['paymentMethod'],
    status: String(row.status || 'completed') as SaleOrderRecord['status'],
    items: parseJson<SaleOrderItemRecord[]>(row.items_json, []),
    subtotalPaise: Number(row.subtotal_paise),
    discountPaise: Number(row.discount_paise || 0),
    gstPaise: Number(row.gst_paise || 0),
    totalPaise: Number(row.total_paise),
    paidPaise: Number(row.paid_paise || 0),
    balancePaise: Number(row.balance_paise || 0),
    fulfilmentMethod: (row.fulfilment_method as SaleOrderRecord['fulfilmentMethod']) || 'counter',
    fulfilmentAddress: row.fulfilment_address ? String(row.fulfilment_address) : null,
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapQuote(row: SqlRow): QuoteRecord {
  return {
    id: String(row.id),
    businessId: String(row.business_id),
    channel: String(row.channel) as QuoteRecord['channel'],
    customerPhone: String(row.customer_phone || ''),
    customerName: String(row.customer_name || 'Walk-in Customer'),
    items: parseJson<QuoteRecord['items']>(row.items_json, []),
    subtotalPaise: Number(row.subtotal_paise),
    totalPaise: Number(row.total_paise),
    clarificationsRequired: parseJson<QuoteRecord['clarificationsRequired']>(row.clarifications_json, []),
    status: String(row.status) as QuoteRecord['status'],
    validUntil: String(row.valid_until),
    createdAt: String(row.created_at),
  };
}

function formatInDate(): string {
  return new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatInTime(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export class SqliteDataStore implements DataStore {
  constructor(private readonly db: DatabaseSync) {}

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as SqlRow | undefined;
    return row ? mapUser(row) : null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(id) as SqlRow | undefined;
    return row ? mapUser(row) : null;
  }

  async createUser(user: Omit<UserRecord, 'createdAt' | 'updatedAt'>): Promise<UserRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO users (id, email, name, phone, password_hash, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user.id, user.email.trim().toLowerCase(), user.name, user.phone, user.passwordHash, user.isDemo ? 1 : 0, now, now);

    return {
      ...user,
      email: user.email.trim().toLowerCase(),
      createdAt: now,
      updatedAt: now,
    };
  }

  async isTokenRevoked(jti: string): Promise<boolean> {
    const row = this.db
      .prepare('SELECT token_jti FROM revoked_tokens WHERE token_jti = ?')
      .get(jti) as SqlRow | undefined;
    return Boolean(row);
  }

  async revokeToken(jti: string, expiresAt: string): Promise<void> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT OR IGNORE INTO revoked_tokens (token_jti, expires_at, revoked_at)
      VALUES (?, ?, ?)
    `).run(jti, expiresAt, now);
  }

  async listBusinessesForUser(userId: string): Promise<Array<{ business: BusinessRecord; role: MemberRole }>> {
    const rows = this.db.prepare(`
      SELECT b.*, bm.role
      FROM businesses b
      JOIN business_members bm ON bm.business_id = b.id
      WHERE bm.user_id = ? AND bm.status = 'active' AND b.active = 1
      ORDER BY b.created_at ASC
    `).all(userId) as SqlRow[];

    return rows.map((row) => ({
      business: mapBusiness(row),
      role: String(row.role) as MemberRole,
    }));
  }

  async getBusinessById(businessId: string): Promise<BusinessRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM businesses WHERE id = ? AND active = 1')
      .get(businessId) as SqlRow | undefined;
    return row ? mapBusiness(row) : null;
  }

  async getBusinessByPhoneNumberId(phoneNumberId: string): Promise<BusinessRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM businesses WHERE phone_number_id = ? AND active = 1')
      .get(phoneNumberId) as SqlRow | undefined;
    return row ? mapBusiness(row) : null;
  }

  async getMembership(businessId: string, userId: string): Promise<BusinessMembership | null> {
    const row = this.db
      .prepare('SELECT * FROM business_members WHERE business_id = ? AND user_id = ?')
      .get(businessId, userId) as SqlRow | undefined;
    if (!row) return null;
    return {
      businessId: String(row.business_id),
      userId: String(row.user_id),
      role: String(row.role) as MemberRole,
      status: String(row.status) as BusinessMembership['status'],
      createdAt: String(row.created_at),
    };
  }

  async createBusinessWithOwner(input: CreateBusinessInput): Promise<BusinessRecord> {
    const now = new Date().toISOString();
    return withTransaction(this.db, () => {
      this.db.prepare(`
        INSERT INTO businesses (
          id, business_name, owner_name, owner_uid, phone, city, address, gstin, upi_id,
          business_type, features_json, default_template_id, timezone, currency, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'Asia/Kolkata', 'INR', 1, ?, ?)
      `).run(
        input.id,
        input.businessName,
        input.ownerName,
        input.ownerUid,
        input.phone,
        input.city,
        input.address,
        input.gstin,
        input.upiId,
        input.businessType,
        JSON.stringify(input.features),
        now,
        now
      );

      this.db.prepare(`
        INSERT INTO business_members (business_id, user_id, role, status, created_at)
        VALUES (?, ?, 'owner', 'active', ?)
      `).run(input.id, input.ownerUid, now);

      const defaultTplId = seedBuiltinTemplatesForBusiness(
        this.db,
        input.id,
        input.businessType,
        now
      );

      this.db
        .prepare('UPDATE businesses SET default_template_id = ? WHERE id = ?')
        .run(defaultTplId, input.id);

      // Seed default Gym plans if gym business
      if (input.businessType === 'gym') {
        const starterPlans = [
          { id: `${input.id}__plan-monthly`, name: 'Monthly Flex', durationLabel: '1 Month', durationMonths: 1, durationUnit: 'month', durationValue: 1, pricePaise: 150000, popular: 0, features: ['Full gym floor access', 'Locker & shower facility'] },
          { id: `${input.id}__plan-quarterly`, name: 'Quarterly Transform', durationLabel: '3 Months', durationMonths: 3, durationUnit: 'month', durationValue: 3, pricePaise: 400000, popular: 1, features: ['Full gym + cardio zone', '2 group classes/week'] },
          { id: `${input.id}__plan-yearly`, name: 'Yearly Pro', durationLabel: '12 Months', durationMonths: 12, durationUnit: 'year', durationValue: 1, pricePaise: 1200000, popular: 0, features: ['Unlimited gym & group classes', 'Bi-weekly nutritionist check-in'] },
        ];
        const insPlan = this.db.prepare(`
          INSERT INTO gym_plans (id, business_id, name, duration_label, duration_months, duration_unit, duration_value, price_paise, active_members, features_json, popular, active, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1, ?)
        `);
        for (const pl of starterPlans) {
          insPlan.run(pl.id, input.id, pl.name, pl.durationLabel, pl.durationMonths, pl.durationUnit, pl.durationValue, pl.pricePaise, JSON.stringify(pl.features), pl.popular, now);
        }
      }

      // Initial AI greeting
      this.db.prepare(`
        INSERT INTO ai_messages (id, business_id, role, text, time, created_at)
        VALUES (?, ?, 'assistant', ?, ?, ?)
      `).run(
        `ai-${crypto.randomUUID()}`,
        input.id,
        `Namaste! ${input.businessName} is ready. Ask me anything about your inventory, sales, or customers.`,
        formatInTime(),
        now
      );

      const created = this.db
        .prepare('SELECT * FROM businesses WHERE id = ?')
        .get(input.id) as SqlRow;
      return mapBusiness(created);
    });
  }

  async updateBusiness(
    businessId: string,
    patch: Partial<Pick<BusinessRecord, 'businessName' | 'ownerName' | 'phone' | 'city' | 'address' | 'gstin' | 'upiId' | 'features' | 'defaultTemplateId'>>
  ): Promise<BusinessRecord | null> {
    const existing = await this.getBusinessById(businessId);
    if (!existing) return null;
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE businesses
      SET business_name = ?, owner_name = ?, phone = ?, city = ?, address = ?, gstin = ?, upi_id = ?,
          features_json = ?, default_template_id = ?, updated_at = ?
      WHERE id = ?
    `).run(
      patch.businessName ?? existing.businessName,
      patch.ownerName ?? existing.ownerName,
      patch.phone ?? existing.phone,
      patch.city ?? existing.city,
      patch.address ?? existing.address,
      patch.gstin ?? existing.gstin,
      patch.upiId ?? existing.upiId,
      JSON.stringify(patch.features ?? existing.features),
      patch.defaultTemplateId ?? existing.defaultTemplateId,
      now,
      businessId
    );

    return this.getBusinessById(businessId);
  }

  async listProducts(
    businessId: string,
    opts: { q?: string; category?: string; activeOnly?: boolean; lowStockOnly?: boolean } = {}
  ): Promise<ProductRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM products WHERE business_id = ? ORDER BY updated_at DESC, name ASC')
      .all(businessId) as SqlRow[];

    const variantRows = this.db
      .prepare('SELECT * FROM clothing_variants WHERE business_id = ? AND active = 1')
      .all(businessId) as SqlRow[];

    const variantsByProduct = new Map<string, ClothingVariantRecord[]>();
    for (const vr of variantRows) {
      const v = mapVariant(vr);
      const list = variantsByProduct.get(v.productId) || [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }

    let list = rows.map((r) => mapProduct(r, variantsByProduct.get(String(r.id)) || []));

    if (opts.activeOnly) {
      list = list.filter((p) => p.active);
    }
    if (opts.category && opts.category !== 'All') {
      list = list.filter((p) => p.category === opts.category);
    }
    if (opts.lowStockOnly) {
      list = list.filter((p) => p.stock <= p.reorderLevel);
    }
    if (opts.q && opts.q.trim()) {
      const q = opts.q.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          (p.searchAliases && p.searchAliases.some((a) => a.toLowerCase().includes(q)))
      );
    }
    return list;
  }

  async getProduct(businessId: string, productId: string): Promise<ProductRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM products WHERE business_id = ? AND id = ?')
      .get(businessId, productId) as SqlRow | undefined;
    if (!row) return null;
    const variantRows = this.db
      .prepare('SELECT * FROM clothing_variants WHERE business_id = ? AND product_id = ? AND active = 1')
      .all(businessId, productId) as SqlRow[];
    return mapProduct(row, variantRows.map(mapVariant));
  }

  async upsertProduct(
    businessId: string,
    product: Omit<ProductRecord, 'businessId' | 'createdAt' | 'updatedAt'>
  ): Promise<ProductRecord> {
    const now = new Date().toISOString();
    return withTransaction(this.db, () => {
      const existing = this.db
        .prepare('SELECT id, created_at FROM products WHERE business_id = ? AND id = ?')
        .get(businessId, product.id) as { id: string; created_at: string } | undefined;

      const variants = product.variants || [];
      const effectiveStock =
        variants.length > 0
          ? variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
          : Math.max(0, product.stock);

      if (existing) {
        this.db.prepare(`
          UPDATE products
          SET name = ?, category = ?, brand = ?, sku = ?, unit = ?, price_paise = ?,
              stock = ?, reorder_level = ?, emoji = ?, search_aliases_json = ?, active = ?, updated_at = ?
          WHERE business_id = ? AND id = ?
        `).run(
          product.name,
          product.category,
          product.brand || '',
          product.sku || '',
          product.unit,
          product.pricePaise,
          effectiveStock,
          product.reorderLevel,
          product.emoji || '📦',
          JSON.stringify(product.searchAliases || []),
          product.active ? 1 : 0,
          now,
          businessId,
          product.id
        );
      } else {
        this.db.prepare(`
          INSERT INTO products (
            id, business_id, name, category, brand, sku, unit, price_paise,
            stock, reorder_level, emoji, search_aliases_json, active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          product.id,
          businessId,
          product.name,
          product.category,
          product.brand || '',
          product.sku || '',
          product.unit,
          product.pricePaise,
          effectiveStock,
          product.reorderLevel,
          product.emoji || '📦',
          JSON.stringify(product.searchAliases || []),
          product.active ? 1 : 0,
          now,
          now
        );
      }

      if (product.variants) {
        this.db
          .prepare('DELETE FROM clothing_variants WHERE business_id = ? AND product_id = ?')
          .run(businessId, product.id);
        const insVar = this.db.prepare(`
          INSERT INTO clothing_variants (
            id, product_id, business_id, size, colour, colour_hex, sku, price_paise, stock, active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const v of product.variants) {
          insVar.run(
            v.id,
            product.id,
            businessId,
            v.size,
            v.colour,
            v.colourHex || '#0f172a',
            v.sku || '',
            v.pricePaise ?? null,
            Math.max(0, v.stock),
            v.active === false ? 0 : 1
          );
        }
      }

      const row = this.db
        .prepare('SELECT * FROM products WHERE business_id = ? AND id = ?')
        .get(businessId, product.id) as SqlRow;
      const varRows = this.db
        .prepare('SELECT * FROM clothing_variants WHERE business_id = ? AND product_id = ? AND active = 1')
        .all(businessId, product.id) as SqlRow[];
      return mapProduct(row, varRows.map(mapVariant));
    });
  }

  async deleteProduct(businessId: string, productId: string): Promise<boolean> {
    const info = this.db
      .prepare('DELETE FROM products WHERE business_id = ? AND id = ?')
      .run(businessId, productId);
    return info.changes > 0;
  }

  async createQuote(quote: Omit<QuoteRecord, 'createdAt'>): Promise<QuoteRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO quotes (
        id, business_id, channel, customer_phone, customer_name, items_json,
        subtotal_paise, total_paise, clarifications_json, status, valid_until, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      quote.id,
      quote.businessId,
      quote.channel,
      quote.customerPhone,
      quote.customerName || 'Walk-in Customer',
      JSON.stringify(quote.items),
      quote.subtotalPaise,
      quote.totalPaise,
      JSON.stringify(quote.clarificationsRequired),
      quote.status,
      quote.validUntil,
      now
    );

    return { ...quote, createdAt: now };
  }

  async getQuote(businessId: string, quoteId: string): Promise<QuoteRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM quotes WHERE business_id = ? AND id = ?')
      .get(businessId, quoteId) as SqlRow | undefined;
    return row ? mapQuote(row) : null;
  }

  async listOrders(
    businessId: string,
    opts: { status?: string; limit?: number } = {}
  ): Promise<SaleOrderRecord[]> {
    const limit = Math.min(200, Math.max(1, opts.limit || 50));
    const rows = opts.status
      ? (this.db
          .prepare('SELECT * FROM orders WHERE business_id = ? AND status = ? ORDER BY created_at DESC LIMIT ?')
          .all(businessId, opts.status, limit) as SqlRow[])
      : (this.db
          .prepare('SELECT * FROM orders WHERE business_id = ? ORDER BY created_at DESC LIMIT ?')
          .all(businessId, limit) as SqlRow[]);
    return rows.map(mapOrder);
  }

  async getOrder(businessId: string, orderId: string): Promise<SaleOrderRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM orders WHERE business_id = ? AND id = ?')
      .get(businessId, orderId) as SqlRow | undefined;
    return row ? mapOrder(row) : null;
  }

  async getOrderByIdempotencyKey(businessId: string, idempotencyKey: string): Promise<SaleOrderRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM orders WHERE business_id = ? AND idempotency_key = ?')
      .get(businessId, idempotencyKey) as SqlRow | undefined;
    return row ? mapOrder(row) : null;
  }

  async commitPosSale(params: {
    businessId: string;
    orderId: string;
    billNo: string;
    customerName: string;
    customerPhone: string;
    paymentMethod: 'Cash' | 'UPI' | 'Credit-Udhaar' | 'Card';
    discountPaise: number;
    items: Array<{ productId: string; variantId?: string | null; qty: number }>;
    idempotencyKey?: string | null;
  }): Promise<SaleOrderRecord> {
    if (params.idempotencyKey) {
      const existing = await this.getOrderByIdempotencyKey(params.businessId, params.idempotencyKey);
      if (existing) return existing;
    }

    const now = new Date().toISOString();
    return withTransaction(this.db, () => {
      const bizRow = this.db
        .prepare('SELECT business_type FROM businesses WHERE id = ?')
        .get(params.businessId) as { business_type: BusinessType } | undefined;
      if (!bizRow) {
        throw new AppError(404, 'NOT_FOUND', 'Business not found');
      }

      const resolvedItems: SaleOrderItemRecord[] = [];
      let subtotalPaise = 0;

      for (const reqItem of params.items) {
        if (reqItem.qty <= 0 || !Number.isInteger(reqItem.qty)) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Item quantity must be a positive integer');
        }
        const prodRow = this.db
          .prepare('SELECT * FROM products WHERE business_id = ? AND id = ? AND active = 1')
          .get(params.businessId, reqItem.productId) as SqlRow | undefined;
        if (!prodRow) {
          throw new AppError(404, 'NOT_FOUND', `Product ${reqItem.productId} not found`);
        }

        let unitPricePaise = Number(prodRow.price_paise);
        let size: string | null = null;
        let colour: string | null = null;

        if (reqItem.variantId) {
          const varRow = this.db
            .prepare('SELECT * FROM clothing_variants WHERE business_id = ? AND product_id = ? AND id = ?')
            .get(params.businessId, reqItem.productId, reqItem.variantId) as SqlRow | undefined;
          if (!varRow) {
            throw new AppError(404, 'NOT_FOUND', `Variant ${reqItem.variantId} not found`);
          }
          const varStock = Number(varRow.stock);
          if (varStock < reqItem.qty) {
            throw new AppError(409, 'CONFLICT', `Insufficient stock for ${prodRow.name} (${varRow.size} ${varRow.colour})`);
          }
          if (typeof varRow.price_paise === 'number') {
            unitPricePaise = varRow.price_paise;
          }
          size = String(varRow.size);
          colour = String(varRow.colour);

          this.db
            .prepare('UPDATE clothing_variants SET stock = stock - ? WHERE id = ?')
            .run(reqItem.qty, reqItem.variantId);
        } else {
          const currentStock = Number(prodRow.stock);
          if (currentStock < reqItem.qty) {
            throw new AppError(409, 'CONFLICT', `Insufficient stock for ${prodRow.name}. Available: ${currentStock}`);
          }
        }

        this.db
          .prepare('UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ? AND business_id = ?')
          .run(reqItem.qty, now, reqItem.productId, params.businessId);

        const lineTotalPaise = unitPricePaise * reqItem.qty;
        subtotalPaise += lineTotalPaise;

        resolvedItems.push({
          productId: reqItem.productId,
          variantId: reqItem.variantId || null,
          nameSnapshot: String(prodRow.name),
          unit: String(prodRow.unit),
          qty: reqItem.qty,
          unitPricePaise,
          lineTotalPaise,
          size,
          colour,
        });
      }

      const discountPaise = Math.min(subtotalPaise, Math.max(0, Math.round(params.discountPaise || 0)));
      const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
      const gstPaise = Math.round(taxablePaise * 0.05);
      const totalPaise = taxablePaise + gstPaise;
      const isCredit = params.paymentMethod === 'Credit-Udhaar';
      const paidPaise = isCredit ? 0 : totalPaise;
      const balancePaise = isCredit ? totalPaise : 0;
      const status = isCredit ? 'Credit' : 'Paid';

      this.db.prepare(`
        INSERT INTO orders (
          id, business_id, bill_no, customer_id, customer_name, customer_phone, channel,
          payment_method, status, items_json, subtotal_paise, discount_paise, gst_paise,
          total_paise, paid_paise, balance_paise, fulfilment_method, idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?, 'pos', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'counter', ?, ?, ?)
      `).run(
        params.orderId,
        params.businessId,
        params.billNo,
        params.customerName || 'Walk-in Customer',
        params.customerPhone || '-',
        params.paymentMethod,
        status,
        JSON.stringify(resolvedItems),
        subtotalPaise,
        discountPaise,
        gstPaise,
        totalPaise,
        paidPaise,
        balancePaise,
        params.idempotencyKey || null,
        now,
        now
      );

      // If Kirana + Credit-Udhaar + named customer, update/create Udhaar ledger atomically
      if (
        bizRow.business_type === 'kirana' &&
        isCredit &&
        params.customerName &&
        params.customerName !== 'Walk-in Customer'
      ) {
        const existingUdhaar = this.db
          .prepare('SELECT * FROM udhaar_customers WHERE business_id = ? AND LOWER(name) = LOWER(?)')
          .get(params.businessId, params.customerName) as SqlRow | undefined;

        if (existingUdhaar) {
          this.db
            .prepare('UPDATE udhaar_customers SET balance_paise = balance_paise + ?, updated_at = ? WHERE id = ?')
            .run(totalPaise, now, String(existingUdhaar.id));
        } else {
          this.db.prepare(`
            INSERT INTO udhaar_customers (
              id, business_id, name, phone, area, balance_paise, last_payment_date,
              last_payment_amount_paise, due_date, overdue, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'Local Customer', ?, 'Today', 0, '18 Dec 2026', 0, ?, ?)
          `).run(
            `ud-${crypto.randomUUID().slice(0, 8)}`,
            params.businessId,
            params.customerName,
            params.customerPhone && params.customerPhone !== '-' ? params.customerPhone : '+91 98220 00000',
            totalPaise,
            now,
            now
          );
        }
      }

      const row = this.db
        .prepare('SELECT * FROM orders WHERE id = ?')
        .get(params.orderId) as SqlRow;
      return mapOrder(row);
    });
  }

  async commitQuoteOrder(params: {
    businessId: string;
    quoteId: string;
    orderId: string;
    billNo: string;
    idempotencyKey: string;
    fulfilmentMethod: 'pickup' | 'delivery';
    fulfilmentAddress?: string | null;
  }): Promise<SaleOrderRecord> {
    const existing = await this.getOrderByIdempotencyKey(params.businessId, params.idempotencyKey);
    if (existing) return existing;

    const now = new Date().toISOString();
    return withTransaction(this.db, () => {
      const qRow = this.db
        .prepare('SELECT * FROM quotes WHERE business_id = ? AND id = ?')
        .get(params.businessId, params.quoteId) as SqlRow | undefined;

      if (!qRow) {
        throw new AppError(404, 'NOT_FOUND', 'Quote not found');
      }
      const quote = mapQuote(qRow);
      if (quote.status !== 'open') {
        throw new AppError(400, 'VALIDATION_ERROR', `Quote is already ${quote.status}`);
      }
      if (new Date(quote.validUntil).getTime() < Date.now()) {
        this.db.prepare("UPDATE quotes SET status = 'expired' WHERE id = ?").run(quote.id);
        throw new AppError(400, 'VALIDATION_ERROR', 'Quote has expired');
      }

      const committedItems: SaleOrderItemRecord[] = [];
      let subtotalPaise = 0;

      for (const qi of quote.items) {
        const prodRow = this.db
          .prepare('SELECT * FROM products WHERE business_id = ? AND id = ? AND active = 1')
          .get(params.businessId, qi.productId) as SqlRow | undefined;
        if (!prodRow) {
          throw new AppError(409, 'CONFLICT', `Product ${qi.productName} is no longer available`);
        }

        let unitPricePaise = Number(prodRow.price_paise);
        if (qi.variantId) {
          const varRow = this.db
            .prepare('SELECT * FROM clothing_variants WHERE business_id = ? AND id = ?')
            .get(params.businessId, qi.variantId) as SqlRow | undefined;
          if (!varRow || Number(varRow.stock) < qi.quantity) {
            throw new AppError(409, 'CONFLICT', `Insufficient stock for ${qi.productName}`);
          }
          if (typeof varRow.price_paise === 'number') {
            unitPricePaise = varRow.price_paise;
          }
          this.db
            .prepare('UPDATE clothing_variants SET stock = stock - ? WHERE id = ?')
            .run(qi.quantity, qi.variantId);
        } else if (Number(prodRow.stock) < qi.quantity) {
          throw new AppError(409, 'CONFLICT', `Insufficient stock for ${qi.productName}`);
        }

        this.db
          .prepare('UPDATE products SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ? AND business_id = ?')
          .run(qi.quantity, now, qi.productId, params.businessId);

        const lineTotalPaise = unitPricePaise * qi.quantity;
        subtotalPaise += lineTotalPaise;
        committedItems.push({
          productId: qi.productId,
          variantId: qi.variantId,
          nameSnapshot: String(prodRow.name),
          unit: String(prodRow.unit),
          qty: qi.quantity,
          unitPricePaise,
          lineTotalPaise,
          size: qi.size,
          colour: qi.colour,
        });
      }

      this.db.prepare("UPDATE quotes SET status = 'committed' WHERE id = ?").run(quote.id);

      this.db.prepare(`
        INSERT INTO orders (
          id, business_id, bill_no, customer_id, customer_name, customer_phone, channel,
          payment_method, status, items_json, subtotal_paise, discount_paise, gst_paise,
          total_paise, paid_paise, balance_paise, fulfilment_method, fulfilment_address,
          idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'UPI', 'confirmed', ?, ?, 0, 0, ?, 0, ?, ?, ?, ?, ?, ?)
      `).run(
        params.orderId,
        params.businessId,
        params.billNo,
        quote.customerName || 'WhatsApp Customer',
        quote.customerPhone || '-',
        quote.channel,
        JSON.stringify(committedItems),
        subtotalPaise,
        subtotalPaise,
        subtotalPaise,
        params.fulfilmentMethod,
        params.fulfilmentAddress || null,
        params.idempotencyKey,
        now,
        now
      );

      const row = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(params.orderId) as SqlRow;
      return mapOrder(row);
    });
  }

  async findOrCreateCustomer(
    businessId: string,
    phoneE164: string,
    name = 'Customer',
    source = 'whatsapp'
  ): Promise<{ customerId: string; phoneE164: string; name: string; createdAt: string; isNew: boolean }> {
    const existing = this.db
      .prepare('SELECT * FROM customers WHERE business_id = ? AND phone_e164 = ?')
      .get(businessId, phoneE164) as SqlRow | undefined;

    if (existing) {
      return {
        customerId: String(existing.id),
        phoneE164: String(existing.phone_e164),
        name: String(existing.name),
        createdAt: String(existing.created_at),
        isNew: false,
      };
    }

    const now = new Date().toISOString();
    const id = `cust-${crypto.randomUUID().slice(0, 10)}`;
    this.db.prepare(`
      INSERT INTO customers (id, business_id, name, phone_e164, source, consent, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, businessId, name, phoneE164, source, now, now);

    return { customerId: id, phoneE164, name, createdAt: now, isNew: true };
  }

  async listUdhaarCustomers(businessId: string): Promise<UdhaarCustomerRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM udhaar_customers WHERE business_id = ? ORDER BY overdue DESC, updated_at DESC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      name: String(r.name),
      phone: String(r.phone),
      area: String(r.area),
      balancePaise: Number(r.balance_paise),
      lastPaymentDate: String(r.last_payment_date),
      lastPaymentAmountPaise: Number(r.last_payment_amount_paise),
      dueDate: String(r.due_date),
      overdue: Boolean(r.overdue),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createUdhaarCustomer(
    businessId: string,
    data: { id: string; name: string; phone: string; area: string; balancePaise: number; dueDate: string }
  ): Promise<UdhaarCustomerRecord> {
    const now = new Date().toISOString();
    const todayStr = formatInDate();
    this.db.prepare(`
      INSERT INTO udhaar_customers (
        id, business_id, name, phone, area, balance_paise, last_payment_date,
        last_payment_amount_paise, due_date, overdue, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?)
    `).run(data.id, businessId, data.name, data.phone, data.area, data.balancePaise, todayStr, data.dueDate, now, now);

    return {
      id: data.id,
      businessId,
      name: data.name,
      phone: data.phone,
      area: data.area,
      balancePaise: data.balancePaise,
      lastPaymentDate: todayStr,
      lastPaymentAmountPaise: 0,
      dueDate: data.dueDate,
      overdue: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  async recordUdhaarPayment(
    businessId: string,
    customerId: string,
    amountPaise: number
  ): Promise<UdhaarCustomerRecord | null> {
    const now = new Date().toISOString();
    const row = this.db
      .prepare('SELECT * FROM udhaar_customers WHERE business_id = ? AND id = ?')
      .get(businessId, customerId) as SqlRow | undefined;
    if (!row) return null;

    const currentBalance = Number(row.balance_paise);
    const nextBalance = Math.max(0, currentBalance - amountPaise);
    const nextOverdue = nextBalance > 0 ? Number(row.overdue) : 0;
    const todayStr = formatInDate();

    this.db.prepare(`
      UPDATE udhaar_customers
      SET balance_paise = ?, last_payment_amount_paise = ?, last_payment_date = ?, overdue = ?, updated_at = ?
      WHERE business_id = ? AND id = ?
    `).run(nextBalance, amountPaise, todayStr, nextOverdue, now, businessId, customerId);

    const updated = this.db
      .prepare('SELECT * FROM udhaar_customers WHERE business_id = ? AND id = ?')
      .get(businessId, customerId) as SqlRow;
    return {
      id: String(updated.id),
      businessId: String(updated.business_id),
      name: String(updated.name),
      phone: String(updated.phone),
      area: String(updated.area),
      balancePaise: Number(updated.balance_paise),
      lastPaymentDate: String(updated.last_payment_date),
      lastPaymentAmountPaise: Number(updated.last_payment_amount_paise),
      dueDate: String(updated.due_date),
      overdue: Boolean(updated.overdue),
      createdAt: String(updated.created_at),
      updatedAt: String(updated.updated_at),
    };
  }

  async listPurchases(businessId: string): Promise<PurchaseInvoiceRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM purchases WHERE business_id = ? ORDER BY created_at DESC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      invoiceNo: String(r.invoice_no),
      supplierName: String(r.supplier_name),
      date: String(r.date),
      itemsCount: Number(r.items_count),
      totalAmountPaise: Number(r.total_amount_paise),
      status: String(r.status) as PurchaseInvoiceRecord['status'],
      itemsJson: parseJson(r.items_json, []),
      createdAt: String(r.created_at),
    }));
  }

  async createPurchaseAndUpdateStock(
    businessId: string,
    data: {
      id: string;
      invoiceNo: string;
      supplierName: string;
      date: string;
      items: Array<{ id: string; name: string; qty: number; unit: string; price: number; confidence: number }>;
      totalAmountPaise: number;
    }
  ): Promise<PurchaseInvoiceRecord> {
    const now = new Date().toISOString();
    return withTransaction(this.db, () => {
      this.db.prepare(`
        INSERT INTO purchases (
          id, business_id, invoice_no, supplier_name, date, items_count, total_amount_paise, status, items_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Received', ?, ?)
      `).run(
        data.id,
        businessId,
        data.invoiceNo,
        data.supplierName,
        data.date,
        data.items.length,
        data.totalAmountPaise,
        JSON.stringify(data.items),
        now
      );

      // Increment matching products' stock
      const products = this.db
        .prepare('SELECT id, name FROM products WHERE business_id = ?')
        .all(businessId) as Array<{ id: string; name: string }>;

      const incStmt = this.db.prepare('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ? AND business_id = ?');
      for (const item of data.items) {
        const firstWord = item.name.trim().toLowerCase().split(/\s+/)[0];
        if (!firstWord) continue;
        for (const p of products) {
          if (p.name.toLowerCase().includes(firstWord)) {
            incStmt.run(Math.max(0, Math.round(item.qty)), now, p.id, businessId);
          }
        }
      }

      return {
        id: data.id,
        businessId,
        invoiceNo: data.invoiceNo,
        supplierName: data.supplierName,
        date: data.date,
        itemsCount: data.items.length,
        totalAmountPaise: data.totalAmountPaise,
        status: 'Received',
        itemsJson: data.items,
        createdAt: now,
      };
    });
  }

  async listWhatsAppOrders(businessId: string): Promise<WhatsAppOrderRecord[]> {
    const orderRows = this.db
      .prepare('SELECT * FROM whatsapp_orders WHERE business_id = ? ORDER BY created_at DESC')
      .all(businessId) as SqlRow[];
    const msgRows = this.db
      .prepare('SELECT * FROM whatsapp_messages WHERE business_id = ? ORDER BY created_at ASC')
      .all(businessId) as SqlRow[];

    const msgsByOrder = new Map<string, WhatsAppMessageRecord[]>();
    for (const mr of msgRows) {
      const m: WhatsAppMessageRecord = {
        id: String(mr.id),
        orderId: String(mr.order_id),
        sender: String(mr.sender) as 'customer' | 'shop',
        text: String(mr.text),
        time: String(mr.time),
        createdAt: String(mr.created_at),
      };
      const list = msgsByOrder.get(m.orderId) || [];
      list.push(m);
      msgsByOrder.set(m.orderId, list);
    }

    return orderRows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      customerName: String(r.customer_name),
      phone: String(r.phone),
      itemsSummary: String(r.items_summary),
      totalPaise: Number(r.total_paise),
      deliveryType: String(r.delivery_type) as WhatsAppOrderRecord['deliveryType'],
      status: String(r.status) as WhatsAppOrderRecord['status'],
      time: String(r.time),
      messages: msgsByOrder.get(String(r.id)) || [],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async updateWhatsAppOrderStatus(
    businessId: string,
    orderId: string,
    status: WhatsAppOrderRecord['status']
  ): Promise<WhatsAppOrderRecord | null> {
    const now = new Date().toISOString();
    const info = this.db
      .prepare('UPDATE whatsapp_orders SET status = ?, updated_at = ? WHERE business_id = ? AND id = ?')
      .run(status, now, businessId, orderId);
    if (info.changes === 0) return null;
    const all = await this.listWhatsAppOrders(businessId);
    return all.find((o) => o.id === orderId) || null;
  }

  async addWhatsAppMessage(
    businessId: string,
    orderId: string,
    msg: Omit<WhatsAppMessageRecord, 'orderId' | 'createdAt'>
  ): Promise<WhatsAppMessageRecord | null> {
    const order = this.db
      .prepare('SELECT id FROM whatsapp_orders WHERE business_id = ? AND id = ?')
      .get(businessId, orderId) as SqlRow | undefined;
    if (!order) return null;

    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO whatsapp_messages (id, order_id, business_id, sender, text, time, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(msg.id, orderId, businessId, msg.sender, msg.text, msg.time, now);

    return {
      id: msg.id,
      orderId,
      sender: msg.sender,
      text: msg.text,
      time: msg.time,
      createdAt: now,
    };
  }

  async listClothingCustomers(businessId: string): Promise<ClothingCustomerRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM clothing_customers WHERE business_id = ? ORDER BY created_at DESC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      name: String(r.name),
      phone: String(r.phone),
      totalSpendPaise: Number(r.total_spend_paise),
      visits: Number(r.visits),
      lastVisit: String(r.last_visit),
      preferredSize: String(r.preferred_size),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createClothingCustomer(
    businessId: string,
    data: Omit<ClothingCustomerRecord, 'businessId' | 'createdAt' | 'updatedAt'>
  ): Promise<ClothingCustomerRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO clothing_customers (
        id, business_id, name, phone, total_spend_paise, visits, last_visit, preferred_size, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(data.id, businessId, data.name, data.phone, data.totalSpendPaise, data.visits, data.lastVisit, data.preferredSize, now, now);

    return { ...data, businessId, createdAt: now, updatedAt: now };
  }

  async listBulkOrders(businessId: string): Promise<BulkOrderRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM bulk_orders WHERE business_id = ? ORDER BY created_at DESC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      orgName: String(r.org_name),
      contactPerson: String(r.contact_person),
      phone: String(r.phone),
      itemCount: Number(r.item_count),
      summary: String(r.summary),
      totalValuePaise: Number(r.total_value_paise),
      dueDate: String(r.due_date),
      stage: String(r.stage) as BulkOrderRecord['stage'],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createBulkOrder(
    businessId: string,
    data: Omit<BulkOrderRecord, 'businessId' | 'createdAt' | 'updatedAt'>
  ): Promise<BulkOrderRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO bulk_orders (
        id, business_id, org_name, contact_person, phone, item_count, summary, total_value_paise, due_date, stage, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.id,
      businessId,
      data.orgName,
      data.contactPerson,
      data.phone,
      data.itemCount,
      data.summary,
      data.totalValuePaise,
      data.dueDate,
      data.stage,
      now,
      now
    );

    return { ...data, businessId, createdAt: now, updatedAt: now };
  }

  async updateBulkOrderStage(
    businessId: string,
    orderId: string,
    stage: BulkOrderRecord['stage']
  ): Promise<BulkOrderRecord | null> {
    const now = new Date().toISOString();
    const info = this.db
      .prepare('UPDATE bulk_orders SET stage = ?, updated_at = ? WHERE business_id = ? AND id = ?')
      .run(stage, now, businessId, orderId);
    if (info.changes === 0) return null;
    const list = await this.listBulkOrders(businessId);
    return list.find((b) => b.id === orderId) || null;
  }

  async listGymPlans(businessId: string, activeOnly = false): Promise<GymPlanRecord[]> {
    const rows = activeOnly
      ? (this.db
          .prepare('SELECT * FROM gym_plans WHERE business_id = ? AND active = 1 ORDER BY duration_months ASC')
          .all(businessId) as SqlRow[])
      : (this.db
          .prepare('SELECT * FROM gym_plans WHERE business_id = ? ORDER BY duration_months ASC')
          .all(businessId) as SqlRow[]);
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      name: String(r.name),
      durationLabel: String(r.duration_label),
      durationMonths: Number(r.duration_months),
      durationUnit: String(r.duration_unit || 'month') as GymPlanRecord['durationUnit'],
      durationValue: Number(r.duration_value || 1),
      pricePaise: Number(r.price_paise),
      activeMembers: Number(r.active_members),
      features: parseJson<string[]>(r.features_json, []),
      popular: Boolean(r.popular),
      active: Boolean(r.active),
      updatedAt: String(r.updated_at),
    }));
  }

  async updateGymPlanPrice(
    businessId: string,
    planId: string,
    pricePaise: number
  ): Promise<GymPlanRecord | null> {
    const now = new Date().toISOString();
    const info = this.db
      .prepare('UPDATE gym_plans SET price_paise = ?, updated_at = ? WHERE business_id = ? AND id = ?')
      .run(pricePaise, now, businessId, planId);
    if (info.changes === 0) return null;
    const plans = await this.listGymPlans(businessId);
    return plans.find((p) => p.id === planId) || null;
  }

  async listGymMembers(businessId: string): Promise<GymMemberRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM gym_members WHERE business_id = ? ORDER BY created_at DESC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      name: String(r.name),
      phone: String(r.phone),
      planId: String(r.plan_id),
      planName: String(r.plan_name),
      startDate: String(r.start_date),
      expiryDate: String(r.expiry_date),
      daysRemaining: Number(r.days_remaining),
      status: String(r.status) as GymMemberRecord['status'],
      checkedInToday: Boolean(r.checked_in_today),
      checkInTime: r.check_in_time ? String(r.check_in_time) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createGymMember(
    businessId: string,
    data: Omit<GymMemberRecord, 'businessId' | 'createdAt' | 'updatedAt'>
  ): Promise<GymMemberRecord> {
    const now = new Date().toISOString();
    return withTransaction(this.db, () => {
      this.db.prepare(`
        INSERT INTO gym_members (
          id, business_id, name, phone, plan_id, plan_name, start_date, expiry_date,
          days_remaining, status, checked_in_today, check_in_time, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        data.id,
        businessId,
        data.name,
        data.phone,
        data.planId,
        data.planName,
        data.startDate,
        data.expiryDate,
        data.daysRemaining,
        data.status,
        data.checkedInToday ? 1 : 0,
        data.checkInTime || null,
        now,
        now
      );

      this.db
        .prepare('UPDATE gym_plans SET active_members = active_members + 1, updated_at = ? WHERE business_id = ? AND id = ?')
        .run(now, businessId, data.planId);

      return { ...data, businessId, createdAt: now, updatedAt: now };
    });
  }

  async checkInGymMember(
    businessId: string,
    memberId: string,
    timeStr: string,
    source: 'staff' | 'member_qr' | 'admin' = 'staff'
  ): Promise<GymMemberRecord | null> {
    const now = new Date().toISOString();
    const todayIso = now.slice(0, 10);
    return withTransaction(this.db, () => {
      const existing = this.db
        .prepare('SELECT * FROM gym_members WHERE business_id = ? AND id = ?')
        .get(businessId, memberId) as SqlRow | undefined;
      if (!existing) return null;
      if (String(existing.status) === 'Expired') {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Cannot check in a member with an Expired membership. Please renew first.'
        );
      }

      this.db.prepare(`
        UPDATE gym_members SET checked_in_today = 1, check_in_time = ?, updated_at = ?
        WHERE business_id = ? AND id = ?
      `).run(timeStr, now, businessId, memberId);

      this.db.prepare(`
        INSERT INTO gym_attendance (id, business_id, member_id, check_in_date, check_in_time, source, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(`att-${crypto.randomUUID().slice(0, 10)}`, businessId, memberId, todayIso, timeStr, source, now);

      const updated = this.db
        .prepare('SELECT * FROM gym_members WHERE business_id = ? AND id = ?')
        .get(businessId, memberId) as SqlRow;
      return {
        id: String(updated.id),
        businessId: String(updated.business_id),
        name: String(updated.name),
        phone: String(updated.phone),
        planId: String(updated.plan_id),
        planName: String(updated.plan_name),
        startDate: String(updated.start_date),
        expiryDate: String(updated.expiry_date),
        daysRemaining: Number(updated.days_remaining),
        status: String(updated.status) as GymMemberRecord['status'],
        checkedInToday: Boolean(updated.checked_in_today),
        checkInTime: updated.check_in_time ? String(updated.check_in_time) : null,
        createdAt: String(updated.created_at),
        updatedAt: String(updated.updated_at),
      };
    });
  }

  async getGymAttendanceHeatmap(
    businessId: string
  ): Promise<Array<{ slot: string; Mon: number; Tue: number; Wed: number; Thu: number; Fri: number; Sat: number; Sun: number }>> {
    const slots = ['6–8 AM', '8–10 AM', '4–6 PM', '6–8 PM'] as const;
    type DayKey = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
    const dayOrder: DayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const table = slots.map((slot) => ({
      slot,
      Mon: 0,
      Tue: 0,
      Wed: 0,
      Thu: 0,
      Fri: 0,
      Sat: 0,
      Sun: 0,
    }));

    const cutoff = new Date(Date.now() - 28 * 86_400_000).toISOString().slice(0, 10);
    const rows = this.db
      .prepare(
        'SELECT check_in_date, check_in_time FROM gym_attendance WHERE business_id = ? AND check_in_date >= ?'
      )
      .all(businessId, cutoff) as SqlRow[];

    for (const row of rows) {
      const dateStr = String(row.check_in_date || '');
      const d = new Date(`${dateStr}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) continue;
      const dayKey = dayOrder[d.getUTCDay()];

      const timeStr = String(row.check_in_time || '').trim();
      const match = timeStr.match(/^(\d{1,2}):(\d{2})(?:\s*(am|pm))?/i);
      let hour = 7;
      if (match) {
        hour = Number(match[1]);
        const mer = (match[3] || '').toLowerCase();
        if (mer === 'pm' && hour < 12) hour += 12;
        if (mer === 'am' && hour === 12) hour = 0;
      }

      const slotIdx = hour < 8 ? 0 : hour < 12 ? 1 : hour < 18 ? 2 : 3;
      table[slotIdx][dayKey] += 1;
    }

    return table;
  }

  async listGymPayments(businessId: string): Promise<GymPaymentRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM gym_payments WHERE business_id = ? ORDER BY created_at DESC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      receiptNo: String(r.receipt_no),
      memberId: String(r.member_id),
      memberName: String(r.member_name),
      memberPhone: String(r.member_phone),
      planName: String(r.plan_name),
      validity: String(r.validity),
      amountPaise: Number(r.amount_paise),
      method: String(r.method) as GymPaymentRecord['method'],
      date: String(r.date),
      status: String(r.status) as GymPaymentRecord['status'],
      createdAt: String(r.created_at),
    }));
  }

  async createGymPayment(
    businessId: string,
    data: Omit<GymPaymentRecord, 'businessId' | 'createdAt'>
  ): Promise<GymPaymentRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO gym_payments (
        id, business_id, receipt_no, member_id, member_name, member_phone,
        plan_name, validity, amount_paise, method, date, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.id,
      businessId,
      data.receiptNo,
      data.memberId,
      data.memberName,
      data.memberPhone,
      data.planName,
      data.validity,
      data.amountPaise,
      data.method,
      data.date,
      data.status,
      now
    );
    return { ...data, businessId, createdAt: now };
  }

  async renewGymMember(
    businessId: string,
    memberId: string,
    paymentId: string,
    receiptNo: string
  ): Promise<{ member: GymMemberRecord; payment: GymPaymentRecord } | null> {
    const now = new Date().toISOString();
    const todayStr = formatInDate();

    return withTransaction(this.db, () => {
      const mRow = this.db
        .prepare('SELECT * FROM gym_members WHERE business_id = ? AND id = ?')
        .get(businessId, memberId) as SqlRow | undefined;
      if (!mRow) return null;

      let planRow = this.db
        .prepare('SELECT * FROM gym_plans WHERE business_id = ? AND id = ?')
        .get(businessId, String(mRow.plan_id)) as SqlRow | undefined;
      if (!planRow) {
        planRow = this.db
          .prepare('SELECT * FROM gym_plans WHERE business_id = ? ORDER BY duration_months ASC LIMIT 1')
          .get(businessId) as SqlRow | undefined;
      }

      const durationMonths = planRow ? Number(planRow.duration_months) : 1;
      const daysRemaining = durationMonths * 30;
      const expiryDateObj = new Date(Date.now() + daysRemaining * 86400 * 1000);
      const expiryDate = expiryDateObj.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
      const amountPaise = planRow ? Number(planRow.price_paise) : 150000;

      this.db.prepare(`
        UPDATE gym_members
        SET status = 'Active', days_remaining = ?, start_date = ?, expiry_date = ?, updated_at = ?
        WHERE business_id = ? AND id = ?
      `).run(daysRemaining, todayStr, expiryDate, now, businessId, memberId);

      const validity = `${todayStr} – ${expiryDate}`;
      this.db.prepare(`
        INSERT INTO gym_payments (
          id, business_id, receipt_no, member_id, member_name, member_phone,
          plan_name, validity, amount_paise, method, date, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UPI', ?, 'Paid', ?)
      `).run(
        paymentId,
        businessId,
        receiptNo,
        memberId,
        String(mRow.name),
        String(mRow.phone),
        String(mRow.plan_name),
        validity,
        amountPaise,
        todayStr,
        now
      );

      const updatedMemberRow = this.db
        .prepare('SELECT * FROM gym_members WHERE business_id = ? AND id = ?')
        .get(businessId, memberId) as SqlRow;
      const paymentRow = this.db
        .prepare('SELECT * FROM gym_payments WHERE id = ?')
        .get(paymentId) as SqlRow;

      return {
        member: {
          id: String(updatedMemberRow.id),
          businessId: String(updatedMemberRow.business_id),
          name: String(updatedMemberRow.name),
          phone: String(updatedMemberRow.phone),
          planId: String(updatedMemberRow.plan_id),
          planName: String(updatedMemberRow.plan_name),
          startDate: String(updatedMemberRow.start_date),
          expiryDate: String(updatedMemberRow.expiry_date),
          daysRemaining: Number(updatedMemberRow.days_remaining),
          status: String(updatedMemberRow.status) as GymMemberRecord['status'],
          checkedInToday: Boolean(updatedMemberRow.checked_in_today),
          checkInTime: updatedMemberRow.check_in_time ? String(updatedMemberRow.check_in_time) : null,
          createdAt: String(updatedMemberRow.created_at),
          updatedAt: String(updatedMemberRow.updated_at),
        },
        payment: {
          id: String(paymentRow.id),
          businessId: String(paymentRow.business_id),
          receiptNo: String(paymentRow.receipt_no),
          memberId: String(paymentRow.member_id),
          memberName: String(paymentRow.member_name),
          memberPhone: String(paymentRow.member_phone),
          planName: String(paymentRow.plan_name),
          validity: String(paymentRow.validity),
          amountPaise: Number(paymentRow.amount_paise),
          method: String(paymentRow.method) as GymPaymentRecord['method'],
          date: String(paymentRow.date),
          status: String(paymentRow.status) as GymPaymentRecord['status'],
          createdAt: String(paymentRow.created_at),
        },
      };
    });
  }

  async createGymLead(
    businessId: string,
    data: Omit<GymLeadRecord, 'businessId' | 'createdAt'>
  ): Promise<GymLeadRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO gym_leads (id, business_id, channel, customer_phone, customer_name, plan_id, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(data.id, businessId, data.channel, data.customerPhone, data.customerName, data.planId, data.status, now);
    return { ...data, businessId, createdAt: now };
  }

  async listReceiptTemplates(
    businessId: string,
    businessType?: BusinessType
  ): Promise<ReceiptTemplateRecord[]> {
    const rows = businessType
      ? (this.db
          .prepare('SELECT * FROM receipt_templates WHERE business_id = ? AND business_type = ? ORDER BY created_at DESC')
          .all(businessId, businessType) as SqlRow[])
      : (this.db
          .prepare('SELECT * FROM receipt_templates WHERE business_id = ? ORDER BY created_at DESC')
          .all(businessId) as SqlRow[]);
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      businessType: String(r.business_type) as BusinessType,
      name: String(r.name),
      source: String(r.source) as 'built-in' | 'scanned',
      paperSize: String(r.paper_size) as ReceiptTemplateRecord['paperSize'],
      configJson: parseJson<Record<string, unknown>>(r.config_json, {}),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createReceiptTemplate(
    businessId: string,
    data: Omit<ReceiptTemplateRecord, 'businessId' | 'createdAt' | 'updatedAt'>,
    makeDefault = false
  ): Promise<ReceiptTemplateRecord> {
    const now = new Date().toISOString();
    return withTransaction(this.db, () => {
      this.db.prepare(`
        INSERT INTO receipt_templates (
          id, business_id, business_type, name, source, paper_size, config_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        data.id,
        businessId,
        data.businessType,
        data.name,
        data.source,
        data.paperSize,
        JSON.stringify(data.configJson),
        now,
        now
      );

      if (makeDefault) {
        this.db
          .prepare('UPDATE businesses SET default_template_id = ?, updated_at = ? WHERE id = ?')
          .run(data.id, now, businessId);
      }

      return { ...data, businessId, createdAt: now, updatedAt: now };
    });
  }

  async updateReceiptTemplate(
    businessId: string,
    templateId: string,
    patch: Partial<Pick<ReceiptTemplateRecord, 'name' | 'paperSize' | 'configJson'>>
  ): Promise<ReceiptTemplateRecord | null> {
    const existingRow = this.db
      .prepare('SELECT * FROM receipt_templates WHERE business_id = ? AND id = ?')
      .get(businessId, templateId) as SqlRow | undefined;
    if (!existingRow) return null;

    const now = new Date().toISOString();
    const existingConfig = parseJson<Record<string, unknown>>(existingRow.config_json, {});
    this.db.prepare(`
      UPDATE receipt_templates
      SET name = ?, paper_size = ?, config_json = ?, updated_at = ?
      WHERE business_id = ? AND id = ?
    `).run(
      patch.name ?? String(existingRow.name),
      patch.paperSize ?? String(existingRow.paper_size),
      JSON.stringify(patch.configJson ?? existingConfig),
      now,
      businessId,
      templateId
    );

    const list = await this.listReceiptTemplates(businessId);
    return list.find((t) => t.id === templateId) || null;
  }

  async duplicateReceiptTemplate(
    businessId: string,
    templateId: string,
    newId: string
  ): Promise<ReceiptTemplateRecord | null> {
    const existingRow = this.db
      .prepare('SELECT * FROM receipt_templates WHERE business_id = ? AND id = ?')
      .get(businessId, templateId) as SqlRow | undefined;
    if (!existingRow) return null;

    const now = new Date().toISOString();
    const newName = `${String(existingRow.name)} (Copy)`;
    this.db.prepare(`
      INSERT INTO receipt_templates (
        id, business_id, business_type, name, source, paper_size, config_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'built-in', ?, ?, ?, ?)
    `).run(
      newId,
      businessId,
      String(existingRow.business_type),
      newName,
      String(existingRow.paper_size),
      String(existingRow.config_json),
      now,
      now
    );

    const list = await this.listReceiptTemplates(businessId);
    return list.find((t) => t.id === newId) || null;
  }

  async deleteReceiptTemplate(
    businessId: string,
    templateId: string
  ): Promise<{ deleted: boolean; nextDefaultId: string | null }> {
    return withTransaction(this.db, () => {
      const info = this.db
        .prepare('DELETE FROM receipt_templates WHERE business_id = ? AND id = ?')
        .run(businessId, templateId);
      if (info.changes === 0) return { deleted: false, nextDefaultId: null };

      const bizRow = this.db
        .prepare('SELECT default_template_id FROM businesses WHERE id = ?')
        .get(businessId) as { default_template_id: string } | undefined;

      let nextDefaultId: string | null = null;
      if (bizRow && bizRow.default_template_id === templateId) {
        const fallback = this.db
          .prepare('SELECT id FROM receipt_templates WHERE business_id = ? LIMIT 1')
          .get(businessId) as { id: string } | undefined;
        nextDefaultId = fallback ? fallback.id : '';
        this.db
          .prepare('UPDATE businesses SET default_template_id = ? WHERE id = ?')
          .run(nextDefaultId, businessId);
      }
      return { deleted: true, nextDefaultId };
    });
  }

  async listAiMessages(businessId: string): Promise<AIChatMessageRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM ai_messages WHERE business_id = ? ORDER BY created_at ASC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      role: String(r.role) as 'user' | 'assistant',
      text: String(r.text),
      time: String(r.time),
      createdAt: String(r.created_at),
    }));
  }

  async addAiMessage(
    businessId: string,
    msg: Omit<AIChatMessageRecord, 'businessId' | 'createdAt'>
  ): Promise<AIChatMessageRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO ai_messages (id, business_id, role, text, time, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(msg.id, businessId, msg.role, msg.text, msg.time, now);
    return { ...msg, businessId, createdAt: now };
  }

  async listNotifications(businessId: string): Promise<NotificationRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM notifications WHERE business_id = ? ORDER BY created_at DESC')
      .all(businessId) as SqlRow[];
    return rows.map((r) => ({
      id: String(r.id),
      businessId: String(r.business_id),
      businessType: String(r.business_type) as BusinessType,
      title: String(r.title),
      detail: String(r.detail),
      time: String(r.time),
      read: Boolean(r.read),
      createdAt: String(r.created_at),
    }));
  }

  async markAllNotificationsRead(businessId: string): Promise<void> {
    this.db
      .prepare('UPDATE notifications SET read = 1 WHERE business_id = ?')
      .run(businessId);
  }

  async getConversationState(
    businessId: string,
    customerPhone: string
  ): Promise<ConversationStateRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM conversations WHERE business_id = ? AND customer_phone = ?')
      .get(businessId, customerPhone) as SqlRow | undefined;
    if (!row) return null;
    return {
      businessId: String(row.business_id),
      customerPhone: String(row.customer_phone),
      conversationState: String(row.conversation_state),
      intent: row.intent ? String(row.intent) : null,
      draftQuoteId: row.draft_quote_id ? String(row.draft_quote_id) : null,
      collectedItems: parseJson<unknown[]>(row.collected_items_json, []),
      missingInformation: parseJson<string[]>(row.missing_information_json, []),
      lastProcessedMessageId: row.last_processed_message_id
        ? String(row.last_processed_message_id)
        : null,
      updatedAt: String(row.updated_at),
    };
  }

  async upsertConversationState(
    state: Omit<ConversationStateRecord, 'updatedAt'>
  ): Promise<ConversationStateRecord> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO conversations (
        business_id, customer_phone, conversation_state, intent, draft_quote_id,
        collected_items_json, missing_information_json, last_processed_message_id, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (business_id, customer_phone) DO UPDATE SET
        conversation_state = excluded.conversation_state,
        intent = excluded.intent,
        draft_quote_id = excluded.draft_quote_id,
        collected_items_json = excluded.collected_items_json,
        missing_information_json = excluded.missing_information_json,
        last_processed_message_id = excluded.last_processed_message_id,
        updated_at = excluded.updated_at
    `).run(
      state.businessId,
      state.customerPhone,
      state.conversationState,
      state.intent,
      state.draftQuoteId,
      JSON.stringify(state.collectedItems),
      JSON.stringify(state.missingInformation),
      state.lastProcessedMessageId,
      now
    );

    return { ...state, updatedAt: now };
  }

  async isWebhookProcessed(eventId: string): Promise<boolean> {
    const row = this.db
      .prepare('SELECT event_id FROM processed_webhook_events WHERE event_id = ?')
      .get(eventId) as SqlRow | undefined;
    return Boolean(row);
  }

  async markWebhookProcessed(
    eventId: string,
    provider: string,
    businessId: string | null = null
  ): Promise<void> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT OR IGNORE INTO processed_webhook_events (event_id, provider, business_id, processed_at)
      VALUES (?, ?, ?, ?)
    `).run(eventId, provider, businessId, now);
  }

  async logAuditEvent(event: Omit<AuditEventRecord, 'createdAt'>): Promise<void> {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO audit_events (id, business_id, actor_user_id, action, entity_type, entity_id, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      event.id,
      event.businessId,
      event.actorUserId,
      event.action,
      event.entityType,
      event.entityId,
      JSON.stringify(event.metadataJson || {}),
      now
    );
  }
}

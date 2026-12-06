import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { config } from '../config/env';
import { seedDemoDatabase } from './seed';
import { getDb, runMigrations, withTransaction } from './sqlite';

interface SkipDetail {
  id: string;
  reason: string;
}

export interface DatasetSummary {
  dataset: string;
  file: string;
  businessId: string;
  status: 'imported' | 'skipped_missing';
  imported: number;
  skipped: number;
  skipReasons: SkipDetail[];
}

const COLOUR_HEX_MAP: Record<string, string> = {
  blue: '#2563eb',
  white: '#f8fafc',
  black: '#0f172a',
  navy: '#1e3a8a',
  grey: '#64748b',
  maroon: '#881337',
  olive: '#65a30d',
  'light blue': '#38bdf8',
  beige: '#d6d3d1',
  'dark blue': '#1d4ed8',
  pink: '#ec4899',
  mustard: '#ca8a04',
  teal: '#0d9488',
  'floral blue': '#3b82f6',
  red: '#dc2626',
  green: '#16a34a',
  purple: '#9333ea',
  peach: '#fb923c',
  burgundy: '#7f1d1d',
};

function resolveColourHex(colour: string): string {
  return COLOUR_HEX_MAP[colour.trim().toLowerCase()] || '#0f172a';
}

function resolveEmoji(category: string, businessType: 'kirana' | 'stationery' | 'clothing'): string {
  const c = category.toLowerCase();
  if (businessType === 'kirana') {
    if (c.includes('rice') || c.includes('grain') || c.includes('dal') || c.includes('pulse')) return '🌾';
    if (c.includes('oil') || c.includes('ghee')) return '🫗';
    if (c.includes('spice') || c.includes('masala')) return '🌶️';
    if (c.includes('dairy') || c.includes('milk')) return '🥛';
    if (c.includes('beverage') || c.includes('tea') || c.includes('coffee')) return '☕';
    if (c.includes('snack') || c.includes('biscuit')) return '🍪';
    if (c.includes('clean') || c.includes('home')) return '🧴';
    return '🛒';
  }
  if (businessType === 'stationery') {
    if (c.includes('notebook') || c.includes('register') || c.includes('paper')) return '📓';
    if (c.includes('pen') || c.includes('pencil') || c.includes('writing')) return '🖊️';
    if (c.includes('art') || c.includes('craft') || c.includes('colour')) return '🎨';
    if (c.includes('file') || c.includes('folder')) return '📁';
    return '✏️';
  }
  if (c.includes('women') || c.includes('ethnic') || c.includes('kurta') || c.includes('saree')) return '👗';
  if (c.includes('kid')) return '🧒';
  return '👕';
}

function formatDurationLabel(value: number, unit: string): string {
  const normalized = unit.trim().toLowerCase();
  const cap = normalized.charAt(0).toUpperCase() + normalized.slice(1);
  return `${value} ${value === 1 ? cap : `${cap}s`}`;
}

function toDurationMonths(value: number, unit: string): number {
  const normalized = unit.trim().toLowerCase();
  if (normalized === 'year') return value * 12;
  if (normalized === 'month') return value;
  return 0;
}

const productRecordSchema = z.object({
  id: z.string().trim().min(1, 'Missing id'),
  name: z.string().trim().min(1, 'Missing name'),
  category: z.string().trim().min(1).default('General'),
  brand: z.string().trim().optional().default(''),
  sku: z.string().trim().optional().default(''),
  unit: z.string().trim().min(1).default('piece'),
  pricePaise: z.number().int().nonnegative('pricePaise must be a non-negative integer'),
  stockQuantity: z.number().int().nonnegative('stockQuantity must be a non-negative integer').optional().default(0),
  reorderLevel: z.number().int().nonnegative().optional().default(10),
  searchAliases: z.array(z.string()).optional().default([]),
  active: z.boolean().optional().default(true),
  updatedAt: z.string().trim().optional(),
});

const variantRecordSchema = z.object({
  id: z.string().trim().min(1, 'Missing id'),
  productId: z.string().trim().min(1, 'Missing productId'),
  size: z.string().trim().min(1, 'Missing size'),
  colour: z.string().trim().min(1, 'Missing colour'),
  sku: z.string().trim().optional().default(''),
  pricePaise: z.number().int().nonnegative('pricePaise must be a non-negative integer').nullable().optional(),
  stockQuantity: z.number().int().nonnegative('stockQuantity must be a non-negative integer').default(0),
  active: z.boolean().optional().default(true),
});

const gymPlanRecordSchema = z.object({
  id: z.string().trim().min(1, 'Missing id'),
  name: z.string().trim().min(1, 'Missing name'),
  durationValue: z.number().int().positive('durationValue must be a positive integer'),
  durationUnit: z.string().trim().min(1, 'Missing durationUnit'),
  pricePaise: z.number().int().nonnegative('pricePaise must be a non-negative integer'),
  benefits: z.array(z.string()).optional().default([]),
  active: z.boolean().optional().default(true),
  updatedAt: z.string().trim().optional(),
});

function resolveDataDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../Data'),
    path.resolve(process.cwd(), '../Data'),
    path.resolve(process.cwd(), 'BusinessOS/Data'),
    path.resolve(process.cwd(), 'Data'),
  ];
  const found = candidates.find((dir) => fs.existsSync(dir));
  if (!found) {
    throw new Error(`Could not locate BusinessOS/Data directory. Checked: ${candidates.join(', ')}`);
  }
  return found;
}

function readJsonList(filePath: string, listKey: 'products' | 'variants' | 'plans'): unknown[] {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  // Explicitly skip metadata, fieldDefinitions, and summary; read only the array list.
  const list = parsed[listKey];
  if (!Array.isArray(list)) {
    throw new Error(`Expected array at "${listKey}" in ${path.basename(filePath)}`);
  }
  return list;
}

export function seedDarshanDatasets(db: DatabaseSync, dataDir = resolveDataDir()): DatasetSummary[] {
  const now = new Date().toISOString();
  const summaries: DatasetSummary[] = [];

  const kiranaFile = path.join(dataDir, 'kirana-products.json');
  const stationeryFile = path.join(dataDir, 'stationery-products.json');
  const clothingProductsFile = path.join(dataDir, 'clothing-products.json');
  const clothingVariantsFile = path.join(dataDir, 'clothing-variants.json');
  const gymPlansFile = path.join(dataDir, 'gym-plans.json');

  const upsertProduct = db.prepare(`
    INSERT INTO products (
      id, business_id, name, category, brand, sku, unit, price_paise, stock,
      reorder_level, emoji, search_aliases_json, active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      brand = excluded.brand,
      sku = excluded.sku,
      unit = excluded.unit,
      price_paise = excluded.price_paise,
      stock = excluded.stock,
      reorder_level = excluded.reorder_level,
      emoji = excluded.emoji,
      search_aliases_json = excluded.search_aliases_json,
      active = excluded.active,
      updated_at = excluded.updated_at
  `);

  const upsertVariant = db.prepare(`
    INSERT INTO clothing_variants (
      id, product_id, business_id, size, colour, colour_hex, sku, price_paise, stock, active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      product_id = excluded.product_id,
      size = excluded.size,
      colour = excluded.colour,
      colour_hex = excluded.colour_hex,
      sku = excluded.sku,
      price_paise = excluded.price_paise,
      stock = excluded.stock,
      active = excluded.active
  `);

  const upsertPlan = db.prepare(`
    INSERT INTO gym_plans (
      id, business_id, name, duration_label, duration_months, duration_unit,
      duration_value, price_paise, active_members, features_json, popular, active, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      duration_label = excluded.duration_label,
      duration_months = excluded.duration_months,
      duration_unit = excluded.duration_unit,
      duration_value = excluded.duration_value,
      price_paise = excluded.price_paise,
      features_json = excluded.features_json,
      popular = excluded.popular,
      active = excluded.active,
      updated_at = excluded.updated_at
  `);

  withTransaction(db, () => {
    // Replace old demo products/variants/plans for these businesses; keep members, payments, orders, and Udhaar intact.
    db.prepare(`DELETE FROM clothing_variants WHERE business_id = 'biz-demo-clothing'`).run();
    db.prepare(
      `DELETE FROM products WHERE business_id IN ('biz-demo-kirana', 'biz-demo-stationery', 'biz-demo-clothing')`
    ).run();
    db.prepare(`DELETE FROM gym_plans WHERE business_id = 'biz-demo-gym'`).run();

    const productJobs: Array<{
      dataset: string;
      filePath: string;
      businessId: string;
      businessType: 'kirana' | 'stationery' | 'clothing';
    }> = [
      { dataset: 'kirana-products', filePath: kiranaFile, businessId: 'biz-demo-kirana', businessType: 'kirana' },
      {
        dataset: 'stationery-products',
        filePath: stationeryFile,
        businessId: 'biz-demo-stationery',
        businessType: 'stationery',
      },
      {
        dataset: 'clothing-products',
        filePath: clothingProductsFile,
        businessId: 'biz-demo-clothing',
        businessType: 'clothing',
      },
    ];

    const importedClothingProductIds = new Set<string>();

    for (const job of productJobs) {
      const summary: DatasetSummary = {
        dataset: job.dataset,
        file: path.basename(job.filePath),
        businessId: job.businessId,
        status: 'imported',
        imported: 0,
        skipped: 0,
        skipReasons: [],
      };

      if (!fs.existsSync(job.filePath)) {
        summary.status = 'skipped_missing';
        summaries.push(summary);
        continue;
      }

      const list = readJsonList(job.filePath, 'products');
      for (const raw of list) {
        const parsed = productRecordSchema.safeParse(raw);
        if (!parsed.success) {
          const rawId = typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : 'unknown';
          summary.skipped += 1;
          summary.skipReasons.push({
            id: rawId,
            reason: parsed.error.issues.map((i) => `${i.path.join('.') || 'record'}: ${i.message}`).join('; '),
          });
          continue;
        }

        const p = parsed.data;
        const stableId = `${job.businessId}__${p.id}`;
        const updatedAt = p.updatedAt || now;
        upsertProduct.run(
          stableId,
          job.businessId,
          p.name,
          p.category,
          p.brand,
          p.sku,
          p.unit,
          p.pricePaise,
          p.stockQuantity,
          p.reorderLevel,
          resolveEmoji(p.category, job.businessType),
          JSON.stringify(p.searchAliases),
          p.active ? 1 : 0,
          updatedAt,
          updatedAt
        );
        if (job.businessType === 'clothing') {
          importedClothingProductIds.add(stableId);
        }
        summary.imported += 1;
      }
      summaries.push(summary);
    }

    // Clothing variants
    const variantsSummary: DatasetSummary = {
      dataset: 'clothing-variants',
      file: path.basename(clothingVariantsFile),
      businessId: 'biz-demo-clothing',
      status: 'imported',
      imported: 0,
      skipped: 0,
      skipReasons: [],
    };
    if (!fs.existsSync(clothingVariantsFile)) {
      variantsSummary.status = 'skipped_missing';
    } else {
      const variants = readJsonList(clothingVariantsFile, 'variants');
      for (const raw of variants) {
        const parsed = variantRecordSchema.safeParse(raw);
        if (!parsed.success) {
          const rawId = typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : 'unknown';
          variantsSummary.skipped += 1;
          variantsSummary.skipReasons.push({
            id: rawId,
            reason: parsed.error.issues.map((i) => `${i.path.join('.') || 'record'}: ${i.message}`).join('; '),
          });
          continue;
        }
        const v = parsed.data;
        const mappedProductId = `biz-demo-clothing__${v.productId}`;
        if (!importedClothingProductIds.has(mappedProductId)) {
          variantsSummary.skipped += 1;
          variantsSummary.skipReasons.push({
            id: v.id,
            reason: `Referenced productId "${v.productId}" not found in clothing-products.json`,
          });
          continue;
        }
        upsertVariant.run(
          `biz-demo-clothing__${v.id}`,
          mappedProductId,
          'biz-demo-clothing',
          v.size,
          v.colour,
          resolveColourHex(v.colour),
          v.sku,
          v.pricePaise ?? null,
          v.stockQuantity,
          v.active ? 1 : 0
        );
        variantsSummary.imported += 1;
      }

      // Sync each clothing product's stock to the sum of its variant stocks
      db.prepare(`
        UPDATE products
        SET stock = COALESCE(
          (SELECT SUM(stock) FROM clothing_variants WHERE product_id = products.id),
          stock
        )
        WHERE business_id = 'biz-demo-clothing'
      `).run();
    }
    summaries.push(variantsSummary);

    // Gym plans
    const gymPlansSummary: DatasetSummary = {
      dataset: 'gym-plans',
      file: path.basename(gymPlansFile),
      businessId: 'biz-demo-gym',
      status: 'imported',
      imported: 0,
      skipped: 0,
      skipReasons: [],
    };
    if (!fs.existsSync(gymPlansFile)) {
      gymPlansSummary.status = 'skipped_missing';
    } else {
      const plans = readJsonList(gymPlansFile, 'plans');
      for (const raw of plans) {
        const parsed = gymPlanRecordSchema.safeParse(raw);
        if (!parsed.success) {
          const rawId = typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : 'unknown';
          gymPlansSummary.skipped += 1;
          gymPlansSummary.skipReasons.push({
            id: rawId,
            reason: parsed.error.issues.map((i) => `${i.path.join('.') || 'record'}: ${i.message}`).join('; '),
          });
          continue;
        }
        const plan = parsed.data;
        const durationLabel = formatDurationLabel(plan.durationValue, plan.durationUnit);
        const durationMonths = toDurationMonths(plan.durationValue, plan.durationUnit);
        const popular = plan.name.toLowerCase().includes('quarterly') ? 1 : 0;
        upsertPlan.run(
          `biz-demo-gym__${plan.id}`,
          'biz-demo-gym',
          plan.name,
          durationLabel,
          durationMonths,
          plan.durationUnit,
          plan.durationValue,
          plan.pricePaise,
          0,
          JSON.stringify(plan.benefits),
          popular,
          plan.active ? 1 : 0,
          plan.updatedAt || now
        );
        gymPlansSummary.imported += 1;
      }
    }
    summaries.push(gymPlansSummary);
  });

  // Optional datasets that do not exist yet — skip without failing
  const optionalFiles: Array<{ dataset: string; file: string; businessId: string }> = [
    { dataset: 'gym-members', file: 'gym-members.json', businessId: 'biz-demo-gym' },
    { dataset: 'gym-memberships', file: 'gym-memberships.json', businessId: 'biz-demo-gym' },
    { dataset: 'gym-attendance', file: 'gym-attendance.json', businessId: 'biz-demo-gym' },
    { dataset: 'customers', file: 'customers.json', businessId: 'biz-demo-kirana' },
  ];
  for (const opt of optionalFiles) {
    if (!fs.existsSync(path.join(dataDir, opt.file))) {
      summaries.push({
        dataset: opt.dataset,
        file: opt.file,
        businessId: opt.businessId,
        status: 'skipped_missing',
        imported: 0,
        skipped: 0,
        skipReasons: [{ id: '-', reason: 'File does not exist yet (skipped without failing)' }],
      });
    }
  }

  return summaries;
}

function main() {
  const db = getDb(config.sqlitePath);
  runMigrations(db);
  seedDemoDatabase(db);
  const summaries = seedDarshanDatasets(db);

  console.log('\n=== Darshan Demo Dataset Import Summary ===');
  for (const s of summaries) {
    console.log(
      `- ${s.file} -> ${s.businessId} | status=${s.status} | imported=${s.imported} | skipped=${s.skipped}`
    );
    for (const r of s.skipReasons) {
      console.log(`    [skip] ${r.id}: ${r.reason}`);
    }
  }
  console.log('===========================================\n');
}

if (require.main === module) {
  main();
}

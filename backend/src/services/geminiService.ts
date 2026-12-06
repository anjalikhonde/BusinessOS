import { z } from 'zod';
import { config } from '../config/env';
import type { DataStore } from '../repositories/interfaces';
import type { BusinessRecord, BusinessType } from '../types/domain';
import { getBuiltinTemplatesForType } from '../db/seedData';

function formatInrFromPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(paise / 100));
}

async function callGeminiText(prompt: string, imageDataUrl?: string): Promise<string | null> {
  if (!config.geminiApiKey || config.geminiApiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (imageDataUrl && imageDataUrl.startsWith('data:')) {
    const match = imageDataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      const mimeType = match[1];
      const data = match[2];
      if (!mimeType.includes('svg')) {
        parts.push({
          inlineData: { mimeType, data },
        });
      }
    }
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.geminiModel
    )}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.geminiApiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? text.trim() : null;
  } catch {
    return null;
  }
}

function extractJsonObject(raw: string): unknown | null {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function buildBusinessFactsSnapshot(
  store: DataStore,
  business: BusinessRecord
): Promise<Record<string, unknown>> {
  const products = await store.listProducts(business.id);
  const lowStock = products.filter((p) => p.stock <= p.reorderLevel);
  const orders = await store.listOrders(business.id, { limit: 25 });
  const waOrders = await store.listWhatsAppOrders(business.id);

  const snapshot: Record<string, unknown> = {
    businessName: business.businessName,
    businessType: business.businessType,
    totalProducts: products.length,
    lowStockCount: lowStock.length,
    lowStockItems: lowStock.slice(0, 8).map((p) => ({
      name: p.name,
      stock: p.stock,
      reorderLevel: p.reorderLevel,
      unit: p.unit,
      priceInr: Math.round(p.pricePaise / 100),
    })),
    recentOrdersCount: orders.length,
    recentOrdersTotalInr: Math.round(orders.reduce((s, o) => s + o.totalPaise, 0) / 100),
    whatsappOrdersCount: waOrders.length,
    pendingWhatsappOrders: waOrders.filter((w) => w.status === 'Pending').length,
  };

  if (business.businessType === 'kirana') {
    const udhaar = await store.listUdhaarCustomers(business.id);
    const overdue = udhaar.filter((u) => u.overdue);
    snapshot.udhaarTotalInr = Math.round(udhaar.reduce((s, u) => s + u.balancePaise, 0) / 100);
    snapshot.overdueUdhaarAccounts = overdue.map((u) => ({
      name: u.name,
      balanceInr: Math.round(u.balancePaise / 100),
      dueDate: u.dueDate,
    }));
  }

  if (business.businessType === 'clothing') {
    const lowVariants: Array<{ product: string; size: string; colour: string; stock: number }> = [];
    for (const p of products) {
      for (const v of p.variants || []) {
        if (v.stock <= 2) {
          lowVariants.push({ product: p.name, size: v.size, colour: v.colour, stock: v.stock });
        }
      }
    }
    snapshot.lowStockVariants = lowVariants.slice(0, 8);
  }

  if (business.businessType === 'stationery') {
    const bulk = await store.listBulkOrders(business.id);
    snapshot.pendingBulkOrders = bulk
      .filter((b) => b.stage !== 'Delivered')
      .map((b) => ({
        orgName: b.orgName,
        itemCount: b.itemCount,
        totalValueInr: Math.round(b.totalValuePaise / 100),
        dueDate: b.dueDate,
        stage: b.stage,
      }));
  }

  if (business.businessType === 'gym') {
    const plans = await store.listGymPlans(business.id);
    const members = await store.listGymMembers(business.id);
    const expiring = members.filter((m) => m.daysRemaining >= 0 && m.daysRemaining <= 7);
    snapshot.activePlans = plans.map((p) => ({
      name: p.name,
      priceInr: Math.round(p.pricePaise / 100),
      activeMembers: p.activeMembers,
    }));
    snapshot.totalTrackedMembers = members.length;
    snapshot.expiringSoonMembers = expiring.map((m) => ({
      name: m.name,
      planName: m.planName,
      daysRemaining: m.daysRemaining,
    }));
    snapshot.checkedInTodayCount = members.filter((m) => m.checkedInToday).length;
  }

  return snapshot;
}

export async function askAssistant(
  store: DataStore,
  business: BusinessRecord,
  question: string
): Promise<{ answer: string; source: 'gemini' | 'grounded-fallback'; facts: Record<string, unknown> }> {
  const facts = await buildBusinessFactsSnapshot(store, business);

  const prompt = [
    `You are the BusinessOS AI Assistant for "${business.businessName}" (workspace type: ${business.businessType}).`,
    'Answer ONLY using the verified live business facts JSON below. Never invent prices, stock counts, order totals, or member names.',
    'If a requested metric is missing from the facts, clearly state that it is not available yet.',
    'Keep the answer concise, actionable, and formatted in Indian Rupees (₹).',
    `Verified Business Facts:\n${JSON.stringify(facts, null, 2)}`,
    `Owner Question: ${question}`,
  ].join('\n\n');

  const geminiReply = await callGeminiText(prompt);
  if (geminiReply) {
    return { answer: geminiReply, source: 'gemini', facts };
  }

  // Grounded deterministic fallback derived strictly from live database facts
  const q = question.toLowerCase();
  let answer = '';

  if (business.businessType === 'kirana') {
    const overdue = (facts.overdueUdhaarAccounts as Array<{ name: string; balanceInr: number }>) || [];
    const lowStock = (facts.lowStockItems as Array<{ name: string; stock: number }>) || [];
    if (q.includes('udhaar')) {
      answer =
        overdue.length > 0
          ? `${overdue.length} Udhaar accounts are overdue right now: ${overdue
              .map((u) => `${u.name} (₹${u.balanceInr.toLocaleString('en-IN')})`)
              .join(', ')}. Total Udhaar outstanding: ₹${Number(facts.udhaarTotalInr || 0).toLocaleString('en-IN')}.`
          : `No Udhaar accounts are overdue right now. Total outstanding Udhaar is ₹${Number(
              facts.udhaarTotalInr || 0
            ).toLocaleString('en-IN')}.`;
    } else if (q.includes('marathi') || q.includes('reminder')) {
      const top = overdue[0];
      const amt = top ? `₹${top.balanceInr.toLocaleString('en-IN')}` : 'pending';
      answer = `Polite WhatsApp reminder for ${business.businessName}:\n"Namaskar! ${business.businessName} madhun sampark. Tumche ${amt} che Udhaar bill baki aahe. Krupaya UPI (${business.upiId}) ne payment karave. Dhanyawad!"`;
    } else if (q.includes('whatsapp') || q.includes('sales')) {
      answer = `${business.businessName} currently has ${facts.pendingWhatsappOrders} pending WhatsApp order(s) out of ${facts.whatsappOrdersCount} tracked, and ${facts.recentOrdersCount} POS orders recorded totalling ₹${Number(
        facts.recentOrdersTotalInr || 0
      ).toLocaleString('en-IN')}.`;
    } else {
      answer =
        lowStock.length > 0
          ? `Based on ${business.businessName}'s live inventory: ${lowStock.length} items are at or below reorder level (${lowStock
              .slice(0, 5)
              .map((i) => `${i.name}: ${i.stock} left`)
              .join(', ')}).`
          : `All ${facts.totalProducts} products in ${business.businessName} are currently above reorder threshold.`;
    }
  } else if (business.businessType === 'clothing') {
    const lowVars = (facts.lowStockVariants as Array<{ product: string; size: string; colour: string; stock: number }>) || [];
    if (q.includes('size') || q.includes('low')) {
      answer =
        lowVars.length > 0
          ? `Low-stock variants (<= 2 pcs) in ${business.businessName}: ${lowVars
              .slice(0, 5)
              .map((v) => `${v.product} (Size ${v.size} · ${v.colour}: ${v.stock} left)`)
              .join('; ')}.`
          : `All garment size/colour variants in ${business.businessName} have healthy stock (> 2 pcs).`;
    } else {
      answer = `${business.businessName} tracks ${facts.totalProducts} styles with ${facts.pendingWhatsappOrders} pending WhatsApp outfit enquiry/enquiries and ${facts.recentOrdersCount} recorded boutique orders.`;
    }
  } else if (business.businessType === 'stationery') {
    const bulk = (facts.pendingBulkOrders as Array<{ orgName: string; itemCount: number; totalValueInr: number; stage: string }>) || [];
    const lowStock = (facts.lowStockItems as Array<{ name: string; stock: number }>) || [];
    if (q.includes('bulk') || q.includes('order') || q.includes('48')) {
      answer =
        bulk.length > 0
          ? `${bulk.length} active institutional bulk order(s): ${bulk
              .slice(0, 4)
              .map((b) => `${b.orgName} (${b.itemCount} items · ₹${b.totalValueInr.toLocaleString('en-IN')} · ${b.stage})`)
              .join('; ')}.`
          : `There are currently no pending institutional bulk orders.`;
    } else {
      answer =
        lowStock.length > 0
          ? `Low-stock stationery items (${lowStock.length}): ${lowStock
              .slice(0, 5)
              .map((i) => `${i.name} (${i.stock} left)`)
              .join(', ')}.`
          : `All ${facts.totalProducts} stationery items are sufficiently stocked.`;
    }
  } else {
    const expiring = (facts.expiringSoonMembers as Array<{ name: string; planName: string; daysRemaining: number }>) || [];
    const plans = (facts.activePlans as Array<{ name: string; priceInr: number; activeMembers: number }>) || [];
    if (q.includes('expir') || q.includes('7') || q.includes('renew')) {
      answer =
        expiring.length > 0
          ? `${expiring.length} member(s) expire within 7 days: ${expiring
              .map((m) => `${m.name} (${m.planName}, ${m.daysRemaining}d left)`)
              .join(', ')}.`
          : `No memberships are expiring in the next 7 days.`;
    } else {
      const topPlan = [...plans].sort((a, b) => b.activeMembers - a.activeMembers)[0];
      answer = `${business.businessName} has ${facts.totalTrackedMembers} tracked members (${facts.checkedInTodayCount} checked in today). ${
        topPlan
          ? `Top plan: ${topPlan.name} at ₹${topPlan.priceInr.toLocaleString('en-IN')} (${topPlan.activeMembers} active members).`
          : ''
      }`;
    }
  }

  return { answer, source: 'grounded-fallback', facts };
}

const extractedInvoiceSchema = z.object({
  supplierName: z.string().optional(),
  items: z.array(
    z.object({
      id: z.string().optional(),
      name: z.string().min(1),
      qty: z.number().positive(),
      unit: z.string().min(1),
      price: z.number().nonnegative(),
      confidence: z.number().min(0).max(100).optional(),
    })
  ),
});

export async function extractPurchaseInvoice(
  store: DataStore,
  business: BusinessRecord,
  fileName: string,
  imageDataUrl?: string
): Promise<{
  supplierName: string;
  items: Array<{ id: string; name: string; qty: number; unit: string; price: number; confidence: number }>;
  source: 'gemini' | 'catalogue-fallback';
}> {
  const products = await store.listProducts(business.id);
  const sampleNames = products.slice(0, 10).map((p) => `${p.name} (${p.unit})`).join(', ');

  if (imageDataUrl) {
    const prompt = [
      `Extract supplier invoice line items for a ${business.businessType} shop (${business.businessName}).`,
      `Known catalogue items: ${sampleNames || 'none'}.`,
      `Return ONLY valid JSON matching: { "supplierName": "string", "items": [{ "name": "string", "qty": number, "unit": "string", "price": number, "confidence": number }] }`,
    ].join('\n');

    const raw = await callGeminiText(prompt, imageDataUrl);
    if (raw) {
      const parsedJson = extractJsonObject(raw);
      const validated = extractedInvoiceSchema.safeParse(parsedJson);
      if (validated.success && validated.data.items.length > 0) {
        return {
          supplierName:
            validated.data.supplierName ||
            (business.businessType === 'kirana'
              ? 'Mahalaxmi Wholesale Traders, Market Yard'
              : 'Navneet Education Depot, Pune'),
          items: validated.data.items.map((it, idx) => ({
            id: it.id || `ext-${Date.now()}-${idx}`,
            name: it.name,
            qty: Math.round(it.qty),
            unit: it.unit,
            price: Math.round(it.price),
            confidence: Math.round(it.confidence ?? 92),
          })),
          source: 'gemini',
        };
      }
    }
  }

  // Grounded fallback matching real products in the business's inventory
  const lowOrFirst = products
    .filter((p) => p.stock <= p.reorderLevel)
    .concat(products.filter((p) => p.stock > p.reorderLevel))
    .slice(0, 4);

  const fallbackItems =
    lowOrFirst.length > 0
      ? lowOrFirst.map((p, idx) => ({
          id: `ext-${idx + 1}`,
          name: p.name,
          qty: Math.max(10, p.reorderLevel * 2),
          unit: p.unit,
          price: Math.max(1, Math.round((p.pricePaise / 100) * 0.85)),
          confidence: 96 - idx * 2,
        }))
      : business.businessType === 'stationery'
      ? [
          { id: 'ext-s1', name: 'Classmate Long Notebook 172p', qty: 120, unit: 'pcs', price: 52, confidence: 98 },
          { id: 'ext-s2', name: 'JK Copier A4 Paper 75 GSM', qty: 30, unit: 'ream (500)', price: 270, confidence: 96 },
        ]
      : [
          { id: 'ext-1', name: 'Aashirvaad Shudh Chakki Atta', qty: 20, unit: '5 kg bag', price: 255, confidence: 97 },
          { id: 'ext-2', name: 'Fortune Sunlite Refined Oil', qty: 24, unit: '1 L pouch', price: 132, confidence: 95 },
        ];

  return {
    supplierName:
      fileName.toLowerCase().includes('navneet') || business.businessType === 'stationery'
        ? 'Navneet Education Depot, Pune'
        : 'Mahalaxmi Wholesale Traders, Market Yard',
    items: fallbackItems,
    source: 'catalogue-fallback',
  };
}

export async function scanReceiptTemplateFromImage(
  businessType: BusinessType,
  imageDataUrl?: string
): Promise<{ template: Record<string, unknown>; source: 'gemini' | 'builtin-fallback' }> {
  const builtins = getBuiltinTemplatesForType(businessType);
  const base = builtins[0];

  if (imageDataUrl && !imageDataUrl.startsWith('data:image/svg')) {
    const prompt = [
      `You are an expert OCR and receipt-layout analyzer for Indian retail bills/cash memos (${businessType} business).`,
      `Carefully inspect this physical/printed/handwritten bill image and reproduce BOTH its exact layout structure AND its visible text/numbers as JSON so the digital bill matches the physical bill.`,
      `Return ONLY valid JSON (no markdown) with this exact structure:`,
      `{`,
      `  "name": "short descriptive template name, e.g. Anjali Fashion Memo or Cash Credit Memo",`,
      `  "paperSize": "58mm" | "80mm" | "A5" | "A4",`,
      `  "header": {`,
      `    "showLogo": boolean,`,
      `    "logoPosition": "left" | "center" | "right",`,
      `    "shopNameAlign": "left" | "center" | "right",`,
      `    "showAddress": boolean,`,
      `    "showPhone": boolean,`,
      `    "showGstin": boolean,`,
      `    "tagline": "e.g. CASH / CREDIT MEMO or subtitle on top of bill"`,
      `  },`,
      `  "meta": {`,
      `    "fields": array from ["billNo", "date", "time", "customer", "phone", "cashier"] matching fields visible on the bill,`,
      `    "layout": "row" | "stacked"`,
      `  },`,
      `  "itemsTable": {`,
      `    "columns": [`,
      `      { "key": "sno"|"name"|"qty"|"unit"|"rate"|"amount"|"size"|"colour"|"plan"|"validity", "label": "EXACT column header text from bill", "widthPercent": number, "align": "left"|"center"|"right" }`,
      `    ],`,
      `    "showBorders": boolean (true if the bill has ruled grid/box borders),`,
      `    "headerStyle": "bold" | "filled" | "underlined"`,
      `  },`,
      `  "totals": {`,
      `    "rows": array from ["subtotal", "discount", "gst", "total", "paid", "balance"] matching totals/deposit/balance shown on the bill,`,
      `    "align": "right" | "left",`,
      `    "boldTotal": boolean`,
      `  },`,
      `  "footer": {`,
      `    "thankYouText": "exact thank you / footer text on bill",`,
      `    "termsText": "any terms text if visible, else empty string",`,
      `    "showUpiQr": boolean,`,
      `    "qrPosition": "left" | "center" | "right",`,
      `    "showSignatureLine": boolean`,
      `  },`,
      `  "style": {`,
      `    "fontFamily": "mono" | "sans" | "serif",`,
      `    "baseFontSize": number (10 to 15),`,
      `    "divider": "solid" | "dashed" | "none"`,
      `  },`,
      `  "scannedSampleData": {`,
      `    "shopName": "business/shop name written on the bill",`,
      `    "address": "address if visible",`,
      `    "phone": "phone if visible",`,
      `    "gstin": "gstin if visible",`,
      `    "billNo": "bill/memo number if visible",`,
      `    "date": "date if visible",`,
      `    "customerName": "M/s or customer name if visible",`,
      `    "items": [ { "sno": 1, "name": "item description", "qty": 1, "unit": "pc", "rate": 0, "amount": 0 } ],`,
      `    "subtotal": number,`,
      `    "discount": number,`,
      `    "gst": number,`,
      `    "total": number,`,
      `    "paid": number,`,
      `    "balance": number,`,
      `    "paymentMethod": "Cash" | "UPI" | "Card" | "Credit"`,
      `  }`,
      `}`,
    ].join('\n');

    const raw = await callGeminiText(prompt, imageDataUrl);
    if (raw) {
      const parsed = extractJsonObject(raw) as Record<string, any> | null;
      if (parsed && typeof parsed.name === 'string') {
        const paperSize = ['58mm', '80mm', 'A5', 'A4'].includes(String(parsed.paperSize))
          ? String(parsed.paperSize)
          : base.paperSize;
        const baseCfg = JSON.parse(JSON.stringify(base.configJson)) as Record<string, any>;

        if (parsed.header && typeof parsed.header === 'object') {
          baseCfg.header = {
            ...baseCfg.header,
            showLogo: typeof parsed.header.showLogo === 'boolean' ? parsed.header.showLogo : baseCfg.header.showLogo,
            logoPosition: ['left', 'center', 'right'].includes(parsed.header.logoPosition) ? parsed.header.logoPosition : baseCfg.header.logoPosition,
            shopNameAlign: ['left', 'center', 'right'].includes(parsed.header.shopNameAlign) ? parsed.header.shopNameAlign : baseCfg.header.shopNameAlign,
            showAddress: typeof parsed.header.showAddress === 'boolean' ? parsed.header.showAddress : baseCfg.header.showAddress,
            showPhone: typeof parsed.header.showPhone === 'boolean' ? parsed.header.showPhone : baseCfg.header.showPhone,
            showGstin: typeof parsed.header.showGstin === 'boolean' ? parsed.header.showGstin : baseCfg.header.showGstin,
            tagline: typeof parsed.header.tagline === 'string' ? parsed.header.tagline : baseCfg.header.tagline,
          };
        } else if (typeof parsed.tagline === 'string') {
          baseCfg.header.tagline = parsed.tagline;
        }

        const validMeta = new Set(['billNo', 'date', 'time', 'customer', 'phone', 'cashier']);
        if (parsed.meta && Array.isArray(parsed.meta.fields)) {
          const fields = parsed.meta.fields.filter((f: unknown) => typeof f === 'string' && validMeta.has(f));
          if (fields.length > 0) baseCfg.meta.fields = fields;
          if (parsed.meta.layout === 'row' || parsed.meta.layout === 'stacked') {
            baseCfg.meta.layout = parsed.meta.layout;
          }
        }

        const validColKeys = new Set(['sno', 'name', 'qty', 'unit', 'rate', 'amount', 'size', 'colour', 'plan', 'validity']);
        if (parsed.itemsTable && Array.isArray(parsed.itemsTable.columns)) {
          const cols = parsed.itemsTable.columns
            .filter((c: any) => c && validColKeys.has(c.key) && typeof c.label === 'string' && c.label.trim())
            .map((c: any) => ({
              key: c.key,
              label: c.label.trim(),
              widthPercent: typeof c.widthPercent === 'number' && c.widthPercent > 0 ? Math.min(80, Math.max(8, Math.round(c.widthPercent))) : 20,
              align: ['left', 'center', 'right'].includes(c.align) ? c.align : (c.key === 'amount' || c.key === 'rate' ? 'right' : 'left'),
            }));
          if (cols.length >= 2) baseCfg.itemsTable.columns = cols;
          if (typeof parsed.itemsTable.showBorders === 'boolean') baseCfg.itemsTable.showBorders = parsed.itemsTable.showBorders;
          if (['bold', 'filled', 'underlined'].includes(parsed.itemsTable.headerStyle)) {
            baseCfg.itemsTable.headerStyle = parsed.itemsTable.headerStyle;
          }
        }

        const validTotals = new Set(['subtotal', 'discount', 'gst', 'total', 'paid', 'balance']);
        if (parsed.totals && Array.isArray(parsed.totals.rows)) {
          const rows = parsed.totals.rows.filter((r: unknown) => typeof r === 'string' && validTotals.has(r));
          if (rows.length > 0) baseCfg.totals.rows = rows;
          if (parsed.totals.align === 'left' || parsed.totals.align === 'right') baseCfg.totals.align = parsed.totals.align;
          if (typeof parsed.totals.boldTotal === 'boolean') baseCfg.totals.boldTotal = parsed.totals.boldTotal;
        }

        if (parsed.footer && typeof parsed.footer === 'object') {
          baseCfg.footer = {
            ...baseCfg.footer,
            thankYouText: typeof parsed.footer.thankYouText === 'string' ? parsed.footer.thankYouText : baseCfg.footer.thankYouText,
            termsText: typeof parsed.footer.termsText === 'string' ? parsed.footer.termsText : baseCfg.footer.termsText,
            showUpiQr: typeof parsed.footer.showUpiQr === 'boolean' ? parsed.footer.showUpiQr : baseCfg.footer.showUpiQr,
            qrPosition: ['left', 'center', 'right'].includes(parsed.footer.qrPosition) ? parsed.footer.qrPosition : baseCfg.footer.qrPosition,
            showSignatureLine: typeof parsed.footer.showSignatureLine === 'boolean' ? parsed.footer.showSignatureLine : baseCfg.footer.showSignatureLine,
          };
        }

        const styleObj = parsed.style && typeof parsed.style === 'object' ? parsed.style : parsed;
        if (['mono', 'sans', 'serif'].includes(String(styleObj.fontFamily))) {
          baseCfg.style.fontFamily = styleObj.fontFamily;
        }
        if (typeof styleObj.baseFontSize === 'number' && styleObj.baseFontSize >= 10 && styleObj.baseFontSize <= 16) {
          baseCfg.style.baseFontSize = Math.round(styleObj.baseFontSize);
        }
        if (['solid', 'dashed', 'none'].includes(String(styleObj.divider))) {
          baseCfg.style.divider = styleObj.divider;
        }

        let scannedSampleData: Record<string, unknown> | undefined;
        if (parsed.scannedSampleData && typeof parsed.scannedSampleData === 'object') {
          const sd = parsed.scannedSampleData;
          const items = Array.isArray(sd.items)
            ? sd.items
                .filter((it: any) => it && typeof it.name === 'string' && it.name.trim())
                .map((it: any, idx: number) => ({
                  sno: typeof it.sno === 'number' ? it.sno : idx + 1,
                  name: it.name.trim(),
                  qty: typeof it.qty === 'number' && it.qty >= 0 ? it.qty : 1,
                  unit: typeof it.unit === 'string' && it.unit.trim() ? it.unit.trim() : 'pc',
                  rate: typeof it.rate === 'number' && it.rate >= 0 ? it.rate : 0,
                  amount: typeof it.amount === 'number' && it.amount >= 0 ? it.amount : 0,
                }))
            : [];
          scannedSampleData = {
            ...(typeof sd.shopName === 'string' && sd.shopName.trim() ? { shopName: sd.shopName.trim() } : {}),
            ...(typeof sd.address === 'string' && sd.address.trim() ? { address: sd.address.trim() } : {}),
            ...(typeof sd.phone === 'string' && sd.phone.trim() ? { phone: sd.phone.trim() } : {}),
            ...(typeof sd.gstin === 'string' && sd.gstin.trim() ? { gstin: sd.gstin.trim() } : {}),
            ...(typeof sd.billNo === 'string' && sd.billNo.trim() ? { billNo: sd.billNo.trim() } : {}),
            ...(typeof sd.date === 'string' && sd.date.trim() ? { date: sd.date.trim() } : {}),
            ...(typeof sd.customerName === 'string' && sd.customerName.trim() ? { customerName: sd.customerName.trim() } : {}),
            ...(items.length > 0 ? { items } : {}),
            ...(typeof sd.subtotal === 'number' ? { subtotal: sd.subtotal } : {}),
            ...(typeof sd.discount === 'number' ? { discount: sd.discount } : {}),
            ...(typeof sd.gst === 'number' ? { gst: sd.gst } : {}),
            ...(typeof sd.total === 'number' ? { total: sd.total } : {}),
            ...(typeof sd.paid === 'number' ? { paid: sd.paid } : {}),
            ...(typeof sd.balance === 'number' ? { balance: sd.balance } : {}),
            ...(typeof sd.paymentMethod === 'string' && sd.paymentMethod.trim() ? { paymentMethod: sd.paymentMethod.trim() } : {}),
          };
        }

        return {
          template: {
            name: parsed.name,
            paperSize,
            source: 'scanned',
            businessType,
            ...baseCfg,
            ...(scannedSampleData ? { scannedSampleData } : {}),
          },
          source: 'gemini',
        };
      }
    }
  }

  const baseCfg = JSON.parse(JSON.stringify(base.configJson)) as Record<string, Record<string, unknown>>;
  baseCfg.header.showLogo = true;
  baseCfg.header.logoPosition = 'left';
  baseCfg.header.shopNameAlign = 'left';
  baseCfg.header.tagline = 'Scanned Custom Counter Layout';
  baseCfg.style.divider = 'solid';

  const label =
    businessType === 'kirana'
      ? 'Kirana'
      : businessType === 'clothing'
      ? 'Boutique'
      : businessType === 'stationery'
      ? 'Bookstore'
      : 'Gym';

  return {
    template: {
      name: `My Scanned ${label} Bill`,
      paperSize: base.paperSize,
      source: 'scanned',
      businessType,
      ...baseCfg,
    },
    source: 'builtin-fallback',
  };
}

export async function generateSmartRestockPlan(
  store: DataStore,
  business: BusinessRecord
): Promise<{
  supplierName: string;
  items: Array<{ id: string; name: string; qty: number; unit: string; price: number; confidence: number }>;
  estimatedTotalPaise: number;
  summary: string;
}> {
  const products = await store.listProducts(business.id);
  const lowStock = products.filter((p) => p.stock <= p.reorderLevel);
  const targets = lowStock.length > 0 ? lowStock.slice(0, 6) : products.slice(0, 4);

  const items = targets.map((p, idx) => {
    const qty = Math.max(10, (p.reorderLevel - p.stock) + p.reorderLevel);
    const wholesaleUnitRupees = Math.max(1, Math.round((p.pricePaise / 100) * 0.85));
    return {
      id: `po-${idx + 1}`,
      name: p.name,
      qty,
      unit: p.unit,
      price: wholesaleUnitRupees,
      confidence: 96,
    };
  });

  const estimatedTotalPaise = items.reduce((s, it) => s + it.qty * it.price * 100, 0);
  const summary = `Smart Restock PO prepared for ${items.length} ${
    lowStock.length > 0 ? 'low-stock' : 'top-moving'
  } items (${formatInrFromPaise(estimatedTotalPaise)}).`;

  return {
    supplierName:
      business.businessType === 'stationery'
        ? 'Navneet Education Depot, Pune'
        : 'Mahalaxmi Wholesale Traders, Market Yard',
    items,
    estimatedTotalPaise,
    summary,
  };
}

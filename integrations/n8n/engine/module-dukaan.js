/*
  BUSINESSOS — DukaanOS (kirana) order workflow (workflow 06)

  The understanding engine has already merged the customer's new message with
  the persisted cart (add/remove/change quantity). This node resolves the cart
  against the demo catalogue, then selects the next action:
  clarify product / clarify stock / summary / enquiry.
*/

const msg = $json || {};
const extractedItems = Array.isArray(msg.extractedItems) ? msg.extractedItems : [];
const conversationState = msg.conversationState;

// Resume a clarification: a bare number picks the pending ambiguous product.
let effectiveExtractedItems = extractedItems;
const pending = msg.pendingAmbiguity;
if (pending && /^\d+$/.test(String(msg.text || '').trim())) {
  const pick = (pending.matches || [])[parseInt(String(msg.text).trim(), 10) - 1];
  if (pick) {
    let replaced = false;
    effectiveExtractedItems = extractedItems.map((it) => {
      if (!replaced && String(it.productQuery).toLowerCase().includes(String(pending.query).toLowerCase())) {
        replaced = true;
        return { ...it, productQuery: pick.name, unit: it.unit || pick.unit };
      }
      return it;
    });
    if (!replaced) {
      effectiveExtractedItems = [{ productQuery: pick.name, quantity: pending.requestedQuantity || 1, unit: pick.unit }];
    }
  }
}

const kiranaProducts = [
  { id: 'KIR-001', category: 'Grains & Rice', name: 'Basmati Rice Premium', brand: 'Demo Select', pricePaise: 12500, unit: 'kg', stockQuantity: 80, searchAliases: ['rice', 'basmati', 'chawal'] },
  { id: 'KIR-002', category: 'Grains & Rice', name: 'Kolam Rice', brand: 'Demo Select', pricePaise: 6200, unit: 'kg', stockQuantity: 100, searchAliases: ['rice', 'kolam', 'chawal'] },
  { id: 'KIR-003', category: 'Grains & Rice', name: 'Indrayani Rice', brand: 'Demo Select', pricePaise: 7200, unit: 'kg', stockQuantity: 75, searchAliases: ['rice', 'indrayani', 'chawal'] },
  { id: 'KIR-004', category: 'Grains & Rice', name: 'Sona Masoori Rice', brand: 'Demo Select', pricePaise: 5800, unit: 'kg', stockQuantity: 90, searchAliases: ['rice', 'sona masoori', 'chawal'] },
  { id: 'KIR-005', category: 'Grains & Rice', name: 'Wheat Grain', brand: 'Demo Select', pricePaise: 3600, unit: 'kg', stockQuantity: 65, searchAliases: ['wheat', 'gehun', 'grain'] },
  { id: 'KIR-009', category: 'Pulses & Dals', name: 'Toor Dal', brand: 'Demo Select', pricePaise: 14500, unit: 'kg', stockQuantity: 50, searchAliases: ['toor dal', 'arhar dal', 'dal'] },
  { id: 'KIR-010', category: 'Pulses & Dals', name: 'Moong Dal', brand: 'Demo Select', pricePaise: 11800, unit: 'kg', stockQuantity: 45, searchAliases: ['moong dal', 'yellow dal', 'dal'] },
  { id: 'KIR-011', category: 'Pulses & Dals', name: 'Masoor Dal', brand: 'Demo Select', pricePaise: 9200, unit: 'kg', stockQuantity: 55, searchAliases: ['masoor dal', 'red lentil', 'dal'] },
  { id: 'KIR-012', category: 'Pulses & Dals', name: 'Chana Dal', brand: 'Demo Select', pricePaise: 8200, unit: 'kg', stockQuantity: 60, searchAliases: ['chana dal', 'bengal gram', 'dal'] },
  { id: 'KIR-017', category: 'Flour & Spices', name: 'Wheat Atta', brand: 'Demo Select', pricePaise: 4200, unit: 'kg', stockQuantity: 70, searchAliases: ['atta', 'wheat flour', 'flour'] },
  { id: 'KIR-018', category: 'Flour & Spices', name: 'Besan', brand: 'Demo Select', pricePaise: 7800, unit: 'kg', stockQuantity: 40, searchAliases: ['besan', 'gram flour', 'chana flour'] },
  { id: 'KIR-021', category: 'Flour & Spices', name: 'Turmeric Powder', brand: 'Demo Select', pricePaise: 3500, unit: 'packet', stockQuantity: 80, searchAliases: ['turmeric', 'haldi', 'spice'] },
  { id: 'KIR-022', category: 'Flour & Spices', name: 'Red Chilli Powder', brand: 'Demo Select', pricePaise: 4800, unit: 'packet', stockQuantity: 65, searchAliases: ['chilli powder', 'lal mirch', 'spice'] },
  { id: 'KIR-027', category: 'Cooking Oils', name: 'Sunflower Oil', brand: 'Demo Select', pricePaise: 14500, unit: 'litre', stockQuantity: 48, searchAliases: ['sunflower oil', 'oil', 'cooking oil'] },
  { id: 'KIR-028', category: 'Cooking Oils', name: 'Groundnut Oil', brand: 'Demo Select', pricePaise: 18500, unit: 'litre', stockQuantity: 30, searchAliases: ['groundnut oil', 'peanut oil', 'oil'] },
  { id: 'KIR-032', category: 'Dairy Products', name: 'Toned Milk', brand: 'Demo Dairy', pricePaise: 5800, unit: 'litre', stockQuantity: 35, searchAliases: ['milk', 'toned milk', 'doodh'] },
  { id: 'KIR-033', category: 'Dairy Products', name: 'Curd Cup', brand: 'Demo Dairy', pricePaise: 2500, unit: 'piece', stockQuantity: 50, searchAliases: ['curd', 'dahi', 'yogurt'] },
  { id: 'KIR-034', category: 'Dairy Products', name: 'Amul Butter', brand: 'Amul', pricePaise: 5600, unit: 'packet', stockQuantity: 60, searchAliases: ['amul butter', 'butter', 'makhan'] },
  { id: 'KIR-038', category: 'Snacks & Beverages', name: 'Potato Chips', brand: 'Demo Snacks', pricePaise: 2000, unit: 'packet', stockQuantity: 100, searchAliases: ['chips', 'potato chips', 'snacks'] },
  { id: 'KIR-039', category: 'Snacks & Beverages', name: 'Maggi Noodles', brand: 'Nestle', pricePaise: 1400, unit: 'packet', stockQuantity: 120, searchAliases: ['maggi', 'noodles', 'instant noodles'] },
  { id: 'KIR-040', category: 'Snacks & Beverages', name: 'Glucose Biscuits', brand: 'Demo Snacks', pricePaise: 1000, unit: 'packet', stockQuantity: 120, searchAliases: ['biscuits', 'glucose biscuits', 'cookies'] },
  { id: 'KIR-043', category: 'Snacks & Beverages', name: 'Tea Powder', brand: 'Demo Beverage', pricePaise: 12500, unit: 'gram', stockQuantity: 35, searchAliases: ['tea', 'chai', 'tea powder'] },
  { id: 'KIR-045', category: 'Snacks & Beverages', name: 'Packaged Drinking Water', brand: 'Demo Beverage', pricePaise: 2000, unit: 'litre', stockQuantity: 80, searchAliases: ['water', 'drinking water', 'bottled water'] },
  { id: 'KIR-053', category: 'Personal Care', name: 'Bath Soap', brand: 'Demo Care', pricePaise: 3500, unit: 'piece', stockQuantity: 90, searchAliases: ['soap', 'bath soap', 'sabun'] },
  { id: 'KIR-056', category: 'Personal Care', name: 'Toothpaste', brand: 'Demo Care', pricePaise: 6500, unit: 'piece', stockQuantity: 40, searchAliases: ['toothpaste', 'paste', 'colgate'] }
];

function searchProducts(query) {
  const q = String(query || '').toLowerCase().trim();
  if (!q) return [];
  const exact = kiranaProducts.filter(p => p.name.toLowerCase() === q);
  if (exact.length === 1) return exact;
  return kiranaProducts.filter(p => {
    const name = p.name.toLowerCase();
    const brand = (p.brand || '').toLowerCase();
    const aliases = (p.searchAliases || []).map(a => a.toLowerCase());
    return name.includes(q) || brand.includes(q) || aliases.some(a => a.includes(q) || q.includes(a));
  });
}

const resolvedItems = [];
const ambiguities = [];
const notFound = [];

for (const item of effectiveExtractedItems) {
  const query = item.productQuery || item.product || item.name;
  if (!query) continue;
  const matches = searchProducts(query);
  if (matches.length === 0) { notFound.push(query); continue; }
  if (matches.length === 1) {
    const p = matches[0];
    const qty = Number(item.quantity) || 1;
    const available = p.stockQuantity || 0;
    resolvedItems.push({
      productId: p.id,
      productName: p.name,
      brand: p.brand,
      category: p.category,
      requestedQuantity: qty,
      requestedUnit: item.unit || p.unit,
      availableQuantity: available,
      unitPricePaise: p.pricePaise,
      unit: p.unit,
      lineTotalPaise: p.pricePaise * qty,
      inStock: available >= qty,
      matchType: 'exact'
    });
  } else {
    ambiguities.push({
      query,
      requestedQuantity: Number(item.quantity) || 1,
      matches: matches.map(p => ({ productId: p.id, name: p.name, brand: p.brand, unit: p.unit, pricePaise: p.pricePaise, stock: p.stockQuantity }))
    });
  }
}

const subtotalPaise = resolvedItems.reduce((sum, i) => sum + i.lineTotalPaise, 0);
const outOfStockItems = resolvedItems.filter(i => !i.inStock);

let nextAction = 'enquiry';
let missingInfo = Array.isArray(msg.missingInformation) ? [...msg.missingInformation] : [];
if (notFound.length > 0) { nextAction = 'clarify_not_found'; missingInfo.push(...notFound.map(q => `Product not found: ${q}`)); }
else if (ambiguities.length > 0) { nextAction = 'clarify_ambiguous'; missingInfo.push(...ambiguities.map(a => `Multiple matches for "${a.query}"`)); }
else if (outOfStockItems.length > 0) { nextAction = 'clarify_stock'; missingInfo.push(...outOfStockItems.map(i => `${i.productName}: only ${i.availableQuantity} ${i.unit} available (requested ${i.requestedQuantity})`)); }
else if (msg.customerConfirmation === true && conversationState === 'AWAITING_CONFIRMATION') { nextAction = 'commit_order'; }
else if (resolvedItems.length > 0 && (msg.intent === 'create_order' || msg.intent === 'select_option' || conversationState === 'CLARIFYING_PRODUCT')) { nextAction = 'await_confirmation'; }
else { nextAction = 'enquiry'; }

const result = {
  ...msg,
  module: 'kirana',
  resolvedItems,
  ambiguities,
  notFound,
  outOfStockItems,
  subtotalPaise,
  totalPaise: subtotalPaise,
  nextAction,
  missingInformation: missingInfo,
  requiresClarification: nextAction.startsWith('clarify'),
  pendingAmbiguity: nextAction === 'clarify_ambiguous' ? ambiguities[0] : null,
  quoteId: msg.draftQuoteId || `quote-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
};
return [{ json: result }];

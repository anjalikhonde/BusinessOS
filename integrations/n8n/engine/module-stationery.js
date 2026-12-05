/*
  BUSINESSOS — StationeryOS order workflow (workflow 07)

  Same contract as DukaanOS: the understanding engine has merged the basket,
  this node resolves stationery items and chooses the next action.
*/

const msg = $json || {};
const extractedItems = Array.isArray(msg.extractedItems) ? msg.extractedItems : [];
const conversationState = msg.conversationState;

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

const stationeryProducts = [
  { id: 'STN-001', category: 'Notebooks & Registers', name: 'Single Line Notebook 100 Pages', brand: 'Demo Paper', pricePaise: 3500, unit: 'piece', stockQuantity: 120, searchAliases: ['notebook', 'single line', '100 pages'] },
  { id: 'STN-002', category: 'Notebooks & Registers', name: 'Four Line Notebook 100 Pages', brand: 'Demo Paper', pricePaise: 3800, unit: 'piece', stockQuantity: 80, searchAliases: ['notebook', 'four line', '100 pages'] },
  { id: 'STN-003', category: 'Notebooks & Registers', name: 'Square Notebook 100 Pages', brand: 'Demo Paper', pricePaise: 4000, unit: 'piece', stockQuantity: 70, searchAliases: ['notebook', 'square', 'math notebook'] },
  { id: 'STN-004', category: 'Notebooks & Registers', name: 'Long Notebook 200 Pages', brand: 'Demo Paper', pricePaise: 6500, unit: 'piece', stockQuantity: 65, searchAliases: ['notebook', 'long', '200 pages'] },
  { id: 'STN-005', category: 'Notebooks & Registers', name: 'A4 Register 300 Pages', brand: 'Demo Paper', pricePaise: 14500, unit: 'piece', stockQuantity: 35, searchAliases: ['register', 'a4', '300 pages'] },
  { id: 'STN-006', category: 'Notebooks & Registers', name: 'Classmate Notebook 200 Pages', brand: 'Classmate', pricePaise: 8500, unit: 'piece', stockQuantity: 45, searchAliases: ['classmate', 'classmate notebook', 'notebook'] },
  { id: 'STN-011', category: 'Pens & Pencils', name: 'Blue Ball Pen', brand: 'Demo Write', pricePaise: 1000, unit: 'piece', stockQuantity: 250, searchAliases: ['pen', 'blue pen', 'ball pen'] },
  { id: 'STN-012', category: 'Pens & Pencils', name: 'Black Ball Pen', brand: 'Demo Write', pricePaise: 1000, unit: 'piece', stockQuantity: 200, searchAliases: ['pen', 'black pen', 'ball pen'] },
  { id: 'STN-014', category: 'Pens & Pencils', name: 'Gel Pen Blue', brand: 'Demo Write', pricePaise: 1500, unit: 'piece', stockQuantity: 120, searchAliases: ['gel pen', 'blue gel'] },
  { id: 'STN-016', category: 'Pens & Pencils', name: 'HB Pencil', brand: 'Demo Write', pricePaise: 500, unit: 'piece', stockQuantity: 300, searchAliases: ['pencil', 'hb pencil'] },
  { id: 'STN-021', category: 'Paper Products', name: 'A4 Copier Paper 500 Sheets', brand: 'Demo Paper', pricePaise: 28500, unit: 'ream', stockQuantity: 30, searchAliases: ['paper', 'a4 paper', 'copier paper', 'ream'] },
  { id: 'STN-022', category: 'Paper Products', name: 'A3 Paper Pack', brand: 'Demo Paper', pricePaise: 16000, unit: 'packet', stockQuantity: 20, searchAliases: ['a3 paper', 'paper'] },
  { id: 'STN-024', category: 'Paper Products', name: 'Sticky Notes', brand: 'Demo Office', pricePaise: 4500, unit: 'packet', stockQuantity: 55, searchAliases: ['sticky notes', 'post it', 'notes'] },
  { id: 'STN-029', category: 'Office Supplies', name: 'Stapler Small', brand: 'Demo Office', pricePaise: 7500, unit: 'piece', stockQuantity: 25, searchAliases: ['stapler'] },
  { id: 'STN-033', category: 'Office Supplies', name: 'Transparent Tape', brand: 'Demo Office', pricePaise: 2000, unit: 'piece', stockQuantity: 70, searchAliases: ['tape', 'transparent tape', 'cello tape'] },
  { id: 'STN-037', category: 'Geometry Supplies', name: 'Geometry Box Basic', brand: 'Demo School', pricePaise: 9500, unit: 'box', stockQuantity: 40, searchAliases: ['geometry box', 'compass', 'geometry'] }
];

function searchProducts(query) {
  const q = String(query || '').toLowerCase().trim();
  if (!q) return [];
  const exact = stationeryProducts.filter(p => p.name.toLowerCase() === q);
  if (exact.length === 1) return exact;
  return stationeryProducts.filter(p => {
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
  module: 'stationery',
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

/*
  BUSINESSOS — ClothingOS order workflow (workflow 08)

  Handles size/colour variants and custom tailoring measurements. Ready-made
  clothing never asks for body measurements. Custom items ask for one missing
  measurement at a time, preserving units and allowing corrections.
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

const clothingProducts = [
  { id: 'CLO-001', category: "Men's Clothing", name: "Men's Cotton Casual Shirt", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Blue', 'White', 'Black'], unit: 'piece', basePricePaise: 69900, searchAliases: ['shirt', 'casual shirt', 'cotton shirt'] },
  { id: 'CLO-002', category: "Men's Clothing", name: "Men's Polo T-Shirt", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Navy', 'Grey', 'Maroon'], unit: 'piece', basePricePaise: 49900, searchAliases: ['polo', 't-shirt', 'polo tshirt'] },
  { id: 'CLO-003', category: "Men's Clothing", name: "Men's Crew Neck T-Shirt", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Black', 'White', 'Olive'], unit: 'piece', basePricePaise: 29900, searchAliases: ['t-shirt', 'crew neck', 'tshirt'] },
  { id: 'CLO-004', category: "Men's Clothing", name: "Men's Formal Shirt", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['White', 'Light Blue', 'Grey'], unit: 'piece', basePricePaise: 79900, searchAliases: ['formal shirt', 'office shirt', 'shirt'] },
  { id: 'CLO-005', category: "Men's Clothing", name: "Men's Chinos", brand: 'Demo Wear', availableSizes: ['30', '32', '34', '36'], availableColours: ['Beige', 'Navy', 'Black'], unit: 'piece', basePricePaise: 89900, searchAliases: ['chinos', 'trousers', 'pants'] },
  { id: 'CLO-006', category: "Men's Clothing", name: "Men's Denim Jeans", brand: 'Demo Wear', availableSizes: ['30', '32', '34', '36'], availableColours: ['Blue', 'Dark Blue', 'Black'], unit: 'piece', basePricePaise: 99900, searchAliases: ['jeans', 'denim', 'denim jeans'] },
  { id: 'CLO-007', category: "Women's Clothing", name: "Women's Cotton Kurti", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Pink', 'Blue', 'Mustard'], unit: 'piece', basePricePaise: 59900, searchAliases: ['kurti', 'cotton kurti', 'women kurti'] },
  { id: 'CLO-008', category: "Women's Clothing", name: "Women's Straight Kurta", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Teal', 'White', 'Black'], unit: 'piece', basePricePaise: 74900, searchAliases: ['kurta', 'straight kurta', 'women kurta'] },
  { id: 'CLO-009', category: "Women's Clothing", name: "Women's Leggings", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Black', 'Navy', 'Maroon'], unit: 'piece', basePricePaise: 34900, searchAliases: ['leggings', 'women leggings'] },
  { id: 'CLO-010', category: "Women's Clothing", name: "Women's Casual Dress", brand: 'Demo Wear', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Floral Blue', 'Black', 'Red'], unit: 'piece', basePricePaise: 89900, searchAliases: ['dress', 'casual dress', 'women dress'] },
  { id: 'CLO-011', category: "Women's Clothing", name: "Women's Jeans", brand: 'Demo Wear', availableSizes: ['28', '30', '32', '34'], availableColours: ['Blue', 'Black', 'Light Blue'], unit: 'piece', basePricePaise: 99900, searchAliases: ['jeans', 'women jeans', 'denim'] },
  { id: 'CLO-012', category: 'Sarees & Garments', name: 'Cotton Saree', brand: 'Demo Loom', availableSizes: ['Free Size'], availableColours: ['Green', 'Blue', 'Maroon'], unit: 'piece', basePricePaise: 119900, searchAliases: ['saree', 'cotton saree'] },
  { id: 'CLO-013', category: 'Sarees & Garments', name: 'Printed Chiffon Saree', brand: 'Demo Loom', availableSizes: ['Free Size'], availableColours: ['Pink', 'Purple', 'Navy'], unit: 'piece', basePricePaise: 149900, searchAliases: ['saree', 'chiffon saree', 'printed saree'] },
  { id: 'CLO-014', category: 'Sarees & Garments', name: 'Salwar Suit Set', brand: 'Demo Loom', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Peach', 'Blue', 'Green'], unit: 'set', basePricePaise: 129900, searchAliases: ['salwar suit', 'suit set', 'salwar'] },
  { id: 'CLO-015', category: 'Other Garments', name: "Men's Track Pants", brand: 'Demo Active', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Black', 'Grey', 'Navy'], unit: 'piece', basePricePaise: 59900, searchAliases: ['track pants', 'trackpants', 'sports pants'] },
  { id: 'CLO-016', category: 'Other Garments', name: 'Unisex Hoodie', brand: 'Demo Active', availableSizes: ['S', 'M', 'L', 'XL'], availableColours: ['Grey', 'Black', 'Burgundy'], unit: 'piece', basePricePaise: 99900, searchAliases: ['hoodie', 'unisex hoodie', 'sweatshirt'] }
];

// Deterministic variant stock (no Math.random; stable across executions).
const variantStock = {};
for (const p of clothingProducts) {
  for (const size of p.availableSizes) {
    for (const colour of p.availableColours) {
      const key = `${p.id}-${size}-${colour}`;
      let h = 0;
      for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 1000;
      variantStock[key] = 5 + (h % 6);
    }
  }
}

function searchProducts(query) {
  const q = String(query || '').toLowerCase().trim();
  if (!q) return [];
  const exact = clothingProducts.filter(p => p.name.toLowerCase() === q);
  if (exact.length === 1) return exact;
  return clothingProducts.filter(p => {
    const name = p.name.toLowerCase();
    const brand = (p.brand || '').toLowerCase();
    const aliases = (p.searchAliases || []).map(a => a.toLowerCase());
    return name.includes(q) || brand.includes(q) || aliases.some(a => a.includes(q) || q.includes(a));
  });
}

function findVariant(productId, size, colour) {
  return variantStock[`${productId}-${size}-${colour}`] || 0;
}

const measurements = { ...(msg.measurements || (msg.entities && msg.entities.measurements) || {}) };
const customRequested = Boolean(
  measurements.customTailoring ||
  effectiveExtractedItems.some(item => item.customTailoring)
);
const MEASUREMENT_SLOTS = ['chestBust', 'waist', 'hips', 'shoulder'];

const resolvedItems = [];
const ambiguities = [];
const notFound = [];
const missingVariants = [];
const missingMeasurements = [];

for (const item of effectiveExtractedItems) {
  const query = item.productQuery || item.product || item.name;
  if (!query) continue;
  const matches = searchProducts(query);
  if (matches.length === 0) { notFound.push(query); continue; }
  if (matches.length === 1) {
    const p = matches[0];
    const size = item.size;
    const colour = item.colour;

    if (!size || !colour) {
      missingVariants.push({
        product: p,
        requestedQuantity: item.quantity || 1,
        missing: (!size ? 'size' : '') + (!size && !colour ? ', ' : '') + (!colour ? 'colour' : '')
      });
      continue;
    }

    const available = findVariant(p.id, size, colour);
    if (available === 0) {
      missingVariants.push({
        product: p,
        requestedQuantity: item.quantity || 1,
        size,
        colour,
        reason: 'out_of_stock',
        availableSizes: p.availableSizes,
        availableColours: p.availableColours
      });
      continue;
    }

    const itemIsCustom = Boolean(item.customTailoring);
    resolvedItems.push({
      productId: p.id,
      productName: p.name,
      brand: p.brand,
      category: p.category,
      requestedQuantity: item.quantity || 1,
      size,
      colour,
      customTailoring: itemIsCustom,
      measurements: itemIsCustom ? measurements : null,
      availableQuantity: available,
      unitPricePaise: p.basePricePaise,
      unit: p.unit,
      lineTotalPaise: p.basePricePaise * (item.quantity || 1),
      inStock: available >= (item.quantity || 1),
      matchType: 'exact'
    });
  } else {
    ambiguities.push({
      query,
      requestedQuantity: item.quantity || 1,
      matches: matches.map(p => ({ productId: p.id, name: p.name, brand: p.brand, unit: p.unit, basePricePaise: p.basePricePaise, availableSizes: p.availableSizes, availableColours: p.availableColours }))
    });
  }
}

if (customRequested && missingVariants.length === 0 && ambiguities.length === 0 && notFound.length === 0) {
  const labels = { chestBust: 'chest/bust', waist: 'waist', hips: 'hips', shoulder: 'shoulder' };
  for (const field of MEASUREMENT_SLOTS) {
    if (measurements[field] == null) missingMeasurements.push({ field, label: labels[field] });
  }
}

const subtotalPaise = resolvedItems.reduce((sum, i) => sum + i.lineTotalPaise, 0);
const outOfStockItems = resolvedItems.filter(i => !i.inStock);

let nextAction = 'enquiry';
let missingInfo = Array.isArray(msg.missingInformation) ? [...msg.missingInformation] : [];
if (notFound.length > 0) { nextAction = 'clarify_not_found'; missingInfo.push(...notFound.map(q => `Product not found: ${q}`)); }
else if (ambiguities.length > 0) { nextAction = 'clarify_ambiguous'; missingInfo.push(...ambiguities.map(a => `Multiple matches for "${a.query}"`)); }
else if (missingVariants.length > 0) { nextAction = 'clarify_variants'; missingInfo.push(...missingVariants.map(m => `${m.product.name}: missing ${m.missing || `size/colour (${m.size || '?'} / ${m.colour || '?'} not available)`}`)); }
else if (missingMeasurements.length > 0) { nextAction = 'clarify_variants'; missingInfo.push(...missingMeasurements.map(m => `measurements.${m.field}`)); }
else if (outOfStockItems.length > 0) { nextAction = 'clarify_stock'; missingInfo.push(...outOfStockItems.map(i => `${i.productName} (${i.size}/${i.colour}): only ${i.availableQuantity} ${i.unit} available (requested ${i.requestedQuantity})`)); }
else if (msg.customerConfirmation === true && conversationState === 'AWAITING_CONFIRMATION') { nextAction = 'commit_order'; }
else if (resolvedItems.length > 0 && (msg.intent === 'create_order' || msg.intent === 'provide_measurement' || msg.intent === 'select_option' || msg.conversationState === 'COLLECTING_VARIANTS' || msg.conversationState === 'COLLECTING_MEASUREMENTS' || msg.conversationState === 'CLARIFYING_PRODUCT')) { nextAction = 'await_confirmation'; }
else { nextAction = 'enquiry'; }

const result = {
  ...msg,
  module: 'clothing',
  resolvedItems,
  ambiguities,
  notFound,
  outOfStockItems,
  missingVariants,
  missingMeasurements,
  measurements,
  customTailoring: customRequested,
  subtotalPaise,
  totalPaise: subtotalPaise,
  nextAction,
  missingInformation: missingInfo,
  requiresClarification: nextAction.startsWith('clarify'),
  pendingAmbiguity: nextAction === 'clarify_ambiguous' ? ambiguities[0] : null,
  quoteId: msg.draftQuoteId || `quote-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
};
return [{ json: result }];

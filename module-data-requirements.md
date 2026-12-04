# BusinessOS — Module Data Requirements & Acquisition Guide

**Purpose:** Define the data required to make DukaanOS, StationeryOS, ClothingOS and GymOS functional, and explain how the team should collect, validate, seed and maintain that data.

**Audience:** Darshan (domain research/data), Anjali (frontend/backend assembly), Yash (WhatsApp/API/deployment).

**Status:** MVP data contract proposal. Confirm field names against the actual code/API before implementation.

---

## 1. Data collection principles

1. **One tenant, one dataset:** Every business-owned record must be scoped to `businessId`.
2. **Structured data, not screenshots:** Convert collected information into CSV/JSON records that can be imported and tested.
3. **Separate catalogue from transactions:** Products/plans are reference data; orders, attendance and memberships are operational records.
4. **Use stable IDs:** Link records with IDs, not display names alone.
5. **Money in paise:** Store INR amounts as integer paise (`pricePaise`), not floating-point rupees. Display as ₹ in the UI.
6. **Explicit units and variants:** `1 kg` is not the same as `1 piece`; clothing stock belongs to a size/colour variant.
7. **Never invent live facts:** Gemini may interpret a request, but the backend must retrieve current price, stock, plan details and status from the database.
8. **Label demo data:** Generated records must be clearly marked as demo/sample data and must not be represented as a real merchant's live inventory.
9. **Collect only what is needed:** Avoid unnecessary customer personal data. Obtain consent for contact and messaging.
10. **Keep provenance:** For each dataset, record its source, date collected, licence/permission, validation status and owner.

## 2. Shared data required by all four modules

### 2.1 Business profile

| Field | Type | Required | Notes |
|---|---|---:|---|
| `businessId` | string | Yes | Stable tenant ID |
| `businessName` | string | Yes | Store/gym display name |
| `businessType` | enum | Yes | `kirana`, `stationery`, `clothing`, `gym` |
| `phone` | string | Yes | Business contact; normalize to E.164 where possible |
| `address` | object/string | Optional | Needed for delivery/local context |
| `timezone` | string | Yes | Default `Asia/Kolkata` |
| `currency` | string | Yes | `INR` |
| `createdAt` | timestamp | Yes | Server timestamp |

### 2.2 Customers / members

Shared customer/member minimum:
- `customerId` (stable ID)
- `businessId`
- `name` (or display name)
- `phoneE164` (required for WhatsApp-linked customers)
- `createdAt`
- `source` (`dashboard`, `whatsapp`, `import`, `manual`)
- `consent` / messaging preference where applicable

Do not assume a WhatsApp number is permission to send every type of promotional message. Store consent and follow applicable WhatsApp rules.

### 2.3 Shared transaction fields

For records such as orders, invoices, payments and membership charges:
- stable record ID;
- `businessId`;
- linked customer/member ID where relevant;
- status enum;
- amount in paise where money applies;
- created/updated server timestamps;
- source/channel (`dashboard`, `whatsapp`, etc.);
- idempotency key for externally triggered transaction creation.

---

# 3. DukaanOS — Kirana / Grocery

## 3.1 Core workflows to support

MVP:
1. Add/edit/search products.
2. View stock and low-stock items.
3. Create a sale/order with multiple products.
4. Receive a WhatsApp grocery list and resolve it to catalogue products.
5. Show a price/availability summary.
6. Commit the order only after customer confirmation and a final stock check.

Later:
- supplier management and purchase orders;
- batch/expiry tracking;
- multiple stores/warehouses;
- barcode scanning;
- delivery route management.

## 3.2 Product data

| Field | Type | Required | Example / notes |
|---|---|---:|---|
| `productId` | string | Yes | Stable ID |
| `businessId` | string | Yes | Tenant scope |
| `name` | string | Yes | `Basmati Rice` |
| `searchAliases` | string[] | Recommended | `rice`, local/common names |
| `brand` | string | Optional | Brand if applicable |
| `category` | string | Recommended | `Grains`, `Dairy`, `Household` |
| `sku` | string | Optional | Merchant SKU |
| `unit` | enum/string | Yes | `kg`, `g`, `L`, `ml`, `piece`, `pack` |
| `packSize` | number | Optional | e.g. 1 for a 1 kg pack |
| `pricePaise` | integer | Yes | Selling price in paise |
| `costPricePaise` | integer | Optional | Owner-only |
| `quantityOnHand` | number | Yes | Current quantity in the product's base unit |
| `reorderLevel` | number | Recommended | Low-stock threshold |
| `active` | boolean | Yes | Available for sale |
| `updatedAt` | timestamp | Yes | Server timestamp |

**Important:** Distinguish loose goods sold by weight from fixed packs. A 1 kg packet and 1 kg loose rice should not be ambiguously matched if the store lists them separately.

## 3.3 Order data

Required order fields:
- `orderId`, `businessId`, `customerId`;
- `channel` (`whatsapp`, `dashboard`);
- `items[]`: `productId`, `nameSnapshot`, `quantity`, `unit`, `unitPricePaise`, `lineTotalPaise`;
- `subtotalPaise`, `totalPaise`;
- `fulfilment.method` (`pickup`, `delivery`);
- `status` (`draft`, `awaiting_confirmation`, `confirmed`, `preparing`, `ready`, `completed`, `cancelled`);
- `idempotencyKey`, `createdAt`, `updatedAt`.

Backend recalculates totals and rechecks stock when confirming the order. Never trust a price or total sent by the browser or generated by Gemini.

## 3.4 Data Darshan should collect

For a credible demo kirana dataset:
- 40–80 products across grains, pulses, snacks, beverages, dairy, household and personal care;
- product names and common aliases;
- unit and pack size;
- selling price;
- available stock;
- reorder level;
- 5–10 sample customers using clearly synthetic contact details;
- 8–12 sample orders in different states.

A smaller, accurate catalogue is better than hundreds of inconsistent records.

## 3.5 How to obtain kirana data

Priority order:
1. **Merchant-provided catalogue:** Ask a local shop owner for a small list of products, units and selling prices. Get permission before storing or displaying it.
2. **Team-created demo catalogue:** Create realistic sample products and explicitly label prices/stock as demo values.
3. **Open product datasets/APIs:** Open Food Facts can help with packaged food names, brands, categories and barcode/product metadata. It generally does not provide the local shop's current selling price or stock. Check its current API terms and applicable ODbL attribution/share-alike requirements before reuse.
4. **Manual verification:** Confirm units, local naming and prices with the intended demo merchant.

Do not scrape a retailer's catalogue or copy branded product images without checking permission and usage rights. Product metadata is not a source of live local inventory.

---

# 4. StationeryOS — Stationery / Books

## 4.1 Core workflows to support

MVP:
1. Add/search stationery and book products.
2. Track stock and selling price.
3. Create a multi-item order.
4. Handle quantity/bulk orders.
5. Search by product name, brand, size/specification or ISBN where relevant.

Later:
- school supply lists;
- class-wise kits;
- supplier purchase management;
- ISBN/barcode lookup;
- quotations for institutions.

## 4.2 Product data

| Field | Type | Required | Example / notes |
|---|---|---:|---|
| `productId` | string | Yes | Stable ID |
| `businessId` | string | Yes | Tenant scope |
| `name` | string | Yes | `A4 Notebook` |
| `category` | string | Yes | `Notebooks`, `Writing`, `Art`, `Books` |
| `brand` | string | Optional | Brand |
| `specification` | object/string | Recommended | Size, GSM, ruling, pages, colour |
| `sku` | string | Optional | Merchant SKU |
| `isbn` | string | Optional | Books only, if available |
| `unit` | enum/string | Yes | `piece`, `pack`, `box`, `ream`, `set` |
| `packQuantity` | number | Optional | Units inside a pack |
| `pricePaise` | integer | Yes | Selling price |
| `quantityOnHand` | number | Yes | Stock in the defined unit |
| `reorderLevel` | number | Recommended | Low-stock threshold |
| `active` | boolean | Yes | Available for sale |

## 4.3 Bulk order fields

An order should support:
- customer/institution details;
- requested items and quantities;
- optional required-by date;
- fulfilment method;
- quoted total;
- quote status and order status.

For the MVP, bulk orders can be normal orders with larger quantities. Do not build a separate procurement system unless required by the demo.

## 4.4 Data Darshan should collect

Suggested demo data:
- 40–60 products across notebooks, pens, pencils, paper, files, art supplies, school supplies and selected books;
- brand and specification where it affects product matching;
- pack/unit definitions;
- selling prices and stock;
- 5 synthetic customers (including one school/office buyer);
- 5–8 sample orders, including one bulk order.

## 4.5 How to obtain stationery data

1. Ask a local stationery shop for a permitted sample list with product names, brands, specifications, units and prices.
2. Create a team-authored demo list for common generic products (e.g. ruled notebook, blue ball pen, A4 paper ream); label sample prices as fictional/demo values.
3. For books, use ISBN metadata services such as Google Books API or Open Library where suitable. These help identify titles/authors/metadata; they do not establish a local shop's current stock or selling price. Review each service's current terms and attribution requirements.
4. Verify pack sizes: a box, a pack and a single piece must not be treated as interchangeable.

Do not copy publisher cover images or retailer descriptions unless usage rights permit it.

---

# 5. ClothingOS — Clothing / Fashion

## 5.1 Core workflows to support

MVP:
1. Browse/search clothing products.
2. Select colour and size/variant.
3. Track stock separately for each variant.
4. Create an order with one or more variants.
5. Ask follow-up questions if size, colour or quantity is missing.

The phrase “all four measurements” needs a product-specific definition before implementation. It could mean four garment/body measurements, but those differ by garment type. Do not assume one universal four-measurement schema.

## 5.2 Product and variant data

Product-level fields:
- `productId`, `businessId`, `name`, `category`, `brand`, `description`;
- `genderOrFit` only if the merchant uses it;
- `material` / `fabric` optional;
- `active`.

Variant-level fields (each sellable combination is a separate variant):
- `variantId`, `productId`, `sku`;
- `sizeLabel` (e.g. S, M, L, XL or merchant-defined);
- `colour` / `colourCode`;
- `pricePaise`;
- `quantityOnHand`;
- optional `barcode`.

Do not store stock only at the parent product if different sizes/colours have different stock.

## 5.3 Measurements data

First decide what the four measurements represent for the garment being sold. Example only for a shirt: chest, shoulder, sleeve length and shirt length. Example for trousers would use different dimensions such as waist, hip, inseam and outseam.

Recommended measurement object:
```json
{
  "measurementProfile": "shirt",
  "unit": "cm",
  "measurements": {
    "chest": 96,
    "shoulder": 43,
    "sleeveLength": 61,
    "garmentLength": 70
  }
}
```

The keys above are illustrative, not a universal standard. Keep measurement profiles configurable by garment category and distinguish:
- **body measurements** (customer body);
- **garment measurements** (actual clothing dimensions).

Never mix these without explaining the fit method. Include fit guidance and a human confirmation path for made-to-measure orders.

## 5.4 Clothing order fields

- customer ID and contact;
- product and variant IDs;
- size/colour and quantity;
- optional measurement profile and measurements with unit;
- price snapshot and total;
- fulfilment and order status;
- customer confirmation before order commitment.

For standard ready-made sizes, the customer may only need to choose a configured size and colour. Do not force custom measurements if the merchant does not offer tailoring.

## 5.5 Data Darshan should collect

Suggested demo data:
- 12–20 products across shirts, T-shirts, trousers, dresses or other categories actually shown in the UI;
- 2–5 colours per product where applicable;
- merchant-defined size labels;
- stock count for each product/size/colour combination;
- price per variant if prices differ;
- 3–5 measurement profiles only if custom sizing is in scope;
- 5 synthetic customers and 5–8 sample orders.

## 5.6 How to obtain clothing data

1. Ask a local clothing merchant for a small catalogue and variant stock list, with permission.
2. Use team-authored fictional products, prices and stock for the demo if merchant data is unavailable.
3. Obtain size charts from the manufacturer/merchant for the exact garment/product. Record source and whether measurements are body or garment measurements.
4. Ask the merchant which sizes and colour names they actually use. Do not impose a universal size chart.
5. Use customer measurements only with clear consent, purpose limitation and restricted access. They are personal data; do not place them in public demo fixtures.

Avoid copying brand photography or catalogue text without rights. Use original product photos, licensed assets or neutral placeholders for the prototype.

---

# 6. GymOS — Gym / Fitness

## 6.1 Core workflows to support

MVP:
1. Create membership plans.
2. Register members.
3. Start a membership with a defined start/end date.
4. Record attendance/check-in.
5. Track payment status.
6. View memberships nearing expiry and renewals due.

Later:
- trainer schedules;
- class booking;
- workout plans;
- access-control devices;
- automated recurring payments;
- detailed health/fitness records.

Avoid collecting health data or injury details for the MVP unless absolutely necessary.

## 6.2 Membership plan data

| Field | Type | Required | Example / notes |
|---|---|---:|---|
| `planId` | string | Yes | Stable ID |
| `businessId` | string | Yes | Tenant scope |
| `name` | string | Yes | `Monthly Gym Access` |
| `durationValue` | integer | Yes | e.g. 1 |
| `durationUnit` | enum | Yes | `day`, `week`, `month`, `year` |
| `pricePaise` | integer | Yes | Plan fee |
| `benefits` | string[] | Optional | Configured inclusions |
| `active` | boolean | Yes | Available for enrolment |

## 6.3 Member data

Minimum:
- `memberId`, `businessId`;
- `name`;
- `phoneE164`;
- `joinedAt`;
- `status` (`lead`, `active`, `inactive`);
- optional emergency contact only if operationally justified and consented.

## 6.4 Membership record

- `membershipId`, `businessId`, `memberId`, `planId`;
- `startDate`, `endDate`;
- `status` (`pending`, `active`, `expired`, `cancelled`, `paused`);
- `amountPaise`;
- payment reference/status;
- created/updated timestamps.

Do not mark a membership as paid/active because a customer says they paid in WhatsApp. Payment must be verified by the owner or a trusted payment integration.

## 6.5 Attendance record

- `attendanceId`, `businessId`, `memberId`;
- `checkInAt`;
- optional `checkOutAt`;
- `source` (`staff`, `member_qr`, `admin`);
- optional staff actor ID.

Prevent duplicate accidental check-ins for the same member/session according to the gym's chosen policy.

## 6.6 Data Darshan should collect

Suggested demo data:
- 3–5 membership plans (monthly, quarterly, half-yearly, annual only if offered);
- 15–25 synthetic members;
- start/end dates covering active, expiring soon and expired examples;
- 20–40 attendance records;
- payment examples with `paid`, `pending` and `overdue` states;
- 3–5 renewal examples.

Use fictional people and contact details in public demos.

## 6.7 How to obtain gym data

1. Ask a local gym owner for plan names, duration, fees, benefits and renewal policy, with permission.
2. Use fictional plans and synthetic members if real data is unavailable.
3. Confirm how the gym defines expiry, grace period, pause and renewal.
4. Create attendance examples with realistic dates and times.
5. Never copy real member lists, phone numbers, photos or payment details into the hackathon repository.

---

# 7. Dataset acquisition and provenance register

Darshan should maintain a `data-sources.csv` with these columns:

```csv
dataset,module,source_name,source_url_or_contact,collection_date,licence_or_permission,contains_personal_data,fields_collected,validation_status,owner,notes
```

For each dataset:
- record where it came from;
- note whether it is merchant-provided, public/open, team-authored or synthetic;
- record licence/permission and attribution obligations;
- identify whether it contains personal data;
- remove fields not needed for the demo;
- validate units, IDs, prices and relationships;
- label demo-only data.

Do not assume a dataset is reusable just because it can be downloaded. Check its licence and terms.

## 8. Recommended data acquisition order

| Priority | Source | Best use | Limitations |
|---|---|---|---|
| 1 | Permissioned local merchant data | Real product names, units, prices, plan rules | Must obtain permission; may be incomplete |
| 2 | Team-authored synthetic data | Complete, consistent demo workflows | Must be labelled as sample; not live market data |
| 3 | Open Food Facts | Packaged grocery product metadata | Not local price or stock; check licence/attribution |
| 4 | Google Books / Open Library | Book metadata and ISBN lookup | Not local stationery inventory or shop prices; check terms |
| 5 | Manual verification | Local units, size charts, gym rules | Requires time and source tracking |

## 9. Seed data formats

Prefer JSON fixtures or CSV imports with stable IDs. Suggested files:

```text
seed/
  businesses.json
  kirana-products.json
  kirana-orders.json
  stationery-products.json
  stationery-orders.json
  clothing-products.json
  clothing-variants.json
  clothing-orders.json
  gym-plans.json
  gym-members.json
  gym-memberships.json
  gym-attendance.json
  customers.json
  data-sources.csv
```

Use a separate demo Firebase project or clearly isolated demo tenant. Never import sample data into a real merchant's production tenant.

## 10. Data validation checklist

### Shared
- [ ] Every record has a stable ID and correct `businessId`.
- [ ] No duplicate IDs or broken foreign-key references.
- [ ] Dates parse and use a consistent timezone.
- [ ] Money is integer paise and non-negative.
- [ ] Customer phone numbers are normalized or explicitly marked as synthetic.
- [ ] Data source and demo/real status are recorded.

### Kirana
- [ ] Every product has a unit, price and stock quantity.
- [ ] Pack size and loose quantity are not confused.
- [ ] Aliases map to the intended catalogue item.
- [ ] Order totals equal the sum of line totals.
- [ ] Stock is sufficient at order commit.

### Stationery
- [ ] Units distinguish piece, pack, box, ream and set.
- [ ] Specifications distinguish similar products.
- [ ] Bulk quantities use the correct unit.
- [ ] Book metadata does not get mistaken for shop stock/price.

### Clothing
- [ ] Every sellable size/colour combination has a variant ID.
- [ ] Stock is attached to the variant.
- [ ] Size labels follow the merchant's chart.
- [ ] Measurement profile defines garment type and unit.
- [ ] Body and garment measurements are not mixed.

### Gym
- [ ] Plan duration and fee are populated.
- [ ] Membership end date follows the gym's rule.
- [ ] Status matches dates/payment state.
- [ ] Attendance references an existing member.
- [ ] No real member personal data is included in public fixtures.

## 11. Acceptance criteria: data is good enough for the demo

A module's dataset is ready when:
1. A developer can seed it without manually editing individual records.
2. UI search and filters return expected results.
3. At least one complete workflow can use the records end-to-end.
4. WhatsApp intent can resolve a customer's request to an exact catalogue item/variant/plan.
5. Backend validation prevents invalid stock, price, variant or membership states.
6. Demo records are visibly or internally labelled as synthetic.
7. Darshan can explain the source and limitations of the data.

---

## 12. Task split

### Darshan — research and dataset owner
- Collect/author the module datasets.
- Fill `data-sources.csv`.
- Confirm units, variants, plan rules and local terminology.
- Deliver JSON/CSV fixtures and a short note for each source.
- Flag missing decisions rather than guessing.

### Anjali — schema and application owner
- Confirm the final field names and collection structure.
- Implement seed/import support.
- Build forms and validation based on required fields.
- Ensure each workspace reads the correct tenant-scoped data.

### Yash — integration owner
- Use canonical product/variant/plan IDs in WhatsApp workflows.
- Ensure Gemini output is resolved against backend records.
- Test missing/ambiguous item clarification.
- Verify order/membership confirmation reflects backend state only.

## 13. Open product decisions

Before finalising the data:
- What exactly are the four clothing measurements, and for which garment category?
- Does ClothingOS support ready-made sizes, made-to-measure, or both?
- Which units should be supported in kirana (kg/g/L/ml/piece/pack)?
- Does StationeryOS need ISBN lookup in the hackathon MVP?
- Does GymOS support only memberships and attendance, or also trial sessions?
- Is delivery supported for the demo, or only pickup?
- Which fields are visible to staff versus owner-only?

# BusinessOS — Data Collection Checklist (Darshan)

Use this checklist while collecting or creating the four module datasets. Do not send unstructured screenshots as the only deliverable.

## Deliverables

- [ ] `kirana-products.json` — 40–80 products
- [ ] `stationery-products.json` — 40–60 products
- [ ] `clothing-products.json` and `clothing-variants.json` — 12–20 products and their variant stock
- [ ] `gym-plans.json` — 3–5 plans
- [ ] `gym-members.json` — 15–25 synthetic members
- [ ] `gym-memberships.json` — active, expiring and expired examples
- [ ] `gym-attendance.json` — 20–40 records
- [ ] `customers.json` — synthetic customers for order demos
- [ ] `data-sources.csv` — source, date, permission/licence and validation notes

## For every product

Collect:
- product name;
- category;
- brand if applicable;
- unit / pack size;
- selling price;
- stock quantity;
- optional SKU;
- active/inactive status;
- aliases/specifications that help search.

## Kirana-specific
- [ ] Common aliases and local names
- [ ] Loose vs packaged unit distinctions
- [ ] Stock and reorder level

## Stationery-specific
- [ ] Paper size, GSM, ruling, page count or other distinguishing specifications
- [ ] Piece/pack/box/ream/set definitions
- [ ] ISBN only for books where available

## Clothing-specific
- [ ] Merchant's size labels and chart
- [ ] Colour options
- [ ] Stock per size/colour variant
- [ ] Confirm four measurement names, unit and garment type before collecting measurements
- [ ] Clearly distinguish body measurements from garment measurements

## Gym-specific
- [ ] Plan name, duration, fee and benefits
- [ ] Expiry, pause, grace-period and renewal rules
- [ ] Synthetic member profiles
- [ ] Attendance timestamps and payment states

## Source rules
- Prefer permissioned merchant data for local prices and business rules.
- Use public/open datasets only after checking current licence and attribution terms.
- Use synthetic data for people, phone numbers, payment details and any public demo.
- Never put real customer/member personal data in a public GitHub repository.
- Mark every fictional price and stock count as demo data.

## Handoff to Anjali and Yash

For each dataset, provide:
1. JSON/CSV file;
2. field definitions and units;
3. source and permission/licence note;
4. known limitations;
5. one example workflow the dataset supports.

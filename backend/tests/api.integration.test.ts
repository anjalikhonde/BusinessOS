import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../src/db/sqlite';
import { seedDemoDatabase } from '../src/db/seed';
import { SqliteDataStore } from '../src/repositories/sqliteRepo';

let server: http.Server;
let baseUrl = '';
let db: DatabaseSync;

async function apiFetch(
  path: string,
  opts: RequestInit & { token?: string } = {}
): Promise<{ status: number; body: Record<string, any> }> {
  const headers = new Headers(opts.headers || {});
  if (opts.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (opts.token) {
    headers.set('Authorization', `Bearer ${opts.token}`);
  }
  const res = await fetch(`${baseUrl}${path}`, { ...opts, headers });
  const body = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, body };
}

describe('BusinessOS Backend API Integration Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.GEMINI_API_KEY = '';
    const { createApp } = await import('../src/app');
    db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    runMigrations(db);
    seedDemoDatabase(db);
    const store = new SqliteDataStore(db);
    const app = createApp(store);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  it('returns health status and API info', async () => {
    const health = await apiFetch('/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');

    const info = await apiFetch('/api');
    assert.equal(info.status, 200);
    assert.equal(info.body.success, true);
  });

  it('rejects unauthenticated requests to protected endpoints', async () => {
    const me = await apiFetch('/api/me');
    assert.equal(me.status, 401);
    assert.equal(me.body.success, false);

    const biz = await apiFetch('/api/businesses');
    assert.equal(biz.status, 401);

    const prods = await apiFetch('/api/businesses/biz-demo-kirana/products');
    assert.equal(prods.status, 401);
  });

  it('supports complete user lifecycle, CRUD, POS billing, Udhaar, AI, and cross-tenant isolation', async () => {
    // 1. Register User A
    const regA = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Anjali Kulkarni',
        email: 'anjali@testshop.in',
        phone: '+91 98220 11111',
        password: 'Password@123',
      }),
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.body.data.token);
    const tokenA = regA.body.data.token as string;

    // Duplicate registration rejected
    const dupReg = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Anjali Duplicate',
        email: 'anjali@testshop.in',
        password: 'Password@123',
      }),
    });
    assert.equal(dupReg.status, 409);

    // 2. Create Kirana business
    const bizRes = await apiFetch('/api/businesses', {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        businessName: 'Kulkarni Kirana Mart',
        ownerName: 'Anjali Kulkarni',
        phone: '+91 98220 11111',
        city: 'Pune, Maharashtra',
        businessType: 'kirana',
        features: { homeDelivery: true, udhaar: true, upi: true },
      }),
    });
    assert.equal(bizRes.status, 201);
    const bizId = bizRes.body.data.id as string;
    assert.ok(bizId.startsWith('biz-kirana-'));

    // Built-in templates seeded automatically
    const tplRes = await apiFetch(`/api/businesses/${bizId}/receipt-templates`, { token: tokenA });
    assert.equal(tplRes.status, 200);
    assert.equal(tplRes.body.data.length, 3);

    // 3. Create, Update, Read, Delete Product
    const createProd = await apiFetch(`/api/businesses/${bizId}/products`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        name: 'Indrayani Rice 5kg',
        category: 'Staples & Grains',
        price: 350,
        stock: 20,
        unit: '5 kg bag',
        reorderLevel: 5,
      }),
    });
    assert.equal(createProd.status, 201);
    const prodId = createProd.body.data.id as string;
    assert.equal(createProd.body.data.pricePaise, 35000);

    const updateProd = await apiFetch(`/api/businesses/${bizId}/products/${prodId}`, {
      method: 'PUT',
      token: tokenA,
      body: JSON.stringify({
        name: 'Indrayani Rice 5kg',
        category: 'Staples & Grains',
        price: 360,
        stock: 15,
        unit: '5 kg bag',
        reorderLevel: 5,
      }),
    });
    assert.equal(updateProd.status, 200);
    assert.equal(updateProd.body.data.stock, 15);

    // 4. POS Credit-Udhaar Sale (verifies server-side GST + stock decrement + Udhaar auto-ledger)
    const saleRes = await apiFetch(`/api/businesses/${bizId}/orders`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        channel: 'pos',
        customerName: 'Mohan Patil',
        customerPhone: '+91 98220 99999',
        paymentMethod: 'Credit-Udhaar',
        discount: 0,
        items: [{ productId: prodId, qty: 2 }],
      }),
    });
    assert.equal(saleRes.status, 201);
    // 2 * 360 = 720; +5% GST = 756
    assert.equal(saleRes.body.data.subtotal, 720);
    assert.equal(saleRes.body.data.gst, 36);
    assert.equal(saleRes.body.data.total, 756);

    // Verify stock decremented from 15 -> 13
    const prodsAfter = await apiFetch(`/api/businesses/${bizId}/products`, { token: tokenA });
    assert.equal(prodsAfter.body.data[0].stock, 13);

    // Verify Udhaar customer created with ₹756 balance
    const udhaarList = await apiFetch(`/api/businesses/${bizId}/udhaar`, { token: tokenA });
    assert.equal(udhaarList.status, 200);
    assert.equal(udhaarList.body.data.length, 1);
    assert.equal(udhaarList.body.data[0].balance, 756);

    // Record partial Udhaar payment of ₹256 -> ₹500 left
    const udId = udhaarList.body.data[0].id as string;
    const payUdhaar = await apiFetch(`/api/businesses/${bizId}/udhaar/${udId}/payments`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({ amount: 256 }),
    });
    assert.equal(payUdhaar.status, 200);
    assert.equal(payUdhaar.body.data.balance, 500);

    // Insufficient stock check (request 999 qty when 13 left)
    const overOrder = await apiFetch(`/api/businesses/${bizId}/orders`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        channel: 'pos',
        paymentMethod: 'Cash',
        items: [{ productId: prodId, qty: 999 }],
      }),
    });
    assert.equal(overOrder.status, 409);

    // 5. Quote -> Idempotent Order Commit
    const quoteRes = await apiFetch(`/api/businesses/${bizId}/orders/quote`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        channel: 'whatsapp',
        customer: { phone: '+919822012345', name: 'Mohan' },
        items: [{ productId: prodId, quantity: 3 }],
      }),
    });
    assert.equal(quoteRes.status, 200);
    const quoteId = quoteRes.body.data.id as string;

    const commit1 = await apiFetch(`/api/businesses/${bizId}/orders`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        quoteId,
        customerConfirmation: true,
        idempotencyKey: 'wamid-test-001',
        fulfilment: { method: 'pickup' },
      }),
    });
    assert.equal(commit1.status, 201);

    // Replay same idempotencyKey -> returns same order without double stock decrement
    const commit2 = await apiFetch(`/api/businesses/${bizId}/orders`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        quoteId,
        customerConfirmation: true,
        idempotencyKey: 'wamid-test-001',
        fulfilment: { method: 'pickup' },
      }),
    });
    assert.equal(commit2.status, 201);
    assert.equal(commit2.body.data.id, commit1.body.data.id);

    const prodsAfterQuote = await apiFetch(`/api/businesses/${bizId}/products`, { token: tokenA });
    assert.equal(prodsAfterQuote.body.data[0].stock, 10);

    // 6. AI Assistant grounded response
    const aiRes = await apiFetch(`/api/businesses/${bizId}/assistant`, {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({ question: 'Who has overdue Udhaar?' }),
    });
    assert.equal(aiRes.status, 200);
    assert.ok(aiRes.body.data.assistantMessage.text.includes('500'));

    // 7. Cross-tenant isolation: Register User B and attempt to access User A's business
    const regB = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Other Owner',
        email: 'other@testshop.in',
        password: 'Password@123',
      }),
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.body.data.token as string;

    const forbiddenProds = await apiFetch(`/api/businesses/${bizId}/products`, { token: tokenB });
    assert.equal(forbiddenProds.status, 403);

    // 8. Delete product & logout token revocation
    const delProd = await apiFetch(`/api/businesses/${bizId}/products/${prodId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delProd.status, 200);

    const logoutRes = await apiFetch('/api/auth/logout', { method: 'POST', token: tokenA });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await apiFetch('/api/me', { token: tokenA });
    assert.equal(afterLogout.status, 401);
  });

  it('supports demo workspace login across all four business types (Clothing, Stationery, Gym)', async () => {
    const demo = await apiFetch('/api/auth/demo', { method: 'POST' });
    assert.equal(demo.status, 200);
    const token = demo.body.data.token as string;
    const businesses = demo.body.data.businesses as Array<{ id: string; businessType: string }>;
    assert.equal(businesses.length, 4);

    // Clothing variant sale
    const clothingProds = await apiFetch('/api/businesses/biz-demo-clothing/products', { token });
    assert.equal(clothingProds.status, 200);
    const kurta = clothingProds.body.data.find((p: { id: string }) => p.id === 'biz-demo-clothing__c-01');
    assert.ok(kurta);
    const variant = kurta.variants[0];
    const clothingSale = await apiFetch('/api/businesses/biz-demo-clothing/orders', {
      method: 'POST',
      token,
      body: JSON.stringify({
        channel: 'pos',
        customerName: 'Ananya',
        paymentMethod: 'UPI',
        items: [{ productId: kurta.id, variantId: variant.id, qty: 1 }],
      }),
    });
    assert.equal(clothingSale.status, 201);

    // Stationery bulk order stage update
    const bulkList = await apiFetch('/api/businesses/biz-demo-stationery/bulk-orders', { token });
    assert.equal(bulkList.status, 200);
    const boId = bulkList.body.data[0].id as string;
    const moveStage = await apiFetch(`/api/businesses/biz-demo-stationery/bulk-orders/${boId}/stage`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ stage: 'Ready' }),
    });
    assert.equal(moveStage.status, 200);
    assert.equal(moveStage.body.data.stage, 'Ready');

    // Gym check-in and renewal
    const gymMembers = await apiFetch('/api/businesses/biz-demo-gym/members', { token });
    assert.equal(gymMembers.status, 200);
    const member = gymMembers.body.data.find((m: { checkedInToday: boolean }) => !m.checkedInToday);
    assert.ok(member);

    const checkIn = await apiFetch('/api/businesses/biz-demo-gym/attendance/check-in', {
      method: 'POST',
      token,
      body: JSON.stringify({ memberId: member.id, source: 'staff' }),
    });
    assert.equal(checkIn.status, 200);
    assert.equal(checkIn.body.data.checkedInToday, true);

    const renew = await apiFetch(`/api/businesses/biz-demo-gym/renewals/${member.id}/renew`, {
      method: 'POST',
      token,
    });
    assert.equal(renew.status, 200);
    assert.equal(renew.body.data.member.status, 'Active');
    assert.equal(renew.body.data.payment.status, 'Paid');
  });
});

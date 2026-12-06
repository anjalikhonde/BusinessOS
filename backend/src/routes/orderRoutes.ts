import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createRequireAuth, createRequireBusinessAccess } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import type { QuoteRecord, SaleOrderRecord } from '../types/domain';
import { AppError } from '../utils/errors';

const quoteSchema = z.object({
  channel: z.enum(['whatsapp', 'telegram', 'pos']).default('whatsapp'),
  customer: z
    .object({
      phone: z.string().trim().optional().default(''),
      name: z.string().trim().optional().default('Walk-in Customer'),
    })
    .optional(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().optional(),
        variantId: z.string().trim().nullable().optional(),
        query: z.string().trim().optional(),
        quantity: z.number().int().positive(),
        unit: z.string().trim().optional(),
      })
    )
    .min(1, 'At least one item is required for a quote'),
});

const commitOrderSchema = z.union([
  z.object({
    quoteId: z.string().trim().min(1),
    customerConfirmation: z.literal(true),
    idempotencyKey: z.string().trim().min(1),
    fulfilment: z
      .object({
        method: z.enum(['pickup', 'delivery']).default('pickup'),
        address: z.string().trim().nullable().optional(),
      })
      .optional(),
  }),
  z.object({
    channel: z.literal('pos').optional().default('pos'),
    customerName: z.string().trim().max(100).optional().default('Walk-in Customer'),
    customerPhone: z.string().trim().max(30).optional().default('-'),
    paymentMethod: z.enum(['Cash', 'UPI', 'Credit-Udhaar', 'Card']),
    discount: z.number().nonnegative().optional().default(0),
    discountPaise: z.number().int().nonnegative().optional(),
    idempotencyKey: z.string().trim().optional(),
    items: z
      .array(
        z.object({
          productId: z.string().trim().min(1),
          variantId: z.string().trim().nullable().optional(),
          qty: z.number().int().positive(),
        })
      )
      .min(1, 'At least one item is required'),
  }),
]);

const findOrCreateCustomerSchema = z.object({
  phoneE164: z.string().trim().min(5).max(30),
  name: z.string().trim().max(100).optional().default('Customer'),
  source: z.string().trim().max(40).optional().default('whatsapp'),
});

export function serializeOrder(o: SaleOrderRecord) {
  return {
    id: o.id,
    orderId: o.id,
    businessId: o.businessId,
    billNo: o.billNo,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    channel: o.channel,
    paymentMethod: o.paymentMethod,
    status: o.status,
    itemsCount: o.items.reduce((s, it) => s + it.qty, 0),
    items: o.items.map((it) => ({
      ...it,
      unitPrice: Math.round(it.unitPricePaise / 100),
      lineTotal: Math.round(it.lineTotalPaise / 100),
    })),
    subtotalPaise: o.subtotalPaise,
    discountPaise: o.discountPaise,
    gstPaise: o.gstPaise,
    totalPaise: o.totalPaise,
    paidPaise: o.paidPaise,
    balancePaise: o.balancePaise,
    subtotal: Math.round(o.subtotalPaise / 100),
    discount: Math.round(o.discountPaise / 100),
    gst: Math.round(o.gstPaise / 100),
    total: Math.round(o.totalPaise / 100),
    paid: Math.round(o.paidPaise / 100),
    balance: Math.round(o.balancePaise / 100),
    time: new Date(o.createdAt).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

export function createOrderRouter(store: DataStore): Router {
  const router = Router({ mergeParams: true });
  const requireServiceOrAuth = createRequireAuth(store, true);
  const requireRead = createRequireBusinessAccess(store, ['owner', 'manager', 'staff', 'viewer']);
  const requireWrite = createRequireBusinessAccess(store, ['owner', 'manager', 'staff']);

  router.get(
    '/orders',
    requireServiceOrAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const status = typeof req.query.status === 'string' ? req.query.status : undefined;
        const limit = req.query.limit ? Number(req.query.limit) : 50;
        const orders = await store.listOrders(businessId, { status, limit });
        res.json({
          success: true,
          message: 'Orders fetched',
          data: orders.map(serializeOrder),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/orders/:orderId',
    requireServiceOrAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const order = await store.getOrder(
          String(req.params.businessId),
          String(req.params.orderId)
        );
        if (!order) {
          throw new AppError(404, 'NOT_FOUND', 'Order not found');
        }
        res.json({
          success: true,
          message: 'Order fetched',
          data: serializeOrder(order),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/orders/quote',
    requireServiceOrAuth,
    requireWrite,
    validateBody(quoteSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof quoteSchema>;
        const catalogue = await store.listProducts(businessId, { activeOnly: true });

        const quoteItems: QuoteRecord['items'] = [];
        const clarifications: QuoteRecord['clarificationsRequired'] = [];
        let subtotalPaise = 0;

        for (const reqItem of body.items) {
          let matched = reqItem.productId
            ? catalogue.find((p) => p.id === reqItem.productId)
            : undefined;

          if (!matched && reqItem.query) {
            const q = reqItem.query.toLowerCase();
            const hits = catalogue.filter(
              (p) =>
                p.name.toLowerCase().includes(q) ||
                (p.searchAliases && p.searchAliases.some((a) => a.toLowerCase().includes(q)))
            );
            if (hits.length === 1) {
              matched = hits[0];
            } else if (hits.length > 1) {
              clarifications.push({
                query: reqItem.query,
                reason: 'ambiguous',
                message: `Multiple matches found for "${reqItem.query}". Please choose one.`,
                options: hits.slice(0, 5).map((h) => ({ productId: h.id, name: h.name })),
              });
              continue;
            } else {
              clarifications.push({
                query: reqItem.query,
                reason: 'not_found',
                message: `No product found matching "${reqItem.query}".`,
              });
              continue;
            }
          }

          if (!matched) {
            clarifications.push({
              reason: 'not_found',
              message: 'Product not found in active catalogue.',
            });
            continue;
          }

          let variantId: string | null = reqItem.variantId || null;
          let size: string | null = null;
          let colour: string | null = null;
          let unitPricePaise = matched.pricePaise;
          let availableStock = matched.stock;

          if (matched.variants && matched.variants.length > 0) {
            if (!variantId) {
              clarifications.push({
                productId: matched.id,
                reason: 'missing_variant',
                message: `Please select size and colour for ${matched.name}.`,
                options: matched.variants.map((v) => ({
                  productId: matched.id,
                  name: matched.name,
                  variantId: v.id,
                  size: v.size,
                  colour: v.colour,
                })),
              });
              continue;
            }
            const variant = matched.variants.find((v) => v.id === variantId);
            if (!variant) {
              clarifications.push({
                productId: matched.id,
                reason: 'missing_variant',
                message: `Selected variant not found for ${matched.name}.`,
              });
              continue;
            }
            size = variant.size;
            colour = variant.colour;
            unitPricePaise = variant.pricePaise ?? matched.pricePaise;
            availableStock = variant.stock;
          }

          const inStock = availableStock >= reqItem.quantity;
          if (!inStock) {
            clarifications.push({
              productId: matched.id,
              reason: 'out_of_stock',
              message: `Only ${availableStock} ${matched.unit} of ${matched.name} available.`,
            });
          }

          const lineTotalPaise = unitPricePaise * reqItem.quantity;
          subtotalPaise += lineTotalPaise;
          quoteItems.push({
            productId: matched.id,
            productName: matched.name,
            variantId,
            size,
            colour,
            quantity: reqItem.quantity,
            unit: matched.unit,
            unitPricePaise,
            lineTotalPaise,
            availableStock,
            inStock,
          });
        }

        const quote = await store.createQuote({
          id: `qt-${crypto.randomUUID().slice(0, 10)}`,
          businessId,
          channel: body.channel,
          customerPhone: body.customer?.phone || '',
          customerName: body.customer?.name || 'Walk-in Customer',
          items: quoteItems,
          subtotalPaise,
          totalPaise: subtotalPaise,
          clarificationsRequired: clarifications,
          status: 'open',
          validUntil: new Date(Date.now() + 30 * 60_000).toISOString(),
        });

        res.json({
          success: true,
          message: 'Quote calculated from verified catalogue',
          data: quote,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/orders',
    requireServiceOrAuth,
    requireWrite,
    validateBody(commitOrderSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const business = await store.getBusinessById(businessId);
        if (!business) {
          throw new AppError(404, 'NOT_FOUND', 'Business not found');
        }

        const body = req.body as z.infer<typeof commitOrderSchema>;
        const orderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
        const prefix =
          business.businessType === 'clothing'
            ? 'VST'
            : business.businessType === 'stationery'
            ? 'VPK'
            : 'SGS';
        const billNo = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;

        let committed: SaleOrderRecord;
        if ('quoteId' in body) {
          committed = await store.commitQuoteOrder({
            businessId,
            quoteId: body.quoteId,
            orderId,
            billNo,
            idempotencyKey: body.idempotencyKey,
            fulfilmentMethod: body.fulfilment?.method || 'pickup',
            fulfilmentAddress: body.fulfilment?.address || null,
          });
        } else {
          const discountPaise =
            body.discountPaise !== undefined
              ? body.discountPaise
              : Math.round((body.discount || 0) * 100);

          committed = await store.commitPosSale({
            businessId,
            orderId,
            billNo,
            customerName: body.customerName || 'Walk-in Customer',
            customerPhone: body.customerPhone || '-',
            paymentMethod: body.paymentMethod,
            discountPaise,
            items: body.items,
            idempotencyKey: body.idempotencyKey || null,
          });
        }

        if (req.auth?.userId) {
          await store.logAuditEvent({
            id: `aud-${crypto.randomUUID().slice(0, 10)}`,
            businessId,
            actorUserId: req.auth.userId,
            action: 'order.commit',
            entityType: 'order',
            entityId: committed.id,
            metadataJson: { totalPaise: committed.totalPaise, channel: committed.channel },
          });
        }

        res.status(201).json({
          success: true,
          message: 'Order committed successfully',
          data: serializeOrder(committed),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/customers/find-or-create',
    requireServiceOrAuth,
    requireWrite,
    validateBody(findOrCreateCustomerSchema),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as z.infer<typeof findOrCreateCustomerSchema>;
        const result = await store.findOrCreateCustomer(
          String(req.params.businessId),
          body.phoneE164,
          body.name,
          body.source
        );
        res.status(result.isNew ? 201 : 200).json({
          success: true,
          message: result.isNew ? 'Customer created' : 'Customer found',
          data: result,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

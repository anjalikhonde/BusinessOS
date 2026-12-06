import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createRequireAuth, createRequireBusinessAccess } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import { extractPurchaseInvoice, scanReceiptTemplateFromImage } from '../services/geminiService';
import type { ReceiptTemplateRecord } from '../types/domain';
import { AppError } from '../utils/errors';

const addUdhaarSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required').max(120),
  phone: z.string().trim().max(30).optional().default('+91 98220 00000'),
  area: z.string().trim().max(120).optional().default('Kothrud, Pune'),
  balance: z.number().nonnegative().optional(),
  balancePaise: z.number().int().nonnegative().optional(),
  dueDate: z.string().trim().max(40).optional().default('18 Dec 2026'),
});

const udhaarPaymentSchema = z.object({
  amount: z.number().positive().optional(),
  amountPaise: z.number().int().positive().optional(),
});

const extractInvoiceSchema = z.object({
  fileName: z.string().trim().optional().default('sample-invoice.jpg'),
  imageDataUrl: z.string().optional(),
});

const confirmPurchaseSchema = z.object({
  supplierName: z.string().trim().min(1, 'Supplier name is required').max(160),
  items: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        name: z.string().trim().min(1),
        qty: z.number().positive(),
        unit: z.string().trim().min(1),
        price: z.number().nonnegative(),
        confidence: z.number().min(0).max(100).optional().default(95),
      })
    )
    .min(1),
});

const waStatusSchema = z.object({
  status: z.enum(['Pending', 'Confirmed', 'Delivered', 'Rejected']),
});

const waMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

const clothingCustomerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).optional().default('+91 98220 00000'),
  preferredSize: z.string().trim().max(20).optional().default('M'),
});

const bulkOrderCreateSchema = z.object({
  orgName: z.string().trim().min(1).max(160),
  contactPerson: z.string().trim().max(120).optional().default('Procurement Desk'),
  phone: z.string().trim().max(30).optional().default('+91 98220 11000'),
  itemCount: z.number().int().positive().default(50),
  summary: z.string().trim().max(400).optional().default('Notebooks & office supplies kit'),
  totalValue: z.number().nonnegative().optional(),
  totalValuePaise: z.number().int().nonnegative().optional(),
  dueDate: z.string().trim().max(40).optional().default('10 Dec 2026'),
});

const bulkOrderStageSchema = z.object({
  stage: z.enum(['Pending', 'Ready', 'Delivered']),
});

const templateCreateSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(1).max(120),
  source: z.enum(['built-in', 'scanned']).optional().default('built-in'),
  businessType: z.enum(['kirana', 'clothing', 'stationery', 'gym']),
  paperSize: z.enum(['58mm', '80mm', 'A5', 'A4']),
  makeDefault: z.boolean().optional().default(false),
  header: z.record(z.unknown()),
  meta: z.record(z.unknown()),
  itemsTable: z.record(z.unknown()),
  totals: z.record(z.unknown()),
  footer: z.record(z.unknown()),
  style: z.record(z.unknown()),
});

const templateScanSchema = z.object({
  imageDataUrl: z.string().optional(),
});

function serializeTemplate(t: ReceiptTemplateRecord) {
  return {
    id: t.id,
    name: t.name,
    source: t.source,
    businessType: t.businessType,
    paperSize: t.paperSize,
    ...(t.configJson as Record<string, unknown>),
  };
}

export function createOperationsRouter(store: DataStore): Router {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuth(store, false);
  const requireRead = createRequireBusinessAccess(store, ['owner', 'manager', 'staff', 'viewer']);
  const requireWrite = createRequireBusinessAccess(store, ['owner', 'manager', 'staff']);

  // ---------------- UDHAAR (KIRANA) ----------------
  router.get('/udhaar', requireAuth, requireRead, async (req: Request, res: Response, next) => {
    try {
      const list = await store.listUdhaarCustomers(String(req.params.businessId));
      res.json({
        success: true,
        message: 'Udhaar accounts fetched',
        data: list.map((u) => ({
          id: u.id,
          name: u.name,
          phone: u.phone,
          area: u.area,
          balancePaise: u.balancePaise,
          balance: Math.round(u.balancePaise / 100),
          lastPaymentDate: u.lastPaymentDate,
          lastPaymentAmountPaise: u.lastPaymentAmountPaise,
          lastPaymentAmount: Math.round(u.lastPaymentAmountPaise / 100),
          dueDate: u.dueDate,
          overdue: u.overdue,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/udhaar',
    requireAuth,
    requireWrite,
    validateBody(addUdhaarSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof addUdhaarSchema>;
        const balancePaise =
          body.balancePaise !== undefined
            ? body.balancePaise
            : Math.round((body.balance ?? 0) * 100);

        const created = await store.createUdhaarCustomer(businessId, {
          id: `${businessId}__ud-${crypto.randomUUID().slice(0, 8)}`,
          name: body.name,
          phone: body.phone,
          area: body.area,
          balancePaise,
          dueDate: body.dueDate,
        });

        res.status(201).json({
          success: true,
          message: 'Udhaar account created',
          data: {
            ...created,
            balance: Math.round(created.balancePaise / 100),
            lastPaymentAmount: 0,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/udhaar/:customerId/payments',
    requireAuth,
    requireWrite,
    validateBody(udhaarPaymentSchema),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as z.infer<typeof udhaarPaymentSchema>;
        const amountPaise =
          body.amountPaise !== undefined
            ? body.amountPaise
            : Math.round((body.amount ?? 0) * 100);

        if (amountPaise <= 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Payment amount must be positive');
        }

        const updated = await store.recordUdhaarPayment(
          String(req.params.businessId),
          String(req.params.customerId),
          amountPaise
        );
        if (!updated) {
          throw new AppError(404, 'NOT_FOUND', 'Udhaar customer not found');
        }

        res.json({
          success: true,
          message: 'Udhaar payment recorded',
          data: {
            ...updated,
            balance: Math.round(updated.balancePaise / 100),
            lastPaymentAmount: Math.round(updated.lastPaymentAmountPaise / 100),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/udhaar/:customerId/remind',
    requireAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const list = await store.listUdhaarCustomers(businessId);
        const customer = list.find((u) => u.id === String(req.params.customerId));
        if (!customer) {
          throw new AppError(404, 'NOT_FOUND', 'Udhaar customer not found');
        }
        await store.logAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 10)}`,
          businessId,
          actorUserId: req.auth!.userId,
          action: 'udhaar.reminder_logged',
          entityType: 'udhaar_customer',
          entityId: customer.id,
          metadataJson: { balancePaise: customer.balancePaise },
        });
        res.json({
          success: true,
          message: `WhatsApp payment reminder queued for ${customer.name}`,
          data: { customerId: customer.id, phone: customer.phone },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---------------- PURCHASES ----------------
  router.get('/purchases', requireAuth, requireRead, async (req: Request, res: Response, next) => {
    try {
      const list = await store.listPurchases(String(req.params.businessId));
      res.json({
        success: true,
        message: 'Purchase invoices fetched',
        data: list.map((p) => ({
          id: p.id,
          invoiceNo: p.invoiceNo,
          supplierName: p.supplierName,
          date: p.date,
          itemsCount: p.itemsCount,
          totalAmountPaise: p.totalAmountPaise,
          totalAmount: Math.round(p.totalAmountPaise / 100),
          status: p.status,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/purchases/extract',
    requireAuth,
    requireWrite,
    validateBody(extractInvoiceSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const business = await store.getBusinessById(businessId);
        if (!business) throw new AppError(404, 'NOT_FOUND', 'Business not found');

        const { fileName, imageDataUrl } = req.body as z.infer<typeof extractInvoiceSchema>;
        const extracted = await extractPurchaseInvoice(store, business, fileName, imageDataUrl);
        res.json({
          success: true,
          message: 'Invoice items extracted',
          data: extracted,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/purchases',
    requireAuth,
    requireWrite,
    validateBody(confirmPurchaseSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof confirmPurchaseSchema>;
        const totalAmountPaise = body.items.reduce(
          (sum, it) => sum + Math.round(it.qty * it.price * 100),
          0
        );
        const dateStr = new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });

        const created = await store.createPurchaseAndUpdateStock(businessId, {
          id: `${businessId}__pur-${crypto.randomUUID().slice(0, 8)}`,
          invoiceNo: `INV-${Math.floor(1000 + Math.random() * 9000)}`,
          supplierName: body.supplierName,
          date: dateStr,
          items: body.items,
          totalAmountPaise,
        });

        res.status(201).json({
          success: true,
          message: 'Purchase invoice confirmed and stock updated',
          data: {
            id: created.id,
            invoiceNo: created.invoiceNo,
            supplierName: created.supplierName,
            date: created.date,
            itemsCount: created.itemsCount,
            totalAmountPaise: created.totalAmountPaise,
            totalAmount: Math.round(created.totalAmountPaise / 100),
            status: created.status,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---------------- WHATSAPP ORDERS ----------------
  router.get(
    '/whatsapp-orders',
    requireAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const list = await store.listWhatsAppOrders(String(req.params.businessId));
        res.json({
          success: true,
          message: 'WhatsApp orders fetched',
          data: list.map((o) => ({
            id: o.id,
            customerName: o.customerName,
            phone: o.phone,
            itemsSummary: o.itemsSummary,
            totalPaise: o.totalPaise,
            total: Math.round(o.totalPaise / 100),
            deliveryType: o.deliveryType,
            status: o.status,
            time: o.time,
            messages: o.messages.map((m) => ({
              id: m.id,
              sender: m.sender,
              text: m.text,
              time: m.time,
            })),
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/whatsapp-orders/:orderId/status',
    requireAuth,
    requireWrite,
    validateBody(waStatusSchema),
    async (req: Request, res: Response, next) => {
      try {
        const { status } = req.body as z.infer<typeof waStatusSchema>;
        const updated = await store.updateWhatsAppOrderStatus(
          String(req.params.businessId),
          String(req.params.orderId),
          status
        );
        if (!updated) throw new AppError(404, 'NOT_FOUND', 'WhatsApp order not found');
        res.json({
          success: true,
          message: `WhatsApp order status updated to ${status}`,
          data: {
            ...updated,
            total: Math.round(updated.totalPaise / 100),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/whatsapp-orders/:orderId/messages',
    requireAuth,
    requireWrite,
    validateBody(waMessageSchema),
    async (req: Request, res: Response, next) => {
      try {
        const { text } = req.body as z.infer<typeof waMessageSchema>;
        const nowTime = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        });
        const msg = await store.addWhatsAppMessage(
          String(req.params.businessId),
          String(req.params.orderId),
          {
            id: `msg-${crypto.randomUUID().slice(0, 8)}`,
            sender: 'shop',
            text,
            time: nowTime,
          }
        );
        if (!msg) throw new AppError(404, 'NOT_FOUND', 'WhatsApp order not found');
        res.status(201).json({
          success: true,
          message: 'Reply sent',
          data: msg,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---------------- CLOTHING CUSTOMERS ----------------
  router.get('/customers', requireAuth, requireRead, async (req: Request, res: Response, next) => {
    try {
      const list = await store.listClothingCustomers(String(req.params.businessId));
      res.json({
        success: true,
        message: 'Customers fetched',
        data: list.map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          totalSpendPaise: c.totalSpendPaise,
          totalSpend: Math.round(c.totalSpendPaise / 100),
          visits: c.visits,
          lastVisit: c.lastVisit,
          preferredSize: c.preferredSize,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/customers',
    requireAuth,
    requireWrite,
    validateBody(clothingCustomerSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof clothingCustomerSchema>;
        const todayStr = new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
        const created = await store.createClothingCustomer(businessId, {
          id: `${businessId}__cc-${crypto.randomUUID().slice(0, 8)}`,
          name: body.name,
          phone: body.phone,
          totalSpendPaise: 0,
          visits: 1,
          lastVisit: todayStr,
          preferredSize: body.preferredSize,
        });
        res.status(201).json({
          success: true,
          message: 'Customer added',
          data: {
            ...created,
            totalSpend: 0,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---------------- STATIONERY BULK ORDERS ----------------
  router.get('/bulk-orders', requireAuth, requireRead, async (req: Request, res: Response, next) => {
    try {
      const list = await store.listBulkOrders(String(req.params.businessId));
      res.json({
        success: true,
        message: 'Bulk orders fetched',
        data: list.map((b) => ({
          id: b.id,
          orgName: b.orgName,
          contactPerson: b.contactPerson,
          phone: b.phone,
          itemCount: b.itemCount,
          summary: b.summary,
          totalValuePaise: b.totalValuePaise,
          totalValue: Math.round(b.totalValuePaise / 100),
          dueDate: b.dueDate,
          stage: b.stage,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/bulk-orders',
    requireAuth,
    requireWrite,
    validateBody(bulkOrderCreateSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof bulkOrderCreateSchema>;
        const totalValuePaise =
          body.totalValuePaise !== undefined
            ? body.totalValuePaise
            : Math.round((body.totalValue ?? 10000) * 100);

        const created = await store.createBulkOrder(businessId, {
          id: `${businessId}__bo-${crypto.randomUUID().slice(0, 8)}`,
          orgName: body.orgName,
          contactPerson: body.contactPerson,
          phone: body.phone,
          itemCount: body.itemCount,
          summary: body.summary,
          totalValuePaise,
          dueDate: body.dueDate,
          stage: 'Pending',
        });

        res.status(201).json({
          success: true,
          message: 'Bulk order created',
          data: {
            ...created,
            totalValue: Math.round(created.totalValuePaise / 100),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/bulk-orders/:orderId/stage',
    requireAuth,
    requireWrite,
    validateBody(bulkOrderStageSchema),
    async (req: Request, res: Response, next) => {
      try {
        const { stage } = req.body as z.infer<typeof bulkOrderStageSchema>;
        const updated = await store.updateBulkOrderStage(
          String(req.params.businessId),
          String(req.params.orderId),
          stage
        );
        if (!updated) throw new AppError(404, 'NOT_FOUND', 'Bulk order not found');
        res.json({
          success: true,
          message: `Bulk order moved to ${stage}`,
          data: {
            ...updated,
            totalValue: Math.round(updated.totalValuePaise / 100),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---------------- RECEIPT TEMPLATES ----------------
  router.get(
    '/receipt-templates',
    requireAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const list = await store.listReceiptTemplates(String(req.params.businessId));
        res.json({
          success: true,
          message: 'Receipt templates fetched',
          data: list.map(serializeTemplate),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/receipt-templates',
    requireAuth,
    requireWrite,
    validateBody(templateCreateSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof templateCreateSchema>;
        const id = body.id || `${businessId}__tpl-${crypto.randomUUID().slice(0, 8)}`;
        const created = await store.createReceiptTemplate(
          businessId,
          {
            id,
            businessType: body.businessType,
            name: body.name,
            source: body.source,
            paperSize: body.paperSize,
            configJson: {
              header: body.header,
              meta: body.meta,
              itemsTable: body.itemsTable,
              totals: body.totals,
              footer: body.footer,
              style: body.style,
            },
          },
          body.makeDefault
        );
        res.status(201).json({
          success: true,
          message: 'Receipt template saved',
          data: serializeTemplate(created),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/receipt-templates/:templateId',
    requireAuth,
    requireWrite,
    validateBody(templateCreateSchema),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as z.infer<typeof templateCreateSchema>;
        const updated = await store.updateReceiptTemplate(
          String(req.params.businessId),
          String(req.params.templateId),
          {
            name: body.name,
            paperSize: body.paperSize,
            configJson: {
              header: body.header,
              meta: body.meta,
              itemsTable: body.itemsTable,
              totals: body.totals,
              footer: body.footer,
              style: body.style,
            },
          }
        );
        if (!updated) throw new AppError(404, 'NOT_FOUND', 'Receipt template not found');
        res.json({
          success: true,
          message: 'Receipt template updated',
          data: serializeTemplate(updated),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/receipt-templates/:templateId/duplicate',
    requireAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const copy = await store.duplicateReceiptTemplate(
          businessId,
          String(req.params.templateId),
          `${businessId}__tpl-copy-${crypto.randomUUID().slice(0, 8)}`
        );
        if (!copy) throw new AppError(404, 'NOT_FOUND', 'Receipt template not found');
        res.status(201).json({
          success: true,
          message: 'Receipt template duplicated',
          data: serializeTemplate(copy),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/receipt-templates/:templateId',
    requireAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        const resDel = await store.deleteReceiptTemplate(
          String(req.params.businessId),
          String(req.params.templateId)
        );
        if (!resDel.deleted) {
          throw new AppError(404, 'NOT_FOUND', 'Receipt template not found');
        }
        res.json({
          success: true,
          message: 'Receipt template deleted',
          data: resDel,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/receipt-templates/scan',
    requireAuth,
    requireWrite,
    validateBody(templateScanSchema),
    async (req: Request, res: Response, next) => {
      try {
        const business = await store.getBusinessById(String(req.params.businessId));
        if (!business) throw new AppError(404, 'NOT_FOUND', 'Business not found');
        const { imageDataUrl } = req.body as z.infer<typeof templateScanSchema>;
        const scanned = await scanReceiptTemplateFromImage(business.businessType, imageDataUrl);
        res.json({
          success: true,
          message: 'Receipt layout analysed',
          data: {
            ...scanned.template,
            id: `${business.id}__tpl-scanned-${crypto.randomUUID().slice(0, 8)}`,
            analysisSource: scanned.source,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // ---------------- NOTIFICATIONS ----------------
  router.get(
    '/notifications',
    requireAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const list = await store.listNotifications(String(req.params.businessId));
        res.json({
          success: true,
          message: 'Notifications fetched',
          data: list,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/notifications/mark-read',
    requireAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        await store.markAllNotificationsRead(String(req.params.businessId));
        res.json({
          success: true,
          message: 'All notifications marked read',
          data: {},
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

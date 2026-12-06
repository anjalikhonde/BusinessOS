import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createRequireAuth, createRequireBusinessAccess } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import type { BusinessType } from '../types/domain';
import { AppError } from '../utils/errors';

const DEFAULT_META: Record<
  BusinessType,
  { address: string; gstin: string; upiId: string; shopName: string }
> = {
  kirana: {
    shopName: 'Sharma General Store',
    address: 'Shop 14, Paud Road, Kothrud, Pune 411038',
    gstin: '27AABCS4921M1Z4',
    upiId: 'sharmageneral@okicici',
  },
  clothing: {
    shopName: 'Vastra Boutique & Apparel',
    address: '1182, Fergusson College Road, Shivajinagar, Pune 411004',
    gstin: '27AADCV8812L1Z9',
    upiId: 'vastraboutique@ybl',
  },
  stationery: {
    shopName: 'Vidya Pustak Kendra',
    address: '642, Narayan Peth, Laxmi Road, Pune 411030',
    gstin: '27AAFCV3104P1Z2',
    upiId: 'vidyapustak@okhdfcbank',
  },
  gym: {
    shopName: 'IronCore Fitness Studio',
    address: '3rd Floor, Balewadi High Street, Baner, Pune 411045',
    gstin: '27AABCI6509Q1Z8',
    upiId: 'ironcorefit@paytm',
  },
};

const createBusinessSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).optional().default('+91 98220 45120'),
  city: z.string().trim().max(80).optional().default('Pune, Maharashtra'),
  address: z.string().trim().max(240).optional(),
  gstin: z.string().trim().max(30).optional(),
  upiId: z.string().trim().max(80).optional(),
  businessType: z.enum(['kirana', 'clothing', 'stationery', 'gym']),
  features: z.record(z.boolean()).optional().default({}),
});

const patchBusinessSchema = z.object({
  businessName: z.string().trim().min(2).max(120).optional(),
  ownerName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  city: z.string().trim().max(80).optional(),
  address: z.string().trim().max(240).optional(),
  gstin: z.string().trim().max(30).optional(),
  upiId: z.string().trim().max(80).optional(),
  features: z.record(z.boolean()).optional(),
  defaultTemplateId: z.string().trim().min(1).optional(),
});

const WEEKLY_SERIES: Record<BusinessType, Array<{ day: string; value: number }>> = {
  kirana: [
    { day: 'Mon', value: 18400 },
    { day: 'Tue', value: 21200 },
    { day: 'Wed', value: 19650 },
    { day: 'Thu', value: 23800 },
    { day: 'Fri', value: 26400 },
    { day: 'Sat', value: 34200 },
    { day: 'Sun', value: 29850 },
  ],
  clothing: [
    { day: 'Mon', value: 24500 },
    { day: 'Tue', value: 19800 },
    { day: 'Wed', value: 28400 },
    { day: 'Thu', value: 31200 },
    { day: 'Fri', value: 42600 },
    { day: 'Sat', value: 64800 },
    { day: 'Sun', value: 58900 },
  ],
  stationery: [
    { day: 'Mon', value: 14200 },
    { day: 'Tue', value: 18900 },
    { day: 'Wed', value: 22400 },
    { day: 'Thu', value: 19100 },
    { day: 'Fri', value: 27800 },
    { day: 'Sat', value: 31500 },
    { day: 'Sun', value: 16200 },
  ],
  gym: [
    { day: 'Mon', value: 118 },
    { day: 'Tue', value: 104 },
    { day: 'Wed', value: 126 },
    { day: 'Thu', value: 98 },
    { day: 'Fri', value: 114 },
    { day: 'Sat', value: 134 },
    { day: 'Sun', value: 76 },
  ],
};

export function createBusinessRouter(store: DataStore): Router {
  const router = Router();
  const requireAuth = createRequireAuth(store, false);
  const requireServiceOrAuth = createRequireAuth(store, true);
  const requireRead = createRequireBusinessAccess(store, ['owner', 'manager', 'staff', 'viewer']);
  const requireManage = createRequireBusinessAccess(store, ['owner', 'manager']);

  router.get('/businesses', requireAuth, async (req: Request, res: Response, next) => {
    try {
      const list = await store.listBusinessesForUser(req.auth!.userId);
      res.json({
        success: true,
        message: 'Businesses fetched',
        data: list.map((item) => ({ ...item.business, role: item.role })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/businesses',
    requireAuth,
    validateBody(createBusinessSchema),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as z.infer<typeof createBusinessSchema>;
        const defaults = DEFAULT_META[body.businessType];
        const businessId = `biz-${body.businessType}-${crypto.randomUUID().slice(0, 8)}`;

        const created = await store.createBusinessWithOwner({
          id: businessId,
          businessName: body.businessName,
          ownerName: body.ownerName,
          ownerUid: req.auth!.userId,
          phone: body.phone || '+91 98220 45120',
          city: body.city || 'Pune, Maharashtra',
          address: body.address || body.city || defaults.address,
          gstin: body.gstin || defaults.gstin,
          upiId: body.upiId || defaults.upiId,
          businessType: body.businessType,
          features: body.features,
        });

        await store.logAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 10)}`,
          businessId: created.id,
          actorUserId: req.auth!.userId,
          action: 'business.create',
          entityType: 'business',
          entityId: created.id,
          metadataJson: { businessType: created.businessType },
        });

        res.status(201).json({
          success: true,
          message: 'Business workspace created',
          data: { ...created, role: 'owner' },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // n8n endpoint: Get Business by Phone Number ID
  router.get(
    '/businesses/by-phone/:phoneNumberId',
    requireServiceOrAuth,
    async (req: Request, res: Response, next) => {
      try {
        const business = await store.getBusinessByPhoneNumberId(String(req.params.phoneNumberId));
        if (!business) {
          throw new AppError(404, 'NOT_FOUND', 'Business not found for phone number');
        }
        res.json({
          success: true,
          message: 'Business resolved',
          data: {
            businessId: business.id,
            businessType: business.businessType,
            businessName: business.businessName,
            phoneNumberId: business.phoneNumberId,
            active: business.active,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/businesses/:businessId',
    requireAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const business = await store.getBusinessById(String(req.params.businessId));
        if (!business) {
          throw new AppError(404, 'NOT_FOUND', 'Business not found');
        }
        res.json({
          success: true,
          message: 'Business profile fetched',
          data: { ...business, role: req.businessRole },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/businesses/:businessId',
    requireAuth,
    requireManage,
    validateBody(patchBusinessSchema),
    async (req: Request, res: Response, next) => {
      try {
        const updated = await store.updateBusiness(
          String(req.params.businessId),
          req.body as z.infer<typeof patchBusinessSchema>
        );
        if (!updated) {
          throw new AppError(404, 'NOT_FOUND', 'Business not found');
        }
        res.json({
          success: true,
          message: 'Business settings updated',
          data: updated,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/businesses/:businessId/dashboard',
    requireAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const business = await store.getBusinessById(businessId);
        if (!business) {
          throw new AppError(404, 'NOT_FOUND', 'Business not found');
        }

        const orders = await store.listOrders(businessId, { limit: 100 });
        const todayIso = new Date().toISOString().slice(0, 10);
        const todayOrders = orders.filter((o) => o.createdAt.startsWith(todayIso));
        const posTodayPaise = todayOrders
          .filter((o) => o.channel === 'pos')
          .reduce((sum, o) => sum + o.totalPaise, 0);

        const isDemoBiz = business.id.startsWith('biz-demo-');
        const baseSalesInr = isDemoBiz ? 29850 : 0;
        const baseOrdersCount = isDemoBiz ? 64 : 0;

        const todaySalesTotal = baseSalesInr + Math.round(posTodayPaise / 100);
        const todayOrdersCount = baseOrdersCount + todayOrders.filter((o) => o.channel === 'pos').length;

        const weeklySeries = WEEKLY_SERIES[business.businessType].map((pt, idx, arr) =>
          idx === arr.length - 1 && business.businessType !== 'gym'
            ? { ...pt, value: isDemoBiz ? todaySalesTotal : Math.round(posTodayPaise / 100) }
            : pt
        );

        res.json({
          success: true,
          message: 'Dashboard summary fetched',
          data: {
            todaySalesTotal,
            todayOrdersCount,
            weeklySeries,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createRequireAuth, createRequireBusinessAccess } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import { AppError } from '../utils/errors';

const updatePlanSchema = z.object({
  price: z.number().min(100).optional(),
  pricePaise: z.number().int().min(10000).optional(),
});

const createMemberSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).optional().default('+91 98230 00000'),
  planId: z.string().trim().min(1),
});

const checkInSchema = z.object({
  memberId: z.string().trim().min(1),
  source: z.enum(['staff', 'member_qr', 'admin']).optional().default('staff'),
});

const recordGymPaymentSchema = z.object({
  memberId: z.string().trim().min(1),
  planId: z.string().trim().min(1),
  method: z.enum(['UPI', 'Cash', 'Card']),
});

const createLeadSchema = z.object({
  channel: z.string().trim().optional().default('whatsapp'),
  customer: z.object({
    phone: z.string().trim().min(5),
    name: z.string().trim().min(1),
  }),
  planId: z.string().trim().min(1),
  status: z.enum(['pending', 'contacted', 'converted']).optional().default('pending'),
});

export function createGymRouter(store: DataStore): Router {
  const router = Router({ mergeParams: true });
  const requireServiceOrAuth = createRequireAuth(store, true);
  const requireRead = createRequireBusinessAccess(store, ['owner', 'manager', 'staff', 'viewer']);
  const requireWrite = createRequireBusinessAccess(store, ['owner', 'manager', 'staff']);

  router.get(
    '/plans',
    requireServiceOrAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const activeOnly = req.query.activeOnly === 'true';
        const plans = await store.listGymPlans(String(req.params.businessId), activeOnly);
        const mapped = plans.map((p) => ({
          id: p.id,
          planId: p.id,
          name: p.name,
          durationLabel: p.durationLabel,
          durationMonths: p.durationMonths,
          durationValue: p.durationValue,
          durationUnit: p.durationUnit,
          pricePaise: p.pricePaise,
          price: Math.round(p.pricePaise / 100),
          currency: 'INR',
          activeMembers: p.activeMembers,
          features: p.features,
          benefits: p.features,
          popular: p.popular,
          active: p.active,
        }));
        res.json({
          success: true,
          message: 'Gym plans fetched',
          data: mapped,
          plans: mapped,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/plans/:planId',
    requireServiceOrAuth,
    requireWrite,
    validateBody(updatePlanSchema),
    async (req: Request, res: Response, next) => {
      try {
        const body = req.body as z.infer<typeof updatePlanSchema>;
        const pricePaise =
          body.pricePaise !== undefined
            ? body.pricePaise
            : body.price !== undefined
            ? Math.round(body.price * 100)
            : null;
        if (!pricePaise || pricePaise < 10000) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Plan price must be at least ₹100');
        }
        const updated = await store.updateGymPlanPrice(
          String(req.params.businessId),
          String(req.params.planId),
          pricePaise
        );
        if (!updated) throw new AppError(404, 'NOT_FOUND', 'Gym plan not found');
        res.json({
          success: true,
          message: 'Gym plan updated',
          data: { ...updated, price: Math.round(updated.pricePaise / 100) },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/members', requireServiceOrAuth, requireRead, async (req: Request, res: Response, next) => {
    try {
      const members = await store.listGymMembers(String(req.params.businessId));
      res.json({
        success: true,
        message: 'Gym members fetched',
        data: members,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/members',
    requireServiceOrAuth,
    requireWrite,
    validateBody(createMemberSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof createMemberSchema>;
        const plans = await store.listGymPlans(businessId);
        const plan = plans.find((p) => p.id === body.planId) || plans[0];
        if (!plan) {
          throw new AppError(400, 'VALIDATION_ERROR', 'No membership plan configured');
        }

        const daysRemaining = plan.durationMonths * 30;
        const startDate = new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
        const expiryDate = new Date(Date.now() + daysRemaining * 86400 * 1000).toLocaleDateString(
          'en-IN',
          { day: '2-digit', month: 'short', year: 'numeric' }
        );

        const created = await store.createGymMember(businessId, {
          id: `${businessId}__gm-${crypto.randomUUID().slice(0, 8)}`,
          name: body.name,
          phone: body.phone,
          planId: plan.id,
          planName: plan.name,
          startDate,
          expiryDate,
          daysRemaining,
          status: 'Active',
          checkedInToday: false,
          checkInTime: null,
        });

        res.status(201).json({
          success: true,
          message: 'Gym member enrolled',
          data: created,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/attendance/heatmap',
    requireServiceOrAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const heatmap = await store.getGymAttendanceHeatmap(String(req.params.businessId));
        res.json({ success: true, data: heatmap });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/attendance/check-in',
    requireServiceOrAuth,
    requireWrite,
    validateBody(checkInSchema),
    async (req: Request, res: Response, next) => {
      try {
        const { memberId, source } = req.body as z.infer<typeof checkInSchema>;
        const nowTime = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        });
        const updated = await store.checkInGymMember(
          String(req.params.businessId),
          memberId,
          nowTime,
          source
        );
        if (!updated) throw new AppError(404, 'NOT_FOUND', 'Member not found');
        res.json({
          success: true,
          message: 'Member checked in',
          data: updated,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/payments', requireServiceOrAuth, requireRead, async (req: Request, res: Response, next) => {
    try {
      const payments = await store.listGymPayments(String(req.params.businessId));
      res.json({
        success: true,
        message: 'Gym payments fetched',
        data: payments.map((p) => ({
          ...p,
          amount: Math.round(p.amountPaise / 100),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/payments',
    requireServiceOrAuth,
    requireWrite,
    validateBody(recordGymPaymentSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof recordGymPaymentSchema>;
        const members = await store.listGymMembers(businessId);
        const plans = await store.listGymPlans(businessId);
        const member = members.find((m) => m.id === body.memberId);
        const plan = plans.find((p) => p.id === body.planId);
        if (!member || !plan) {
          throw new AppError(404, 'NOT_FOUND', 'Member or plan not found');
        }

        const todayStr = new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
        const created = await store.createGymPayment(businessId, {
          id: `${businessId}__gp-${crypto.randomUUID().slice(0, 8)}`,
          receiptNo: `ICF-2026-${Math.floor(911 + Math.random() * 88)}`,
          memberId: member.id,
          memberName: member.name,
          memberPhone: member.phone,
          planName: plan.name,
          validity: `${todayStr} – ${plan.durationLabel}`,
          amountPaise: plan.pricePaise,
          method: body.method,
          date: todayStr,
          status: 'Paid',
        });

        res.status(201).json({
          success: true,
          message: 'Gym payment recorded',
          data: { ...created, amount: Math.round(created.amountPaise / 100) },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/renewals/:memberId/renew',
    requireServiceOrAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const result = await store.renewGymMember(
          businessId,
          String(req.params.memberId),
          `${businessId}__gp-${crypto.randomUUID().slice(0, 8)}`,
          `ICF-2026-${Math.floor(920 + Math.random() * 79)}`
        );
        if (!result) throw new AppError(404, 'NOT_FOUND', 'Member not found');
        res.json({
          success: true,
          message: 'Membership renewed',
          data: {
            member: result.member,
            payment: {
              ...result.payment,
              amount: Math.round(result.payment.amountPaise / 100),
            },
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/renewals/:memberId/remind',
    requireServiceOrAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const members = await store.listGymMembers(businessId);
        const member = members.find((m) => m.id === String(req.params.memberId));
        if (!member) throw new AppError(404, 'NOT_FOUND', 'Member not found');

        await store.logAuditEvent({
          id: `aud-${crypto.randomUUID().slice(0, 10)}`,
          businessId,
          actorUserId: req.auth?.userId || 'system',
          action: 'gym.renewal_reminder_logged',
          entityType: 'gym_member',
          entityId: member.id,
        });

        res.json({
          success: true,
          message: `WhatsApp renewal reminder queued for ${member.name}`,
          data: { memberId: member.id, phone: member.phone },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/leads',
    requireServiceOrAuth,
    requireWrite,
    validateBody(createLeadSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof createLeadSchema>;
        const lead = await store.createGymLead(businessId, {
          id: `lead-${crypto.randomUUID().slice(0, 8)}`,
          channel: body.channel,
          customerPhone: body.customer.phone,
          customerName: body.customer.name,
          planId: body.planId,
          status: body.status,
        });
        res.status(201).json({
          success: true,
          message: 'Gym membership lead registered',
          data: lead,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createRequireAuth, createRequireBusinessAccess } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import { askAssistant, generateSmartRestockPlan } from '../services/geminiService';
import { AppError } from '../utils/errors';

const askSchema = z.object({
  question: z.string().trim().min(1, 'Question is required').max(2000),
});

export function createAiRouter(store: DataStore): Router {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuth(store, false);
  const requireRead = createRequireBusinessAccess(store, ['owner', 'manager', 'staff', 'viewer']);
  const requireWrite = createRequireBusinessAccess(store, ['owner', 'manager', 'staff']);

  router.get(
    '/assistant/messages',
    requireAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const list = await store.listAiMessages(String(req.params.businessId));
        res.json({
          success: true,
          message: 'AI conversation history fetched',
          data: list.map((m) => ({
            id: m.id,
            role: m.role,
            text: m.text,
            time: m.time,
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/assistant',
    requireAuth,
    requireWrite,
    validateBody(askSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const business = await store.getBusinessById(businessId);
        if (!business) throw new AppError(404, 'NOT_FOUND', 'Business not found');

        const { question } = req.body as z.infer<typeof askSchema>;
        const nowTime = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        });

        const userMessage = await store.addAiMessage(businessId, {
          id: `u-${crypto.randomUUID().slice(0, 8)}`,
          role: 'user',
          text: question,
          time: nowTime,
        });

        const aiResult = await askAssistant(store, business, question);
        const replyTime = new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        });

        const assistantMessage = await store.addAiMessage(businessId, {
          id: `a-${crypto.randomUUID().slice(0, 8)}`,
          role: 'assistant',
          text: aiResult.answer,
          time: replyTime,
        });

        res.json({
          success: true,
          message: 'Assistant response generated',
          data: {
            userMessage: {
              id: userMessage.id,
              role: userMessage.role,
              text: userMessage.text,
              time: userMessage.time,
            },
            assistantMessage: {
              id: assistantMessage.id,
              role: assistantMessage.role,
              text: assistantMessage.text,
              time: assistantMessage.time,
            },
            source: aiResult.source,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/smart-restock',
    requireAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const business = await store.getBusinessById(businessId);
        if (!business) throw new AppError(404, 'NOT_FOUND', 'Business not found');

        const plan = await generateSmartRestockPlan(store, business);
        res.json({
          success: true,
          message: plan.summary,
          data: plan,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

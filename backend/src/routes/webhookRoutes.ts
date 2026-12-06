import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config/env';
import { createRequireAuth, createRequireBusinessAccess } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import { AppError } from '../utils/errors';

const conversationUpsertSchema = z.object({
  customerPhone: z.string().trim().min(5).max(40),
  conversationState: z.string().trim().min(1).max(60),
  intent: z.string().trim().nullable().optional().default(null),
  draftQuoteId: z.string().trim().nullable().optional().default(null),
  collectedItems: z.array(z.unknown()).optional().default([]),
  missingInformation: z.array(z.string()).optional().default([]),
  lastProcessedMessageId: z.string().trim().nullable().optional().default(null),
});

export function createWebhookAndConversationRouter(store: DataStore): Router {
  const router = Router();
  const requireServiceOrAuth = createRequireAuth(store, true);
  const requireRead = createRequireBusinessAccess(store, ['owner', 'manager', 'staff', 'viewer']);
  const requireWrite = createRequireBusinessAccess(store, ['owner', 'manager', 'staff']);

  // Meta WhatsApp Webhook verification challenge
  router.get('/webhooks/whatsapp', (req: Request, res: Response, next) => {
    try {
      const mode = req.query['hub.mode'];
      const token = req.query['hub.verify_token'];
      const challenge = req.query['hub.challenge'];

      if (!config.whatsappVerifyToken) {
        throw new AppError(503, 'INTERNAL_ERROR', 'WhatsApp webhook verification token is not configured');
      }

      if (mode === 'subscribe' && token === config.whatsappVerifyToken && typeof challenge === 'string') {
        res.status(200).send(challenge);
        return;
      }

      throw new AppError(403, 'FORBIDDEN', 'Webhook verification failed');
    } catch (err) {
      next(err);
    }
  });

  // Meta WhatsApp Webhook receiver with idempotency deduplication
  router.post('/webhooks/whatsapp', async (req: Request, res: Response, next) => {
    try {
      const body = req.body as {
        entry?: Array<{
          changes?: Array<{
            value?: {
              metadata?: { phone_number_id?: string };
              messages?: Array<{ id?: string; from?: string; text?: { body?: string } }>;
            };
          }>;
        }>;
      };

      const change = body?.entry?.[0]?.changes?.[0]?.value;
      const message = change?.messages?.[0];
      const eventId = message?.id;

      if (!eventId) {
        res.status(200).json({ success: true, message: 'Event acknowledged (no message id)', data: { deduplicated: false } });
        return;
      }

      const already = await store.isWebhookProcessed(eventId);
      if (already) {
        res.status(200).json({ success: true, message: 'Duplicate event ignored', data: { deduplicated: true, eventId } });
        return;
      }

      const phoneNumberId = change?.metadata?.phone_number_id;
      const business = phoneNumberId ? await store.getBusinessByPhoneNumberId(phoneNumberId) : null;

      await store.markWebhookProcessed(eventId, 'whatsapp', business?.id || null);

      res.status(200).json({
        success: true,
        message: 'Webhook event accepted',
        data: { deduplicated: false, eventId, businessId: business?.id || null },
      });
    } catch (err) {
      next(err);
    }
  });

  // n8n Conversation State contract endpoints
  router.get(
    '/businesses/:businessId/conversations/:customerPhone',
    requireServiceOrAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const customerPhone = decodeURIComponent(String(req.params.customerPhone));
        const state = await store.getConversationState(businessId, customerPhone);
        if (!state) {
          res.json({
            success: true,
            message: 'New conversation state initialized',
            data: {
              businessId,
              customerPhone,
              conversationState: 'IDLE',
              intent: null,
              draftQuoteId: null,
              collectedItems: [],
              missingInformation: [],
              lastProcessedMessageId: null,
              updatedAt: new Date().toISOString(),
            },
          });
          return;
        }
        res.json({
          success: true,
          message: 'Conversation state fetched',
          data: state,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  const handleUpsertConversation = async (req: Request, res: Response, next: (err?: unknown) => void) => {
    try {
      const businessId = String(req.params.businessId);
      const body = req.body as z.infer<typeof conversationUpsertSchema>;
      const updated = await store.upsertConversationState({
        businessId,
        customerPhone: body.customerPhone,
        conversationState: body.conversationState,
        intent: body.intent ?? null,
        draftQuoteId: body.draftQuoteId ?? null,
        collectedItems: body.collectedItems,
        missingInformation: body.missingInformation,
        lastProcessedMessageId: body.lastProcessedMessageId ?? null,
      });
      res.json({
        success: true,
        message: 'Conversation state saved',
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  };

  router.post(
    '/businesses/:businessId/conversations',
    requireServiceOrAuth,
    requireWrite,
    validateBody(conversationUpsertSchema),
    handleUpsertConversation
  );

  router.patch(
    '/businesses/:businessId/conversations',
    requireServiceOrAuth,
    requireWrite,
    validateBody(conversationUpsertSchema),
    handleUpsertConversation
  );

  return router;
}

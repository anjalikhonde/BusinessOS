import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createRequireAuth, createRequireBusinessAccess } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import type { ProductRecord } from '../types/domain';
import { AppError } from '../utils/errors';

const variantSchema = z.object({
  id: z.string().trim().min(1).optional(),
  size: z.enum(['S', 'M', 'L', 'XL', 'XXL', 'Free']),
  colour: z.string().trim().min(1).max(60),
  colourHex: z.string().trim().max(20).optional().default('#0f172a'),
  sku: z.string().trim().max(60).optional(),
  pricePaise: z.number().int().nonnegative().nullable().optional(),
  stock: z.number().int().nonnegative(),
  active: z.boolean().optional().default(true),
});

const productUpsertSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, 'Product name is required').max(140),
  category: z.string().trim().min(1).max(80).default('General'),
  brand: z.string().trim().max(80).optional().default(''),
  sku: z.string().trim().max(80).optional().default(''),
  unit: z.string().trim().min(1).max(40).default('pcs'),
  pricePaise: z.number().int().positive().optional(),
  price: z.number().positive().optional(),
  stock: z.number().int().nonnegative().default(0),
  reorderLevel: z.number().int().nonnegative().default(10),
  emoji: z.string().trim().max(16).optional().default('📦'),
  searchAliases: z.array(z.string().trim()).optional().default([]),
  active: z.boolean().optional().default(true),
  variants: z.array(variantSchema).optional(),
});

export function serializeProduct(p: ProductRecord) {
  return {
    id: p.id,
    businessId: p.businessId,
    name: p.name,
    category: p.category,
    brand: p.brand,
    sku: p.sku,
    unit: p.unit,
    pricePaise: p.pricePaise,
    price: Math.round(p.pricePaise / 100),
    stock: p.stock,
    stockQuantity: p.stock,
    reorderLevel: p.reorderLevel,
    emoji: p.emoji,
    searchAliases: p.searchAliases || [],
    active: p.active,
    variants: p.variants?.map((v) => ({
      id: v.id,
      variantId: v.id,
      size: v.size,
      colour: v.colour,
      colourHex: v.colourHex,
      sku: v.sku,
      pricePaise: v.pricePaise ?? p.pricePaise,
      stock: v.stock,
      stockQuantity: v.stock,
    })),
    updatedAt: p.updatedAt,
  };
}

export function createInventoryRouter(store: DataStore): Router {
  const router = Router({ mergeParams: true });
  const requireServiceOrAuth = createRequireAuth(store, true);
  const requireRead = createRequireBusinessAccess(store, ['owner', 'manager', 'staff', 'viewer']);
  const requireWrite = createRequireBusinessAccess(store, ['owner', 'manager', 'staff']);

  router.get(
    '/catalogue',
    requireServiceOrAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const q = typeof req.query.q === 'string' ? req.query.q : undefined;
        const category = typeof req.query.category === 'string' ? req.query.category : undefined;
        const activeOnly = req.query.activeOnly === 'true';

        const list = await store.listProducts(businessId, { q, category, activeOnly });
        const products = list.map(serializeProduct);
        res.json({
          success: true,
          message: 'Catalogue fetched',
          data: { products },
          products,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/products',
    requireServiceOrAuth,
    requireRead,
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const q = typeof req.query.q === 'string' ? req.query.q : undefined;
        const category = typeof req.query.category === 'string' ? req.query.category : undefined;
        const lowStockOnly = req.query.lowStockOnly === 'true';

        const list = await store.listProducts(businessId, { q, category, lowStockOnly });
        res.json({
          success: true,
          message: 'Products fetched',
          data: list.map(serializeProduct),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/products',
    requireServiceOrAuth,
    requireWrite,
    validateBody(productUpsertSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const body = req.body as z.infer<typeof productUpsertSchema>;
        const pricePaise =
          body.pricePaise !== undefined
            ? body.pricePaise
            : body.price !== undefined
            ? Math.round(body.price * 100)
            : null;

        if (pricePaise === null || pricePaise <= 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Product price must be greater than 0');
        }

        const productId = body.id || `${businessId}__prd-${crypto.randomUUID().slice(0, 8)}`;
        const variants = body.variants?.map((v, idx) => ({
          id: v.id || `${productId}-v${idx + 1}`,
          productId,
          businessId,
          size: v.size,
          colour: v.colour,
          colourHex: v.colourHex,
          sku: v.sku || '',
          pricePaise: v.pricePaise ?? null,
          stock: v.stock,
          active: v.active,
        }));

        const saved = await store.upsertProduct(businessId, {
          id: productId,
          name: body.name,
          category: body.category,
          brand: body.brand,
          sku: body.sku,
          unit: body.unit,
          pricePaise,
          stock: body.stock,
          reorderLevel: body.reorderLevel,
          emoji: body.emoji,
          searchAliases: body.searchAliases,
          active: body.active,
          variants,
        });

        res.status(201).json({
          success: true,
          message: 'Product saved',
          data: serializeProduct(saved),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/products/:productId',
    requireServiceOrAuth,
    requireWrite,
    validateBody(productUpsertSchema),
    async (req: Request, res: Response, next) => {
      try {
        const businessId = String(req.params.businessId);
        const productId = String(req.params.productId);
        const existing = await store.getProduct(businessId, productId);
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Product not found');
        }

        const body = req.body as z.infer<typeof productUpsertSchema>;
        const pricePaise =
          body.pricePaise !== undefined
            ? body.pricePaise
            : body.price !== undefined
            ? Math.round(body.price * 100)
            : existing.pricePaise;

        const variants = body.variants
          ? body.variants.map((v, idx) => ({
              id: v.id || `${productId}-v${idx + 1}`,
              productId,
              businessId,
              size: v.size,
              colour: v.colour,
              colourHex: v.colourHex,
              sku: v.sku || '',
              pricePaise: v.pricePaise ?? null,
              stock: v.stock,
              active: v.active,
            }))
          : existing.variants;

        const saved = await store.upsertProduct(businessId, {
          id: productId,
          name: body.name,
          category: body.category,
          brand: body.brand,
          sku: body.sku,
          unit: body.unit,
          pricePaise,
          stock: body.stock,
          reorderLevel: body.reorderLevel,
          emoji: body.emoji,
          searchAliases: body.searchAliases,
          active: body.active,
          variants,
        });

        res.json({
          success: true,
          message: 'Product updated',
          data: serializeProduct(saved),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/products/:productId',
    requireServiceOrAuth,
    requireWrite,
    async (req: Request, res: Response, next) => {
      try {
        const deleted = await store.deleteProduct(
          String(req.params.businessId),
          String(req.params.productId)
        );
        if (!deleted) {
          throw new AppError(404, 'NOT_FOUND', 'Product not found');
        }
        res.json({
          success: true,
          message: 'Product deleted',
          data: { id: String(req.params.productId) },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

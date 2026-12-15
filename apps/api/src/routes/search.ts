import { Router } from "express";
import { z } from "zod";
import { FileCategory } from "@prisma/client";
import { requireAuth } from "../middleware/auth.js";
import { searchVault } from "../services/searchService.js";
import { serializeBigInt } from "../utils/serialize.js";

export const searchRouter = Router();
searchRouter.use(requireAuth);

searchRouter.get("/", async (req, res, next) => {
  try {
    const querySchema = z.object({
      q: z.string().optional(),
      extension: z.string().optional(),
      category: z.nativeEnum(FileCategory).optional(),
      ownerId: z.string().optional(),
      dateFrom: z.coerce.date().optional(),
      dateTo: z.coerce.date().optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    });

    const parsed = querySchema.parse(req.query);
    const results = await searchVault({
      userId: req.auth!.user.id,
      query: parsed.q,
      extension: parsed.extension,
      category: parsed.category,
      ownerId: parsed.ownerId,
      dateFrom: parsed.dateFrom,
      dateTo: parsed.dateTo,
      limit: parsed.limit,
    });

    res.json(serializeBigInt(results));
  } catch (err) {
    next(err);
  }
});

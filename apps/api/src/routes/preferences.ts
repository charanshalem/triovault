import { Router } from "express";
import { z } from "zod";
import { SortField, SortOrder, ThemeMode, ViewMode } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export const preferencesRouter = Router();
preferencesRouter.use(requireAuth);

preferencesRouter.get("/", async (req, res, next) => {
  try {
    const preferences = await prisma.userPreference.upsert({
      where: { userId: req.auth!.user.id },
      create: { userId: req.auth!.user.id },
      update: {},
    });
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

preferencesRouter.patch("/", async (req, res, next) => {
  try {
    const body = z
      .object({
        theme: z.nativeEnum(ThemeMode).optional(),
        defaultView: z.nativeEnum(ViewMode).optional(),
        sortBy: z.nativeEnum(SortField).optional(),
        sortOrder: z.nativeEnum(SortOrder).optional(),
        uploadConcurrency: z.number().int().min(1).max(6).optional(),
      })
      .parse(req.body);

    const preferences = await prisma.userPreference.upsert({
      where: { userId: req.auth!.user.id },
      create: { userId: req.auth!.user.id, ...body },
      update: body,
    });
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

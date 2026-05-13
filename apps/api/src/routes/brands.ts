import { Router, type Request, type Response } from "express";
import { prisma } from "@app/db";
import type { BrandWithCount } from "@app/shared";
import { brandWithCountFromDb } from "../mappers.js";

export const brandsRouter: Router = Router();

brandsRouter.get("/", async (_req: Request, res: Response) => {
  const rows = await prisma.brand.findMany({
    include: { _count: { select: { promotions: true } } },
    orderBy: { name: "asc" },
  });
  const body: BrandWithCount[] = rows.map(brandWithCountFromDb);
  res.json(body);
});

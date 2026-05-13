import { Router, type Request, type Response } from "express";
import { prisma, Prisma } from "@app/db";
import {
  PromotionsQuerySchema,
  type PromotionsPage,
  type Promotion,
} from "@app/shared";
import { promotionFromDb } from "../mappers.js";

export const promotionsRouter: Router = Router();

promotionsRouter.get("/", async (req: Request, res: Response) => {
  const parsed = PromotionsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: "invalid_query",
      details: parsed.error.flatten(),
    });
    return;
  }
  const q = parsed.data;

  const where: Prisma.PromotionWhereInput = {};

  if (q.search) {
    // SQLite doesn't support `mode: insensitive`, but LIKE is case-insensitive
    // by default for ASCII. Good enough for English brand/promo names.
    where.OR = [
      { name: { contains: q.search } },
      { brand: { name: { contains: q.search } } },
    ];
  }

  if (q.brand) {
    where.brand = { ...(where.brand as object), name: { contains: q.brand } };
  }

  // Date filter: intersect the promo's [startsAt, endsAt] window with the
  // supplied [startDate, endDate] window.
  //   "active during the window" == promo.endsAt   >= startDate
  //                              AND promo.startsAt <= endDate
  // A null start/end on the promo is treated as open-ended on that side.
  const ands: Prisma.PromotionWhereInput[] = [];
  if (q.startDate) {
    ands.push({
      OR: [{ endsAt: null }, { endsAt: { gte: new Date(q.startDate) } }],
    });
  }
  if (q.endDate) {
    ands.push({
      OR: [{ startsAt: null }, { startsAt: { lte: new Date(q.endDate) } }],
    });
  }
  if (ands.length > 0) where.AND = ands;

  const [total, rows] = await Promise.all([
    prisma.promotion.count({ where }),
    prisma.promotion.findMany({
      where,
      include: { brand: true },
      orderBy: [{ endsAt: "asc" }, { name: "asc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);

  const items: Promotion[] = rows.map(promotionFromDb);
  const totalPages = q.pageSize === 0 ? 0 : Math.ceil(total / q.pageSize);

  const body: PromotionsPage = {
    items,
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages,
  };
  res.json(body);
});

promotionsRouter.get("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!id) {
    res.status(400).json({ error: "missing_id" });
    return;
  }

  const row = await prisma.promotion.findUnique({
    where: { id },
    include: { brand: true },
  });
  if (!row) {
    res.status(404).json({ error: "not_found", message: `no promotion with id ${id}` });
    return;
  }
  res.json(promotionFromDb(row));
});

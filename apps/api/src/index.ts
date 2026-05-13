import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import morgan from "morgan";
import { promotionsRouter } from "./routes/promotions.js";
import { brandsRouter } from "./routes/brands.js";
import { scrapeRouter } from "./routes/scrape.js";

const app = express();
const PORT = Number(process.env.API_PORT ?? 4000);

app.use(cors({ origin: true }));
app.use(express.json());
app.use(morgan("tiny"));

app.get("/healthz", (_req, res) => {
  res.json({ ok: true });
});

app.use("/promotions", promotionsRouter);
app.use("/brands", brandsRouter);
app.use("/scrape", scrapeRouter);

// 404 fallthrough
app.use((req, res) => {
  res.status(404).json({ error: "not_found", message: `no route for ${req.method} ${req.path}` });
});

// Central error handler. Anything thrown synchronously or via next(err) lands here.
// Async errors in route handlers also bubble here in Express 4 if we use `await` properly.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : "internal_error";
  // eslint-disable-next-line no-console
  console.error("[api] unhandled error:", err);
  res.status(500).json({ error: "internal_error", message });
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[api] listening on http://localhost:${PORT}`);
});

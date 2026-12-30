import express, { Request, Response, NextFunction } from "express";

export const app = express();

app.use(express.json());

// Add new routes here, above the "not found" handler.

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "not found" });
});

// Express error handler (must have four parameters)
app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  if (err.status && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: "bad request" });
  } else {
    res.status(500).json({ error: "internal server error" });
  }
});

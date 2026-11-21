const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const env = require("./src/config/env.config");
const cryptoRoutes = require("./src/routes/crypto.routes");
const { errorHandler } = require("./src/middleware/errorHandler.middleware");

const app = express();

app.disable("x-powered-by");
// Behind Render's proxy every request would otherwise look like it comes from
// one IP, and the rate limiter would block everyone together.
app.set("trust proxy", env.TRUST_PROXY);

app.use(helmet());
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    exposedHeaders: ["Content-Disposition"],
  }),
);
app.use(express.json({ limit: "10kb" }));

const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MIN * 60 * 1000,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later" },
});

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});
app.use("/api", apiLimiter, cryptoRoutes);

app.use(errorHandler);

module.exports = app;

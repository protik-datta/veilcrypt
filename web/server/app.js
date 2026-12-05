const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const env = require("./src/config/env.config");
const cryptoRoutes = require("./src/routes/crypto.routes");
const { errorHandler } = require("./src/middleware/errorHandler.middleware");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.TRUST_PROXY);
app.use(helmet());

const DEFAULT_ORIGINS = [
  "https://www.veilcrypt.me",
  "https://veilcrypt.me",
  "http://localhost:5173",
];

const configuredOrigins = process.env.CORS_ORIGINS ?? process.env.FRONTEND_URL;
const allowedOrigins = configuredOrigins
  ? configuredOrigins
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean)
  : DEFAULT_ORIGINS;

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    exposedHeaders: ["Content-Disposition"],
  }),
);

app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MIN * 60 * 1000,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later" },
});
app.use(
  "/api",
  (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  },
  apiLimiter,
  cryptoRoutes,
);

app.use(errorHandler);

module.exports = app;

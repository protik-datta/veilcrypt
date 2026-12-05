const multer = require("multer");
const { HttpError } = require("../utils/httpError");

const errorHandler = (err, _req, res, _next) => {
  if (res.destroyed) return;
  if (res.headersSent) return res.destroy();
  res.set("Cache-Control", "private, no-store");
  if (err instanceof multer.MulterError) {
    return res
      .status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400)
      .json({
        error:
          err.code === "LIMIT_FILE_SIZE"
            ? "File is too large"
            : "Invalid upload",
      });
  }
  if (err instanceof HttpError) {
    if (err.retryAfter) res.set("Retry-After", String(err.retryAfter));
    if (err.status >= 500) console.error("PROCESSING_FAILED");
    return res.status(err.status).json({ error: err.message });
  }
  // body-parser errors may embed body contents in their message.
  if (err.type === "entity.too.large")
    return res.status(413).json({ error: "Request is too large" });
  if (err.status >= 400 && err.status < 500)
    return res.status(err.status).json({ error: "Invalid request" });
  console.error("UNEXPECTED_PROCESSING_ERROR");
  res.status(500).json({ error: "Something went wrong during processing" });
};

module.exports = { errorHandler };

const env = require("../config/env.config");
const { HttpError } = require("./httpError");

let active = 0;

const acquireJobSlot = () => {
  if (active >= env.MAX_CONCURRENT_JOBS) {
    const err = new HttpError(
      503,
      "Server is busy, please try again in a few seconds",
    );
    err.retryAfter = 5;
    throw err;
  }
  active++;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      active--;
    }
  };
};

module.exports = { acquireJobSlot };

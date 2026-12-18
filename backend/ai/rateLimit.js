// Simple fixed-window rate limiter.
// Protects the (free-tier) LLM quota from abuse.

const createRateLimiter = ({ windowMs, max, message }) => {
  const hits = new Map();

  // cleanup old windows so memory does not grow forever
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);

  if (typeof timer.unref === "function") timer.unref();

  return (req, res, next) => {
    const key = req.user?.userId
      ? `u:${req.user.userId}`
      : `ip:${req.ip}`;

    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;

    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.set("Retry-After", String(retryAfter));

      return res.status(429).json({
        success: false,
        message:
          message ||
          "Too many requests. Please wait a moment and try again.",
        retryAfter,
      });
    }

    next();
  };
};

module.exports = { createRateLimiter };

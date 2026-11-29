// Simple in-memory limiter for failed logins (per IP + email).
// In-memory is enough for a single Node process on cPanel.

function createLoginLimiter({ maxAttempts = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const attempts = new Map();

  function prune(now) {
    for (const [key, entry] of attempts) {
      if (now - entry.first > windowMs) attempts.delete(key);
    }
  }

  return {
    isBlocked(key) {
      const now = Date.now();
      if (attempts.size > 10000) prune(now);
      const entry = attempts.get(key);
      if (!entry) return false;
      if (now - entry.first > windowMs) {
        attempts.delete(key);
        return false;
      }
      return entry.count >= maxAttempts;
    },
    fail(key) {
      const now = Date.now();
      const entry = attempts.get(key);
      if (!entry || now - entry.first > windowMs) attempts.set(key, { count: 1, first: now });
      else entry.count += 1;
    },
    reset(key) {
      attempts.delete(key);
    },
  };
}

module.exports = { createLoginLimiter };

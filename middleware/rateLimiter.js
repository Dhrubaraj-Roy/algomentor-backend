const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const redisClient = require("../config/redis");
const BoundedTtlMap = require("../utils/boundedTtlMap");

const INCREMENT_LUA_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

const DECREMENT_LUA_SCRIPT = `
local current = redis.call("GET", KEYS[1])
if not current then
  return 0
end
if tonumber(current) <= 1 then
  redis.call("DEL", KEYS[1])
  return 0
end
return redis.call("DECR", KEYS[1])
`;

/**
 * Bounded in-memory fixed-window rate-limit store used as a fail-closed fallback
 * for expensive endpoints (e.g. AI chat) whenever Redis is unavailable.
 */
class InMemoryRateLimitStore {
  constructor(prefix, maxEntries = 10000) {
    this.prefix = prefix;
    this.windowMs = 60 * 1000;
    this.buckets = new BoundedTtlMap(maxEntries);
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  #getKey(key) {
    return `${this.prefix}${key}`;
  }

  async get(key) {
    const entry = this.buckets.get(this.#getKey(key));
    if (!entry) return undefined;
    return {
      totalHits: entry.hits,
      resetTime: new Date(entry.expiresAt),
    };
  }

  async increment(key) {
    const entry = this.buckets.getOrCreate(
      this.#getKey(key),
      this.windowMs,
      () => ({ hits: 0 })
    );
    entry.hits += 1;
    return {
      totalHits: entry.hits,
      resetTime: new Date(entry.expiresAt),
    };
  }

  async decrement(key) {
    const mapKey = this.#getKey(key);
    const entry = this.buckets.get(mapKey);
    if (!entry) return;
    if (entry.hits <= 1) {
      this.buckets.delete(mapKey);
    } else {
      entry.hits -= 1;
    }
  }

  async resetKey(key) {
    this.buckets.delete(this.#getKey(key));
  }
}

/**
 * Shared Redis-backed store implementing the express-rate-limit v8 Store interface.
 * Supports an optional in-memory fallback store when fail-closed enforcement is required.
 */
class RedisRateLimitStore {
  constructor(prefix, { fallbackStore = null } = {}) {
    this.prefix = prefix;
    this.localKeys = false;
    this.windowMs = 60 * 1000;
    this.fallbackStore = fallbackStore;
  }

  init(options) {
    this.windowMs = options.windowMs;
    if (this.fallbackStore) {
      this.fallbackStore.init(options);
    }
  }

  #getKey(key) {
    return `${this.prefix}${key}`;
  }

  #ensureReady() {
    if (!redisClient.isReady) {
      throw new Error("Redis client is not ready for rate limiting.");
    }
  }

  async get(key) {
    if (!redisClient.isReady && this.fallbackStore) {
      return this.fallbackStore.get(key);
    }
    try {
      this.#ensureReady();
      const redisKey = this.#getKey(key);
      const [hits, ttlMs] = await Promise.all([
        redisClient.get(redisKey),
        redisClient.pTTL(redisKey),
      ]);

      if (hits === null) {
        return undefined;
      }

      const totalHits = Number(hits);
      const resetTime = ttlMs > 0 ? new Date(Date.now() + ttlMs) : undefined;
      return { totalHits, resetTime };
    } catch (err) {
      if (this.fallbackStore) {
        return this.fallbackStore.get(key);
      }
      throw err;
    }
  }

  async increment(key) {
    if (!redisClient.isReady && this.fallbackStore) {
      return this.fallbackStore.increment(key);
    }
    try {
      this.#ensureReady();
      const redisKey = this.#getKey(key);
      const [totalHits, ttlMs] = await redisClient.eval(INCREMENT_LUA_SCRIPT, {
        keys: [redisKey],
        arguments: [String(this.windowMs)],
      });

      const parsedTtl = Number(ttlMs);
      return {
        totalHits: Number(totalHits),
        resetTime: new Date(
          Date.now() + (parsedTtl > 0 ? parsedTtl : this.windowMs)
        ),
      };
    } catch (err) {
      if (this.fallbackStore) {
        return this.fallbackStore.increment(key);
      }
      throw err;
    }
  }

  async decrement(key) {
    if (!redisClient.isReady) {
      if (this.fallbackStore) return this.fallbackStore.decrement(key);
      return;
    }
    try {
      await redisClient.eval(DECREMENT_LUA_SCRIPT, {
        keys: [this.#getKey(key)],
        arguments: [],
      });
    } catch (_) {
      if (this.fallbackStore) {
        await this.fallbackStore.decrement(key);
      }
    }
  }

  async resetKey(key) {
    if (this.fallbackStore) {
      await this.fallbackStore.resetKey(key);
    }
    if (!redisClient.isReady) return;
    await redisClient.del(this.#getKey(key));
  }
}

/**
 * Factory for creating rate limiters backed by a dedicated Redis prefix
 * with consistent 429 JSON responses.
 */
function createRateLimiter({
  prefix,
  windowMs,
  max,
  message,
  keyGenerator,
  skipSuccessfulRequests = false,
  passOnStoreError = true,
  useInMemoryFallback = false,
}) {
  const defaultRetrySeconds = Math.ceil(windowMs / 1000);
  const fallbackStore = useInMemoryFallback
    ? new InMemoryRateLimitStore(prefix)
    : null;

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError,
    skipSuccessfulRequests,
    store: new RedisRateLimitStore(prefix, { fallbackStore }),
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (req, res) => {
      const resetMs = req.rateLimit?.resetTime?.getTime();
      const retryAfter =
        resetMs && resetMs > Date.now()
          ? Math.ceil((resetMs - Date.now()) / 1000)
          : defaultRetrySeconds;

      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({
        status: 429,
        message,
        retryAfter,
      });
    },
  });
}

const userKeyGenerator = (req) =>
  req.user?._id ? req.user._id.toString() : ipKeyGenerator(req.ip);

const accountEmailKeyGenerator = (req) => {
  const rawEmail = req.body?.emailId || req.body?.email;
  if (typeof rawEmail === "string" && rawEmail.trim().length > 0) {
    return `email:${rawEmail.trim().toLowerCase()}`;
  }
  return ipKeyGenerator(req.ip);
};

/**
 * AI Chat Rate Limiter (Fail-Closed with In-Memory Fallback)
 */
const chatRateLimiter = createRateLimiter({
  prefix: "rl:chat:",
  windowMs: 60 * 1000,
  max: 5,
  keyGenerator: userKeyGenerator,
  passOnStoreError: false,
  useInMemoryFallback: true,
  message:
    "You have exceeded the AI chat rate limit (5 requests per minute). Please take a breath and try again shortly.",
});

const authRateLimiter = createRateLimiter({
  prefix: "rl:auth:",
  windowMs: 15 * 60 * 1000,
  max: 20,
  message:
    "Too many registration attempts from this IP address. Please try again after 15 minutes.",
});

const loginIpRateLimiter = createRateLimiter({
  prefix: "rl:login-ip:",
  windowMs: 15 * 60 * 1000,
  max: 25,
  skipSuccessfulRequests: true,
  message:
    "Too many failed login attempts from this IP address. Please try again after 15 minutes.",
});

const loginAccountRateLimiter = createRateLimiter({
  prefix: "rl:login-acct:",
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  keyGenerator: accountEmailKeyGenerator,
  message:
    "Too many failed login attempts for this account. Please try again after 15 minutes.",
});

const submissionRateLimiter = createRateLimiter({
  prefix: "rl:submission:",
  windowMs: 60 * 1000,
  max: 15,
  keyGenerator: userKeyGenerator,
  message:
    "Too many code submissions in a short period. Please wait a moment before submitting again.",
});

const otpVerifyRateLimiter = createRateLimiter({
  prefix: "rl:otp-verify:",
  windowMs: 15 * 60 * 1000,
  max: 15,
  skipSuccessfulRequests: true,
  keyGenerator: accountEmailKeyGenerator,
  message:
    "Too many OTP verification attempts for this email. Please wait 15 minutes or request a new code.",
});

module.exports = {
  chatRateLimiter,
  authRateLimiter,
  loginIpRateLimiter,
  loginAccountRateLimiter,
  submissionRateLimiter,
  otpVerifyRateLimiter,
  RedisRateLimitStore,
  InMemoryRateLimitStore,
  createRateLimiter,
};

/**
 * Per-model Circuit Breaker for upstream Groq completions.
 * Prevents cascading latency on deprecated models (404), rate-limit storms (429),
 * and repeated 5xx/timeout outages.
 */

const DEPRECATED_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes for 404 model_not_found
const TRANSIENT_COOLDOWN_MS = 45 * 1000; // 45 seconds after consecutive 5xx/timeouts
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 10 * 1000;
const MAX_RATE_LIMIT_COOLDOWN_MS = 120 * 1000;
const TRANSIENT_FAILURE_THRESHOLD = 2;

function parseRetryAfterMs(retryAfterHeader) {
  if (retryAfterHeader === undefined || retryAfterHeader === null) {
    return null;
  }
  const str = String(retryAfterHeader).trim();
  if (!str) return null;

  const seconds = Number(str);
  if (!Number.isNaN(seconds) && Number.isFinite(seconds)) {
    return Math.max(0, Math.round(seconds * 1000));
  }

  const parsedDateMs = Date.parse(str);
  if (!Number.isNaN(parsedDateMs)) {
    return Math.max(0, parsedDateMs - Date.now());
  }

  return null;
}

class ModelCircuitBreaker {
  constructor(nowFn = () => Date.now()) {
    this.nowFn = nowFn;
    this.states = new Map();
  }

  _getEntry(model) {
    let entry = this.states.get(model);
    if (!entry) {
      entry = {
        status: "closed", // "closed" | "open" | "half_open"
        consecutiveFailures: 0,
        openUntil: 0,
        lastReason: null,
        lastStatus: null,
      };
      this.states.set(model, entry);
    }
    return entry;
  }

  isAvailable(model) {
    const entry = this.states.get(model);
    if (!entry || entry.status === "closed") {
      return { available: true, state: "closed" };
    }

    const now = this.nowFn();
    if (now >= entry.openUntil) {
      entry.status = "half_open";
      return { available: true, state: "half_open" };
    }

    return {
      available: false,
      state: "open",
      retryAfterMs: entry.openUntil - now,
      reason: entry.lastReason,
    };
  }

  recordSuccess(model) {
    const entry = this._getEntry(model);
    entry.status = "closed";
    entry.consecutiveFailures = 0;
    entry.openUntil = 0;
    entry.lastReason = null;
    entry.lastStatus = 200;
  }

  recordFailure(model, { status = null, retryAfterHeader = null, code = null } = {}) {
    const entry = this._getEntry(model);
    const now = this.nowFn();
    entry.lastStatus = status || code || "error";

    // 404: Model removed / deprecated on Groq -> open circuit immediately for 30 min
    if (status === 404) {
      entry.status = "open";
      entry.consecutiveFailures += 1;
      entry.openUntil = now + DEPRECATED_COOLDOWN_MS;
      entry.lastReason = "model_not_found_404";
      return {
        tripped: true,
        cooldownMs: DEPRECATED_COOLDOWN_MS,
        reason: entry.lastReason,
      };
    }

    // 429: Rate limit -> respect Retry-After with small jitter
    if (status === 429) {
      const parsedMs = parseRetryAfterMs(retryAfterHeader);
      const jitterMs = Math.floor(Math.random() * 500);
      const baseCooldown =
        parsedMs !== null
          ? Math.max(2000, Math.min(parsedMs, MAX_RATE_LIMIT_COOLDOWN_MS))
          : DEFAULT_RATE_LIMIT_COOLDOWN_MS;
      const cooldownMs = baseCooldown + jitterMs;

      entry.status = "open";
      entry.consecutiveFailures += 1;
      entry.openUntil = now + cooldownMs;
      entry.lastReason = "rate_limited_429";
      return {
        tripped: true,
        cooldownMs,
        retryAfterMs: parsedMs,
        reason: entry.lastReason,
      };
    }

    // 5xx or network timeout -> trip after threshold (or immediately if half-open probe failed)
    entry.consecutiveFailures += 1;
    if (entry.status === "half_open" || entry.consecutiveFailures >= TRANSIENT_FAILURE_THRESHOLD) {
      entry.status = "open";
      entry.openUntil = now + TRANSIENT_COOLDOWN_MS;
      entry.lastReason = status ? `upstream_${status}` : `network_${code || "timeout"}`;
      return {
        tripped: true,
        cooldownMs: TRANSIENT_COOLDOWN_MS,
        reason: entry.lastReason,
      };
    }

    return { tripped: false, cooldownMs: 0, reason: null };
  }

  getHealthSnapshot() {
    const now = this.nowFn();
    const snapshot = {};
    for (const [model, entry] of this.states.entries()) {
      const remainingMs = entry.openUntil > now ? entry.openUntil - now : 0;
      snapshot[model] = {
        status: remainingMs > 0 ? "open" : entry.status,
        consecutiveFailures: entry.consecutiveFailures,
        remainingCooldownMs: remainingMs,
        lastReason: entry.lastReason,
        lastStatus: entry.lastStatus,
      };
    }
    return snapshot;
  }

  reset() {
    this.states.clear();
  }
}

const defaultCircuitBreaker = new ModelCircuitBreaker();

module.exports = {
  ModelCircuitBreaker,
  defaultCircuitBreaker,
  parseRetryAfterMs,
};

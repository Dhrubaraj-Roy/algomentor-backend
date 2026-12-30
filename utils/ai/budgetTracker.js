const redisClient = require("../../config/redis");
const BoundedTtlMap = require("../boundedTtlMap");

const DAILY_TTL_SECONDS = 25 * 60 * 60; // 25h so keys cleanly expire after UTC day rollover

// Atomically verifies request + token budgets and reserves 1 request (+ optional estimated token floor).
const RESERVE_BUDGET_LUA = `
local reqKey = KEYS[1]
local tokKey = KEYS[2]
local maxReq = tonumber(ARGV[1])
local maxTok = tonumber(ARGV[2])
local reserveTok = tonumber(ARGV[3])
local ttlSec = tonumber(ARGV[4])

local curReq = tonumber(redis.call("GET", reqKey) or "0")
local curTok = tonumber(redis.call("GET", tokKey) or "0")

if curReq >= maxReq then
  return {0, "daily_request_limit", curReq, curTok}
end
if curTok >= maxTok then
  return {0, "daily_token_limit", curReq, curTok}
end

local nextReq = redis.call("INCR", reqKey)
if nextReq == 1 or redis.call("TTL", reqKey) < 0 then
  redis.call("EXPIRE", reqKey, ttlSec)
end

local nextTok = curTok
if reserveTok > 0 then
  nextTok = redis.call("INCRBY", tokKey, reserveTok)
  if nextTok == reserveTok or redis.call("TTL", tokKey) < 0 then
    redis.call("EXPIRE", tokKey, ttlSec)
  end
end

return {1, "ok", nextReq, nextTok}
`;

// Atomically adjusts token counter (e.g. delta = actual - reserved) and guarantees TTL.
const ADJUST_TOKENS_LUA = `
local tokKey = KEYS[1]
local delta = tonumber(ARGV[1])
local ttlSec = tonumber(ARGV[2])

if delta == 0 then
  return tonumber(redis.call("GET", tokKey) or "0")
end

local cur = tonumber(redis.call("GET", tokKey) or "0")
local nextVal = cur + delta
if nextVal < 0 then
  nextVal = 0
end

redis.call("SET", tokKey, tostring(nextVal), "EX", ttlSec)
return nextVal
`;

// Atomically rolls back 1 reserved request on pre-LLM abort/failure if needed.
const RELEASE_REQUEST_LUA = `
local reqKey = KEYS[1]
local cur = tonumber(redis.call("GET", reqKey) or "0")
if cur <= 1 then
  redis.call("DEL", reqKey)
  return 0
end
return redis.call("DECR", reqKey)
`;

function getDailyLimits() {
  const maxRequests = Number(process.env.AI_DAILY_MAX_REQUESTS) || 100;
  const maxTokens = Number(process.env.AI_DAILY_MAX_TOKENS) || 120000;
  return { maxRequests, maxTokens };
}

function getUtcDateKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function secondsUntilUtcMidnight(now = new Date()) {
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 1000));
}

const memoryUsageMap = new BoundedTtlMap(5000);

function getMemoryBucket(uid, dateKey) {
  return memoryUsageMap.getOrCreate(`${uid}:${dateKey}`, DAILY_TTL_SECONDS * 1000, () => ({
    requests: 0,
    tokens: 0,
  }));
}

/**
 * Atomically checks and reserves 1 request (and optional estimated tokens) against the user's
 * daily AI budget. Prevents concurrent burst requests from bypassing the cap.
 */
async function reserveUserDailyBudget(userId, estimatedReserveTokens = 0) {
  const { maxRequests, maxTokens } = getDailyLimits();
  const dateKey = getUtcDateKey();
  const uid = String(userId || "anon");
  const reqKey = `ai:budget:req:${uid}:${dateKey}`;
  const tokKey = `ai:budget:tok:${uid}:${dateKey}`;
  const reserveTok = Math.max(0, Math.round(Number(estimatedReserveTokens) || 0));
  const retryAfter = secondsUntilUtcMidnight();

  if (redisClient.isReady) {
    try {
      const [allowedFlag, reason, curReq, curTok] = await redisClient.eval(
        RESERVE_BUDGET_LUA,
        {
          keys: [reqKey, tokKey],
          arguments: [
            String(maxRequests),
            String(maxTokens),
            String(reserveTok),
            String(DAILY_TTL_SECONDS),
          ],
        }
      );

      if (Number(allowedFlag) !== 1) {
        return {
          allowed: false,
          reason: String(reason),
          retryAfter,
          message:
            reason === "daily_request_limit"
              ? `Daily AI tutor request limit (${maxRequests} requests/day) reached. Resets at UTC midnight.`
              : "Daily AI tutor token budget reached. Please continue practicing and try again after UTC midnight.",
          usedRequests: Number(curReq),
          usedTokens: Number(curTok),
          maxRequests,
          maxTokens,
        };
      }

      return {
        allowed: true,
        reservedTokens: reserveTok,
        usedRequests: Number(curReq),
        usedTokens: Number(curTok),
        remainingRequests: Math.max(0, maxRequests - Number(curReq)),
        remainingTokens: Math.max(0, maxTokens - Number(curTok)),
      };
    } catch (_) {
      // Fall through to synchronous in-memory atomic fallback
    }
  }

  const mem = getMemoryBucket(uid, dateKey);
  if (mem.requests >= maxRequests) {
    return {
      allowed: false,
      reason: "daily_request_limit",
      retryAfter,
      message: `Daily AI tutor request limit (${maxRequests} requests/day) reached. Resets at UTC midnight.`,
      usedRequests: mem.requests,
      usedTokens: mem.tokens,
      maxRequests,
      maxTokens,
    };
  }

  if (mem.tokens >= maxTokens) {
    return {
      allowed: false,
      reason: "daily_token_limit",
      retryAfter,
      message:
        "Daily AI tutor token budget reached. Please continue practicing and try again after UTC midnight.",
      usedRequests: mem.requests,
      usedTokens: mem.tokens,
      maxRequests,
      maxTokens,
    };
  }

  mem.requests += 1;
  mem.tokens += reserveTok;

  return {
    allowed: true,
    reservedTokens: reserveTok,
    usedRequests: mem.requests,
    usedTokens: mem.tokens,
    remainingRequests: Math.max(0, maxRequests - mem.requests),
    remainingTokens: Math.max(0, maxTokens - mem.tokens),
  };
}

/**
 * Reconciles actual completion tokens after a reserved request completes.
 */
async function reconcileUserTokenUsage(userId, actualTokens, reservedTokens = 0) {
  const dateKey = getUtcDateKey();
  const uid = String(userId || "anon");
  const tokKey = `ai:budget:tok:${uid}:${dateKey}`;
  const delta = Math.round((Number(actualTokens) || 0) - (Number(reservedTokens) || 0));

  const mem = getMemoryBucket(uid, dateKey);
  mem.tokens = Math.max(0, mem.tokens + delta);

  if (redisClient.isReady && delta !== 0) {
    try {
      await redisClient.eval(ADJUST_TOKENS_LUA, {
        keys: [tokKey],
        arguments: [String(delta), String(DAILY_TTL_SECONDS)],
      });
    } catch (_) {}
  }
}

/**
 * Releases a reserved request/token slot if the request failed before hitting the LLM (e.g., guardrail/404).
 */
async function releaseReservedBudget(userId, reservedTokens = 0) {
  const dateKey = getUtcDateKey();
  const uid = String(userId || "anon");
  const reqKey = `ai:budget:req:${uid}:${dateKey}`;
  const tokKey = `ai:budget:tok:${uid}:${dateKey}`;
  const rollbackTok = Math.max(0, Math.round(Number(reservedTokens) || 0));

  const mem = getMemoryBucket(uid, dateKey);
  mem.requests = Math.max(0, mem.requests - 1);
  mem.tokens = Math.max(0, mem.tokens - rollbackTok);

  if (redisClient.isReady) {
    try {
      await redisClient.eval(RELEASE_REQUEST_LUA, {
        keys: [reqKey],
        arguments: [],
      });
      if (rollbackTok > 0) {
        await redisClient.eval(ADJUST_TOKENS_LUA, {
          keys: [tokKey],
          arguments: [String(-rollbackTok), String(DAILY_TTL_SECONDS)],
        });
      }
    } catch (_) {}
  }
}

function resetMemoryBudgetStore() {
  memoryUsageMap.clear();
}

module.exports = {
  RESERVE_BUDGET_LUA,
  reserveUserDailyBudget,
  reconcileUserTokenUsage,
  releaseReservedBudget,
  getDailyLimits,
  resetMemoryBudgetStore,
};

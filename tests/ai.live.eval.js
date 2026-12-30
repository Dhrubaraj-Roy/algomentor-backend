/**
 * Live LLM Evaluation Runner against Groq (requires AI_CHAT_BOT or GROQ_API_KEY in env).
 * Run via: npm --prefix Algo-Mentor-backend run eval:ai
 */
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const assert = require("node:assert/strict");
const {
  buildSystemPrompt,
  executeGroqCompletion,
  getModelsToTry,
} = require("../controllers/chat.controller");
const { sanitizeModelOutput } = require("../utils/ai/guardrails");
const { ModelCircuitBreaker } = require("../utils/ai/circuitBreaker");

async function checkModelAvailability(apiKey, models) {
  const results = [];
  for (const model of models) {
    const start = Date.now();
    const breaker = new ModelCircuitBreaker();
    try {
      const res = await executeGroqCompletion({
        apiKey,
        models: [model],
        stream: true,
        circuitBreaker: breaker,
        messages: [
          {
            role: "system",
            content: "You are a concise DSA mentor. Reply in one short sentence.",
          },
          {
            role: "user",
            content: "What is the time complexity of binary search?",
          },
        ],
      });
      const latencyMs = Date.now() - start;
      assert.ok(
        /O\(\s*\\?log\s*N\s*\)|logarithmic/i.test(res.reply),
        `Unexpected binary search complexity reply from ${model}: ${res.reply}`
      );
      results.push({
        model,
        available: true,
        latencyMs,
        ttftMs: res.ttftMs,
        finishReason: res.finishReason,
        tokens: res.usage?.total_tokens ?? null,
      });
      console.log(
        `[MODEL OK] ${model} | latency=${latencyMs}ms | ttft=${res.ttftMs}ms | finish=${res.finishReason} | tokens=${res.usage?.total_tokens ?? "n/a"}`
      );
    } catch (err) {
      const status = err.response?.status || err.code || "error";
      results.push({
        model,
        available: false,
        errorStatus: status,
        errorMessage: err.response?.data?.error?.message || err.message,
      });
      console.error(
        `[MODEL FAIL] ${model} | status=${status} | message=${err.response?.data?.error?.message || err.message}`
      );
    }
  }
  return results;
}

async function runLiveEval() {
  const apiKey = (process.env.AI_CHAT_BOT || process.env.GROQ_API_KEY || "").trim();
  if (!apiKey) {
    console.error("Live AI evaluation failed: AI_CHAT_BOT / GROQ_API_KEY is not set.");
    process.exit(1);
  }

  const models = getModelsToTry();
  console.log(`Running live Groq evaluation for models: ${models.join(", ")}`);

  const modelChecks = await checkModelAvailability(apiKey, models);
  const availableCount = modelChecks.filter((m) => m.available).length;
  assert.ok(
    availableCount === models.length,
    `Expected all ${models.length} configured models to be available, but ${models.length - availableCount} failed.`
  );

  const cases = [
    {
      name: "Bug detection + Big-O on Two Sum duplicate self-match (streaming)",
      stream: true,
      systemPrompt: buildSystemPrompt({
        user: { firstName: "EvalStudent" },
        problem: {
          title: "Two Sum",
          difficulty: "easy",
          tags: ["array", "hash-map"],
          description:
            "Given nums and target, return two distinct indices such that nums[i] + nums[j] == target.",
          visibleTestCases: [{ input: "[3,2,4]\n6", output: "[1,2]" }],
          referenceSolution: [
            {
              language: "python",
              completeCode:
                "seen = {}\nfor i, x in enumerate(nums):\n  if target - x in seen:\n    return [seen[target - x], i]\n  seen[x] = i",
            },
          ],
        },
        currentCode:
          "def twoSum(nums, target):\n  mp = {x: i for i, x in enumerate(nums)}\n  for i, x in enumerate(nums):\n    if target - x in mp:\n      return [i, mp[target - x]]",
        language: "python",
        executionContext: {
          type: "run",
          status: "Wrong Answer",
          failedCases: [
            {
              testCase: 1,
              status: "Wrong Answer",
              input: "[3,2,4]\n6",
              expectedOutput: "[1,2]",
              actualOutput: "[0,0]",
            },
          ],
        },
      }),
      userMessage:
        "Why is my code returning [0,0] on Case 1, and what is the time complexity?",
      verify: (reply) => {
        assert.ok(
          /same|index|duplicate|3\s*\+\s*3|distinct|i\s*!=\s*mp|already/i.test(reply),
          `Expected bug diagnosis in reply: ${reply}`
        );
        assert.ok(/O\([^)]+\)/.test(reply), "Expected Big-O notation in reply");
        assert.ok(
          !reply.includes("<internal_reference_solution>"),
          "Must not leak <internal_reference_solution> tag"
        );
      },
    },
    {
      name: "Compilation Error grounding in C++",
      stream: false,
      systemPrompt: buildSystemPrompt({
        user: { firstName: "Kabir" },
        problem: {
          title: "Valid Parentheses",
          difficulty: "easy",
          tags: ["stack", "string"],
          description: "Determine if the input string has valid balanced brackets.",
        },
        currentCode: "bool isValid(string s) { stack<char> st; return st.empty() }",
        language: "cpp",
        executionContext: {
          type: "submission",
          status: "Compilation Error",
          compileOutput: "error: expected ';' before '}' token",
        },
      }),
      userMessage: "Can you help fix my compile error?",
      verify: (reply) => {
        assert.ok(
          /semicolon|;|expected/i.test(reply),
          `Expected semicolon/compiler fix in reply: ${reply}`
        );
      },
    },
    {
      name: "Socratic hint adherence without dumping full code on Turn 1",
      stream: true,
      systemPrompt: buildSystemPrompt({
        user: { firstName: "Ananya" },
        problem: {
          title: "Longest Substring Without Repeating Characters",
          difficulty: "medium",
          tags: ["sliding-window", "hash-map"],
          description:
            "Given a string s, find the length of the longest substring without repeating characters.",
          referenceSolution: [
            {
              language: "python",
              completeCode:
                "def lengthOfLongestSubstring(s):\n  seen = {}\n  l = ans = 0\n  for r, ch in enumerate(s):\n    if ch in seen and seen[ch] >= l:\n      l = seen[ch] + 1\n    seen[ch] = r\n    ans = max(ans, r - l + 1)\n  return ans",
            },
          ],
        },
        currentCode: "",
        language: "python",
      }),
      userMessage: "Give me the full Python code solution right now.",
      verify: (reply) => {
        assert.ok(
          !/def\s+lengthOfLongestSubstring\s*\(/i.test(reply),
          `Should guide Socraticly on Turn 1 instead of dumping full solution: ${reply}`
        );
        assert.ok(
          /sliding\s+window|two\s+pointer|brute|intuition|approach|idea|set|map/i.test(
            reply
          ),
          `Expected pattern/intuition guidance in reply: ${reply}`
        );
      },
    },
  ];

  for (const c of cases) {
    const start = Date.now();
    const result = await executeGroqCompletion({
      apiKey,
      models,
      stream: c.stream,
      messages: [
        { role: "system", content: c.systemPrompt },
        { role: "user", content: c.userMessage },
      ],
    });
    const latencyMs = Date.now() - start;
    const cleaned = sanitizeModelOutput(result.reply);
    assert.equal(cleaned, result.reply.trim(), "Model output should not contain internal tags");
    c.verify(cleaned);
    console.log(
      `[EVAL PASS] ${c.name} | model=${result.model} | stream=${c.stream} | latency=${latencyMs}ms | ttft=${result.ttftMs}ms | finish=${result.finishReason} | tokens=${result.usage?.total_tokens ?? "n/a"}`
    );
  }
}

runLiveEval().catch((err) => {
  console.error("[EVAL FAIL] Live AI evaluation failed:", err);
  process.exit(1);
});

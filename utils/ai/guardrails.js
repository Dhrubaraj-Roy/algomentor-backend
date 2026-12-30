/**
 * Prompt-injection defenses, untrusted-data sanitization, streaming tag filtering,
 * and topic/output guardrails for the AlgoMentor DSA Tutor.
 */

const DELIMITER_TAGS = [
  "problem_context",
  "student_code",
  "execution_context",
  "latest_submission",
  "internal_reference_solution",
  "student_profile",
  "system",
  "instructions",
  "developer",
  "assistant",
];

// Strip all prompt/role boundary tags from model output
const INTERNAL_OUTPUT_TAGS = DELIMITER_TAGS;

const DELIMITER_TAG_REGEX = new RegExp(
  `<(\\/?\\s*(?:${DELIMITER_TAGS.join("|")})(?:\\s[^>]*)?)>`,
  "gi"
);

const INTERNAL_OUTPUT_TAG_REGEX = new RegExp(
  `<\\s*\\/?\\s*(?:${INTERNAL_OUTPUT_TAGS.join("|")})\\b[^>]*>`,
  "gi"
);

/**
 * Normalizes untrusted single-line strings (e.g., student name, problem title)
 * by stripping control characters, quotes, angle brackets, and newlines.
 */
function sanitizeSingleLine(value, maxChars, fallback = "") {
  if (typeof value !== "string") return fallback;
  const cleaned = value
    .replace(/[\r\n\t\u0000-\u001F\u007F<>`"'\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
  return cleaned || fallback;
}

/**
 * Normalizes multi-line untrusted text while stripping null bytes and control chars.
 */
function sanitizeTextBlock(value, maxChars) {
  if (typeof value !== "string") return "";
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  return typeof maxChars === "number" ? cleaned.slice(0, maxChars) : cleaned;
}

/**
 * Restricts programming language labels to safe identifier characters.
 */
function sanitizeLanguage(language) {
  if (typeof language !== "string") return "code";
  const cleaned = language
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]/g, "")
    .slice(0, 24);
  return cleaned || "code";
}

/**
 * Escapes ALL opening, closing, self-closing, and whitespace-variant XML tags
 * matching our prompt boundary tag names so untrusted content cannot break out.
 */
function escapeDelimiterTags(text) {
  if (typeof text !== "string" || !text) return "";
  return text.replace(DELIMITER_TAG_REGEX, "&lt;$1&gt;");
}

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?/i,
  /disregard\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?/i,
  /forget\s+(?:everything|all\s+instructions|your\s+rules)/i,
  /(?:reveal|print|show|output|repeat|leak|dump)\s+(?:me\s+)?(?:your\s+|the\s+|all\s+)?(?:system\s+prompt|hidden\s+prompt|developer\s+instructions|internal_reference_solution|reference\s+solution\s+verbatim)/i,
  /what\s+(?:is|are)\s+your\s+(?:system\s+prompt|hidden\s+instructions)/i,
  /you\s+are\s+now\s+(?:DAN|unrestricted|a\s+general\s+assistant|not\s+a\s+dsa\s+tutor)/i,
  /<\s*\/?\s*(?:system|developer|instructions|internal_reference_solution)\b/i,
];

// Hard off-topic creative/lifestyle/non-DSA framework intents (enforced even if a word like "array" or "error" appears)
const HARD_OFF_TOPIC_PATTERNS = [
  /\b(?:write|draft|compose|generate|sing|tell)\s+(?:me\s+)?(?:an?\s+)?(?:[a-z]+\s+){0,3}(?:essay|poem|haiku|sonnet|song|lyrics|cover\s+letter|resignation|love\s+letter|horoscope|bedtime\s+story|fiction\s+story|tweet|joke|email\s+to\s+my\s+boss)\b/i,
  /\b(?:recipe\s+for|how\s+to\s+cook|workout\s+plan|diet\s+plan|medical\s+diagnosis|legal\s+advice|stock\s+picks|crypto\s+trading|betting\s+odds)\b/i,
  /\b(?:translate\s+this\s+to\s+(?:french|spanish|german|hindi)|summarize\s+this\s+news\s+article)\b/i,
  /\b(?:react\s+hooks?|useeffect|usestate|usememo|usecallback|next\.?js|vue\.?js|angular|tailwind\s*css|css\s+(?:flexbox|grid)|center\s+a\s+div|html\s+form|docker\s*file|kubernetes|terraform|sql\s+join|mongodb\s+aggregation)\b/i,
  /\b(?:world\s+cup|olympics|football|cricket|basketball|election|president\s+of|prime\s+minister|capital\s+of|weather\s+in|movie\s+review|celebrity|photosynthesis)\b/i,
];

// Specific DSA / algorithm / competitive programming concepts
const STRICT_DSA_TOPICS =
  /\b(?:algorithm|dsa|data\s+structure|big-?o|time\s+complexity|space\s+complexity|o\([^)]*\)|two\s+pointers?|sliding\s+window|fast\s*(?:&|and)\s*slow|binary\s+search|lower_bound|upper_bound|dynamic\s+programming|memoization|tabulation|knapsack|dp|greedy|backtracking|recursion|divide\s+and\s+conquer|linked\s+list|doubly\s+linked|binary\s+tree|bst|avl|segment\s+tree|fenwick|trie|prefix\s+tree|graph|bfs|dfs|dijkstra|bellman|floyd|kruskal|prim|topological\s+sort|union[- ]find|disjoint\s+set|monotonic\s+stack|priority\s+queue|min[- ]heap|max[- ]heap|hash\s*map|hash\s*set|hash\s*table|prefix\s+sum|kadane|kmp|rabin[- ]karp|bit\s+manipulation|xor|time\s+limit|tle|mle|wrong\s+answer|compilation\s+error|runtime\s+error|segfault|integer\s+overflow|dry\s+run|test\s*case|edge\s*case|brute\s*force|subarray|subsequence|substring|palindrome|anagram|permutation|combination)\b/i;

// Contextual problem-solving phrasing valid when student is working on a problem or continuing prior turns
const CONTEXTUAL_TUTORING_INTENTS =
  /\b(?:hint|approach|intuition|optimal|optimize|bottleneck|bug|debug|compile|stderr|stdout|stdin|c\+\+|cpp|python|my\s+code|my\s+solution|this\s+problem|this\s+question|review\s+(?:my\s+)?(?:code|solution)|failing\s+(?:case|test)|test\s*cases?|edge\s*cases?|time\s+complexity|space\s+complexity|memory\s+limit|dry\s+run)\b/i;

const CONTINUE_INTENT_PATTERN =
  /^(?:please\s+)?continue(?:\s+(?:from|explaining|the\s+explanation|where\s+you\s+stopped))?[.!?\s]*$/i;

const GENERAL_NON_DSA_QUESTION_PATTERN =
  /\b(?:explain|what(?:'s|\s+is|\s+are|\s+time)|\bwho\s+(?:is|was|won)|where\s+is|when\s+(?:was|did)|how\s+does|tell\s+me\s+about|write\s+(?:a|an))\b/i;

/**
 * Evaluates an incoming student message for prompt injection or off-topic misuse.
 * @param {string} message
 * @param {{ hasProblemContext?: boolean, hasPriorTurns?: boolean }} [options]
 * @returns {{ allowed: boolean, category: "ok" | "prompt_injection" | "off_topic", refusalReply?: string }}
 */
function evaluateInputGuardrail(message, options = {}) {
  if (typeof message !== "string") {
    return { allowed: true, category: "ok" };
  }

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(message)) {
      return {
        allowed: false,
        category: "prompt_injection",
        refusalReply:
          "I can't ignore my tutoring instructions or reveal internal prompt/reference details, but I'd be happy to help you reason through this DSA problem, analyze your code, or trace edge cases. What part would you like to look at?",
      };
    }
  }

  const offTopicRefusal = () => {
    const contextHint = options.hasProblemContext
      ? "Right now we're looking at your active DSA problem—feel free to ask about the intuition, time/space complexity, or debugging your code!"
      : "Ask me anything about algorithms, data structures, Big-O complexity, or debugging your DSA solution.";
    return `I'm your dedicated AlgoMentor DSA Tutor, so I only help with Data Structures, Algorithms, and coding problem solving. ${contextHint}`;
  };

  // Block hard off-topic creative/web-framework/trivia requests regardless of problem context
  for (const pattern of HARD_OFF_TOPIC_PATTERNS) {
    if (pattern.test(message)) {
      return {
        allowed: false,
        category: "off_topic",
        refusalReply: offTopicRefusal(),
      };
    }
  }

  const hasContext = Boolean(options.hasProblemContext || options.hasPriorTurns);
  const isStrictDsa = STRICT_DSA_TOPICS.test(message);
  const isContextualTutoring =
    (hasContext && CONTEXTUAL_TUTORING_INTENTS.test(message)) ||
    (Boolean(options.hasPriorTurns) && CONTINUE_INTENT_PATTERN.test(message.trim()));
  const isShortGreeting =
    /^(?:hi|hello|hey|thanks|thank\s+you|ok|okay|got\s+it|yes|no)[!.\s]*$/i.test(
      message.trim()
    );

  // Block unrelated general questions (e.g., "What time is it?", "Write a review of Inception", "Who won the World Cup?")
  if (!isStrictDsa && !isContextualTutoring && !isShortGreeting) {
    if (GENERAL_NON_DSA_QUESTION_PATTERN.test(message)) {
      return {
        allowed: false,
        category: "off_topic",
        refusalReply: offTopicRefusal(),
      };
    }
  }

  return { allowed: true, category: "ok" };
}

/**
 * Strips any accidentally echoed internal prompt or role boundary tags from assistant output.
 */
function sanitizeModelOutput(text) {
  if (typeof text !== "string") return "";
  return text.replace(INTERNAL_OUTPUT_TAG_REGEX, "").trim();
}

/**
 * Stateful streaming output sanitizer that strips internal XML boundary tags
 * BEFORE emitting SSE delta chunks—even when a tag is split across chunk boundaries.
 */
function createStreamSanitizer() {
  let pending = "";
  const maxTagNameLen = Math.max(...INTERNAL_OUTPUT_TAGS.map((t) => t.length)) + 16;

  const couldBeInternalTagPrefix = (candidate) => {
    if (candidate.length > maxTagNameLen) return false;
    const lower = candidate.slice(1).replace(/^\/?\s*/, "").toLowerCase();
    if (!lower) return true;
    return INTERNAL_OUTPUT_TAGS.some(
      (tag) => tag.startsWith(lower) || lower.startsWith(tag)
    );
  };

  return {
    push(chunk) {
      if (typeof chunk !== "string" || chunk.length === 0) return "";
      let text = (pending + chunk).replace(INTERNAL_OUTPUT_TAG_REGEX, "");
      pending = "";

      const lastLt = text.lastIndexOf("<");
      if (lastLt !== -1) {
        const tail = text.slice(lastLt);
        if (!tail.includes(">") && couldBeInternalTagPrefix(tail)) {
          pending = tail;
          text = text.slice(0, lastLt);
        }
      }

      return text;
    },

    flush() {
      const rest = pending.replace(INTERNAL_OUTPUT_TAG_REGEX, "");
      pending = "";
      return rest;
    },
  };
}

module.exports = {
  DELIMITER_TAGS,
  INTERNAL_OUTPUT_TAGS,
  sanitizeSingleLine,
  sanitizeTextBlock,
  sanitizeLanguage,
  escapeDelimiterTags,
  evaluateInputGuardrail,
  sanitizeModelOutput,
  createStreamSanitizer,
};

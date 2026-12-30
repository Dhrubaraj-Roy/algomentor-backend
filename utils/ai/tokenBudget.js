/**
 * Code- and symbol-aware token estimator and budgeting helpers.
 * Dense C++/Python code and punctuation tokenize closer to ~1.5-2.0 chars/token,
 * whereas English prose averages ~3.5-4.0 chars/token.
 */

const TOKEN_PATTERN = /[A-Za-z_][A-Za-z0-9_]*|\d+|[^\s\w]+|\n+|\s+/g;

/**
 * Estimates BPE token count conservatively for mixed prose and code.
 * Never under-estimates heavily on dense code symbols.
 * @param {string} text
 * @returns {number}
 */
function estimateTokens(text) {
  if (typeof text !== "string" || text.length === 0) return 0;

  const matches = text.match(TOKEN_PATTERN);
  if (!matches) return Math.ceil(text.length / 2);

  let tokens = 0;
  for (const seg of matches) {
    if (seg[0] === "\n") {
      tokens += seg.length;
    } else if (/^\s+$/.test(seg)) {
      tokens += Math.ceil(seg.length / 4);
    } else if (/^[A-Za-z_]/.test(seg)) {
      // Identifiers / camelCase / snake_case split into more subword tokens
      tokens += Math.max(1, Math.ceil(seg.length / 3.8));
    } else if (/^\d+$/.test(seg)) {
      tokens += Math.max(1, Math.ceil(seg.length / 2.5));
    } else {
      // Operators & punctuation clusters (e.g. "->[](){};:")
      tokens += Math.max(1, Math.ceil(seg.length / 1.5));
    }
  }

  return Math.ceil(tokens);
}

/**
 * Truncates text to fit within `maxTokens` using binary search on string length.
 * Attempts to break cleanly on a line boundary when possible.
 * @param {string} text
 * @param {number} maxTokens
 * @param {{ marker?: string, preserveTail?: boolean }} [options]
 * @returns {{ text: string, tokens: number, truncated: boolean }}
 */
function truncateToTokenBudget(text, maxTokens, options = {}) {
  if (typeof text !== "string" || text.length === 0 || maxTokens <= 0) {
    return { text: "", tokens: 0, truncated: Boolean(text && text.length > 0) };
  }

  const currentTokens = estimateTokens(text);
  if (currentTokens <= maxTokens) {
    return { text, tokens: currentTokens, truncated: false };
  }

  if (options.preserveTail) {
    const middleMarker = "\n... [middle truncated to fit token budget] ...\n";
    const middleMarkerTokens = estimateTokens(middleMarker) + 2;
    const bodyTokens = Math.max(2, maxTokens - middleMarkerTokens);
    // Keep ~65% head and ~35% tail for code/logs where both setup and failing tail matter
    const headBudget = Math.max(1, Math.floor(bodyTokens * 0.65));
    const tailBudget = Math.max(1, bodyTokens - headBudget);

    const headPart = slicePrefixByTokens(text, headBudget);
    const tailPart = sliceSuffixByTokens(text, tailBudget);
    const combined = `${headPart}${middleMarker}${tailPart}`;
    return {
      text: combined,
      tokens: estimateTokens(combined),
      truncated: true,
    };
  }

  const marker = options.marker ?? "\n... [truncated to fit token budget]";
  const markerTokens = estimateTokens(marker) + 2;
  const availableTokens = Math.max(1, maxTokens - markerTokens);
  const prefix = slicePrefixByTokens(text, availableTokens);
  const result = `${prefix}${marker}`;
  return {
    text: result,
    tokens: estimateTokens(result),
    truncated: true,
  };
}

function slicePrefixByTokens(text, maxTokens) {
  let low = 0;
  let high = text.length;
  let best = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const candidate = text.slice(0, mid);
    if (estimateTokens(candidate) <= maxTokens) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  let sliced = text.slice(0, best);
  const lastNewline = sliced.lastIndexOf("\n");
  if (lastNewline > sliced.length * 0.7) {
    sliced = sliced.slice(0, lastNewline);
  }
  return sliced.trimEnd();
}

function sliceSuffixByTokens(text, maxTokens) {
  let low = 0;
  let high = text.length;
  let best = text.length;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const candidate = text.slice(mid);
    if (estimateTokens(candidate) <= maxTokens) {
      best = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  let sliced = text.slice(best);
  const firstNewline = sliced.indexOf("\n");
  if (firstNewline !== -1 && firstNewline < sliced.length * 0.3) {
    sliced = sliced.slice(firstNewline + 1);
  }
  return sliced.trimStart();
}

/**
 * Selects the newest conversation turns that fit within `maxTokens`.
 * Adds a 4-token per-message framing overhead per chat turn.
 * @param {Array<{ role: string, content: string }>} messages
 * @param {number} maxTokens
 * @returns {{ selected: Array<{ role: string, content: string }>, tokens: number }}
 */
function fitHistoryToTokenBudget(messages, maxTokens) {
  if (!Array.isArray(messages) || messages.length === 0 || maxTokens <= 0) {
    return { selected: [], tokens: 0 };
  }

  const selectedReversed = [];
  let usedTokens = 0;
  const PER_TURN_OVERHEAD = 4;

  for (let i = messages.length - 1; i >= 0; i--) {
    const turn = messages[i];
    if (!turn || typeof turn.content !== "string" || !turn.content.trim()) {
      continue;
    }

    const turnTokens = estimateTokens(turn.content) + PER_TURN_OVERHEAD;
    if (usedTokens + turnTokens > maxTokens) {
      // If this is the very last turn and doesn't fit whole, truncate it to fit remaining budget
      if (selectedReversed.length === 0 && maxTokens > PER_TURN_OVERHEAD + 20) {
        const fitted = truncateToTokenBudget(
          turn.content,
          maxTokens - PER_TURN_OVERHEAD
        );
        if (fitted.text) {
          selectedReversed.push({ role: turn.role, content: fitted.text });
          usedTokens += fitted.tokens + PER_TURN_OVERHEAD;
        }
      }
      break;
    }

    selectedReversed.push({ role: turn.role, content: turn.content });
    usedTokens += turnTokens;
  }

  return {
    selected: selectedReversed.reverse(),
    tokens: usedTokens,
  };
}

module.exports = {
  estimateTokens,
  truncateToTokenBudget,
  fitHistoryToTokenBudget,
};

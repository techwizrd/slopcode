// @ts-check

(function initTransform(root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  /** @type {any} */ (root).SlopcodeTransform = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildApi() {
  const TOKEN_KEYS = ["codingHyphen", "codingSpace", "coding", "codeHyphen", "codeSpace", "code"];
  const PRIMARY_MODE = "slop";
  const ALT_MODE = "cuck";

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  const TARGETS_BY_MODE = {
    [PRIMARY_MODE]: {
      codingHyphen: "slop-coding",
      codingSpace: "slop coding",
      coding: "slopcoding",
      codeHyphen: "slop-code",
      codeSpace: "slop code",
      code: "slopcode"
    },
    [ALT_MODE]: {
      codingHyphen: ALT_MODE + "-coding",
      codingSpace: ALT_MODE + " coding",
      coding: ALT_MODE + "coding",
      codeHyphen: ALT_MODE + "-code",
      codeSpace: ALT_MODE + " code",
      code: ALT_MODE + "code"
    }
  };

  const INPUT_TO_KEY = {
    "vibe-coding": "codingHyphen",
    "vibe coding": "codingSpace",
    vibecoding: "coding",
    "vibe-code": "codeHyphen",
    "vibe code": "codeSpace",
    vibecode: "code",
    "slop-coding": "codingHyphen",
    "slop coding": "codingSpace",
    slopcoding: "coding",
    "slop-code": "codeHyphen",
    "slop code": "codeSpace",
    slopcode: "code"
  };

  for (let i = 0; i < TOKEN_KEYS.length; i += 1) {
    const key = TOKEN_KEYS[i];
    const altToken = TARGETS_BY_MODE[ALT_MODE][key];
    INPUT_TO_KEY[altToken] = key;
  }

  const LOOKUP_KEYS = Object.keys(INPUT_TO_KEY).sort(function byLengthDesc(a, b) {
    return b.length - a.length;
  });

  const WORD_PATTERN = new RegExp("\\b(" + LOOKUP_KEYS.map(escapeRegex).join("|") + ")\\b", "gi");

  function isAllUpper(value) {
    return value === value.toUpperCase() && value !== value.toLowerCase();
  }

  function isCapitalized(value) {
    if (value.length < 2) {
      return false;
    }

    return value[0] === value[0].toUpperCase() && value.slice(1) === value.slice(1).toLowerCase();
  }

  function applyCasePattern(target, source) {
    if (source === source.toLowerCase()) {
      return target;
    }

    if (isAllUpper(source)) {
      return target.toUpperCase();
    }

    if (isCapitalized(source)) {
      return target[0].toUpperCase() + target.slice(1);
    }

    const chars = target.split("");
    const sourceChars = source.split("");

    for (let i = 0; i < chars.length; i += 1) {
      const sourceChar = sourceChars[Math.min(i, sourceChars.length - 1)];
      if (sourceChar && sourceChar >= "A" && sourceChar <= "Z") {
        chars[i] = chars[i].toUpperCase();
      }
    }

    return chars.join("");
  }

  function normalizeMode(mode) {
    return mode === ALT_MODE ? ALT_MODE : PRIMARY_MODE;
  }

  function replaceText(input, mode) {
    const activeMode = normalizeMode(mode);
    const replacements = TARGETS_BY_MODE[activeMode];
    let count = 0;
    const output = input.replace(WORD_PATTERN, function onMatch(match) {
      const key = INPUT_TO_KEY[match.toLowerCase()];
      const replacement = key ? replacements[key] : undefined;
      if (!replacement) {
        return match;
      }

      count += 1;
      return applyCasePattern(replacement, match);
    });

    return {
      text: output,
      count: count
    };
  }

  function shouldCheckText(value) {
    return (
      /(?:vibe|slop)(?:[\s-])?cod(?:e|ing)/i.test(value) ||
      value.toLowerCase().indexOf(ALT_MODE) >= 0
    );
  }

  return {
    replaceText: replaceText,
    shouldCheckText: shouldCheckText,
    applyCasePattern: applyCasePattern,
    normalizeMode: normalizeMode,
    getAlternateModeId: function getAlternateModeId() {
      return ALT_MODE;
    }
  };
});

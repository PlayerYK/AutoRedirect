/**
 * Auto Redirect Engine - 共享重定向逻辑模块
 * 用于background.js和options.js之间共享重定向逻辑
 *
 * NOTE: 本文件中的多语言支持依赖于 `chrome.i18n.getMessage` API.
 * 由于本脚本在 Service Worker (background.js) 和选项页 (options.js) 中运行,
 * `chrome.i18n` 对象是可用的。
 */

// 实际导航不记日志。模拟时每个用例单独保存一份可筛选的日志。
function engineMessage(key, args) {
  return globalThis.chrome?.i18n?.getMessage(key, args) || "";
}

// 保留旧版测试工具使用的日志接口。
const Logger = {
  logs: [],
  maxLogs: 1000,

  // 日志级别
  LEVELS: {
    DEBUG: 0,
    INFO: 1,
    WARN: 2,
    ERROR: 3
  },

  currentLevel: 1, // 默认INFO级别

  /**
   * 添加日志
   * @param {string} message - 日志消息
   * @param {number} level - 日志级别
   * @param {object} data - 附加数据
   */
  log(message, level = this.LEVELS.INFO, data = null) {
    if (level < this.currentLevel) return;

    const timestamp = new Date().toISOString();
    const levelName = Object.keys(this.LEVELS)[level] || "UNKNOWN";

    const logEntry = {
      timestamp,
      level: levelName,
      message,
      data
    };

    this.logs.push(logEntry);

    // 限制日志数量
    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }
  },

  debug(message, data = null) {
    this.log(message, this.LEVELS.DEBUG, data);
  },

  info(message, data = null) {
    this.log(message, this.LEVELS.INFO, data);
  },

  warn(message, data = null) {
    this.log(message, this.LEVELS.WARN, data);
  },

  error(message, data = null) {
    this.log(message, this.LEVELS.ERROR, data);
  },

  /**
   * 获取所有日志
   */
  getLogs() {
    return [...this.logs];
  },

  /**
   * 清空日志
   */
  clearLogs() {
    this.logs = [];
  },

  /**
   * 设置日志级别
   */
  setLevel(level) {
    this.currentLevel = level;
  },

  /**
   * 格式化日志为HTML
   */
  formatLogsAsHtml() {
    return this.logs
      .map(log => {
        const levelClass = log.level.toLowerCase();
        const safeMessage = escapeHtml(log.message);
        const safeData = log.data
          ? ` | ${escapeHtml(engineMessage("redEngLogData") || "数据: ")}${escapeHtml(JSON.stringify(log.data))}`
          : "";
        return `<div class="log-entry log-${escapeHtml(levelClass)}">
        <span class="log-time">${escapeHtml(log.timestamp.split("T")[1].split(".")[0])}</span>
        <span class="log-level">[${escapeHtml(log.level)}]</span>
        <span class="log-message">${safeMessage}${safeData}</span>
      </div>`;
      })
      .join("");
  },

  /**
   * 格式化日志为纯文本（用于复制）
   */
  formatLogsAsText(full = false) {
    if (this.logs.length === 0) {
      return engineMessage("redEngLogNoLogs") || "暂无日志";
    }

    const header = `${engineMessage("redEngLogHeader") || "=== Auto Redirect 测试日志 ==="}\n${engineMessage("redEngLogTime") || "生成时间: "}${new Date().toLocaleString()}\n${engineMessage("redEngLogCount") || "日志条数: "}${this.logs.length}\n\n`;

    const logText = this.logs
      .map(entry => {
        const log = full ? entry : redactLog(entry);
        const time = log.timestamp.split("T")[1].split(".")[0];
        const dataStr = log.data
          ? `\n${engineMessage("redEngLogData") || "数据: "}${JSON.stringify(log.data, null, 2)}`
          : "";
        return `${time} [${log.level}] ${log.message}${dataStr}`;
      })
      .join("\n\n");

    return header + logText;
  }
};

/**
 * 转义HTML特殊字符，防止XSS注入
 * @param {string} str - 要转义的字符串
 * @returns {string} - 转义后的安全字符串
 */
function escapeHtml(str) {
  if (typeof str !== "string") return String(str);
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 校验URL协议是否安全（白名单）
 * @param {string} url - 要校验的URL
 * @returns {boolean}
 */
function isSafeUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed) || /^[^:]+$/.test(trimmed); // no protocol = relative
}

/**
 * 转义正则表达式特殊字符
 * @param {string} string - 要转义的字符串
 * @returns {string} - 转义后的字符串
 */
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Escape user text before adding protocol helpers. Only user-written stars
// capture values. Internal prefixes must never expose a parent directory.
function processPatternWithCaptures(pattern, htmlPath = false) {
  const parts = pattern.split("*");
  const captureCount = parts.length - 1;
  // A wildcard in a bare filename or implicit host cannot consume a slash.
  const firstSegmentStars = htmlPath ? pattern.split("/", 1)[0].split("*").length - 1 : 0;
  const regex = parts
    .map((literal, index) => {
      if (index === 0) return escapeRegExp(literal);
      const wildcard = !htmlPath ? ".*" : index <= firstSegmentStars ? "[^/?#]*" : "[^?#]*";
      return "(" + wildcard + (index === captureCount ? ")" : "?)") + escapeRegExp(literal);
    })
    .join("");
  return { regex, captureCount };
}

function processMatchPattern(pattern) {
  const raw = pattern.trim();
  const exact = raw.startsWith("=");
  const prefix = !exact && (raw.startsWith("^") || raw.endsWith("*"));
  const suffix = !exact && !prefix && (raw.startsWith("*") || raw.endsWith("$"));
  if (!exact && !prefix) {
    const value = suffix && raw.endsWith("$") ? raw.slice(0, -1) : raw;
    const { regex, captureCount } = processPatternWithCaptures(value);
    return { type: suffix ? "suffix" : "contains", regex: regex + (suffix ? "$" : ""), captureCount };
  }

  let value = raw.replace(/^[=^]/, "");
  if (exact && /^https?:\/\/[^/?#]+\/$/i.test(value)) value = value.slice(0, -1);
  const explicit = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
  // A path-like query value or fragment cannot supply an implicit HTML filename.
  const htmlPath = !explicit && /\.html?$/i.test(value) && !/[?#]/.test(value);
  const { regex, captureCount } = processPatternWithCaptures(value, htmlPath);
  const compiled = { type: exact ? "exact" : "prefix", captureCount };
  // Cheap rejection for complete literal web URLs. Keep the same RegExp
  // for possible matches, including the existing root-slash handling.
  if (exact && !captureCount && /^https?:\/\/[\x21-\x7e]+$/i.test(value)) compiled.literal = value.toLowerCase();
  let source = regex;
  if (!explicit) {
    const bare = "(?![a-z][a-z0-9+.-]*://)";
    if (/^(?:[a-z]:\\|\/)/i.test(value)) {
      source = (htmlPath ? "(?:(?:https?|file)://|" + bare + ")[^?#]*?" : ".*?") + regex;
      compiled.legacyFileOffset = 1;
      compiled.legacyWebOffset = 1;
    } else if (/\.html?$/i.test(value)) {
      // A directory such as docs.v1 is also a valid host spelling. Only
      // permit the implicit directory prefix on file inputs in that case.
      const hostPath = /^(?:[^./?#]+\.[^/?#]+|[^/?#]+:\d+|localhost)[/?#]/i.test(value);
      // Start at the first complete named directory, even if its name repeats.
      // A bare filename like *.html still starts after the last directory.
      // Require the slash following the authority and never scan into a query.
      const directory = /^[^/*?#]+\//.test(value) ? "[^?#]*?/" : "[^?#]*/";
      source = hostPath
        ? "(?:https?://|file://" + directory + ")" + regex
        : "(?:(?:https?|file)://" + directory + "|" + bare + ")" + regex;
      // Legacy bare HTML rules had one prefix and N stars in the web
      // alternative, then another prefix before the file alternative.
      compiled.legacyFileOffset = captureCount + 2;
      if (!hostPath) compiled.legacyWebOffset = 1;
    } else if (
      /:\d+/.test(value) ||
      /^localhost[/?#]/i.test(value) ||
      (value.includes(".") && /[/*?]/.test(value)) ||
      /^[a-z][a-z0-9_-]*\*?$/i.test(value)
    ) {
      source = "https?://" + regex;
    } else if (value.includes(".") || value.includes("localhost")) {
      source = "https?://(?:[^/?#]*\\.)?" + regex + "(?:[:/].*)?";
    }
  }
  compiled.regex = "^" + source + (exact ? "$" : "");
  return compiled;
}

// 0.2.19 counted generated path prefixes as captures. Keep aliases for
// the old wildcard numbers without making the prefix itself accessible.
function legacyCaptureOffset(compiled, url) {
  if (/^file:\/\//i.test(url)) return compiled.legacyFileOffset;
  if (/^https?:\/\//i.test(url)) return compiled.legacyWebOffset;
}

function captureIndex(index, offset, count) {
  return offset && index > offset && index <= offset + count ? index - offset : index;
}

function hasCapture(index, { captureCount, legacyFileOffset, legacyWebOffset }) {
  return (
    index > 0 &&
    (captureIndex(index, legacyFileOffset, captureCount) <= captureCount ||
      captureIndex(index, legacyWebOffset, captureCount) <= captureCount)
  );
}

// Only implicit path matches have aliases. Show both available references
// when their old and new numbering do not conflict.
function legacyCaptureLabels(offset, captures) {
  return captures.map((_, i) => {
    const index = i + 1;
    const alias = "{" + (index + offset) + "}";
    return captureIndex(index, offset, captures.length) === index ? "{" + index + "}/" + alias : alias;
  });
}

/**
 * 解析目标URL模板中的占位符
 * @param {string} template - 目标URL模板
 * @returns {Array} - 占位符信息数组
 */
function parseUrlTemplate(template) {
  const placeholders = [];
  const regex = /\{(\d+)\}/g;
  let match;

  while ((match = regex.exec(template)) !== null) {
    placeholders.push({
      placeholder: match[0], // '{1}'
      index: parseInt(match[1]), // 1
      position: match.index // 在字符串中的位置
    });
  }

  // 按索引从大到小排序，避免替换时的位置冲突
  placeholders.sort((a, b) => b.index - a.index);

  return placeholders;
}

/**
 * 与真实匹配使用同一次捕获的结果，避免模板替换时二次匹配或解释捕获内容中的 $、{1}。
 * 保留直接传入原始模式和处理后模式的调用方式。
 */
function performTemplateReplacement(url, pattern, template, processedPattern, match) {
  if (!/\{\d+\}/.test(template)) return normalizeTargetUrl(template, url);
  if (!match) {
    try {
      match = matchUrlVariants(urlVariants(url), new RegExp(processedPattern.regex, "i"));
    } catch {
      return null;
    }
  }
  if (!match) return null;
  const { captureCount } = processedPattern;
  const offset = legacyCaptureOffset(processedPattern, url);
  let incompatible = false;
  const target = template.replace(/\{(\d+)\}/g, (placeholder, number) => {
    const index = captureIndex(Number(number), offset, captureCount);
    if (index > 0 && index <= captureCount) return match[index] || "";
    // A legacy alias belonging only to the other protocol cannot supply
    // this destination. Genuinely out-of-range placeholders stay literal.
    if (hasCapture(index, processedPattern)) incompatible = true;
    return placeholder;
  });
  return incompatible ? null : normalizeTargetUrl(target, url);
}

function normalizeTargetUrl(targetUrl, originalUrl) {
  if (!targetUrl || !targetUrl.trim()) return targetUrl;
  const target = targetUrl.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target) || target.startsWith("/")) return target;
  const protocol = /^http:\/\//i.test(originalUrl) ? "http://" : "https://";
  return protocol + target;
}

// 顺序与原有引擎一致，只去掉根路径末尾的斜杠，若匹配失败再试原地址。
function urlVariants(url) {
  if (/^https?:\/\/[^/?#]+\/$/i.test(url)) return [url.slice(0, -1), url];
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) return [url, "http://" + url, "https://" + url];
  return [url];
}

function matchUrlVariants(variants, regex) {
  for (const input of variants) {
    const match = regex.exec(input);
    if (match) return match;
  }
  return null;
}

function testUrlMatch(url, regexPattern) {
  try {
    return !!matchUrlVariants(urlVariants(url), new RegExp(regexPattern, "i"));
  } catch {
    return false;
  }
}

// New drafts distinguish Markdown headings ("#### Title") from missing sources.
function isRuleComment(raw) {
  const line = raw.trimStart();
  if (!line.startsWith("#")) return false;
  if (!/^####(?!#)/.test(line)) return true;
  const rest = line.slice(4);
  if (!rest.trim()) return true;
  if (!/^\s/.test(rest)) return false;
  return !/^(?:[a-z][a-z0-9+.-]*:\/\/|\/|localhost(?:[:/?#]|$)|[^\s.]+\.[^\s]+$)/i.test(rest.trim());
}

// Before 0.2.24 every # prefix was a comment, including "####example.org".
// Moving a saved heading must not turn it into an error. Accept only as many
// copies as occur in either stored version, never additional empty sources.
function storedHeadingCounts(state) {
  const permitted = new Map();
  for (const text of [state.text, state.backup?.text]) {
    if (!text) continue;
    const counts = new Map();
    for (const raw of text.split(/\r\n?|\n/)) {
      const line = raw.trim();
      if (!line.startsWith("####") || isRuleComment(line)) continue;
      const count = (counts.get(line) || 0) + 1;
      counts.set(line, count);
      if (count > (permitted.get(line) || 0)) permitted.set(line, count);
    }
  }
  return permitted;
}

/**
 * 一次解析供编辑器、模拟和后台共用。错误行不进入运行规则，警告不改写用户原文。
 * 正则只在解析时编译，不随规则对象序列化，批量模拟复用同一份规则。
 */
function analyzeRules(text, storedState) {
  const rules = [];
  const diagnostics = [];
  if (typeof text !== "string" || !text) return { rules, diagnostics };

  const seen = new Set();
  let headings;
  text.split("\n").forEach((raw, index) => {
    const line = raw.trim();
    if (!line || isRuleComment(line)) return;
    const lineNumber = index + 1;
    const report = (severity, code) => diagnostics.push({ lineNumber, severity, code });
    const parts = line.split("####");
    if (parts.length < 2) return report("error", "missingSeparator");

    const originalPattern = parts[0].trim();
    if (!originalPattern) {
      if (storedState) {
        headings ??= storedHeadingCounts(storedState);
        const remaining = headings.get(line);
        if (remaining) {
          headings.set(line, remaining - 1);
          return;
        }
      }
      return report("error", "emptySource");
    }
    const urlStr = parts[1].replace(/\r/g, "");
    let processedPattern, matcher;
    try {
      processedPattern = processMatchPattern(originalPattern);
      matcher = new RegExp(processedPattern.regex, "i");
    } catch {
      return report("error", "invalidPattern");
    }

    const { captureCount } = processedPattern;
    const rule = {
      lineNumber,
      regStr: processedPattern.regex,
      urlStr,
      matchType: processedPattern.type,
      captureCount,
      originalPattern,
      originalRule: line,
      processedPattern
    };
    Object.defineProperty(rule, "matcher", { value: matcher });
    rules.push(rule);

    if (parts.length > 2) report("warning", "extraSeparator");
    if (urlStr.includes("{") && parseUrlTemplate(urlStr).some(({ index }) => !hasCapture(index, processedPattern))) {
      report("warning", "placeholderRange");
    }
    if (/^[=^]?(?:(?:https?|file):\/\/)?\**\$?$/i.test(originalPattern)) {
      report("warning", "broadPattern");
    }
    const pair = originalPattern.toLowerCase() + "####" + urlStr.trim();
    if (seen.has(pair)) report("warning", "duplicateTarget");
    seen.add(pair);
  });
  return { rules, diagnostics };
}

function parseRedirectRules(text) {
  return analyzeRules(text).rules;
}

// 目标为空时提取匹配部分之后的内容，只解码一次。
function extractUrlFromPattern(url, originalPattern) {
  const source = originalPattern.replace(/^[=^*]/, "").replace(/[*$]$/, "");
  const escaped = escapeRegExp(source).replace(/\\\*/g, ".*?");
  const raw = url.match(new RegExp(escaped + "(.*)$", "i"))?.[1];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function findRedirectMatches(url, rules, log) {
  const variants = urlVariants(url);
  const lower = variants.map(value => value.toLowerCase());
  const seen = new Set();
  const rule_info = [];
  for (const rule of rules) {
    const literal = rule.processedPattern?.literal;
    if (literal && !lower.includes(literal)) continue;
    const match = matchUrlVariants(variants, rule.matcher || new RegExp(rule.regStr, "i"));
    if (!match) continue;
    const { originalPattern, urlStr, lineNumber, matchType, captureCount } = rule;
    const captures = match.slice(1, captureCount + 1).map(value => value ?? "");
    log?.("DEBUG", "redEngLogRuleMatchSuccess", { lineNumber, matchType, captures, pattern: originalPattern });

    let target;
    if (urlStr.trim()) {
      target = performTemplateReplacement(url, originalPattern, urlStr, rule.processedPattern, match);
    } else {
      const extracted = extractUrlFromPattern(url, originalPattern);
      if (!extracted?.trim()) {
        log?.("WARN", "redEngLogUrlExtractInvalid", { lineNumber });
        continue;
      }
      target = normalizeTargetUrl(extracted, url);
    }
    if (!target?.trim()) continue;
    // A relative URL and its absolute spelling are one destination. Keep the first
    // rule's spelling and line number for legacy consumers and the test report.
    const parsed = parseDestination(target, url);
    const key = parsed?.href ?? target;
    if (seen.has(key)) {
      log?.("DEBUG", "redEngLogDuplicateTarget", { lineNumber, target });
      continue;
    }
    seen.add(key);
    const unsupported = !!parsed && !isExecutableProtocol(parsed);
    const offset = legacyCaptureOffset(rule.processedPattern, url);
    rule_info.push({
      url: target,
      resolved: parsed && !unsupported ? parsed.href : null,
      ...(unsupported && { previewUrl: parsed.href }),
      ...(offset && { captureLabels: legacyCaptureLabels(offset, captures) }),
      rule: rule.originalRule || originalPattern + "####" + urlStr,
      pattern: originalPattern,
      matchType,
      captureCount,
      originalTemplate: urlStr,
      lineNumber,
      captures
    });
  }
  return { result_list: rule_info.map(match => match.url), rule_info };
}

function isExecutableProtocol(url) {
  return url.protocol === "http:" || url.protocol === "https:" || url.protocol === "file:";
}

function parseDestination(value, source) {
  try {
    // Only relative destinations use a base. Parsing "https://" against a base
    // must never turn a missing authority into the current host.
    const relative = value.startsWith("/");
    const base = relative && !/^[a-z][a-z0-9+.-]*:\/\//i.test(source) ? "https://" + source : source;
    if (/^(?:https?:)?\/\/[^/?#]*\s/i.test(value) || /^https?:\/\/(?:[/?#]|$)/i.test(value)) return null;
    const url = relative ? new URL(value, base) : new URL(value);
    // Some Chromium versions accept escaped spaces in hostnames.
    if (/%20/i.test(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

// HTTP(S) main-frame webRequest events omit the fragment. File URL tab
// updates include it. Keep the full destination for display and tabs.update.
function navigationAddressKey(value) {
  const url = new URL(value);
  if (url.protocol === "http:" || url.protocol === "https:") url.hash = "";
  return url.href;
}

function fileDestination(target, time) {
  const timed = new URL(target);
  timed.searchParams.set("t", String(time));
  return timed.href;
}

function classifyTargets(matches, visited, hops, limit) {
  if (matches.length > 1) return "multiple";
  const next = navigationAddressKey(matches[0].resolved || matches[0].previewUrl);
  if (visited.has(next)) return "cycle";
  return hops >= limit ? "limit" : "single";
}

/**
 * visited 已含本次地址。hops 只统计已执行的自动跳转。
 * 即使额度用尽也要判断当前地址是否已经结束或需要用户选择。
 */
function decideStep(url, rules, visited, hops, limit = 5, log) {
  const { rule_info } = findRedirectMatches(url, rules, log);
  const matches = rule_info.filter(match => match.resolved);
  if (matches.length) return { type: classifyTargets(matches, visited, hops, limit), matches };
  if (!rule_info.length) return { type: "final", matches };
  const invalid = rule_info.find(match => !match.previewUrl);
  if (invalid) return { type: "error", matches, invalid };
  return { type: "unsupported", matches, preview: rule_info };
}

// 仅复制已知事件的静态消息和数字。原始日志可能含有内嵌地址、凭据和文件路径。
function redactLog(entry) {
  const { timestamp, level, event } = entry;
  const data = {};
  for (const name of ["lineNumber", "step", "ruleCount", "matchCount", "hops", "limit"]) {
    if (Number.isInteger(entry.data?.[name])) data[name] = entry.data[name];
  }
  const message = event ? engineMessage(event) || event : "…";
  return { timestamp, level, message, data };
}

function parseTestInput(input) {
  if (typeof input !== "string" || !input.trim()) return null;
  return parseDestination(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : "https://" + input);
}

/**
 * 一次模拟只使用传入的规则快照，不发起导航，不修改其他用例的日志。
 * cycle 和 limit 的 targetUrl 是未执行的目标，可以查看责任行和捕获值。
 */
function simulate(inputUrl, rules, limit = 5) {
  const logs = [];
  const steps = [];
  const visited = new Set();
  let url = inputUrl;
  let displayUrl = inputUrl;
  let simulationOnly = false;
  let hops = 0;

  function log(level, event, data) {
    if (logs.length >= Logger.maxLogs) {
      if (level === "DEBUG") return;
      logs.shift();
    }
    logs.push({
      timestamp: new Date().toISOString(),
      level,
      event,
      message: engineMessage(event) || event,
      data
    });
  }

  try {
    const input = parseTestInput(inputUrl);
    if (!input) {
      log("ERROR", "options_test_error_header", { inputUrl });
      return { status: "error", errorKind: "input", steps, logs };
    }
    if (!Array.isArray(rules) || !Number.isSafeInteger(limit) || limit < 0) throw new TypeError("Invalid simulation");
    simulationOnly = !isExecutableProtocol(input);
    const initialKey = navigationAddressKey(input.href);
    // Use the same HTTPS default for parsing and matching. Trying both schemes
    // would combine destinations that no single browser request can reach.
    if (input.protocol === "http:" || input.protocol === "https:") {
      url = initialKey;
      if (!/^https?:\/\//i.test(inputUrl)) displayUrl = input.href;
    }
    visited.add(initialKey);
    log("INFO", "redEngLogChainTestStart", { inputUrl, ruleCount: rules.length, limit });
    while (true) {
      const step = hops + 1;
      log("DEBUG", "redEngLogUrlVisited", { step, url });
      const decision = decideStep(url, rules, visited, hops, limit, log);
      let { type, matches } = decision;
      if (type === "unsupported") {
        simulationOnly = true;
        matches = decision.preview;
        type = classifyTargets(matches, visited, hops, limit);
      }
      const current = { step, type, url: displayUrl };
      steps.push(current);

      if (type === "final") {
        current.message = engineMessage(hops ? "redEngChainEnd" : "redEngNoRuleMatched");
        log("INFO", "redEngLogChainEnded", { hops, finalUrl: url });
        return { status: hops ? "redirected" : "unmatched", steps, logs, simulationOnly };
      }
      if (type === "multiple") {
        current.matches = matches;
        current.message = engineMessage("redEngMultipleMatches", [String(matches.length)]);
        log("INFO", "redEngLogMultiRuleMatch", { step, matchCount: matches.length, matches });
        return { status: type, steps, logs, simulationOnly };
      }

      const {
        url: targetUrl,
        resolved,
        previewUrl,
        lineNumber,
        captures,
        captureLabels,
        rule,
        pattern,
        matchType
      } = decision.invalid || matches[0];
      Object.assign(current, { targetUrl, lineNumber, captures, rule, pattern, matchType });
      if (captureLabels) current.captureLabels = captureLabels;
      const detail = { step, lineNumber, fromUrl: url, toUrl: targetUrl };
      if (type === "error") {
        log("ERROR", "options_test_error_header", detail);
        return { status: "error", errorKind: "target", steps, logs, simulationOnly };
      }
      if (type === "cycle") {
        current.message = engineMessage("redEngCycleDetected");
        log("ERROR", "redEngLogCycleDetected", detail);
        return { status: type, steps, logs, simulationOnly };
      }
      if (type === "limit") {
        current.message = engineMessage("redEngMaxRedirects", [String(limit)]);
        log("WARN", "redEngLogMaxRedirectsReached", { ...detail, limit });
        return { status: type, steps, logs, simulationOnly };
      }
      log("INFO", "redEngLogSingleRuleMatch", detail);
      // Preserve legacy spelling of a bare root in the report, but always
      // match the next hop against the address Chrome will actually observe.
      const next = resolved || previewUrl;
      displayUrl = next === targetUrl + "/" ? targetUrl : next;
      // Keep the rule's original target readable. A later rule must see
      // the cache-busting query that file navigation sends to the browser.
      if (resolved && url.startsWith("file:")) {
        current.fileTimestamp = true;
        visited.add(navigationAddressKey(next));
        url = navigationAddressKey(fileDestination(next, Date.now()));
      } else url = navigationAddressKey(next);
      visited.add(url);
      hops++;
    }
  } catch (error) {
    log("ERROR", "options_test_error_header", { inputUrl, error: error.message });
    return { status: "error", errorKind: "execution", steps, logs, simulationOnly };
  }
}

function testRedirectChain(inputUrl, jumpList, maxSteps = 5) {
  const { steps, logs } = simulate(inputUrl, parseRedirectRules(jumpList), maxSteps);
  Logger.logs = logs.filter(entry => Logger.LEVELS[entry.level] >= Logger.currentLevel);
  return steps;
}

const redirectEngineApi = {
  Logger,
  escapeHtml,
  isSafeUrl,
  processMatchPattern,
  processPatternWithCaptures,
  parseUrlTemplate,
  performTemplateReplacement,
  normalizeTargetUrl,
  escapeRegExp,
  testUrlMatch,
  isRuleComment,
  parseRedirectRules,
  extractUrlFromPattern,
  findRedirectMatches,
  testRedirectChain,
  analyzeRules,
  decideStep,
  addressKey: navigationAddressKey,
  fileDestination,
  simulate,
  redactLog
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = redirectEngineApi;
} else {
  globalThis.RedirectEngine = redirectEngineApi;
}

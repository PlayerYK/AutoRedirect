const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  Logger,
  addressKey,
  analyzeRules,
  findRedirectMatches,
  parseRedirectRules,
  testRedirectChain,
  simulate,
  decideStep,
  redactLog
} = require("../src/script/redirect-engine.js");

const root = "http://127.0.0.1:43127/";
const rule = (from, to) => "=" + root + from + "####" + root + to;
const run = (input, text, limit) => simulate(root + input, parseRedirectRules(text), limit);
const mixed = [
  rule("old/*", "new/{1}"),
  rule("a", "b"),
  rule("b", "a"),
  rule("pick", "stage"),
  rule("pick", "prod"),
  rule("pick2", "east"),
  rule("pick2", "west")
].join("\n");

test("T09: diagnostics use original lines, retain old syntax and skip invalid rules", () => {
  const text = [
    "",
    " # comment",
    "bad rule",
    "####missing",
    "# ignored####rule",
    "=literal.example/(####literal", // Q10: unpaired punctuation is a valid literal URL character.
    "go?url=####",
    "x####first####ignored",
    "x####first",
    "foo/*####test/{0}/{2}",
    "*####all",
    ""
  ].join("\r\n");
  const { rules, diagnostics } = analyzeRules(text);
  assert.deepEqual(
    rules.map(r => r.lineNumber),
    [6, 7, 8, 9, 10, 11]
  );
  assert.deepEqual(
    rules.map(r => r.urlStr),
    ["literal", "", "first", "first", "test/{0}/{2}", "all"]
  );
  assert.deepEqual(
    diagnostics.map(d => [d.lineNumber, d.severity, d.code]),
    [
      [3, "error", "missingSeparator"],
      [4, "error", "emptySource"],
      [8, "warning", "extraSeparator"],
      [9, "warning", "duplicateTarget"],
      [10, "warning", "placeholderRange"],
      [11, "warning", "broadPattern"]
    ]
  );
  assert.deepEqual(analyzeRules(null), { rules: [], diagnostics: [] });
  assert.deepEqual(parseRedirectRules(text), rules);
});

test("T10: four batch statuses are mutually exclusive, candidates and lines remain distinct", () => {
  const { rules, diagnostics } = analyzeRules(mixed);
  assert.deepEqual(diagnostics, []);
  const results = ["old/docs?lang=zh", "other", "a", "pick"].map(path => simulate(root + path, rules));
  assert.deepEqual(
    results.map(v => v.status),
    ["redirected", "unmatched", "cycle", "multiple"]
  );
  assert.equal(results[0].steps.at(-1).url, root + "new/docs?lang=zh");
  assert.deepEqual(results[0].steps[0].captures, ["docs?lang=zh"]);
  assert.deepEqual(
    results[1].steps.map(v => v.type),
    ["final"]
  );
  assert.deepEqual(
    results[2].steps.map(v => v.lineNumber),
    [2, 3]
  );
  assert.deepEqual(
    results[3].steps[0].matches.map(v => v.lineNumber),
    [4, 5]
  );
  assert.deepEqual(
    simulate(root + "pick2", rules).steps[0].matches.map(v => v.lineNumber),
    [6, 7]
  );
});

test("T10: invalid input or a failed match yields an isolated error", () => {
  const rules = parseRedirectRules(mixed);
  for (const input of ["", "  ", "http://", "bad address", null]) {
    const result = simulate(input, rules);
    assert.equal(result.status, "error");
    assert.equal(result.logs.at(-1).level, "ERROR");
  }
  assert.equal(simulate(root, [{ regStr: "(" }]).status, "error");
  assert.equal(simulate(root + "pick", rules).status, "multiple");
});

test("T11: only completed automatic hops count, with no spurious limit on final or multiple", () => {
  const chain = [rule("a", "b"), rule("b", "c")];
  const result = (...extra) => run("a", [...chain, ...extra].join("\n"), 2);
  assert.deepEqual(
    result().steps.map(v => v.type),
    ["single", "single", "final"]
  );
  assert.equal(result().status, "redirected");
  assert.equal(result(rule("c", "d"), rule("c", "e")).status, "multiple");
  const limited = result(rule("c", "d"));
  assert.equal(limited.status, "limit");
  assert.equal(limited.steps.at(-1).url, root + "c");
  assert.equal(limited.steps.at(-1).targetUrl, root + "d");
  assert.equal(limited.steps.at(-1).lineNumber, 3);
  assert.equal(result(rule("c", "a")).status, "cycle");
  assert.equal(run("a", mixed, 0).status, "limit");
  assert.equal(run("other", mixed, 0).status, "unmatched");
  assert.equal(run("pick", mixed, 0).status, "multiple");
});

test("Q13: exact URL filtering agrees with the regex path and preserves mixed match order", () => {
  const rules = parseRedirectRules(
    [
      "=https://A.example/####https://target.example/root",
      "=https://a.example/Doc?q=1####https://target.example/literal",
      "=https://a.example/*####https://target.example/{1}",
      "=https://a.example/doc?q=1####https://target.example/second",
      "=a.example/doc?q=1####https://target.example/bare",
      "=https://a.example/文####https://target.example/path",
      "^https://a.example/####https://target.example/prefix"
    ].join("\n")
  );
  const full = rules.map(r => ({ ...r, processedPattern: { ...r.processedPattern, literal: undefined } }));
  for (const input of [
    "https://a.example",
    "https://a.example/",
    "https://a.example/DOC?q=1",
    "a.example/doc?q=1",
    "https://a.example/docXq=1",
    "https://a.example/文",
    "https://other.example/"
  ]) {
    assert.deepEqual(findRedirectMatches(input, rules), findRedirectMatches(input, full));
  }
  assert.deepEqual(
    findRedirectMatches("https://a.example/doc?q=1", rules).rule_info.map(r => r.lineNumber),
    [2, 3, 4, 5, 7]
  );
});

test("T11: shared runtime decision stops before a repeated target, including canonical roots", () => {
  const rules = parseRedirectRules(mixed);
  const visited = new Set([root + "a", root + "b"]);
  const decision = decideStep(root + "b", rules, visited, 1);
  assert.equal(decision.type, "cycle");
  assert.equal(decision.matches[0].lineNumber, 3);
  assert.equal(decision.matches[0].url, root + "a");
  assert.equal(run("same", rule("same", "same")).status, "cycle");
  const rootLoop = "=https://example.org/####https://EXAMPLE.ORG";
  assert.deepEqual(
    testRedirectChain("https://example.org/", rootLoop, 1).map(s => s.type),
    ["cycle"]
  );
});

test("T12: simulation keeps per-input logs, copying omits addresses, paths, captures and credentials", () => {
  Logger.clearLogs();
  const source = "https://user:pwd@old.example/private/%2Ftoken?q=https://embedded.example#secret";
  const rules = parseRedirectRules("=https://user:pwd@old.example/*####file:///home/alice/{1}");
  const first = simulate(source, rules);
  const second = run("a", mixed);
  assert.deepEqual(Logger.getLogs(), []);
  assert.notEqual(first.logs, second.logs);
  assert.ok(JSON.stringify(first.logs).includes("alice"));
  assert.ok(!JSON.stringify(second.logs).includes("alice"));
  const debug = first.logs.filter(item => item.level === "DEBUG").map(redactLog);
  assert.ok(debug.some(entry => entry.data.lineNumber === 1));
  assert.ok(debug.every(entry => entry.level === "DEBUG"));
  assert.doesNotMatch(JSON.stringify(first.logs.map(redactLog)), /user|pwd|example|secret|alice|token|file:|private/);
  assert.equal(first.steps[0].url, source);
  assert.equal(first.steps[0].captures[0], "private/%2Ftoken?q=https://embedded.example");
  assert.equal(
    findRedirectMatches(source, rules).rule_info[0].captures[0],
    "private/%2Ftoken?q=https://embedded.example#secret"
  );
  assert.equal(second.logs.at(-1).level, "ERROR");
});

test("T13: preserve order, deduplication, actual captures and literal text in replacements", () => {
  const raw = "$&-{2}";
  const text = [rule("user/*/*", "new/{2}/{1}/{2}"), rule("user/*/*", "new/{2}/{1}/{2}")].join("\n");
  const result = run("user/jane/" + raw, text);
  assert.equal(result.status, "redirected");
  assert.equal(result.steps[0].lineNumber, 1);
  const encoded = "$&-%7B2%7D";
  assert.deepEqual(result.steps[0].captures, ["jane", encoded]);
  assert.equal(result.steps[0].targetUrl, root + "new/" + encoded + "/jane/" + encoded);
  const original = findRedirectMatches(root + "user/jane/" + raw, parseRedirectRules(text));
  assert.deepEqual(original.rule_info[0].captures, ["jane", raw]);
  assert.deepEqual(original.result_list, [root + "new/" + raw + "/jane/" + raw]);
  const bare = simulate("https://dev.localhost/page", parseRedirectRules("^dev.localhost####https://test.local"));
  assert.deepEqual(bare.steps[0].captures, []);
});

test("T13: preserve one-pass URL extraction and legacy out-of-range placeholders", () => {
  const result = run("jump?to=https%3A%2F%2Fnew.example%2F%252F", "jump?to=####");
  assert.equal(result.steps[0].targetUrl, "https://new.example/%2F");
  assert.equal(run("jump?to=", "jump?to=####").status, "unmatched");
  const warning = run("x/docs", rule("x/*", "{1}/{2}"));
  assert.equal(warning.steps[0].targetUrl, root + "docs/{2}");
  const noWildcard = run("a", "^127.0.0.1####https://new.example/{1}");
  assert.equal(noWildcard.steps[0].targetUrl, "https://new.example/{1}");
});

test("T13: preserve custom scheme targets for simulation and resolve relative hops against their source", () => {
  const custom = run("a", "=" + root + "a####electron-app://dashboard");
  assert.equal(custom.steps[0].targetUrl, "electron-app://dashboard");
  const relative = "=" + root + "a####/b";
  assert.equal(run("a", relative + "\n" + rule("b", "end")).steps.at(-1).url, root + "end");
  assert.equal(run("a", "=" + root + "a####/a").status, "cycle");
});

test("Q02: simulation and navigation use the same normalized address at each hop", () => {
  assert.equal(run("a", rule("a", "a#other")).status, "cycle");
  assert.equal(addressKey(root + "a#other"), root + "a");
  assert.equal(addressKey("file:///tmp/demo.html#section"), "file:///tmp/demo.html#section");
  const encoded = encodeURIComponent("中文");
  const chain = [rule("a", "中文#section"), rule(encoded, "done")].join("\n");
  const result = run("a", chain);
  assert.equal(result.status, "redirected");
  assert.equal(result.steps.at(-1).url, root + "done");
  assert.deepEqual(
    result.steps.map(s => s.lineNumber),
    [1, 2, undefined]
  );
  assert.equal(run("a", rule("a", "中文#section")).steps.at(-1).url, root + encoded + "#section");
  const rules = parseRedirectRules(["=" + root + "a####/b", rule("a", "b")].join("\n"));
  const decision = decideStep(root + "a", rules, new Set([root + "a"]), 0);
  assert.equal(decision.type, "single");
  assert.equal(decision.matches[0].lineNumber, 1);
  assert.equal(decision.matches[0].resolved, root + "b");
  assert.equal(simulate(root + "a", rules).steps.at(-1).url, root + "b");
});

test("Q02: the first request uses Chrome's serialized URL and preserves the original input for display", () => {
  const encoded = encodeURIComponent("中文");
  const rules = parseRedirectRules(
    ["=https://x.test/a####/b", "=https://x.test/" + encoded + "####/b", "=https://x.test/a#foo####/wrong"].join("\n")
  );
  for (const [input, line] of [
    ["https://x.test/a#foo", 1],
    ["https://x.test/中文", 2],
    ["https://X.test:443/dir/../中文#part", 2]
  ]) {
    const { status, steps } = simulate(input, rules);
    assert.equal(status, "redirected");
    assert.equal(steps[0].url, input);
    assert.equal(steps[0].lineNumber, line);
    assert.equal(steps.at(-1).url, "https://x.test/b");
  }
  assert.deepEqual(findRedirectMatches("https://x.test/a#foo", rules).result_list, ["/wrong"]);
  assert.equal(simulate("https://x.test/a#foo", rules.slice(2)).status, "unmatched");
  const rewrite = parseRedirectRules("old-domain.com/*####new-domain.com/{1}");
  const original = "https://old-domain.com/docs?lang=zh#start";
  assert.deepEqual(findRedirectMatches(original, rewrite).result_list, ["https://new-domain.com/docs?lang=zh#start"]);
  assert.equal(simulate(original, rewrite).steps.at(-1).url, "https://new-domain.com/docs?lang=zh");
});

test("Q02/Q03: report the right error type and consider only executable choices", () => {
  assert.equal(simulate("bad address", []).errorKind, "input");
  assert.equal(simulate(root, [{ regStr: "(" }]).errorKind, "execution");
  const from = "=" + root + "a####";
  for (const bad of ["https://", "https://example.com:99999/", "https://bad host/"]) {
    const invalid = run("a", "\n" + from + bad);
    assert.equal(invalid.status, "error");
    assert.equal(invalid.errorKind, "target");
    assert.equal(invalid.steps.at(-1).lineNumber, 2);
    assert.equal(invalid.steps.at(-1).targetUrl, bad);
  }
  const custom = from + "custom://action";
  assert.equal(run("a", custom).simulationOnly, true);
  assert.equal(simulate("app://page", parseRedirectRules("app://####https://example.org")).simulationOnly, true);
  const customSource = simulate("demo-app://page/start", parseRedirectRules("=demo-app://page/start####/next"));
  assert.equal(customSource.status, "redirected");
  assert.equal(customSource.simulationOnly, true);
  assert.equal(customSource.steps.at(-1).url, "demo-app://page/next");
  const mixed = [custom, from + "https://", from + "/go", rule("a", "go")].join("\n");
  const single = run("a", mixed);
  assert.equal(single.status, "redirected");
  assert.equal(single.steps[0].lineNumber, 3);
  assert.equal(single.steps.at(-1).url, root + "go");
  assert.ok(!single.simulationOnly);
  const pair = run("a", mixed + "\n" + rule("a", "other"));
  assert.equal(pair.status, "multiple");
  assert.deepEqual(
    pair.steps[0].matches.map(m => m.resolved),
    [root + "go", root + "other"]
  );
});

test("Q04: file helper expressions never capture implicit parent directories", () => {
  const input = "file:///Users/name/docs/index.html";
  for (const [source, ref] of [
    ["=/docs/*.html", 1],
    ["=/docs/*.html", 2],
    ["=docs/*.html", 4]
  ]) {
    const { rules, diagnostics } = analyzeRules(source + "####https://example.org/{" + ref + "}");
    assert.deepEqual(diagnostics, []);
    const result = simulate(input, rules);
    assert.equal(result.steps[0].targetUrl, "https://example.org/index");
    assert.deepEqual(result.steps[0].captures, ["index"]);
    assert.equal(rules[0].captureCount, 1);
  }
  const double = parseRedirectRules("=/docs/*/*.html####https://example.org/{2}/{3}");
  const match = simulate("file:///Users/name/docs/guide/start.html", double).steps[0];
  assert.deepEqual(match.captures, ["guide", "start"]);
  assert.deepEqual(match.captureLabels, ["{1}/{2}", "{3}"]);
  assert.equal(match.targetUrl, "https://example.org/guide/start");
  const explicit = analyzeRules("=file:///Users/*/docs/*.html####https://example.org/{2}/{3}");
  assert.equal(explicit.diagnostics[0].code, "placeholderRange");
  assert.equal(simulate(input, explicit.rules).steps[0].targetUrl, "https://example.org/index/{3}");
  const web = run("docs/index.html", "=/docs/*.html####https://example.org/{1}/{2}");
  assert.equal(web.steps[0].targetUrl, "https://example.org/index/index");
  assert.deepEqual(web.steps[0].captureLabels, ["{1}/{2}"]);
  const webLegacy = simulate(
    "https://x.test/docs/index.html",
    parseRedirectRules("=/docs/*.html####https://example.org/{2}")
  );
  assert.equal(webLegacy.steps.at(-1).url, "https://example.org/index");
  const webBare = simulate(
    "https://x.test/docs/index.html",
    parseRedirectRules("=docs/*.html####https://example.org/{2}")
  );
  assert.equal(webBare.steps.at(-1).url, "https://example.org/index");
  assert.equal(analyzeRules("=/docs/*.html####https://example.org/{3}").diagnostics[0].code, "placeholderRange");
  const shared = simulate(
    "file://server/Users/name/docs/index.html",
    parseRedirectRules("=*.html####https://example.org/{1}")
  );
  assert.equal(shared.steps[0].targetUrl, "https://example.org/index");
  const dotted = parseRedirectRules("=docs.v1/*.html####https://example.org/{4}");
  const local = simulate("file:///Users/name/docs.v1/index.html", dotted);
  assert.equal(local.steps.at(-1).url, "https://example.org/index");
  assert.deepEqual(local.steps[0].captures, ["index"]);
  assert.equal(simulate("https://x.test/docs.v1/index.html", dotted).status, "unmatched");
  assert.equal(simulate("https://docs.v1/index.html", dotted).status, "unmatched");
  const hosted = analyzeRules("=old.example/*.html####https://example.org/{5}");
  assert.equal(hosted.diagnostics[0].code, "placeholderRange");
  assert.equal(
    simulate("https://search.example/?url=https://old.example/index.html", hosted.rules).status,
    "unmatched"
  );
});

test("Q04: implicit HTML directory rules capture from the first complete named directory", () => {
  for (const [pattern, input, ref] of [
    ["=docs/*.html", "https://x.test/notdocs/docs/a/docs/b.html", 2],
    ["^docs/*.htm", "http://x.test/docs/a/docs/b.htm?lang=en", 2],
    ["=docs/*.html", "file:///Users/name/docs/a/docs/b.html", 4],
    ["=docs.v1/*.html", "file:///Users/name/docs.v1/a/docs.v1/b.html", 4]
  ]) {
    const rules = parseRedirectRules(pattern + "####https://new.test/{" + ref + "}");
    const { rule_info: matches } = findRedirectMatches(input, rules);
    const expected = input.includes("docs.v1") ? "a/docs.v1/b" : "a/docs/b";
    assert.deepEqual(matches.map(item => item.captures), [[expected]]);
    assert.equal(matches[0].resolved, "https://new.test/" + expected);
  }
  const bare = parseRedirectRules("=*.html####https://new.test/{1}");
  for (const url of ["file:///Users/name/docs/a/docs/b.html", "https://x.test/docs/a/docs/b.html"]) {
    assert.deepEqual(findRedirectMatches(url, bare).rule_info[0].captures, ["b"]);
  }
});

test("Q04: legacy HTML aliases valid only for a different protocol cannot create a destination", () => {
  for (const [source, ref, input] of [
    ["=docs.v1/*.html", 4, "https://docs.v1/index.html"],
    ["=docs/*.html", 4, "http://x.test/docs/index.html"],
    ["=docs/*.html", 2, "file:///Users/name/docs/index.html"]
  ]) {
    const text = source + "####https://new.test/{1}/{" + ref + "}";
    const { rules, diagnostics } = analyzeRules(text);
    assert.deepEqual(diagnostics, []);
    assert.equal(simulate(input, rules).status, "unmatched");
    assert.equal(decideStep(input, rules, new Set([input]), 0).type, "final");
    const fallback = parseRedirectRules(text + "\n" + source + "####https://new.test/{1}");
    const step = decideStep(input, fallback, new Set([input]), 0);
    assert.equal(step.type, "single");
    assert.equal(step.matches[0].lineNumber, 2);
    assert.equal(step.matches[0].resolved, "https://new.test/index");
  }
  const invalid = analyzeRules("=docs/*.html####https://new.test/{5}");
  assert.equal(invalid.diagnostics[0].code, "placeholderRange");
  assert.deepEqual(findRedirectMatches("https://x.test/docs/index.html", invalid.rules).result_list, [
    "https://new.test/{5}"
  ]);
});

test("Q04: implicit HTML directories cannot start in the authority, query or fragment", () => {
  for (const source of ["=docs/*.html", "=/docs/*.html", "=docs.v1/*.html", "=*.html"]) {
    const rules = parseRedirectRules(source + "####https://new.test/{1}");
    for (const input of [
      "https://x.test/?next=/docs/index.html",
      "https://x.test/docs/a?next=/docs/index.html",
      "https://x.test/?next=https://docs.v1/index.html",
      "file:///Users/name/report.html#/docs/index.html"
    ]) {
      assert.deepEqual(findRedirectMatches(input, rules).result_list, [], source + " on " + input);
    }
  }
  for (const source of ["=docs/*.html", "=/docs/*.html"]) {
    const rules = parseRedirectRules(source + "####https://new.test/{1}");
    assert.equal(simulate("https://docs/index.html", rules).status, "unmatched");
    assert.equal(simulate("file://docs/index.html", rules).status, "unmatched");
  }
  const hosted = parseRedirectRules("=docs.v1/*.html####https://new.test/{1}");
  assert.equal(simulate("https://x.test/docs.v1/index.html", hosted).status, "unmatched");
  assert.equal(simulate("https://docs.v1/index.html", hosted).status, "redirected");
  const subdomains = parseRedirectRules("=*.example.org/*.html####https://new.test/{1}/{2}");
  assert.equal(simulate("https://x.test/a.example.org/index.html", subdomains).status, "unmatched");
  assert.deepEqual(simulate("https://a.example.org/docs/start.html", subdomains).steps[0].captures, ["a", "docs/start"]);
  const explicit = parseRedirectRules("=https://x.test/?next=*.html####https://new.test/{1}");
  assert.equal(
    simulate("https://x.test/?next=docs/index.html", explicit).steps[0].targetUrl,
    "https://new.test/docs/index"
  );
});

test("Q08: legacy headings remain comments, missing sources are still reported", () => {
  const text = [
    "#### 标题",
    "  #### Section 1",
    "#####",
    "####example.org",
    "#### https://example.org",
    "#### /new",
    rule("a", "b"),
    "#### Note: local routes",
    ""
  ];
  const { rules, diagnostics } = analyzeRules(text.join("\r\n"));
  assert.deepEqual(
    diagnostics.map(d => d.lineNumber),
    [4, 5, 6]
  );
  assert.ok(diagnostics.every(d => d.code === "emptySource"));
  assert.equal(rules[0].lineNumber, 7);
});

test("a bare test input uses only HTTPS, never a combination of two requests", () => {
  const rules = parseRedirectRules("=http://site.example/old####/plain\n=https://site.example/old####/tls");
  const result = simulate("site.example/old", rules);
  assert.equal(result.status, "redirected");
  assert.equal(result.steps[0].url, "https://site.example/old");
  assert.equal(result.steps[0].lineNumber, 2);
  assert.equal(result.steps.at(-1).url, "https://site.example/tls");
  assert.equal(simulate("http://site.example/old", rules).steps.at(-1).url, "http://site.example/plain");
  assert.equal(simulate("site.example/old", rules.slice(0, 1)).status, "unmatched");
});

test("Q10: a scheme-less host, port, path and query use literal punctuation", () => {
  const text = "old-domain.com/*####https://new.example/{1}";
  for (const protocol of ["http://", "https://"]) {
    const rules = parseRedirectRules(text);
    assert.equal(simulate(protocol + "old-domainXcom/page", rules).status, "unmatched");
    assert.equal(simulate(protocol + "old-domain.com/page", rules).steps[0].targetUrl, "https://new.example/page");
  }
  for (const value of ["old.example/path?value=foo", "old.example:3000/a+b(c)?value=foo", "old.example/("]) {
    const rules = parseRedirectRules("=" + value + "####https://new.example");
    assert.equal(simulate("https://" + value, rules).status, "redirected");
    assert.equal(simulate("https://" + value.replace(".", "X"), rules).status, "unmatched");
  }
});

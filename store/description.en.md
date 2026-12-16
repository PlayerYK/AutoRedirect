AutoRedirect lets you write URL redirect rules in Chrome. Switch between development servers, migrate a site while keeping its paths, or open a web preview of a local file.

## What you can do

- Match a complete URL, a prefix, a suffix or text anywhere in the URL.
- Capture parts of a URL with * and reuse them in the destination with {1} and {2}.
- Extract an encoded destination from a redirect link.
- Pick a destination when several rules produce different results.
- Test one URL or a list of URLs before saving changes.
- Pause redirects without deleting your rules.

## Example

=https://old.example.com/*####https://new.example.com/{1}

With this rule, https://old.example.com/docs/start opens https://new.example.com/docs/start. Click the extension icon and try it in Test Tool.

## Links

[Documentation](https://playeryk.github.io/AutoRedirect/) · [Source code](https://github.com/PlayerYK/AutoRedirect) · [Report an issue](https://github.com/PlayerYK/AutoRedirect/issues)

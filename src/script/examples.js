// The simulator and documentation share these example inputs and expected destinations.
export const examples = [
  {
    name: "migration",
    rule: "=https://old.example.com/*####https://new.example.com/{1}",
    yes: "https://old.example.com/docs/start?lang=zh",
    no: "https://other.example.com/docs/start",
    target: "https://new.example.com/docs/start?lang=zh"
  },
  {
    name: "environment",
    rule: "=https://app.example.com/*####https://staging.example.com/{1}",
    yes: "https://app.example.com/reports",
    no: "https://other.example.com/reports",
    target: "https://staging.example.com/reports"
  },
  {
    name: "unwrap",
    rule: "go.example.com/?target=####",
    yes: "https://go.example.com/?target=https%3A%2F%2Fexample.org%2Fhelp",
    no: "https://go.example.com/about",
    target: "https://example.org/help"
  }
];

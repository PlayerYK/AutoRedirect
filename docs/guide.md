---
pageClass: first-rule
---

# <span id="getting-started"></span>Write your first redirect rule {#first-rule}

New installs start paused. Test the example without saving or opening a web page.

## <span id="try-a-domain-migration"></span><span class="step">1.</span> Insert the migration example {#example}

Click the extension icon and choose **Insert migration example**.<br>
Already have rules? Append the example from **Templates → Domain migration**, or [replay it](./install.md#replay) from **Help** without changing your draft.

```text
=https://old.example.com/*####https://new.example.com/{1}
```

`*` captures the path and query. `{1}` puts them on the new domain. `####` separates the two sides.

## <span id="read-the-results"></span><span class="step">2.</span> Check both test results {#test}

<MigrationResults />

## <span id="save-pause-and-restore"></span><span class="step">3.</span> Use your own URLs, save and enable {#save}

Replace the example domains and test URLs, then test again. In the guide, **Use your own URLs** selects the example line. For just one page, choose [Redirect a single URL](./test-cases/index.md#single-url) under **Templates**. Remove unused examples.

- **Paused** — Select **Save**. Review all saved rules before enabling **Auto redirect**. If prompted after your first save, you can also choose **Later**.
- **Already on** — Select **Save & apply** after editing. The switch never saves a draft.

Once applied, visit your original URL in a new tab and check the destination. If it is wrong, pause and [check your settings](./troubleshooting.md#not-working).

### <span id="upgrading-from-an-earlier-version"></span>Upgrading {#upgrade}

Your saved rules and switch keep their previous values. If **Test draft** is missing, [check your version](./install.md#version). New versions no longer download examples automatically.

### Troubleshooting {#troubleshooting}

[Saved but not redirecting](./troubleshooting.md#not-working) · [Understand test results](./troubleshooting.md#results) · [Restore a previous version](./troubleshooting.md#restore) · [Redirect loops](./troubleshooting.md#loop)

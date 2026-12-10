# Module: report

Package `@soroban-meter/report` in `packages/report`. Renders data; never reads files or the network.

## Public API

| Export | Purpose |
| --- | --- |
| `renderTable(headers, rows)` | Aligned plain-text table. First column left-aligned, others right-aligned. |
| `renderReportTable(report)` | Plain-text table of a report. |
| `renderReportMarkdown(report)` | Markdown table of a report. |
| `renderDiffMarkdown(diff)` | Markdown summary of a `diffReports` result, for PR summaries. Scenario names and other table cells are escaped for Markdown. |
| `formatNumber(n)` | `1,234,567`, or `-` for missing values. |
| `formatPct(pct)` | `+12.3%`, `-3.2%`, or `n/a`. |

## Tests

`node --test packages/report/test`

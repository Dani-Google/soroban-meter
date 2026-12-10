# Issues

48 scoped issues, grouped by module and effort. They are filed on GitHub with the same number and title (`node scripts/file-issues.mjs OWNER/REPO`).

Claim an issue by commenting on it and wait to be assigned. See [CONTRIBUTING.md](CONTRIBUTING.md).

## module:core

### trivial

- **#5** Add a Measurement typedef for the parseSimulation return value _(enhancement, good first issue)_
- **#6** parseThreshold accepts hex and exponent notation _(bug)_
- **#7** Surface restorePreamble in parseSimulation _(enhancement)_
- **#8** Add an optional meta object to createReport _(enhancement)_
- **#9** Test that every shipped fixture passes validateReport _(enhancement, good first issue)_
- **#56** diffReports silently compares reports from different networks _(enhancement)_

### medium

- **#10** Validate metric field types in validateReport _(enhancement)_
- **#11** Report scenarios that already failed in the baseline _(enhancement)_
- **#12** Allow per-metric thresholds in diffReports _(enhancement)_
- **#13** Add a minimum absolute change (minDelta) to diffReports _(enhancement)_

### high

- **#14** Count read-only and read-write footprint entries by decoding LedgerFootprint _(enhancement)_

## module:rpc

### trivial

- **#15** Add a futurenet preset to NETWORKS _(enhancement, good first issue)_
- **#16** Include a response snippet in the invalid JSON error _(enhancement)_
- **#17** Validate timeoutMs, retries and retryDelayMs in simulateTransaction _(bug)_
- **#18** Add jitter to the retry backoff _(enhancement)_
- **#19** Test the timeout path of simulateTransaction _(enhancement, good first issue)_
- **#58** Reject a non-base64 transaction before calling the RPC _(enhancement)_

### medium

- **#20** Honor Retry-After on HTTP 429 _(enhancement)_
- **#21** Allow custom HTTP headers for RPC providers _(enhancement)_
- **#22** Add a getLatestLedger helper _(enhancement)_

## module:report

### trivial

- **#23** Escape pipes in scenario names in Markdown tables _(bug, good first issue)_
- **#24** formatPct prints -0.0% for tiny decreases _(bug)_
- **#25** Add status icons to the Markdown diff table _(enhancement)_
- **#26** Truncate long error messages in renderReportTable _(enhancement)_
- **#27** Add golden-file tests for renderReportMarkdown _(enhancement, good first issue)_
- **#59** Show network and generation time above the table in meter show _(enhancement)_

### medium

- **#28** Add renderReportCsv _(enhancement)_
- **#29** Sort diff rows by severity _(enhancement)_

### high

- **#30** Render diffs as a self-contained HTML page _(enhancement)_

## module:cli

### trivial

- **#31** Add --allow-failures to meter run _(enhancement)_
- **#32** Colorize status in text output _(enhancement)_
- **#33** Detect the placeholder transaction from the example scenarios file _(enhancement, good first issue)_
- **#34** Test the added and removed scenario output of meter diff _(enhancement, good first issue)_
- **#54** meter run loses all results when the --out directory does not exist _(bug, good first issue)_
- **#57** Print per-scenario progress to stderr during meter run _(enhancement, good first issue)_
- **#60** Add unit tests for every validation branch of loadScenarios _(enhancement, good first issue)_

### medium

- **#35** Support per-command help _(enhancement)_
- **#36** Add --concurrency to meter run _(enhancement)_
- **#37** Add --json to meter diff _(enhancement)_
- **#38** Add a meter init command _(enhancement)_
- **#39** Expand ${ENV} variables in rpcUrl _(enhancement)_
- **#55** API keys in rpcUrl are written to report.json and echoed in errors _(bug)_

### high

- **#40** Add meter build to create scenario transactions with stellar-cli _(enhancement)_

## module:action

### trivial

- **#41** Add a full workflow example to docs/module-action.md _(enhancement, good first issue)_
- **#42** Upload meter-report.json as a workflow artifact _(enhancement)_
- **#43** Forward a metrics input to meter diff _(enhancement)_

### medium

- **#61** Expose passed and report-path outputs from the GitHub Action _(enhancement)_

### high

- **#44** Post the diff as a pull request comment _(enhancement)_

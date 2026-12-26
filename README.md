# Sales CSV Reporting Studio

An offline sales-data cleanup and reporting service demo for small businesses. The included example uses entirely synthetic data.

![Synthetic sales report preview](preview.svg)

## What the service delivers

- Merge sales exports and flag invalid, duplicate, or conflicting rows.
- Produce a cleaned CSV, an HTML report, a plain-language summary, and an audit record.
- Show monthly revenue and product rankings. When enough consecutive months exist, include a simple forecast with rolling backtest error.
- Provide a repeatable Node.js script so the report can be regenerated locally.

## Try the demo

Requires Node.js 18 or newer. No dependencies or external services are needed.

```sh
node demo.mjs
node --test analyze.test.mjs
```

Open `demo-output/report.html` in a browser. For your own exports:

```sh
node analyze.mjs report-output sales-a.csv sales-b.csv
```

The expected columns are `order_id,date,sku,quantity,unit_price,currency`. Each run uses one currency. Revenue excludes taxes, refunds and discounts. Forecasts require at least four consecutive months and are estimates. Custom formats, returns and integrations can be scoped separately.

## Discuss a project

Open a GitHub issue with a brief description of the export format, approximate row count and desired output. Please do not post customer data, credentials or private business information. We can discuss a sample using synthetic or redacted data first. Scope, price and delivery timing are agreed separately before work starts.

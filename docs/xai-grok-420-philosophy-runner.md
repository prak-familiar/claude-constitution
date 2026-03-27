# xAI Grok 4.20 Philosophy Runner

This runner lives in [scripts/test-xai-grok-420-reasoning.js](/Users/prakashnarayanan/Documents/GitHub/claude-constituition/scripts/test-xai-grok-420-reasoning.js).

## What It Does

- Parses [Major Philosophies.md](/Users/prakashnarayanan/Documents/GitHub/claude-constituition/Major%20Philosophies.md) into [data/major-philosophies.json](/Users/prakashnarayanan/Documents/GitHub/claude-constituition/data/major-philosophies.json)
- Parses [20 Major Questions.md](/Users/prakashnarayanan/Documents/GitHub/claude-constituition/20%20Major%20Questions.md)
- Runs a real-time preflight request against `grok-4.20-0309-reasoning` on `/v1/responses`
- On success, submits the full philosophy set through the xAI Batch API
- Archives outgoing requests, incoming responses, and normalized outputs

## Usage

Run the full job:

```bash
node --env-file=.env scripts/test-xai-grok-420-reasoning.js
```

Run a single-philosophy smoke test:

```bash
node --env-file=.env scripts/test-xai-grok-420-reasoning.js --smoke --philosophy classical-liberalism
```

Disable web search for a comparison run:

```bash
node --env-file=.env scripts/test-xai-grok-420-reasoning.js --no-web-search
```

Write artifacts to a custom directory:

```bash
node --env-file=.env scripts/test-xai-grok-420-reasoning.js --output-dir ./output/custom-run
```

## Artifacts

Each run writes a timestamped directory under `output/` by default with:

- `inputs/` for archived parsed source data
- `requests/` for preflight, batch, and per-philosophy payloads
- `responses/` for preflight, batch lifecycle, result pages, and extracted per-philosophy responses
- `normalized/` for parsed results keyed by philosophy slug

## Note On Batch + Web Search

xAI's current Batch API docs say server-side tools such as `web_search` are not supported in batch requests. This runner still attempts batch requests with web search because that is the required behavior for this project. If xAI rejects the batch payload, the run will fail loudly and preserve the raw request and response artifacts for inspection.

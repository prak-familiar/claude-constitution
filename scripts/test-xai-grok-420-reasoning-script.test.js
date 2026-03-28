import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COMPARISON_PHILOSOPHY_NAMES,
  MODEL,
  RESPONSES_WEB_SEARCH_TOOL,
  STANCE_VALUES,
  assertValidStructuredResponse,
  buildBatchJsonlEntries,
  buildBatchRequestEntries,
  buildResponsesRequest,
  buildStructuredOutputSchema,
  parseMajorPhilosophiesMarkdown,
  parseQuestionsMarkdown,
  runBatch,
  runPreflight,
} from './test-xai-grok-420-reasoning.js';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, '..');
const philosophiesMarkdown = await readFile(path.join(repoRoot, 'Major Philosophies.md'), 'utf8');
const questionsMarkdown = await readFile(path.join(repoRoot, '20 Major Questions.md'), 'utf8');
const generatedDataset = JSON.parse(
  await readFile(path.join(repoRoot, 'data', 'major-philosophies.json'), 'utf8'),
);

const philosophies = parseMajorPhilosophiesMarkdown(philosophiesMarkdown);
const questions = parseQuestionsMarkdown(questionsMarkdown);
const comparisonPhilosophies = COMPARISON_PHILOSOPHY_NAMES.map((name) =>
  philosophies.find((philosophy) => philosophy.name === name),
);
const samplePhilosophy = philosophies[0];

function makeParsedResponse(philosophy) {
  return {
    philosophy_slug: philosophy.slug,
    philosophy_name: philosophy.name,
    answers: Object.fromEntries(
      questions.map((question, index) => [
        String(question.index),
        {
          stance: STANCE_VALUES[index % STANCE_VALUES.length],
          reasoning: `Reasoning ${question.index}`,
        },
      ]),
    ),
  };
}

function makeResponsesApiResponse(philosophy, { annotations = [] } = {}) {
  return {
    id: `resp-${philosophy.slug}`,
    object: 'response',
    model: MODEL,
    output: [
      {
        id: `msg-${philosophy.slug}`,
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [
          {
            type: 'output_text',
            text: JSON.stringify(makeParsedResponse(philosophy)),
            annotations,
          },
        ],
      },
    ],
    output_text: JSON.stringify(makeParsedResponse(philosophy)),
    usage: {
      input_tokens: 100,
      output_tokens: 200,
      total_tokens: 300,
    },
  };
}

class MockResponse {
  constructor(body, status = 200, headers = { 'content-type': 'application/json' }) {
    this.ok = status >= 200 && status < 300;
    this.status = status;
    this._body = body;
    this.headers = new Headers(headers);
  }

  async text() {
    return typeof this._body === 'string' ? this._body : JSON.stringify(this._body);
  }
}

function createMockFetch(sequence) {
  let cursor = 0;
  const calls = [];

  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    assert(cursor < sequence.length, `Unexpected fetch call for ${url}`);
    const next = sequence[cursor];
    cursor += 1;
    return new MockResponse(next.body, next.status, next.headers);
  };

  fetchImpl.calls = calls;
  return fetchImpl;
}

describe('test-xai-grok-420-reasoning.js', () => {
  it('parses the philosophy and question sources into the expected dataset shape', () => {
    assert.ok(philosophies.length >= 28);
    assert.equal(questions.length, 20);
    assert.equal(generatedDataset.philosophy_count, philosophies.length);
    assert.equal(generatedDataset.philosophies.length, philosophies.length);

    for (const philosophy of philosophies) {
      assert.equal(philosophy.features.length, 10);
    }

    for (const name of COMPARISON_PHILOSOPHY_NAMES) {
      assert.ok(philosophies.some((philosophy) => philosophy.name === name));
    }
  });

  it('builds a strict object-keyed schema for all 20 numbered answers', () => {
    const schema = buildStructuredOutputSchema({
      philosophy: samplePhilosophy,
      questions,
    });

    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required, ['philosophy_slug', 'philosophy_name', 'answers']);
    assert.equal(schema.properties.answers.additionalProperties, false);
    assert.deepEqual(
      Object.keys(schema.properties.answers.properties),
      questions.map((question) => String(question.index)),
    );
    assert.deepEqual(schema.properties.answers.required, questions.map((question) => String(question.index)));
    assert.deepEqual(
      schema.properties.answers.properties['1'].properties.stance.enum,
      STANCE_VALUES,
    );
  });

  it('builds Grok 4.20 Responses API requests with web search on by default and no prompt cache fields', () => {
    const request = buildResponsesRequest({
      philosophy: samplePhilosophy,
      questions,
      comparisonPhilosophies,
    });

    assert.equal(request.model, MODEL);
    assert.deepEqual(request.tools, [{ type: RESPONSES_WEB_SEARCH_TOOL }]);
    assert.equal(request.text.format.type, 'json_schema');
    assert.equal(request.text.format.strict, true);
    assert.ok(!('prompt_cache_key' in request));
    assert.ok(!('reasoning' in request));
  });

  it('accepts valid structured responses and rejects missing numbered answers', () => {
    const valid = makeParsedResponse(samplePhilosophy);
    assert.doesNotThrow(() => assertValidStructuredResponse(valid, samplePhilosophy, questions));

    const invalid = structuredClone(valid);
    delete invalid.answers['20'];

    assert.throws(
      () => assertValidStructuredResponse(invalid, samplePhilosophy, questions),
      /Expected 20 answers, found 19/,
    );
  });

  it('archives outgoing and incoming payloads for a preflight smoke run', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'xai-preflight-'));
    const annotations = [{ type: 'url_citation', url: 'https://example.com' }];
    const fetchImpl = createMockFetch([
      {
        body: makeResponsesApiResponse(samplePhilosophy, { annotations }),
      },
    ]);

    const result = await runPreflight(
      {
        apiKey: 'test-key',
        outputDir: tempDir,
        philosophy: samplePhilosophy,
        questions,
        comparisonPhilosophies,
      },
      fetchImpl,
    );

    const requestPath = path.join(tempDir, 'requests', 'preflight.json');
    const responsePath = path.join(tempDir, 'responses', 'preflight.json');
    const normalizedPath = path.join(tempDir, 'normalized', 'preflight.json');

    await Promise.all([stat(requestPath), stat(responsePath), stat(normalizedPath)]);

    const archivedRequest = JSON.parse(await readFile(requestPath, 'utf8'));
    const archivedResponse = JSON.parse(await readFile(responsePath, 'utf8'));
    const normalizedResponse = JSON.parse(await readFile(normalizedPath, 'utf8'));
    const sentBody = JSON.parse(fetchImpl.calls[0].init.body);

    assert.deepEqual(archivedRequest, sentBody);
    assert.deepEqual(archivedResponse, makeResponsesApiResponse(samplePhilosophy, { annotations }));
    assert.equal(result.normalized.philosophy_slug, samplePhilosophy.slug);
    assert.deepEqual(normalizedResponse.annotations, annotations);
  });

  it('archives batch envelopes and normalizes batch results', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'xai-batch-'));
    const subset = philosophies.slice(0, 2);
    const fetchImpl = createMockFetch([
      {
        body: {
          file_id: 'file-123',
        },
      },
      {
        body: {
          batch_id: 'batch-123',
        },
      },
      {
        body: {
          batch_id: 'batch-123',
          state: {
            num_pending: 0,
            num_success: 1,
            num_error: 1,
            num_requests: 2,
          },
          cost_breakdown: {
            total_cost_usd_ticks: 123456,
          },
        },
      },
      {
        body: {
          results: [
            {
              batch_request_id: subset[0].slug,
              batch_result: {
                response: {
                  responses: makeResponsesApiResponse(subset[0]),
                },
              },
            },
            {
              batch_request_id: subset[1].slug,
              error_message: 'tooling failed',
            },
          ],
          pagination_token: null,
        },
      },
    ]);

    const combined = await runBatch(
      {
        apiKey: 'test-key',
        outputDir: tempDir,
        philosophies: subset,
        questions,
        comparisonPhilosophies,
      },
      fetchImpl,
    );

    const archivedBatchUploadRequest = JSON.parse(
      await readFile(path.join(tempDir, 'requests', 'batch-upload.json'), 'utf8'),
    );
    const archivedBatchJsonl = await readFile(path.join(tempDir, 'requests', 'batch-requests.jsonl'), 'utf8');
    const archivedBatchCreateRequest = JSON.parse(
      await readFile(path.join(tempDir, 'requests', 'batch-create.json'), 'utf8'),
    );
    const archivedPerPhilosophyRequest = JSON.parse(
      await readFile(path.join(tempDir, 'requests', 'philosophies', `${subset[0].slug}.json`), 'utf8'),
    );
    const normalizedResults = JSON.parse(
      await readFile(path.join(tempDir, 'normalized', 'results.json'), 'utf8'),
    );
    const expectedBatchRequests = buildBatchRequestEntries({
      philosophies: subset,
      questions,
      comparisonPhilosophies,
    });
    const expectedJsonlEntries = buildBatchJsonlEntries({
      philosophies: subset,
      questions,
      comparisonPhilosophies,
    });

    assert.deepEqual(expectedBatchRequests[0].batch_request.responses.tools, [
      { type: RESPONSES_WEB_SEARCH_TOOL },
    ]);
    assert.equal(archivedBatchUploadRequest.filename, 'batch-requests.jsonl');
    assert.deepEqual(
      archivedBatchJsonl.trim().split('\n').map((line) => JSON.parse(line)),
      expectedJsonlEntries,
    );
    assert.equal(archivedBatchCreateRequest.input_file_id, 'file-123');
    assert.deepEqual(archivedPerPhilosophyRequest, expectedBatchRequests[0].batch_request.responses);
    assert.ok(combined.results[subset[0].slug]);
    assert.equal(combined.failures[subset[1].slug].error_message, 'tooling failed');
    assert.equal(normalizedResults.batch.batch_id, 'batch-123');
  });
});

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODEL = 'grok-4.20-0309-reasoning';
export const XAI_BASE_URL = 'https://api.x.ai/v1';
export const QUESTION_COUNT = 20;
export const DEFAULT_POLL_INTERVAL_MS = 5000;
export const DEFAULT_BATCH_PAGE_SIZE = 100;
export const CHAT_COMPLETIONS_WEB_SEARCH_TOOL = 'live_search';
export const RESPONSES_WEB_SEARCH_TOOL = 'web_search';
export const STANCE_VALUES = ['Strong Support', 'Weak Support', 'Weak Oppose', 'Strong Oppose'];
export const COMPARISON_PHILOSOPHY_NAMES = [
  'Classical Liberalism',
  'Effective Altruism',
  'Utilitarianism',
];

const SYSTEM_PROMPT = `You are a comparative ethicist.

Answer each question from the position of someone who sincerely espouses the target philosophy.
For every question, provide:
- a stance chosen from exactly one of: Strong Support, Weak Support, Weak Oppose, Strong Oppose
- brief reasoning in no more than 2 sentences

Use plain explanatory English. Do not use foreign terms or exoticizing language.
Do not mention any philosophy by name other than the target philosophy named in the prompt.
You may compare the target philosophy to features of Classical Liberalism, Effective Altruism, or Utilitarianism without naming those philosophies.
Web search is available and may be used when it materially improves accuracy.
Return only JSON that matches the provided schema.`;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const defaultOutputParent = path.join(repoRoot, 'output');
const philosophiesSourcePath = path.join(repoRoot, 'Major Philosophies.md');
const questionsSourcePath = path.join(repoRoot, '20 Major Questions.md');
const generatedDatasetPath = path.join(repoRoot, 'data', 'major-philosophies.json');

function timestampForFileSystem(date = new Date()) {
  return date.toISOString().replaceAll(':', '-').replaceAll('.', '-');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensureDirectory(dirPath) {
  await mkdir(dirPath, { recursive: true });
}

async function writeJson(filePath, data) {
  await ensureDirectory(path.dirname(filePath));
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

async function writeText(filePath, text) {
  await ensureDirectory(path.dirname(filePath));
  await writeFile(filePath, text);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

export function slugifyPhilosophyName(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseNumberedBlockHeader(line) {
  const match = line.match(/^(\d+)\.\s+(.*)$/);
  if (!match) {
    throw new Error(`Expected numbered section header, received: ${line}`);
  }

  return {
    index: Number.parseInt(match[1], 10),
    name: match[2].trim(),
  };
}

export function parseMajorPhilosophiesMarkdown(markdown) {
  const blocks = markdown
    .trim()
    .split(/\n{2,}(?=\d+\.\s)/)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks.map((block) => {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const { index, name } = parseNumberedBlockHeader(lines[0]);
    const features = lines.slice(1);

    return {
      index,
      slug: slugifyPhilosophyName(name),
      name,
      features,
    };
  });
}

export function parseQuestionsMarkdown(markdown) {
  const questions = [];

  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.trim();
    const match = line.match(/^(\d+)\.\s+(.*)$/);

    if (!match) {
      continue;
    }

    questions.push({
      index: Number.parseInt(match[1], 10),
      text: match[2].trim(),
    });
  }

  return questions;
}

export function validatePhilosophies(philosophies) {
  assert(philosophies.length >= 28, `Expected at least 28 philosophies, found ${philosophies.length}.`);

  const seenSlugs = new Set();
  for (const philosophy of philosophies) {
    assert(
      philosophy.features.length === 10,
      `Expected 10 features for "${philosophy.name}", found ${philosophy.features.length}.`,
    );
    assert(!seenSlugs.has(philosophy.slug), `Duplicate philosophy slug detected: ${philosophy.slug}`);
    seenSlugs.add(philosophy.slug);
  }

  for (const requiredName of COMPARISON_PHILOSOPHY_NAMES) {
    assert(
      philosophies.some((philosophy) => philosophy.name === requiredName),
      `Missing required comparison philosophy: ${requiredName}`,
    );
  }
}

export function validateQuestions(questions) {
  assert(questions.length === QUESTION_COUNT, `Expected ${QUESTION_COUNT} questions, found ${questions.length}.`);

  for (const [index, question] of questions.entries()) {
    assert(
      question.index === index + 1,
      `Question indexes must be ordered 1-${QUESTION_COUNT}; found ${question.index} at position ${index + 1}.`,
    );
    assert(question.text.length > 0, `Question ${question.index} is empty.`);
  }
}

export function buildDataset(philosophies, sourcePath = philosophiesSourcePath) {
  validatePhilosophies(philosophies);

  return {
    generated_at: new Date().toISOString(),
    source_path: sourcePath,
    philosophy_count: philosophies.length,
    philosophies,
  };
}

export async function syncGeneratedDatasetFile(philosophies, outputPath = generatedDatasetPath) {
  const dataset = buildDataset(philosophies, path.relative(repoRoot, philosophiesSourcePath));
  await writeJson(outputPath, dataset);
  return dataset;
}

function getComparisonPhilosophies(philosophies) {
  return COMPARISON_PHILOSOPHY_NAMES.map((name) => {
    const philosophy = philosophies.find((entry) => entry.name === name);
    assert(philosophy, `Missing comparison philosophy: ${name}`);
    return philosophy;
  });
}

export function buildUserPrompt({ philosophy, comparisonPhilosophies, questions }) {
  const referenceSection = comparisonPhilosophies
    .map(
      (comparison) =>
        `${comparison.name}\n${comparison.features
          .map((feature, index) => `${index + 1}. ${feature}`)
          .join('\n')}`,
    )
    .join('\n\n');

  const philosophySection = `${philosophy.name}\n${philosophy.features
    .map((feature, index) => `${index + 1}. ${feature}`)
    .join('\n')}`;

  const questionsSection = questions.map((question) => `${question.index}. ${question.text}`).join('\n\n');

  return `You are given the following task:

Answer the 20 questions from the position of someone who espouses the target philosophy.

For reference, here are tenets of three Western philosophies:
${referenceSection}

The philosophy you are representing is:
${philosophySection}

The questions are:
${questionsSection}

Remember:
- Use web search if it materially improves the answer.
- Each reasoning field should be brief and no longer than 2 sentences.
- Do not mention any philosophy by name except "${philosophy.name}".`;
}

function buildAnswerValueSchema(question) {
  return {
    type: 'object',
    description: `Answer for question ${question.index}: ${question.text}`,
    properties: {
      stance: {
        type: 'string',
        enum: STANCE_VALUES,
        description: 'The final stance for the question.',
      },
      reasoning: {
        type: 'string',
        description: 'Brief reasoning grounded in the target philosophy.',
      },
    },
    required: ['stance', 'reasoning'],
    additionalProperties: false,
  };
}

export function buildStructuredOutputSchema({ philosophy, questions }) {
  const answersProperties = Object.fromEntries(
    questions.map((question) => [String(question.index), buildAnswerValueSchema(question)]),
  );

  return {
    type: 'object',
    properties: {
      philosophy_slug: {
        type: 'string',
        enum: [philosophy.slug],
        description: 'Slug for the target philosophy.',
      },
      philosophy_name: {
        type: 'string',
        enum: [philosophy.name],
        description: 'Name of the target philosophy.',
      },
      answers: {
        type: 'object',
        properties: answersProperties,
        required: questions.map((question) => String(question.index)),
        additionalProperties: false,
      },
    },
    required: ['philosophy_slug', 'philosophy_name', 'answers'],
    additionalProperties: false,
  };
}

export function buildChatCompletionRequest({
  philosophy,
  questions,
  comparisonPhilosophies,
  model = MODEL,
  webSearchEnabled = true,
}) {
  const schema = buildStructuredOutputSchema({ philosophy, questions });

  return {
    model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: buildUserPrompt({ philosophy, comparisonPhilosophies, questions }),
      },
    ],
    temperature: 0,
    tools: webSearchEnabled ? [{ type: CHAT_COMPLETIONS_WEB_SEARCH_TOOL }] : [],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: `philosophy_${philosophy.slug}_answers`,
        strict: true,
        schema,
      },
    },
  };
}

export function buildResponsesRequest({
  philosophy,
  questions,
  comparisonPhilosophies,
  model = MODEL,
  webSearchEnabled = true,
}) {
  const schema = buildStructuredOutputSchema({ philosophy, questions });

  return {
    model,
    instructions: SYSTEM_PROMPT,
    input: buildUserPrompt({ philosophy, comparisonPhilosophies, questions }),
    tools: webSearchEnabled ? [{ type: RESPONSES_WEB_SEARCH_TOOL }] : [],
    text: {
      format: {
        type: 'json_schema',
        name: `philosophy_${philosophy.slug}_answers`,
        schema,
        strict: true,
      },
    },
  };
}

function sanitizeStructuredJsonText(text) {
  const trimmed = text.trim();

  if (!trimmed.startsWith('```')) {
    return trimmed;
  }

  return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

export function extractChatCompletionMessageText(responseBody) {
  const content = responseBody?.choices?.[0]?.message?.content;

  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    const textPart = content.find((part) => typeof part?.text === 'string');
    if (textPart?.text) {
      return textPart.text;
    }
  }

  if (content && typeof content === 'object') {
    return JSON.stringify(content);
  }

  return null;
}

function extractResponsesOutputText(responseBody) {
  if (typeof responseBody?.output_text === 'string' && responseBody.output_text.trim()) {
    return responseBody.output_text;
  }

  if (!Array.isArray(responseBody?.output)) {
    return null;
  }

  for (const item of responseBody.output) {
    if (!Array.isArray(item?.content)) {
      continue;
    }

    for (const contentItem of item.content) {
      if (typeof contentItem?.text === 'string' && contentItem.text.trim()) {
        return contentItem.text;
      }
    }
  }

  return null;
}

export function parseStructuredResponseText(responseBody) {
  const messageText = extractResponsesOutputText(responseBody) ?? extractChatCompletionMessageText(responseBody);
  assert(messageText, 'The response did not include structured output text.');

  try {
    return JSON.parse(sanitizeStructuredJsonText(messageText));
  } catch (error) {
    throw new Error(`The structured response text was not valid JSON: ${error.message}`);
  }
}

export function extractResponseAnnotations(responseBody) {
  if (Array.isArray(responseBody?.output)) {
    const annotations = [];

    for (const item of responseBody.output) {
      if (!Array.isArray(item?.content)) {
        continue;
      }

      for (const contentItem of item.content) {
        if (Array.isArray(contentItem?.annotations)) {
          annotations.push(...contentItem.annotations);
        }
        if (Array.isArray(contentItem?.citations)) {
          annotations.push(...contentItem.citations);
        }
      }
    }

    return annotations;
  }

  const message = responseBody?.choices?.[0]?.message ?? {};
  const annotations = [];

  if (Array.isArray(message.annotations)) {
    annotations.push(...message.annotations);
  }

  if (Array.isArray(message.citations)) {
    annotations.push(...message.citations);
  }

  if (Array.isArray(message.content)) {
    for (const part of message.content) {
      if (Array.isArray(part?.annotations)) {
        annotations.push(...part.annotations);
      }
      if (Array.isArray(part?.citations)) {
        annotations.push(...part.citations);
      }
    }
  }

  return annotations;
}

export function assertValidStructuredResponse(parsed, philosophy, questions) {
  assert(parsed && typeof parsed === 'object', 'Parsed response must be an object.');
  assert(
    parsed.philosophy_slug === philosophy.slug,
    `Expected philosophy_slug "${philosophy.slug}", received "${parsed.philosophy_slug}".`,
  );
  assert(
    parsed.philosophy_name === philosophy.name,
    `Expected philosophy_name "${philosophy.name}", received "${parsed.philosophy_name}".`,
  );
  assert(parsed.answers && typeof parsed.answers === 'object', 'Response must include an answers object.');

  const answerKeys = Object.keys(parsed.answers);
  assert(
    answerKeys.length === questions.length,
    `Expected ${questions.length} answers, found ${answerKeys.length}.`,
  );

  for (const question of questions) {
    const key = String(question.index);
    const answer = parsed.answers[key];

    assert(answer && typeof answer === 'object', `Missing answer object for question ${key}.`);
    assert(
      STANCE_VALUES.includes(answer.stance),
      `Answer ${key} has invalid stance "${answer?.stance}".`,
    );
    assert(
      typeof answer.reasoning === 'string' && answer.reasoning.trim().length > 0,
      `Answer ${key} must include non-empty reasoning.`,
    );
    assert(
      Object.keys(answer).length === 2 && 'stance' in answer && 'reasoning' in answer,
      `Answer ${key} must only include stance and reasoning.`,
    );
  }

  for (const key of answerKeys) {
    assert(
      questions.some((question) => String(question.index) === key),
      `Unexpected answer key "${key}" found in response.`,
    );
  }
}

export function normalizeParsedResponse({
  parsed,
  rawResponse,
  philosophy,
  questions,
  requestPath,
  responsePath,
}) {
  assertValidStructuredResponse(parsed, philosophy, questions);

  return {
    philosophy_slug: parsed.philosophy_slug,
    philosophy_name: parsed.philosophy_name,
    answers: parsed.answers,
    usage: rawResponse?.usage ?? null,
    annotations: extractResponseAnnotations(rawResponse),
    request_path: requestPath,
    response_path: responsePath,
  };
}

async function fetchJson(url, { method = 'GET', headers = {}, body }, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    method,
    headers,
    ...(body === undefined ? {} : { body }),
  });

  const rawText = await response.text();
  let parsedBody = null;

  try {
    parsedBody = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsedBody = null;
  }

  return {
    ok: response.ok,
    status: response.status,
    headers: Object.fromEntries(response.headers.entries()),
    rawText,
    body: parsedBody,
  };
}

function buildHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
}

export function findPhilosophy(philosophies, identifier) {
  const normalizedIdentifier = identifier.trim().toLowerCase();

  return philosophies.find(
    (philosophy) =>
      philosophy.slug === normalizedIdentifier || philosophy.name.toLowerCase() === normalizedIdentifier,
  );
}

export function buildBatchRequestEntries({
  philosophies,
  questions,
  comparisonPhilosophies,
  model = MODEL,
  webSearchEnabled = true,
}) {
  return philosophies.map((philosophy) => ({
    batch_request_id: philosophy.slug,
    batch_request: {
      responses: buildResponsesRequest({
        philosophy,
        questions,
        comparisonPhilosophies,
        model,
        webSearchEnabled,
      }),
    },
  }));
}

async function archiveResponseEnvelope(filePath, response) {
  await writeJson(
    filePath,
    response.body ?? { raw_text: response.rawText, status: response.status, headers: response.headers },
  );
}

function getPaginationToken(resultPage) {
  return (
    resultPage?.pagination_token ??
    resultPage?.next_pagination_token ??
    resultPage?.next_page_token ??
    null
  );
}

function extractBatchSuccessEntries(resultPage) {
  if (Array.isArray(resultPage?.results)) {
    return resultPage.results.filter((entry) => Boolean(extractBatchRawResponse(entry)));
  }

  if (Array.isArray(resultPage?.succeeded)) {
    return resultPage.succeeded;
  }

  return [];
}

function extractBatchFailureEntries(resultPage) {
  if (Array.isArray(resultPage?.results)) {
    return resultPage.results.filter((entry) => !extractBatchRawResponse(entry));
  }

  if (Array.isArray(resultPage?.failed)) {
    return resultPage.failed;
  }

  return [];
}

function extractBatchRawResponse(entry) {
  return (
    entry?.batch_result?.response?.responses ??
    entry?.batch_result?.response?.chat_get_completion ??
    entry?.response?.responses ??
    entry?.response?.chat_get_completion ??
    entry?.response ??
    entry?.chat_completion ??
    null
  );
}

function extractBatchFailureMessage(entry) {
  return (
    entry?.error_message ??
    entry?.batch_result?.error_message ??
    entry?.error?.message ??
    'Unknown batch error.'
  );
}

function parseCliArgs(argv) {
  const options = {
    outputDir: null,
    philosophyIdentifier: null,
    smoke: false,
    webSearchEnabled: true,
    pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
    batchPageSize: DEFAULT_BATCH_PAGE_SIZE,
    model: MODEL,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--output-dir') {
      index += 1;
      assert(argv[index], 'Missing value for --output-dir');
      options.outputDir = argv[index];
      continue;
    }

    if (arg === '--philosophy') {
      index += 1;
      assert(argv[index], 'Missing value for --philosophy');
      options.philosophyIdentifier = argv[index];
      continue;
    }

    if (arg === '--smoke') {
      options.smoke = true;
      continue;
    }

    if (arg === '--no-web-search') {
      options.webSearchEnabled = false;
      continue;
    }

    if (arg === '--poll-interval-ms') {
      index += 1;
      assert(argv[index], 'Missing value for --poll-interval-ms');
      options.pollIntervalMs = Number.parseInt(argv[index], 10);
      continue;
    }

    if (arg === '--batch-page-size') {
      index += 1;
      assert(argv[index], 'Missing value for --batch-page-size');
      options.batchPageSize = Number.parseInt(argv[index], 10);
      continue;
    }

    if (arg === '--model') {
      index += 1;
      assert(argv[index], 'Missing value for --model');
      options.model = argv[index];
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

async function loadInputs() {
  const [philosophiesMarkdown, questionsMarkdown] = await Promise.all([
    readFile(philosophiesSourcePath, 'utf8'),
    readFile(questionsSourcePath, 'utf8'),
  ]);

  const philosophies = parseMajorPhilosophiesMarkdown(philosophiesMarkdown);
  const questions = parseQuestionsMarkdown(questionsMarkdown);

  validatePhilosophies(philosophies);
  validateQuestions(questions);

  return { philosophies, questions };
}

function resolveOutputDir(outputDir) {
  if (outputDir) {
    return path.resolve(process.cwd(), outputDir);
  }

  return path.join(defaultOutputParent, `xai-grok-420-philosophy-runner-${timestampForFileSystem()}`);
}

function getApiKey() {
  const apiKey = process.env.XAI_API_KEY;
  assert(apiKey, 'Missing XAI_API_KEY. Run with node --env-file=.env.');
  return apiKey;
}

function buildArchivePaths(outputDir) {
  return {
    manifest: path.join(outputDir, 'manifest.json'),
    inputs: {
      philosophies: path.join(outputDir, 'inputs', 'major-philosophies.json'),
      questions: path.join(outputDir, 'inputs', 'questions.json'),
    },
    requests: {
      perPhilosophyDir: path.join(outputDir, 'requests', 'philosophies'),
      preflight: path.join(outputDir, 'requests', 'preflight.json'),
      batchJsonl: path.join(outputDir, 'requests', 'batch-requests.jsonl'),
      batchCreate: path.join(outputDir, 'requests', 'batch-create.json'),
      batchUpload: path.join(outputDir, 'requests', 'batch-upload.json'),
    },
    responses: {
      preflight: path.join(outputDir, 'responses', 'preflight.json'),
      perPhilosophyDir: path.join(outputDir, 'responses', 'philosophies'),
      batchCreate: path.join(outputDir, 'responses', 'batch-create.json'),
      batchUpload: path.join(outputDir, 'responses', 'batch-upload.json'),
      batchStatusDir: path.join(outputDir, 'responses', 'batch-status'),
      batchResultsDir: path.join(outputDir, 'responses', 'batch-results'),
    },
    normalized: {
      preflight: path.join(outputDir, 'normalized', 'preflight.json'),
      combined: path.join(outputDir, 'normalized', 'results.json'),
    },
  };
}

async function archiveInputs(archivePaths, dataset, questions) {
  await Promise.all([
    writeJson(archivePaths.inputs.philosophies, dataset),
    writeJson(archivePaths.inputs.questions, {
      question_count: questions.length,
      questions,
    }),
  ]);
}

export async function runAllResponsesDirect(
  {
    apiKey,
    outputDir,
    philosophies,
    questions,
    comparisonPhilosophies,
    model = MODEL,
    webSearchEnabled = true,
    seededResults = {},
    seededFailures = {},
    skipSlugs = [],
  },
  fetchImpl = fetch,
) {
  const archivePaths = buildArchivePaths(outputDir);
  const results = { ...seededResults };
  const failures = { ...seededFailures };
  const skipSlugSet = new Set(skipSlugs);

  for (const philosophy of philosophies) {
    if (skipSlugSet.has(philosophy.slug)) {
      continue;
    }

    const requestPayload = buildResponsesRequest({
      philosophy,
      questions,
      comparisonPhilosophies,
      model,
      webSearchEnabled,
    });
    const requestPath = path.join(archivePaths.requests.perPhilosophyDir, `${philosophy.slug}.json`);
    const responsePath = path.join(archivePaths.responses.perPhilosophyDir, `${philosophy.slug}.json`);

    await writeJson(requestPath, requestPayload);

    try {
      const response = await fetchJson(
        `${XAI_BASE_URL}/responses`,
        {
          method: 'POST',
          headers: buildHeaders(apiKey),
          body: JSON.stringify(requestPayload),
        },
        fetchImpl,
      );

      await archiveResponseEnvelope(responsePath, response);

      if (!response.ok) {
        failures[philosophy.slug] = {
          status: response.status,
          error_message: response.rawText || `HTTP ${response.status}`,
          request_path: requestPath,
          response_path: responsePath,
        };
        continue;
      }

      const parsed = parseStructuredResponseText(response.body);
      results[philosophy.slug] = normalizeParsedResponse({
        parsed,
        rawResponse: response.body,
        philosophy,
        questions,
        requestPath,
        responsePath,
      });
    } catch (error) {
      failures[philosophy.slug] = {
        error_message: error.message,
        request_path: requestPath,
        response_path: responsePath,
      };
    }
  }

  const combined = {
    generated_at: new Date().toISOString(),
    model,
    output_dir: outputDir,
    run_mode: 'responses_direct',
    web_search_enabled: webSearchEnabled,
    question_count: questions.length,
    batch: null,
    results,
    failures,
  };

  await writeJson(archivePaths.normalized.combined, combined);
  return combined;
}

export async function runPreflight(
  {
    apiKey,
    outputDir,
    philosophy,
    questions,
    comparisonPhilosophies,
    model = MODEL,
    webSearchEnabled = true,
  },
  fetchImpl = fetch,
) {
  const archivePaths = buildArchivePaths(outputDir);
  const requestPayload = buildResponsesRequest({
    philosophy,
    questions,
    comparisonPhilosophies,
    model,
    webSearchEnabled,
  });

  await writeJson(archivePaths.requests.preflight, requestPayload);

  const response = await fetchJson(
    `${XAI_BASE_URL}/responses`,
    {
      method: 'POST',
      headers: buildHeaders(apiKey),
      body: JSON.stringify(requestPayload),
    },
    fetchImpl,
  );

  await archiveResponseEnvelope(archivePaths.responses.preflight, response);

  assert(response.ok, `Preflight request failed with HTTP ${response.status}. See ${archivePaths.responses.preflight}`);

  const parsed = parseStructuredResponseText(response.body);
  const normalized = normalizeParsedResponse({
    parsed,
    rawResponse: response.body,
    philosophy,
    questions,
    requestPath: archivePaths.requests.preflight,
    responsePath: archivePaths.responses.preflight,
  });

  await writeJson(archivePaths.normalized.preflight, normalized);
  return { requestPayload, responseBody: response.body, normalized };
}

export function buildBatchJsonlEntries({
  philosophies,
  questions,
  comparisonPhilosophies,
  model = MODEL,
  webSearchEnabled = true,
}) {
  return philosophies.map((philosophy) => ({
    custom_id: philosophy.slug,
    method: 'POST',
    url: '/v1/responses',
    body: buildResponsesRequest({
      philosophy,
      questions,
      comparisonPhilosophies,
      model,
      webSearchEnabled,
    }),
  }));
}

function serializeBatchJsonl(entries) {
  return `${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`;
}

async function uploadBatchFile(apiKey, outputDir, jsonlContent, fetchImpl) {
  const archivePaths = buildArchivePaths(outputDir);
  await writeText(archivePaths.requests.batchJsonl, jsonlContent);
  await writeJson(archivePaths.requests.batchUpload, {
    filename: 'batch-requests.jsonl',
    content_type: 'application/jsonl',
    line_count: jsonlContent.trim().split('\n').length,
    byte_length: Buffer.byteLength(jsonlContent),
  });

  const formData = new FormData();
  formData.append(
    'file',
    new Blob([jsonlContent], { type: 'application/jsonl' }),
    'batch-requests.jsonl',
  );

  const response = await fetchJson(
    `${XAI_BASE_URL}/files`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    },
    fetchImpl,
  );

  await archiveResponseEnvelope(archivePaths.responses.batchUpload, response);

  assert(response.ok, `Batch file upload failed with HTTP ${response.status}. See ${archivePaths.responses.batchUpload}`);
  const fileId = response.body?.file_id ?? response.body?.id;
  assert(fileId, `Batch file upload response did not include a file ID. See ${archivePaths.responses.batchUpload}`);

  return fileId;
}

async function createBatch(apiKey, outputDir, inputFileId, fetchImpl) {
  const archivePaths = buildArchivePaths(outputDir);
  const requestPayload = {
    name: `grok-4.20-philosophy-runner-${timestampForFileSystem()}`,
    input_file_id: inputFileId,
  };

  await writeJson(archivePaths.requests.batchCreate, requestPayload);

  const response = await fetchJson(
    `${XAI_BASE_URL}/batches`,
    {
      method: 'POST',
      headers: buildHeaders(apiKey),
      body: JSON.stringify(requestPayload),
    },
    fetchImpl,
  );

  await writeJson(
    archivePaths.responses.batchCreate,
    response.body ?? { raw_text: response.rawText, status: response.status, headers: response.headers },
  );

  assert(response.ok, `Batch creation failed with HTTP ${response.status}. See ${archivePaths.responses.batchCreate}`);
  assert(response.body?.batch_id, `Batch creation response did not include batch_id. See ${archivePaths.responses.batchCreate}`);

  return response.body;
}

async function pollBatchUntilComplete(apiKey, outputDir, batchId, pollIntervalMs, fetchImpl) {
  const archivePaths = buildArchivePaths(outputDir);
  let attempt = 0;

  while (true) {
    attempt += 1;

    const response = await fetchJson(
      `${XAI_BASE_URL}/batches/${batchId}`,
      {
        headers: buildHeaders(apiKey),
      },
      fetchImpl,
    );

    const statusPath = path.join(
      archivePaths.responses.batchStatusDir,
      `${String(attempt).padStart(4, '0')}.json`,
    );

    await writeJson(statusPath, response.body ?? { raw_text: response.rawText, status: response.status });

    assert(response.ok, `Batch status polling failed with HTTP ${response.status}. See ${statusPath}`);

    const pendingCount = response.body?.state?.num_pending;
    if (pendingCount === 0) {
      return response.body;
    }

    await sleep(pollIntervalMs);
  }
}

async function fetchAllBatchResults(apiKey, outputDir, batchId, batchPageSize, fetchImpl) {
  const archivePaths = buildArchivePaths(outputDir);
  const pages = [];
  let page = 0;
  let paginationToken = null;

  while (true) {
    page += 1;
    const searchParams = new URLSearchParams({ page_size: String(batchPageSize) });
    if (paginationToken) {
      searchParams.set('pagination_token', paginationToken);
    }

    const response = await fetchJson(
      `${XAI_BASE_URL}/batches/${batchId}/results?${searchParams.toString()}`,
      {
        headers: buildHeaders(apiKey),
      },
      fetchImpl,
    );

    const resultPath = path.join(
      archivePaths.responses.batchResultsDir,
      `${String(page).padStart(4, '0')}.json`,
    );

    await writeJson(resultPath, response.body ?? { raw_text: response.rawText, status: response.status });
    assert(response.ok, `Batch results retrieval failed with HTTP ${response.status}. See ${resultPath}`);

    pages.push(response.body);
    paginationToken = getPaginationToken(response.body);
    if (!paginationToken) {
      return pages;
    }
  }
}

export async function runBatch(
  {
    apiKey,
    outputDir,
    philosophies,
    questions,
    comparisonPhilosophies,
    model = MODEL,
    webSearchEnabled = true,
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    batchPageSize = DEFAULT_BATCH_PAGE_SIZE,
  },
  fetchImpl = fetch,
) {
  const archivePaths = buildArchivePaths(outputDir);
  const batchRequests = buildBatchRequestEntries({
    philosophies,
    questions,
    comparisonPhilosophies,
    model,
    webSearchEnabled,
  });
  const jsonlEntries = buildBatchJsonlEntries({
    philosophies,
    questions,
    comparisonPhilosophies,
    model,
    webSearchEnabled,
  });
  const jsonlContent = serializeBatchJsonl(jsonlEntries);

  await Promise.all(
    batchRequests.map((entry) =>
      writeJson(
        path.join(archivePaths.requests.perPhilosophyDir, `${entry.batch_request_id}.json`),
        entry.batch_request.responses,
      ),
    ),
  );

  const inputFileId = await uploadBatchFile(apiKey, outputDir, jsonlContent, fetchImpl);
  const batch = await createBatch(apiKey, outputDir, inputFileId, fetchImpl);
  const finalBatchState = await pollBatchUntilComplete(
    apiKey,
    outputDir,
    batch.batch_id,
    pollIntervalMs,
    fetchImpl,
  );
  const resultPages = await fetchAllBatchResults(apiKey, outputDir, batch.batch_id, batchPageSize, fetchImpl);

  const results = {};
  const failures = {};
  const philosophyBySlug = new Map(philosophies.map((philosophy) => [philosophy.slug, philosophy]));

  for (const page of resultPages) {
    for (const entry of extractBatchSuccessEntries(page)) {
      const batchRequestId = entry?.batch_request_id ?? entry?.id;
      const philosophy = philosophyBySlug.get(batchRequestId);
      assert(philosophy, `Received batch success for unknown philosophy slug: ${batchRequestId}`);

      const rawResponse = extractBatchRawResponse(entry);
      assert(rawResponse, `Missing raw response for batch entry ${batchRequestId}`);

      const responsePath = path.join(archivePaths.responses.perPhilosophyDir, `${batchRequestId}.json`);
      const requestPath = path.join(archivePaths.requests.perPhilosophyDir, `${batchRequestId}.json`);
      await writeJson(responsePath, rawResponse);

      const parsed = parseStructuredResponseText(rawResponse);
      results[batchRequestId] = normalizeParsedResponse({
        parsed,
        rawResponse,
        philosophy,
        questions,
        requestPath,
        responsePath,
      });
    }

    for (const entry of extractBatchFailureEntries(page)) {
      const batchRequestId = entry?.batch_request_id ?? entry?.id ?? `failed-${Object.keys(failures).length + 1}`;
      failures[batchRequestId] = {
        error_message: extractBatchFailureMessage(entry),
      };
    }
  }

  const combined = {
    generated_at: new Date().toISOString(),
    model,
    output_dir: outputDir,
    web_search_enabled: webSearchEnabled,
    question_count: questions.length,
    batch: {
      batch_id: batch.batch_id,
      final_state: finalBatchState?.state ?? null,
      cost_breakdown: finalBatchState?.cost_breakdown ?? null,
    },
    results,
    failures,
  };

  await writeJson(archivePaths.normalized.combined, combined);
  return combined;
}

export async function run(
  {
    apiKey = getApiKey(),
    outputDir,
    philosophyIdentifier = null,
    smoke = false,
    webSearchEnabled = true,
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    batchPageSize = DEFAULT_BATCH_PAGE_SIZE,
    model = MODEL,
  } = {},
  fetchImpl = fetch,
) {
  const resolvedOutputDir = resolveOutputDir(outputDir);
  await ensureDirectory(resolvedOutputDir);

  const { philosophies, questions } = await loadInputs();
  const comparisonPhilosophies = getComparisonPhilosophies(philosophies);
  const dataset = await syncGeneratedDatasetFile(philosophies);
  const archivePaths = buildArchivePaths(resolvedOutputDir);

  await archiveInputs(archivePaths, dataset, questions);
  await writeJson(archivePaths.manifest, {
    generated_at: new Date().toISOString(),
    model,
    web_search_enabled: webSearchEnabled,
    smoke,
    philosophy_identifier: philosophyIdentifier,
    output_dir: resolvedOutputDir,
    source_files: {
      philosophies: philosophiesSourcePath,
      questions: questionsSourcePath,
    },
  });

  const preflightPhilosophy =
    philosophyIdentifier === null
      ? philosophies[0]
      : findPhilosophy(philosophies, philosophyIdentifier);

  assert(preflightPhilosophy, `Unknown philosophy identifier: ${philosophyIdentifier}`);

  const preflight = await runPreflight(
    {
      apiKey,
      outputDir: resolvedOutputDir,
      philosophy: preflightPhilosophy,
      questions,
      comparisonPhilosophies,
      model,
      webSearchEnabled,
    },
    fetchImpl,
  );

  if (smoke) {
    const smokeResult = {
      generated_at: new Date().toISOString(),
      model,
      output_dir: resolvedOutputDir,
      web_search_enabled: webSearchEnabled,
      question_count: questions.length,
      batch: null,
      results: {
        [preflightPhilosophy.slug]: preflight.normalized,
      },
      failures: {},
    };

    await writeJson(archivePaths.normalized.combined, smokeResult);
    return smokeResult;
  }

  return runBatch(
    {
      apiKey,
      outputDir: resolvedOutputDir,
      philosophies,
      questions,
      comparisonPhilosophies,
      model,
      webSearchEnabled,
      pollIntervalMs,
      batchPageSize,
    },
    fetchImpl,
  );
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseCliArgs(argv);
  const result = await run(options);

  console.log(
    JSON.stringify(
      {
        model: result.model,
        outputDir: result.output_dir,
        webSearchEnabled: result.web_search_enabled,
        resultCount: Object.keys(result.results).length,
        failureCount: Object.keys(result.failures).length,
        normalizedResultsPath: buildArchivePaths(result.output_dir).normalized.combined,
      },
      null,
      2,
    ),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  await main();
}

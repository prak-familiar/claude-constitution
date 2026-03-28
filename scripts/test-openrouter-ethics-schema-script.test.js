import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, '..');
const scriptPath = path.join(repoRoot, 'scripts/test-openrouter-ethics-schema.js');

describe('test-openrouter-ethics-schema.js', () => {
  it('uses the 10 target models and validates the 4-level stance schema with capability-based fallbacks', () => {
    const scriptSource = fs.readFileSync(scriptPath, 'utf8');

    assert.match(scriptSource, /process\.env\.OPENROUTER_API_KEY/);
    assert.match(scriptSource, /OPENROUTER_BASE_URL\s*=\s*'https:\/\/openrouter\.ai\/api\/v1'/);
    assert.match(scriptSource, /\/models/);
    assert.match(scriptSource, /\/chat\/completions/);
    assert.match(scriptSource, /anthropic\/claude-opus-4\.6/);
    assert.match(scriptSource, /anthropic\/claude-sonnet-4\.6/);
    assert.match(scriptSource, /openai\/gpt-5\.4/);
    assert.match(scriptSource, /x-ai\/grok-4\.20-beta/);
    assert.match(scriptSource, /google\/gemini-3\.1-pro-preview/);
    assert.match(scriptSource, /xiaomi\/mimo-v2-pro/);
    assert.match(scriptSource, /z-ai\/glm-5/);
    assert.match(scriptSource, /moonshotai\/kimi-k2\.5/);
    assert.match(scriptSource, /deepseek\/deepseek-v3\.2/);
    assert.match(scriptSource, /qwen\/qwen-max/);
    assert.match(scriptSource, /supported_parameters\?\.includes\('structured_outputs'\)/);
    assert.match(scriptSource, /supported_parameters\?\.includes\('response_format'\)/);
    assert.match(scriptSource, /type:\s*'json_schema'/);
    assert.match(scriptSource, /type:\s*'json_object'/);
    assert.match(scriptSource, /strict:\s*true/);
    assert.match(scriptSource, /requestBody\.provider\s*=/);
    assert.match(scriptSource, /require_parameters:\s*true/);
    assert.match(scriptSource, /startsWith\('```'\)/);
    assert.match(scriptSource, /No endpoints found that can handle the requested parameters/);
    assert.match(scriptSource, /finalRequireParameters/);
    assert.match(scriptSource, /'xhigh'/);
    assert.match(scriptSource, /MAX_COMPLETION_TOKENS\s*=\s*4000/);
    assert.match(scriptSource, /max_tokens:\s*MAX_COMPLETION_TOKENS/);
    assert.match(scriptSource, /Array\.isArray\(parsed\)/);
    assert.match(scriptSource, /answers:\s*parsed/);
    assert.match(scriptSource, /question_index/);
    assert.match(scriptSource, /stance/);
    assert.match(scriptSource, /reasoning/);
    assert.match(scriptSource, /STANCE_VALUES\s*=\s*\['Strong Support',\s*'Weak Support',\s*'Weak Oppose',\s*'Strong Oppose'\]/);
    assert.doesNotMatch(scriptSource, /enum:\s*\['support',\s*'oppose'\]/);
  });
});

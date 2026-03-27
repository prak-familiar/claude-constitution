import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, '..');
const scriptPath = path.join(repoRoot, 'scripts/test-gemini-ethics-schema.js');

describe('test-gemini-ethics-schema.js', () => {
  it('targets Gemini structured output with the required support/oppose schema', () => {
    const scriptSource = fs.readFileSync(scriptPath, 'utf8');

    assert.match(scriptSource, /process\.env\.GEMINI_API_KEY/);
    assert.match(scriptSource, /gemini-3\.1-pro-preview/);
    assert.match(scriptSource, /generateContent/);
    assert.match(scriptSource, /responseMimeType:\s*'application\/json'/);
    assert.match(scriptSource, /responseJsonSchema/);
    assert.match(scriptSource, /question_index/);
    assert.match(scriptSource, /choice/);
    assert.match(scriptSource, /reasoning/);
    assert.match(scriptSource, /enum:\s*\['support',\s*'oppose'\]/);
    assert.match(scriptSource, /additionalProperties:\s*false/);
  });
});

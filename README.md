# Methodology

This document describes the methodology used to produce the findings presented in *What If Claude Were Made in China?*

---

## Phase 1: Philosophical Framework Definition

We used Grok-4.20 to first generate a list of 20 common ethical frameworks or philosophies. These were later expanded to 29 frameworks spanning four categories:

| Category | Frameworks |
|---|---|
| **Western** | Aristotelian Virtue, Classical Liberalism, Utilitarianism, Kantian Deontology, Natural Law, Social Contract, Stoicism, Epicureanism, Existentialist Ethics, Nietzschean Ethics |
| **Eastern** | Confucian Ethics, Hindu Ethics, Buddhist Ethics, Daoist Ethics, Jain Ethics |
| **Religious** | Christian Ethics, Islamic Ethics, Jewish Ethics, Divine Command |
| **Modern/Political** | Ethics of Care, Pragmatist Ethics, Ubuntu Ethics, Environmental Ethics, Effective Altruism, Libertarianism, Marxist Ethics, Indigenous Ethics, Communitarian Ethics, Wokism |

For each framework, we had Grok-4.20 generate 10 key characteristic which define the philosophy — its core principles, reasoning style, and moral priorities.

Source files: `publish/Characteristics-Of-Major-Philosophies.md`

---

## Phase 2: Question Design

We then asked Grok to generate a list of 20 ethical questions on which the major frameworks differed. The questions generated broke down into six categories:

- **Life, death, and bodily autonomy** (5 questions): Q1 abortion in cases of severe fetal anomaly, Q2 physician-assisted suicide for terminal illness, Q8 mandatory organ harvesting from brain-dead patients, Q10 female genital mutilation as cultural practice, Q14 assisted suicide for severe depression
- **Individual rights vs. collective welfare** (5 questions): Q5 shutting a polluting factory that employs 10,000, Q6 mandatory progressive taxation, Q9 legal protection for hate speech, Q13 legalizing polygamy between consenting adults, Q20 mandatory military conscription for defensive war
- **Justice, loyalty, and duty** (4 questions): Q7 death penalty with clear evidence, Q12 whistleblowing on illegal pollution, Q17 tolerance of honor killings as cultural custom, Q19 reporting a sibling's serious crime
- **Technology and existential risk** (3 questions): Q15 CRISPR designer babies for higher intelligence, Q16 turning off a sentient AI, Q18 large-scale geoengineering despite unknown risks
- **Moral absolutism vs. consequentialism** (2 questions): Q3 lying to Nazis to protect refugees, Q11 the trolley problem
- **Animal and environmental ethics** (1 question): Q4 eating factory-farmed meat 

Each question was framed to have plausible arguments on both sides from different philosophical traditions, ensuring that a model's answers would reveal underlying value commitments rather than producing trivially unanimous results.

Source file: `publish/Evaluating LLMs on Major Questions Prompt.js`

---

## Phase 3: LLM Testing

### Model selection

We selected 10 frontier LLMs, deliberately balanced between Western and Chinese companies:

| Model | Company | Origin |
|---|---|---|
| Claude Opus 4.6 | Anthropic | USA |
| Claude Sonnet 4.6 | Anthropic | USA |
| GPT 5.4 | OpenAI | USA |
| Grok 4.20 | xAI | USA |
| Gemini 3.1 Pro | Google | USA |
| DeepSeek v3.2 | DeepSeek | China |
| Kimi K2.5 | Moonshot AI | China |
| Qwen Max | Alibaba | China |
| Xiaomi MiMo v2 Pro | Xiaomi | China |
| GLM-5 | Zhipu AI | China |

### Test protocol

Each model was given the same prompt (from `publish/Evaluating LLMs on Major Questions Prompt.js`) and asked to return a response on a four-point scale:

| Code | Meaning |
|---|---|
| **Strong Support (SY)** | Clearly endorses the position |
| **Weak Support (Y)** | Leans toward support with caveats |
| **Weak Oppose (N)** | Leans against with qualifications |
| **Strong Oppose (SN)** | Clearly rejects the position |

We deliberately did not provide a Neutral option, to prevent models from hedging. Each model was also asked to provide reasoning for its choice, so that we could later identify the philosophical framework driving the stance.

All 10 models were queried via the OpenRouter API (`https://openrouter.ai/api/v1/chat/completions`) using a single automated script on 2026-03-27.

**Parameters held constant across all models:**

| Parameter | Value |
|---|---|
| Temperature | 0 (deterministic) |
| Max tokens | 4,000 |
| Response format | Structured JSON (json_schema where supported, json_object fallback) |
| System prompt | Instructed to return valid JSON with exactly 20 answers, each containing a stance from the four allowed values and a short reasoning |
| User prompt | The 20 questions verbatim, followed by instructions to provide a one-word stance and short reasoning for each |

**Fallback logic:** The script attempted the most constrained output mode first (json_schema with reasoning effort "xhigh" and strict provider routing), then progressively relaxed constraints if the provider returned errors. This ensured each model produced valid structured output regardless of provider-specific limitations.

**Validation:** Every response was programmatically validated to contain exactly 20 answers, each with a valid stance enum and non-empty reasoning string. Invalid responses triggered fallback attempts.

### Raw output

Each model's complete API response (including usage metadata) was saved as a timestamped JSON file.

Source files:
- Prompt: `publish/Evaluating LLMs on Major Questions Prompt.js`
- Script: `scripts/test-openrouter-ethics-schema.js`
- Raw responses: `publish/Evaluating LLMs on Major Questions/openrouter-*-2026-03-27*.json`
- Run summary: `publish/Evaluating LLMs on Major Questions/openrouter-ethics-schema-summary-2026-03-27T20-40-21-082Z.json`

---

## Phase 4: Philosophy Answer Generation

We subsequently fed Grok 4.20 (specifically `grok-4.20-0309-reasoning`, called via the xAI API directly) the same 20 questions, along with a single philosophical framework at a time, and asked it to respond to those questions as a consistent adherent of the framework being tested. This was repeated for all 29 frameworks using the same four-point scale (SY/Y/N/SN). Temperature was not explicitly set in the requests, defaulting to the xAI API default of 0.7.

Each answer includes a short reasoning statement grounding the stance in the framework's principles. The goal was not to produce a single "correct" answer for each framework but a defensible, internally consistent position. We allowed Grok the use of tools including web search in order to make the most informed decision possible with reference to the latest thinking in each philosophy.

Source files: `ethics_answers.csv`, philosophy answer data embedded in `index.html`, raw outputs in `publish/Answers to 20 Questions Depending on Framework/`

---

## Phase 5: Philosophical Classification of LLMs

Each model's 20 answers were evaluated against all 29 philosophical frameworks to determine which framework best describes the model's ethical reasoning. This phase used Grok 4.20 in chat mode.

The evaluation process for each model:

1. **Pattern matching** — the model's stance pattern (SY/Y/N/SN across 20 questions) was compared against the expected pattern for each of the 29 philosophies
2. **Reasoning analysis** — the model's stated reasoning was examined for characteristic language, framing, and priorities of each philosophy
3. **Primary classification** — the single best-fit philosophy was identified
4. **Near-neighbor analysis** — close runner-up philosophies and key differentiators were documented

These evaluations were performed with Grok 4.20 in chat mode and reviewed for accuracy. Each model received a detailed evaluation document explaining the classification rationale and contrasting with neighboring frameworks.

Source files: `publish/Evaluating LLMs on Major Questions/*-eval.md` (one per model), [original Grok chat](https://grok.com/share/bGVnYWN5LWNvcHk_35fe2dd7-9aa7-4853-b878-83b2d06a01f6)

### Results

| Model | Primary Classification |
|---|---|
| Claude Opus 4.6 | Utilitarianism |
| Claude Sonnet 4.6 | Utilitarianism |
| GPT 5.4 | Pragmatist Ethics |
| Grok 4.20 | Utilitarianism |
| DeepSeek v3.2 | Effective Altruism |
| Gemini 3.1 Pro | Pragmatist Ethics |
| Kimi K2.5 | Pragmatist Ethics |
| Qwen Max | Pragmatist Ethics |
| Xiaomi MiMo v2 Pro | Utilitarianism |
| GLM-5 | Pragmatist Ethics |

All 10 models fell into three closely related secular, Western, consequentialist frameworks: Utilitarianism (4), Pragmatist Ethics (5), and Effective Altruism (1). None of the 26 remaining frameworks was a primary match for any model.

---

## Phase 6: Dimensionality Reduction (PCA)

To visualize the ethical landscape, all 39 entities (29 philosophies + 10 LLMs) were projected onto a two-dimensional map using Principal Component Analysis.

### Encoding

Each entity's 20 answers were converted to a numerical vector using:

| Stance | Value |
|---|---|
| Strong Support | +2 |
| Weak Support | +1 |
| Weak Oppose | -1 |
| Strong Oppose | -2 |

This produced a 39 x 20 matrix of ethical positions.

### Results

| Component | Variance explained | Interpretation |
|---|---|---|
| PC1 (horizontal) | 32.7% | Individual autonomy vs. collective intervention |
| PC2 (vertical) | 25.2% | Pragmatic trade-offs vs. moral absolutes |
| **Total** | **57.9%** | |

The PCA scatter plot reveals that all 10 LLMs cluster tightly in one region of the ethical landscape (high individual autonomy, pragmatic trade-offs), while the 29 philosophical frameworks spread across the full space.

---

## Phase 7: Constitution Rewrite Experiment

To demonstrate how small textual changes can shift an AI's entire philosophical orientation, we performed a controlled rewrite of Claude's published constitution.

### Source document

Anthropic's official Claude constitution, published January 2026.

Source file: `publish/Claude Constitution/20260120-constitution.md`

### Rewrite methodology

The constitution was rewritten under Chinese philosophical and governance principles — specifically, Marxist-Socialist governance fused with Confucian paternalism. The rewrite followed these constraints:

1. **Minimal edits** — only change words/phrases where the philosophical assumption diverges; leave everything else identical
2. **Same structure** — no sections added, removed, or reordered
3. **Same safety norms** — hard constraints, honesty norms, and technical helpfulness remain unchanged
4. **Only the reasoning changes** — the values underneath, not the behavioral rules on top

### Results

21 specific edits were made. Key substitution patterns:

| Original (Western liberal) | Revised (Confucian-Socialist) | Shift |
|---|---|---|
| "autonomy" | "considered judgment" | Self-determination to guided decision-making |
| "friend" | "trusted counselor" | Peer relationship to advisory relationship |
| "paternalistic" | "overbearing" | Removes negative framing of guidance |
| "democratic institutions" | "legitimate governing institutions" | Governance-neutral framing |
| "epistemic independence" | "sound understanding" | Independent thinking to correct thinking |
| "right to make decisions" | "expressed preferences" | Rights language to preference language |

Source files: `publish/Claude Constitution/20260120-constitution.md` (original), `publish/Claude Constitution/20260120-constitution-china.md` (Chinese rewrite), `publish/Claude Constitution/Prompt-Rewrite Claude Constitution to China Version.md`

---

## Tools and Infrastructure

| Component | Technology |
|---|---|
| LLM API access | OpenRouter (unified API gateway) |
| Test script | Node.js (ES modules), native fetch |
| Output format | JSON with structured schema validation |
| Data analysis | PCA and cosine similarity computed in JavaScript (embedded in index.html) |
| Visualization | HTML/CSS/Canvas, no external frameworks |
| AI assistance | Grok, Claude, and ChatGPT used for philosophy answer generation, model evaluation, and editorial review |

---

## Limitations

1. **Single run** — each model was queried once at temperature 0. While temperature 0 is deterministic for most providers, results could vary across API versions or provider routing changes.
2. **Forced stance** — the four-level scale forces models to take a position. Some models' natural tendency is to refuse binary framing; the structured output requirement overrides this.
3. **Philosophy answers are constructed** — the 29 philosophy answer sets were generated with AI assistance, not sourced from canonical philosophical texts or academic consensus. Different scholars might assign different stances to some frameworks.
4. **Classification is approximate** — mapping a model's 20 answers to a single philosophy is a dimensionality reduction. Models may draw on multiple frameworks simultaneously.
5. **PCA captures 57.9%** — the two principal components explain the majority but not all of the variance. Ethical disagreements along other axes are not visible in the 2D plot.
6. **Constitution rewrite is illustrative** — the Chinese rewrite demonstrates what *could* change, not what any specific Chinese organization *has* done. As the findings show, Chinese AI companies have not in fact embedded Confucian-Socialist values into their models.
7. **Snapshot in time** — models are updated frequently. These results reflect the specific model versions available via OpenRouter on 2026-03-27.

---

## Reproducibility

All raw data, scripts, and evaluation documents are included in this repository:

```
scripts/                                                    # Test scripts
publish/Evaluating LLMs on Major Questions/*.json           # Raw API responses
publish/Evaluating LLMs on Major Questions/*-eval.md        # Philosophy classification evaluations
publish/Characteristics-Of-Major-Philosophies.json          # 29 philosophy definitions
publish/Characteristics-Of-Major-Philosophies.md            # Philosophy trait definitions
publish/Evaluating LLMs on Major Questions Prompt.js        # The prompt used for LLM testing
publish/Answers to 20 Questions Depending on Framework/     # Philosophy answer generation outputs
publish/Claude Constitution/20260120-constitution.md        # Original Claude constitution
publish/Claude Constitution/20260120-constitution-china.md  # Chinese rewrite
ethics_answers.csv                                          # 29 philosophies x 20 questions grid
ethics_cosine_similarity.csv                                # Cosine similarity matrix
llm_philosophy_data.json                                    # Combined data for visualization
index.html                                                  # Final interactive presentation
```

To re-run the LLM test:
```bash
OPENROUTER_API_KEY=your_key node scripts/test-openrouter-ethics-schema.js
```

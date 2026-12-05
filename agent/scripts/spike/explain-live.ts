// One live call: the rules decide a calm HOLD, the configured LLM only explains it. Prints the Choice.
import { setupNetwork } from "../../src/net.js";
setupNetwork();
import { decide, DEFAULT_CONFIG, DEFAULT_GUARDRAILS } from "../../src/engine/decide.js";
import { choose, llmFromEnv } from "../../src/engine/llm.js";
import { history, input } from "../../test/fixtures.js";
const d = decide(input({ history: history({ noiseTicks: 2, segments: [[24 * 60, 0]] }) }), DEFAULT_CONFIG, DEFAULT_GUARDRAILS);
console.log(d.action, d.allowed);
console.log(JSON.stringify(await choose(d, llmFromEnv()), null, 1));

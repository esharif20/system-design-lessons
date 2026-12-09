# Voice dictation and "narrate a diagram" for an Excalidraw system-design whiteboard

Research date: 9 Dec 2026. Local-tool step: searched ~/.claude, ~/.agents, ~/.codex, ~/dev, ~/Documents, ~/.config (maxdepth 6, skipping node_modules/.git) for names matching "*reverse*engineer*" and "*reverse_engineer*". Nothing found. So the Wispr Flow analysis below uses public information only (website research posts, vendor case study, pricing pages, third-party reviews). No app binary downloaded, nothing decompiled.

## (a) How Wispr Flow works and what makes its UX good

### Takeaway
Flow is a cloud pipeline: context-aware in-house ASR, then a fine-tuned LLM that formats and cleans the text, with a stated budget of 700 ms from end of speech to text. It deliberately does not stream raw words while you talk. It waits, then inserts a cleaned result, using a hold-to-speak interaction at the OS layer.

### Cited Findings
- Published latency budget: full transcription plus LLM formatting within 700 ms of the user stopping. Sub-budgets are ASR under 200 ms, LLM under 200 ms, and at most 200 ms of networking. "Every edit after the fact adds more time than anything else", so they deploy larger models inside the same budget. — [Wispr, Technical challenges (CTO)](https://wisprflow.ai/research/technical-challenges)
- Stated engineering goals: context-aware, personalized, code-switched ASR; cloud speech infrastructure; personalized LLMs with token-level formatting control; learning from user corrections so the same mistake is not repeated. — [Wispr, Technical challenges](https://wisprflow.ai/research/technical-challenges)
- Ambiguous audio (e.g. a one-word clip) is resolved by conditioning ASR on speaker, surrounding on-screen context, and personal history. — [Wispr, Technical challenges](https://wisprflow.ai/research/technical-challenges)
- UX philosophy: traditional ASR streams words as spoken, which Wispr calls "fast and immediate, but dumb", noisy and jarring. Flow instead post-processes with LLMs, "wait, understand, and then write what you meant". It corrects grammar, keeps tone, and matches personal phrasing over time. — [Wispr, Designing a natural and useful voice interface](https://wisprflow.ai/research/designing-a-natural-and-useful-voice-interface)
- Built "at the OS layer, not the app layer" (email, Slack, Notion, ChatGPT etc.). They optimized the "hold-and-speak interaction" and prioritized responsiveness over visible feedback. A small persistent bar on the dock signals availability. — [Wispr design post](https://wisprflow.ai/research/designing-a-natural-and-useful-voice-interface)
- Serving: fine-tuned models on Baseten, workload "LLMs, Transcription", headline result under 700 ms end to end. They measure p90/p99 per user, not p50. This is a vendor case study. — [Baseten, Wispr Flow case study](https://www.baseten.co/resources/customers/wispr-flow/)
- Per a Baseten-sourced search summary, the Llama model must produce 100+ tokens in under 250 ms at p99 (not independently re-verified on the page I fetched). — [Baseten](https://www.baseten.co/resources/customers/wispr-flow/)
- Cloud-only, no offline mode, per third-party and competitor write-ups (competitor sources, treat with caution). — [LumeVoice](https://lumevoice.com/blog/does-wispr-flow-work-offline-2026/)
- Independent latency numbers conflict and come from rival vendors: about 400 ms for short dictations rising to about 900 ms average ([Willow Voice](https://willowvoice.com/blog/speech-to-text-latency-benchmark)) versus about 1,805 ms average ([LumeVoice](https://lumevoice.com/blog/does-wispr-flow-work-offline-2026/)).
- Wispr announced an in-house ASR model, "Canto", rolled out to users (third-party summary of Wispr's own post). — [Wispr, Canto-1 results](https://wisprflow.ai/canto-1-results)
- Pricing: free tier is capped in words per week, with the exact numbers disputed and since removed from the page; Pro about $15/month ($12/month annual). — [Wispr pricing](https://wisprflow.ai/pricing), [Wispr help: weekly cap](https://docs.wisprflow.ai/articles/4760791189)

### Inferences
- Architecture is almost certainly ASR (in-house) then LLM cleanup. Wispr states both stages and their budgets, but I found no architecture diagram.
- The UX lesson for a whiteboard: batch-on-release (push-to-talk, then one cleaned insert) feels better than word-by-word streaming. For diagrams, stream live captions as a low-cost preview, but commit shapes only after a pause or on release.
- Context awareness (what is on screen) maps directly to our case: feed the current canvas graph to the model.

### Gaps
- Exact hotkey defaults, "Command Mode" details, and filler-word removal specifics were not confirmed from primary pages.
- Whether Canto is the production ASR for all platforms, and any earlier distilled-Whisper claim, is unconfirmed.

## (b) Open-source and browser options for dictation

### Takeaway
GitHub stats below are live API pulls on 9 Dec 2026. Handy (MIT, cross-platform Tauri app) is the most-starred dictation app. whisper.cpp and faster-whisper are the engines. For a web app, the free path is Web Speech API (zero setup, but audio goes to a cloud vendor in Chrome) or Whisper via transformers.js/WebGPU (private, but a model download).

### Cited Findings
GitHub stars (GitHub API, 9 Dec 2026; licence; last push):
- ggml-org/whisper.cpp, 56,055 stars, MIT, pushed 2026-12-08 — [repo](https://github.com/ggml-org/whisper.cpp)
- cjpais/Handy, 41,925, MIT, 2026-12-08, macOS/Windows/Linux — [repo](https://github.com/cjpais/Handy)
- SYSTRAN/faster-whisper, 27,374, MIT, 2026-11-25 — [repo](https://github.com/SYSTRAN/faster-whisper)
- chidiwilliams/buzz, 23,389, MIT, 2026-12-06 — [repo](https://github.com/chidiwilliams/buzz)
- huggingface/transformers.js, 16,489, Apache-2.0, 2026-12-09 — [repo](https://github.com/huggingface/transformers.js)
- OpenWhispr/openwhispr, 12,891, MIT, 2026-12-09 — [repo](https://github.com/OpenWhispr/openwhispr)
- thewh1teagle/vibe, 8,372, MIT, 2026-12-01 — [repo](https://github.com/thewh1teagle/vibe)
- Beingpax/VoiceInk, 7,318, licence not detected by GitHub (third-party says GPLv3), macOS-only, 2026-12-08 — [repo](https://github.com/Beingpax/VoiceInk); [third-party licence claim](https://www.getvoibe.com/resources/best-open-source-wispr-flow-alternatives/)
- collabora/WhisperLive, 4,374, MIT, 2026-12-03 (near-live Whisper server) — [repo](https://github.com/collabora/WhisperLive)
- Third-party aggregator star counts for Handy/OpenWhispr were stale and conflicting (23k vs 32k; 3.5k vs 10.8k), so I used the API numbers. — [OpenAlternative compare](https://openalternative.co/compare/handy/vs/openwispr)

Browser, free:
- Web Speech API: server-based by default, so audio goes to a web service and it does not work offline. `processLocally = true` requests on-device recognition and needs a language pack. — [MDN](https://developer.mozilla.org/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)
- Support: Chrome (desktop and Android) partial; Safari 14.1+ partial; Firefox disabled by default (no support on Android); Edge listed unsupported in the caniuse table I read. — [caniuse](https://caniuse.com/web-speech)
- Privacy: server engines may retain speech for training and the spec is silent on deletion. On-device work is under W3C TAG review. — [W3C workshop talk](https://www.w3.org/2020/06/machine-learning-workshop/talks/wreck_a_nice_beach_in_the_browser_getting_the_browser_to_recognize_speech.html), [W3C TAG review #1038](https://tag-github-bot.w3.org/gh/w3ctag/design-reviews/1038)
- Whisper in browser: transformers.js pipeline `automatic-speech-recognition` with `device: "webgpu"`; reported download sizes conflict by source: tiny about 75 to 196 MB, base about 200 MB, with q4 quantization to shrink. First run downloads, then the browser caches. — [Transformers.js WebGPU guide](https://huggingface.co/docs/transformers.js/guides/webgpu), [whisper-web](https://github.com/xenova/whisper-web), [DEV tutorial](https://dev.to/proflead/real-time-audio-to-text-in-your-browser-whisper-webgpu-tutorial-j6d)

Hosted streaming STT (per minute of audio):
- Deepgram Nova-3 monolingual streaming: $0.0048/min promo (was $0.0077); Flux STT English $0.0065 (was $0.0077); billed per second; smart formatting included. — [Deepgram pricing](https://deepgram.com/pricing)
- AssemblyAI Universal-Streaming: third-party figure $0.15/hour (about $0.0025/min); I could not confirm on the vendor page (fetched text did not show the STT rate). — [DEV comparison](https://dev.to/eli_9c82b7dfe52c1bc371ffe/ai-transcription-pricing-2026-whisper-vs-deepgram-vs-assemblyai-2eec)
- OpenAI: pricing page lists gpt-live-transcribe (live transcription) at $0.017/min estimated and gpt-realtime-translate $0.034/min. — [OpenAI pricing](https://developers.openai.com/api/docs/pricing). A separate search summary of the model page says gpt-transcribe is $0.0045/min including Realtime; this conflicts with and is not reconciled against the pricing page. — [gpt-transcribe model page](https://developers.openai.com/api/docs/models/gpt-transcribe)
- Gemini audio input: Gemini 3.1 Flash-Lite $0.50 per 1M audio tokens (paid), text $0.25 in, $1.50 out; audio is 25 tokens per second; Cloud-platform tables show different numbers. — [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) (via search summary; page not fetched directly)

### Inferences
- Gemini audio at 25 tok/s = 1,500 tokens/min, times $0.50/M is about $0.00075/min, the cheapest hosted route if batch (not streaming) is acceptable.
- Deepgram Nova-3 at about $0.005 to $0.008/min is the best-documented real-time price. OpenAI live is 2 to 3x that on the pricing-page figure.

### Gaps
- Real measured Whisper-WebGPU latency per utterance on typical laptops: no solid source found. Whisper is not natively streaming, so chunking/VAD is needed (not researched in depth).
- AssemblyAI vendor streaming price not confirmed.
- Chrome's current on-device Web Speech status in Dec 2026 (shipped or not) not confirmed; "Intent to Ship" thread exists. — [blink-dev](https://groups.google.com/a/chromium.org/g/blink-dev/c/VNOok2dbmHM/m/TQpe9shjCgAJ)

## (c) Narration to diagram: prior art, pipeline, cost and latency

### Takeaway
No speech-to-Excalidraw project turned up. Text-to-diagram is established (LLM emits Mermaid, then mermaid-to-excalidraw converts), but raw-Excalidraw-JSON generation is fragile. For live narration, use an incremental graph (nodes/edges with stable IDs) as the source of truth, auto-layout it, and reconcile into Excalidraw elements.

### Cited Findings
- Excalidraw open-sourced its text-to-diagram: AI produces Mermaid, then Mermaid is converted to a diagram. — [Medium summary](https://medium.com/@venn5708/excalidraw-open-sources-its-text-to-diagram-feature-3810169df601) (secondhand)
- `@excalidraw/mermaid-to-excalidraw` exposes `parseMermaidToExcalidraw(def, config)`; 924 stars, MIT, last push 2026-11-09. Flowcharts and sequence diagrams become editable elements; other Mermaid types export as one image. — [repo](https://github.com/excalidraw/mermaid-to-excalidraw), [open-design skill note](https://open-design.ai/skills/diagram/)
- Asking an LLM for raw Excalidraw JSON (coordinates, bound text pairs, arrow binding, edge routing) is called fragile and error-prone by an MCP project's authors. — [drawmode](https://teamchong.github.io/drawmode), [iterating](https://teamchong.github.io/drawmode/iterating)
- Prompt, LLM to Mermaid, convert to Excalidraw is the pattern shown in an AI Engineer talk on human/AI whiteboarding. — [AI Engineer talk](https://www.ai.engineer/talks/aopgVJBQC0o-ai-human-whiteboarding-partnership)
- Paper: GenAI-DrawIO-Creator uses Claude to generate and edit valid draw.io XML with error checking and real-time updates; evaluation is simulated. — [arXiv 2601.05162](https://arxiv.org/abs/2601.05162)
- tldraw: 51,791 stars, licence not detected (custom); "make-real" style screenshot-to-code was not researched. — [repo](https://github.com/tldraw/tldraw)

### Inferences (pipeline design; not sourced as a built system)
1. Capture: push-to-talk or VAD. STT streams interim text for display. Commit "utterances" on pause (about 700 ms silence) or key release.
2. Extract: on each committed utterance, call a cheap LLM with (current graph JSON + new text) and structured output: ops like `add_node{id,label,kind}`, `add_edge{from,to,label}`, `rename`, `remove`, `group`. Node kinds map to a fixed icon/shape palette (client, load-balancer, server, cache, DB, CDN, queue). Reuse IDs so "the second server" resolves; give the model the existing labels.
3. Layout: run elkjs or dagre on the whole graph each op, but pin positions of nodes the user has dragged. Layered left-to-right suits "client, CDN, LB, servers".
4. Canvas: convert graph to Excalidraw skeleton elements (`convertToExcalidrawElements`) with arrows bound to node IDs; push via `updateScene`. Keep a map graphId to elementId.
5. Undo: treat each utterance as one transaction: snapshot the graph before and push one history entry, so one Ctrl-Z reverts a whole narrated step. Validate ops (reject unknown IDs, cap ops per call), and ignore the model's output if invalid.
6. Incremental safety: model proposes ops only; the app applies them, so the canvas is never rewritten wholesale and manual edits survive.

Cost and latency per minute of speech (my arithmetic from the cited prices; not benchmarks):
- STT: Deepgram about $0.005 to $0.008, OpenAI live about $0.017 (or $0.0045 if the gpt-transcribe figure holds), Gemini audio about $0.001 (batch).
- LLM extraction: about 150 wpm, about 10 commits/min, about 1.5k input tokens each (graph + prompt), about 100 output tokens. About 15k in plus 1k out per minute. At Gemini 3.1 Flash-Lite text prices ($0.25/$1.50 per M) that is about $0.005/min, lower with prompt caching.
- Total about $0.01 to $0.025 per minute of narration; a 20-minute session about $0.20 to $0.50.
- Latency: STT final about 300 ms to 1 s after pause plus LLM about 0.5 to 1.5 s plus layout and render tens of ms, so shapes appear about 1 to 2.5 s after the user pauses. Wispr's 700 ms budget is for plain text, not structured extraction.

### Gaps
- No existing speech-to-Excalidraw project or paper found. No measured accuracy of LLM node/edge extraction from speech.
- Excalidraw TTD streaming behaviour and exact code location not confirmed.
- Latency figures are estimates, not measured.

## Recommendation (MVP versus later)

### Takeaway
MVP: free dictation only, in text fields (labels, notes, prompts) using Web Speech API with a local-Whisper fallback. Later: narrate-to-draw with a hosted streaming STT plus a cheap LLM, at roughly $0.01 to $0.025 per minute.

### Inferences
- MVP (free): push-to-talk button/hotkey calling `SpeechRecognition` (`processLocally` when available, feature-detected). Show a privacy note that Chrome may send audio to a cloud service. Fallback for Firefox or privacy-sensitive users: transformers.js Whisper-tiny/base on WebGPU, lazy-loaded (about 75 to 200 MB, cached). Cost $0 and no server.
- Later (narrate-to-draw): swap in Deepgram Nova-3 streaming (via a short-lived token from a Next.js route, never a long-lived key in the browser) or OpenAI live transcription; add the extraction pipeline above. Gate behind a usage cap.
- Skip custom ASR work: Handy, whisper.cpp and the like are desktop engines, useful only as design references (hold-to-talk, clean-up) since the app is web-based.
- Build the graph-ops layer and undo model first; it is STT-agnostic and can be tested with typed text before any audio.

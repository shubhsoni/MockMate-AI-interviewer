# MockMate v2 — Design Spec & Implementation Plan

**Purpose:** Complete redesign spec + implementation/test plan for an implementing agent (Claude Sonnet). No code in this document is final — it defines contracts, structure, and acceptance criteria.

**Product goal:** A lightweight, fully local-first mock-interview web app running on a MacBook. User picks a model provider (Ollama / OpenAI / Anthropic) and enters an API key **in the UI settings** (no build-time env vars). The app generates an interview question plan from the user's prompt, then runs a spoken interview in **audio-only** or **audio+video** mode (chosen before start). Text input/output is always available. Open-source components are preferred at every layer.

---

## 1. Current-state audit (what's wrong today)

| # | Issue | Severity |
|---|-------|----------|
| 1 | Hard-wired to Gemini Live realtime API (`useGeminiLive.ts`); no other provider can work | Blocker |
| 2 | API key injected at build time via `vite define` from `.env.local` — key baked into the JS bundle, no UI configuration | Blocker |
| 3 | `index.html` loads deps twice: npm packages AND an `importmap` pointing to `aistudiocdn.com` / `esm.sh`. Vite build works but the import map hijacks module resolution at runtime → fragile, not offline-capable | High |
| 4 | Tailwind loaded via CDN `<script>` (not a real build), plus `<link href="/index.css">` referencing a file that doesn't exist (404) | High |
| 5 | Deprecated `ScriptProcessorNode` for mic capture | Medium |
| 6 | No audio-only mode: camera permission is mandatory (`getUserMedia({video, audio})` up front; app dead-ends if denied) | High |
| 7 | No pre-generated question list — questions are improvised turn-by-turn by the live model | High (product requirement) |
| 8 | Feedback generation also hard-coded to Gemini (`gemini-2.5-flash` in `InterviewScreen.tsx`) | Blocker |
| 9 | Monolithic `InterviewScreen.tsx` (~650 lines): compositor canvas, recording, PiP, screen share, AI loop, UI all interleaved | High |
| 10 | Gemini Live outputs audio that is then muted and only transcription shown — wasteful and confusing | Medium |
| 11 | No tests, no lint, no error boundaries | Medium |

**Decision: overhaul.** Keep only: `SetupScreen` form UX (role/JD/custom questions/templates + localStorage), the visual style (dark slate Tailwind), and screen-share capability. Delete `useGeminiLive.ts`, the compositor canvas, webm recording, and PiP.

---

## 2. Target architecture

Pure client-side SPA (Vite + React + TS). **No backend server** — Ollama is the only local process, and cloud providers are called directly from the browser. This keeps the app lightweight: `npm run dev` (or a static build served by anything) is all that's needed.

```
┌──────────────────────────── UI (React) ────────────────────────────┐
│ SetupScreen · SettingsModal · InterviewScreen · ReviewScreen       │
└───────────────┬────────────────────────────────────────────────────┘
                │
      ┌─────────▼──────────┐
      │  InterviewEngine    │  state machine, owns the turn loop
      └─┬─────┬─────┬─────┬─┘
        │     │     │     │
   ┌────▼──┐ ┌▼───┐ ┌▼───┐ ┌▼─────────┐
   │ LLM   │ │STT │ │TTS │ │ Vision    │
   │Adapter│ │Eng.│ │Eng.│ │ Capture   │
   └───┬───┘ └────┘ └────┘ └───────────┘
       │
  Ollama / OpenAI / Anthropic (fetch, streaming)
```

Each engine is an interface with swappable implementations. Engines never import React; UI consumes them via hooks.

### 2.1 Module contracts (create in `src/core/`)

```ts
// providers/types.ts
interface ChatMessage { role: 'system'|'user'|'assistant'; content: MessagePart[] }
type MessagePart = { type: 'text'; text: string } | { type: 'image'; base64: string; mimeType: string }

interface LLMProvider {
  id: 'ollama' | 'openai' | 'anthropic';
  listModels(): Promise<string[]>;              // dynamic — never hardcode model names in UI
  chat(messages: ChatMessage[], opts: { model: string; json?: boolean; signal?: AbortSignal },
       onToken?: (t: string) => void): Promise<string>;   // streaming via onToken, resolves full text
  supportsVision(model: string): boolean | 'unknown';
  testConnection(): Promise<{ ok: boolean; error?: string }>;
}

// stt/types.ts
interface SttEngine {
  init(onProgress?: (pct: number) => void): Promise<void>;  // model download/warmup
  start(onUtterance: (text: string) => void, onPartial?: (text: string) => void): Promise<void>;
  stop(): Promise<void>;
  readonly ready: boolean;
}

// tts/types.ts
interface TtsEngine {
  speak(text: string, opts?: { voice?: string; rate?: number }): Promise<void>; // resolves when done
  cancel(): void;
  listVoices(): { id: string; name: string }[];
}
```

### 2.2 Provider implementations (`src/core/providers/`)

All three speak plain `fetch` with SSE/NDJSON streaming. No provider SDKs — remove `@google/genai` entirely; zero new heavy deps.

**Ollama** (`ollama.ts`) — default provider, fully open source & local.
- Base URL configurable, default `http://localhost:11434`.
- `listModels()` → `GET /api/tags`.
- `chat()` → `POST /api/chat` with `stream: true` (NDJSON lines). Images: Ollama chat API takes `images: [base64]` on the message.
- `json: true` → pass `format: "json"`.
- `supportsVision()` → check model details from `/api/show` (`capabilities` includes `vision`) — cache result; else `'unknown'`.
- **CORS:** browser calls require `OLLAMA_ORIGINS`. Settings UI must surface a copy-pasteable fix when `testConnection()` fails with a network error:
  `launchctl setenv OLLAMA_ORIGINS "*"` then restart Ollama.app (or `OLLAMA_ORIGINS="*" ollama serve`).

**OpenAI** (`openai.ts`)
- `POST https://api.openai.com/v1/chat/completions`, `stream: true` (SSE `data:` lines). Browser CORS is permitted.
- Images as `{ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,...' } }`.
- `listModels()` → `GET /v1/models`, filter ids matching `/^(gpt|o\d)/`, sort desc.
- `json: true` → `response_format: { type: 'json_object' }`.

**Anthropic** (`anthropic.ts`)
- `POST https://api.anthropic.com/v1/messages` with headers `x-api-key`, `anthropic-version: 2023-06-01`, and **`anthropic-dangerous-direct-browser-access: true`** (required for browser CORS).
- Streaming: SSE (`content_block_delta` events).
- Images as `{ type: 'image', source: { type: 'base64', media_type, data } }`.
- `listModels()` → `GET /v1/models`.
- System prompt goes in top-level `system` field, not the messages array.

**Security note to render in Settings UI:** keys are stored in `localStorage` and used from the browser — fine for a personal local tool; never deploy this publicly.

### 2.3 STT (`src/core/stt/`) — default: in-browser Whisper (open source)

`whisperStt.ts`:
- `@huggingface/transformers` (transformers.js) `automatic-speech-recognition` pipeline, model `onnx-community/whisper-base` (default; `whisper-small` selectable in Settings for accuracy). Device: `webgpu` with `wasm` fallback (feature-detect `navigator.gpu`). Models cached in browser Cache/IndexedDB after first download (~80–250 MB one-time).
- **Utterance segmentation via VAD:** `@ricky0123/vad-web` (open-source Silero VAD, ONNX, tiny). VAD emits speech segments (Float32Array @16 kHz) → feed each segment to Whisper → `onUtterance(text)`. This replaces `ScriptProcessorNode` entirely (vad-web uses AudioWorklet internally). ⚠️ vad-web fetches its worklet/onnx/wasm assets from a CDN **by default** — override the asset paths and copy them into `public/` at build time (vite plugin or `vite-plugin-static-copy`) so the app has no CDN dependency.
- Silence threshold to end an utterance: VAD default (`redemptionFrames`) tuned to ~1.2 s so candidates can pause mid-answer. Expose "end of answer" as: utterance received AND no new speech for N seconds (configurable, default 2.5 s) OR user clicks "Done answering".

`webSpeechStt.ts` (fallback, selectable): thin wrapper over `SpeechRecognition`/`webkitSpeechRecognition` with `continuous: true, interimResults: true`. Label it in Settings as "browser-native (may use cloud in Chrome)".

Keep `SttEngine` factory so a future `whisper.cpp` server client can be added without touching callers.

### 2.4 TTS (`src/core/tts/`)

- Default `webSpeechTts.ts`: `window.speechSynthesis` — zero download, and on macOS uses local system voices. Handle the Chrome quirk: long texts can cut off → chunk by sentence; call `speechSynthesis.cancel()` before each `speak`.
- Settings toggle "Voice output: on/off". Off = interviewer questions render as text only (text-out always available regardless).
- Optional stretch (Phase 6): `kokoro-js` (open-source Kokoro-82M, WebGPU) as a higher-quality local engine behind the same interface. Not required for v2 acceptance.

### 2.5 Vision capture (`src/core/vision/frameCapture.ts`)

- Only active in **audio+video** mode. Holds camera `MediaStream` (video only — mic is owned by VAD) and optional screen-share stream (`getDisplayMedia`).
- `captureFrame(source: 'camera'|'screen'): Promise<{ base64, mimeType }>` — draw current frame to an offscreen canvas at max 768px wide, JPEG q=0.8.
- **Frame policy (lightweight by design):** no continuous streaming. One camera frame is attached to the LLM request when the candidate finishes an answer; if screen share is active, one screen frame is attached too (screen frame replaces camera frame as primary, camera becomes secondary). That's ≤2 images per turn.
- If the selected model reports no vision support, capture is skipped silently and a small badge shows "video not analyzed by this model".

### 2.6 InterviewEngine (`src/core/interview/engine.ts`)

A plain TS class (no React) exposing an event-emitter/subscribe API; wrapped by `useInterview()` hook.

**Phase A — Question plan generation (before interview starts):**
- Input: `{ jobRole, jobDescription, customQuestions?, questionCount (default 6) }`.
- One `chat()` call with `json: true`: "Generate an interview plan… return `{"questions":[{"id","text","topic","difficulty"}]}`". Custom questions must be included verbatim and marked `source: 'user'`.
- Parse defensively (strip markdown fences, validate shape, retry once on parse failure). Show the generated list to the user for review/edit/reorder before starting (simple list UI, delete + add).

**Phase B — Turn loop state machine:**

```
IDLE → GENERATING_PLAN → REVIEW_PLAN → ASKING → LISTENING → EVALUATING → (ASKING | FOLLOW_UP | COMPLETE) → FEEDBACK
```

- `ASKING`: current question shown as text (always) + spoken via TTS (if voice on). STT paused while TTS speaks (prevents self-hearing).
- `LISTENING`: STT active; partial transcript rendered live; user can also type an answer in the text box (typed text is appended to the utterance buffer). "Done answering" button always visible; auto-advance on silence timeout.
- `EVALUATING`: one streaming `chat()` call with system prompt (interviewer persona + plan + transcript so far) + the answer (+ frames in video mode). Model returns JSON: `{ "action": "follow_up" | "next", "say": "<one short spoken line: acknowledgement + follow-up question OR transition>", "hint": "<≤12-word private coaching hint or null>" }`.
  - `follow_up` allowed max 1 per planned question (engine enforces, not the model).
  - `hint` powers the **real-time feedback** nice-to-have: rendered as a small dismissible coach chip (e.g., "Add a concrete metric"), never spoken.
- Local (no-LLM) live metrics per answer, computed from transcript: words/min, filler-word count (um/uh/like/you know), answer duration. Shown subtly in the coach chip area.
- `COMPLETE`: after last planned question, model asked for a closing line; then →
- `FEEDBACK`: one `chat()` call (same provider) with full transcript → markdown report (reuse the existing report structure: summary / strengths / improvements, plus per-question 1–5 scores).

**Interruptions/cleanup:** `AbortController` on every in-flight fetch; `engine.dispose()` stops STT, TTS, tracks. End Interview works from any state.

### 2.7 Settings (`src/core/settings.ts` + `SettingsModal.tsx`)

Single `AppSettings` object persisted to `localStorage` (`mockmate.settings.v1`), exposed via context:

```ts
interface AppSettings {
  provider: 'ollama'|'openai'|'anthropic';
  ollama: { baseUrl: string };            // default http://localhost:11434
  apiKeys: { openai?: string; anthropic?: string };  // masked input, show/hide toggle
  model: string;                          // per-provider remembered: models: Record<providerId, string>
  sttEngine: 'whisper'|'webspeech';
  whisperModel: 'base'|'small';
  ttsEnabled: boolean; ttsVoice?: string; ttsRate: number;
  silenceTimeoutSec: number;              // default 2.5
  questionCount: number;                  // default 6
}
```

Settings UI (gear icon on SetupScreen, modal):
- Provider radio → shows relevant fields (base URL for Ollama; key input for OpenAI/Anthropic).
- **Test connection** button → `testConnection()` + `listModels()`; on success populate model dropdown; on Ollama CORS failure show the `OLLAMA_ORIGINS` fix inline.
- STT engine + Whisper size, TTS toggle/voice/rate, timing knobs.
- SetupScreen shows a status pill ("Ollama · qwen2.5vl · connected") and blocks Start until a connection test has passed at least once for the chosen provider.

### 2.8 Mode selection

On SetupScreen, before Start (persisted as last-used):
- **Text-only** — no mic/camera permission requested at all. Interview runs as chat: question text → typed answer.
- **Audio** — mic only (`getUserMedia({audio:true})`). Spoken Q&A + live transcript. Text input still available.
- **Audio + Video** — mic + camera; screen-share toggle available during interview. Frame policy per §2.5.

Permission requests happen only when the mode needs them, only at interview start, with graceful degradation (camera denied → offer to continue in audio mode instead of dead-ending).

### 2.9 New file structure

```
src/
  main.tsx  App.tsx  index.css        (Tailwind v4 via @tailwindcss/vite)
  types.ts
  core/
    settings.ts
    providers/ types.ts ollama.ts openai.ts anthropic.ts factory.ts sse.ts
    stt/       types.ts whisperStt.ts webSpeechStt.ts factory.ts
    tts/       types.ts webSpeechTts.ts
    vision/    frameCapture.ts
    interview/ engine.ts prompts.ts metrics.ts planSchema.ts
  hooks/       useInterview.ts useSettings.ts
  components/
    SetupScreen.tsx SettingsModal.tsx PlanReview.tsx
    InterviewScreen.tsx   (thin: layout + subscriptions only)
    VideoPanel.tsx TranscriptPanel.tsx CoachChip.tsx ReviewScreen.tsx
```

**Deletions:** `hooks/useGeminiLive.ts`, `hooks/useMediaRecorder.ts`, `utils/audioUtils.ts`, compositor/recording/PiP code, `@google/genai` dep, import map + Tailwind CDN in `index.html`, `GEMINI_API_KEY` defines in `vite.config.ts`, `.env.local`.

**Dependencies after overhaul:** react, react-dom, react-markdown, lucide-react, `@huggingface/transformers`, `@ricky0123/vad-web`, tailwindcss (dev). Nothing else.

---

## 3. Implementation plan (ordered phases for Sonnet)

Each phase must end with: `npm run build` clean, `npm test` green, and the manual checks listed.

**Phase 0 — Project hygiene**
1. Move source into `src/`, fix `index.html` (remove import map, Tailwind CDN, dead `/index.css` link; add real `index.css` with Tailwind v4 `@import "tailwindcss"` + the markdown styles).
2. Remove `@google/genai`; add new deps; strip `vite.config.ts` defines; delete `.env.local` and README's Gemini instructions (rewrite README: prerequisites = Node 20+, optionally Ollama; run instructions; Ollama CORS note).
3. Add `vitest` + `@testing-library/react`, ESLint (flat config, typescript-eslint), `npm test`/`lint` scripts. Add `tsc --noEmit` to build script.
   ✅ App renders SetupScreen with styling intact.

**Phase 1 — Settings + providers**
4. Implement `settings.ts`, `useSettings`, `SettingsModal`, status pill.
5. Implement `sse.ts` (shared SSE/NDJSON stream reader), then `ollama.ts`, `openai.ts`, `anthropic.ts`, `factory.ts`, with `listModels`, `testConnection`, streaming `chat`, vision message mapping.
   ✅ Unit tests for all three adapters against mocked `fetch` (request shape, stream parsing, error mapping). Manual: test-connection works against real local Ollama.

**Phase 2 — Question plan + text-only interview (first end-to-end value)**
6. `prompts.ts` (plan-generation prompt, interviewer system prompt, evaluate-turn prompt, feedback prompt) + `planSchema.ts` (zod-free manual validation, keep it light).
7. `engine.ts` state machine + `useInterview`; PlanReview UI; text-only mode end-to-end: generate plan → review → chat-style interview → feedback report on ReviewScreen (reuse existing report layout; keep transcript download).
   ✅ Engine unit tests with a `MockProvider` (scripted responses): full happy path, follow-up cap, JSON-repair retry, abort mid-turn.

**Phase 3 — Audio mode**
8. `whisperStt.ts` (transformers.js + vad-web) with download-progress UI on first use; `webSpeechStt.ts`; `webSpeechTts.ts` with sentence chunking; wire into engine (TTS-then-listen sequencing, silence auto-advance, "Done answering" button, live partial transcript, typed-answer merge).
   ✅ Manual on MacBook (see test plan §4.3). Unit: metrics.ts (WPM/filler counting) fully tested.

**Phase 4 — Video mode + screen share**
9. `frameCapture.ts`, `VideoPanel` (camera preview mirrored, screen-share toggle, "not analyzed" badge), attach frames per policy in `EVALUATING`, graceful permission fallback.
   ✅ Manual with Ollama vision model (e.g. any model where `/api/show` reports vision) and Claude/GPT.

**Phase 5 — Real-time coaching (nice-to-have) + polish**
10. CoachChip (LLM `hint` + local metrics), error boundary, connection-lost toast + retry, empty states, keyboard shortcut (Space = done answering when not typing).
11. Final README + `TESTING.md` from §4 checklists.

**Explicit non-goals for v2:** webm recording, PiP, multi-user, deployment/auth, realtime speech-to-speech APIs, conversation memory across sessions.

---

## 4. Test plan

### 4.1 Unit (vitest, run in CI/`npm test`)
- **Providers (×3):** correct URL/headers/body incl. images & JSON mode; streaming assembly from fixture SSE/NDJSON chunks; 401/404/network errors → typed `ProviderError`; Anthropic system-field extraction; Ollama vision-capability caching.
- **Engine:** state transitions (table-driven); follow-up cap = 1; silence-timeout advance (fake timers); plan JSON repair (fenced, truncated, invalid → retry → fail with user-visible error); dispose aborts in-flight fetch; typed + spoken answer merge order.
- **Prompts/planSchema:** custom questions appear verbatim & flagged; schema rejects malformed items.
- **Metrics:** WPM, filler counts (case-insensitive, word-boundary), edge: empty answer.
- **Settings:** persistence round-trip, migration default when key absent, per-provider model memory.

### 4.2 Component (testing-library)
- SettingsModal: provider switch shows/hides fields; key masked; test-connection success populates models, failure shows Ollama CORS help.
- SetupScreen: Start disabled until connection verified; mode selector persists.
- PlanReview: edit/delete/reorder updates plan passed to engine.
- InterviewScreen: renders question text with TTS off; text answer submits in text-only mode.

### 4.3 Manual acceptance matrix (MacBook, macOS)

Browsers: Chrome (primary, WebGPU) and Safari (wasm fallback path).

| # | Scenario | Pass criteria |
|---|----------|---------------|
| M1 | Fresh clone → `npm i && npm run dev` with **no** env vars | App loads, Settings prompts for provider |
| M2 | Ollama w/o CORS env | Test-connection fails with actionable `OLLAMA_ORIGINS` instructions |
| M3 | Ollama with CORS set | Models listed; text-only interview end-to-end incl. feedback |
| M4 | OpenAI key (from UI) | Same as M3; key survives reload; never appears in bundle or URL |
| M5 | Anthropic key | Same as M3 (verifies browser-access header) |
| M6 | Audio mode, Whisper base, Chrome | First run shows model download %, then: question spoken, answer transcribed, ≥90% usable accuracy in quiet room, silence auto-advance ~2.5 s, no TTS self-transcription |
| M7 | Audio mode, Safari | wasm fallback works (slower ok) or clean error suggesting Chrome |
| M8 | Mic permission denied | Clear message + offer text-only fallback, no crash |
| M9 | Audio+video, vision model | Answer referencing a held-up object/screen content is acknowledged by follow-up |
| M10 | Screen share during answer | Screen frame attached (verify via network inspector: 1–2 images per turn max) |
| M11 | Camera denied in A+V mode | Offered downgrade to audio mode |
| M12 | Kill Ollama mid-interview | Toast + retry; End Interview still yields partial feedback from transcript |
| M13 | End interview after 1 answer | Feedback still generated; "insufficient data" path when 0 answers |
| M14 | Templates from v1 localStorage | Still load (key unchanged) |
| M15 | Lighthouse/bundle | Initial JS bundle (pre-Whisper-download) < 500 KB gzipped; no CDN requests except provider APIs + HF model fetch |

### 4.4 Performance targets (M-series MacBook)
- Whisper-base utterance (≤15 s speech) transcribed < 2 s on WebGPU.
- First interviewer token < 3 s local (7–8B Ollama model) / < 2 s cloud.
- Idle CPU during LISTENING < 15% (VAD only, no busy render loops — verify no leftover rAF loops).

---

## 5. Acceptance criteria (definition of done)
1. No Gemini/`@google/genai` code or env-var keys anywhere; `git grep -i gemini` returns only PLAN.md/README history.
2. Provider + key + model fully configurable in UI; all three providers pass M3–M5.
3. Three modes work as specified; text I/O available in all of them.
4. STT/TTS/LLM/vision each behind their interface; adding a 4th provider or a whisper.cpp STT requires touching only `core/*` factories.
5. All unit/component tests pass; manual matrix M1–M14 pass on Chrome/macOS.

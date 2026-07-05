# MockMate — local-first AI mock interviewer

A lightweight web app that runs mock interviews on your MacBook. Pick a model provider
(**Ollama** local & open source, **OpenAI**, **Anthropic**, or **Google Gemini**), configure it
entirely from the in-app Settings (no env vars, no build-time keys), and practice in one of
three modes:

- **Text only** — type answers; no mic or camera needed.
- **Audio** — spoken Q&A. Speech-to-text runs **fully locally** in your browser
  (open-source Whisper + Silero VAD via WebGPU); questions are spoken with your Mac's
  built-in system voices. Text input/output stays available.
- **Audio + Video** — adds webcam + optional screen share. One frame is attached to each
  answer so vision-capable models (e.g. Ollama `qwen2.5vl`, GPT-4o, Claude) can comment on
  what you show.

The app generates an editable question plan from your target role + job description, asks
follow-ups when answers are shallow, shows private real-time coaching hints (plus local
words-per-minute / filler-word metrics), and ends with a structured feedback report.

## Run it

Prerequisites: **Node.js ≥ 22.18**. Optional: [Ollama](https://ollama.com) for fully local models.

```bash
npm install
npm run dev        # → http://localhost:3000
```

Then open **Settings** (gear, bottom-left), pick a provider, and hit **Test connection**.

### Using Ollama (recommended, fully local)

Browsers can only call Ollama if it allows cross-origin requests:

```bash
launchctl setenv OLLAMA_ORIGINS "*"   # then quit & reopen the Ollama app
# or: OLLAMA_ORIGINS="*" ollama serve
```

For video mode pick a vision-capable model (`ollama pull qwen2.5vl`); the app detects vision
support automatically and skips frames for text-only models.

### Using OpenAI / Anthropic / Gemini

Paste your API key in Settings (Gemini keys come from [Google AI Studio](https://aistudio.google.com/apikey)). Keys are stored in your browser's localStorage and sent only
to the provider — fine for a personal local tool; **don't deploy this app publicly**.

## Notes

- First audio interview downloads the Whisper model once (~200 MB for `base`), then it's
  cached by the browser. WebGPU (Chrome) is fastest; Safari falls back to WASM.
- All VAD/ONNX assets are bundled and served locally (`/vad/`) — no CDN at runtime.
- `npm test` runs the core unit-test suite (Node's built-in runner, zero test deps).
- `npm run build` type-checks and produces a static build in `dist/`.

See `Fable-PLAN.md` for the full design spec and `TESTING.md` for the manual test matrix.

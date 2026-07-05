# TESTING

## Automated

```bash
npm test           # core unit tests (providers, engine, prompts, metrics, settings)
npm run build      # tsc --noEmit type-check + vite production build
```

The core suite (42 tests) covers: SSE/NDJSON stream parsing, all three provider adapters
(request shape, streaming assembly, image mapping, error mapping, CORS guidance), plan JSON
parsing + repair retry, the full engine state machine (happy path, follow-up cap, silence
auto-advance with fake timers, early end, abort on dispose), delivery metrics, and settings
persistence/migration.

## Manual acceptance matrix (macOS)

Test in Chrome (WebGPU) and Safari (WASM fallback).

| # | Scenario | Pass criteria |
|---|----------|---------------|
| M1 | Fresh clone → `npm i && npm run dev`, no env vars | App loads; Settings prompts for provider |
| M2 | Ollama without `OLLAMA_ORIGINS` | Test connection fails with actionable CORS instructions |
| M3 | Ollama with CORS set | Models listed; text-only interview end-to-end incl. feedback |
| M4 | OpenAI key entered in UI | Same as M3; key survives reload; never in URL/bundle |
| M5 | Anthropic key entered in UI | Same as M3 (verifies browser-access header) |
| M6 | Audio mode, Whisper base, Chrome | Download % shown once; question spoken; answer transcribed; silence auto-advance (~2.5 s); no TTS self-transcription |
| M7 | Audio mode, Safari | WASM fallback works (slower is OK) |
| M8 | Mic permission denied | Clear error; no crash; can go back to setup |
| M9 | Audio+Video with a vision model | Held-up object / screen content acknowledged in follow-up |
| M10 | Screen share during answer | Network inspector shows ≤2 images per turn |
| M11 | Camera denied in A+V mode | Downgrades to audio with a visible notice |
| M12 | Kill Ollama mid-interview | Error surfaced; End Interview still yields feedback from transcript |
| M13 | End interview after 1 answer / after 0 answers | Feedback generated / "no feedback" empty state |
| M14 | Templates saved in v1 | Still load (same localStorage key) |
| M15 | Bundle check | No CDN requests except provider APIs + HF model download |

## Performance targets (M-series MacBook)

- Whisper-base utterance (≤15 s speech) transcribed < 2 s on WebGPU.
- First interviewer token < 3 s local (7–8B model) / < 2 s cloud.
- Idle CPU while listening < 15 % (VAD only; no render loops).

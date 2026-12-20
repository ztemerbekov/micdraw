# Changelog

## 0.3.1 (2026-12-20)

- The agent runs on GPT-6.2 Sol, OpenAI's newest Sol, for Codex and the OpenAI API, at GPT-6.1 Sol's price. A saved pick of GPT-6.1 Sol moves to it on start and keeps its Fast mode setting. In one replayed session through Codex both models drew the same 16-element diagram at about 7-8 s a turn, and GPT-6.2 Sol answers in Fast mode; the OpenAI API route was checked against the docs only.

## 0.3.0 (2026-12-20)

- Local Moonshine on Apple Silicon Macs runs sidecar 0.2.0, built from Moonshine 0.1.6 with its rebuilt English models. On one synthesized talk the medium model returned the same text as before, started in about 8 s instead of 12-13 s, and kept the last words when Stop came right after speech (#100). The model is downloaded again once, 261 MB for medium. Intel Macs stay on Moonshine 0.0.59, the last version built for them (#122).
- The first run of a local Moonshine model no longer shows its download as a stream of errors. Moonshine prints a progress bar per file while it downloads, and every line of it reached the page as a transcription error; the server log now says once that the model is downloading (#122).
- The agent runs on AI SDK 7. Requests to the models keep their shape, and the session cost card still counts cached input. Checked in a live session with Codex; the OpenAI API, OpenRouter, xAI and Ollama were compared request by request, not run live (#111).
- Dependencies are current: sherpa-onnx 2.0.4 for local transcription (Russian, English and Mandarin checked against 1.13.8 on macOS), Excalidraw 0.18.1 and React 19.3.1 in the page, and patched body-parser and qs, which clears the two advisories `npm audit` reported. The tests now also run on Node 26.
- Stop no longer drops what you just said. The agent finishes the edit it is drawing when you click Stop, where before that edit was thrown away, and the phrase the speech engine hands over as listening stops is drawn too: with OpenAI Realtime, a Stop within a second of the last words used to lose that phrase. Stop gives the engine up to 3.5 s for its last phrase, then waits for the queued turns. Reset, back to staging and Go Live still cancel at once, and so does an edit of your own on the board, because the agent's remaining edits were written against the board before it. Ported from autopreso#24 by Julien Talbot (#69).

## 0.2.4 (2026-10-04)

- The "Start Preso" button is now "Go Live", and the Staging / Preso toggle is Staging / Live, so the last of autopreso's "preso" is gone from the page (#20). The page's own routes moved from `/api/preso/*` to `/api/live/*` (#94).
- Local Moonshine on macOS runs Mic Draw's own sidecar, `@micdraw/moonshine-darwin-arm64` or `-x64` 0.1.1, built in this repository's CI from Moonshine 0.0.59, instead of autopreso's `@autopreso/moonshine-darwin-*` (#55).

## 0.2.3 (2026-10-04)

- The OpenAI API key field in the agent and voice settings no longer disappears after the first typed character when no key is saved yet.
- Losing the connection to the server turns the microphone off. Before, audio kept streaming into the closed connection while the page showed listening as stopped.
- A drawing made on the staging canvas right after the page loads is no longer wiped by a delayed refresh.
- The canvas no longer re-renders on every caption, cost and status update, each live screenshot is encoded once instead of twice, and the page loads Excalidraw's minified stylesheet.
- xAI, OpenRouter and Ollama models think as little as they allow: Mic Draw asks the provider which reasoning efforts the model accepts and sends the lowest, `none` on `grok-4.3` and `low` on `grok-4.5` and later, which otherwise default to `high`. Suggested by Julien Talbot. Through OpenRouter, `grok-4.3` went from a median 6.2 s per turn to 3.3 s; xAI directly and Ollama are not verified live (#78).

## 0.2.2 (2026-10-03)

- Local transcription adds German, French, Spanish and Mandarin Chinese: Kroko for the first three and a small Zipformer CTC model for Mandarin, all through sherpa-onnx on every platform. On 40 FLEURS clips per language they got 4.3%, 7.7% and 3.5% of words wrong and 11.7% of Mandarin characters (#13).

## 0.2.1 (2026-10-03)

- When an edit leaves two elements with the same id, the agent gets a warning naming their lines and fixes it on its next step, instead of leaving a stray copy on the board.
- xAI works as an agent provider (Grok, `grok-4.3` by default) and as a speech engine (`grok-voice-transcribe-2.0`, 14 of the 16 cloud languages), with one key for both. Ported from autopreso#24 by Julien Talbot; checked against xAI's docs, not verified live.

## 0.2.0 (2026-10-03)

The first release as Mic Draw.

- Renamed the project to Mic Draw (npm package and command: `micdraw`).
- Replaced the inherited release-please and no-mistakes automation: publishing a GitHub Release now publishes the package to npm.
- Local multilingual transcription: the new default `local` provider streams English (Moonshine on macOS, Kroko via sherpa-onnx elsewhere) and Russian (Vosk via sherpa-onnx); language and model are chosen in the Voice panel.
- Faster drawing: when a label would overflow its shape, the app grows the shape itself instead of sending the agent on another edit pass, and it measures labels with Excalidraw's own 5 px padding.
- OpenAI Realtime transcription now defaults to `gpt-live-transcribe`, and its menu drops `whisper-1`, `gpt-4o-transcribe` and `gpt-4o-mini-transcribe`, which OpenAI no longer serves for realtime transcription; a saved pick of one of them switches on start. The Ollama model field suggests `qwen3.6`. Chosen from the vendors' docs, not verified live.
- OpenAI Realtime and Deepgram transcribe in 16 languages, chosen in the Voice panel, and Deepgram adds Mixed languages for talks that switch between them. From the vendors' docs, not verified live.
- The agent's debug and cache logs roll over to `<name>.1` past 10 MB, and the test suite no longer writes into `~/.config/micdraw/logs`.
- Session cost counts every step of an agent turn, not just the last one, and no longer bills reasoning tokens twice.
- The page no longer sends the agent's own board back as a user drawing, so the agent keeps its compact elements instead of Excalidraw's expanded ones.
- The agent uses GPT-6.1 Sol (`gpt-6.1-sol`), in Fast mode on Codex. It is the only model the OpenAI and Codex menus offer: GPT-6 Sol and GPT-6 Luna reply sooner, but their drawings fell short. Fast mode is its own switch, and an old saved name like `gpt-5.5-fast` means Fast mode on. A saved pick of GPT-6 Sol or Luna, or of a model Codex no longer serves (GPT-5.5 leaves it on 2026-10-14), switches to GPT-6.1 Sol on start in the same mode. The reasoning effort menu runs from `low` to `max`; a saved `none`, which GPT-6.1 Sol rejects, switches to `low`.
- An agent turn now ends as soon as an edit lands without warnings, instead of asking the model for a closing "DONE". That request took 1.5-3.3 s per turn while the next phrase waited.

Versions up to 0.1.8 were released as autopreso. See the [autopreso changelog](https://github.com/kunchenguid/autopreso/blob/main/CHANGELOG.md).

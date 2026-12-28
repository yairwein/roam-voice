# Voice for Pi Roam

Dictate into the chat composer in English or Hebrew. TinyASR runs in a Web Worker on your device. No API key is needed. The plugin does not save or upload microphone audio. Transcribed text becomes part of the normal Pi draft.

## Install

Copy the contents of this repository into `~/.config/pi/server/default/plugins/wein.voice/`, apply plugin changes in Pi Roam, then reload the page to pick up the audio worklet policy. Requires Pi Roam 1.10, the transcript plugin, an owner account, HTTPS or localhost, and a browser with microphone access, WebAssembly SIMD, AudioWorklet and DecompressionStream.

## Dictate

1. Select **EN** or **HE** and tap the microphone. The browser remembers the language.
2. On first use, wait for the language pack and grant microphone permission. Speak when the timer starts.
3. Tap the microphone again to finalize. Words appear at the caret and are corrected in place. Escape keeps the current words without waiting for refinement. Manual edits interrupt dictation to protect your draft. Hiding the tab or reaching 55 seconds stops capture.

The browser downloads the runtime, voice activity detector and selected pack (EN ~32 MiB; HE ~36 MiB) from `raw.githubusercontent.com`. Assets are pinned and checked against SHA-256 hashes before use. Cache Storage keeps them per site and browser profile until cleared or evicted. The last used model stays warm in the tab.

## Development

Run `node --test test/*.test.ts` with Node 24 or later. `web.tsx` supplies the composer controls, `inline.ts` tracks edits, `local.ts` manages microphone and recognition sessions, and `server.ts` serves the fixed worker and worklet scripts in `scripts.ts`.

## License

The original plugin code is available under the [MIT License](LICENSE). Third-party software and models retain their own licenses.

[TinyASR runtime and models](https://github.com/dkaraush/tinyasr/tree/39021c5372df3d311c9968583c60331e03ab097b) (GPL-3.0-or-later) and [Silero VAD](https://github.com/snakers4/silero-vad) (MIT) are downloaded at runtime, not committed here. See the upstream repositories for sources, license terms and attribution.

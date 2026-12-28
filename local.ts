import {
	type Language,
	maxSeconds,
	workerPath,
	workletPath,
} from "./config.ts";
export type Status =
	| "Opening…"
	| "Loading…"
	| "Recording"
	| "Finishing…"
	| `${"EN" | "HE"} ${number}%`;

// A single worker retains the active language pack between recordings.
let warm: { lang: Language; worker: Worker } | undefined;
let leased = false;
export function local(
	lang: Language,
	ui: {
		status: (s: Status) => void;
		preview: (s: string) => void;
		finish: (text: string, error: string) => void;
	},
) {
	if (leased) throw Error("Local microphone already in use.");
	if (warm?.lang !== lang) {
		warm?.worker.terminate();
		warm = undefined;
	}
	const ctx = new AudioContext({ sampleRate: 16000 });
	let worker: Worker,
		stream: MediaStream | undefined,
		node: AudioWorkletNode | undefined,
		closed = false,
		ending = false,
		started = false,
		uncached = false;
	let timeout: number, limit: number, loaded: (() => void) | undefined;
	leased = true;

	function release() {
		stream?.getTracks().forEach((t) => {
			t.onended = null;
			t.stop();
		});
		node?.disconnect();
		if (ctx.state !== "closed") void ctx.close().catch(() => {});
	}

	function close(text = "", error = "", keep = false) {
		if (closed) return;
		closed = true;
		leased = false;
		loaded?.();
		clearTimeout(timeout);
		clearTimeout(limit);
		release();
		if (worker) {
			worker.onmessage = null;
			worker.onerror = null;
			if (keep) warm = { worker, lang };
			else worker.terminate();
		}
		ui.finish(text, error);
	}

	function stop(cancel = false) {
		if (cancel || !started) {
			close();
			return;
		}
		if (ending) return;
		ending = true;

		ui.status("Finishing…");
		timeout = window.setTimeout(
			() => close("", "Local transcription timed out."),
			15000,
		);
		node?.port.postMessage("flush");
		stream?.getTracks().forEach((t) => t.stop());
	}

	function fail(e: unknown) {
		if (!closed) {
			close(
				"",
				e instanceof DOMException
					? e.message
					: !navigator.mediaDevices?.getUserMedia
						? "Microphone requires HTTPS or localhost."
						: !started
							? "Could not start dictation. Check the model download and microphone access."
							: "Dictation interrupted. Try again.",
			);
		}
	}

	async function run() {
		const cached = warm;
		warm = undefined;
		if (cached) worker = cached.worker;
		else worker = new Worker(workerPath);
		worker.onerror = fail;

		const loading = new Promise<void>((resolve) => (loaded = resolve));
		worker.onmessage = ({ data }) => {
			if (closed) return;
			if (data.error) return fail(data.error);
			if (data.uncached) uncached = true;
			if (data.progress != null)
				ui.status(`${lang === "en" ? "EN" : "HE"} ${data.progress}%`);
			if (data.ready) {
				loaded?.();
			}

			if (data.done) {
				close(
					data.text,
					!data.text
						? "No speech detected."
						: uncached
							? "Storage unavailable; model not cached."
							: "",
					true,
				);
			} else if (data.text != null) ui.preview(data.text);
		};
		if (!cached) {
			timeout = window.setTimeout(
				() => close("", "Model download timed out."),
				180000,
			);
			ui.status("Loading…");
			worker.postMessage({ lang });
			void navigator.storage?.persist?.().catch(() => {});
		}
		await Promise.all([
			ctx.resume(),
			ctx.audioWorklet.addModule(workletPath),
			cached ? null : loading,
		]);
		if (closed) return;
		clearTimeout(timeout);
		ui.status("Opening…");
		stream = await navigator.mediaDevices.getUserMedia({
			audio: { channelCount: 1 },
		});
		if (closed) {
			release();
			return;
		}
		node = new AudioWorkletNode(ctx, "voice-capture");
		node.onprocessorerror = fail;
		node.port.onmessage = ({ data }) => {
			if (closed) return;
			if (data === null) {
				release();
				worker.postMessage("stop");
			} else worker.postMessage(data, [data.buffer]);
		};
		worker.postMessage("start");
		ctx.createMediaStreamSource(stream).connect(node);
		node.connect(ctx.destination);
		stream.getAudioTracks()[0].onended = () => stop();
		started = true;
		ui.status("Recording");
		limit = window.setTimeout(() => stop(), maxSeconds * 1000);
	}
	void run().catch(fail);
	return stop;
}

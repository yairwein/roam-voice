export const assetBase =
	"https://raw.githubusercontent.com/dkaraush/tinyasr/39021c5372df3d311c9968583c60331e03ab097b/";
// TinyASR WebAssembly ABI: https://github.com/dkaraush/tinyasr (GPL-3.0-or-later).
// The worker accepts only PCM and session controls; it never uploads audio.
export const recognition = String.raw`
const base = ${JSON.stringify(assetBase)};
const assets = {
	relaxed: [
		"web/tinyasr-relaxed.wasm",
		"02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d",
	],
	wasm: [
		"web/tinyasr.wasm",
		"feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7",
	],
	vad: [
		"models/silero_vad.onnx.gz",
		"4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
	],
	en: [
		"models/en-ru-uk.tzf.gz",
		"5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53",
		33400935,
	],
	he: [
		"models/he.tzf.gz",
		"dcda824d137c690816796803af6dfccaab82beb3a1d9387e446803b12aa2d365",
		37799563,
	],
};
async function asset(key) {
	const [path, hash, size] = assets[key],
		url = base + path;
	let cache, response;
	try {
		cache = await caches.open("wein.voice.tinyasr.v1");
		response = await cache.match(url);
	} catch {}
	const hit = !!response;
	if (!hit)
		response = await fetch(url, {
			credentials: "omit",
			referrerPolicy: "no-referrer",
		});
	if (!response.ok) throw Error("Download failed: " + path);
	let count = 0,
		last = -1;
	const bytes = await new Response(
		response.body.pipeThrough(
			new TransformStream({
				transform(chunk, out) {
					count += chunk.length;
					out.enqueue(chunk);
					if (size && !hit) {
						const pct = Math.floor((100 * count) / size);
						if (pct !== last) postMessage({ progress: (last = pct) });
					}
				},
			}),
		),
	).arrayBuffer();
	const digest = Array.from(
		new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
		(n) => n.toString(16).padStart(2, "0"),
	).join("");
	if (digest !== hash) {
		await cache?.delete(url);
		throw Error("Invalid asset: " + path);
	}
	if (!hit)
		try {
			await cache.put(url, new Response(bytes));
		} catch {
			postMessage({ uncached: true });
		}
	return !path.endsWith(".gz")
		? bytes
		: new Response(
				new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
			).arrayBuffer();
}
let asr, model, session, language, words;
const memory = () => new Uint8Array(asr.memory.buffer);
function alloc(data) {
	const p = asr.tinyasr_alloc(data.byteLength);
	memory().set(new Uint8Array(data), p);
	return p;
}
function string(p) {
	if (!p) throw Error("Missing ASR result");
	const a = memory();
	return new TextDecoder().decode(a.subarray(p, a.indexOf(0, p)));
}
async function init(lang) {
	language = lang;
	const [wasm, vad, pack] = await Promise.all([
		asset("relaxed")
			.catch(() => null)
			.then((b) => (b && WebAssembly.validate(b) ? b : asset("wasm"))),
		asset("vad"),
		asset(lang),
	]);
	asr = (
		await WebAssembly.instantiate(wasm, {
			env: { now: () => performance.now() / 1000 },
		})
	).instance.exports;
	const v = alloc(vad),
		p = alloc(pack),
		err = asr.tinyasr_alloc(512);
	model = asr.tinyasr_load(p, pack.byteLength, v, vad.byteLength, err, 512);
	if (!model) throw Error(string(err));
	asr.tinyasr_dealloc(v, vad.byteLength);
	asr.tinyasr_dealloc(p, pack.byteLength);
	asr.tinyasr_dealloc(err, 512);
	postMessage({ ready: true });
}
function events(ptr, done) {
	let pending = [];
	const list = JSON.parse(string(ptr));
	if (!done && !list.length) return;
	for (const e of list) {
		if (e.type === "partial") pending = [...e.open, ...e.tail];
		if (e.type === "commit" || e.type === "replace") {
			if (e.type === "replace") words = [];
			words.push(...e.words);
			pending = [];
		}
	}
	const text = words
		.concat(done ? [] : pending)
		.map(
			(w, i) => (i && !w.join && !w.text.startsWith("\n") ? " " : "") + w.text,
		)
		.join("")
		.trim();
	postMessage({ text, done });
}
onmessage = async ({ data }) => {
	try {
		if (data.lang) {
			await init(data.lang);
			return;
		}
		if (data === "start") {
			const encoded = new TextEncoder().encode(language + "\0");
			const code = alloc(encoded),
				err = asr.tinyasr_alloc(512);
			session = asr.tinyasr_session_new(
				model,
				code,
				asr.tinyasr_clock(),
				1,
				0,
				err,
				512,
			);
			if (!session) throw Error(string(err));
			asr.tinyasr_dealloc(code, encoded.byteLength);
			asr.tinyasr_dealloc(err, 512);
			words = [];
		} else if (data === "stop") {
			const result = asr.tinyasr_session_finish(session);
			events(result, true);
			asr.tinyasr_session_free(session);
			session = 0;
			words = [];
		} else {
			const p = alloc(data.buffer);
			events(asr.tinyasr_session_push(session, p, data.length), false);
			asr.tinyasr_dealloc(p, data.byteLength);
		}
	} catch (e) {
		postMessage({ error: String(e) });
	}
};
`;
export const capture = `
class Capture extends AudioWorkletProcessor {
	constructor() {
		super();
		this.t = 0;
		this.samples = [];
		this.port.onmessage = () => {
			this.flush();
			this.port.postMessage(null);
			this.done = true;
		};
	}
	flush() {
		if (this.samples.length) {
			const pcm = new Float32Array(this.samples);
			this.samples = [];
			this.port.postMessage(pcm, [pcm.buffer]);
		}
	}
	process(inputs) {
		if (this.done) return false;
		const input = inputs[0]?.[0];
		if (input) {
			for (; this.t < input.length; this.t += sampleRate / 16000)
				this.samples.push(input[Math.floor(this.t)]);
			this.t -= input.length;
			// Batch 40 ms of 16 kHz audio per message.
			if (this.samples.length >= 640) this.flush();
		}
		return true;
	}
}
registerProcessor("voice-capture", Capture);
`;

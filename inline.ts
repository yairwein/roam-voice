// The composer uses UTF-16 offsets, counting each attachment as one character.
type Editor = {
	getValue(): readonly unknown[];
	insert(
		text: string,
		options: { space?: boolean; at?: { start: number; end: number } },
	): boolean;
};
export function inline(editor: Editor) {
	const read = () =>
		editor
			.getValue()
			.map((x) => (typeof x === "string" ? x : "\uFFFC"))
			.join("");
	let start = -1,
		previous = "",
		snapshot = read();
	return (text: string, final = false) => {
		if (!text) return true; // An empty partial is common between recognition passes.
		const current = read();
		// A send, undo or manual edit invalidates our range. Never write over it.
		if (current !== snapshot) return false;
		if (text === previous) return true;
		if (start < 0) {
			// The first insertion uses the editor's remembered caret and smart spacing.
			// Wait for a distinct phrase rather than guessing between repeated words.
			if (!final && current.includes(text)) return true;
			if (!editor.insert(text, { space: true })) return false;
			if (final) return true;
			snapshot = read();
			start = snapshot.indexOf(text);
			if (start < 0 || snapshot.lastIndexOf(text) !== start) return false;
		} else {
			const end = start + previous.length;
			if (!editor.insert(text, { at: { start, end } })) return false;
			snapshot = current.slice(0, start) + text + current.slice(end);
			if (read() !== snapshot) return false;
		}
		previous = text;
		return true;
	};
}

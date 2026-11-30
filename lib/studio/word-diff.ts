// Words added and removed between two texts (« Attendu modifié depuis ce run »,
// STUDIO-NOTES §23): a longest common subsequence over words, spaces kept with
// the word before them. Client-safe; expected answers are short (a cap keeps
// a pasted page from freezing the tab: past it, the texts are just shown whole).

export interface DiffPart {
  text: string;
  kind: "same" | "removed" | "added";
}

const MAX_WORDS = 1500;

function words(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

/** `before` → `after` as parts: removed words come from `before`, added ones from `after`. */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = words(before);
  const b = words(after);
  if (a.length > MAX_WORDS || b.length > MAX_WORDS) {
    return [{ text: before, kind: "removed" }, { text: after, kind: "added" }];
  }
  const key = (word: string) => word.trim();
  // lengths[i][j]: common words between a[i..] and b[j..].
  const lengths: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] = key(a[i]) === key(b[j]) ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  const push = (text: string, kind: DiffPart["kind"]) => {
    const last = parts[parts.length - 1];
    if (last?.kind === kind) last.text += text;
    else parts.push({ text, kind });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (key(a[i]) === key(b[j])) {
      push(b[j], "same");
      i++;
      j++;
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      push(a[i++], "removed");
    } else {
      push(b[j++], "added");
    }
  }
  while (i < a.length) push(a[i++], "removed");
  while (j < b.length) push(b[j++], "added");
  return parts;
}

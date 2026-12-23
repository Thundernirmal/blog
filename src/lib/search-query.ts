/**
 * Pagefind falls back to a shorter word when it does not know one: "docker" finds "do". So the search
 * page corrects a query against the words the articles use (src/pages/search-words.json.ts) first.
 * Kept free of Astro imports, so the tests can call it.
 */
export interface CorrectedQuery {
  /** What to search for. Empty when the articles use none of the words. */
  words: string[];
  /** Whether a misspelt word was replaced. */
  corrected: boolean;
  /** The words set aside, as they were typed. */
  missing: string[];
}

/** Words that hold a question together, and the start of a pasted address. They are searched for only when there is nothing else. */
const QUESTION_WORDS = new Set((
  'a about an and are as at be between by can could difference do does for from had has have how i in is it its '
  + 'me my of on or should than that the their there these this those to versus vs was we were what whats when '
  + 'where which who why will with would you your http https www'
).split(' '));

/** A pasted page is not a query. */
const MAX_WORDS = 32;

const splitWords = (text: string) => text.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+(?:['’]\p{L}+)*/gu) ?? [];

/** The same, but "wi-fi", "M.2" and "C++" stay whole. Taken apart, "wi" would find "with". */
const splitTerms = (text: string) => text.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+(?:['’\-._/&][\p{L}\p{N}\p{M}]+)*[+#]*/gu) ?? [];

/** Pagefind also writes a term as one word: "e-sim" and "eSIM" are both "esim". */
const normalise = (word: string) => word.toLowerCase().normalize('NFD').replace(/[\p{M}'’\-._/&]/gu, '');

/** A text's words, and its terms as one word each. */
const wordsOf = (text: string) => [...splitWords(text), ...splitTerms(text).filter((term) => /[-._/&+#]/.test(term))].map(normalise);

/** Every word in the text, the most used first, so that the likelier of two corrections is found first. */
export function wordList(text: string): string[] {
  const counts = new Map<string, number>();
  for (const word of wordsOf(text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts].sort((first, second) => second[1] - first[1] || (first[0] < second[0] ? -1 : 1)).map(([word]) => word);
}

/** A word without a simple ending: "installing", "installed" and "installation" all come out as "instal", "story" and "stories" as "stori". */
const stem = (word: string) => (word.endsWith('ss') ? word : word.replace(/^(.{2,}?(.))\2?(?:ations?|ing|ed|es|e|s)$/, '$1'))
  .replace(/(.{3})(.)\2$/, '$1$2')
  .replace(/([^aeiou])y$/, '$1i');

/** The words a short one may be a form of: "games" and "gaming" of "game", "setting" of "set". */
const plainForms = (word: string) => {
  const forms = [word, word.replace(/s$/, ''), word.replace(/(s|x|z|ch|sh)es$/, '$1')];
  const root = word.match(/^(.{2,})(?:ing|ed)$/)?.[1];
  if (root) {
    forms.push(`${root}e`);
    if (/(.)\1$/.test(root)) forms.push(root.slice(0, -1));
    // "calling", "buying" and "ending" keep the whole word.
    if (root.length > 3 || /[aeiouwxy]$|[aeiou][^aeiou]{2}$/.test(root)) forms.push(root);
  }
  return forms.filter((form) => form.length > 2);
};

/** Longer words are the same when their stems are. Short ones are often not: "note" is not "not". */
const isSameWord = (first: string, second: string) => (stem(first) === stem(second) && stem(first).length > 3)
  || plainForms(first).some((form) => plainForms(second).includes(form));

const sortLetters = (word: string) => [...word].sort().join('');

/** Single-letter edits between two words. Two letters the wrong way round count as one. */
function edits(from: string, to: string): number {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let row = 1; row <= from.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= to.length; column += 1) {
      let cost = Math.min(
        previous[column]! + 1,
        current[column - 1]! + 1,
        previous[column - 1]! + (from[row - 1] === to[column - 1] ? 0 : 1),
      );
      if (from[row - 1] === to[column - 2] && from[row - 2] === to[column - 1]) {
        cost = Math.min(cost, beforePrevious[column - 2]! + 1);
      }
      current.push(cost);
    }
    [beforePrevious, previous] = [previous, current];
  }
  return previous[to.length]!;
}

/** The known word closest to a misspelt one, if any is close enough to be what was meant. */
function closest(word: string, known: string[]): string | undefined {
  if (word.length < 3 || /^\p{N}+$/u.test(word)) return;
  let best: string | undefined;
  let fewest = word.length < 8 ? 1 : 2;
  for (const candidate of known) {
    if (candidate[0] !== word[0] || Math.abs(candidate.length - word.length) > fewest || QUESTION_WORDS.has(candidate)) continue;
    // Short words are one letter away from many others: "react" is not "reach", nor "npm" "nvm". So their
    // letters may be swapped, or one left out or repeated, but not mistyped.
    if (word.length < 6 && candidate.length === word.length && sortLetters(candidate) !== sortLetters(word)) continue;
    if (Math.min(word.length, candidate.length) === 3 && word.length !== candidate.length) continue;
    const count = edits(word, candidate);
    // A letter is left out more often than one is mistyped: "linx" is "linux", not "link".
    if (count < fewest || (count === fewest && candidate.length > (best?.length ?? 0))) {
      best = candidate;
      fewest = count;
    }
  }
  return best;
}

export function correctQuery(typed: string, known: string[]): CorrectedQuery {
  const all = new Map(splitTerms(typed).map((word) => [normalise(word), word]));
  const asked = [...all].filter(([word]) => !QUESTION_WORDS.has(word));
  const lastTerm = splitTerms(typed).at(-1);
  const words = new Set<string>();
  const missing: string[] = [];
  let corrected = false;

  for (const [word, original] of (asked.length ? asked : [...all]).slice(0, MAX_WORDS)) {
    // The start of a known word counts, as someone may still be typing it. The reverse never does.
    if (known.some((candidate) => candidate.startsWith(word))) {
      words.add(word);
      continue;
    }
    const sameWord = known.find((candidate) => isSameWord(candidate, word));
    // "hard-drive" is written "hard drive" here. Each part has to be a word of its own, or the start of one
    // where someone is still typing.
    const parts = /[+#]$/.test(word) ? [] : splitWords(original).map(normalise);
    if (!sameWord && parts.length > 1 && parts.every((part, index) => {
      if (index === parts.length - 1 && original === lastTerm) return known.some((candidate) => candidate.startsWith(part));
      return (part.length > 1 || /\p{N}/u.test(part)) && known.some((candidate) => isSameWord(candidate, part));
    })) {
      for (const part of parts) words.add(part);
      continue;
    }
    const found = sameWord ?? closest(word, known);
    if (!found) {
      missing.push(original);
      continue;
    }
    words.add(found);
    // A short word means something else more often: "news" is not quite "new", so say what was searched for.
    if (!sameWord || found.length < 4) corrected = true;
  }
  return { words: [...words], corrected, missing };
}

/** Whether the title already holds every word, so the match is the article itself and not a part of it. */
export function inTitle(words: string[], title: string): boolean {
  const titleWords = wordsOf(title);
  return words.every((word) => titleWords.some((other) => other.startsWith(word) || isSameWord(other, word)));
}

/** The section to open: the one whose excerpt marks the most of the words, and then the most matches. */
export function matchingSection<Section extends { excerpt: string; locations?: number[] }>(sections: Section[] = []): Section | undefined {
  // A word inside a web address says little about the section it stands in.
  const withoutAddresses = (excerpt: string) => excerpt.split(/\s+/)
    .filter((term) => !/:\/\/|\.\p{L}{2,}\//u.test(term.replace(/<\/?mark>/g, ''))).join(' ');
  const marked = ({ excerpt }: Section) => new Set(
    [...withoutAddresses(excerpt).matchAll(/<mark>(.*?)<\/mark>/g)].flatMap(([, text]) => splitWords(text!).map((word) => stem(normalise(word)))),
  ).size;
  return sections
    .map((section) => ({ section, words: marked(section), matches: section.locations?.length ?? 0 }))
    .filter(({ words }) => words)
    .sort((first, second) => second.words - first.words || second.matches - first.matches)[0]?.section;
}

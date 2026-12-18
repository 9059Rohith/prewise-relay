// Keep the headline anchored to an actual span. Small summarizers can add unrelated facts.
export function sourceTitle(candidate, note) {
  const clean = (s) =>
    s
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.!?]+$/u, "")
      .trim();
  const source = clean(note) || note.trim(),
    generated = clean(candidate);
  const index = source
    .toLocaleLowerCase()
    .indexOf(generated.toLocaleLowerCase());
  // A matching substring can still reverse the meaning of a qualified sentence.
  const sentence = source
    .split(/[.!?](?:\s+|$)/u)
    .find((part) => part.toLowerCase().includes(generated.toLowerCase()))
    ?.trim();
  const qualified =
    sentence &&
    /\b(?:not|never|unless|except|only|if|until|without|cannot|no)\b|n['’]t\b/iu.test(
      sentence,
    );
  const grounded =
    generated.length >= 8 &&
    generated.length <= 100 &&
    index >= 0 &&
    !!sentence &&
    (!qualified || generated.toLowerCase() === sentence.toLowerCase());
  const excerpt = grounded
    ? source.slice(index, index + generated.length)
    : (qualified && sentence) || source.split(/[.!?](?:\s|$)/u)[0] || source;
  const phrase = excerpt.replace(/^please\s+/iu, "").trim() || source;
  const limited =
    phrase.length > 100
      ? phrase.slice(0, 100).replace(/\s+\S*$/u, "") || phrase.slice(0, 100)
      : phrase;
  return {
    title: limited.charAt(0).toUpperCase() + limited.slice(1),
    usedExcerpt: !grounded,
  };
}

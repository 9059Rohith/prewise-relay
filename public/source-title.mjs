// Keep the headline anchored to an actual span. Small summarizers can add unrelated facts.
export function sourceTitle(candidate, note) {
  const clean = (s) =>
    s
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.!?]+$/u, "")
      .trim();
  const source = clean(note),
    generated = clean(candidate);
  const index = source
    .toLocaleLowerCase()
    .indexOf(generated.toLocaleLowerCase());
  const grounded =
    generated.length >= 8 && generated.length <= 100 && index >= 0;
  const excerpt = grounded
    ? source.slice(index, index + generated.length)
    : source.split(/[.!?](?:\s|$)/u)[0];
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

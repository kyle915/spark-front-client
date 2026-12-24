/** "pending" and "PENDING" both read "Pending"; underscores become spaces. */
export function sentenceCase(word: string | null | undefined): string {
  const text = (word ?? "").trim().replace(/_/g, " ").toLowerCase();
  return text ? text[0].toUpperCase() + text.slice(1) : "";
}

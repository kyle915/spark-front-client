export type StudioDraftField = {
  key: string;
  id?: string | null;
  name: string;
  fieldTypeId: string;
  sectionId: string;
  required: boolean;
  options: string;
};

export type StudioSectionOption = {
  id: string;
  name: string;
  order: number;
};

export type PreviewControlKind =
  | "photo"
  | "number"
  | "select"
  | "multiselect"
  | "textarea"
  | "text";

export const parseStudioOptions = (raw: string): string[] =>
  raw
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);

export function classifyPreviewControl(
  typeName: string | null | undefined,
  fieldName: string,
): PreviewControlKind {
  const t = (typeName ?? "").trim().toLowerCase();
  if (/photo|image|pic|media|file|upload|video|receipt/.test(t)) {
    return "photo";
  }
  if (/multi[\s_-]?select|checkbox/.test(t)) {
    return "multiselect";
  }
  if (/select|dropdown|choice|radio|bool|yes[\s/_-]?no/.test(t)) {
    return "select";
  }
  if (
    /num|int|dec|curr|money|price|spend|count|percent|rating|qty|quantity/.test(
      t,
    )
  ) {
    return "number";
  }
  if (
    /textarea|long[\s_-]?text|multiline|paragraph|note|comment/.test(t) ||
    ((!t || /text|string/.test(t)) &&
      /\b(notes?|feedback|comments?|summary|highlights?|takeaways?|observations?)\b/i.test(
        fieldName,
      ))
  ) {
    return "textarea";
  }
  return "text";
}

/**
 * The simple content tables, described as data: one generic list + form + action set in
 * /admin/[collection] edits them all. Plain module: imported by server pages, Server Actions
 * and the client form alike.
 */

export type FieldType =
  | "text"
  | "textarea"
  | "url"
  | "date"
  | "select"
  /** text[]: one entry per line. */
  | "lines"
  /** text[]: comma separated. */
  | "tags"
  | "int"
  | "media"
  | "project"
  | "slug";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Empty input stores null (instead of ""). */
  nullable?: boolean;
  options?: readonly { value: string; label: string }[];
  min?: number;
  max?: number;
  maxLength?: number;
  hint?: string;
  /** slug: the fields it is derived from for new rows. */
  from?: readonly string[];
  wide?: boolean;
};

export type Collection = {
  key: string;
  table: "experiences" | "achievements" | "skills" | "clients" | "testimonials";
  label: string;
  singular: string;
  intro: string;
  /** Columns for the list row: title and an optional second line. */
  title: string;
  subtitle?: readonly string[];
  /** Media column shown as the row thumbnail. */
  thumb?: string;
  fields: readonly Field[];
};

const ACHIEVEMENT_KINDS = [
  { value: "award", label: "Award" },
  { value: "competition", label: "Competition" },
  { value: "certification", label: "Certification" },
  { value: "organization", label: "Organization (team)" },
  { value: "education", label: "Education (school)" },
] as const;

const SKILL_CATEGORIES = [
  { value: "language", label: "Languages" },
  { value: "frontend", label: "Frontend" },
  { value: "backend", label: "Backend" },
  { value: "mobile", label: "Mobile" },
  { value: "data", label: "Data" },
  { value: "web3", label: "Web3" },
  { value: "tools", label: "Tools" },
] as const;

export const COLLECTIONS: readonly Collection[] = [
  {
    key: "experience",
    table: "experiences",
    label: "Experience",
    singular: "role",
    intro: "Roles in the Experience section, in this order. An empty end date reads as Present.",
    title: "role",
    subtitle: ["org", "start_date"],
    fields: [
      { name: "role", label: "Role", type: "text", required: true, maxLength: 160 },
      { name: "org", label: "Organisation", type: "text", required: true, maxLength: 160 },
      { name: "slug", label: "Slug", type: "slug", from: ["org", "role"] },
      { name: "start_date", label: "Start date", type: "date", required: true },
      { name: "end_date", label: "End date (empty = present)", type: "date", nullable: true },
      { name: "summary", label: "Summary", type: "textarea", maxLength: 1200, wide: true },
      { name: "highlights", label: "Highlights (one per line)", type: "lines", wide: true },
      { name: "stack", label: "Stack (comma separated)", type: "tags", wide: true },
    ],
  },
  {
    key: "achievements",
    table: "achievements",
    label: "Awards & teams",
    singular: "entry",
    intro: "Awards and competitions show as trophies; organizations and education fill Teams & schools.",
    title: "title",
    subtitle: ["kind", "org", "period"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, maxLength: 200 },
      { name: "kind", label: "Kind", type: "select", required: true, options: ACHIEVEMENT_KINDS },
      { name: "slug", label: "Slug", type: "slug", from: ["title"] },
      { name: "org", label: "Organiser / organisation", type: "text", maxLength: 200 },
      { name: "period", label: "Period", type: "text", maxLength: 40, hint: "e.g. 2026 or 2024–2028" },
      { name: "url", label: "Link", type: "url", nullable: true },
      { name: "summary", label: "Summary", type: "textarea", maxLength: 1200, wide: true },
    ],
  },
  {
    key: "skills",
    table: "skills",
    label: "Skills",
    singular: "skill",
    intro: "The Stack section, grouped by category. Logos are coloured marks on transparent.",
    title: "name",
    subtitle: ["category"],
    thumb: "logo_media_id",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, maxLength: 64 },
      { name: "category", label: "Category", type: "select", required: true, options: SKILL_CATEGORIES },
      { name: "marquee_row", label: "Row (1–3)", type: "int", min: 1, max: 3 },
      { name: "logo_media_id", label: "Logo", type: "media", nullable: true },
    ],
  },
  {
    key: "clients",
    table: "clients",
    label: "Clients",
    singular: "client",
    intro: "Logos in the Clients section.",
    title: "name",
    subtitle: ["kind"],
    thumb: "logo_media_id",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, maxLength: 160 },
      { name: "kind", label: "Kind", type: "text", maxLength: 40, hint: "e.g. Competition, Organisation" },
      { name: "url", label: "Link", type: "url", nullable: true },
      { name: "project_id", label: "Project", type: "project", nullable: true },
      { name: "logo_media_id", label: "Logo", type: "media", nullable: true },
    ],
  },
  {
    key: "testimonials",
    table: "testimonials",
    label: "Testimonials",
    singular: "testimonial",
    intro: "Quotes beside the client logos.",
    title: "author_name",
    subtitle: ["author_role", "author_org"],
    thumb: "avatar_media_id",
    fields: [
      { name: "quote", label: "Quote", type: "textarea", required: true, maxLength: 1200, wide: true },
      { name: "author_name", label: "Name", type: "text", required: true, maxLength: 160 },
      { name: "author_role", label: "Role", type: "text", maxLength: 160 },
      { name: "author_org", label: "Organisation", type: "text", maxLength: 160 },
      { name: "project_id", label: "Project", type: "project", nullable: true },
      { name: "avatar_media_id", label: "Portrait", type: "media", nullable: true },
    ],
  },
];

export function getCollection(key: string): Collection | null {
  return COLLECTIONS.find((c) => c.key === key) ?? null;
}

/** A DB value as the string a form input holds. */
export function toInput(field: Field, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (field.type === "lines") return (value as string[]).join("\n");
  if (field.type === "tags") return (value as string[]).join(", ");
  return String(value);
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);

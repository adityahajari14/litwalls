import { serializeJsonLd } from "@/lib/seo";

/** One structured-data block. Escapes `<` so page data can't close the tag. */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}

import "server-only";

/**
 * Step 1 of the pipeline (docs/modules/02 §3): PDF → text with unpdf (server-side text extraction,
 * not OCR). Items are regrouped into visual rows by their y position, and columns are joined with a
 * tab, so table-shaped reports reach the parser one row per line.
 */
export async function extractPdfText(data: Uint8Array): Promise<string> {
  const { extractTextItems } = await import("unpdf");
  const { items } = await extractTextItems(data);
  const lines: string[] = [];
  for (const page of items) {
    const sorted = page.filter((it) => it.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
    let row: typeof sorted = [];
    const flush = () => {
      if (!row.length) return;
      row.sort((a, b) => a.x - b.x);
      let text = "";
      let end = -Infinity;
      for (const it of row) {
        const gap = it.x - end;
        text += text
          ? gap > Math.max(it.fontSize, 4) * 1.5
            ? "\t"
            : gap > it.fontSize * 0.15
              ? " "
              : ""
          : "";
        text += it.str.trim();
        end = it.x + it.width;
      }
      lines.push(text);
      row = [];
    };
    for (const it of sorted) {
      const anchor = row[0];
      if (anchor && Math.abs(anchor.y - it.y) > Math.max(2, Math.min(anchor.fontSize, it.fontSize) * 0.5))
        flush();
      row.push(it);
    }
    flush();
  }
  return lines.join("\n");
}

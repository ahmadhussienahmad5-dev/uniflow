import type { Course, Note } from "@/types/uniflow";

export interface PrintableNoteEntry {
  note: Note;
  images: { name: string; src: string }[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderBasicMarkdownToHtml(md: string): string {
  const codeBlocks: string[] = [];
  let text = md.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_match, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(
      `<pre dir="ltr" class="code-block"><code data-lang="${escapeHtml(lang || "")}">${escapeHtml(code)}</code></pre>`
    );
    return `@@CODE_BLOCK_${idx}@@`;
  });

  text = escapeHtml(text)
    .replace(/^###\s+(.+)$/gm, "<h3>$1</h3>")
    .replace(/^##\s+(.+)$/gm, "<h2>$1</h2>")
    .replace(/^#\s+(.+)$/gm, "<h1>$1</h1>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, '<code class="inline-code" dir="ltr">$1</code>')
    .replace(/^\s*[-*]\s+(.+)$/gm, "<li>$1</li>");

  text = text.replace(/(<li>[\s\S]*?<\/li>\n?)+/g, (block) => `<ul>${block}</ul>`);

  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      if (
        p.startsWith("<h") ||
        p.startsWith("<ul") ||
        p.startsWith("@@CODE_BLOCK_")
      ) {
        return p;
      }
      return `<p>${p.replace(/\n/g, "<br />")}</p>`;
    })
    .join("\n");

  return paragraphs.replace(/@@CODE_BLOCK_(\d+)@@/g, (_m, idxStr) => {
    return codeBlocks[Number(idxStr)] ?? "";
  });
}

export function buildPrintableCourseNotesHtml(params: {
  course: Course;
  entries: PrintableNoteEntry[];
  exportDateStr: string;
}): string {
  const { course, entries, exportDateStr } = params;

  const notesHtml = entries
    .map(({ note, images }, idx) => {
      const imagesHtml =
        images.length > 0
          ? `<div class="images-grid">${images
              .map(
                (img) =>
                  `<figure class="img-card"><img src="${img.src}" alt="${escapeHtml(img.name)}" /><figcaption>${escapeHtml(img.name)}</figcaption></figure>`
              )
              .join("")}</div>`
          : "";

      return `
        <article class="note-card">
          <div class="note-meta">
            <span class="note-index">ملاحظة ${idx + 1}</span>
            <span class="note-date">${escapeHtml(
              new Date(note.updated_at || note.created_at).toLocaleDateString("ar-SA", {
                dateStyle: "medium",
              })
            )}</span>
          </div>
          <h2 class="note-title">${escapeHtml(note.title)}</h2>
          <div class="note-body">${renderBasicMarkdownToHtml(note.content)}</div>
          ${imagesHtml}
        </article>
      `;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ملاحظات ${escapeHtml(course.name)} - UniFlow</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: "IBM Plex Sans Arabic", "Cairo", Tahoma, Arial, sans-serif;
      background: #F5F7FA;
      color: #0F172A;
      line-height: 1.8;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 16px;
      padding: 28px;
    }
    .header {
      border-bottom: 2px solid #1E40AF;
      padding-bottom: 16px;
      margin-bottom: 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }
    .brand { font-size: 12px; font-weight: 700; color: #1E40AF; }
    .course-title { margin: 4px 0; font-size: 22px; font-weight: 800; }
    .course-sub { font-size: 13px; color: #475569; margin: 0; }
    .export-meta { text-align: left; font-size: 12px; color: #475569; }
    .note-card {
      border: 1px solid #E2E8F0;
      border-radius: 12px;
      padding: 18px;
      margin-bottom: 18px;
      break-inside: avoid;
    }
    .note-meta {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #475569;
      margin-bottom: 6px;
    }
    .note-index {
      font-weight: 700;
      color: #1E40AF;
    }
    .note-title {
      margin: 0 0 10px 0;
      font-size: 17px;
      font-weight: 700;
      color: #0F172A;
    }
    .note-body { font-size: 14px; color: #1E293B; }
    .note-body h1, .note-body h2, .note-body h3 { margin: 12px 0 6px; color: #0F172A; }
    .note-body ul { padding-inline-start: 20px; }
    .code-block {
      background: #0B1120;
      color: #F8FAFC;
      padding: 12px;
      border-radius: 8px;
      overflow-x: auto;
      text-align: left;
      font-size: 12px;
    }
    .inline-code {
      background: #EFF6FF;
      color: #1E40AF;
      padding: 2px 5px;
      border-radius: 4px;
      font-size: 12px;
    }
    .images-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
      margin-top: 14px;
    }
    .img-card {
      margin: 0;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 8px;
      background: #f8fafc;
    }
    .img-card img {
      width: 100%;
      max-height: 280px;
      object-fit: contain;
      display: block;
      border-radius: 6px;
    }
    .img-card figcaption {
      font-size: 11px;
      color: #64748b;
      margin-top: 6px;
      text-align: center;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { border: none; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="header">
      <div>
        <div class="brand">UniFlow • ملخص ملاحظات المادة</div>
        <h1 class="course-title">${escapeHtml(course.name)} (${escapeHtml(course.code)})</h1>
        ${
          course.instructor
            ? `<p class="course-sub">المحاضر: ${escapeHtml(course.instructor)}</p>`
            : ""
        }
      </div>
      <div class="export-meta">
        <div>تاريخ التصدير: ${escapeHtml(exportDateStr)}</div>
        <div>عدد الملاحظات: ${entries.length}</div>
      </div>
    </header>
    ${notesHtml}
  </main>
</body>
</html>`;
}

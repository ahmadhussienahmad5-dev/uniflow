export interface ParsedGoogleDriveLink {
  kind: "folder" | "file" | "docs" | "slides" | "sheets" | null;
  id: string | null;
  embedUrl: string | null;
  openUrl: string;
  downloadUrl: string | null;
}

/**
 * استخراج معرّف ملف أو مجلد Google Drive وتجهيز رابط المعاينة المدمجة
 */
export function parseGoogleDriveUrl(rawUrl: string): ParsedGoogleDriveLink {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      kind: null,
      id: null,
      embedUrl: null,
      openUrl: "",
      downloadUrl: null,
    };
  }

  // مجلد Google Drive: /drive/folders/ID أو /folderview?id=ID
  const folderPathMatch = trimmed.match(/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders|folderview)\/?([a-zA-Z0-9_-]{10,})?/i);
  if (folderPathMatch) {
    let folderId: string | null = folderPathMatch[1] ?? null;
    if (!folderId) {
      const idQuery = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
      folderId = idQuery?.[1] ?? null;
    }
    if (folderId) {
      return {
        kind: "folder",
        id: folderId,
        embedUrl: `https://drive.google.com/embeddedfolderview?id=${folderId}#list`,
        openUrl: `https://drive.google.com/drive/folders/${folderId}`,
        downloadUrl: null,
      };
    }
  }

  // Google Docs
  const docsMatch = trimmed.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (docsMatch?.[1]) {
    const id = docsMatch[1];
    return {
      kind: "docs",
      id,
      embedUrl: `https://docs.google.com/document/d/${id}/preview`,
      openUrl: trimmed,
      downloadUrl: `https://docs.google.com/document/d/${id}/export?format=pdf`,
    };
  }

  // Google Slides
  const slidesMatch = trimmed.match(/docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (slidesMatch?.[1]) {
    const id = slidesMatch[1];
    return {
      kind: "slides",
      id,
      embedUrl: `https://docs.google.com/presentation/d/${id}/embed`,
      openUrl: trimmed,
      downloadUrl: `https://docs.google.com/presentation/d/${id}/export/pdf`,
    };
  }

  // Google Sheets
  const sheetsMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (sheetsMatch?.[1]) {
    const id = sheetsMatch[1];
    return {
      kind: "sheets",
      id,
      embedUrl: `https://docs.google.com/spreadsheets/d/${id}/preview`,
      openUrl: trimmed,
      downloadUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=pdf`,
    };
  }

  // ملف Google Drive عادي: /file/d/ID أو ?id=ID
  const filePathMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i);
  const queryIdMatch = trimmed.match(/drive\.google\.com\/.*[?&]id=([a-zA-Z0-9_-]{10,})/i);
  const fileId = filePathMatch?.[1] ?? queryIdMatch?.[1] ?? null;

  if (fileId) {
    return {
      kind: "file",
      id: fileId,
      embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
      openUrl: `https://drive.google.com/file/d/${fileId}/view`,
      downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}`,
    };
  }

  return {
    kind: null,
    id: null,
    embedUrl: null,
    openUrl: trimmed,
    downloadUrl: trimmed,
  };
}

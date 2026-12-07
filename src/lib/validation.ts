export interface QuadrupleNameValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const QUADRUPLE_NAME_ERROR = "يرجى كتابة الاسم الرباعي كاملاً (4 أسماء على الأقل)";
const LETTER_WORD_REGEX = /^[\u0621-\u064A\u0671-\u06D3\u06EE-\u06EF\u06FA-\u06FCa-zA-Z]+$/;

/**
 * التحقق من أن الاسم رباعي كامل:
 * - إزالة المسافات الزائدة وتقسيمه إلى كلمات
 * - وجود 4 كلمات على الأقل (يدعم الأسماء المركّبة مثل: عبد الله، عبد الملك)
 * - لا يقل طول كل كلمة عن حرفين
 * - يحتوي على حروف عربية أو إنجليزية فقط بدون أرقام أو رموز
 */
export function validateQuadrupleName(name: string): QuadrupleNameValidationResult {
  const normalized = name.trim().replace(/\s+/g, " ");
  if (!normalized) {
    return {
      valid: false,
      normalized: "",
      error: QUADRUPLE_NAME_ERROR,
    };
  }

  const words = normalized.split(" ").filter(Boolean);
  if (words.length < 4) {
    return {
      valid: false,
      normalized,
      error: QUADRUPLE_NAME_ERROR,
    };
  }

  for (const word of words) {
    if (word.length < 2 || !LETTER_WORD_REGEX.test(word)) {
      return {
        valid: false,
        normalized,
        error: QUADRUPLE_NAME_ERROR,
      };
    }
  }

  return {
    valid: true,
    normalized,
  };
}

/**
 * Pure ISO-6166 ISIN checksum validator.
 * Format: 2-letter ISO country code + 9 alphanumeric NSIN characters + 1 numeric check digit.
 */
const ISIN_REGEX = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

export function normalizeIsin(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidIsin(raw: string): boolean {
  const isin = normalizeIsin(raw);
  if (!ISIN_REGEX.test(isin)) {
    return false;
  }

  let digits = '';
  for (let i = 0; i < isin.length; i += 1) {
    const code = isin.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      // 'A' (65) -> 10, ..., 'Z' (90) -> 35
      digits += String(code - 55);
    } else {
      digits += isin[i]!;
    }
  }

  // Starting from rightmost digit (position 1 = check digit), double every even position from the right.
  let sum = 0;
  let positionFromRight = 1;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let val = digits.charCodeAt(i) - 48;
    if (positionFromRight % 2 === 0) {
      val *= 2;
      if (val >= 10) {
        val = Math.floor(val / 10) + (val % 10);
      }
    }
    sum += val;
    positionFromRight += 1;
  }

  return sum % 10 === 0;
}

/**
 * Compute the ISO-6166 check digit for an 11-character ISIN prefix.
 */
export function computeIsinCheckDigit(prefix11: string): string {
  const clean = prefix11.trim().toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{9}$/.test(clean)) {
    throw new Error(`Invalid ISIN 11-char prefix: ${prefix11}`);
  }
  for (let d = 0; d <= 9; d += 1) {
    if (isValidIsin(`${clean}${d}`)) {
      return String(d);
    }
  }
  throw new Error(`Failed to compute check digit for ${prefix11}`);
}

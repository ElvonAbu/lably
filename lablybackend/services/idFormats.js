/**
 * services/idFormats.js: how the sample ID and registration number look (no database in here,
 * so it is tested offline: node --test tests/ids.test.mjs).
 *
 *   sample ID           LABLY001NG    prefix + running number (at least 3 digits) + suffix
 *                       env SAMPLE_ID_PREFIX (default LABLY), SAMPLE_ID_SUFFIX (default NG), SAMPLE_ID_DIGITS (default 3)
 *   registration number 202601        year + running number for that year (at least 2 digits)
 *                       the counter starts again every January: 202601, 202602, ... 2026100
 * Both formats match the placeholders the Found card used to show. Change them here if you want a different look.
 */
export function formatSampleId(n, env = process.env) {
  const prefix = env.SAMPLE_ID_PREFIX ?? "LABLY";
  const suffix = env.SAMPLE_ID_SUFFIX ?? "NG";
  const digits = Math.max(1, Number(env.SAMPLE_ID_DIGITS) || 3);
  return `${prefix}${String(n).padStart(digits, "0")}${suffix}`;
}

export function formatRegNo(year, n) {
  return `${year}${String(n).padStart(2, "0")}`;
}

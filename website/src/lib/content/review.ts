/** Month precision matches the published editorial review notes. */
export function reviewStatus(month: unknown, now = new Date()) {
  if (month === undefined) return "undated";
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      month > now.toISOString().slice(0, 7)) {
    throw new Error("Expected a review month in YYYY-MM format, no later than today");
  }
  const [year, number] = month.split("-").map(Number);
  const age = (now.getUTCFullYear() - year) * 12 + now.getUTCMonth() + 1 - number;
  return age >= 12 ? "due" : "current";
}

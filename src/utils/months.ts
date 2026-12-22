/** The last months as "2026-12" in UTC, oldest first, with this one. */
export function lastMonths(length: number) {
  const now = new Date();
  return Array.from({ length }, (_, index) =>
    new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (length - 1 - index)),
    )
      .toISOString()
      .slice(0, 7),
  );
}

/** The aggregation expression that turns a date into "2026-12", in UTC. */
export const monthOf = (field: string) => ({
  $dateToString: { date: field, format: "%Y-%m" },
});

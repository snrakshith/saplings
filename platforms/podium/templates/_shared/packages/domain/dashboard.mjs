/** Summarize loaded records only. Missing or unsafe numeric data is not treated as zero. */
export function dashboardMetrics(profile, records) {
  return profile.metrics.map((rule) => {
    const values = records.map((row) => (row.result ?? row)[rule.field]);
    if (rule.kind === 'count')
      return { label: rule.label, value: values.filter((value) => value === rule.equals).length };
    let total = 0;
    for (const value of values) {
      if (!Number.isSafeInteger(value) || !Number.isSafeInteger(total + value))
        return { label: rule.label, value: null };
      total += value;
    }
    return { label: rule.label, value: total };
  });
}

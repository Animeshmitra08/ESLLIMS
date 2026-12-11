/** yyyy-MM-dd in local time, as the LIMS API expects. */
export const toDateParam = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

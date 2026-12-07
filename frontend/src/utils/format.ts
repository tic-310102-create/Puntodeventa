export const formatCurrency = (amount: number | string | null | undefined): string => {
  const numeric = Number(amount ?? 0);
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(numeric) ? numeric : 0);
};

export const formatQuantity = (qty: number | string | null | undefined, allowsDecimals = false): string => {
  const numeric = Number(qty ?? 0);
  if (!Number.isFinite(numeric)) return '0';
  if (!allowsDecimals && Number.isInteger(numeric)) {
    return numeric.toString();
  }
  return numeric.toLocaleString('es-MX', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
};

export const formatDateTime = (isoString: string | null | undefined): string => {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
};

export const roundMoney = (val: number): number => {
  return Math.round((val + Number.EPSILON) * 100) / 100;
};

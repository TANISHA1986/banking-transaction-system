const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactInrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 2,
});

const integerFormatter = new Intl.NumberFormat('en-IN');

export function formatINR(value) {
  if (value === null || value === undefined || value === '') {
    return '₹0.00';
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(numeric)) {
    return '₹0.00';
  }
  return inrFormatter.format(numeric);
}

export function formatCompactINR(value) {
  if (value === null || value === undefined || value === '') {
    return '₹0';
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(numeric)) {
    return '₹0';
  }
  return compactInrFormatter.format(numeric);
}

export function formatCount(value) {
  if (value === null || value === undefined) {
    return '0';
  }
  const numeric = Number(value);
  return Number.isNaN(numeric) ? '0' : integerFormatter.format(numeric);
}

export function formatDateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return String(value);
  }
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatShortDate(value) {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? `${value}T00:00:00`
    : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return String(value);
  }
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatDurationMs(value) {
  if (value === null || value === undefined) return '—';
  return `${value} ms`;
}

export function getStatusLabel(status) {
  if (!status) return 'UNKNOWN';
  return String(status).replace(/_/g, ' ');
}

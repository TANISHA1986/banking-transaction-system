const STRICT_EMAIL_REGEX =
  /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

export function normalizeEmailAddress(raw) {
  return String(raw || '').trim().toLowerCase();
}

export function validateEmailAddress(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return 'Email is required';
  }
  if (trimmed.length > 150) {
    return 'Email cannot exceed 150 characters';
  }
  if (trimmed.includes('..') || /\s/.test(trimmed) || !STRICT_EMAIL_REGEX.test(trimmed)) {
    return 'Enter a valid email address (e.g., name@example.com)';
  }
  return true;
}

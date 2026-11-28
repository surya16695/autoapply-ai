/**
 * Browser-side scripts shared by every driver (Selenium adapters in production, Playwright
 * in end-to-end tests) so the exact same discovery logic is exercised in both.
 */

/** Selectors that indicate a CAPTCHA / bot challenge. We stop and hand off; never solve. */
export const CAPTCHA_SELECTORS = [
  "iframe[src*='recaptcha']",
  "iframe[src*='hcaptcha']",
  "iframe[src*='challenges.cloudflare.com']",
  ".g-recaptcha",
  ".h-captcha",
  ".cf-turnstile",
];

export interface RawField {
  label: string;
  name: string;
  type: string;
  required: boolean;
  options: string[];
  idx: number;
}

/**
 * Function body executed in the page with the form element as `arguments[0]`.
 * Returns RawField[]; `idx` indexes into `form.querySelectorAll(FIELD_SELECTOR)`.
 */
export const FIELD_SELECTOR = "input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select";

export const DISCOVER_FIELDS_JS = `
  const form = arguments[0];
  const all = [...form.querySelectorAll(${JSON.stringify(FIELD_SELECTOR)})];
  const groups = new Set();
  const out = [];
  all.forEach((e, idx) => {
    if (e.type === 'radio') { if (groups.has(e.name)) return; groups.add(e.name); }
    const lab = (e.id && form.querySelector('label[for="' + CSS.escape(e.id) + '"]'))
      || (e.type !== 'radio' && e.closest('label'))
      || e.closest('fieldset')?.querySelector('legend')
      || e.closest('.field, .application-question, [class*=field]')?.querySelector('label');
    const label = (e.getAttribute('aria-label') || lab?.innerText || e.placeholder || e.name || '').trim();
    const opts = e.tagName === 'SELECT' ? [...e.options].map(o => o.text.trim()).filter(Boolean)
      : e.type === 'radio' ? [...form.querySelectorAll('input[type=radio][name="' + CSS.escape(e.name) + '"]')].map(r => (r.closest('label')?.innerText || r.value).trim())
      : [];
    const required = e.required || e.getAttribute('aria-required') === 'true' || /\\*\\s*$/.test(label)
      || (e.type === 'radio' && [...form.querySelectorAll('input[type=radio][name="' + CSS.escape(e.name) + '"]')].some(r => r.required));
    const type = e.tagName === 'SELECT' ? 'select' : e.tagName === 'TEXTAREA' ? 'textarea' : (e.type || 'text');
    out.push({ label, name: e.name || e.id || '', type, required, options: opts, idx });
  });
  return out;
`;

/** Returns "captcha" | "login required" | null for the current page. */
export const DETECT_BLOCKER_JS = `
  const sels = ${JSON.stringify(CAPTCHA_SELECTORS)};
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  for (const s of sels) for (const el of document.querySelectorAll(s)) if (visible(el)) return 'captcha';
  for (const el of document.querySelectorAll("input[type='password']")) if (visible(el)) return 'login required';
  return null;
`;

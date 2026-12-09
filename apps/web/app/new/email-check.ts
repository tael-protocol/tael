/**
 * Checks an email address as someone types it: is it shaped like an address, and
 * does its domain look like a misspelling of a common provider (gmial.com, gmail.con)?
 */

// Providers people commonly mistype.
const PROVIDERS = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "live.com",
  "aol.com",
];

// Real domains that sit one or two letters from a provider above; never flag these.
const REAL_LOOKALIKES = new Set([
  ...PROVIDERS,
  "mail.com",
  "email.com",
  "gmx.com",
  "ymail.com",
  "me.com",
  "msn.com",
  "hey.com",
  "pm.me",
]);

const SHAPE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** How many single-letter edits (insert, delete, swap one for another) turn `a` into `b`. */
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

export type EmailCheck = {
  /** Shaped like an email address. */
  valid: boolean;
  /** The same address with its domain corrected, when the domain looks misspelled. */
  suggestion?: string;
};

export function checkEmail(raw: string): EmailCheck {
  const email = raw.trim();
  if (!SHAPE.test(email)) return { valid: false };

  const at = email.lastIndexOf("@");
  const name = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  if (REAL_LOOKALIKES.has(domain)) return { valid: true };

  let closest: string | undefined;
  let closestDistance = 3; // only suggest for one or two wrong letters
  for (const provider of PROVIDERS) {
    const distance = editDistance(domain, provider);
    if (distance < closestDistance) {
      closest = provider;
      closestDistance = distance;
    }
  }
  return closest ? { valid: true, suggestion: `${name}@${closest}` } : { valid: true };
}

/** The team's address: private requests go there, never to a public issue. */
const SUPPORT = 'support@226os.tech';

/** A mail to the team with its subject filled in. */
export function supportMail(subject: string): string {
  return `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}`;
}

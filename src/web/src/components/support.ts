/**
 * The team's mailbox, declared once. The domain had no MX record on 2026-12-19, so a mail sent
 * there is lost: set `works` to true once the owner has opened the mailbox and received a test.
 */
export const mailbox: { address: string; works: boolean } = {
  address: 'support@tiseo.tech',
  works: false,
};

/** A link that writes to the team, or null while nobody would receive it. */
export function supportMail(subject: string): string | null {
  return mailbox.works ? `mailto:${mailbox.address}?subject=${encodeURIComponent(subject)}` : null;
}

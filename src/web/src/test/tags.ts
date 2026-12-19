import userEvent from '@testing-library/user-event';

/** Fills a TagField: a list is pasted, one value is kept when the field is left. */
export async function fillTags(field: HTMLElement, text: string): Promise<void> {
  const user = userEvent.setup({ delay: null });
  await user.click(field);
  await user.paste(text);
  await user.tab();
}

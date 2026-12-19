let isWanted = false;

/**
 * Asks the field of the results page to take the cursor when it appears. The field one types in leaves the screen on
 * the way there, and the cursor would be lost with it.
 */
export function requestFieldFocus(): void {
  isWanted = true;
}

/** Whether the cursor was asked for since the last call; answers once. */
export function takeFieldFocus(): boolean {
  const wanted = isWanted;
  isWanted = false;
  return wanted;
}

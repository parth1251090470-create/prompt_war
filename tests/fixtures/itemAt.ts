/**
 * Returns `items[index]`, failing the test with a clear message when it is missing.
 * Use it where a test needs the item to work with; assertions can read `items[0]?.x`.
 */
export function itemAt<T>(items: ArrayLike<T>, index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Expected an item at index ${index}, but there are only ${items.length}.`);
  }
  return item;
}

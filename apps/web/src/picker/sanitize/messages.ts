/** Danish warning shown by the picker when files could not be sanitized. */
export function skippedFilesMessage(count: number): string {
  const noun = count === 1 ? 'fil' : 'filer';
  return `${count} ${noun} kunne ikke indlæses og blev sprunget over`;
}

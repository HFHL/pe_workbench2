// XML 1.0 excludes form feeds, most C0 controls, and unpaired surrogates.
// Normalize page boundaries without joining the words on either side.
export function officeText(value: string) {
  return value
    .replace(/\r\n?|\f/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')
}

/* Decode script and config bytes. DayZ files are mostly UTF-8, but some are
   saved as Windows-1252 (a raw 0x99 for ™); read as UTF-8 those bytes become
   U+FFFD. Strict UTF-8 first, then Windows-1252, which maps every byte. */

const utf8 = new TextDecoder('utf-8', { fatal: true });
const cp1252 = new TextDecoder('windows-1252');

export function decodeText(bytes) {
  try {
    return utf8.decode(bytes);
  } catch {
    return cp1252.decode(bytes);
  }
}

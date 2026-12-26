// Looks for a newer version on the server. The player decides when to load it.
export function isNewer(current, latest) {
  return current !== 'dev' && typeof latest === 'string' && latest !== '' && latest !== current;
}

export async function checkForUpdate(current, fetchFile = fetch) {
  try {
    const answer = await fetchFile('version.json', { cache: 'no-store' });
    if (!answer.ok) return false;
    return isNewer(current, (await answer.json()).version);
  } catch {
    return false;                                      // offline: just play
  }
}

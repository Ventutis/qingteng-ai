/** Shared device identity keeps essay and mistake analysis on the same trial quota. */
export function getClientId(): string {
  try {
    const key = 'qingteng-ai:client-id';
    let id = localStorage.getItem(key);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'anonymous';
  }
}

/** Recover once per tab and entry build. If storage is blocked, leave the
 * error visible rather than risk a reload loop. */
export function installChunkRecovery(target: EventTarget, build: string, storage: () => Pick<Storage, 'getItem' | 'setItem'>, reload: () => void) {
  target.addEventListener('vite:preloadError', event => {
    const key = 'twillby:chunk-reload:' + build;
    try {
      const tab = storage();
      if (tab.getItem(key)) return;
      tab.setItem(key, '1');
    } catch {
      return;
    }
    event.preventDefault();
    reload();
  });
}

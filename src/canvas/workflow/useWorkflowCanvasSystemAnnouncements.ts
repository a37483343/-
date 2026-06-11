import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getLatestSystemAnnouncement,
  SYSTEM_ANNOUNCEMENT_SEEN_KEY,
  subscribeSystemAnnouncementUpdates,
} from '../../system-announcements/announcements';
import { readStorage, writeStorage } from '../../utils/storage';

export function useWorkflowCanvasSystemAnnouncements() {
  const [systemAnnouncement, setSystemAnnouncement] = useState(() => getLatestSystemAnnouncement());
  const [seenAnnouncementVersion, setSeenAnnouncementVersion] = useState(() => (
    readStorage<string | undefined>(SYSTEM_ANNOUNCEMENT_SEEN_KEY, undefined)
  ));
  const [announcementOpen, setAnnouncementOpen] = useState(() => (
    readStorage<string | undefined>(SYSTEM_ANNOUNCEMENT_SEEN_KEY, undefined) !== getLatestSystemAnnouncement().version
  ));
  const systemAnnouncementVersionRef = useRef(systemAnnouncement.version);

  useEffect(() => {
    systemAnnouncementVersionRef.current = systemAnnouncement.version;
  }, [systemAnnouncement.version]);

  useEffect(() => {
    function syncSystemAnnouncement() {
      const nextAnnouncement = getLatestSystemAnnouncement();
      const seenVersion = readStorage<string | undefined>(SYSTEM_ANNOUNCEMENT_SEEN_KEY, undefined);
      const versionChanged = systemAnnouncementVersionRef.current !== nextAnnouncement.version;

      if (versionChanged) {
        systemAnnouncementVersionRef.current = nextAnnouncement.version;
        setSystemAnnouncement(nextAnnouncement);
      }
      setSeenAnnouncementVersion((current) => (current === seenVersion ? current : seenVersion));
      if (versionChanged && seenVersion !== nextAnnouncement.version) {
        setAnnouncementOpen(true);
      }
    }

    const unsubscribe = subscribeSystemAnnouncementUpdates(syncSystemAnnouncement);
    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        syncSystemAnnouncement();
      }
    };
    import.meta.hot?.on('vite:afterUpdate', syncSystemAnnouncement);

    syncSystemAnnouncement();
    window.addEventListener('focus', syncSystemAnnouncement);
    document.addEventListener('visibilitychange', syncWhenVisible);

    return () => {
      unsubscribe();
      import.meta.hot?.off('vite:afterUpdate', syncSystemAnnouncement);
      window.removeEventListener('focus', syncSystemAnnouncement);
      document.removeEventListener('visibilitychange', syncWhenVisible);
    };
  }, []);

  const dismissSystemAnnouncement = useCallback(() => {
    writeStorage(SYSTEM_ANNOUNCEMENT_SEEN_KEY, systemAnnouncement.version);
    setSeenAnnouncementVersion(systemAnnouncement.version);
    setAnnouncementOpen(false);
  }, [systemAnnouncement.version]);

  const openSystemAnnouncement = useCallback(() => {
    setAnnouncementOpen(true);
  }, []);

  return {
    systemAnnouncement,
    seenAnnouncementVersion,
    announcementOpen,
    dismissSystemAnnouncement,
    openSystemAnnouncement,
  };
}

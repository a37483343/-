import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getLatestSystemAnnouncement,
  SYSTEM_ANNOUNCEMENT_SEEN_KEY,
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

    import.meta.hot?.on('vite:afterUpdate', syncSystemAnnouncement);

    syncSystemAnnouncement();

    return () => {
      import.meta.hot?.off('vite:afterUpdate', syncSystemAnnouncement);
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

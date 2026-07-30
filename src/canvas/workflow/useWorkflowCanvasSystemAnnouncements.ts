import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getLatestSystemAnnouncement,
  SYSTEM_ANNOUNCEMENT_SEEN_KEY,
  type SystemAnnouncementBuildInfo,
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
    let disposed = false;
    let syncSequence = 0;

    async function readCurrentBuildInfo() {
      if (!import.meta.env.DEV) {
        return undefined;
      }
      try {
        const response = await fetch('/__canvas/system-announcement-build-info', {
          cache: 'no-store',
        });
        if (!response.ok) {
          return undefined;
        }
        const buildInfo = await response.json() as SystemAnnouncementBuildInfo | null;
        return buildInfo ?? undefined;
      } catch {
        return undefined;
      }
    }

    async function syncSystemAnnouncement() {
      const sequence = ++syncSequence;
      const buildInfo = await readCurrentBuildInfo();
      if (disposed || sequence !== syncSequence) {
        return;
      }
      const nextAnnouncement = getLatestSystemAnnouncement(buildInfo);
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

    const handleAfterUpdate = () => {
      void syncSystemAnnouncement();
    };

    import.meta.hot?.on('vite:afterUpdate', handleAfterUpdate);

    void syncSystemAnnouncement();

    return () => {
      disposed = true;
      import.meta.hot?.off('vite:afterUpdate', handleAfterUpdate);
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

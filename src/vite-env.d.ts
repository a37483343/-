/// <reference types="vite/client" />

interface Window {
  __AI_CANVAS_BUILD_INFO__?: import('./system-announcements/announcements').SystemAnnouncementBuildInfo | null;
}

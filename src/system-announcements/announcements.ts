import systemAnnouncementManifestJson from './releases.json';

export type SystemAnnouncementTone = 'new' | 'major' | 'improved';
export type SystemAnnouncementUpdateKind = 'feature' | 'major' | 'optimization' | 'fix';
export type SystemAnnouncementIcon = SystemAnnouncementUpdateKind;

export interface SystemAnnouncementCard {
  id: string;
  tone: SystemAnnouncementTone;
  badge: string;
  icon: SystemAnnouncementIcon;
  emphasis?: 'key';
  publishedAt: string;
  publishedTime?: string;
  title: string;
  description: string;
  tags: string[];
}

export interface SystemAnnouncement {
  announcementId: string;
  releaseId: string;
  version: string;
  displayVersion: string;
  title: string;
  summary: string;
  publishedAt: string;
  generatedFromEventCount: number;
  cards: SystemAnnouncementCard[];
}

export interface SystemAnnouncementReleaseUpdate {
  id: string;
  kind: SystemAnnouncementUpdateKind;
  area: string;
  title: string;
  summary: string;
  tags: string[];
  important?: boolean;
  publishedTime?: string;
}

export interface SystemAnnouncementRelease {
  releaseId: string;
  publishedAt: string;
  title: string;
  summary: string;
  updates: SystemAnnouncementReleaseUpdate[];
}

export interface SystemAnnouncementBuildInfo {
  commit: string;
  revision: string;
  shortRevision: string;
  committedAt: string;
  subject: string;
  dirty: boolean;
}

interface SystemAnnouncementReleaseManifest {
  schemaVersion: 1;
  releases: SystemAnnouncementRelease[];
}

export const SYSTEM_ANNOUNCEMENT_SEEN_KEY = 'dark-ai-system-announcement-seen-v1';

const systemAnnouncementManifest = systemAnnouncementManifestJson as SystemAnnouncementReleaseManifest;
const eventKindMeta: Record<SystemAnnouncementUpdateKind, Pick<SystemAnnouncementCard, 'tone' | 'badge' | 'icon'>> = {
  feature: { tone: 'new', badge: '新增', icon: 'feature' },
  major: { tone: 'major', badge: '重点', icon: 'major' },
  optimization: { tone: 'improved', badge: '优化', icon: 'optimization' },
  fix: { tone: 'improved', badge: '修复', icon: 'fix' },
};

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 7);
}

function normalizeDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value.slice(0, 10) : parsed.toISOString().slice(0, 10);
}

function normalizeTime(value?: string) {
  return value ? value.slice(0, 5) : undefined;
}

function announcementCard(
  update: SystemAnnouncementReleaseUpdate,
  publishedAt: string,
): SystemAnnouncementCard {
  const meta = eventKindMeta[update.kind] ?? eventKindMeta.optimization;
  return {
    id: update.id,
    ...meta,
    emphasis: update.important ? 'key' : undefined,
    publishedAt,
    publishedTime: normalizeTime(update.publishedTime),
    title: `${update.area}: ${update.title}`,
    description: update.summary,
    tags: Array.from(new Set(update.tags.filter(Boolean))),
  };
}

export function getBundledSystemAnnouncementReleases(): readonly SystemAnnouncementRelease[] {
  return systemAnnouncementManifest.releases;
}

export function createSystemAnnouncementFromRelease(
  release: SystemAnnouncementRelease,
): SystemAnnouncement {
  const publishedAt = normalizeDate(release.publishedAt);
  const normalizedUpdates = release.updates.map((update) => ({
    ...update,
    publishedTime: normalizeTime(update.publishedTime),
    tags: Array.from(new Set(update.tags.filter(Boolean))),
  }));
  const fingerprint = hashString(JSON.stringify({
    releaseId: release.releaseId,
    publishedAt,
    title: release.title,
    summary: release.summary,
    updates: normalizedUpdates,
  }));
  const cards = normalizedUpdates.map((update) => announcementCard(update, publishedAt));

  return {
    announcementId: `canvas-release-${release.releaseId}-${fingerprint}`,
    releaseId: release.releaseId,
    version: `${release.releaseId}.${fingerprint}`,
    displayVersion: `版本 ${release.releaseId} / ${cards.length} 项更新`,
    title: release.title,
    summary: release.summary,
    publishedAt,
    generatedFromEventCount: cards.length,
    cards,
  };
}

export function getLatestSystemAnnouncement() {
  const release = systemAnnouncementManifest.releases[0];
  if (!release) {
    throw new Error('System announcement release manifest is empty.');
  }
  return createSystemAnnouncementFromRelease(release);
}

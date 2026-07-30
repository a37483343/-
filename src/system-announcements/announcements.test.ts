import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import {
  createSystemAnnouncementFromRelease,
  getBundledSystemAnnouncementReleases,
  getLatestSystemAnnouncement,
  SYSTEM_ANNOUNCEMENT_SEEN_KEY,
  type SystemAnnouncementBuildInfo,
  type SystemAnnouncementRelease,
} from './announcements';

const release: SystemAnnouncementRelease = {
  releaseId: '1.2.3',
  publishedAt: '2026-07-20',
  title: '画布 1.2.3 更新',
  summary: '测试发布批次。',
  updates: [
    {
      id: 'release-test-feature',
      kind: 'feature',
      area: '画布',
      title: '新增测试能力',
      summary: '用于验证离线公告生成。',
      tags: ['离线', '离线', '测试'],
      important: true,
    },
  ],
};

describe('offline system announcements', () => {
  it('builds the latest bundled release into a deterministic announcement', () => {
    const first = createSystemAnnouncementFromRelease(release);
    const second = createSystemAnnouncementFromRelease(release);

    expect(first).toEqual(second);
    expect(first.releaseId).toBe('1.2.3');
    expect(first.version).toMatch(/^1\.2\.3\.[a-z0-9]+$/);
    expect(first.displayVersion).toBe('版本 1.2.3 / 1 项更新');
    expect(first.cards[0]).toMatchObject({
      badge: '新增',
      emphasis: 'key',
      publishedAt: '2026-07-20',
      title: '画布: 新增测试能力',
      tags: ['离线', '测试'],
    });
  });

  it('changes the unread version fingerprint when release content changes', () => {
    const original = createSystemAnnouncementFromRelease(release);
    const changed = createSystemAnnouncementFromRelease({
      ...release,
      updates: release.updates.map((update) => ({
        ...update,
        summary: `${update.summary} 内容已更新。`,
      })),
    });

    expect(changed.releaseId).toBe(original.releaseId);
    expect(changed.version).not.toBe(original.version);
  });

  it('adds an automatic sync card and fingerprints the current local build', () => {
    const buildInfo: SystemAnnouncementBuildInfo = {
      commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      revision: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-dirty-c0ffee1234',
      shortRevision: 'bbbbbbb+c0ffee',
      committedAt: '2026-07-30',
      subject: 'Update local canvas workflows',
      dirty: true,
    };
    const bundled = createSystemAnnouncementFromRelease(release);
    const synchronized = createSystemAnnouncementFromRelease(release, buildInfo);

    expect(synchronized.version).not.toBe(bundled.version);
    expect(synchronized.publishedAt).toBe('2026-07-30');
    expect(synchronized.displayVersion).toBe('版本 1.2.3 / 2 项更新');
    expect(synchronized.cards[0]).toMatchObject({
      badge: '重点',
      title: '版本同步: 公告已同步到当前构建',
      tags: ['自动同步', '离线构建', 'bbbbbbb+c0ffee'],
    });
  });

  it('ships a manifest release matching the current application version', () => {
    const bundledRelease = getBundledSystemAnnouncementReleases()[0];
    const latestAnnouncement = getLatestSystemAnnouncement();

    expect(bundledRelease.releaseId).toBe(packageJson.version);
    expect(latestAnnouncement.releaseId).toBe(bundledRelease.releaseId);
    expect(latestAnnouncement.generatedFromEventCount).toBe(bundledRelease.updates.length);
    expect(latestAnnouncement.cards.length).toBeGreaterThan(0);
  });

  it('keeps the existing seen storage key for installed users', () => {
    expect(SYSTEM_ANNOUNCEMENT_SEEN_KEY).toBe('dark-ai-system-announcement-seen-v1');
  });
});

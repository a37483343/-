export type SystemAnnouncementTone = 'new' | 'major' | 'improved';

export interface SystemAnnouncementCard {
  id: string;
  tone: SystemAnnouncementTone;
  emphasis?: 'key';
  badge: string;
  icon: string;
  title: string;
  description: string;
  tags: string[];
}

export interface SystemAnnouncement {
  announcementId: string;
  version: string;
  title: string;
  publishedAt: string;
  cards: SystemAnnouncementCard[];
}

export const SYSTEM_ANNOUNCEMENT_SEEN_KEY = 'dark-ai-system-announcement-seen-v1';

export const latestSystemAnnouncement: SystemAnnouncement = {
  announcementId: 'canvas-release-2026-05-22',
  version: '2026.05.22',
  title: '系统公告',
  publishedAt: '2026-05-22',
  cards: [
    {
      id: 'canvas-ui',
      tone: 'new',
      emphasis: 'key',
      badge: '上新',
      icon: '◆',
      title: '画布工作台升级：节点 UI 更统一',
      description: '节点外壳、标题栏、操作区和状态区已收敛为统一结构，暗色玻璃风格更紧凑，选中后再展开必要操作。',
      tags: ['节点工作台', '统一倒角', '选中操作'],
    },
    {
      id: 'assistant-knowledge',
      tone: 'major',
      badge: '重磅',
      icon: '✦',
      title: 'AI 助手与知识库继续融合',
      description: '知识投喂、Agent 上下文、图片引用和画布结果沉淀能力持续完善，创作上下文更容易被复用。',
      tags: ['AI 助手', '知识库', 'Agent 上下文'],
    },
    {
      id: 'canvas-quality',
      tone: 'improved',
      badge: '优化',
      icon: '⌁',
      title: '画布体验优化：更清晰、更稳定',
      description: '画布浮层、日夜主题、节点控件和交互性能继续调整，减少界面重叠、字体发虚和操作打断。',
      tags: ['交互性能', '主题优化', '画布稳定性'],
    },
  ],
};

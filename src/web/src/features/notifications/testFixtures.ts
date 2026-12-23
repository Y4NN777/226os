import type { components } from '../../api/schema';

type Notification = components['schemas']['Notification'];

export const lineId = (n: number) => `a1000000-0000-4000-8000-00000000000${String(n)}`;
const questionId = 'b1000000-0000-4000-8000-000000000001';
const projectId = 'c1000000-0000-4000-8000-000000000001';
const channelId = 'd1000000-0000-4000-8000-000000000001';

/** Two answers to a question, not read. Synthetic data only. */
export const answers: Notification = {
  id: lineId(1),
  kind: 'answer',
  title: 'Comment paginer une API ?',
  events: 2,
  read: false,
  last_at: '2026-12-23T09:00:00.123456Z',
  question_id: questionId,
};

/** One line of each other kind, read. */
export const others: Notification[] = [
  { kind: 'answer_accepted' as const, title: 'Quel ORM en Go ?', question_id: questionId },
  { kind: 'application_received' as const, title: 'Backend Go', project_id: projectId },
  { kind: 'application_accepted' as const, title: 'Relecture', project_id: projectId },
  {
    kind: 'project_message' as const,
    title: 'Tiseo',
    project_id: projectId,
    channel_id: channelId,
  },
  { kind: 'followed_need' as const, title: 'Paiements', project_id: projectId },
].map((line, index) => ({
  ...line,
  id: lineId(index + 2),
  events: 1,
  read: true,
  last_at: '2026-12-22T09:00:00Z',
}));

/** Where each of `others` leads, in the same order. */
export const addresses = [
  `/questions/${questionId}`,
  `/build/${projectId}?tab=needs`,
  `/build/${projectId}`,
  `/build/${projectId}?tab=channels&channel=${channelId}`,
  `/build/${projectId}?tab=needs`,
];

export const allOn: components['schemas']['NotificationSettings'] = {
  answer: true,
  answer_accepted: true,
  application_received: true,
  application_accepted: true,
  project_message: true,
  followed_need: true,
};

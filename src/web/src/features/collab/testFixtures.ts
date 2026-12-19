import type { components } from '../../api/schema';
import { jsonResponse } from '../../test/render';
import { memberAccount, ownerId, project, projectId } from '../build/testFixtures';

type Channel = components['schemas']['Channel'];
type Message = components['schemas']['ChannelMessage'];
type Member = components['schemas']['ProjectMember'];

/** Contract-shaped channels, messages and members of the project of build/testFixtures. Synthetic data only. */
export const talkId = 'e4000000-0000-4000-8000-000000000001';
export const newsId = 'e4000000-0000-4000-8000-000000000002';
export const messageId = 'e5000000-0000-4000-8000-000000000001';
export const base = `/projects/${projectId}`;

export function channel(overrides: Partial<Channel> = {}): Channel {
  return {
    id: talkId,
    project_id: projectId,
    kind: 'discussion',
    name: '',
    need_id: null,
    need_status: null,
    audience: 'members',
    can_write: true,
    created_at: '2026-12-19T09:00:00Z',
    archived_at: null,
    last_message_at: null,
    ...overrides,
  };
}

export const news = (overrides: Partial<Channel> = {}) =>
  channel({
    id: newsId,
    kind: 'announcements',
    audience: 'public',
    can_write: false,
    ...overrides,
  });

export function message(overrides: Partial<Message> = {}): Message {
  return {
    id: messageId,
    channel_id: talkId,
    author: { id: ownerId, username: 'kofi', display_name: 'Kofi Mensah' },
    author_role: 'owner',
    body: 'On commence par **l’import**.',
    created_at: '2026-12-19T10:00:00Z',
    ...overrides,
  };
}

export const ownMessage = (overrides: Partial<Message> = {}) =>
  message({
    id: 'e5000000-0000-4000-8000-000000000002',
    author: { id: memberAccount.id, username: 'awa', display_name: 'Awa Traoré' },
    author_role: 'member',
    body: 'Je prends les tests.',
    ...overrides,
  });

export function person(overrides: Partial<Member> = {}): Member {
  return {
    member: { id: ownerId, username: 'kofi', display_name: 'Kofi Mensah' },
    role: 'owner',
    need_title: '',
    listed: true,
    joined_at: '2026-11-10T09:00:00Z',
    ...overrides,
  };
}

export const self = (listed = true) =>
  person({
    member: { id: memberAccount.id, username: 'awa', display_name: 'Awa Traoré' },
    role: 'member',
    need_title: 'Tests d’intégration',
    listed,
  });

/** The routes a project page asks for, with these channels and these messages in the discussion, newest first. */
export function collabRoutes(channels: Channel[], messages: Message[] = []) {
  return {
    [`GET ${base}`]: () => jsonResponse(project()),
    [`GET ${base}/channels`]: () => jsonResponse({ items: channels }),
    [`GET /channels/${talkId}/messages`]: () =>
      jsonResponse({ items: messages, next_cursor: null }),
    [`GET /channels/${newsId}/messages`]: () => jsonResponse({ items: [], next_cursor: null }),
  };
}

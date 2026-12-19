import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import { useSession } from '../../app/session';
import { Avatar } from '../../components/Avatar';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import {
  ArrowUpIcon,
  InfoIcon,
  MessageIcon,
  PlusIcon,
  UsersIcon,
  type SvgIcon,
} from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { PersonLabel } from '../../components/PersonLabel';
import { usePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { DateText } from '../build/present';
import { FailureNotice } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { errorStatus } from '../identity/validation';
import { ReportButton } from '../moderation/ReportButton';
import { signInHref } from '../solve/signIn';
import './collab.css';
import {
  useChannels,
  useCreateChannel,
  useMessages,
  useRemoveMessage,
  useSendMessage,
  useUpdateChannel,
  type Audience,
  type Channel,
  type ChannelMessage,
} from './queries';

/** Contract bounds (`ChannelMessageCreate`, `ChannelCreate`), after trimming. */
const MAX_MESSAGE = 4000;
const NAME_BOUNDS = [2, 40] as const;

const audienceKey = {
  public: 'collab.audience.public',
  members: 'collab.audience.members',
  team: 'collab.audience.team',
} as const satisfies Record<Audience, MessageKey>;

/** From the narrowest audience to the widest: a move to the right shows old messages to new people. */
const reach: readonly Audience[] = ['team', 'members', 'public'];

const kindIcon: Record<Channel['kind'], SvgIcon> = {
  announcements: InfoIcon,
  discussion: MessageIcon,
  custom: MessageIcon,
  need: UsersIcon,
};

/** The name shown for a channel: interface copy for the two default ones, its own name otherwise. */
function useChannelName() {
  const { t } = useI18n();
  return (channel: Channel) =>
    channel.kind === 'announcements' || channel.kind === 'discussion'
      ? t(`collab.channel.${channel.kind}`)
      : channel.name;
}

function ChannelList({
  projectId,
  channels,
  current,
}: {
  projectId: string;
  channels: Channel[];
  current: Channel;
}) {
  const { t } = useI18n();
  const nameOf = useChannelName();
  const links = (items: Channel[]) =>
    items.map((channel) => (
      <li key={channel.id}>
        <Link
          to="/build/$projectId"
          params={{ projectId }}
          search={{ tab: 'channels', channel: channel.id }}
          className="collab-channel"
          aria-current={channel.id === current.id ? 'page' : undefined}
        >
          <Icon icon={kindIcon[channel.kind]} size="sm" color="inherit" />
          <span>{nameOf(channel)}</span>
        </Link>
      </li>
    ));
  const needs = channels.filter((channel) => channel.kind === 'need');
  return (
    <nav className="collab-channels" aria-label={t('collab.channels.label')}>
      <ul>{links(channels.filter((channel) => channel.kind !== 'need'))}</ul>
      {needs.length > 0 ? (
        <>
          <p className="collab-channels-title">{t('collab.channels.byNeed')}</p>
          <ul>{links(needs)}</ul>
        </>
      ) : null}
    </nav>
  );
}

/** Who may read the channel, changed by the owner. Widening it asks first: past messages become readable too. */
function AudienceField({ projectId, channel }: { projectId: string; channel: Channel }) {
  const { t } = useI18n();
  const update = useUpdateChannel(projectId, channel.id);
  const [wider, setWider] = useState<Exclude<Audience, 'team'> | null>(null);
  const apply = (audience: Audience) => {
    update.mutate(
      { audience },
      {
        onSettled: () => {
          setWider(null);
        },
      },
    );
  };
  return (
    <>
      <Selector
        label={t('collab.audience')}
        isLabelHidden
        variant="ghost"
        value={channel.audience}
        isDisabled={update.isPending}
        options={reach.toReversed().map((value) => ({ value, label: t(audienceKey[value]) }))}
        onChange={(value) => {
          const next = reach.find((audience) => audience === value);
          if (next === undefined || next === channel.audience) return;
          if (next !== 'team' && reach.indexOf(next) > reach.indexOf(channel.audience))
            setWider(next);
          else apply(next);
        }}
      />
      {update.isError ? <ErrorState error={update.error} /> : null}
      <AlertDialog
        isOpen={wider !== null}
        onOpenChange={() => {
          setWider(null);
        }}
        title={t('collab.audience.widen.title')}
        description={wider ? t(`collab.audience.widen.${wider}`) : ''}
        cancelLabel={t('collab.cancel')}
        actionLabel={t('collab.audience.widen.action')}
        actionVariant="primary"
        isActionLoading={update.isPending}
        onAction={() => {
          if (wider) apply(wider);
        }}
      />
    </>
  );
}

function MessageRow({
  message,
  canRemove,
  canReport,
  onRemove,
}: {
  message: ChannelMessage;
  canReport: boolean;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const { author } = message;
  const { name } = usePerson(author);
  return (
    <li className="collab-message">
      <Avatar name={name} size="sm" />
      <div className="collab-message-main">
        <div className="collab-message-head">
          <PersonLabel person={author} />
          {message.author_role ? (
            <span className="collab-role">{t(`collab.role.${message.author_role}`)}</span>
          ) : null}
          <Text type="supporting">
            <DateText iso={message.created_at} />
          </Text>
          {canReport ? (
            <ReportButton
              className="collab-message-action"
              target={{ type: 'message', id: message.id }}
              label={t('moderation.report.message', { name })}
            />
          ) : null}
          {canRemove ? (
            <IconButton
              className="collab-message-action"
              variant="ghost"
              size="sm"
              label={t('collab.message.remove', { name })}
              icon={<Icon icon="close" size="sm" />}
              onClick={onRemove}
            />
          ) : null}
        </div>
        {message.hidden ? <Text type="supporting">{t('moderation.hidden')}</Text> : null}
        <Markdown headingLevelStart={4} contentWidth="100%">
          {message.body}
        </Markdown>
      </div>
    </li>
  );
}

function Composer({ projectId, channel }: { projectId: string; channel: Channel }) {
  const { t } = useI18n();
  const send = useSendMessage(projectId, channel.id);
  const { failure, report, clear } = useFailure();
  const [text, setText] = useState('');
  const [isInvalid, setInvalid] = useState(false);
  const submit = () => {
    if (send.isPending) return;
    const body = text.trim();
    const bad = body === '' || Array.from(body).length > MAX_MESSAGE;
    setInvalid(bad);
    if (bad) return;
    clear();
    send.mutate(body, {
      onSuccess: () => {
        setText('');
      },
      onError: report,
    });
  };
  return (
    <form
      className="collab-composer"
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      <div className="collab-composer-row">
        <TextArea
          label={t('collab.message.field')}
          isLabelHidden
          placeholder={t('collab.message.field')}
          rows={2}
          value={text}
          htmlName="body"
          onChange={(value) => {
            setInvalid(false);
            setText(value);
          }}
          onKeyDown={(event) => {
            // An open input method (accents, other scripts) uses Enter to accept its suggestion.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          {...errorStatus(isInvalid ? t('collab.message.err') : undefined)}
        />
        <IconButton
          type="submit"
          variant="primary"
          label={t('collab.message.send')}
          icon={<Icon icon={ArrowUpIcon} color="inherit" />}
          isLoading={send.isPending}
        />
      </div>
      <Text type="supporting">{t('collab.message.hint')}</Text>
    </form>
  );
}

function Conversation({
  projectId,
  channel,
  isOwner,
}: {
  projectId: string;
  channel: Channel;
  isOwner: boolean;
}) {
  const { t } = useI18n();
  const nameOf = useChannelName();
  const session = useSession();
  const userId = session.data?.user?.id;
  const messages = useMessages(projectId, channel.id);
  const remove = useRemoveMessage(projectId, channel.id);
  const [removing, setRemoving] = useState<ChannelMessage | null>(null);
  // The API answers newest first; a conversation is read from the oldest down.
  const items = (messages.data?.pages.flatMap((page) => page.items) ?? []).toReversed();

  const foot = () => {
    if (channel.archived_at) return <Text as="p">{t('collab.channel.archived')}</Text>;
    if (channel.can_write) return <Composer projectId={projectId} channel={channel} />;
    if (session.isPending) return null;
    if (userId === undefined) {
      return (
        <Button
          label={t('collab.message.signIn')}
          href={signInHref(`/build/${projectId}?tab=channels&channel=${channel.id}`)}
        />
      );
    }
    return channel.kind === 'announcements' ? (
      <Text as="p">{t('collab.message.ownerOnly')}</Text>
    ) : null;
  };

  return (
    <section className="collab-conversation" aria-labelledby="collab-channel-title">
      <header className="collab-conversation-head">
        <h2 id="collab-channel-title">{nameOf(channel)}</h2>
        {isOwner ? (
          <AudienceField projectId={projectId} channel={channel} />
        ) : (
          <Text type="supporting">{t(audienceKey[channel.audience])}</Text>
        )}
      </header>
      {messages.isPending ? <LoadingState /> : null}
      {messages.isError && !messages.data ? (
        <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
      ) : null}
      {remove.isError ? <ErrorState error={remove.error} /> : null}
      {messages.data ? (
        items.length === 0 ? (
          <EmptyState
            title={t('collab.messages.empty')}
            description={t(
              channel.can_write ? 'collab.messages.empty.body' : 'collab.messages.empty.read',
            )}
            icon={MessageIcon}
            headingLevel={3}
          />
        ) : (
          <div className="collab-messages">
            {messages.hasNextPage ? (
              <HStack hAlign="center">
                <Button
                  label={t('collab.messages.older')}
                  isLoading={messages.isFetchingNextPage}
                  onClick={() => void messages.fetchNextPage()}
                />
              </HStack>
            ) : null}
            <ol role="log" aria-label={t('collab.messages.label')}>
              {items.map((message) => (
                <MessageRow
                  key={message.id}
                  message={message}
                  canReport={userId !== undefined && message.author.id !== userId}
                  canRemove={userId !== undefined && (isOwner || message.author.id === userId)}
                  onRemove={() => {
                    setRemoving(message);
                  }}
                />
              ))}
            </ol>
          </div>
        )
      ) : null}
      <footer className="collab-conversation-foot">{foot()}</footer>
      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={() => {
          setRemoving(null);
        }}
        title={t('collab.message.remove.title')}
        description={t(
          removing?.author.id === userId
            ? 'collab.message.remove.own'
            : 'collab.message.remove.other',
        )}
        cancelLabel={t('collab.cancel')}
        actionLabel={t('collab.message.remove.action')}
        isActionLoading={remove.isPending}
        onAction={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSettled: () => {
              setRemoving(null);
            },
          });
        }}
      />
    </section>
  );
}

function NewChannel({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t } = useI18n();
  const create = useCreateChannel(projectId);
  const [name, setName] = useState('');
  const [audience, setAudience] = useState<Audience>('team');
  const [error, setError] = useState<MessageKey | null>(null);
  const { failure, report, clear } = useFailure();
  const submit = () => {
    const value = name.trim();
    const length = Array.from(value).length;
    if (length < NAME_BOUNDS[0] || length > NAME_BOUNDS[1]) {
      setError('collab.channel.err.name');
      return;
    }
    clear();
    create.mutate(
      { name: value, audience },
      {
        onSuccess: onClose,
        onError: (cause) => {
          if (cause instanceof ApiError && cause.violations.length > 0) {
            setError('collab.channel.err.taken');
          } else report(cause);
        },
      },
    );
  };
  return (
    <form
      className="ui-panel"
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <VStack gap={3}>
        {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
        <TextInput
          label={t('collab.channel.name')}
          description={t('collab.channel.name.hint')}
          value={name}
          htmlName="name"
          onChange={(value) => {
            setError(null);
            setName(value);
          }}
          {...errorStatus(error ? t(error) : undefined)}
        />
        <Selector
          label={t('collab.audience')}
          value={audience}
          options={reach.map((value) => ({ value, label: t(audienceKey[value]) }))}
          onChange={(value) => {
            setAudience(reach.find((candidate) => candidate === value) ?? 'team');
          }}
        />
        <HStack gap={2}>
          <Button
            type="submit"
            variant="primary"
            label={t('collab.channel.create')}
            isLoading={create.isPending}
          />
          <Button variant="ghost" label={t('collab.cancel')} onClick={onClose} />
        </HStack>
      </VStack>
    </form>
  );
}

/**
 * The channels of a project and the open one. The list holds only what the server lets this caller
 * read, so nothing here hides a channel; an address naming another one falls back to the discussion.
 */
export function Channels({
  projectId,
  channelId,
  isOwner,
}: {
  projectId: string;
  channelId?: string | undefined;
  isOwner: boolean;
}) {
  const { t } = useI18n();
  const query = useChannels(projectId);
  const [isCreating, setCreating] = useState(false);
  if (query.isPending) return <LoadingState />;
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  const channels = query.data.items;
  const current =
    channels.find((channel) => channel.id === channelId) ??
    channels.find((channel) => channel.kind === 'discussion') ??
    channels[0];
  if (!current) {
    return (
      <EmptyState
        title={t('collab.channel.none')}
        description={t('collab.channel.none.body')}
        icon={MessageIcon}
      />
    );
  }
  return (
    <div className="collab">
      <div className="collab-side">
        <ChannelList projectId={projectId} channels={channels} current={current} />
        {isOwner && !isCreating ? (
          <Button
            variant="ghost"
            label={t('collab.channel.new')}
            icon={<Icon icon={PlusIcon} />}
            onClick={() => {
              setCreating(true);
            }}
          />
        ) : null}
      </div>
      {isCreating ? (
        <NewChannel
          projectId={projectId}
          onClose={() => {
            setCreating(false);
          }}
        />
      ) : (
        <Conversation key={current.id} projectId={projectId} channel={current} isOwner={isOwner} />
      )}
    </div>
  );
}

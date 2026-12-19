import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { reportSetup } from '../setups/api';

/** An item with open reports, as a moderator receives it: no author, no reporter, no channel (ADR-0021). */
export type ReportedItem = components['schemas']['ReportedItem'];
/** Why something is reported, from the short list of the contract. */
export type ReportReason = components['schemas']['ContentReportReason'];
/** Hiding or dismissing, with the written reason that the audit log keeps. */
export type Decision = components['schemas']['ContentReportDecision'];
/** What a member can report. */
export interface ReportTarget {
  type: ReportedItem['target_type'] | 'setup';
  id: string;
}

const queueKey = ['moderation', 'reports'] as const;

/** Reports something a member published. Never retried: the second try would answer « déjà signalé ». */
export function useReport({ type, id }: ReportTarget) {
  return useMutation({
    retry: false,
    mutationFn: (body: components['schemas']['ContentReportCreate']) => {
      if (type === 'setup') return reportSetup(id, body);
      return api.call(() =>
        type === 'message'
          ? api.client.POST('/channel-messages/{messageId}/reports', {
              params: { path: { messageId: id } },
              body,
            })
          : api.client.POST('/learn/readings/{readingId}/reports', {
              params: { path: { readingId: id } },
              body,
            }),
      );
    },
  });
}

/** The items with an open report. Asked only for a moderator; the server decides again. */
export function useReportedItems(isModerator: boolean) {
  return useQuery({
    queryKey: queueKey,
    enabled: isModerator,
    retry: (failures, error) =>
      failures < 1 && error instanceof ApiError && error.code === 'NETWORK',
    queryFn: () => api.call(() => api.client.GET('/moderation/content-reports')),
  });
}

/** Hides the item or dismisses its reports. The queue is read again whatever the answer: somebody else may have decided. */
export function useDecide() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: ({ reportId, ...body }: Decision & { reportId: string }) =>
      api.call(() =>
        api.client.POST('/moderation/content-reports/{reportId}/decision', {
          params: { path: { reportId } },
          body,
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queueKey }),
  });
}

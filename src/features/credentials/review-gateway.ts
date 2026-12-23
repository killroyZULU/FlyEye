import { z } from 'zod';
import { queueQuery, queueResponse, type QueueQuery } from './queue-contract';

const version = z
  .object({
    id: z.uuid(),
    category: z.enum(['mother_license', 'medical', 'ntc', 'elp', 'fi', 'gi']),
    state: z.enum(['pending', 'approved']),
    issueDate: z.iso.date(),
    expiryDate: z.iso.date().nullable(),
    noExpiry: z.boolean(),
    licenseType: z.enum(['SPL', 'PPL', 'CPL', 'ATPL']).nullable(),
    licenseNumber: z.string().min(1).max(80).nullable(),
    elpLevel: z.number().int().min(1).max(6).nullable(),
    evidenceTypes: z
      .array(z.enum(['image/png', 'image/jpeg', 'application/pdf']))
      .min(1)
      .max(2),
  })
  .strict()
  .refine(
    (v) =>
      v.noExpiry === (v.expiryDate === null) &&
      (v.category === 'mother_license') === (v.licenseType !== null) &&
      (v.category === 'mother_license') === (v.licenseNumber !== null) &&
      (v.category === 'elp') === (v.elpLevel !== null) &&
      (v.evidenceTypes.length === 1 || !v.evidenceTypes.includes('application/pdf')),
  );
const comparison = z
  .object({
    organizationId: z.uuid(),
    membershipId: z.uuid(),
    validUntil: z.iso.datetime({ offset: true }),
    applicability: z.enum(['instructor', 'trainee', 'both']).nullable(),
    versions: z.array(version).max(12),
  })
  .strict()
  .refine(
    ({ versions }) =>
      new Set(versions.map((v) => v.category + v.state)).size === versions.length &&
      new Set(versions.map((v) => v.id)).size === versions.length &&
      versions.every((v) =>
        versions.some((p) => p.category === v.category && p.state === 'pending'),
      ),
  );
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../lib/database.types';

export type ReviewVersion = z.infer<typeof version>;
export type Comparison = z.infer<typeof comparison>;
export type ReviewGateway = ReturnType<typeof createReviewGateway>;
type Scope = Pick<Comparison, 'organizationId' | 'membershipId'>;

export function createReviewGateway(client: Pick<SupabaseClient<Database>, 'functions'>) {
  async function request(body: Record<string, unknown>) {
    const result = await client.functions.invoke('credential-owner', { body });
    if (result.error) {
      const status = result.response?.status;
      throw new Error(
        status === 403 || status === 401
          ? 'Access denied or submission changed. Refresh credentials to check access.'
          : 'Comparison unavailable. Refresh credentials to try again.',
      );
    }
    return result;
  }
  return {
    async queue(filters: QueueQuery) {
      const query = queueQuery.parse({ ...filters, action: 'review_queue' });
      const result = await request(query);
      const page = queueResponse(query).parse(result.data);
      if (!(Date.now() < Date.parse(page.validUntil))) throw new Error('Queue unavailable.');
      return page;
    },
    async compare(scope: Scope) {
      const result = await request({ ...scope, action: 'compare' });
      const parsed = comparison.safeParse(result.data);
      if (
        !parsed.success ||
        parsed.data.membershipId !== scope.membershipId ||
        parsed.data.organizationId !== scope.organizationId ||
        Date.parse(parsed.data.validUntil) <= Date.now()
      )
        throw new Error('Comparison unavailable.');
      return parsed.data;
    },
    async evidence(scope: Scope, pendingId: string, record: ReviewVersion, slot: number) {
      const result = await request({
        ...scope,
        action: 'review_evidence',
        pendingId,
        versionId: record.id,
        slot,
      });
      const data: unknown = result.data;
      const response = result.response;
      const type = record.evidenceTypes[slot];
      const until = Date.parse(response?.headers.get('X-Credential-Until') ?? '');
      if (
        !type ||
        response?.headers.get('X-Credential-Type') !== type ||
        !(Date.now() < until) ||
        !(data instanceof Blob) ||
        data.size < 1 ||
        data.size > 10_000_000
      )
        throw new Error('Evidence unavailable.');
      return { blob: new Blob([data], { type }), until };
    },
  };
}

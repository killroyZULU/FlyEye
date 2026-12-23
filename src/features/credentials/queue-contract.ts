import { z } from 'zod';
const category = z.enum(['mother_license', 'medical', 'ntc', 'elp', 'fi', 'gi']);
const applicability = z.enum(['trainee', 'instructor', 'both']);
export const queueQuery = z
  .object({
    action: z.literal('review_queue'),
    organizationId: z.uuid(),
    membershipId: z.uuid(),
    mode: z.enum(['pending', 'missing']),
    search: z
      .string()
      .trim()
      .max(80)
      .refine((s) => !/[\p{Cc}]/u.test(s)),
    category: z.union([category, z.literal('all')]),
    applicability: z.union([applicability, z.literal('all')]),
    after: z.uuid().optional(),
  })
  .strict();

export function queueResponse(query: z.infer<typeof queueQuery>) {
  return z
    .object({
      organizationId: z.literal(query.organizationId),
      membershipId: z.literal(query.membershipId),
      mode: z.literal(query.mode),
      validUntil: z.iso.datetime({ offset: true }),
      hasMore: z.boolean(),
      members: z
        .array(
          z
            .object({
              membershipId: z.uuid(),
              displayName: z.string().nullable(),
              applicability: applicability.nullable(),
              categories: z.array(category).min(1).max(6),
            })
            .strict(),
        )
        .max(25),
    })
    .strict()
    .refine(
      ({ members, hasMore }) =>
        (!hasMore || members.length === 25) &&
        members.every(
          (member, i) =>
            member.membershipId !== query.membershipId &&
            member.membershipId > (members[i - 1]?.membershipId ?? query.after ?? '') &&
            (query.applicability === 'all' || member.applicability === query.applicability) &&
            new Set(member.categories).size === member.categories.length &&
            member.categories.every((kind) => query.category === 'all' || query.category === kind),
        ),
    );
}

export type QueueQuery = Omit<z.infer<typeof queueQuery>, 'action'>;
export type QueuePage = z.infer<ReturnType<typeof queueResponse>>;

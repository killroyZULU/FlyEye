import { z } from 'zod';
import { queueQuery } from './queue.ts';
import { attachment } from './files.ts';
const scope = z.object({ organizationId: z.uuid(), membershipId: z.uuid() });
const day = z.iso.date();
const license = scope
  .extend({
    operationId: z.uuid(),
    licenseType: z.enum(['SPL', 'PPL', 'CPL', 'ATPL']),
    licenseNumber: z
      .string()
      .regex(/^[^\p{Cc}]+$/u)
      .trim()
      .min(1)
      .max(80),
    issueDate: day,
    expiryDate: day.nullable(),
    noExpiry: z.boolean(),
    filename: attachment.shape.filename.optional(),
    mime: z.literal('image/png').optional(),
    file: z.string().optional(),
    files: z.array(attachment).min(1).max(2).optional(),
  })
  .strict();
const dated = license.omit({ licenseType: true, licenseNumber: true });
const certificate = dated.extend({ category: z.enum(['medical', 'fi', 'gi']) });
const ntc = dated.extend({ category: z.literal('ntc') });
const elp = dated.extend({ category: z.literal('elp'), elpLevel: z.number().int().min(1).max(6) });
const withdrawal = scope
  .extend({
    category: z.enum(['elp', 'ntc', 'medical', 'fi', 'gi']).optional(),
    versionId: z.uuid(),
    operationId: z.uuid(),
  })
  .strict();
export const input = z.union([
  queueQuery,
  scope.extend({ action: z.literal('compare') }).strict(),
  scope
    .extend({
      action: z.literal('review_evidence'),
      pendingId: z.uuid(),
      versionId: z.uuid(),
      slot: z.number().int().min(0).max(1),
    })
    .strict(),
  scope.extend({ action: z.literal('declare_ntc'), operationId: z.uuid() }).strict(),
  scope.extend({ action: z.literal('declare_elp'), operationId: z.uuid() }).strict(),
  scope.extend({ action: z.literal('status') }).strict(),
  withdrawal.extend({ action: z.literal('withdraw') }),
  withdrawal.extend({ action: z.literal('withdraw_outcome') }),
  scope
    .extend({
      action: z.literal('evidence'),
      versionId: z.uuid(),
      slot: z.number().int().min(0).max(1).optional(),
    })
    .strict(),
  scope
    .extend({
      action: z.literal('reconcile'),
      category: z.enum(['elp', 'ntc', 'medical', 'fi', 'gi']).optional(),
      operationId: z.uuid(),
      expectedPendingId: z.uuid().optional(),
    })
    .strict(),
  certificate.extend({ action: z.literal('submit') }),
  certificate.extend({ action: z.literal('replace'), expectedPendingId: z.uuid() }),
  license.extend({ action: z.literal('submit') }),
  elp.extend({ action: z.literal('submit') }),
  ntc.extend({ action: z.literal('submit') }),
  ntc.extend({ action: z.literal('replace'), expectedPendingId: z.uuid() }),
  elp.extend({ action: z.literal('replace'), expectedPendingId: z.uuid() }),
  license.extend({ action: z.literal('replace'), expectedPendingId: z.uuid() }),
]);
export type Submission = Extract<z.infer<typeof input>, { action: 'submit' | 'replace' }>;

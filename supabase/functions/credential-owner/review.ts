import { z } from 'zod';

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
export const comparison = z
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

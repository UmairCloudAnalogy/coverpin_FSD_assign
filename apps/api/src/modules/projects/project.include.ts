import type { Prisma } from '@prisma/client';

/** Canonical relation set loaded whenever a project is mapped or scheduled. */
export const projectInclude = {
  city: true,
  permits: { include: { permit: true }, orderBy: [{ permit: { name: 'asc' } }] },
} satisfies Prisma.StoreProjectInclude;

export type ProjectWithRelations = Prisma.StoreProjectGetPayload<{
  include: typeof projectInclude;
}>;
export type ProjectPermitWithPermit = ProjectWithRelations['permits'][number];

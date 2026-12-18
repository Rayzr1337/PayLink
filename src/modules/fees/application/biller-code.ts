/**
 * Interim mapping from billerCode (e.g. 'ELECTROCO') to Biller.name in Prisma.
 * Biller currently has no `code` column in prisma/schema.prisma.
 * Replace when a canonical Biller.code column or mapping is introduced.
 */
export function codeToBillerName(_code: string): string {
  throw new Error('Not implemented');
}

import { z } from 'zod';

export const SECTORS = [
  'Banking',
  'PSP',
  'DCP / Digital Lending',
  'MFI',
  'InsurTech',
  'FinTech',
  'Enterprise',
] as const;

export type Sector = (typeof SECTORS)[number];
export const sectorSchema = z.enum(SECTORS);
export const SECTOR_NEEDS_REVIEW = 'Needs review' as const;

import { z } from "zod";

export const currencyCodeParamsSchema = z.strictObject({
  code: z.string().trim().length(3),
});

export const createCurrencySchema = z.strictObject({
  code: z.string().trim().length(3),
  name: z.string().trim().min(1).max(80),
  decimalPrecision: z.number().int().min(0).max(4).optional(),
  isActive: z.boolean().optional(),
});

export const updateCurrencySchema = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  decimalPrecision: z.number().int().min(0).max(4).optional(),
  isActive: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided",
});

export const listFxRatesQuerySchema = z.strictObject({
  currencyCode: z.string().trim().length(3).optional(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const createFxRateSchema = z.strictObject({
  currencyCode: z.string().trim().length(3),
  ratePerUsd: z.union([z.string(), z.number()]),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const applicableFxRateQuerySchema = z.strictObject({
  currencyCode: z.string().trim().length(3),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const convertCurrencySchema = z.strictObject({
  currencyCode: z.string().trim().length(3),
  amount: z.union([z.string(), z.number()]),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

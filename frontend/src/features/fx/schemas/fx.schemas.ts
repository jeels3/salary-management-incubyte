import { z } from "zod";

export const currencySchema = z.object({
  code: z.string().length(3),
  name: z.string(),
  decimalPrecision: z.number().int(),
  isActive: z.boolean(),
});

export const fxRateSchema = z.object({
  id: z.string().uuid(),
  currencyCode: z.string().length(3),
  ratePerUsd: z.string(),
  effectiveDate: z.string(),
  createdAt: z.string(),
});

export const applicableFxRateSchema = z.object({
  id: z.string().uuid().nullable(),
  currencyCode: z.string().length(3),
  ratePerUsd: z.string(),
  effectiveDate: z.string(),
  isIdentity: z.boolean(),
});

export const fxConversionResultSchema = z.object({
  conversionAvailable: z.boolean(),
  fxRateId: z.string().uuid().nullable(),
  appliedFxRate: z.string().nullable(),
  effectiveDate: z.string().nullable(),
  usdAmount: z.string().nullable(),
});

export const currencyListResponseSchema = z.object({ data: z.array(currencySchema) });
export const currencyResponseSchema = z.object({ data: currencySchema });
export const fxRateListResponseSchema = z.object({ data: z.array(fxRateSchema) });
export const fxRateResponseSchema = z.object({ data: fxRateSchema });
export const applicableFxRateResponseSchema = z.object({ data: applicableFxRateSchema.nullable() });
export const fxConversionResponseSchema = z.object({ data: fxConversionResultSchema });

const positiveRatePattern = /^\d+(?:\.\d{1,6})?$/;
const nonNegativeAmountPattern = /^\d+(?:\.\d{1,4})?$/;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const currencyCodePattern = /^[A-Za-z]{3}$/;

export const currencyFormSchema = z.object({
  code: z.string().trim().regex(currencyCodePattern, "Enter a 3-letter currency code."),
  name: z.string().trim().min(1, "Enter a currency name.").max(80, "Use 80 characters or fewer."),
  decimalPrecision: z.number().int().min(0, "Precision must be 0 to 4.").max(4, "Precision must be 0 to 4."),
  isActive: z.boolean(),
});

export const fxRateFormSchema = z.object({
  currencyCode: z.string().trim().regex(currencyCodePattern, "Select a currency."),
  ratePerUsd: z
    .string()
    .trim()
    .min(1, "Enter an FX rate.")
    .refine(
      (value) => positiveRatePattern.test(value) && Number(value) > 0,
      "FX rate must be greater than zero.",
    ),
  effectiveDate: z.string().trim().regex(isoDatePattern, "Enter an effective date in YYYY-MM-DD format."),
});

export const fxConvertFormSchema = z.object({
  currencyCode: z.string().trim().regex(currencyCodePattern, "Select a currency."),
  amount: z
    .string()
    .trim()
    .min(1, "Enter a local amount.")
    .refine(
      (value) => nonNegativeAmountPattern.test(value),
      "Enter a non-negative amount (up to 4 decimals).",
    ),
  asOf: z.string().trim().regex(isoDatePattern, "Enter an as-of date in YYYY-MM-DD format."),
});

export type Currency = z.infer<typeof currencySchema>;
export type FxRate = z.infer<typeof fxRateSchema>;
export type ApplicableFxRate = z.infer<typeof applicableFxRateSchema>;
export type FxConversionResult = z.infer<typeof fxConversionResultSchema>;
export type CurrencyFormValues = z.infer<typeof currencyFormSchema>;
export type FxRateFormValues = z.infer<typeof fxRateFormSchema>;
export type FxConvertFormValues = z.infer<typeof fxConvertFormSchema>;

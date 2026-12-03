import "dotenv/config";
import { createDatabase } from "../src/db.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";

export const SUPPORTED_CURRENCIES = [
  { code: "USD", name: "US Dollar", decimalPrecision: 2, isActive: true },
  { code: "INR", name: "Indian Rupee", decimalPrecision: 2, isActive: true },
  { code: "EUR", name: "Euro", decimalPrecision: 2, isActive: true },
  { code: "GBP", name: "British Pound", decimalPrecision: 2, isActive: true },
  { code: "SGD", name: "Singapore Dollar", decimalPrecision: 2, isActive: true },
  { code: "AED", name: "UAE Dirham", decimalPrecision: 2, isActive: true },
  { code: "JPY", name: "Japanese Yen", decimalPrecision: 0, isActive: true },
  { code: "KWD", name: "Kuwaiti Dinar", decimalPrecision: 3, isActive: true },
] as const;

export async function seedCurrencies(database: Pick<PrismaClient, "currency">): Promise<void> {
  for (const currency of SUPPORTED_CURRENCIES) {
    await database.currency.upsert({
      where: { code: currency.code },
      update: {
        name: currency.name,
        decimalPrecision: currency.decimalPrecision,
        isActive: currency.isActive,
      },
      create: currency,
    });
  }
}

const isCliEntry = process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js");
if (isCliEntry) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }
  const database = createDatabase(connectionString);
  try {
    await seedCurrencies(database);
    console.log(`Seeded ${SUPPORTED_CURRENCIES.length} currencies`);
  } finally {
    await database.$disconnect();
  }
}

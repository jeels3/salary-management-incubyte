import "dotenv/config";
import { createDatabase } from "../src/db.js";
import { seedCurrencies, seedDatabase, SUPPORTED_CURRENCIES } from "../src/seed/seed-database.js";

export { seedCurrencies, seedDatabase, SUPPORTED_CURRENCIES };

const isCliEntry = process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js");
if (isCliEntry) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }
  const database = createDatabase(connectionString);
  try {
    const result = await seedDatabase(database);
    if (result.seeded) {
      console.log(
        `Seeded ${result.employeeCount} employees and ${result.payrollRecordCount} payroll records across ${SUPPORTED_CURRENCIES.length} currencies`,
      );
    } else {
      console.log(
        `Database already seeded (${result.employeeCount} employees, ${result.payrollRecordCount} payroll records)`,
      );
    }
  } finally {
    await database.$disconnect();
  }
}

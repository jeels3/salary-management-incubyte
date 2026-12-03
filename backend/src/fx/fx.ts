import type { PrismaClient } from "../generated/prisma/client.js";
import { FxService } from "./application/fx.service.js";
import { PrismaFxRepository } from "./infrastructure/prisma-fx.repository.js";

export function createFxService(
  database: Pick<PrismaClient, "currency" | "fxRate">,
): FxService {
  return new FxService(new PrismaFxRepository(database));
}

import type { FastifyInstance } from "fastify";
import type { FxService } from "../application/fx.service.js";
import {
  applicableFxRateQuerySchema,
  convertCurrencySchema,
  createCurrencySchema,
  createFxRateSchema,
  currencyCodeParamsSchema,
  listFxRatesQuerySchema,
  updateCurrencySchema,
} from "./fx.schemas.js";

export function registerFxRoutes(app: FastifyInstance, service: FxService) {
  app.post("/currencies", async (incoming, reply) => {
    const body = createCurrencySchema.parse(incoming.body);
    const created = await service.createCurrency(body);
    return reply.status(201).send({ data: created });
  });

  app.patch("/currencies/:code", async (incoming) => {
    const { code } = currencyCodeParamsSchema.parse(incoming.params);
    const body = updateCurrencySchema.parse(incoming.body);
    const updated = await service.updateCurrency(code, body);
    return { data: updated };
  });

  app.get("/fx-rates", async (incoming) => {
    const query = listFxRatesQuerySchema.parse(incoming.query);
    const rates = await service.listRates(query);
    return { data: rates };
  });

  app.post("/fx-rates", async (incoming, reply) => {
    const body = createFxRateSchema.parse(incoming.body);
    const created = await service.createRate(body);
    return reply.status(201).send({ data: created });
  });

  app.get("/fx-rates/applicable", async (incoming) => {
    const query = applicableFxRateQuerySchema.parse(incoming.query);
    const rate = await service.getApplicableRate(query.currencyCode, query.asOf);
    return { data: rate };
  });

  app.post("/fx-rates/convert", async (incoming) => {
    const body = convertCurrencySchema.parse(incoming.body);
    const converted = await service.convertToUsd(body);
    return { data: converted };
  });
}

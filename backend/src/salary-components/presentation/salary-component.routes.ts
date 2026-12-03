import type { FastifyInstance } from "fastify";
import type { SalaryComponentService } from "../application/salary-component.service.js";
import {
  createSalaryComponentSchema,
  listCurrenciesQuerySchema,
  listSalaryComponentsQuerySchema,
  salaryComponentIdParamsSchema,
  updateSalaryComponentSchema,
} from "./salary-component.schemas.js";

export function registerSalaryComponentRoutes(app: FastifyInstance, service: SalaryComponentService) {
  app.get("/currencies", async (incoming) => {
    const query = listCurrenciesQuerySchema.parse(incoming.query);
    const currencies = await service.listCurrencies(query.includeInactive);
    return { data: currencies };
  });

  app.get("/salary-components", async (incoming) => {
    const query = listSalaryComponentsQuerySchema.parse(incoming.query);
    const components = await service.listComponents(query);
    return { data: components };
  });

  app.post("/salary-components", async (incoming, reply) => {
    const body = createSalaryComponentSchema.parse(incoming.body);
    const created = await service.createComponent(body);
    return reply.status(201).send({ data: created });
  });

  app.get("/salary-components/:id", async (incoming) => {
    const { id } = salaryComponentIdParamsSchema.parse(incoming.params);
    const component = await service.getComponentById(id);
    return { data: component };
  });

  app.patch("/salary-components/:id", async (incoming) => {
    const { id } = salaryComponentIdParamsSchema.parse(incoming.params);
    const body = updateSalaryComponentSchema.parse(incoming.body);
    const updated = await service.updateComponent(id, body);
    return { data: updated };
  });
}

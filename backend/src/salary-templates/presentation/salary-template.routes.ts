import type { FastifyInstance } from "fastify";
import type { SalaryTemplateService } from "../application/salary-template.service.js";
import {
  createSalaryTemplateSchema,
  listSalaryTemplatesQuerySchema,
  previewSalaryTemplateSchema,
  salaryTemplateIdParamsSchema,
  updateSalaryTemplateSchema,
} from "./salary-template.schemas.js";

export function registerSalaryTemplateRoutes(app: FastifyInstance, service: SalaryTemplateService) {
  app.get("/salary-templates", async (incoming) => {
    const query = listSalaryTemplatesQuerySchema.parse(incoming.query);
    const templates = await service.listTemplates(query);
    return { data: templates };
  });

  app.post("/salary-templates", async (incoming, reply) => {
    const body = createSalaryTemplateSchema.parse(incoming.body);
    const created = await service.createTemplate(body);
    return reply.status(201).send({ data: created });
  });

  app.post("/salary-templates/preview", async (incoming) => {
    const body = previewSalaryTemplateSchema.parse(incoming.body);
    const preview = await service.previewSalary(body);
    return { data: preview };
  });

  app.get("/salary-templates/:id", async (incoming) => {
    const { id } = salaryTemplateIdParamsSchema.parse(incoming.params);
    const template = await service.getTemplateById(id);
    return { data: template };
  });

  app.patch("/salary-templates/:id", async (incoming) => {
    const { id } = salaryTemplateIdParamsSchema.parse(incoming.params);
    const body = updateSalaryTemplateSchema.parse(incoming.body);
    const updated = await service.updateTemplate(id, body);
    return { data: updated };
  });
}

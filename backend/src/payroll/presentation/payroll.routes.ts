import type { FastifyInstance } from "fastify";
import type { PayrollService } from "../application/payroll.service.js";
import {
  bulkFinalizePayrollBodySchema,
  employeeNextSalaryParamSchema,
  generatePayrollBodySchema,
  listPayrollQuerySchema,
  payrollIdParamSchema,
  updatePayrollDraftBodySchema,
} from "./payroll.schemas.js";

export function registerPayrollRoutes(app: FastifyInstance, payroll: PayrollService) {
  app.get("/employees/:employeeId/next-salary", async (request, reply) => {
    const { employeeId } = employeeNextSalaryParamSchema.parse(request.params);
    const nextSalary = await payroll.getNextSalary(employeeId);
    return reply.status(200).send({ data: nextSalary });
  });

  app.get("/payroll", async (request, reply) => {
    const query = listPayrollQuerySchema.parse(request.query);
    const result = await payroll.list(query);
    return reply.status(200).send({ data: result });
  });

  app.get("/payroll/:id", async (request, reply) => {
    const { id } = payrollIdParamSchema.parse(request.params);
    const record = await payroll.getById(id);
    return reply.status(200).send({ data: record });
  });

  app.post("/payroll/generate", async (request, reply) => {
    const body = generatePayrollBodySchema.parse(request.body);
    const result = await payroll.generate(body);
    return reply.status(200).send({ data: result });
  });

  app.post("/payroll/finalize", async (request, reply) => {
    const body = bulkFinalizePayrollBodySchema.parse(request.body);
    const result = await payroll.bulkFinalize(body);
    return reply.status(200).send({ data: result });
  });

  app.patch("/payroll/:id", async (request, reply) => {
    const { id } = payrollIdParamSchema.parse(request.params);
    const body = updatePayrollDraftBodySchema.parse(request.body);
    const updated = await payroll.updateDraftPayday(id, body.paydayDay);
    return reply.status(200).send({ data: updated });
  });

  app.post("/payroll/:id/recalculate", async (request, reply) => {
    const { id } = payrollIdParamSchema.parse(request.params);
    const updated = await payroll.recalculateById(id);
    return reply.status(200).send({ data: updated });
  });

  app.post("/payroll/:id/finalize", async (request, reply) => {
    const { id } = payrollIdParamSchema.parse(request.params);
    const finalized = await payroll.finalizeById(id);
    return reply.status(200).send({ data: finalized });
  });
}

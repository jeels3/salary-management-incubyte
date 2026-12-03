import type { FastifyInstance } from "fastify";
import type { PayrollService } from "../application/payroll.service.js";
import {
  bulkFinalizePayrollBodySchema,
  employeeNextSalaryParamSchema,
  generatePayrollBodySchema,
  listPayrollQuerySchema,
  listUnpaidLeaveQuerySchema,
  payrollIdParamSchema,
  recordUnpaidLeaveDatesBodySchema,
  unpaidLeaveEmployeeParamSchema,
  unpaidLeaveEntryParamSchema,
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

  app.get("/unpaid-leaves", async (request, reply) => {
    const query = listUnpaidLeaveQuerySchema.parse(request.query);
    const result = await payroll.listUnpaidLeaves(query);
    return reply.status(200).send({ data: result });
  });

  app.get("/unpaid-leave-entries", async (request, reply) => {
    const query = listUnpaidLeaveQuerySchema.parse(request.query);
    const result = await payroll.listUnpaidLeaveEntries(query);
    return reply.status(200).send({ data: result });
  });

  app.post("/employees/:employeeId/unpaid-leaves", async (request, reply) => {
    const { employeeId } = unpaidLeaveEmployeeParamSchema.parse(request.params);
    const body = recordUnpaidLeaveDatesBodySchema.parse(request.body);
    const entries = await payroll.recordUnpaidLeaveDates({
      employeeId,
      startDate: body.startDate,
      endDate: body.endDate,
      leavePortion: body.leavePortion,
      reason: body.reason ?? null,
    });
    return reply.status(200).send({ data: entries });
  });

  app.delete("/employees/:employeeId/unpaid-leave-entries/:leaveDate", async (request, reply) => {
    const { employeeId, leaveDate } = unpaidLeaveEntryParamSchema.parse(request.params);
    await payroll.deleteUnpaidLeaveEntry(employeeId, leaveDate);
    return reply.status(200).send({ data: { deleted: true } });
  });
}

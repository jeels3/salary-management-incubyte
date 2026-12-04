import type { FastifyInstance, FastifyReply } from "fastify";
import type { PayrollService } from "../application/payroll.service.js";
import type { SalarySlipPdfDocument } from "../domain/payroll.types.js";
import {
  bulkFinalizePayrollBodySchema,
  employeeNextSalaryParamSchema,
  employeeSalarySlipParamSchema,
  generatePayrollBodySchema,
  listPayrollQuerySchema,
  listPayrollRunsQuerySchema,
  listUnpaidLeaveQuerySchema,
  payrollIdParamSchema,
  payrollRunIdParamSchema,
  recordUnpaidLeaveDatesBodySchema,
  unpaidLeaveEmployeeParamSchema,
  unpaidLeaveEntryParamSchema,
  updatePayrollDraftBodySchema,
} from "./payroll.schemas.js";

function sendSalarySlipPdf(reply: FastifyReply, document: SalarySlipPdfDocument) {
  return reply
    .status(200)
    .header("Content-Type", "application/pdf")
    .header("Content-Disposition", `attachment; filename="${document.filename}"`)
    .header("Cache-Control", "no-store")
    .send(document.content);
}

export function registerPayrollRoutes(app: FastifyInstance, payroll: PayrollService) {
  app.get("/employees/:employeeId/next-salary", async (request, reply) => {
    const { employeeId } = employeeNextSalaryParamSchema.parse(request.params);
    const nextSalary = await payroll.getNextSalary(employeeId);
    return reply.status(200).send({ data: nextSalary });
  });

  app.get("/employees/:employeeId/salary-slips/:periodYear/:periodMonth", async (request, reply) => {
    const { employeeId, periodYear, periodMonth } = employeeSalarySlipParamSchema.parse(request.params);
    const slip = await payroll.getSalarySlipByEmployeeAndPeriod(employeeId, periodYear, periodMonth);
    return reply.status(200).send({ data: slip });
  });

  app.get("/employees/:employeeId/salary-slips/:periodYear/:periodMonth/pdf", async (request, reply) => {
    const { employeeId, periodYear, periodMonth } = employeeSalarySlipParamSchema.parse(request.params);
    const document = await payroll.generateSalarySlipPdfByEmployeeAndPeriod(
      employeeId,
      periodYear,
      periodMonth,
    );
    return sendSalarySlipPdf(reply, document);
  });

  app.get("/payroll", async (request, reply) => {
    const query = listPayrollQuerySchema.parse(request.query);
    const result = await payroll.list(query);
    return reply.status(200).send({ data: result });
  });

  app.get("/payroll/runs", async (request, reply) => {
    const query = listPayrollRunsQuerySchema.parse(request.query);
    const result = await payroll.listRuns(query);
    return reply.status(200).send({ data: result });
  });

  app.get("/payroll/runs/:runId", async (request, reply) => {
    const { runId } = payrollRunIdParamSchema.parse(request.params);
    const run = await payroll.getRunById(runId);
    return reply.status(200).send({ data: run });
  });

  app.get("/payroll/:id", async (request, reply) => {
    const { id } = payrollIdParamSchema.parse(request.params);
    const record = await payroll.getById(id);
    return reply.status(200).send({ data: record });
  });

  app.get("/payroll/:id/salary-slip", async (request, reply) => {
    const { id } = payrollIdParamSchema.parse(request.params);
    const slip = await payroll.getSalarySlipByPayrollId(id);
    return reply.status(200).send({ data: slip });
  });

  app.get("/payroll/:id/salary-slip.pdf", async (request, reply) => {
    const { id } = payrollIdParamSchema.parse(request.params);
    const document = await payroll.generateSalarySlipPdfByPayrollId(id);
    return sendSalarySlipPdf(reply, document);
  });

  app.post("/payroll/generate", async (request, reply) => {
    const body = generatePayrollBodySchema.parse(request.body);
    const run = await payroll.startGeneration(body);
    return reply.status(202).send({ data: run });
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

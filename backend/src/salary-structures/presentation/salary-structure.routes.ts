import type { FastifyInstance } from "fastify";
import type { SalaryStructureService } from "../application/salary-structure.service.js";
import {
  applicableSalaryStructureQuerySchema,
  assignSalaryStructureSchema,
  employeeSalaryParamsSchema,
  listSalaryStructuresQuerySchema,
  salaryStructureIdParamsSchema,
  updateSalaryStructureSchema,
} from "./salary-structure.schemas.js";

export function registerSalaryStructureRoutes(app: FastifyInstance, service: SalaryStructureService) {
  app.get("/employees/:employeeId/salary-structures", async (incoming) => {
    const { employeeId } = employeeSalaryParamsSchema.parse(incoming.params);
    const query = listSalaryStructuresQuerySchema.parse(incoming.query);
    const structures = await service.listEmployeeStructures(employeeId, query);
    return { data: structures };
  });

  app.get("/employees/:employeeId/salary-structures/applicable", async (incoming) => {
    const { employeeId } = employeeSalaryParamsSchema.parse(incoming.params);
    const { asOf } = applicableSalaryStructureQuerySchema.parse(incoming.query);
    const structure = await service.getApplicableStructure(employeeId, asOf);
    return { data: structure };
  });

  app.post("/employees/:employeeId/salary-structures", async (incoming, reply) => {
    const { employeeId } = employeeSalaryParamsSchema.parse(incoming.params);
    const body = assignSalaryStructureSchema.parse(incoming.body);
    const created = await service.assignStructure(employeeId, body);
    return reply.status(201).send({ data: created });
  });

  app.get("/salary-structures/:id", async (incoming) => {
    const { id } = salaryStructureIdParamsSchema.parse(incoming.params);
    const structure = await service.getStructureById(id);
    return { data: structure };
  });

  app.patch("/salary-structures/:id", async (incoming) => {
    const { id } = salaryStructureIdParamsSchema.parse(incoming.params);
    const body = updateSalaryStructureSchema.parse(incoming.body);
    const updated = await service.updateStructure(id, body);
    return { data: updated };
  });
}

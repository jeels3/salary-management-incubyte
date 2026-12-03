import type { FastifyInstance } from "fastify";
import type { EmployeeService } from "../application/employee.service.js";
import {
  createEmployeeSchema,
  deactivateEmployeeSchema,
  employeeIdParamsSchema,
  listEmployeesQuerySchema,
  reactivateEmployeeSchema,
  updateEmployeeSchema,
} from "./employee.schemas.js";

export function registerEmployeeRoutes(app: FastifyInstance, service: EmployeeService) {
  app.get("/employees", async (incoming) => {
    const query = listEmployeesQuerySchema.parse(incoming.query);
    const result = await service.listEmployees(query);
    return { data: result };
  });

  app.post("/employees", async (incoming, reply) => {
    const body = createEmployeeSchema.parse(incoming.body);
    const created = await service.createEmployee(body);
    return reply.status(201).send({ data: created });
  });

  app.get("/employees/:id", async (incoming) => {
    const { id } = employeeIdParamsSchema.parse(incoming.params);
    const employee = await service.getEmployeeById(id);
    return { data: employee };
  });

  app.patch("/employees/:id", async (incoming) => {
    const { id } = employeeIdParamsSchema.parse(incoming.params);
    const body = updateEmployeeSchema.parse(incoming.body);
    const updated = await service.updateEmployee(id, body);
    return { data: updated };
  });

  app.post("/employees/:id/deactivate", async (incoming) => {
    const { id } = employeeIdParamsSchema.parse(incoming.params);
    const { lastWorkingDate } = deactivateEmployeeSchema.parse(incoming.body);
    const updated = await service.deactivateEmployee(id, lastWorkingDate);
    return { data: updated };
  });

  app.post("/employees/:id/reactivate", async (incoming) => {
    const { id } = employeeIdParamsSchema.parse(incoming.params);
    const { joiningDate } = reactivateEmployeeSchema.parse(incoming.body);
    const updated = await service.reactivateEmployee(id, joiningDate);
    return { data: updated };
  });
}

import { describe, expect, it } from "vitest";
import { EmployeeError } from "../../src/employees/domain/employee.errors.js";
import { createTestEmployeeService } from "../support/employees.js";

describe("EmployeeService - create", () => {
  it("creates an active employee with normalized identifiers and initial employment period (AC-01.1, BR-01..04)", async () => {
    const { service } = createTestEmployeeService();
    const created = await service.createEmployee({
      employeeCode: " emp-001 ",
      email: " Alice.Smith@Acme.Test ",
      fullName: " Alice Smith ",
      country: " India ",
      department: " Engineering ",
      jobTitle: " Senior Engineer ",
      employmentType: "FULL_TIME",
      joiningDate: "2026-04-16",
    });

    expect(created.id).toBeTruthy();
    expect(created.employeeCode).toBe("EMP-001");
    expect(created.email).toBe("alice.smith@acme.test");
    expect(created.fullName).toBe("Alice Smith");
    expect(created.country).toBe("India");
    expect(created.department).toBe("Engineering");
    expect(created.jobTitle).toBe("Senior Engineer");
    expect(created.employmentType).toBe("FULL_TIME");
    expect(created.status).toBe("ACTIVE");
    expect(created.joiningDate).toBe("2026-04-16");
    expect(created.lastWorkingDate).toBeNull();
    expect(created.employmentPeriods).toHaveLength(1);
    expect(created.employmentPeriods[0]).toMatchObject({
      startDate: "2026-04-16",
      endDate: null,
    });
  });

  it("rejects duplicate employee codes and emails case-insensitively (AC-01.2, AC-01.3, BR-01, BR-02)", async () => {
    const { service } = createTestEmployeeService();
    await service.createEmployee({
      employeeCode: "EMP-001",
      email: "alice@acme.test",
      fullName: "Alice Smith",
      country: "India",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-01",
    });

    await expect(
      service.createEmployee({
        employeeCode: " emp-001 ",
        email: "other@acme.test",
        fullName: "Bob Jones",
        country: "USA",
        department: "Product",
        jobTitle: "Manager",
        employmentType: "FULL_TIME",
        joiningDate: "2026-02-01",
      }),
    ).rejects.toMatchObject({ code: "EMPLOYEE_CODE_ALREADY_EXISTS" });

    await expect(
      service.createEmployee({
        employeeCode: "EMP-002",
        email: " ALICE@ACME.TEST ",
        fullName: "Bob Jones",
        country: "USA",
        department: "Product",
        jobTitle: "Manager",
        employmentType: "FULL_TIME",
        joiningDate: "2026-02-01",
      }),
    ).rejects.toMatchObject({ code: "EMPLOYEE_EMAIL_ALREADY_EXISTS" });
  });

  it("rejects blank fields, invalid email, and impossible calendar dates (AC-01.4, BR-03, BR-04)", async () => {
    const { service } = createTestEmployeeService();
    const valid = {
      employeeCode: "EMP-003",
      email: "carol@acme.test",
      fullName: "Carol White",
      country: "UK",
      department: "Finance",
      jobTitle: "Analyst",
      employmentType: "PART_TIME" as const,
      joiningDate: "2026-03-01",
    };

    await expect(service.createEmployee({ ...valid, fullName: "   " })).rejects.toBeInstanceOf(EmployeeError);
    await expect(service.createEmployee({ ...valid, email: "not-an-email" })).rejects.toMatchObject({
      code: "INVALID_EMPLOYEE_DATA",
    });
    await expect(service.createEmployee({ ...valid, joiningDate: "2026-02-30" })).rejects.toMatchObject({
      code: "INVALID_EMPLOYEE_DATA",
    });
  });

  it("retrieves an employee by id and updates profile fields while enforcing uniqueness (FR-01, BR-01..03)", async () => {
    const { service } = createTestEmployeeService();
    const first = await service.createEmployee({
      employeeCode: "EMP-010",
      email: "first@acme.test",
      fullName: "First Person",
      country: "India",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-10",
    });
    await service.createEmployee({
      employeeCode: "EMP-011",
      email: "second@acme.test",
      fullName: "Second Person",
      country: "India",
      department: "Finance",
      jobTitle: "Analyst",
      employmentType: "CONTRACT",
      joiningDate: "2026-02-01",
    });

    const fetched = await service.getEmployeeById(first.id);
    expect(fetched.email).toBe("first@acme.test");

    await expect(service.getEmployeeById("00000000-0000-4000-8000-999999999999")).rejects.toMatchObject({
      code: "EMPLOYEE_NOT_FOUND",
    });

    const updated = await service.updateEmployee(first.id, {
      department: " Platform ",
      jobTitle: " Lead Engineer ",
      email: " First.Updated@Acme.Test ",
    });
    expect(updated.department).toBe("Platform");
    expect(updated.jobTitle).toBe("Lead Engineer");
    expect(updated.email).toBe("first.updated@acme.test");

    await expect(service.updateEmployee(first.id, { email: "SECOND@ACME.TEST" })).rejects.toMatchObject({
      code: "EMPLOYEE_EMAIL_ALREADY_EXISTS",
    });
    await expect(service.updateEmployee(first.id, { employeeCode: "emp-011" })).rejects.toMatchObject({
      code: "EMPLOYEE_CODE_ALREADY_EXISTS",
    });
  });

  it("deactivates with lastWorkingDate, preserves history, and reactivates with a new employment period (AC-01.5, AC-01.7, AC-01.8, BR-05..07, BR-54, PD-10)", async () => {
    const { service } = createTestEmployeeService();
    const created = await service.createEmployee({
      employeeCode: "EMP-020",
      email: "dana@acme.test",
      fullName: "Dana Lee",
      country: "Singapore",
      department: "Operations",
      jobTitle: "Lead",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-15",
    });

    await expect(service.deactivateEmployee(created.id, "2026-01-14")).rejects.toMatchObject({
      code: "INVALID_LAST_WORKING_DATE",
    });

    const deactivated = await service.deactivateEmployee(created.id, "2026-04-15");
    expect(deactivated.status).toBe("INACTIVE");
    expect(deactivated.joiningDate).toBe("2026-01-15");
    expect(deactivated.lastWorkingDate).toBe("2026-04-15");
    expect(deactivated.employmentPeriods).toHaveLength(1);
    expect(deactivated.employmentPeriods[0]).toMatchObject({
      startDate: "2026-01-15",
      endDate: "2026-04-15",
    });

    await expect(service.deactivateEmployee(created.id, "2026-04-20")).rejects.toMatchObject({
      code: "EMPLOYEE_ALREADY_INACTIVE",
    });

    await expect(service.reactivateEmployee(created.id, "2026-04-15")).rejects.toMatchObject({
      code: "INVALID_REACTIVATION_DATE",
    });

    const reactivated = await service.reactivateEmployee(created.id, "2026-06-01");
    expect(reactivated.status).toBe("ACTIVE");
    expect(reactivated.joiningDate).toBe("2026-06-01");
    expect(reactivated.lastWorkingDate).toBeNull();
    expect(reactivated.employmentPeriods).toHaveLength(2);
    expect(reactivated.employmentPeriods[0]).toMatchObject({
      startDate: "2026-01-15",
      endDate: "2026-04-15",
    });
    expect(reactivated.employmentPeriods[1]).toMatchObject({
      startDate: "2026-06-01",
      endDate: null,
    });

    await expect(service.reactivateEmployee(created.id, "2026-07-01")).rejects.toMatchObject({
      code: "EMPLOYEE_ALREADY_ACTIVE",
    });
  });
});

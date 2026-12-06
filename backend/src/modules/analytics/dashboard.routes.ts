import { Router } from "express";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";

const router = Router();

router.get("/overview", requireAuth, requirePermission("dashboard:read"), async (_request, response) => {
  const [
    employeeCount,
    activeEmployeeCount,
    inactiveEmployeeCount,
    exitedEmployeeCount,
    onRoleCount,
    offRoleCount,
    activeUserCount,
    userCount,
    roleCount,
    permissionCount,
    genderGroups,
    departments
  ] = await Promise.all([
    prisma.employee.count(),
    prisma.employee.count({ where: { employmentStatus: "ACTIVE" } }),
    prisma.employee.count({ where: { employmentStatus: { in: ["INACTIVE", "EXITED"] } } }),
    prisma.employee.count({ where: { employmentStatus: "EXITED" } }),
    prisma.employee.count({ where: { employmentCategory: "ON_ROLE", employmentStatus: "ACTIVE" } }),
    prisma.employee.count({ where: { employmentCategory: "OFF_ROLE", employmentStatus: "ACTIVE" } }),
    prisma.user.count({ where: { status: "ACTIVE" } }),
    prisma.user.count(),
    prisma.role.count(),
    prisma.permission.count(),
    prisma.employee.groupBy({
      by: ["gender"],
      where: { employmentStatus: "ACTIVE" },
      _count: { _all: true }
    }),
    prisma.department.findMany({
      select: {
        id: true,
        name: true,
        _count: { select: { employees: { where: { employmentStatus: "ACTIVE" } } } }
      },
      orderBy: { name: "asc" }
    })
  ]);

  response.setHeader("Cache-Control", "no-store");
  response.json({
    data: {
      generatedAt: new Date().toISOString(),
      summary: {
        employeeCount,
        activeEmployeeCount,
        inactiveEmployeeCount,
        exitedEmployeeCount,
        onRoleCount,
        offRoleCount,
        activeUserCount,
        userCount,
        roleCount,
        permissionCount
      },
      genderDistribution: genderGroups.map(({ gender, _count }) => ({
        gender,
        count: _count._all
      })),
      departmentDistribution: departments.map((department) => ({
        departmentId: department.id,
        department: department.name,
        count: department._count.employees
      })).filter(({ count }) => count > 0)
    }
  });
});

export default router;

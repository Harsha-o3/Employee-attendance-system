import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { parseBody } from "../../utils/validation";

const router = Router();
const joiningStatusSchema = z.enum([
  "JOINED",
  "JOINED_AND_LEFT",
  "YET_TO_JOIN",
  "WILL_NOT_JOIN",
  "OTHER"
]);
const querySchema = z.object({
  search: z.string().trim().max(100).default(""),
  joiningStatus: joiningStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25)
});

router.use(requireAuth);

router.get("/candidates/summary", requirePermission("recruitment:read"), async (_request, response) => {
  const [total, needsReview, statusCounts] = await Promise.all([
    prisma.recruitmentCandidate.count(),
    prisma.recruitmentCandidate.count({ where: { reviewNotes: { not: null } } }),
    prisma.recruitmentCandidate.groupBy({
      by: ["joiningStatus"],
      _count: { _all: true }
    })
  ]);
  response.json({
    data: {
      total,
      needsReview,
      byJoiningStatus: Object.fromEntries(
        statusCounts.map(({ joiningStatus, _count }) => [joiningStatus, _count._all])
      )
    }
  });
});

router.get("/candidates", requirePermission("recruitment:read"), async (request, response) => {
  const query = parseBody(querySchema, request.query);
  const where = {
    ...(query.joiningStatus ? { joiningStatus: query.joiningStatus } : {}),
    ...(query.search
      ? {
          OR: [
            { fullName: { contains: query.search } },
            { qualification: { contains: query.search } },
            { department: { contains: query.search } },
            { location: { contains: query.search } },
            { interviewer: { contains: query.search } },
            { selectionCategory: { contains: query.search } }
          ]
        }
      : {})
  };
  const [total, candidates] = await prisma.$transaction([
    prisma.recruitmentCandidate.count({ where }),
    prisma.recruitmentCandidate.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            employmentStatus: true,
            employmentCategory: true
          }
        }
      },
      orderBy: { sourceSerial: "asc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    })
  ]);

  response.json({
    data: {
      items: candidates,
      meta: { page: query.page, pageSize: query.pageSize, total }
    }
  });
});

export default router;

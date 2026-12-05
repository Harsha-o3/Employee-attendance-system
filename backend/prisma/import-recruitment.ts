import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { z } from "zod";
import { prisma } from "../src/config/database";

const sourceRowSchema = z.object({
  sourceSerial: z.number().int().positive(),
  sourceMarker: z.string().nullable(),
  fullName: z.string().trim().min(1).max(160),
  gender: z.string().nullable(),
  qualification: z.string().nullable(),
  experience: z.string().nullable(),
  educationStatus: z.string().nullable(),
  passOutYear: z.string().nullable(),
  age: z.string().nullable(),
  location: z.string().nullable(),
  interviewer: z.string().nullable(),
  selectionCategory: z.string().nullable(),
  interviewRemarks: z.string().nullable(),
  designation: z.string().nullable(),
  interviewDate: z.string().nullable(),
  interviewLocation: z.string().nullable(),
  department: z.string().nullable(),
  section: z.string().nullable(),
  joiningStatus: z.string().nullable(),
  dateOfJoining: z.string().nullable(),
  dateOfLeaving: z.string().nullable(),
  employmentClassification: z.string().nullable()
});

type SourceRow = z.infer<typeof sourceRowSchema>;
type JoiningStatus = "JOINED" | "JOINED_AND_LEFT" | "YET_TO_JOIN" | "WILL_NOT_JOIN" | "OTHER";

function nullableText(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed || null;
}

function parseDate(value: string | null, sourceSerial: number, field: string): Date | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`Source row ${sourceSerial} has an invalid ${field}.`);
  }
  return date;
}

function dateValue(value: Date | null): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

function normalizedJoiningStatus(value: string | null): JoiningStatus {
  switch (value?.trim().toLowerCase().replace(/\s+/g, " ")) {
    case "joined": return "JOINED";
    case "joined & left": return "JOINED_AND_LEFT";
    case "yet to join": return "YET_TO_JOIN";
    case "will not join": return "WILL_NOT_JOIN";
    default: return "OTHER";
  }
}

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function employeeCategory(): "OFF_ROLE" {
  return "OFF_ROLE";
}

async function main(): Promise<void> {
  let parsedInput: unknown;
  if (process.argv[2] === "--from-database") {
    const candidates = await prisma.recruitmentCandidate.findMany({
      orderBy: { sourceSerial: "asc" }
    });
    parsedInput = candidates.map((candidate) => ({
      sourceSerial: candidate.sourceSerial,
      sourceMarker: candidate.sourceMarker,
      fullName: candidate.fullName,
      gender: candidate.gender,
      qualification: candidate.qualification,
      experience: candidate.experience,
      educationStatus: candidate.educationStatus,
      passOutYear: candidate.passOutYear,
      age: candidate.age,
      location: candidate.location,
      interviewer: candidate.interviewer,
      selectionCategory: candidate.selectionCategory,
      interviewRemarks: candidate.interviewRemarks,
      designation: candidate.designation,
      interviewDate: dateValue(candidate.interviewDate),
      interviewLocation: candidate.interviewLocation,
      department: candidate.department,
      section: candidate.section,
      joiningStatus: candidate.sourceJoiningStatus ?? candidate.joiningStatus,
      dateOfJoining: dateValue(candidate.dateOfJoining),
      dateOfLeaving: dateValue(candidate.dateOfLeaving),
      employmentClassification: candidate.employmentClassification
    }));
  } else {
    const inputPath = process.argv[2];
    if (!inputPath) throw new Error("Provide the recruitment workbook path or --from-database.");
    const parsedOutput = execFileSync(
      process.env.PYTHON_EXECUTABLE || "python",
      [resolve("prisma/parse-recruitment-xlsx.py"), resolve(inputPath)],
      { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
    );
    parsedInput = JSON.parse(parsedOutput);
  }
  const rows = z.array(sourceRowSchema).min(1).parse(parsedInput);
  const serials = new Set<number>();
  for (const row of rows) {
    if (serials.has(row.sourceSerial)) throw new Error(`Duplicate source S.No ${row.sourceSerial}.`);
    serials.add(row.sourceSerial);
    parseDate(row.interviewDate, row.sourceSerial, "interview date");
    parseDate(row.dateOfJoining, row.sourceSerial, "joining date");
    parseDate(row.dateOfLeaving, row.sourceSerial, "leaving date");
  }

  const nameCounts = new Map<string, number>();
  for (const row of rows) {
    const key = normalizedName(row.fullName);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  const result = await prisma.$transaction(async (transaction) => {
    const departmentIds = new Map<string, string>();
    let candidatesCreated = 0;
    let employeesCreated = 0;
    let employeesLinked = 0;
    let heldJoined = 0;
    let heldExits = 0;

    for (const row of rows) {
      const joiningStatus = normalizedJoiningStatus(row.joiningStatus);
      const interviewDate = parseDate(row.interviewDate, row.sourceSerial, "interview date");
      const dateOfJoining = parseDate(row.dateOfJoining, row.sourceSerial, "joining date");
      const dateOfLeaving = parseDate(row.dateOfLeaving, row.sourceSerial, "leaving date");
      const notes: string[] = [];

      if ((nameCounts.get(normalizedName(row.fullName)) ?? 0) > 1) {
        notes.push("Possible duplicate name; source rows are kept separate until identity is confirmed.");
      }
      if (joiningStatus === "JOINED" && !dateOfJoining) {
        notes.push("Marked Joined but joining date is missing; employee profile held for review.");
        heldJoined++;
      }
      if (joiningStatus === "JOINED_AND_LEFT" && (!dateOfJoining || !dateOfLeaving)) {
        notes.push("Marked Joined & Left but joining or leaving date is missing; employee profile held for review.");
        heldExits++;
      }
      if (dateOfJoining && interviewDate && dateOfJoining < interviewDate) {
        notes.push("Joining date precedes interview date; verify source dates.");
      }
      if (dateOfJoining && dateOfLeaving && dateOfLeaving < dateOfJoining) {
        notes.push("Leaving date precedes joining date; verify source dates.");
      }
      if (joiningStatus === "OTHER") {
        notes.push("Joining status was not recognized; verify source value.");
      }

      const existingCandidate = await transaction.recruitmentCandidate.findUnique({
        where: { sourceSerial: row.sourceSerial },
        select: { id: true, employeeId: true }
      });
      let employeeId = existingCandidate?.employeeId ?? null;
      const isConfirmedJoiner = joiningStatus === "JOINED" || joiningStatus === "JOINED_AND_LEFT";
      const hasValidGender = ["male", "female"].includes(row.gender?.trim().toLowerCase() ?? "");
      const hasCompleteEmploymentDates = !!dateOfJoining && (
        joiningStatus === "JOINED" ||
        (joiningStatus === "JOINED_AND_LEFT" && !!dateOfLeaving && dateOfLeaving >= dateOfJoining)
      );
      const canCreateEmployee = isConfirmedJoiner && hasCompleteEmploymentDates && hasValidGender;

      if (isConfirmedJoiner && hasCompleteEmploymentDates && !hasValidGender) {
        notes.push("Gender is missing or unsupported; employee profile held for review.");
        if (joiningStatus === "JOINED") heldJoined++;
        else heldExits++;
      }

      if (canCreateEmployee && !employeeId) {
        const employeeCode = `REC-${String(row.sourceSerial).padStart(3, "0")}`;
        const existingEmployee = await transaction.employee.findUnique({
          where: { employeeCode },
          select: { id: true, fullName: true, dateOfJoining: true }
        });
        if (existingEmployee) {
          if (
            normalizedName(existingEmployee.fullName) !== normalizedName(row.fullName) ||
            existingEmployee.dateOfJoining?.toISOString().slice(0, 10) !== dateOfJoining?.toISOString().slice(0, 10)
          ) {
            throw new Error(`Employee code ${employeeCode} is already assigned to a different profile.`);
          }
        }

        const departmentName = nullableText(row.department);
        let departmentId: string | null = null;
        if (departmentName) {
          departmentId = departmentIds.get(departmentName) ?? null;
          if (!departmentId) {
            const department = await transaction.department.upsert({
              where: { name: departmentName },
              update: {},
              create: { name: departmentName },
              select: { id: true }
            });
            departmentId = department.id;
            departmentIds.set(departmentName, department.id);
          }
        }
        const employeeData = {
          employeeCode,
          fullName: row.fullName.trim(),
          gender: row.gender?.trim().toLowerCase() === "female" ? "FEMALE" as const : "MALE" as const,
          age: nullableText(row.age),
          qualification: nullableText(row.qualification),
          experience: nullableText(row.experience),
          passOutYear: nullableText(row.passOutYear),
          location: nullableText(row.location),
          designation: nullableText(row.designation),
          section: nullableText(row.section),
          joiningStatus,
          employmentCategory: employeeCategory(),
          employmentStatus: joiningStatus === "JOINED_AND_LEFT" ? "EXITED" as const : "ACTIVE" as const,
          dateOfJoining,
          dateOfLeaving,
          departmentId
        };
        if (existingEmployee) {
          await transaction.employee.update({
            where: { id: existingEmployee.id },
            data: employeeData
          });
          employeeId = existingEmployee.id;
        } else {
          const employee = await transaction.employee.create({
            data: employeeData,
            select: { id: true }
          });
          employeeId = employee.id;
          employeesCreated++;
        }

        if (joiningStatus === "JOINED_AND_LEFT" && dateOfLeaving) {
          const existingExit = await transaction.employeeExit.findFirst({
            where: { employeeId },
            orderBy: [{ exitDate: "desc" }, { recordedAt: "desc" }]
          });
          const exitData = {
            exitDate: dateOfLeaving,
            reason: "Not provided in source workbook",
            notes: "The recruitment record is marked Joined & Left; no exit reason was provided."
          };
          if (existingExit) {
            await transaction.employeeExit.update({ where: { id: existingExit.id }, data: exitData });
          } else {
            await transaction.employeeExit.create({ data: { employeeId, ...exitData } });
          }
        }
      }
      if (employeeId) employeesLinked++;

      const candidateData = {
        sourceMarker: nullableText(row.sourceMarker),
        fullName: row.fullName.trim(),
        gender: nullableText(row.gender),
        qualification: nullableText(row.qualification),
        experience: nullableText(row.experience),
        educationStatus: nullableText(row.educationStatus),
        passOutYear: nullableText(row.passOutYear),
        age: nullableText(row.age),
        location: nullableText(row.location),
        interviewer: nullableText(row.interviewer),
        selectionCategory: nullableText(row.selectionCategory),
        interviewRemarks: nullableText(row.interviewRemarks),
        designation: nullableText(row.designation),
        interviewDate,
        interviewLocation: nullableText(row.interviewLocation),
        department: nullableText(row.department),
        section: nullableText(row.section),
        joiningStatus,
        sourceJoiningStatus: nullableText(row.joiningStatus),
        dateOfJoining,
        dateOfLeaving,
        employmentClassification: nullableText(row.employmentClassification),
        reviewNotes: notes.length ? notes.join("\n") : null,
        employeeId
      };

      if (existingCandidate) {
        await transaction.recruitmentCandidate.update({
          where: { sourceSerial: row.sourceSerial },
          data: candidateData
        });
      } else {
        await transaction.recruitmentCandidate.create({
          data: { sourceSerial: row.sourceSerial, ...candidateData }
        });
        candidatesCreated++;
      }
    }

    return { candidatesCreated, employeesCreated, employeesLinked, heldJoined, heldExits };
  }, { maxWait: 10_000, timeout: 120_000 });

  const statuses = rows.reduce<Record<string, number>>((counts, row) => {
    const status = normalizedJoiningStatus(row.joiningStatus);
    counts[status] = (counts[status] ?? 0) + 1;
    return counts;
  }, {});
  const duplicateNameRows = [...nameCounts.values()]
    .filter((count) => count > 1)
    .reduce((total, count) => total + count, 0);
  const linkedCandidates = await prisma.recruitmentCandidate.findMany({
    where: {
      joiningStatus: { in: ["JOINED", "JOINED_AND_LEFT"] },
      employeeId: { not: null }
    },
    include: {
      employee: {
        include: {
          department: { select: { name: true } },
          exitHistory: { select: { id: true } }
        }
      }
    }
  });
  const sourceFieldMismatches = linkedCandidates.filter(({ employee, ...candidate }) => {
    if (!employee) return true;
    const gender = candidate.gender?.trim().toLowerCase() === "female" ? "FEMALE" : "MALE";
    return employee.employeeCode !== `REC-${String(candidate.sourceSerial).padStart(3, "0")}` ||
      employee.fullName !== candidate.fullName.trim() ||
      employee.gender !== gender ||
      employee.age !== nullableText(candidate.age) ||
      employee.qualification !== nullableText(candidate.qualification) ||
      employee.experience !== nullableText(candidate.experience) ||
      employee.passOutYear !== nullableText(candidate.passOutYear) ||
      employee.location !== nullableText(candidate.location) ||
      employee.designation !== nullableText(candidate.designation) ||
      employee.section !== nullableText(candidate.section) ||
      employee.joiningStatus !== candidate.joiningStatus ||
      employee.employmentCategory !== "OFF_ROLE" ||
      employee.employmentStatus !== (candidate.joiningStatus === "JOINED_AND_LEFT" ? "EXITED" : "ACTIVE") ||
      dateValue(employee.dateOfJoining) !== dateValue(candidate.dateOfJoining) ||
      dateValue(employee.dateOfLeaving) !== dateValue(candidate.dateOfLeaving) ||
      (employee.department?.name ?? null) !== nullableText(candidate.department);
  }).length;
  const exitedProfiles = linkedCandidates.filter(({ employee }) => employee?.employmentStatus === "EXITED");
  const exitedWithoutHistory = exitedProfiles.filter(({ employee }) => !employee?.exitHistory.length).length;
  if (sourceFieldMismatches > 0 || exitedWithoutHistory > 0) {
    throw new Error(`Employee import verification failed: ${sourceFieldMismatches} mismatches, ${exitedWithoutHistory} exits without history.`);
  }
  console.info(JSON.stringify({
    sourceRows: rows.length,
    statuses,
    ...result,
    verifiedEmployeeProfiles: linkedCandidates.length,
    verifiedActiveProfiles: linkedCandidates.length - exitedProfiles.length,
    verifiedExitedProfiles: exitedProfiles.length,
    sourceFieldMismatches,
    exitedWithoutHistory,
    possibleDuplicateNameGroups: [...nameCounts.values()].filter((count) => count > 1).length,
    possibleDuplicateNameRows: duplicateNameRows
  }, null, 2));
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown import error.";
    console.error(`Recruitment import failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

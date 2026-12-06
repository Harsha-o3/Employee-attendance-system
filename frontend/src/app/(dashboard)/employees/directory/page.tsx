import { EmployeeDirectory } from "../../../../components/employees/employee-directory";
import type { EmploymentCategory, EmploymentStatus, Gender } from "../../../../types/employees";

type EmployeeDirectoryPageProps = {
  searchParams: Promise<{
    departmentId?: string | string[];
    category?: string | string[];
    status?: string | string[];
    gender?: string | string[];
  }>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseStatus(value: string | undefined): EmploymentStatus | "ALL" | undefined {
  switch (value) {
    case "ACTIVE":
    case "INACTIVE":
    case "EXITED":
    case "ALL":
      return value;
    default:
      return undefined;
  }
}

function parseGender(value: string | undefined): Gender | "ALL" | undefined {
  switch (value) {
    case "MALE":
    case "FEMALE":
    case "OTHER":
    case "PREFER_NOT_TO_DISCLOSE":
    case "ALL":
      return value;
    default:
      return undefined;
  }
}

function parseCategory(value: string | undefined): EmploymentCategory | undefined {
  switch (value) {
    case "ON_ROLE":
    case "OFF_ROLE":
      return value;
    default:
      return undefined;
  }
}

export default async function EmployeeDirectoryPage({ searchParams }: EmployeeDirectoryPageProps) {
  const params = await searchParams;
  const departmentId = firstValue(params.departmentId);
  const category = parseCategory(firstValue(params.category));
  const status = parseStatus(firstValue(params.status));
  const gender = parseGender(firstValue(params.gender));

  return (
    <EmployeeDirectory
      departmentId={departmentId}
      category={category}
      status={status}
      gender={gender}
      title={departmentId ? "Employees by department" : category ? `${category === "ON_ROLE" ? "On-Role" : "Off-Role"} employees` : "Employee directory"}
      description={departmentId
        ? "Active employee records in the selected department."
        : gender
          ? "Active employees filtered by gender."
          : category
            ? `Active ${category === "ON_ROLE" ? "On-Role" : "Off-Role"} employee records.`
          : status === "EXITED"
            ? "Employee records marked as exited."
            : status === "ALL"
              ? "All employee profiles in the system."
              : "Search and manage employee records."}
    />
  );
}

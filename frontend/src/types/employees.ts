export type Gender = "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_DISCLOSE";
export type EmploymentCategory = "ON_ROLE" | "OFF_ROLE";
export type EmploymentStatus = "ACTIVE" | "INACTIVE" | "EXITED";
export type EmployeeJoiningStatus = "JOINED" | "JOINED_AND_LEFT";

export type DepartmentOption = { id: string; name: string };

export type EmployeeExit = {
  id: string;
  exitDate: string;
  reason: string;
  notes: string | null;
  recordedAt: string;
};

export type Employee = {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string | null;
  phoneNumber: string | null;
  gender: Gender;
  age: string | null;
  qualification: string | null;
  experience: string | null;
  passOutYear: string | null;
  location: string | null;
  designation: string | null;
  section: string | null;
  joiningStatus: EmployeeJoiningStatus;
  employmentCategory: EmploymentCategory;
  employmentStatus: EmploymentStatus;
  dateOfJoining: string | null;
  dateOfLeaving: string | null;
  contractEndDate: string | null;
  departmentId: string | null;
  department: DepartmentOption | null;
  createdAt: string;
  updatedAt: string;
  exitHistory?: EmployeeExit[];
};

export type EmployeeFormValues = {
  employeeCode: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  gender: Gender;
  age: string;
  qualification: string;
  experience: string;
  passOutYear: string;
  location: string;
  designation: string;
  section: string;
  employmentCategory: EmploymentCategory;
  dateOfJoining: string;
  contractEndDate: string;
  departmentId: string;
};

export type EmployeePage<T> = {
  items: T[];
  meta: { page: number; pageSize: number; total: number };
};

export function getEmployeeFormValues(employee?: Employee): EmployeeFormValues {
  return {
    employeeCode: employee?.employeeCode ?? "",
    fullName: employee?.fullName ?? "",
    email: employee?.email ?? "",
    phoneNumber: employee?.phoneNumber ?? "",
    gender: employee?.gender ?? "PREFER_NOT_TO_DISCLOSE",
    age: employee?.age ?? "",
    qualification: employee?.qualification ?? "",
    experience: employee?.experience ?? "",
    passOutYear: employee?.passOutYear ?? "",
    location: employee?.location ?? "",
    designation: employee?.designation ?? "",
    section: employee?.section ?? "",
    employmentCategory: employee?.employmentCategory ?? "ON_ROLE",
    dateOfJoining: employee?.dateOfJoining?.slice(0, 10) ?? "",
    contractEndDate: employee?.contractEndDate?.slice(0, 10) ?? "",
    departmentId: employee?.departmentId ?? ""
  };
}

export function formatCategory(category: EmploymentCategory): string {
  return category === "ON_ROLE" ? "On-Role" : "Off-Role";
}

export function formatGender(gender: Gender): string {
  return {
    MALE: "Male",
    FEMALE: "Female",
    OTHER: "Other",
    PREFER_NOT_TO_DISCLOSE: "Prefer not to disclose"
  }[gender];
}

export function formatJoiningStatus(status: EmployeeJoiningStatus): string {
  return status === "JOINED_AND_LEFT" ? "Joined & left" : "Joined";
}

export function formatStatus(status: EmploymentStatus): string {
  return {
    ACTIVE: "Active",
    INACTIVE: "Inactive",
    EXITED: "Exited"
  }[status];
}

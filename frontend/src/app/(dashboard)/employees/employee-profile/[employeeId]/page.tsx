"use client";

import { useParams } from "next/navigation";
import { EmployeeProfile } from "../../../../../components/employees/employee-profile";

export default function EmployeeProfilePage() {
  const params = useParams<{ employeeId: string }>();
  return <EmployeeProfile employeeId={params.employeeId} />;
}

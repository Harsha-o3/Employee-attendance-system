ALTER TABLE `employees`
  ADD COLUMN `monthly_base_salary` DECIMAL(12, 2) NULL;

CREATE TABLE `payroll_policies` (
  `id` VARCHAR(191) NOT NULL DEFAULT 'default',
  `count_half_day_as_lop` BOOLEAN NOT NULL DEFAULT TRUE,
  `count_late_as_lop` BOOLEAN NOT NULL DEFAULT TRUE,
  `late_deduction_days` DOUBLE NOT NULL DEFAULT 0.25,
  `standard_workday_hours` DOUBLE NOT NULL DEFAULT 8,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

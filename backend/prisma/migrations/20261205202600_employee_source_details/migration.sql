ALTER TABLE `employees`
    ADD COLUMN `age` VARCHAR(20) NULL,
    ADD COLUMN `qualification` VARCHAR(255) NULL,
    ADD COLUMN `experience` VARCHAR(80) NULL,
    ADD COLUMN `pass_out_year` VARCHAR(20) NULL,
    ADD COLUMN `location` VARCHAR(160) NULL,
    ADD COLUMN `designation` VARCHAR(100) NULL,
    ADD COLUMN `section` VARCHAR(120) NULL,
    ADD COLUMN `joining_status` VARCHAR(40) NOT NULL DEFAULT 'JOINED',
    ADD COLUMN `date_of_leaving` DATE NULL;

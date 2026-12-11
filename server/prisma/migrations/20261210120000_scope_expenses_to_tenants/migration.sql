ALTER TABLE `Expense`
  ADD COLUMN `tenantId` VARCHAR(191) NULL,
  ADD INDEX `Expense_tenantId_idx`(`tenantId`);

UPDATE `Expense` AS expense
JOIN `Project` AS project ON project.`id` = expense.`projectId`
SET expense.`tenantId` = project.`tenantId`;

ALTER TABLE `Expense`
  ADD CONSTRAINT `Expense_tenantId_fkey`
  FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

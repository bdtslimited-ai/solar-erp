ALTER TABLE `User`
  ADD COLUMN `policyVersion` VARCHAR(40) NULL,
  ADD COLUMN `policyAcceptedAt` DATETIME(3) NULL,
  ADD COLUMN `termsVersion` VARCHAR(40) NULL,
  ADD COLUMN `termsAcceptedAt` DATETIME(3) NULL;

ALTER TABLE `ServiceTicket`
  ADD COLUMN `privacyAcknowledgedAt` DATETIME(3) NULL;

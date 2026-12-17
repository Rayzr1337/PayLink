-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'AGENT', 'SUPPORT', 'ADMIN');

-- CreateEnum
CREATE TYPE "VerificationLevel" AS ENUM ('BASIC', 'VERIFIED');

-- CreateEnum
CREATE TYPE "PaymentChannel" AS ENUM ('APP', 'AGENT_TERMINAL');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('INITIATED', 'FUNDS_HELD', 'SENT_TO_BILLER', 'UNKNOWN', 'FAILED', 'COMPLETED', 'REJECTED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('TOP_UP', 'HOLD', 'HOLD_RELEASE', 'CHARGE', 'FEE_INCOME', 'COMMISSION', 'REFUND');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('SMS', 'EMAIL', 'PUSH');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'SENT', 'UNDELIVERED');

-- CreateEnum
CREATE TYPE "FeeRuleType" AS ENUM ('FIXED', 'PERCENTAGE', 'TIERED', 'PROMOTION');

-- CreateTable
CREATE TABLE "User" (
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "blockedUntilUtc" TIMESTAMPTZ(6),
    "role" "UserRole" NOT NULL,
    "verificationLevel" "VerificationLevel" NOT NULL DEFAULT 'BASIC',

    CONSTRAINT "User_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Wallet" (
    "walletId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("walletId")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "ledgerEntryId" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "paymentId" UUID,
    "type" "LedgerEntryType" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("ledgerEntryId")
);

-- CreateTable
CREATE TABLE "Biller" (
    "billerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Biller_pkey" PRIMARY KEY ("billerId")
);

-- CreateTable
CREATE TABLE "BillerService" (
    "billerServiceId" UUID NOT NULL,
    "billerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "requiredInputFields" JSONB NOT NULL,
    "minAmount" DECIMAL(18,2) NOT NULL,
    "maxAmount" DECIMAL(18,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "BillerService_pkey" PRIMARY KEY ("billerServiceId")
);

-- CreateTable
CREATE TABLE "Payment" (
    "paymentId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "agentUserId" UUID,
    "billerServiceId" UUID NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "channel" "PaymentChannel" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'INITIATED',
    "customerInputs" JSONB NOT NULL,
    "billAmount" DECIMAL(18,2) NOT NULL,
    "serviceFee" DECIMAL(18,2) NOT NULL,
    "totalAmount" DECIMAL(18,2) NOT NULL,
    "failureReason" TEXT,
    "createdAtUtc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("paymentId")
);

-- CreateTable
CREATE TABLE "PaymentStatusHistory" (
    "paymentStatusHistoryId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "changedAtUtc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentStatusHistory_pkey" PRIMARY KEY ("paymentStatusHistoryId")
);

-- CreateTable
CREATE TABLE "FeeRule" (
    "feeRuleId" UUID NOT NULL,
    "billerId" UUID,
    "billerServiceId" UUID,
    "type" "FeeRuleType" NOT NULL,
    "value" DECIMAL(18,2) NOT NULL,
    "minFee" DECIMAL(18,2) NOT NULL,
    "startAtUtc" TIMESTAMPTZ(6) NOT NULL,
    "endAtUtc" TIMESTAMPTZ(6),

    CONSTRAINT "FeeRule_pkey" PRIMARY KEY ("feeRuleId")
);

-- CreateTable
CREATE TABLE "FeeTier" (
    "feeTierId" UUID NOT NULL,
    "feeRuleId" UUID NOT NULL,
    "upToAmount" DECIMAL(18,2),
    "fee" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "FeeTier_pkey" PRIMARY KEY ("feeTierId")
);

-- CreateTable
CREATE TABLE "LimitConfig" (
    "limitConfigId" UUID NOT NULL,
    "verificationLevel" "VerificationLevel" NOT NULL,
    "dailyLimit" DECIMAL(18,2) NOT NULL,
    "minSinglePayment" DECIMAL(18,2) NOT NULL,
    "maxSinglePayment" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "LimitConfig_pkey" PRIMARY KEY ("limitConfigId")
);

-- CreateTable
CREATE TABLE "Commission" (
    "commissionId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "agentUserId" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "Commission_pkey" PRIMARY KEY ("commissionId")
);

-- CreateTable
CREATE TABLE "Notification" (
    "notificationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "createdAtUtc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("notificationId")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "auditLogId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "ledgerEntryId" UUID,
    "whenUtc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "what" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("auditLogId")
);

-- CreateTable
CREATE TABLE "SettlementRecord" (
    "settlementRecordId" UUID NOT NULL,
    "billerId" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "paymentId" UUID,
    "externalReference" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "settledAtUtc" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SettlementRecord_pkey" PRIMARY KEY ("settlementRecordId")
);

-- CreateTable
CREATE TABLE "ReconciliationReport" (
    "reportId" UUID NOT NULL,
    "billerId" UUID NOT NULL,
    "reportDateUtc" TIMESTAMPTZ(6) NOT NULL,
    "createdAtUtc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReconciliationReport_pkey" PRIMARY KEY ("reportId")
);

-- CreateTable
CREATE TABLE "ReconciliationDifference" (
    "differenceId" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "settlementRecordId" UUID,
    "paymentId" UUID,
    "differenceType" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "details" TEXT NOT NULL,

    CONSTRAINT "ReconciliationDifference_pkey" PRIMARY KEY ("differenceId")
);

-- Enforce invariants that are not expressible in the Prisma schema.
ALTER TABLE "FeeRule" ADD CONSTRAINT "FeeRule_scope_check" CHECK (
    ("billerId" IS NOT NULL AND "billerServiceId" IS NULL)
    OR ("billerId" IS NULL AND "billerServiceId" IS NOT NULL)
);
ALTER TABLE "FeeRule" ADD CONSTRAINT "FeeRule_date_range_check" CHECK (
    "endAtUtc" IS NULL OR "endAtUtc" > "startAtUtc"
);

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE UNIQUE INDEX "Wallet_userId_key" ON "Wallet"("userId");

-- CreateIndex
CREATE INDEX "LedgerEntry_walletId_createdAtUtc_idx" ON "LedgerEntry"("walletId", "createdAtUtc");

-- CreateIndex
CREATE INDEX "LedgerEntry_paymentId_idx" ON "LedgerEntry"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_paymentId_type_key" ON "LedgerEntry"("paymentId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "Biller_name_key" ON "Biller"("name");

-- CreateIndex
CREATE INDEX "BillerService_billerId_active_idx" ON "BillerService"("billerId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "BillerService_billerId_name_key" ON "BillerService"("billerId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");

-- CreateIndex
CREATE INDEX "Payment_userId_createdAtUtc_idx" ON "Payment"("userId", "createdAtUtc");

-- CreateIndex
CREATE INDEX "Payment_agentUserId_createdAtUtc_idx" ON "Payment"("agentUserId", "createdAtUtc");

-- CreateIndex
CREATE INDEX "Payment_billerServiceId_createdAtUtc_idx" ON "Payment"("billerServiceId", "createdAtUtc");

-- CreateIndex
CREATE INDEX "Payment_status_createdAtUtc_idx" ON "Payment"("status", "createdAtUtc");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_userId_idempotencyKey_key" ON "Payment"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentStatusHistory_paymentId_changedAtUtc_idx" ON "PaymentStatusHistory"("paymentId", "changedAtUtc");

-- CreateIndex
CREATE INDEX "FeeRule_billerId_startAtUtc_endAtUtc_idx" ON "FeeRule"("billerId", "startAtUtc", "endAtUtc");

-- CreateIndex
CREATE INDEX "FeeRule_billerServiceId_startAtUtc_endAtUtc_idx" ON "FeeRule"("billerServiceId", "startAtUtc", "endAtUtc");

-- CreateIndex
CREATE INDEX "FeeTier_feeRuleId_upToAmount_idx" ON "FeeTier"("feeRuleId", "upToAmount");

-- CreateIndex
CREATE UNIQUE INDEX "LimitConfig_verificationLevel_key" ON "LimitConfig"("verificationLevel");

-- CreateIndex
CREATE UNIQUE INDEX "Commission_paymentId_key" ON "Commission"("paymentId");

-- CreateIndex
CREATE INDEX "Commission_agentUserId_idx" ON "Commission"("agentUserId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAtUtc_idx" ON "Notification"("userId", "createdAtUtc");

-- CreateIndex
CREATE INDEX "Notification_paymentId_idx" ON "Notification"("paymentId");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_whenUtc_idx" ON "AuditLog"("actorUserId", "whenUtc");

-- CreateIndex
CREATE INDEX "AuditLog_ledgerEntryId_idx" ON "AuditLog"("ledgerEntryId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "SettlementRecord_billerId_settledAtUtc_idx" ON "SettlementRecord"("billerId", "settledAtUtc");

-- CreateIndex
CREATE INDEX "SettlementRecord_reportId_idx" ON "SettlementRecord"("reportId");

-- CreateIndex
CREATE INDEX "SettlementRecord_paymentId_idx" ON "SettlementRecord"("paymentId");

-- CreateIndex
CREATE INDEX "SettlementRecord_externalReference_idx" ON "SettlementRecord"("externalReference");

-- CreateIndex
CREATE INDEX "ReconciliationReport_billerId_reportDateUtc_idx" ON "ReconciliationReport"("billerId", "reportDateUtc");

-- CreateIndex
CREATE INDEX "ReconciliationDifference_reportId_idx" ON "ReconciliationDifference"("reportId");

-- CreateIndex
CREATE INDEX "ReconciliationDifference_settlementRecordId_idx" ON "ReconciliationDifference"("settlementRecordId");

-- CreateIndex
CREATE INDEX "ReconciliationDifference_paymentId_idx" ON "ReconciliationDifference"("paymentId");

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("walletId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillerService" ADD CONSTRAINT "BillerService_billerId_fkey" FOREIGN KEY ("billerId") REFERENCES "Biller"("billerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_agentUserId_fkey" FOREIGN KEY ("agentUserId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_billerServiceId_fkey" FOREIGN KEY ("billerServiceId") REFERENCES "BillerService"("billerServiceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentStatusHistory" ADD CONSTRAINT "PaymentStatusHistory_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeRule" ADD CONSTRAINT "FeeRule_billerId_fkey" FOREIGN KEY ("billerId") REFERENCES "Biller"("billerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeRule" ADD CONSTRAINT "FeeRule_billerServiceId_fkey" FOREIGN KEY ("billerServiceId") REFERENCES "BillerService"("billerServiceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeTier" ADD CONSTRAINT "FeeTier_feeRuleId_fkey" FOREIGN KEY ("feeRuleId") REFERENCES "FeeRule"("feeRuleId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_agentUserId_fkey" FOREIGN KEY ("agentUserId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_ledgerEntryId_fkey" FOREIGN KEY ("ledgerEntryId") REFERENCES "LedgerEntry"("ledgerEntryId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementRecord" ADD CONSTRAINT "SettlementRecord_billerId_fkey" FOREIGN KEY ("billerId") REFERENCES "Biller"("billerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementRecord" ADD CONSTRAINT "SettlementRecord_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "ReconciliationReport"("reportId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementRecord" ADD CONSTRAINT "SettlementRecord_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationReport" ADD CONSTRAINT "ReconciliationReport_billerId_fkey" FOREIGN KEY ("billerId") REFERENCES "Biller"("billerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationDifference" ADD CONSTRAINT "ReconciliationDifference_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "ReconciliationReport"("reportId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationDifference" ADD CONSTRAINT "ReconciliationDifference_settlementRecordId_fkey" FOREIGN KEY ("settlementRecordId") REFERENCES "SettlementRecord"("settlementRecordId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationDifference" ADD CONSTRAINT "ReconciliationDifference_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;

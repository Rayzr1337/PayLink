CREATE TYPE "RefundRequestStatus" AS ENUM ('REQUESTED', 'APPROVED');

CREATE TABLE "RefundRequest" (
    "refundRequestId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "requestedByUserId" UUID NOT NULL,
    "approvedByUserId" UUID,
    "reason" TEXT NOT NULL,
    "status" "RefundRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedAtUtc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAtUtc" TIMESTAMPTZ(6),

    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("refundRequestId")
);

CREATE UNIQUE INDEX "RefundRequest_paymentId_key" ON "RefundRequest"("paymentId");
CREATE INDEX "RefundRequest_status_requestedAtUtc_idx" ON "RefundRequest"("status", "requestedAtUtc");

ALTER TABLE "RefundRequest"
    ADD CONSTRAINT "RefundRequest_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("paymentId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundRequest"
    ADD CONSTRAINT "RefundRequest_requestedByUserId_fkey"
    FOREIGN KEY ("requestedByUserId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RefundRequest"
    ADD CONSTRAINT "RefundRequest_approvedByUserId_fkey"
    FOREIGN KEY ("approvedByUserId") REFERENCES "User"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

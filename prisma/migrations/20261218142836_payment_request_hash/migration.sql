/*
  Warnings:

  - Added the required column `billerCode` to the `Payment` table without a default value. This is not possible if the table is not empty.
  - Added the required column `requestHash` to the `Payment` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "billerCode" TEXT NOT NULL,
ADD COLUMN     "billerReference" TEXT,
ADD COLUMN     "requestHash" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "ImportedKey" (
    "key" TEXT NOT NULL,
    "leadId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportedKey_pkey" PRIMARY KEY ("key")
);


ALTER TABLE "ImportedKey" ENABLE ROW LEVEL SECURITY;

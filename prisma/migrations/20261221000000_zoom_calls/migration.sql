-- CreateTable
CREATE TABLE "Call" (
    "id" SERIAL NOT NULL,
    "zoomCallId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "result" TEXT,
    "fromNumber" TEXT,
    "fromName" TEXT,
    "toNumber" TEXT,
    "toName" TEXT,
    "externalNumber" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "duration" INTEGER NOT NULL DEFAULT 0,
    "recordingId" TEXT,
    "recordingUrl" TEXT,
    "userId" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'zoom_sync',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Call_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Call_zoomCallId_key" ON "Call"("zoomCallId");

-- CreateIndex
CREATE INDEX "Call_externalNumber_idx" ON "Call"("externalNumber");

-- CreateIndex
CREATE INDEX "Call_startedAt_idx" ON "Call"("startedAt");

-- CreateIndex
CREATE INDEX "Call_userId_idx" ON "Call"("userId");

-- AddForeignKey
ALTER TABLE "Call" ADD CONSTRAINT "Call_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Same as 20261218000000_enable_rls: block Supabase Data API access; the app connects as the table owner.
ALTER TABLE "Call" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AppSetting" ENABLE ROW LEVEL SECURITY;

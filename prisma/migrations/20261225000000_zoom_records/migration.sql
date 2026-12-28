-- Copy of Zoom Phone data, one row per Zoom item
CREATE TABLE "ZoomRecord" (
    "kind" TEXT NOT NULL,
    "zoomId" TEXT NOT NULL,
    "parentId" TEXT,
    "happenedAt" TIMESTAMP(3),
    "data" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZoomRecord_pkey" PRIMARY KEY ("kind", "zoomId")
);

CREATE INDEX "ZoomRecord_kind_happenedAt_idx" ON "ZoomRecord"("kind", "happenedAt");
CREATE INDEX "ZoomRecord_parentId_idx" ON "ZoomRecord"("parentId");

-- Holds customer texts and transcripts: closed to Supabase's public API
ALTER TABLE "ZoomRecord" ENABLE ROW LEVEL SECURITY;

-- A Zoom login that allowed the CRM to text from its own number
CREATE TABLE "ZoomConnection" (
    "zoomUserId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "broken" BOOLEAN NOT NULL DEFAULT false,
    "connectedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ZoomConnection_pkey" PRIMARY KEY ("zoomUserId")
);

-- Holds Zoom tokens: closed to Supabase's public API
ALTER TABLE "ZoomConnection" ENABLE ROW LEVEL SECURITY;

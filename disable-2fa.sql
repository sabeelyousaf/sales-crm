-- Disable 2FA for admin@gmail.com
UPDATE "User" 
SET "twoFactorEnabled" = false, "twoFactorSecret" = null 
WHERE "email" = 'admin@gmail.com';

-- Verify the update
SELECT id, email, "twoFactorEnabled", "twoFactorSecret" 
FROM "User" 
WHERE "email" = 'admin@gmail.com';

-- Staff Login screen: lets a School Admin view an employee's TEMPORARY password until the employee sets their own.
-- The value is stored ENCRYPTED (AES-GCM, key from config TempPasswords:EncryptionKey), never as plain text, and the API sets it back to NULL
-- as soon as the person changes their password. Safe to re-run. Run BEFORE starting an API build that maps the column.
ALTER TABLE public.tb_users ADD COLUMN IF NOT EXISTS temp_password_enc TEXT NULL;

DROP INDEX IF EXISTS public.idx_users_affiliate_code;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_affiliate_code ON public.users (affiliate_code) WHERE affiliate_code IS NOT NULL;

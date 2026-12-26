-- This function is invoked by the ensure_rls event trigger, not by client RPCs.
-- Remove default PUBLIC execution so it cannot be called by API roles.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

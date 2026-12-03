CREATE OR REPLACE FUNCTION public.get_affiliate_overview() RETURNS TABLE(affiliate_user_id character, total_referrals bigint, volume numeric)
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
SELECT u.id                            AS affiliate_user_id,
       COALESCE(ar.count_referrals, 0) AS total_referrals,
       COALESCE(ord.volume, 0)         AS volume
FROM users u
       LEFT JOIN (SELECT affiliate_user_id, COUNT(*) AS count_referrals
                  FROM affiliate_referrals
                  GROUP BY affiliate_user_id) ar ON ar.affiliate_user_id = u.id
       LEFT JOIN (SELECT affiliate_user_id,
                         SUM(maker_amount) AS volume
                  FROM orders
                  WHERE affiliate_user_id IS NOT NULL
                  GROUP BY affiliate_user_id) ord ON ord.affiliate_user_id = u.id
WHERE ar.count_referrals IS NOT NULL
   OR ord.volume IS NOT NULL
ORDER BY COALESCE(ord.volume, 0) DESC;
$$;

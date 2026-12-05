-- ДІАГНОСТИКА ПОМИЛКИ create_wallet_invite / gen_random_bytes
-- Виконай у Supabase SQL Editor. Запит нічого не змінює.

-- 1. Де встановлено pgcrypto та чи доступна gen_random_bytes?
select e.extname, n.nspname as extension_schema, e.extversion
from pg_extension e
join pg_namespace n on n.oid = e.extnamespace
where e.extname = 'pgcrypto';

select n.nspname as function_schema, p.proname, pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname = 'gen_random_bytes';

-- 2. Покажи точне визначення RPC-функції, яку викликає застосунок.
select n.nspname as function_schema, p.proname, pg_get_function_identity_arguments(p.oid) as arguments, pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname = 'create_wallet_invite';

-- Надішли результати цих трьох запитів. Після перевірки підготуємо точну
-- CREATE OR REPLACE FUNCTION міграцію з правильною схемою pgcrypto,
-- не змінюючи логіку доступу, термін дії та одноразовість запрошень.

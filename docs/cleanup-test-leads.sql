-- Remove all TEST data made while building the chatbot and lead forms.
-- Run in Supabase -> SQL Editor before going live. Safe to run more than once.
-- It only touches the lead, lead_activity and chat_session tables.

begin;

-- Test leads: name starts with TEST, or phone 9999999999
create temp table _test_leads on commit drop as
  select id from lead where name ilike 'TEST%' or phone = '9999999999';

delete from lead_activity where lead_id in (select id from _test_leads);

delete from chat_session
 where lead_id in (select id from _test_leads)
    or answers::text ilike '%9999999999%'
    or answers::text ilike '%"TEST%';

delete from lead where id in (select id from _test_leads);

-- Chats that never reached a phone number, from before launch.
-- Change the date to your launch day.
delete from chat_session where lead_id is null and created_at < '2026-12-20';

commit;

-- Check: both numbers should be 0
select (select count(*) from lead where name ilike 'TEST%' or phone = '9999999999') as test_leads,
       (select count(*) from chat_session where answers::text ilike '%9999999999%') as test_chats;

update public.profiles p
set role = 'provider',
    full_name = coalesce(p.full_name, u.raw_user_meta_data->>'full_name'),
    specialty = u.raw_user_meta_data->>'specialty',
    clinic = u.raw_user_meta_data->>'clinic',
    prc_number = u.raw_user_meta_data->>'prc_number'
from auth.users u
where u.id = p.id and u.email = 'janahsoriano.test@gmail.com';

select id, email, role, user_code, full_name from public.profiles where email = 'janahsoriano.test@gmail.com';

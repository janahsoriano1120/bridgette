alter table kid_notes add column if not exists source text default 'self';
update kid_notes set source = 'share_link' where doctor ilike '%Angelica Santos%' and (source is null or source = 'self');

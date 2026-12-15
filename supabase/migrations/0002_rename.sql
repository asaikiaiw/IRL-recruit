-- Renames the platform. Only touches the old default, so a name chosen in Settings is kept.
alter table app_settings alter column org_name set default 'Instawork Recruit';
update app_settings set org_name = 'Instawork Recruit' where org_name = 'TalentBridge';

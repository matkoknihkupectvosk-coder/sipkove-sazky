-- Motivy s plakáty. Fotky nejsou v kódu na GitHubu, dostane je jen přihlášený host nebo správce.
create table private.posters (
  theme text not null, kind text not null check (kind in ('main','left','right')),
  data text not null, primary key (theme, kind)
);
alter table private.matches add column theme text check (theme in ('bratri'));

create function public.get_poster(p_token text, p_theme text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then perform private.guest(p_token); end if;
  return (select jsonb_object_agg(kind, data) from private.posters where theme = p_theme);
end $$;
revoke execute on function public.get_poster(text, text) from public;
grant execute on function public.get_poster(text, text) to anon, authenticated;

create function public.admin_theme(p_match uuid, p_theme text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if p_theme is not null and (select count(*) from private.players where match_id = p_match) <> 2 then raise exception 'Plakát Souboj bratrů je pro dva hráče.'; end if;
  update private.matches set theme = p_theme where id = p_match;
  if not found then raise exception 'Hra už neexistuje.'; end if;
  perform private.bump();
end $$;
revoke execute on function public.admin_theme(uuid, text) from public, anon;
grant execute on function public.admin_theme(uuid, text) to authenticated;

-- stav hry nově posílá i motiv
do $$ declare d text; begin
  d := pg_get_functiondef('public.get_state(text,bigint)'::regprocedure);
  if position('''fee'', m.fee,' in d) = 0 then raise exception 'neznama verze get_state'; end if;
  execute replace(d, '''fee'', m.fee,', '''fee'', m.fee, ''theme'', m.theme,');
end $$;

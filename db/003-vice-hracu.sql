-- host může vsadit na víc hráčů v jedné hře
do $$ declare d text; n text; begin
  d := pg_get_functiondef('public.bet_winner(text,uuid,integer)'::regprocedure);
  n := regexp_replace(d, '  if exists \(select 1 from private\.bets where match_id = p\.match_id.*?Už jste vsadili na jiného hráče\.''; end if;\n', '');
  if n = d then raise exception 'neznama verze bet_winner'; end if;
  execute n;
end $$;

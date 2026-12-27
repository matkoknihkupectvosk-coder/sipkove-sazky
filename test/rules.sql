\set QUIET 1
do $$
declare a text; b text; c text; m uuid; p uuid[]; f uuid; s jsonb; r uuid; z text;
  procedure_ok int := 0;
begin
  a := public.join_game('Eva')->>'token'; b := public.join_game('Honza')->>'token'; c := public.join_game('Babi')->>'token';
  begin perform public.join_game('eva'); raise exception 'X'; exception when others then assert sqlerrm like 'Tuhle přezdívku%', sqlerrm; end;
  begin perform public.admin_create_match('',401,10,0,array['A','B'],array[]::text[]); raise exception 'X'; exception when others then assert sqlerrm like 'Tohle může%', sqlerrm; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  begin perform public.admin_reset(); raise exception 'X'; exception when others then assert sqlerrm like 'Tohle může%', sqlerrm; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  m := public.admin_create_match('',401,10,0,array['Petr','Pavel','Ota'],array['Padne střed?','Spadne šipka?']);
  select array_agg(id order by pos) into p from private.players where match_id=m;
  select id into r from private.props where match_id=m and pos=1;
  perform public.bet_winner(a,p[1],500); perform public.bet_winner(b,p[2],300);
  begin perform public.bet_winner(a,p[2],100); raise exception 'X'; exception when others then assert sqlerrm like 'Už jste%', sqlerrm; end;
  begin perform public.bet_winner(a,p[1],501); raise exception 'X'; exception when others then assert sqlerrm like 'Na tuhle%', sqlerrm; end;
  begin perform public.bet_winner(a,p[1],-50); raise exception 'X'; exception when others then assert sqlerrm like 'Nejmenší%', sqlerrm; end;
  begin perform public.bet_combo(b,m,jsonb_build_array('{"k":"duration","v":"under"}'::jsonb,'{"k":"duration","v":"over"}'::jsonb),100); raise exception 'X'; exception when others then assert sqlerrm like 'Stejný%', sqlerrm; end;
  begin perform public.bet_combo(b,m,'[{"k":"duration"},{"k":"prop"}]',100); raise exception 'X'; exception when others then assert sqlerrm like 'Neplatný%', sqlerrm; end;
  perform public.bet_combo(b,m,jsonb_build_array(jsonb_build_object('k','winner','v',p[1]),'{"k":"duration","v":"under"}'::jsonb,jsonb_build_object('k','prop','id',r,'v','yes')),100);
  perform public.bet_prophet(a,m,300); perform public.bet_prophet(b,m,480); perform public.bet_prophet(c,m,480);
  perform public.admin_start(m);
  begin perform public.bet_winner(c,p[1],100); raise exception 'X'; exception when others then assert sqlerrm like 'Sázky na%', sqlerrm; end;
  perform public.admin_flash(m,'Trefí střed?',20); select id into f from private.flashes;
  perform public.bet_flash(a,f,'yes',100); perform public.bet_flash(b,f,'no',200);
  begin perform public.bet_flash(a,f,'yes',100); raise exception 'X'; exception when others then assert sqlerrm like 'Na tuhle bles%', sqlerrm; end;
  perform public.admin_flash_resolve(f,'yes'); -- 100*400/150=266
  assert (select credits from private.guests where name='Eva')=1000-500-50-100+266;
  perform public.admin_prop(r,true);
  perform public.admin_finish(m,p[1],500);
  -- Eva: 500*(300+800)/600=916 ; Honza kombo 2.7*1.8*1.8=8.7 -> 870(8.748→8.7), prorok 350/2=175
  assert (select credits from private.guests where name='Eva')=616+916, (select credits::text from private.guests where name='Eva');
  assert (select credits from private.guests where name='Honza')=1000-300-100-50-200+870+175, (select credits::text from private.guests where name='Honza');
  assert (select credits from private.guests where name='Babi')=950+175;
  -- zrušení vrací vše
  m := public.admin_create_match('X',301,5,10,array['A','B'],array[]::text[]);
  select array_agg(id order by pos) into p from private.players where match_id=m;
  perform public.bet_winner(c,p[1],1120); 
  perform public.rescue_spin(c); perform public.rescue_done(c);
  begin perform public.rescue_done(c); raise exception 'X'; exception when others then assert sqlerrm like 'Nejdřív roz%', sqlerrm; end;
  perform public.admin_cancel(m);
  assert (select credits from private.guests where name='Babi') between 1275 and 1525;
  s := public.get_state(a,0); assert jsonb_array_length(s->'matches')=2 and s->'me'->>'name'='Eva' and (s->>'admin')::bool;
  assert public.get_state(a,(s->>'v')::bigint)->>'same'='true';
  -- podíl kasina 10 %: 2 hráči, 500 na A a 500 na B → 500*1200*0,9/600 = 900
  m := public.admin_create_match('Y',301,5,10,array['A','B'],array[]::text[]);
  select array_agg(id order by pos) into p from private.players where match_id=m;
  update private.guests set credits=1000;
  perform public.bet_winner(a,p[1],500); perform public.bet_winner(b,p[2],500); perform public.bet_prophet(c,m,60);
  perform public.admin_start(m); perform public.admin_finish(m,p[1]);
  assert (select credits from private.guests where name='Eva')=1400;
  assert (select credits from private.guests where name='Babi')=950+245;
  assert (public.get_state(a,0)->>'casino')::int=105, public.get_state(a,0)->>'casino';
  perform public.admin_reset(); assert (select sum(credits) from private.guests)=3000;
  raise notice 'VŠE V POŘÁDKU';
  delete from private.guests;
end $$;
set role anon; do $$ begin perform private.is_admin(); raise 'X'; exception when insufficient_privilege then raise notice 'private zavřené'; end $$;
do $$ begin perform public.admin_reset(); raise 'X'; exception when insufficient_privilege then raise notice 'admin zavřený'; end $$;
select public.get_state();

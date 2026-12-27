-- Šipkové sázky: všechna pravidla běží v databázi, prohlížeč jen volá funkce.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.config (admin_email text primary key);
create table private.tick (id int primary key default 1 check (id = 1), v bigint not null default 1);
insert into private.tick default values;

create table private.guests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 20),
  token_hash text not null unique,
  credits int not null default 1000 check (credits >= 0),
  rescue jsonb,
  rescue_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index guests_name on private.guests (lower(name));

create table private.matches (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  points int not null default 301 check (points between 2 and 10001),
  limit_min int not null default 10 check (limit_min between 1 and 240),
  fee int not null default 10 check (fee between 0 and 30), -- procento pro kasino
  status text not null default 'open' check (status in ('open','live','finished','cancelled')),
  winner uuid,
  started_at timestamptz,
  ended_at timestamptz,
  secs int,
  created_at timestamptz not null default now()
);
create table private.players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references private.matches on delete cascade,
  pos int not null,
  name text not null check (char_length(name) between 1 and 24),
  unique (match_id, pos)
);
create table private.props (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references private.matches on delete cascade,
  pos int not null,
  question text not null check (char_length(question) between 1 and 80),
  result boolean
);
create table private.flashes (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references private.matches on delete cascade,
  question text not null check (char_length(question) between 1 and 100),
  ends_at timestamptz not null,
  result text check (result in ('yes','no','void')),
  created_at timestamptz not null default now()
);
create index props_match on private.props (match_id);
create index flashes_match on private.flashes (match_id);
create table private.bets (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references private.matches on delete cascade,
  guest_id uuid not null references private.guests on delete cascade,
  flash_id uuid references private.flashes on delete cascade,
  kind text not null check (kind in ('winner','flash','combo','prophet')),
  amount int not null check (amount > 0),
  pick jsonb not null,
  label text not null,
  odds numeric,
  status text not null default 'open' check (status in ('open','won','lost','void')),
  payout int not null default 0,
  created_at timestamptz not null default now()
);
create index bets_match on private.bets (match_id, kind, status);
create index bets_guest on private.bets (guest_id, created_at desc);
create index bets_flash on private.bets (flash_id);
create unique index one_combo on private.bets (match_id, guest_id) where kind = 'combo';
create unique index one_prophet on private.bets (match_id, guest_id) where kind = 'prophet';
create unique index one_flash on private.bets (flash_id, guest_id) where kind = 'flash';

-- ---------- pomocné ----------
create function private.lock() returns void language sql set search_path = '' as
$$ select pg_catalog.pg_advisory_xact_lock(301) $$;
create function private.bump() returns void language sql set search_path = '' as
$$ update private.tick set v = v + 1 where id = 1 $$;

create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u join private.config c on lower(u.email) = lower(c.admin_email)
                 where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;
create function private.need_admin() returns void language plpgsql set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Tohle může jen správce.'; end if;
  perform private.lock();
end $$;

create function private.guest(p_token text) returns uuid language plpgsql stable set search_path = '' as $$
declare g uuid;
begin
  select id into g from private.guests where token_hash = encode(sha256(convert_to(coalesce(p_token,''),'UTF8')),'hex');
  if g is null then raise exception 'Hosta neznáme. Přihlaste se znovu přezdívkou.'; end if;
  return g;
end $$;

create function private.take(p_guest uuid, p_amount int) returns void language plpgsql set search_path = '' as $$
begin
  if p_amount is null or p_amount < 10 then raise exception 'Nejmenší sázka je 10 kreditů.'; end if;
  update private.guests set credits = credits - p_amount where id = p_guest and credits >= p_amount;
  if not found then raise exception 'Na tuhle sázku nemáte dost kreditů.'; end if;
end $$;

-- vyplatí jednu sázku a zapíše výsledek
create function private.settle(p_bet uuid, p_status text, p_payout int) returns void language plpgsql set search_path = '' as $$
declare g uuid;
begin
  update private.bets set status = p_status, payout = p_payout where id = p_bet and status = 'open' returning guest_id into g;
  if g is not null and p_payout > 0 then update private.guests set credits = credits + p_payout where id = g; end if;
end $$;

-- ---------- hosté ----------
create function public.join_game(p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n text := btrim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g')); t text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  if char_length(n) not between 1 and 20 then raise exception 'Přezdívka musí mít 1 až 20 znaků.'; end if;
  perform private.lock();
  if (select count(*) from private.guests) >= 100 then raise exception 'Je plno, víc než 100 hostů se nevejde.'; end if;
  if exists (select 1 from private.guests where lower(name) = lower(n)) then raise exception 'Tuhle přezdívku už někdo má. Zkuste jinou.'; end if;
  insert into private.guests(name, token_hash) values (n, encode(sha256(convert_to(t,'UTF8')),'hex'));
  perform private.bump();
  return jsonb_build_object('token', t);
end $$;

create function public.bet_winner(p_token text, p_player uuid, p_amount int) returns void language plpgsql security definer set search_path = '' as $$
declare g uuid; p private.players; s text;
begin
  perform private.lock();
  g := private.guest(p_token);
  select * into p from private.players where id = p_player;
  select status into s from private.matches where id = p.match_id;
  if s is distinct from 'open' then raise exception 'Sázky na vítěze jsou uzavřené.'; end if;
  if exists (select 1 from private.bets where match_id = p.match_id and guest_id = g and kind = 'winner' and pick->>'player' <> p_player::text)
    then raise exception 'Už jste vsadili na jiného hráče.'; end if;
  perform private.take(g, p_amount);
  insert into private.bets(match_id, guest_id, kind, amount, pick, label)
    values (p.match_id, g, 'winner', p_amount, jsonb_build_object('player', p_player), 'Vyhraje ' || p.name);
  perform private.bump();
end $$;

create function public.bet_flash(p_token text, p_flash uuid, p_side text, p_amount int) returns void language plpgsql security definer set search_path = '' as $$
declare g uuid; f private.flashes;
begin
  perform private.lock();
  g := private.guest(p_token);
  select * into f from private.flashes where id = p_flash;
  if f.id is null or f.result is not null or clock_timestamp() > f.ends_at then raise exception 'Bleskovka už je zavřená.'; end if;
  if p_side is null or p_side not in ('yes','no') then raise exception 'Vyberte ano, nebo ne.'; end if;
  if exists (select 1 from private.bets where flash_id = p_flash and guest_id = g) then raise exception 'Na tuhle bleskovku už máte vsazeno.'; end if;
  perform private.take(g, p_amount);
  insert into private.bets(match_id, guest_id, flash_id, kind, amount, pick, label)
    values (f.match_id, g, f.id, 'flash', p_amount, jsonb_build_object('side', p_side), f.question || ' ' || case p_side when 'yes' then 'Ano' else 'Ne' end);
  perform private.bump();
end $$;

create function public.bet_combo(p_token text, p_match uuid, p_legs jsonb, p_amount int) returns void language plpgsql security definer set search_path = '' as $$
declare g uuid; m private.matches; l jsonb; k text; seen text[] := '{}'; o numeric := 1; n int; nm text; lab text[] := '{}'; clean jsonb := '[]';
begin
  perform private.lock();
  g := private.guest(p_token);
  select * into m from private.matches where id = p_match;
  if m.status is distinct from 'open' then raise exception 'Tikety se podávají jen před startem.'; end if;
  if jsonb_typeof(p_legs) is distinct from 'array' or jsonb_array_length(p_legs) not between 2 and 4 then raise exception 'Tiket musí mít 2 až 4 tipy.'; end if;
  if p_amount > 300 then raise exception 'Na tiket jde vsadit nejvýš 300 kreditů.'; end if;
  if exists (select 1 from private.bets where match_id = p_match and guest_id = g and kind = 'combo') then raise exception 'Tiket na tenhle zápas už máte.'; end if;
  for l in select * from jsonb_array_elements(p_legs) loop
    k := l->>'k'; nm := null;
    if k = 'winner' then
      select name into nm from private.players where match_id = p_match and id::text = l->>'v';
      if nm is null then raise exception 'Neplatný tip na tiketu.'; end if;
      select count(*) into n from private.players where match_id = p_match;
      o := o * 0.9 * n; lab := lab || ('Vyhraje ' || nm);
    elsif k = 'duration' and l->>'v' in ('under','over') then
      o := o * 1.8; lab := lab || (case l->>'v' when 'under' then 'Do ' else 'Déle než ' end || m.limit_min || ' min');
    elsif k = 'prop' and l->>'v' in ('yes','no') then
      select question into nm from private.props where match_id = p_match and id::text = l->>'id';
      if nm is null then raise exception 'Neplatný tip na tiketu.'; end if;
      k := 'prop' || (l->>'id');
      o := o * 1.8; lab := lab || (nm || ' ' || case l->>'v' when 'yes' then 'Ano' else 'Ne' end);
    else raise exception 'Neplatný tip na tiketu.'; end if;
    if k = any(seen) then raise exception 'Stejný tip je na tiketu dvakrát.'; end if;
    seen := seen || k;
    clean := clean || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', l->>'k', 'v', l->>'v', 'id', l->>'id')));
  end loop;
  perform private.take(g, p_amount);
  insert into private.bets(match_id, guest_id, kind, amount, pick, label, odds)
    values (p_match, g, 'combo', p_amount, clean, array_to_string(lab, ' + '), round(o * (100 - m.fee) / 100, 1));
  perform private.bump();
end $$;

create function public.bet_prophet(p_token text, p_match uuid, p_secs int) returns void language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  perform private.lock();
  g := private.guest(p_token);
  if not exists (select 1 from private.matches where id = p_match and status = 'open') then raise exception 'Prorokovat jde jen před startem.'; end if;
  if p_secs is null or p_secs not between 30 and 14400 then raise exception 'Tipněte čas mezi 30 sekundami a 4 hodinami.'; end if;
  if exists (select 1 from private.bets where match_id = p_match and guest_id = g and kind = 'prophet') then raise exception 'Proroctví na tenhle zápas už máte.'; end if;
  perform private.take(g, 50);
  insert into private.bets(match_id, guest_id, kind, amount, pick, label)
    values (p_match, g, 'prophet', 50, jsonb_build_object('secs', p_secs), 'Zápas potrvá ' || p_secs/60 || ':' || lpad((p_secs%60)::text, 2, '0'));
  perform private.bump();
end $$;

create function public.rescue_spin(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g private.guests; i int; r jsonb;
  tasks text[] := array['Řekněte nahlas vtip','Přineste někomu pití','Komentujte jeden hod jako v televizi','Zatleskejte hráči, který je na řadě',
                        'Pochvalte toho, komu nefandíte','Vyfoťte se s celou partou','Vydržte minutu bez úsměvu','Vymyslete hráči bojový pokřik'];
  prizes int[] := array[150,200,250,150,200,250,300,400];
begin
  perform private.lock();
  select * into g from private.guests where id = private.guest(p_token);
  if g.rescue is not null then return g.rescue; end if;
  if g.credits >= 10 then raise exception 'Kolo je jen pro ty, kdo jsou na dně.'; end if;
  if g.rescue_at > now() - interval '3 minutes' then raise exception 'Kolo se roztočí znovu až za chvíli.'; end if;
  i := 1 + floor(random() * 8)::int;
  r := jsonb_build_object('slot', i - 1, 'task', tasks[i], 'prize', prizes[i]);
  update private.guests set rescue = r where id = g.id;
  perform private.bump();
  return r;
end $$;

create function public.rescue_done(p_token text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock();
  update private.guests set credits = credits + (rescue->>'prize')::int, rescue = null, rescue_at = now()
    where id = private.guest(p_token) and rescue is not null;
  if not found then raise exception 'Nejdřív roztočte kolo.'; end if;
  perform private.bump();
end $$;

-- ---------- stav pro obrazovku ----------
create function public.get_state(p_token text default null, p_v bigint default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ver bigint; g private.guests;
begin
  select v into ver from private.tick;
  if ver = p_v then return jsonb_build_object('v', ver, 'same', true, 'now', clock_timestamp()); end if;
  select * into g from private.guests where token_hash = encode(sha256(convert_to(coalesce(p_token,''),'UTF8')),'hex');
  return jsonb_build_object(
    'v', ver, 'now', clock_timestamp(), 'admin', private.is_admin(),
    'casino', case when private.is_admin() then (select coalesce(sum(round(b.amount * m.fee / 100.0)),0) from private.bets b join private.matches m on m.id = b.match_id where b.status in ('won','lost')) end,
    'me', case when g.id is null then null else jsonb_build_object('id', g.id, 'name', g.name, 'credits', g.credits, 'rescue', g.rescue, 'rescue_at', g.rescue_at) end,
    'board', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'credits', x.credits, 'staked', x.staked) order by x.credits + x.staked desc, x.name)
       from (select q.id, q.name, q.credits, coalesce((select sum(b.amount) from private.bets b where b.guest_id = q.id and b.status = 'open'),0) staked from private.guests q) x), '[]'),
    'bets', coalesce((select jsonb_agg(to_jsonb(y) order by y.created_at desc) from
       (select id, match_id, flash_id, kind, amount, pick, label, odds, status, payout, created_at from private.bets where guest_id = g.id order by created_at desc limit 60) y), '[]'),
    'matches', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'title', m.title, 'points', m.points, 'limit_min', m.limit_min, 'fee', m.fee, 'status', m.status, 'winner', m.winner,
        'started_at', m.started_at, 'ended_at', m.ended_at, 'secs', m.secs,
        'players', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
            'pool', coalesce((select sum(b.amount) from private.bets b where b.match_id = m.id and b.kind = 'winner' and b.pick->>'player' = p.id::text),0)) order by p.pos)
            from private.players p where p.match_id = m.id),
        'props', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'question', r.question, 'result', r.result) order by r.pos) from private.props r where r.match_id = m.id), '[]'),
        'combos', (select count(*) from private.bets b where b.match_id = m.id and b.kind = 'combo'),
        'prophets', (select count(*) from private.bets b where b.match_id = m.id and b.kind = 'prophet'),
        'prophet_won', (select string_agg(q.name, ', ' order by q.name) from private.bets b join private.guests q on q.id = b.guest_id where b.match_id = m.id and b.kind = 'prophet' and b.status = 'won'),
        'flash', (select jsonb_build_object('id', f.id, 'question', f.question, 'ends_at', f.ends_at, 'result', f.result,
            'yes', coalesce((select sum(amount) from private.bets b where b.flash_id = f.id and b.pick->>'side' = 'yes'),0),
            'no', coalesce((select sum(amount) from private.bets b where b.flash_id = f.id and b.pick->>'side' = 'no'),0),
            'count', (select count(*) from private.bets b where b.flash_id = f.id))
            from private.flashes f where f.match_id = m.id order by f.created_at desc limit 1)
      ) order by case m.status when 'live' then 0 when 'open' then 1 else 2 end, m.created_at desc)
      from (select * from private.matches where status in ('open','live')
            union all (select * from private.matches where status in ('finished','cancelled') order by coalesce(ended_at, created_at) desc limit 6)) m), '[]'));
end $$;

-- ---------- správce ----------
create function public.admin_create_match(p_title text, p_points int, p_limit int, p_fee int, p_players text[], p_props text[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare m uuid; names text[]; qs text[];
begin
  perform private.need_admin();
  select array_agg(btrim(x) order by o) into names from unnest(p_players) with ordinality u(x,o) where btrim(x) <> '';
  select coalesce(array_agg(btrim(x) order by o), '{}') into qs from unnest(p_props) with ordinality u(x,o) where btrim(x) <> '';
  if names is null or cardinality(names) not between 2 and 8 then raise exception 'Zadejte 2 až 8 hráčů.'; end if;
  if (select count(distinct lower(x)) from unnest(names) x) <> cardinality(names) then raise exception 'Dva hráči mají stejné jméno.'; end if;
  if p_points is null or p_points not between 2 and 10001 then raise exception 'Počet bodů musí být mezi 2 a 10001.'; end if;
  if p_limit is null or p_limit not between 1 and 240 then raise exception 'Hranice délky musí být 1 až 240 minut.'; end if;
  if p_fee is null or p_fee not between 0 and 30 then raise exception 'Podíl kasina musí být 0 až 30 %%.'; end if;
  if cardinality(qs) > 3 then raise exception 'Doplňkové otázky můžou být nejvýš tři.'; end if;
  insert into private.matches(title, points, limit_min, fee) values (coalesce(nullif(left(btrim(p_title),60),''), array_to_string(names, ' × ')), p_points, p_limit, p_fee) returning id into m;
  insert into private.players(match_id, pos, name) select m, o, x from unnest(names) with ordinality u(x,o);
  insert into private.props(match_id, pos, question) select m, o, x from unnest(qs) with ordinality u(x,o);
  perform private.bump();
  return m;
end $$;

create function public.admin_start(p_match uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  update private.matches set status = 'live', started_at = clock_timestamp() where id = p_match and status = 'open';
  if not found then raise exception 'Zápas už běží nebo skončil.'; end if;
  perform private.bump();
end $$;

create function public.admin_prop(p_prop uuid, p_result boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  update private.props r set result = p_result from private.matches m where r.id = p_prop and m.id = r.match_id and m.status = 'live';
  if not found then raise exception 'Výsledek jde zadat jen během zápasu.'; end if;
  perform private.bump();
end $$;

create function public.admin_flash(p_match uuid, p_question text, p_secs int) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if not exists (select 1 from private.matches where id = p_match and status = 'live') then raise exception 'Bleskovky jdou spustit až po startu.'; end if;
  if exists (select 1 from private.flashes where match_id = p_match and result is null) then raise exception 'Nejdřív rozhodněte předchozí bleskovku.'; end if;
  if char_length(btrim(coalesce(p_question,''))) not between 1 and 100 then raise exception 'Napište otázku do 100 znaků.'; end if;
  insert into private.flashes(match_id, question, ends_at) values (p_match, btrim(p_question), clock_timestamp() + make_interval(secs => least(greatest(coalesce(p_secs,20),5),120)));
  perform private.bump();
end $$;

create function private.resolve_flash(p_flash uuid, p_result text) returns void language plpgsql set search_path = '' as $$
declare y bigint; n bigint; w bigint; b private.bets; c int;
begin
  update private.flashes set result = p_result, ends_at = least(ends_at, clock_timestamp()) where id = p_flash and result is null;
  if not found then raise exception 'Bleskovka už je rozhodnutá.'; end if;
  -- bank přihazuje 50 kreditů na každou stranu
  select 50 + coalesce(sum(amount) filter (where pick->>'side'='yes'),0), 50 + coalesce(sum(amount) filter (where pick->>'side'='no'),0)
    into y, n from private.bets where flash_id = p_flash;
  w := case p_result when 'yes' then y else n end;
  select m.fee into c from private.matches m join private.flashes f on f.match_id = m.id where f.id = p_flash;
  for b in select * from private.bets where flash_id = p_flash and status = 'open' loop
    if p_result = 'void' then perform private.settle(b.id, 'void', b.amount);
    elsif b.pick->>'side' = p_result then perform private.settle(b.id, 'won', greatest(b.amount, b.amount * (y + n) * (100 - c) / 100 / w)::int);
    else perform private.settle(b.id, 'lost', 0); end if;
  end loop;
end $$;

create function public.admin_flash_resolve(p_flash uuid, p_result text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  if p_result is null or p_result not in ('yes','no','void') then raise exception 'Neplatný výsledek.'; end if;
  perform private.resolve_flash(p_flash, p_result);
  perform private.bump();
end $$;

create function public.admin_finish(p_match uuid, p_winner uuid, p_secs int default null) returns void language plpgsql security definer set search_path = '' as $$
declare m private.matches; f uuid; b private.bets; l jsonb; ok boolean; total bigint; side bigint; best int; cnt int; jackpot int;
begin
  perform private.need_admin();
  select * into m from private.matches where id = p_match;
  if m.status is distinct from 'live' then raise exception 'Ukončit jde jen běžící zápas.'; end if;
  if not exists (select 1 from private.players where id = p_winner and match_id = p_match) then raise exception 'Vyberte vítěze.'; end if;
  m.secs := coalesce(p_secs, extract(epoch from clock_timestamp() - m.started_at)::int);
  if m.secs < 0 then raise exception 'Neplatná délka zápasu.'; end if;
  for f in select id from private.flashes where match_id = p_match and result is null loop perform private.resolve_flash(f, 'void'); end loop;
  update private.props set result = false where match_id = p_match and result is null;
  update private.matches set status = 'finished', winner = p_winner, ended_at = clock_timestamp(), secs = m.secs where id = p_match;
  -- vítěz: bank přihazuje 100 kreditů na každého hráče
  select 100 * count(*) into total from private.players where match_id = p_match;
  select total + coalesce(sum(amount),0), 100 + coalesce(sum(amount) filter (where pick->>'player' = p_winner::text),0)
    into total, side from private.bets where match_id = p_match and kind = 'winner';
  for b in select * from private.bets where match_id = p_match and status = 'open' and kind in ('winner','combo') loop
    if b.kind = 'winner' then ok := b.pick->>'player' = p_winner::text;
      perform private.settle(b.id, case when ok then 'won' else 'lost' end, case when ok then greatest(b.amount, b.amount * total * (100 - m.fee) / 100 / side)::int else 0 end);
    else
      ok := true;
      for l in select * from jsonb_array_elements(b.pick) loop
        ok := ok and case l->>'k'
          when 'winner' then l->>'v' = p_winner::text
          when 'duration' then (l->>'v' = 'under') = (m.secs <= m.limit_min * 60)
          else (select (l->>'v' = 'yes') = r.result from private.props r where r.id::text = l->>'id') end;
      end loop;
      perform private.settle(b.id, case when ok then 'won' else 'lost' end, case when ok then floor(b.amount * b.odds)::int else 0 end);
    end if;
  end loop;
  -- prorok: nejbližší tip bere vklady a 200 od banku, shoda se dělí
  select min(abs((pick->>'secs')::int - m.secs)), 200 + coalesce(sum(amount),0) * (100 - m.fee) / 100 into best, jackpot from private.bets where match_id = p_match and kind = 'prophet' and status = 'open';
  select count(*) into cnt from private.bets where match_id = p_match and kind = 'prophet' and status = 'open' and abs((pick->>'secs')::int - m.secs) = best;
  for b in select * from private.bets where match_id = p_match and kind = 'prophet' and status = 'open' loop
    ok := abs((b.pick->>'secs')::int - m.secs) = best;
    perform private.settle(b.id, case when ok then 'won' else 'lost' end, case when ok then jackpot / cnt else 0 end);
  end loop;
  perform private.bump();
end $$;

create function public.admin_cancel(p_match uuid) returns void language plpgsql security definer set search_path = '' as $$
declare b private.bets;
begin
  perform private.need_admin();
  update private.matches set status = 'cancelled', ended_at = clock_timestamp() where id = p_match and status in ('open','live');
  if not found then raise exception 'Tenhle zápas už zrušit nejde.'; end if;
  update private.flashes set result = 'void' where match_id = p_match and result is null;
  for b in select * from private.bets where match_id = p_match and status = 'open' loop perform private.settle(b.id, 'void', b.amount); end loop;
  perform private.bump();
end $$;

create function public.admin_remove_guest(p_guest uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  delete from private.guests where id = p_guest;
  perform private.bump();
end $$;

create function public.admin_reset() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_admin();
  delete from private.matches where true;
  update private.guests set credits = 1000, rescue = null, rescue_at = null where true;
  perform private.bump();
end $$;

-- ---------- práva ----------
revoke execute on all functions in schema private from public, anon, authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
    where ns.nspname = 'public' and p.proname in ('join_game','bet_winner','bet_flash','bet_combo','bet_prophet','rescue_spin','rescue_done','get_state',
      'admin_create_match','admin_start','admin_prop','admin_flash','admin_flash_resolve','admin_finish','admin_cancel','admin_remove_guest','admin_reset') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.s);
    execute format('grant execute on function %s to authenticated', f.s);
    if f.n not like 'admin%' then execute format('grant execute on function %s to anon', f.s); end if;
  end loop;
end $$;

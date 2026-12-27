import os,sys
from playwright.sync_api import sync_playwright
U='http://localhost:8301/'; O='/tmp/shots/'; os.makedirs(O,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    errs=[]
    def page(w,h,mob=False):
        c=b.new_context(viewport={'width':w,'height':h},has_touch=mob,is_mobile=mob,device_scale_factor=1.5 if mob else 1); q=c.new_page()
        q.on('pageerror',lambda e:errs.append(str(e))); q.on('console',lambda m:errs.append(m.text) if m.type=='error' else None); q.set_default_timeout(8000); return q
    a=page(1440,900); g=page(390,844,True); h=page(390,844,True)
    a.goto(U+'ridit/'); a.fill('#email','x@y.cz'); a.fill('#pass','dobre-heslo'); a.screenshot(path=O+'a0.png'); a.click('text=Přihlásit')
    a.wait_for_selector('text=Nová šipková stávka')
    g.goto(U); g.screenshot(path=O+'g0.png')
    for q,n in((g,'Teta Jiřina'),(h,'Děda')): q.goto(U); q.fill('#nick',n); q.click('text=Vstoupit do hry'); q.wait_for_selector('text=Zatím se nehraje')
    a.click('[data-a=points][data-v="401"]'); a.click('[aria-label="Přidat hráče"]')
    for i,n in enumerate(['Bratr Řehoř','Luboš','Žofie']): a.fill(f'#n{i}',n)
    a.screenshot(path=O+'a1.png'); a.click('text=Založit a přijímat sázky')
    g.wait_for_selector('.pl'); g.click('.pl >> nth=0'); g.fill('#winAmt','300'); g.screenshot(path=O+'g1.png'); g.click('[data-a=betWin]'); g.wait_for_selector('text=Vsadili jste 300')
    h.wait_for_selector('.pl'); h.click('.pl >> nth=1'); h.click('[data-a=amt][data-v$=":100"]'); h.click('[data-a=betWin]'); h.wait_for_selector('text=Vsadili jste 100')
    g.click('[data-v="winner|"] , [data-a=leg] >> nth=0'); g.click('[data-a=leg][data-v="duration|under"]'); g.click('[data-a=leg]:has-text("Ano") >> nth=0')
    g.screenshot(path=O+'g2.png',full_page=True); g.click('[data-a=betCombo]'); g.wait_for_selector('text=Váš tiket')
    g.fill('#min','7'); g.fill('#sec','30'); g.click('[data-a=betProphet]'); g.wait_for_selector('text=Zápas potrvá 7:30')
    a.wait_for_selector('text=proroctví 1'); a.screenshot(path=O+'a2.png'); a.click('[data-a=start]'); a.click('[data-a=flash] >> nth=0')
    g.wait_for_selector('.sheet'); g.screenshot(path=O+'g3.png'); g.click('[data-a=betFlash][data-v=yes]'); g.wait_for_selector('text=na Ano')
    h.click('.sheet .coin.all'); h.click('[data-a=betFlash][data-v=no]'); h.wait_for_selector('text=Bankrot není konec')
    a.wait_for_selector('text=Vsadilo 2'); a.screenshot(path=O+'a3.png'); a.click('[data-a=res][data-v=yes]'); g.wait_for_selector('.toast.win'); g.screenshot(path=O+'g4.png')
    h.wait_for_selector('.sheet',state='detached'); h.screenshot(path=O+'h1.png'); h.click('[data-a=spin]'); h.wait_for_timeout(3600); h.screenshot(path=O+'h2.png'); h.wait_for_selector('[data-a=rescued]'); h.click('[data-a=rescued]'); h.wait_for_selector('text=Bankrot není konec',state='detached')
    a.click('[data-a=prop] >> nth=0'); a.wait_for_selector('text=Ano, stalo se'); a.screenshot(path=O+'a4.png',full_page=True)
    a.click('[data-a=win] >> nth=0'); a.fill('#dm','8'); a.screenshot(path=O+'a5.png'); a.click('text=Ukončit a vyplatit')
    g.wait_for_selector('dialog[open]'); g.screenshot(path=O+'g5.png'); g.click('text=Zavřít'); g.click('[data-a=tab][data-v=bets]'); g.screenshot(path=O+'g6.png'); g.click('[data-a=tab][data-v=board]'); g.screenshot(path=O+'g7.png')
    a.click('dialog [data-a=close]'); a.wait_for_selector('text=Odveta'); a.wait_for_timeout(300); a.screenshot(path=O+'a6.png'); a.click('[data-a=again]'); assert a.input_value('#n0')=='Bratr Řehoř'
    a.click('text=Založit a přijímat sázky'); h.wait_for_selector('.pl:not([disabled])'); 
    d=g.context.new_page(); d.set_viewport_size({'width':1300,'height':850}); d.goto(U); d.wait_for_selector('.board'); d.screenshot(path=O+'d.png')
    a.set_viewport_size({'width':390,'height':844}); a.wait_for_timeout(200); a.screenshot(path=O+'am.png')
    for q in(a,g,h,d): assert q.evaluate('document.documentElement.scrollWidth<=innerWidth'),'preteka'
    print('credits',g.inner_text('.cred'),h.inner_text('.cred'),'kasino',a.inner_text('.cred')); print('chyby',errs)

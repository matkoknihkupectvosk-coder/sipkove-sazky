from playwright.sync_api import sync_playwright
U='http://localhost:8301/'; O='/tmp/shots/p'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); errs=[]
    def page(w,h):
        q=b.new_context(viewport={'width':w,'height':h}).new_page(); q.on('pageerror',lambda e:errs.append(str(e))); q.set_default_timeout(8000); return q
    a=page(1440,900); g=page(390,844)
    a.goto(U+'ridit/'); a.fill('#email','x@y.cz'); a.fill('#pass','dobre-heslo'); a.click('text=Přihlásit'); a.click('[data-a=theme][data-v=bratri]')
    a.wait_for_selector('.poster img'); a.fill('#n0','Řehoř'); a.fill('#n1','Bartoloměj'); a.wait_for_timeout(2000); a.screenshot(path=O+'1.png')
    a.click('[data-a=swap]'); assert a.input_value('#n1')=='Řehoř'; a.click('[data-a=swap]')
    g.goto(U); g.fill('#nick','Teta'); g.click('text=Vstoupit do hry'); g.wait_for_selector('text=Zatím se nehraje')
    a.click('text=Založit a přijímat sázky'); g.wait_for_selector('.poster img'); g.click('.pl >> nth=1'); g.click('[data-a=betWin]'); g.wait_for_selector('text=Vsadili jste 100'); g.click('.pl >> nth=0'); g.fill('#winAmt','70'); g.click('[data-a=betWin]'); g.wait_for_selector('text=Vsadili jste 70'); assert 'Vsadili jste 100' in g.inner_text('.pls'); g.evaluate('scrollTo(0,0)'); g.wait_for_timeout(5000); g.screenshot(path=O+'2.png')
    a.wait_for_selector('.toast',state='detached'); a.screenshot(path=O+'3.png'); a.click('[data-a=start]'); g.wait_for_selector('.pmid.live'); g.wait_for_timeout(1500); g.screenshot(path=O+'4.png')
    a.click('[data-a=win] >> nth=1'); a.click('text=Ukončit a vyplatit'); g.wait_for_selector('dialog[open] img'); g.wait_for_timeout(300); g.screenshot(path=O+'5.png')
    a.wait_for_selector('dialog[open] .poster.solo img'); a.wait_for_timeout(400); a.screenshot(path=O+'6.png'); a.click('dialog [data-a=close]'); a.wait_for_selector('.main .poster.solo img'); a.wait_for_timeout(300); a.screenshot(path=O+'7.png')
    g.click('dialog [data-a=close]'); g.wait_for_selector('.guest .poster.solo img'); g.wait_for_timeout(300); g.screenshot(path=O+'8.png')
    g.reload(); g.wait_for_selector('.guest .poster.solo img'); g.wait_for_timeout(1000); assert not g.query_selector('dialog[open]'),'podruhe ne'
    g.evaluate("localStorage.removeItem('sipky_videl')"); g.reload(); g.wait_for_selector('dialog[open] .poster.solo img')
    for q in(a,g): assert q.evaluate('document.documentElement.scrollWidth<=innerWidth')
    print('chyby',errs)

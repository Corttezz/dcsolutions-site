import os,sys
from playwright.sync_api import sync_playwright
base=sys.argv[1]; out=sys.argv[2]
pags=[("inicio","#/"),("fytform","#/produto/fytform"),("iqnorth","#/produto/iqnorth"),("partiugringa","#/produto/partiugringa"),("h2h","#/produto/h2h"),("runemoire","#/produto/runemoire"),("ads","#/ads"),("criativos","#/criativos"),("midia","#/midia"),("trafego","#/trafego"),("vendas","#/vendas"),("operacao","#/operacao"),("saude","#/saude")]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/opt/google/chrome/chrome",args=["--no-sandbox"])
    for modo,vp,mob in (("desktop",{"width":1440,"height":900},False),("mobile",{"width":390,"height":844},True)):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob,device_scale_factor=2 if mob else 1)
        pg=ctx.new_page(); errs=[]
        pg.on("console",lambda m: errs.append(m.text) if m.type=="error" else None)
        pg.on("pageerror",lambda e: errs.append(str(e)))
        pg.goto(base+"/login"); pg.screenshot(path=f"{out}/login-{modo}.png")
        pg.fill("input[type=email],input[name=user],input[name=usuario]",os.environ["U"]); pg.fill("input[type=password]",os.environ["PW"]); pg.keyboard.press("Enter")
        pg.wait_for_url(base+"/",timeout=15000)
        for n,h in pags:
            pg.goto(base+"/"+h); pg.reload(); pg.wait_for_timeout(1800)
            pg.screenshot(path=f"{out}/{n}-{modo}.png",full_page=True)
        print(modo,"erros:",errs[:5])
        ctx.close()
    b.close()

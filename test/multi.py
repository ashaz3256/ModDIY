"""Browser regression for multi-mod results; fixture providers incur no API costs."""
import json, shutil
from urllib.parse import urlencode, urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect
from mobile import fixture_server, no_overflow

with fixture_server('test/comparison-fixture.mjs') as base, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--enable-unsafe-swiftshader'])
    for width in [390, 1440, 320]:
        ctx=browser.new_context(viewport={'width':width,'height':900})
        page=ctx.new_page(); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        car='2018 Audi A3 8V Sportback 5-door'
        seed=ctx.request.post(base+'/api/search',data={'car':car,'mod':'black rear spoiler'}).json()
        mods=[{'mod':'Gloss black spoiler'},{'mod':'Gloss black mirror caps'},{'mod':'Unsupported trim'},{'mod':'Retry wrap'},{'mod':'Yellow calipers','fitterOnly':True}]
        calls=[]; held=[]; concurrent=[]
        def search(route):
            mod=route.request.post_data_json['mod']; calls.append(mod)
            if mod=='Retry wrap' and calls.count(mod)==1:
                route.fulfill(status=503,json={'error':'Temporary supplier outage'});return
            if mod==mods[0]['mod'] and calls.count(mod)==1:
                held.append(route);return
            ps=seed['products'][:5] if mod==mods[0]['mod'] else seed['products'][5:9]
            if mod=='Unsupported trim':ps=[]
            route.fulfill(json={**seed,'products':ps})
            if mod==mods[1]['mod'] and held:
                concurrent.append(True)
                held.pop().fulfill(json={**seed,'products':seed['products'][:5]})
        page.route('**/api/search',search)
        url=base+'/build?'+urlencode({'car':car,'mods':json.dumps(mods)})
        page.goto(url)
        expect(page.locator('.build-mod')).to_have_count(5)
        expect(page.get_by_role('button',name='Retry this mod')).to_be_visible()
        expect(page.locator('#build-mod-4 .product').first).to_be_visible()
        assert sorted(calls)==sorted(m['mod'] for m in mods),calls
        assert concurrent, 'Second mod must start before the first search finishes'
        assert page.locator('.build-mod-heading h2').all_text_contents()==[m['mod'] for m in mods]
        first=page.locator('#build-mod-0'); second=page.locator('#build-mod-1')
        expect(first.locator('.kit-group')).to_have_count(3)
        expect(second.locator('.kit-group')).to_have_count(3)
        first.get_by_role('button',name='Show more',exact=True).click()
        expect(first.locator('.kit-group')).to_have_count(4)
        expect(second.locator('.kit-group')).to_have_count(3)
        first.get_by_label('Source',exact=True).select_option('aliexpress')
        expect(first.locator('.product')).to_have_count(1)
        expect(second.locator('.kit-group')).to_have_count(3)
        first.get_by_label('Source',exact=True).select_option('all')
        expect(page.locator('#build-mod-2')).to_contain_text('No matching products')
        expect(page.locator('#build-mod-4 .product').first).to_be_visible()
        no_overflow(page)
        before=calls.copy()
        page.get_by_role('button',name='Retry this mod').click()
        expect(page.locator('#build-mod-3 .product').first).to_be_visible()
        assert calls==before+['Retry wrap'],calls
        offer=first.locator('.product').first
        product_id=offer.get_attribute('data-product')
        offer.get_by_role('button',name='Installation guide',exact=True).click()
        expect(page.locator('.kit-strip')).to_be_visible()
        assert page.url.endswith('#install/'+product_id)
        page.get_by_role('button',name='Back to products',exact=True).click()
        expect(page.locator('.build-mod')).to_have_count(5)
        assert len(calls)==6
        page.reload()
        expect(page.get_by_label('Modifications',exact=True)).to_have_value('\n'.join(m['mod'] for m in mods))
        expect(page.locator('#build-mod-3 .product').first).to_be_visible()
        expect(page.locator('#build-mod-4 .product').first).to_be_visible()
        assert sorted(calls[-5:])==sorted(m['mod'] for m in mods)
        assert 'ModDiy' in page.title()
        no_overflow(page)
        page.screenshot(path=f'/tmp/moddiy-multi-{width}.png')
        page.goto(base+'/demo')
        expect(page.locator('.product')).to_contain_text('5G0072530A')
        assert page.locator('.build-mod').count()==0
        no_overflow(page)
        page.goto(base+'/build?'+urlencode({'car':'','mods':json.dumps([mods[4]])}))
        page.get_by_label('Your car',exact=True).fill(car)
        page.get_by_role('button',name='Find all parts').click()
        expect(page.locator('#build-mod-0 .product').first).to_be_visible()
        assert calls[-1]=='Yellow calipers'
        page.goto(base+'/build')
        page.get_by_label('Your car',exact=True).fill(car)
        page.get_by_label('Modification',exact=True).fill('Gloss black spoiler, Gloss black mirror caps')
        before=len(calls)
        page.get_by_label('Modification',exact=True).press('Enter')
        expect(page.locator('.build-mod')).to_have_count(2)
        expect(page.locator('#build-mod-1 .product').first).to_be_visible()
        assert sorted(calls[before:])==sorted(m['mod'] for m in mods[:2])
        box=page.get_by_label('Modifications',exact=True)
        before=len(calls)
        box.press('End');box.press('Shift+Enter')
        assert len(calls)==before
        box.fill('Gloss black spoiler\nGloss black mirror caps')
        box.press('Enter')
        expect(page.locator('#build-mod-1 .product').first).to_be_visible()
        assert len(calls)==before+2
        no_overflow(page)
        page.screenshot(path=f'/tmp/moddiy-allparts-{width}.png')
        first.locator('.product').first.screenshot(path=f'/tmp/moddiy-choice-{width}.png')
        assert not errors, errors
        print(f'PASS {width}: ordered mods, partial failure, retry, empty results, scoped filters and pagination, exact guide, back and refresh')
        ctx.close()
    browser.close()

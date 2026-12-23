"""Prepared BMW upload journey using local assets and fixture search; no paid APIs."""
from playwright.sync_api import sync_playwright,expect
import shutil
from mobile import fixture_server
from pathlib import Path
with fixture_server('test/comparison-fixture.mjs') as base, sync_playwright() as p:
 b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':390,'height':844},reduced_motion='reduce')
 page.route('**/api/config',lambda r:r.fulfill(json={}))
 page.route('https://cdn.jsdelivr.net/**',lambda r:r.abort())
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(base+'/scan')
 page.screenshot(path='/tmp/moddiy-prepared-intro.png')
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
 page.locator('#carName').fill('2014 BMW 1 Series F20, 5-door')
 page.locator('details.colours summary').click()
 page.locator('#basePaint').fill('#28486c')
 page.locator('#pick').set_input_files([str(Path('public/demo/golf-'+s+'.jpg').resolve()) for s in ['front','left','rear','right']])
 expect(page.locator('#build')).to_be_enabled()
 page.locator('#build').click()
 page.wait_for_url('**/studio?prepared=1',timeout=30000)
 expect(page.locator('#carMeta')).to_have_text('Your photo build · Demo preview',timeout=120000)
 expect(page.get_by_role('heading',name='2014 BMW 1 Series F20, 5-door')).to_be_visible()
 expect(page.locator('.photo-reference img')).to_be_visible()
 expect(page.locator('#demoCars')).to_be_hidden()
 expect(page.locator('#count')).to_have_text('0 mods')
 print('PASS upload → prepared BMW with chosen base colours, photo reference, hidden selector and no baseline mods',flush=True)
 page.get_by_role('tab',name='Wheels',exact=True).dispatch_event('click');page.locator('#opts .chip').nth(1).dispatch_event('click')
 page.get_by_role('tab',name='Calipers',exact=True).dispatch_event('click');page.locator('#opts .chip').nth(1).dispatch_event('click')
 expect(page.locator('#cta')).to_contain_text('2 mods')
 assert '2014+BMW' in page.locator('#cta').get_attribute('href')
 page.screenshot(path='/tmp/moddiy-prepared-studio.png')
 page.route('**/api/search',lambda r:r.fulfill(json={'products':[],'checked':0,'sources':[]}))
 page.locator('#cta').dispatch_event('click');expect(page.locator('.build-mod')).to_have_count(2)
 assert not errors,errors
 print('PASS BMW car information + both modifications → parts finder',flush=True)
 b.close()

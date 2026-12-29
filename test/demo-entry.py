from playwright.sync_api import sync_playwright,expect
import shutil,json
from mobile import fixture_server
from pathlib import Path
with fixture_server('test/comparison-fixture.mjs') as base, sync_playwright() as p:
 b=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':390,'height':844})
 page.route('**/api/config',lambda r:r.fulfill(json={}))
 page.goto(base+'/scan')
 expect(page.get_by_role('link',name='Log in',exact=True)).to_be_visible()
 assert page.locator('select').count()==0
 page.locator('#carName').fill('2010 VW Golf Mk6')
 expect(page.locator('#modelMatch')).to_contain_text('VW Golf')
 page.locator('#pick').set_input_files([str(Path('test/fixtures/golf/golf-'+s+'.jpg').resolve()) for s in ['front','left','rear']])
 page.route('**/studio?prepared=1',lambda r:r.fulfill(body='<h1>Preview handoff</h1>',content_type='text/html'))
 page.locator('#build').click();page.wait_for_url('**/studio?prepared=1')
 data=page.evaluate("JSON.parse(sessionStorage.getItem('moddiy:prepared'))")
 assert data['file']=='golf.glb' and data['name']=='2010 VW Golf Mk6',data
 page.goto(base+'/login')
 expect(page.get_by_text('Sign-in is unavailable in this environment.',exact=False)).to_be_visible()
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
 print('PASS typed Golf handoff, no model dropdown, visible login link and honest missing-config state')
 b.close()

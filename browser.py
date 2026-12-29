"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors

    example=json.loads((ROOT/'examples/lodge.json').read_bytes())

    def ready():
        expect(L('#value')).to_have_text('4')
        expect(L('#choices button')).to_have_count(8)
        expect(L('#board td[data-id]')).to_have_count(9)
        expect(L('#csv')).to_have_attribute('data-index','0')
        layout()

    def board(job,option=None,k=0):
        # Recover the night of each arrival from the day columns preceding it.
        cells=L('#board td[data-id]').evaluate_all("""cells=>cells.map(cell=>{
            let night=1
            for(let c=cell.previousElementSibling;c;c=c.previousElementSibling)
                if(c.tagName==='TD')night+=c.colSpan
            return [cell.dataset.id,+cell.dataset.room,night,night+cell.colSpan]
        })""")
        rows=[[name,home if option is None else option['assignment'][i],s,e]
              for i,(name,s,e,home,_,_) in enumerate(job['stays'])]
        if option:
            a,b,_=job['request']
            if k:
                rows.append(['@',option['first'],a,a+k])
            rows.append(['@',option['last'],a+k,b])
        assert sorted(cells)==sorted(rows),(cells,rows)
        layout()

    def download(id):
        page.wait_for_timeout(180)
        with page.expect_download() as d:
            L('#'+id).press('Enter') if id=="input" else click(id)
        return d.value.path().read_bytes()

    def verify(job,k=0,small=True):
        with tempfile.TemporaryDirectory() as tmp:
            j=Path(tmp)/'input.json'
            f=Path(tmp)/'report.json'
            j.write_bytes(download('input'))
            f.write_bytes(download('report'))
            data=json.loads(f.read_bytes())
            assert data['job']==json.loads(j.read_bytes())==job
            def cli(*args):
                return subprocess.check_output(['node','cli.mjs',*args],cwd=ROOT)
            assert cli('verify',j,f)==b'Verified\n'
            from reference import audit
            assert audit(data)
            option=data['options'][k]
            if option:
                expect(L('#csv')).to_have_attribute('data-index',str(k))
                expect(L('#value')).to_have_text(str(option['cost']))
                assert download('csv')==cli('csv',j,str(k))
                board(job,option,k)
            else:
                expect(L('#csv')).to_be_disabled()
                expect(L('#empty')).to_be_visible()
            if small:
                from reference import check as exhaustive
                assert exhaustive(data)

    page.goto(url,wait_until='networkidle')
    ready()
    expect(L('html')).to_have_attribute('lang','en')
    expect(L('h1')).to_have_text('StayPatch')
    for lang in ('en','zh'):
        if w<=390:
            L('h1').tap()
        page.mouse.move(1,1)
        page.wait_for_timeout(250)
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=out/f'{lang}-{w}.png',full_page=True)
        if lang=='en':
            if w<=390:
                L('#lang').tap()
            else:
                L('#lang').press('Enter')
            expect(L('html')).to_have_attribute('lang','zh-Hans')
            layout()
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    verify(example)
    L('#board td[data-id="Ash"] button').click()
    expect(L('#detail')).to_contain_text('1, 3, 5')
    click('before')
    board(example)
    click('after')
    click('best')
    expect(L('#value')).to_have_text('0')
    L('#choices button').first.click()
    choice=L('#choices button').nth(4)
    choice.tap() if w<=390 else choice.press('Enter')
    expect(L('#value')).to_have_text('0')
    click('lang')
    verify(example,4)
    L('#choices button').nth(5).press('Enter')
    expect(L('#value')).to_have_text('10')
    L('#choices button').first.click()
    ready()
    click('edit')
    L('#nights').fill('120')
    click('apply')
    expect(L('#invalid')).to_contain_text('night')
    expect(L('#nights')).to_have_value('120')
    L('#nights').fill('10')
    L('#copy').fill('=SUM(A1),2,4,1,3,12')
    click('apply')
    expect(L('#invalid')).to_be_visible()
    expect(L('#invalid')).not_to_be_empty()
    expect(L('#editor')).to_be_visible()
    layout()
    L('#copy').fill('A,2,5,1,2,1\nB,5,10,2,1,2')
    click('apply')
    blocked={'rooms':5,'nights':10,'request':[2,10,[1,2]],
             'stays':[['A',2,5,1,2,[1]],['B',5,10,2,1,[2]]]}
    expect(L('#empty')).to_be_visible()
    expect(L('#empty')).to_contain_text('1 (A), 2 (B)')
    verify(blocked)
    L('#choices button').nth(3).click()
    expect(L('#value')).to_have_text('0')
    verify(blocked,3)
    click('edit')
    job=json.loads((ROOT/'evidence/benchmark.json').read_bytes())['stress']['job']
    for field in ['rooms','nights']:
        L('#'+field).fill(str(job[field]))
    def line(row):
        return ','.join([*map(str,row[:-1]),''.join(map(str,row[-1]))])
    L('#request').fill(line(job['request']))
    L('#copy').fill('\n'.join(map(line,job['stays'])))
    click('apply')
    expect(L('#value')).to_have_text('20')
    expect(L('#choices button')).to_have_count(42)
    verify(job,small=False)
    click('reset')
    ready()
    page.reload(wait_until='networkidle')
    ready()
    assert all(url+f in seen for f in WEB if f not in ('.nojekyll','LICENSE','index.html'))
    assert all(u.startswith(url) for u in seen),seen
    assert not errors,errors
    page.close()
    print("PASS",w,h,"EN ZH, board, switch, no fit, keyboard, CSV, report, invalid, maximum size, reload, console",flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/staypatch/'
        else:
            stage=Path(temp)/'staypatch'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/staypatch/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/lodge.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator("#error")).to_contain_text("Example unavailable")
            expect(p.locator('#reset')).to_be_disabled()

            p.unroute('**/examples/lodge.json')
            p.reload()
            expect(p.locator('#value')).to_have_text('4')
            p.close()
            delayed=browser.new_page()
            waiting=[]
            delayed.route('**/examples/lodge.json',lambda route:waiting.append(route))
            delayed.goto(url,wait_until='domcontentloaded')
            delayed.locator('#edit').click()
            for field,value in [('rooms','2'),('nights','3'),('request','1,4,1'),('copy','A,2,4,1,7,12')]:
                delayed.locator('#'+field).fill(value)
            delayed.locator('#apply').click()
            expect(delayed.locator('#value')).to_have_text('7')
            waiting[0].continue_()
            expect(delayed.locator('#reset')).to_be_enabled()
            expect(delayed.locator('#value')).to_have_text('7')
            delayed.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()

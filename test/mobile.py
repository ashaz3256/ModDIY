"""Exercise the public routes in Chromium using an isolated fixture server."""
import os
import shutil
import subprocess
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CAR = "2018 MINI Cooper F56"
MOD = "gloss black mirror caps"
LEGACY = "/build?vehicle_id=vw-golf-gti-mk7-2016&mod_id=mirror-caps&finish=gloss-black"


@contextmanager
def fixture_server(script="test/finder-fixture.mjs"):
    proc = subprocess.Popen(
        ["node", script], cwd=ROOT, stdout=subprocess.PIPE, text=True
    )
    try:
        origin = proc.stdout.readline().strip()
        assert origin.startswith("http://127.0.0.1:")
        yield origin
    finally:
        proc.terminate()
        proc.wait(timeout=8)


def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url


def query(page, car, mod):
    page.get_by_label("Your car", exact=True).fill(car)
    page.get_by_label("Modification", exact=True).fill(mod)
    page.get_by_role("button", name="Show me prices").click()


def action(container, name):
    return container.get_by_role("button", name=name, exact=True)


def test_saved(page, base):
    page.goto(base + "/demo")
    expect(page.get_by_role("heading", name="Saved Golf example")).to_be_visible()
    card = page.locator(".product")
    expect(card).to_contain_text("5G0072530A")
    action(card, "Kit view").click()
    action(card, "Enlarge product photo").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    action(page, "Close").click()
    action(card, "Cost details").click()
    expect(card.locator("[data-total]")).to_have_text("£321.94")
    card.locator("[data-owned=lever]").check()
    expect(card.locator("[data-total]")).to_have_text("£201.94")
    card.get_by_text("Enter your prices", exact=False).click()
    card.get_by_role("textbox", name="Delivery unit price").fill("5.00")
    action(card, "Update estimate").click()
    expect(card.locator("[data-total]")).to_have_text("£206.94")
    action(card, "Check fitment").click()
    card.get_by_label("Your fitment detail").fill("7Y0")
    action(card, "Check answer").click()
    expect(card).to_contain_text("Your stated 7Y0")
    page.goto(base + LEGACY + "#install/prepare")
    expect(page.locator("#step-title")).to_have_text("Prepare the mirror")
    action(page, "View diagram").click()
    expect(page.locator("dialog img")).to_be_visible()
    action(page, "Close").click()
    for _ in range(5):
        action(page, "Next").click()
    action(page, "Finish guide").click()
    expect(page.get_by_role("heading", name="Guide complete.")).to_be_visible()
    page.reload()
    expect(page.get_by_role("heading", name="Guide complete.")).to_be_visible()
    action(page, "Review steps").click()
    expect(page.locator("#step-title")).to_have_text("Prepare the mirror")
    no_overflow(page)


def test_finder(page, base):
    calls = []
    page.on("request", lambda req: calls.append(req.url) if "/api/" in req.url else None)
    page.goto(base + "/build?" + urlencode({"car": CAR, "mod": MOD}))
    expect(page.get_by_label("Your car", exact=True)).to_have_value(CAR)
    expect(page.get_by_label("Modification", exact=True)).to_have_value(MOD)
    cards = page.locator(".product")
    expect(cards).to_have_count(2)
    cover, shell = cards.nth(0), cards.nth(1)
    expect(cover).to_contain_text("£40.00")
    expect(shell.locator(".price")).to_have_text("Price to confirm")
    expect(cover.get_by_role("link", name="View listing")).to_have_attribute("href", "https://fixture-parts.co.uk/products/MC-CVR-1")
    action(shell, "Cost details").click()
    expect(shell.locator("[data-total]")).to_have_text("Pending")
    expect(shell.locator(".cost-slot")).to_contain_text("At checkout")
    action(cover, "Check fitment").click()
    cover.get_by_label("Your fitment detail").fill("round")
    action(cover, "Check answer").click()
    expect(cover).to_contain_text("The answer matches the listed round mirror base.")
    assert sum(url.endswith("/api/search") for url in calls) == 1
    no_overflow(page)

    action(cover, "Installation guide").click()
    expect(page.locator("#step-title")).to_contain_text("Clean the original cap")
    expect(page.locator(".kit-strip")).to_contain_text("MC-CVR-1")
    before = list(calls)
    action(page, "Next").click()
    action(page, "Back").click()
    action(page, "Next").click()
    assert calls == before, "Next and Back must read the loaded guide"
    assert page.locator(".source-row a").get_attribute("href").endswith("#page=2")
    action(page, "I’m stuck").click()
    page.locator("#question").fill("Which mark on the adhesive cover?")
    page.locator("#help-photo").set_input_files(str(ROOT / "public/assets/mirror-fitted.webp"))
    expect(page.locator(".attached img")).to_be_visible()
    action(page, "Ask about this step").click()
    expect(page.locator(".exchange")).to_contain_text("MC-CVR-1")
    page.reload()
    expect(page.locator("#step-title")).to_contain_text("Align the cover")
    action(page, "I’m stuck").click()
    expect(page.locator(".exchange")).to_contain_text("Which mark on the adhesive cover?")
    assert not page.evaluate("JSON.stringify(localStorage).includes('base64,')")
    action(page, "Back to products").click()
    expect(cards).to_have_count(2)
    action(shell, "Installation guide").click()
    expect(page.locator("#step-title")).to_contain_text("Compare the marked replacement")
    expect(page.locator(".kit-strip")).to_contain_text("MC-REP-2")
    action(page, "I’m stuck").click()
    expect(page.locator(".exchange")).to_have_count(0)
    page.locator("#question").fill("Where is the locating clip?")
    action(page, "Ask about this step").click()
    expect(page.locator(".exchange")).to_contain_text("MC-REP-2")
    expect(page.locator(".exchange")).not_to_contain_text("MC-CVR-1")
    action(page, "Back to products").click()
    action(cover, "Installation guide").click()
    expect(page.locator("#step-title")).to_contain_text("Align the cover")
    action(page, "I’m stuck").click()
    expect(page.locator(".exchange")).to_have_count(1)
    expect(page.locator(".exchange")).not_to_contain_text("locating clip")
    no_overflow(page)
    action(page, "Back to products").click()


def test_states(page, base):
    query(page, CAR, "booklet only")
    action(page.locator(".product"), "Installation guide").click()
    expect(page.get_by_role("heading", name="Find the matching manual")).to_be_visible()
    expect(page.locator(".manual-panel")).to_contain_text("MC-UNM-3")
    source = subprocess.check_output(
        ["node", "--input-type=module", "-e", "import {items,booklet} from './test/finder-fixture.mjs';process.stdout.write(booklet(items[2]));"],
        cwd=ROOT,
    )
    page.locator("#booklet").set_input_files({"name": "guide.pdf", "mimeType": "application/pdf", "buffer": source})
    expect(page.locator("#step-title")).to_contain_text("Check the booklet label")
    assert page.locator(".source-row a").get_attribute("href").startswith("/api/booklets/")
    action(page, "Back to products").click()
    query(page, CAR, "slow query " + str(page.viewport_size["width"]))
    expect(page.locator(".load-row")).to_be_visible()
    expect(page.locator(".product")).to_have_count(0)
    query(page, "1993 Mazda MX-5", "no matches")
    expect(page.get_by_role("heading", name="No matching products")).to_be_visible()
    # Allow the deliberately slow fixture response to complete after the later empty search.
    page.wait_for_timeout(950)
    expect(page.get_by_role("heading", name="No matching products")).to_be_visible()
    expect(page.locator(".product")).to_have_count(0)
    query(page, CAR, "quota")
    expect(page.get_by_role("heading", name="Search unavailable")).to_be_visible()
    expect(page.locator("#results")).to_contain_text("Tavily")
    expect(page.locator(".product")).to_have_count(0)
    no_overflow(page)
    page.goto(base + LEGACY.replace("gloss-black", "matte-black"))
    expect(page.get_by_role("heading", name="Saved selection unavailable")).to_be_visible()
    expect(page.locator(".product")).to_have_count(0)


def test_comparison(page, base):
    car = "2018 Audi A3 8V Sportback 5-door"
    mod = "black rear spoiler"
    requests = []
    page.on("request", lambda req: requests.append(req.post_data_json) if req.url.endswith("/api/guide") and req.method == "POST" else None)
    page.goto(base + "/build?" + urlencode({"car": car, "mod": mod}))
    expect(page.locator(".kit-group")).to_have_count(8)
    expect(action(page, "Show more")).to_be_visible()
    no_overflow(page)
    page.locator("#result-sort").select_option("delivered")
    primary = page.locator(".kit-group").first.locator(":scope > .product")
    expect(primary).to_contain_text("£50.00 delivered")
    expect(primary).to_contain_text("Seller 2")
    page.locator(".compare-sellers > summary").click()
    alternative = page.locator(".compare-sellers .product")
    expect(alternative).to_contain_text("£60.00 delivered")
    chosen_id = alternative.get_attribute("data-product")
    action(alternative, "Installation guide").click()
    expect(page.get_by_role("heading", name="Find the matching manual")).to_be_visible()
    assert requests[-1]["productId"] == chosen_id
    assert page.url.endswith("#install/" + chosen_id)
    expect(page.locator(".kit-strip")).to_contain_text("CAP-1")
    action(page, "Back to products").click()
    page.locator("#result-source").select_option("ebay")
    expect(page.locator(".kit-group")).to_have_count(2)
    page.locator("#result-source").select_option("aliexpress")
    expect(page.locator(".kit-group")).to_have_count(1)
    expect(page.locator(".product")).to_contain_text("Price to confirm")
    expect(page.locator(".product")).to_contain_text("Delivered total unknown")
    page.locator("#result-source").select_option("all")
    action(page, "Show more").click()
    expect(page.locator(".kit-group")).to_have_count(11)
    expect(page.locator(".kit-group").last).to_contain_text("Delivered total unknown")
    expect(action(page, "Show more")).to_have_count(0)
    no_overflow(page)
    page.goto(base + "/demo")
    expect(page.get_by_role("heading", name="Saved Golf example")).to_be_visible()
    expect(page.locator(".product")).to_have_count(1)


if __name__ == "__main__":
    with fixture_server() as base, sync_playwright() as driver:
        browser = driver.chromium.launch(
            executable_path=os.environ.get("BROWSER_EXECUTABLE") or shutil.which("chromium"),
            args=["--no-sandbox"],
        )
        for width, height in [(390, 844), (1440, 900), (320, 700)]:
            context = browser.new_context(viewport={"width": width, "height": height}, is_mobile=width < 500, has_touch=width < 500)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            test_saved(page, base)
            test_finder(page, base)
            test_states(page, base)
            assert not errors, errors
            print(f"PASS {width} × {height}: saved and live-entry routes, costs, clarification, product isolation, refresh, photo, PDF and stale responses")
            context.close()
        browser.close()
    with fixture_server("test/comparison-fixture.mjs") as base, sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.environ.get("BROWSER_EXECUTABLE") or shutil.which("chromium"), args=["--no-sandbox"])
        for width, height in [(390, 844), (1440, 900), (320, 700)]:
            context = browser.new_context(viewport={"width": width, "height": height}, is_mobile=width < 500)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            test_comparison(page, base)
            assert not errors, errors
            print(f"PASS {width} × {height}: source filters, delivered sorting, unknown prices, Compare sellers, exact offer guide and Show more")
            context.close()
        browser.close()

"""Headless check: python frontend/tests/pagination-smoke.py (requires playwright + Chromium).
Run frontend dev server on 5173; the listing feed is a synthetic fixture, never production.
"""
import json
import os
import shutil
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH") or shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    listing_requests = []
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    def respond(route):
        params = parse_qs(urlparse(route.request.url).query)
        listing_requests.append(params)
        page_num = int(params.get("page", ["1"])[0])
        limit = int(params.get("limit", ["24"])[0])
        count = 2 if params.get("q") else 30
        rows = [{"id": n, "title": f"Room {n}", "township": {"id": 1, "name": "Hlaing", "coverage": "AVAILABLE"},
                 "ward": "One", "propertyType": "ROOM", "monthlyRent": 100000+n, "status": "AVAILABLE",
                 "informationStatus": "UNCONFIRMED", "facilities": [], "photos": []}
                for n in range((page_num-1)*limit+1, min(page_num*limit, count)+1)]
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"success": True, "data": rows,
            "pagination": {"page": page_num, "limit": limit, "hasMore": page_num*limit<count}}))
    page.route("**/api/listings?**", respond)
    page.goto("http://127.0.0.1:5173/explore")
    expect(page.get_by_role("button", name="Load more rentals")).to_be_visible()
    assert len(listing_requests) == 1 and listing_requests[0]["limit"] == ["24"], listing_requests
    page.get_by_role("button", name="Load more rentals").click()
    expect(page.get_by_text("30 homes", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Load more rentals")).to_have_count(0)
    assert len(listing_requests) == 2 and listing_requests[-1]["page"] == ["2"]
    page.get_by_role("searchbox").fill("Room 2")
    expect(page.get_by_text("2 homes", exact=True)).to_be_visible()
    assert listing_requests[-1]["q"] == ["Room 2"] and listing_requests[-1]["page"] == ["1"]
    page.get_by_role("combobox", name="Sort rentals").select_option("low")
    page.wait_for_timeout(400)
    assert listing_requests[-1]["sort"] == ["low"]
    page.goto("http://127.0.0.1:5173/townships/Hlaing")
    expect(page.get_by_role("button", name="Load more rentals")).to_be_visible()
    assert listing_requests[-1]["township"] == ["Hlaing"]
    assert not errors, errors
    print("PASS: one initial page, explicit next page, server search/sort, query reset, township filtering, no browser errors")
    browser.close()

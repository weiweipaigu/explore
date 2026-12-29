import json
import tempfile
import unittest
from pathlib import Path
from build_routes import ROOT, build, config

class ThemeBuildTest(unittest.TestCase):
    def test_theme_assets_preserved_in_generated_pages(self):
        source = (ROOT / "index.html").read_text(encoding="utf-8")
        rows = json.loads((ROOT / "tests/mock-routes.json").read_text(encoding="utf-8"))
        base, _ = config(source)
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp) / "generated"
            build(rows, source, base, out)
            for asset in ["explore-theme.css", "explore-theme.js"]:
                self.assertEqual((out / asset).read_bytes(), (ROOT / asset).read_bytes())
                if asset.endswith(".css"):
                    self.assertIn("/" + asset, (out / "index.html").read_text(encoding="utf-8"))
            listing = (out / "index.html").read_text(encoding="utf-8")
            self.assertNotIn('aria-label="路線索引"', listing)
            self.assertNotIn("獨立路線介紹", listing)
            self.assertIn("詳細介紹與交通資訊", listing)
            self.assertNotIn("複製路線連結", listing)
            self.assertIn("focusLinkedRoute()", listing)
            for row in rows:
                page = (out / "routes" / str(row["id"]) / "index.html").read_text(encoding="utf-8")
                self.assertIn('/explore-theme.css?v=33', page)
                self.assertIn('shared/brand-v1.js', page)
                self.assertIn('shared/brand-v1.css', page)
                self.assertNotIn('/explore-theme.js?', page)
                self.assertIn(row["title"],page)
                self.assertIn("assets/07_Logo/favicon.png", page)
                self.assertIn("assets/07_Logo/logo.webp", page)
                self.assertIn("撒野好物", page)
                self.assertIn('class="ww-header" data-ww-page="explore"',page)
                self.assertIn('class="ww-footer" data-ww-page="explore"',page)
                self.assertIn("返回全部路線",page)
                self.assertIn("https://privacy.weiweipaigu.com/",page)
                self.assertIn("https://terms.weiweipaigu.com/",page)
                self.assertIn('data-ww-theme-control', page)
                self.assertIn('https://explore.weiweipaigu.com/routes/' + str(row["id"]) + '/',page)
                self.assertIn('/routes/sessions.js',page)
            self.assertIn('/routes/3/',(out/"sitemap.xml").read_text(encoding="utf-8"))
            self.assertEqual((out/"routes/groups.json").read_bytes(),(ROOT/"routes/groups.json").read_bytes())
            day=(out/"routes/8/index.html").read_text(encoding="utf-8")
            night=(out/"routes/27/index.html").read_text(encoding="utf-8")
            self.assertIn('<a class="variant-link" href="/routes/27/">夜間觀察活動</a>',day)
            self.assertIn('<a class="variant-link" href="/routes/27/" aria-current="page">夜間觀察活動</a>',night)
            self.assertIn('href="/routes/8/"',night)
            self.assertIn('data-route-id="27"',night)
            self.assertIn("亦適合：</b>大人活動",day)
            self.assertIn("亦適合：</b>大人活動",night)

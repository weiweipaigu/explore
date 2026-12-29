import json
import tempfile
import unittest
from pathlib import Path
from build_routes import ROOT, build, config, render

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
            self.assertNotIn("<summary>詳細介紹與交通資訊</summary>", listing)
            self.assertIn("route-description", listing)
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


    def test_detail_uses_long_text_once_and_falls_back_to_short_only_when_missing(self):
        source = (ROOT / "index.html").read_text(encoding="utf-8")
        base, _ = config(source)
        row = json.loads((ROOT / "tests/mock-routes.json").read_text(encoding="utf-8"))[0]
        for long, short, expected in [
            ("完整版 <script> 內容", "不重複的卡片簡介", "完整版 &lt;script&gt; 內容"),
            ("", "既有簡介備援", "既有簡介備援"),
            ("  \t", "既有簡介備援", "既有簡介備援"),
            ("完全一樣", "完全一樣", "完全一樣"),
            (None, None, ""),
        ]:
            with self.subTest(long=long, short=short):
                r = dict(row, description=long, short_description=short)
                page = render(r, base, "", [r], "")
                main = page.split('<article id="route-content"', 1)[1].split('</article>', 1)[0]
                if expected:
                    self.assertIn(f'<p class="desc route-description">{expected}</p>', main)
                    self.assertEqual(main.count('class="desc route-description"'), 1)
                else:
                    self.assertNotIn('class="desc route-description"', main)
                self.assertNotIn('不重複的卡片簡介', main)
                self.assertNotIn('<summary>詳細介紹與交通資訊</summary>', main)
                self.assertIn('測試交通資訊', main)

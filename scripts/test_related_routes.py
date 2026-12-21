import unittest
from build_routes import related_routes

class RelatedRoutesTest(unittest.TestCase):
    def test_rank_and_exclude_self(self):
        row = {"id":1,"region":"台北|北投區","event_type":"family_day","ecology_tags":["火山"]}
        close = {"id":2,"region":"台北|北投區","event_type":"family_day","ecology_tags":["火山"]}
        nearby = {"id":3,"region":"台北|士林區","event_type":"family_day"}
        unrelated = {"id":4,"region":"高雄","event_type":"night"}
        self.assertEqual([r["id"] for r in related_routes(row,[row,unrelated,nearby,close])],[2,3])
    def test_empty(self):
        row = {"id":1}
        self.assertEqual(related_routes(row,[row,{"id":2}]),[])
    def test_limit(self):
        row = {"id":1,"event_type":"night"}
        others = [{"id":i,"event_type":"night"} for i in range(2,8)]
        self.assertEqual([r["id"] for r in related_routes(row,others)],[2,3,4])

if __name__ == "__main__":
    unittest.main()

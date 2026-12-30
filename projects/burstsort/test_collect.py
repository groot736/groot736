import tempfile
import unittest
from pathlib import Path

from collect_picks import collect, plan


class ExportTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.source = self.root / "A.jpg"
        self.source.write_bytes(b"sample")
        self.item = {"id": 0, "name": "A.jpg", "bytes": 6}
        self.data = {"version": 1, "groups": [{"selected": 0, "files": [self.item]}]}

    def test_preview_then_copy_without_overwrite(self):
        target = self.root / "picks"
        paths = plan(self.data, self.root)
        self.assertFalse(target.exists())
        collect(paths, target)
        self.assertEqual((target / "A.jpg").read_bytes(), self.source.read_bytes())
        with self.assertRaises(FileExistsError):
            collect(paths, target)

    def test_bad_paths(self):
        (self.root / "link.jpg").symlink_to(self.source)
        for name in ["../A.jpg", "/A.jpg", "link.jpg", "missing.jpg", "A.exe", "C:\\A.jpg"]:
            self.item["name"] = name
            with self.subTest(name=name), self.assertRaises(ValueError):
                plan(self.data, self.root)

    def test_file_size_change(self):
        self.item["bytes"] += 1
        with self.assertRaises(ValueError):
            plan(self.data, self.root)

    def test_duplicate_names(self):
        self.data["groups"] *= 2
        with self.assertRaises(ValueError):
            plan(self.data, self.root)

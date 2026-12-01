import json
from pathlib import Path
import unittest
try:
    from PIL import Image
except ImportError:
    Image = None

ROOT=Path(__file__).resolve().parents[1]

@unittest.skipIf(Image is None,'Pillow is required for asset verification')
class AssetTests(unittest.TestCase):
    def test_all_sprite_rectangles_load_and_have_alpha(self):
        manifest=json.loads((ROOT/'tests/advent-asset-manifest.json').read_text())
        for name,spec in manifest['assets'].items():
            with self.subTest(asset=name):
                path=ROOT/'web'/spec['src']
                with Image.open(path) as im:
                    self.assertEqual(im.size,(spec['width'],spec['height']))
                    self.assertEqual(im.mode,'RGBA')
                    self.assertEqual(im.getchannel('A').getextrema()[0],0)
                    x,y,w,h=spec['rect']
                    self.assertGreater(w,0);self.assertGreater(h,0)
                    self.assertGreaterEqual(x,0);self.assertGreaterEqual(y,0)
                    self.assertLessEqual(x+w,im.width);self.assertLessEqual(y+h,im.height)
                    self.assertNotIn('sheet',path.name)
    def test_climbing_skin_transparency_and_original_preserved(self):
        self.assertTrue((ROOT/'web/images/skins/BirthdaySkin.png').exists())
        with Image.open(ROOT/'web/images/skins/BirthdaySkin-transparent.png') as im:
            self.assertEqual(im.mode,'RGBA');self.assertEqual(im.getchannel('A').getextrema()[0],0)

if __name__=='__main__':unittest.main()

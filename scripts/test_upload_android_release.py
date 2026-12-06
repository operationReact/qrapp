import unittest
from unittest.mock import Mock, patch
from pathlib import Path
import tempfile
import hashlib
import upload_android_release as release

class ReleaseTests(unittest.TestCase):
    def test_monotonic(self):
        self.assertEqual(release.next_code(100, 101), 102)
        self.assertEqual(release.next_code(100, 2), 100)
        with self.assertRaises(RuntimeError):
            release.next_code(1, release.LIMIT)

    def test_production_guard(self):
        release.production_ready([{"status": "completed", "versionCodes": ["1"]}])
        for data in ([], [{"status": "draft", "versionCodes": ["1"]}],
                     [{"status": "inProgress", "versionCodes": ["1"]}],
                     [{"status": "completed", "versionCodes": ["1", "2"]}]):
            with self.assertRaises(RuntimeError):
                release.production_ready(data)

    def test_inventory_all_tracks(self):
        with patch.object(release, "call", side_effect=[
            {"tracks": [{"track": "production", "releases": [{"status": "completed", "versionCodes": ["3"]}]},
                        {"track": "internal", "releases": [{"versionCodes": ["15"]}]}]},
            {"bundles": [{"versionCode": 16}]}, {"apks": [{"versionCode": 12}]}]):
            maximum, production = release.inventory(Mock(), "url")
        self.assertEqual(maximum, 16)
        self.assertEqual(production[0]["versionCodes"], ["3"])

    def test_publish_commit_and_review_guard(self):
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / "app.aab"
            bundle.write_bytes(b"test")
            with patch.object(release, "inventory", return_value=(1, [{"status": "completed", "versionCodes": ["1"]}])), \
                 patch.object(release, "verify_live"), \
                 patch.object(release, "call", side_effect=[
                    {"id": "edit"}, {"versionCode": 2, "sha256": hashlib.sha256(b"test").hexdigest()},
                    {"releases": [{"versionCodes": ["2"], "status": "completed"}]}, {}, {}]) as call:
                release.publish(Mock(), 2, bundle, "a"*40, "b"*64)
                self.assertEqual(call.call_args.kwargs["params"]["changesInReviewBehavior"], "ERROR_IF_IN_REVIEW")
                self.assertTrue(call.call_args.args[2].endswith(":commit"))
            with patch.object(release, "inventory", return_value=(2, [{"status": "completed", "versionCodes": ["1"]}])), \
                 patch.object(release, "call", side_effect=[{"id": "edit"}, {}]) as call:
                with self.assertRaises(RuntimeError):
                    release.publish(Mock(), 2, bundle, "a"*40, "b"*64)
                self.assertEqual(call.call_args.args[1], "DELETE")

if __name__ == "__main__":
    unittest.main()

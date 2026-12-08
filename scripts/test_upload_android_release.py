import unittest
from unittest.mock import Mock, patch
from pathlib import Path
import tempfile
import hashlib
import json
import xml.etree.ElementTree as ET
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

    def test_android_launcher_declares_both_owned_origins(self):
        root = Path(__file__).resolve().parents[1]
        android = "{http://schemas.android.com/apk/res/android}"
        manifest = ET.parse(root / "android/app/src/main/AndroidManifest.xml").getroot()
        app = manifest.find("application")
        meta = {e.get(android+"name"): e.get(android+"resource") for e in app.findall("meta-data")}
        self.assertEqual(meta.get("asset_statements"), "@string/asset_statements")
        launcher = next(e for e in app.findall("activity") if e.get(android+"name").endswith(".trusted.LauncherActivity"))
        metadata = {e.get(android+"name"): e for e in launcher.findall("meta-data")}
        self.assertEqual(metadata["android.support.customtabs.trusted.ADDITIONAL_TRUSTED_ORIGINS"].get(android+"resource"), "@array/additional_trusted_origins")
        resources = ET.parse(root / "android/app/src/main/res/values/strings.xml").getroot()
        statements = json.loads(resources.find("string[@name='asset_statements']").text.replace(chr(92), ""))
        self.assertEqual({s["target"]["site"] for s in statements}, set(release.ORIGINS))
        self.assertEqual(resources.find("string[@name='start_url']").text, "https://www.broandbro.in/")
        self.assertEqual([e.text for e in resources.findall("string-array[@name='additional_trusted_origins']/item")], ["https://broandbro.in"])
        hosts = {e.get(android+"host") for e in launcher.findall("intent-filter/data")}
        self.assertEqual(hosts, {"broandbro.in", "www.broandbro.in"})

    def test_assetlinks_order_is_not_a_security_mismatch(self):
        source = [{"relation":["delegate_permission/common.handle_all_urls"], "target":{
            "namespace":"android_app", "package_name":release.PACKAGE,
            "sha256_cert_fingerprints":["AB"*32,"CD"*32]}}]
        reordered = json.loads(json.dumps(source))
        reordered[0]["target"]["sha256_cert_fingerprints"].reverse()
        self.assertEqual(release.canonical_assetlinks(source), release.canonical_assetlinks(reordered))
        reordered[0]["target"]["sha256_cert_fingerprints"].pop()
        self.assertNotEqual(release.canonical_assetlinks(source), release.canonical_assetlinks(reordered))

    def test_play_certificate_not_upload_key_controls_twa(self):
        key = "AB" * 32
        other = "CD" * 32
        def statements(*keys):
            return [{"relation": ["delegate_permission/common.handle_all_urls"], "target": {
                "namespace": "android_app", "package_name": release.PACKAGE,
                "sha256_cert_fingerprints": [":".join(k[i:i+2] for i in range(0,64,2)) for k in keys]}}]
        with patch.object(release, "play_signing_fingerprints", return_value={key}), \
             patch.object(release, "fetch_assetlinks", side_effect=[statements(key), statements(key)]) as live:
            release.verify_twa_trust(Mock(), 7)
            self.assertEqual([c.args[0] for c in live.call_args_list], list(release.ORIGINS))
        with patch.object(release, "play_signing_fingerprints", return_value={key}), \
             patch.object(release, "fetch_assetlinks", side_effect=[statements(key), statements(other)]):
            with self.assertRaisesRegex(RuntimeError, "Missing Play app-signing"):
                release.verify_twa_trust(Mock(), 7)
        with patch.object(release, "play_signing_fingerprints", return_value={key,other}), \
             patch.object(release, "fetch_assetlinks", return_value=statements(key)):
            with self.assertRaises(RuntimeError):
                release.verify_twa_trust(Mock(), 7)
        with patch.object(release, "call", return_value={"generatedApks":[{"certificateSha256Hash":key.lower()}]}) as api:
            self.assertEqual(release.play_signing_fingerprints(Mock(), 7), {key})
            self.assertTrue(api.call_args.args[2].endswith("/generatedApks/7"))

    def test_publish_commit_and_review_guard(self):
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / "app.aab"
            bundle.write_bytes(b"test")
            with patch.object(release, "inventory", return_value=(1, [{"status": "completed", "versionCodes": ["1"]}])), \
                 patch.object(release, "verify_live"), \
                 patch.object(release, "verify_twa_trust"), \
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

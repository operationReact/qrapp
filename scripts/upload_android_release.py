"""Fail-closed Google Play production publishing for the existing Bro & Bro app."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
from contextlib import contextmanager

PACKAGE = "in.broandbro.app"
ROOT = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" + PACKAGE + "/edits"
UPLOAD = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/" + PACKAGE + "/edits"
LIMIT = 2100000000

def require(condition, message):
    if not condition:
        raise RuntimeError(message)

def call(session, method, url, **kwargs):
    response = session.request(method, url, timeout=(30, 600), **kwargs)
    if not response.ok:
        # Do not log credentials, request bodies or full responses.
        try:
            error = response.json().get("error", {})
            message = error.get("message", "")
        except ValueError:
            message = ""
        raise RuntimeError(f"Google Play {method} failed (HTTP {response.status_code}): {message[:700]}")
    return response.json() if response.content else {}

@contextmanager
def edit(session):
    edit_id = call(session, "POST", ROOT, json={})["id"]
    state = {"url": ROOT + "/" + edit_id, "id": edit_id, "committed": False}
    try:
        yield state
    finally:
        if not state["committed"]:
            try:
                call(session, "DELETE", state["url"])
            except Exception:
                print("Warning: unable to delete uncommitted edit; inspect Play Console.", file=sys.stderr)

def inventory(session, url):
    tracks = call(session, "GET", url + "/tracks").get("tracks", [])
    bundles = call(session, "GET", url + "/bundles").get("bundles", [])
    apks = call(session, "GET", url + "/apks").get("apks", [])
    codes = [int(item["versionCode"]) for item in bundles + apks]
    for track in tracks:
        for release in track.get("releases", []):
            codes.extend(int(code) for code in release.get("versionCodes", []))
    production = next((t.get("releases", []) for t in tracks if t["track"] == "production"), [])
    return max(codes, default=0), production

def production_ready(releases):
    require(len(releases) == 1, "Expected exactly one existing production release; inspect Play Console.")
    release = releases[0]
    require(release.get("status") == "completed", "Production has an unfinished or halted release; resolve it in Play Console.")
    require(len(release.get("versionCodes", [])) == 1, "Production retains multiple APK versions; manual review required.")

def next_code(proposed, maximum):
    result = max(int(proposed), maximum + 1)
    require(0 < result <= LIMIT, "Version code exceeds Google Play limit.")
    return result

def preflight(session, proposed):
    with edit(session) as current:
        maximum, releases = inventory(session, current["url"])
        production_ready(releases)
        return next_code(proposed, maximum)

def verify_live(index_sha):
    import urllib.request
    for host in ("broandbro.in", "www.broandbro.in"):
        request = urllib.request.Request("https://" + host + "/", headers={"Cache-Control": "no-cache"})
        with urllib.request.urlopen(request, timeout=30) as response:
            actual = hashlib.sha256(response.read()).hexdigest()
        require(actual == index_sha, "Production website changed; use the latest verified web run.")

def publish(session, code, bundle, source, index_sha):
    bundle = Path(bundle)
    require(bundle.is_file() and bundle.stat().st_size > 0, "Missing signed AAB.")
    expected_hash = hashlib.sha256(bundle.read_bytes()).hexdigest()
    with edit(session) as current:
        url = current["url"]
        maximum, releases = inventory(session, url)
        production_ready(releases)
        require(code > maximum, "Version code is stale or already used; start a fresh release.")
        verify_live(index_sha)
        with bundle.open("rb") as body:
            uploaded = call(session, "POST", UPLOAD + "/" + current["id"] + "/bundles",
                            params={"uploadType": "media"}, data=body,
                            headers={"Content-Type": "application/octet-stream"})
        require(int(uploaded["versionCode"]) == code, "Uploaded version code differs from signed build.")
        require(uploaded.get("sha256", "").lower() == expected_hash, "Uploaded AAB checksum differs.")
        release = {"name": f"Bro & Bro {code} ({source[:12]})",
                   "versionCodes": [str(code)], "status": "completed"}
        result = call(session, "PUT", url + "/tracks/production",
                      json={"track": "production", "releases": [release]})
        require(any(str(code) in item.get("versionCodes", []) and item.get("status") == "completed"
                    for item in result.get("releases", [])), "Play did not confirm production track update.")
        call(session, "POST", url + ":validate")
        verify_live(index_sha)
        call(session, "POST", url + ":commit",
             params={"changesNotSentForReview": "false", "changesInReviewBehavior": "ERROR_IF_IN_REVIEW"})
        current["committed"] = True
    print(f"Google Play accepted production submission: {PACKAGE}, versionCode={code}, source={source}")
    print("Review and managed publishing may still prevent public availability.")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["preflight", "publish"])
    parser.add_argument("--code", required=True, type=int)
    parser.add_argument("--bundle")
    parser.add_argument("--source")
    parser.add_argument("--index-sha")
    args = parser.parse_args()
    from google.oauth2.service_account import Credentials
    from google.auth.transport.requests import AuthorizedSession
    info = json.loads(os.environ["PLAY_SERVICE_ACCOUNT_JSON"])
    credentials = Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/androidpublisher"])
    with AuthorizedSession(credentials) as session:
        if args.mode == "preflight":
            code = preflight(session, args.code)
            with open(os.environ["GITHUB_OUTPUT"], "a") as out:
                out.write(f"version_code={code}\n")
            print(f"Reserved candidate versionCode={code} (rechecked at upload)")
        else:
            require(args.bundle and args.source and args.index_sha, "Missing release provenance.")
            publish(session, args.code, args.bundle, args.source, args.index_sha)

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Authentication library errors can contain sensitive data; only print our own safe errors.
        print(str(exc) if isinstance(exc, RuntimeError) else f"Release failed: {type(exc).__name__}", file=sys.stderr)
        sys.exit(1)

#!/usr/bin/env python3
"""
Upload a zip to an existing Chrome Web Store item and submit it for review,
using the Chrome Web Store API v2.

    python scripts/publish_cws.py dist/meet-emoji-plus-2.1.1.zip [--publish-type DEFAULT_PUBLISH|STAGED_PUBLISH] [--upload-only]

Needs these environment variables (set as GitHub Actions secrets):
    CWS_CLIENT_ID, CWS_CLIENT_SECRET, CWS_REFRESH_TOKEN   OAuth client + refresh token
                                                          with the chromewebstore scope
    CWS_PUBLISHER_ID                                      from the Developer Dashboard (Account)
    CWS_EXTENSION_ID                                      the item's ID in the store

The API can't create a new store item: the first version has to be uploaded by
hand in the Developer Dashboard, with the Store listing and Privacy tabs filled in.
Standard library only, so the workflow needs no extra installs.
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://chromewebstore.googleapis.com"
TOKEN_URL = "https://oauth2.googleapis.com/token"


def env(name):
    value = os.environ.get(name, "").strip()
    if not value:
        sys.exit(f"Missing environment variable {name}")
    return value


def request(method, url, token=None, data=None, headers=None):
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            body = resp.read().decode() or "{}"
            return json.loads(body)
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")
        sys.exit(f"{method} {url.split('?')[0]} failed with HTTP {e.code}:\n{detail}")


def access_token():
    form = urllib.parse.urlencode({
        "client_id": env("CWS_CLIENT_ID"),
        "client_secret": env("CWS_CLIENT_SECRET"),
        "refresh_token": env("CWS_REFRESH_TOKEN"),
        "grant_type": "refresh_token",
    }).encode()
    resp = request("POST", TOKEN_URL, data=form,
                   headers={"Content-Type": "application/x-www-form-urlencoded"})
    token = resp.get("access_token")
    if not token:
        sys.exit("Could not get an access token (check the CWS_* OAuth secrets)")
    return token


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("zip")
    parser.add_argument("--publish-type", default="DEFAULT_PUBLISH",
                        choices=["DEFAULT_PUBLISH", "STAGED_PUBLISH"],
                        help="STAGED_PUBLISH: after review passes, wait for a manual publish in the dashboard")
    parser.add_argument("--upload-only", action="store_true",
                        help="upload the package as a draft but don't submit it for review")
    args = parser.parse_args()

    publisher, item = env("CWS_PUBLISHER_ID"), env("CWS_EXTENSION_ID")
    base = f"publishers/{publisher}/items/{item}"
    token = access_token()

    print(f"Uploading {args.zip} ...")
    with open(args.zip, "rb") as f:
        resp = request("POST", f"{API}/upload/v2/{base}:upload", token, f.read(),
                       {"Content-Type": "application/zip"})
    print(json.dumps(resp, indent=2))

    state = json.dumps(resp)
    for _ in range(30):  # large uploads finish asynchronously
        if "IN_PROGRESS" not in state:
            break
        time.sleep(10)
        resp = request("GET", f"{API}/v2/{base}:fetchStatus", token)
        state = json.dumps(resp)
        print("Upload still processing ...")
    if "FAIL" in state or "IN_PROGRESS" in state:
        print(json.dumps(resp, indent=2))
        sys.exit("Upload did not succeed")
    print("Upload succeeded.")

    if args.upload_only:
        print("--upload-only: not submitting for review.")
        return

    body = json.dumps({"publishType": args.publish_type}).encode()
    resp = request("POST", f"{API}/v2/{base}:publish", token, body,
                   {"Content-Type": "application/json"})
    print(json.dumps(resp, indent=2))
    print("Submitted for review.")


if __name__ == "__main__":
    main()

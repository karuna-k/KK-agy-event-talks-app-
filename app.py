import os
import ssl
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_FILE = "feed_cache.xml"

def fetch_feed_data():
    """Fetches the RSS feed from the URL, fallbacks to local cache if network fails."""
    xml_content = None
    fetched_live = False

    # Attempt to fetch live data
    try:
        req = urllib.request.Request(
            FEED_URL,
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
        )
        # Handle macOS certificate verify issue
        context = ssl._create_unverified_context()
        with urllib.request.urlopen(req, context=context, timeout=10) as response:
            xml_content = response.read()
            fetched_live = True
            
            # Cache the successful fetch
            with open(CACHE_FILE, "wb") as f:
                f.write(xml_content)
    except Exception as e:
        print(f"Failed to fetch live feed: {e}. Attempting to read from cache.")
        
        # Fallback to local cache
        if os.path.exists(CACHE_FILE):
            with open(CACHE_FILE, "rb") as f:
                xml_content = f.read()
        else:
            # If no cache exists, read a placeholder XML structure
            xml_content = b"""<?xml version="1.0" encoding="UTF-8"?>
            <feed xmlns="http://www.w3.org/2005/Atom">
              <title>BigQuery - Release notes (Offline Mode)</title>
              <updated>2026-06-19T00:00:00-07:00</updated>
              <entry>
                <title>No Feed Available</title>
                <id>offline-placeholder</id>
                <updated>2026-06-19T00:00:00-07:00</updated>
                <content type="html"><![CDATA[<h3>Warning</h3><p>Could not fetch release notes from Google Cloud feed and no local cache was found. Please check your internet connection and refresh.</p>]]></content>
              </entry>
            </feed>"""

    return xml_content, fetched_live

def parse_xml_to_json(xml_content):
    """Parses the XML string into a clean JSON structure."""
    try:
        root = ET.fromstring(xml_content)
    except Exception as e:
        print(f"XML Parsing failed: {e}")
        return []

    # Namespace handling
    ns = {'atom': 'http://www.w3.org/2005/Atom'}

    entries = []
    # Find all entry elements
    for entry_elem in root.findall('atom:entry', ns):
        title_elem = entry_elem.find('atom:title', ns)
        updated_elem = entry_elem.find('atom:updated', ns)
        content_elem = entry_elem.find('atom:content', ns)
        
        link_elem = entry_elem.find("atom:link[@rel='alternate']", ns)
        if link_elem is None:
            link_elem = entry_elem.find("atom:link", ns)
            
        title = title_elem.text if title_elem is not None else "Unknown Date"
        updated = updated_elem.text if updated_elem is not None else ""
        link = link_elem.attrib.get('href') if link_elem is not None else ""
        content = content_elem.text if content_elem is not None else ""

        entries.append({
            "title": title,
            "updated": updated,
            "link": link,
            "content": content
        })

    return entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    # Force refresh parameter
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    xml_content, fetched_live = fetch_feed_data()
    entries = parse_xml_to_json(xml_content)
    
    return jsonify({
        "success": True,
        "fetched_live": fetched_live,
        "entries": entries
    })

if __name__ == '__main__':
    # Run on port 8080 or another open port
    app.run(debug=True, host='0.0.0.0', port=8080)

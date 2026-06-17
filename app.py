import re
import time
import requests
import feedparser
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# Simple in-memory cache
cache = {
    "data": None,
    "last_fetched": 0,
    "cache_duration": 600  # 10 minutes in seconds
}

def clean_html_tags(html_text):
    """Simple server-side HTML tag stripper for fallback text representation."""
    if not html_text:
        return ""
    # Remove HTML tags
    clean = re.sub(r'<[^>]+>', '', html_text)
    # Replace multiple whitespaces/newlines with single spaces
    clean = re.sub(r'\s+', ' ', clean)
    return clean.strip()

def parse_release_feed(xml_content):
    """Parses XML feed content and splits daily entry summaries into individual updates."""
    feed = feedparser.parse(xml_content)
    updates = []

    for entry in feed.entries:
        title = entry.get('title', 'N/A')
        link = entry.get('link', '')
        # Handle cases where link doesn't contain anchor
        anchor_id = title.replace(' ', '_').replace(',', '')
        if link and '#' not in link:
            link = f"{link}#{anchor_id}"
            
        updated = entry.get('updated', '')
        summary = entry.get('summary', '')
        entry_id = entry.get('id', '')

        # GCP release notes structure: summary contains <h3>Update Type</h3> followed by HTML details.
        # Find all <h3> headings
        matches = list(re.finditer(r'<h3>(.*?)</h3>', summary))

        if not matches:
            # Fallback if no <h3> tags are found
            plain_text = clean_html_tags(summary)
            updates.append({
                "id": entry_id,
                "date": title,
                "type": "Update",
                "html_content": summary,
                "text_content": plain_text,
                "link": link
            })
        else:
            for idx, match in enumerate(matches):
                type_name = match.group(1).strip()
                start_pos = match.end()
                end_pos = matches[idx+1].start() if idx + 1 < len(matches) else len(summary)
                html_content = summary[start_pos:end_pos].strip()
                
                # Strip HTML for tweet text composer preview
                plain_text = clean_html_tags(html_content)
                
                sub_id = f"{entry_id}#item-{idx}"
                updates.append({
                    "id": sub_id,
                    "date": title,
                    "type": type_name,
                    "html_content": html_content,
                    "text_content": plain_text,
                    "link": link
                })

    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Return cache if valid and refresh not requested
    if not force_refresh and cache["data"] is not None and (current_time - cache["last_fetched"]) < cache["cache_duration"]:
        return jsonify({
            "status": "success",
            "source": "cache",
            "last_fetched": cache["last_fetched"],
            "updates": cache["data"]
        })
        
    try:
        # Fetch the feed
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
        
        # Parse XML
        parsed_updates = parse_release_feed(response.content)
        
        # Update cache
        cache["data"] = parsed_updates
        cache["last_fetched"] = current_time
        
        return jsonify({
            "status": "success",
            "source": "live",
            "last_fetched": current_time,
            "updates": parsed_updates
        })
    except Exception as e:
        print(f"Error fetching/parsing feed: {e}")
        # If live fetch fails, fall back to cache if available
        if cache["data"] is not None:
            return jsonify({
                "status": "warning",
                "message": f"Could not fetch live updates: {str(e)}. Returning cached data.",
                "source": "cache_fallback",
                "last_fetched": cache["last_fetched"],
                "updates": cache["data"]
            })
        else:
            return jsonify({
                "status": "error",
                "message": f"Failed to fetch release notes: {str(e)}"
            }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)

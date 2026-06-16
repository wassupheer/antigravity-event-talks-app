import os
import re
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template

app = Flask(__name__)

# Simple in-memory cache to store parsed release notes
cache = {
    "items": [],
    "last_updated": None,
    "error": None
}

def fetch_and_parse_feed():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    try:
        response = requests.get(url, timeout=10)
        if response.status_code != 200:
            return None, f"Failed to fetch feed: HTTP {response.status_code}"
        
        root = ET.fromstring(response.content)
        namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
        entries = root.findall('atom:entry', namespaces)
        
        parsed_items = []
        item_id_counter = 0
        
        for entry in entries:
            date_str = entry.find('atom:title', namespaces)
            date_str = date_str.text if date_str is not None else "Unknown Date"
            
            updated_str = entry.find('atom:updated', namespaces)
            updated_str = updated_str.text if updated_str is not None else ""
            
            link_elem = entry.find("atom:link[@rel='alternate']", namespaces)
            link = link_elem.attrib.get('href') if link_elem is not None else "https://cloud.google.com/bigquery/docs/release-notes"
            
            content_elem = entry.find('atom:content', namespaces)
            if content_elem is None:
                continue
                
            html_content = content_elem.text
            soup = BeautifulSoup(html_content, 'html.parser')
            
            # Split the HTML content by h3 elements
            current_type = None
            current_elements = []
            
            def make_item(type_name, elems):
                nonlocal item_id_counter
                item_id_counter += 1
                
                # Combine elements to HTML string
                elem_html = "".join(str(x) for x in elems).strip()
                item_soup = BeautifulSoup(elem_html, 'html.parser')
                
                # Extract clean text for Twitter preview and styling
                text_content = item_soup.get_text().strip()
                # Clean up multiple newlines or double spaces
                text_content = re.sub(r'\s+', ' ', text_content)
                
                # Format type_name (e.g. "Feature" or "Issue" or "Deprecation")
                type_formatted = type_name.strip() if type_name else "Update"
                
                return {
                    "id": f"bq-{item_id_counter}",
                    "date": date_str,
                    "type": type_formatted,
                    "html": elem_html,
                    "text": text_content,
                    "link": link
                }
            
            for child in soup.contents:
                if child.name == 'h3':
                    if current_type is not None or current_elements:
                        has_content = any(str(x).strip() for x in current_elements)
                        if has_content:
                            parsed_items.append(make_item(current_type, current_elements))
                    current_type = child.get_text().strip()
                    current_elements = []
                elif child.name is not None or str(child).strip():
                    current_elements.append(child)
            
            # Add the last block of elements
            if current_type is not None or current_elements:
                has_content = any(str(x).strip() for x in current_elements)
                if has_content:
                    parsed_items.append(make_item(current_type, current_elements))
                    
        return parsed_items, None
    except Exception as e:
        return None, str(e)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases', methods=['GET'])
def get_releases():
    # If cache is empty, load it on the first request
    if not cache["items"] and not cache["error"]:
        refresh_cache()
    
    return jsonify({
        "items": cache["items"],
        "last_updated": cache["last_updated"],
        "error": cache["error"]
    })

@app.route('/api/refresh', methods=['POST'])
def refresh_releases():
    refresh_cache()
    return jsonify({
        "items": cache["items"],
        "last_updated": cache["last_updated"],
        "error": cache["error"]
    })

def refresh_cache():
    import datetime
    items, error = fetch_and_parse_feed()
    if error:
        cache["error"] = error
    else:
        cache["items"] = items
        cache["last_updated"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        cache["error"] = None

if __name__ == '__main__':
    # Pre-fetch cache on startup
    refresh_cache()
    # Run the server
    app.run(host='0.0.0.0', port=5000, debug=True)
